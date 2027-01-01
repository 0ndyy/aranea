// The one place that holds the data while the app is open.
import { computed, signal } from '@preact/signals';
import { compute } from '../core/compute.ts';
import { today, daysBetween } from '../core/dates.ts';
import { demo } from '../core/demo.ts';
import { summary } from '../core/summary.ts';
import { merge, type Kinds, type Rec, type Recs } from '../core/model.ts';
import { CURRENCIES } from '../core/money.ts';
import { demoReports, isReport, type SavedReport } from '../core/reports.ts';
import * as db from './db.ts';
import * as C from './crypto.ts';
import { github, SyncError, type Remote } from './github.ts';
import { keyFile, keyFileOk, pack, unpack, publicFile, publicOk, readKeyFile, REPORTS_ON, sync, type PublicKeys, type SyncState } from './sync.ts';

interface Meta { dev: string; pass: string; recovery: string; passkey?: { id: string; data: string } }
interface Private { remote?: Remote; state: SyncState; keysChanged?: boolean; job?: { sign: string; verify: string }; /** Public keys this setup used before. They must never come back. */ retired?: string[] }
export type Phase = 'loading' | 'welcome' | 'locked' | 'open';
export const phase = signal<Phase>('loading'), isDemo = signal(false), hasPasskey = signal(false);
export const recs = signal<Recs>(new Map()), now = signal(today());
export const money = computed(() => compute(recs.value, now.value));
export const syncing = signal<{ on: boolean; busy: boolean; error: string; last: number; bad: number; repo: string; /** The keys were changed on another device, and this one needs the new passphrase. */ newKeys?: boolean }>({ on: false, busy: false, error: '', last: 0, bad: 0, repo: '' });
/** Checkup reports from the advisor, newest first. */
export const reports = signal<SavedReport[]>([]);
export const jobKeys = signal<{ sign: string; verify: string } | null>(null);

let meta: Meta | undefined, secrets: C.Secrets | undefined, priv: Private = { state: { seen: {}, pending: [], files: [] } }, clock = 0;
const localKey = () => C.localKeyOf(secrets!);
const lockJson = async (x: unknown) => C.lockBytes(C.utf8(JSON.stringify(x)), await localKey());
const openJson = async <T>(u: Uint8Array): Promise<T> => JSON.parse(C.toText(await C.unlockBytes(u, await localKey())));

// Saves happen one after another, so a slow one can't overwrite a newer one.
let queue: Promise<unknown> = Promise.resolve();
const inOrder = <T>(f: () => Promise<T>): Promise<T> => { const r = queue.then(f, f); queue = r.catch(() => {}); return r; };
const persist = () => inOrder(async () => { if (isDemo.value || !secrets) return; await db.put({ data: await lockJson([...recs.value.values()]), priv: await lockJson(priv) }); });
const keepReports = (l: SavedReport[]) => inOrder(async () => { if (isDemo.value || !secrets) return; reports.value = l; await db.put({ reports: await lockJson(l) }); });

export async function boot() {
  try { meta = await db.get<Meta>('meta'); } catch { meta = undefined; }
  hasPasskey.value = !!meta?.passkey; phase.value = meta ? 'locked' : 'welcome';
  if (new URLSearchParams(location.search).has('demo') && !meta) startDemo();
}
export function startDemo() { isDemo.value = true; const m: Recs = new Map(); merge(m, demo(now.value)); recs.value = m; reports.value = demoReports(now.value); phase.value = 'open'; }
export function endDemo() { isDemo.value = false; recs.value = new Map(); reports.value = []; phase.value = meta ? 'locked' : 'welcome'; }

async function enter(s: C.Secrets) {
  secrets = s; const d = await db.get<Uint8Array>('data'), p = await db.get<Uint8Array>('priv'), rep = await db.get<Uint8Array>('reports'); const m: Recs = new Map();
  if (d) merge(m, await openJson<Rec[]>(d)); if (p) priv = await openJson<Private>(p); reports.value = rep ? await openJson<SavedReport[]>(rep).catch(() => []) : [];
  clock = Math.max(0, ...[...m.values()].map(r => r.u)); isDemo.value = false; recs.value = m; now.value = today(); jobKeys.value = priv.job ?? null;
  syncing.value = { ...syncing.value, on: !!priv.remote, repo: priv.remote?.repo ?? '', error: '' }; phase.value = 'open'; touch();
  void refresh();
}
/** Creates everything for the first device. Nothing is stored until the person confirms the recovery code. */
export async function create(pass: string, code: string) {
  const s = await C.newSecrets(), dev = C.b64(crypto.getRandomValues(new Uint8Array(6))).replace(/[+/]/g, '0');
  meta = { dev, pass: await C.wrap(s, C.tidyPass(pass)), recovery: await C.wrap(s, C.tidyCode(code)) };
  priv = { state: { seen: {}, pending: [], files: [] }, job: await C.newSignKey() };
  await db.put({ meta }); void navigator.storage?.persist?.(); await enter(s); await persist();
}
const attempt = async (data: { pass: string; recovery: string }, text: string) => { try { return await C.unwrap(data.pass, C.tidyPass(text)); } catch { /* not the passphrase */ } const c = C.tidyCode(text); if (c.length === 30) try { return await C.unwrap(data.recovery, c); } catch { /* nor the code */ } throw new Error("That passphrase or recovery code doesn't fit."); };
export const unlock = async (text: string) => enter(await attempt(meta!, text));
export const unlockPasskey = async () => enter(await C.passkeyUnwrap(meta!.passkey!));
export async function addPasskey() { meta = { ...meta!, passkey: await C.passkeyWrap(secrets!) }; await db.put({ meta }); hasPasskey.value = true; }
export async function removePasskey() { meta = { ...meta!, passkey: undefined }; await db.put({ meta }); hasPasskey.value = false; }
export function lock() { if (isDemo.value) return endDemo(); void queue.then(() => { secrets = undefined; priv = { state: { seen: {}, pending: [], files: [] } }; recs.value = new Map(); reports.value = []; jobKeys.value = null; }); phase.value = 'locked'; }
export async function changePass(pass: string) { meta = { ...meta!, pass: await C.wrap(secrets!, C.tidyPass(pass)) }; priv.keysChanged = true; await db.put({ meta }); await persist(); later(); }
export async function changeRecovery(code: string) { meta = { ...meta!, recovery: await C.wrap(secrets!, C.tidyCode(code)) }; priv.keysChanged = true; await db.put({ meta }); await persist(); later(); }
export async function eraseDevice() { await queue; await db.wipe(); location.reload(); }

/** Opens the locked keys on GitHub with the passphrase or recovery code, and checks that all three files belong together. */
async function remoteKeys(gh: ReturnType<typeof github>, text: string) {
  await gh.info(); const list = await gh.list(), at = async (p: string) => { const sha = list.get(p); if (!sha) throw new Error("There's no Aranea data in this repository yet. Connect your first device to it, then try again."); return gh.read(sha); };
  const pass = readKeyFile(await at('keys/pass.age')), recovery = readKeyFile(await at('keys/recovery.age')), pub: PublicKeys = JSON.parse(C.toText(await at('keys/public.json')));
  const s = await attempt({ pass: pass.data, recovery: recovery.data }, text);
  if (!await publicOk(pub, s) || !await keyFileOk('keys/pass.age', pass, s) || !await keyFileOk('keys/recovery.age', recovery, s)) throw new Error('The key files in this repository were changed by someone else. Stop and check your GitHub account.');
  return { s, pass: pass.data, recovery: recovery.data, job: pub.job };
}
/** A second device: gets the locked keys from GitHub and opens them with the passphrase or recovery code. */
export async function join(remote: Remote, text: string) {
  const { s, ...k } = await remoteKeys(github(remote), text);
  meta = { dev: C.b64(crypto.getRandomValues(new Uint8Array(6))).replace(/[+/]/g, '0'), pass: k.pass, recovery: k.recovery };
  priv = { remote, state: { seen: {}, pending: [], files: [] }, job: k.job ? { sign: '', verify: k.job } : undefined };
  secrets = s; void navigator.storage?.persist?.(); await db.put({ meta, priv: await lockJson(priv), data: undefined, reports: undefined }); await enter(s);
}

// ---- changing data
const stamp = () => clock = Math.max(Date.now(), clock + 1);
export type Draft = { [K in keyof Kinds]: { t: K; id: string; v: Kinds[K]; del?: 1 } }[keyof Kinds];
export async function save(list: Draft[]) {
  const by = meta?.dev ?? 'demo', out = list.map(d => ({ ...d, u: stamp(), by }) as Rec), m = new Map(recs.value); merge(m, out); recs.value = m;
  priv.state.pending = [...new Set([...priv.state.pending, ...out.map(r => r.id)])]; await persist(); later();
}
export const remove = (ids: string[]) => save(ids.flatMap(id => { const r = recs.value.get(id); return r ? [{ t: r.t, id, v: r.v, del: 1 } as Draft] : []; }));
export const patch = <K extends keyof Kinds>(t: K, id: string, v: Partial<Kinds[K]>) => save([{ t, id, v: { ...(recs.value.get(id)?.v as Kinds[K] ?? {}), ...v } } as Draft]);
export const newId = (t: string) => `${t}:${C.b64(crypto.getRandomValues(new Uint8Array(9))).replace(/[+/]/g, '0')}`;
export async function saveFile(f: File) { const id = newId('f').slice(2); if (!isDemo.value) { const raw = new Uint8Array(await f.arrayBuffer()); await db.put({ ['file:' + id]: await C.lockBytes(raw, await localKey()) }); priv.state.files.push(id); await persist(); } else demoFiles.set(id, f); return { id, name: f.name, type: f.type, size: f.size }; }
const demoFiles = new Map<string, Blob>();
/** Only pictures and PDFs keep their type. A web page saved as a document must never be able to run as part of the app. */
const safeType = (t: string) => /^(image\/(jpeg|png|webp|gif|heic|heif|avif)|application\/pdf)$/.test(t) ? t : 'application/octet-stream';
export async function readFile(id: string, type: string): Promise<Blob> {
  if (isDemo.value) { const f = demoFiles.get(id); if (f) return f; throw new Error('No file in the made-up data.'); }
  const l = await db.get<Uint8Array>('file:' + id); if (l) return new Blob([await C.unlockBytes(l, await localKey()) as Uint8Array<ArrayBuffer>], { type: safeType(type) });
  if (!priv.remote) throw new Error("This file isn't on this device."); const gh = github(priv.remote), sha = (await gh.list()).get('files/' + id); if (!sha) throw new Error("This file hasn't synced from your other device yet.");
  const raw = await C.open(await gh.read(sha), secrets!.identity); await db.put({ ['file:' + id]: await C.lockBytes(raw, await localKey()) }); return new Blob([raw as Uint8Array<ArrayBuffer>], { type: safeType(type) });
}

// ---- sync
export async function connect(remote: Remote) {
  const gh = github(remote), info = await gh.info(); if (!info.private) throw new Error('This repository is public. Make it private first.'); if (info.permissions && !info.permissions.push) throw new Error('This token can only read. Give it "Read and write" access to Contents.');
  const list = await gh.list(); if (list.has('keys/public.json')) { const p: PublicKeys = JSON.parse(C.toText(await gh.read(list.get('keys/public.json')!))); if (p.recipient !== secrets!.recipient) throw new Error('This repository already holds data from another Aranea setup. Erase this device and choose "I already use Aranea" instead.'); }
  priv.remote = remote; priv.state = { seen: {}, pending: [...recs.value.keys()], files: (await db.keys()).filter(k => k.startsWith('file:')).map(k => k.slice(5)) };
  await persist(); syncing.value = { ...syncing.value, on: true, repo: remote.repo }; await syncNow();
}
/** Sends the locked keys the first time and after a change, and picks up a passphrase changed on another device. */
async function shareKeys(s: C.Secrets) {
  const gh = github(priv.remote!), list = await gh.list(), pubSha = list.get('keys/public.json');
  if (pubSha && pubSha !== priv.state.seen['keys/public.json']) { const p: PublicKeys = JSON.parse(C.toText(await gh.read(pubSha)));
    if (priv.retired?.includes(p.recipient) || (p.recipient === s.recipient && !await publicOk(p, s))) throw new SyncError('The key files on GitHub were changed by someone else. Nothing was sent. Check who can reach your GitHub account.');
    if (p.recipient !== s.recipient) { syncing.value = { ...syncing.value, newKeys: true }; throw new SyncError("New keys were made on another device, so this one needs the new passphrase. If that wasn't you, check who can reach your GitHub account."); }
    priv.state.seen['keys/public.json'] = pubSha; }
  const send = !!priv.keysChanged, mine = { pass: meta!.pass, recovery: meta!.recovery };
  for (const k of ['pass', 'recovery'] as const) { const path = `keys/${k}.age`, sha = list.get(path);
    if (!sha || send) await gh.write(path, await keyFile(path, mine[k], s.sign), sha);
    else { const f = readKeyFile(await gh.read(sha)), ok = f.data !== meta![k] && await keyFileOk(path, f, s);
      // a passphrase changed here while this was reading must win over the older one on GitHub
      if (ok && !priv.keysChanged) { meta = { ...meta!, [k]: f.data }; await db.put({ meta }); } } }
  if (!pubSha) await gh.write('keys/public.json', await publicFile(s.recipient, priv.job?.verify, s.sign));
  // forgotten only once it's really sent, and not if it changed again meanwhile
  if (send && meta!.pass === mine.pass && meta!.recovery === mine.recovery) { priv.keysChanged = false; await persist(); }
}
/** Moves everything on this device under other keys in one step. Runs in the save queue, so nothing is written with the old key afterwards. */
const relock = (s: C.Secrets, locked: { pass: string; recovery: string }, change: (p: Private) => Private) => inOrder(async () => {
  const from = await localKey(), to = await C.localKeyOf(s), out: Record<string, unknown> = {}, js = async (x: unknown) => C.lockBytes(C.utf8(JSON.stringify(x)), to);
  for (const k of (await db.keys()).filter(k => k.startsWith('file:'))) out[k] = await C.lockBytes(await C.unlockBytes((await db.get<Uint8Array>(k))!, from), to);
  const p = change(priv), m: Meta = { dev: meta!.dev, ...locked }; // the fingerprint copy held the old keys, so it goes
  await db.put({ ...out, data: await js([...recs.value.values()]), reports: await js(reports.value), priv: await js(p), meta: m });
  secrets = s; meta = m; priv = p; hasPasskey.value = false; jobKeys.value = p.job ?? null;
});
/** Runs one thing while no sync can. */
async function alone<T>(f: () => Promise<T>): Promise<T> { while (running) await running; clearTimeout(timer); const r = f(); running = r.then(() => {}, () => {}).then(() => { running = null; }); return r; }
/**
 * New keys, a new passphrase and a new recovery code. GitHub is changed first, in one step: if this device stops halfway,
 * it simply asks for the new passphrase at the next sync, like any other device.
 */
export async function newKeys(pass: string, code: string) {
  if (priv.remote) { await syncNow(); await syncNow(); if (syncing.value.error) throw new Error('Everything has to be synced first. ' + syncing.value.error); }
  await alone(async () => {
    const old = secrets!, s = await C.newSecrets(), locked = { pass: await C.wrap(s, C.tidyPass(pass)), recovery: await C.wrap(s, C.tidyCode(code)) }, sent = recs.value;
    if (priv.remote) { const gh = github(priv.remote); await gh.swap(async list => {
      const logs = [...list.keys()].filter(p => /^(ops|base|daily)\//.test(p)), add: { path: string; data: Uint8Array }[] = [];
      for (const p of logs) if (priv.state.seen[p] !== list.get(p) && await unpack(p, await gh.read(list.get(p)!), old, priv.job?.verify)) throw new Error('Another device just saved something. Try again.');
      if (priv.state.files.length) throw new Error('A document is still waiting to sync. Try again in a moment.');
      for (const p of list.keys()) if (p.startsWith('files/')) { const f = await C.open(await gh.read(list.get(p)!), old.identity).catch(() => null); if (f) add.push({ path: p, data: await C.seal(f, s.recipient) }); }
      const base = `base/${Date.now()}-${meta!.dev}.json`;
      add.push({ path: base, data: await pack(base, [...sent.values()], s) }, { path: 'keys/pass.age', data: await keyFile('keys/pass.age', locked.pass, s.sign) }, { path: 'keys/recovery.age', data: await keyFile('keys/recovery.age', locked.recovery, s.sign) }, { path: 'keys/public.json', data: await publicFile(s.recipient, priv.job?.verify, s.sign) });
      return { add, remove: logs };
    }); }
    await relock(s, locked, p => ({ ...p, keysChanged: false, retired: [...p.retired ?? [], old.recipient], state: { ...p.state, seen: {}, pending: [...recs.value].filter(([id, r]) => sent.get(id) !== r).map(([id]) => id) } }));
  });
  await syncNow();
}
/** This device takes the keys another one made. Everything it holds is offered again, so nothing saved meanwhile is lost. */
export async function takeKeys(text: string) {
  await alone(async () => { const k = await remoteKeys(github(priv.remote!), text); if (priv.retired?.includes(k.s.recipient)) throw new Error('These are old keys. Use the newest passphrase.'); const old = secrets!.recipient;
    await relock(k.s, { pass: k.pass, recovery: k.recovery }, p => ({ ...p, keysChanged: false, retired: [...p.retired ?? [], old], job: k.job === p.job?.verify ? p.job : k.job ? { sign: '', verify: k.job } : undefined, state: { ...p.state, seen: {}, pending: [...recs.value.keys()] } })); });
  syncing.value = { ...syncing.value, newKeys: false, error: '' }; await syncNow();
}
/** Deletes every saved report, on GitHub and here. Other devices drop theirs at the next sync. */
export async function dropReports() {
  if (isDemo.value) { reports.value = []; return; }
  await alone(async () => { if (priv.remote) { const gh = github(priv.remote), gone = (l: Map<string, string>) => [...l.keys()].filter(isReport); if (gone(await gh.list(REPORTS_ON || undefined)).length) await gh.swap(async l => ({ add: [], remove: gone(l) }), REPORTS_ON); } await keepReports([]); });
}
export async function disconnect() { clearTimeout(timer); await running?.catch(() => {}); priv.remote = undefined; await persist(); syncing.value = { ...syncing.value, on: false, repo: '', error: '' }; }
let running: Promise<void> | null = null, next: Promise<void> | null = null, timer: ReturnType<typeof setTimeout> | undefined;
const later = () => { clearTimeout(timer); if (priv.remote) timer = setTimeout(() => void syncNow(), 2500); };
export function syncNow(): Promise<void> {
  if (!priv.remote || !secrets || isDemo.value) return Promise.resolve(); if (running) return next ??= running.then(() => { next = null; return syncNow(); }); // one more round for changes made meanwhile
  syncing.value = { ...syncing.value, busy: true }; const s = secrets;
  running = (async () => { try {
    if (!(await github(priv.remote!).info()).private) throw new SyncError('Your data repository is public. Nothing was sent. Make it private in its GitHub settings, then sync again.');
    await shareKeys(s);
    const res = await sync(github(priv.remote!), { get recs() { return recs.value; }, secrets: s, dev: meta!.dev, job: priv.job?.verify, state: priv.state,
      apply: async l => { if (!secrets) throw new SyncError(''); const m = new Map(recs.value); if (merge(m, l).length) { clock = Math.max(clock, ...l.map(r => Math.min(r.u, Date.now() + 864e5))); recs.value = m; } }, save: async () => { if (secrets) await persist(); }, readFile: async id => { const l = await db.get<Uint8Array>('file:' + id); return l && C.unlockBytes(l, await C.localKeyOf(s)); },
      summary: money.value.settings.claude === undefined ? undefined : money.value.settings.claude ? JSON.stringify(summary(money.value), null, 1) : null,
      reports: { have: reports.value, save: keepReports } });
    if (secrets) { await persist(); syncing.value = { ...syncing.value, busy: false, error: '', last: Date.now(), bad: res.bad.length }; }
  } catch (e) { syncing.value = { ...syncing.value, busy: false, error: e instanceof SyncError ? e.message : 'Sync stopped unexpectedly. It will try again.' }; } finally { running = null; } })();
  return running;
}

// ---- exchange rates (public numbers, nothing about the person is sent)
export const ratesError = signal('');
export async function refresh() {
  await syncNow(); const m = money.value; if (isDemo.value || (m.rateDate && daysBetween(m.rateDate, now.value) < 1)) return;
  try {
    const q = await fetch(`https://api.frankfurter.dev/v1/latest?base=CZK&symbols=${Object.keys(CURRENCIES).filter(c => c !== 'CZK').join(',')}`); if (!q.ok) throw 0; const j = await q.json() as { date: string; rates: Record<string, number> };
    const rates = Object.fromEntries(Object.entries(j.rates).filter(([, r]) => r > 0).map(([c, r]) => [c, Math.round(1e6 / r) / 1e6])); if (!Object.keys(rates).length) throw 0; ratesError.value = '';
    if (secrets && !recs.value.has('rate:' + j.date)) await save([{ t: 'rate', id: 'rate:' + j.date, v: { date: j.date, rates, src: 'ECB' } }]);
  } catch { ratesError.value = "Couldn't load today's rates"; }
}

// ---- locks itself when left alone
let last = Date.now(); export const touch = () => { last = Date.now(); };
const minutes = () => recs.value.get('settings') ? (recs.value.get('settings')!.v as Kinds['settings']).lockMin ?? 5 : 5;
export function watch() {
  for (const e of ['pointerdown', 'keydown']) addEventListener(e, touch, { passive: true });
  const check = () => { if (phase.value !== 'open') return; if (!isDemo.value && Date.now() - last > minutes() * 60e3) return lock(); if (now.value !== today()) now.value = today(); };
  setInterval(check, 15e3); document.addEventListener('visibilitychange', () => { if (document.hidden) return; check(); if (phase.value === 'open') void refresh(); });
}
