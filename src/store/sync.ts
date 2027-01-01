// Sync: each save becomes its own locked and signed file. A device reads files it hasn't seen and keeps the newest version of each record.
//   keys/pass.age, keys/recovery.age, keys/public.json   how a new device gets in
//   ops/<time>-<device>-<random>.json                    changes made in the app
//   daily/<date>.json                                    written by the daily job; may only hold investments, their past and rates
//   files/<id>                                           documents
//   summary.json                                         only if Claude's access is switched on
//   reports/<date>.json                                checkups from the person's Claude advisor: readable, unsigned, only ever read here
//   trading212.json                                      today's holdings for Claude, written by the daily job; emptied here when access is off
import type { Rec, Recs } from '../core/model.ts';
import { b64, open, seal, signature, unb64, utf8, toText, verified, type Secrets } from './crypto.ts';
import type { GitHub } from './github.ts';
import { isReport, readReport, type SavedReport } from '../core/reports.ts';

export interface Pack { by: 'app' | 'job'; sig: string; data: string }
export interface PublicKeys { v: 1; recipient: string; job?: string; sig: string }
// The locked keys and the public file are signed as well, so nobody can swap them in the repository.
const pubText = (p: { recipient: string; job?: string }) => utf8(`${p.recipient}\n${p.job ?? ''}`);
export async function publicFile(recipient: string, job: string | undefined, sign: string) { return utf8(JSON.stringify({ v: 1, recipient, job, sig: await signature('keys/public.json', pubText({ recipient, job }), sign) } satisfies PublicKeys, null, 2)); }
export const publicOk = (p: PublicKeys, s: Secrets) => p.recipient === s.recipient ? verified('keys/public.json', pubText(p), p.sig, s.verify) : Promise.resolve(false);
export async function keyFile(path: string, locked: string, sign: string) { return utf8(JSON.stringify({ by: 'app', sig: await signature(path, utf8(locked), sign), data: locked } satisfies Pack)); }
export const readKeyFile = (raw: Uint8Array): Pack => JSON.parse(toText(raw));
export const keyFileOk = (path: string, p: Pack, s: Secrets) => verified(path, utf8(p.data), p.sig, s.verify);
const JOB_MAY = new Set(['snap', 'rate', 'act', 'past']);
const SQUASH_AT = 150;

export async function pack(path: string, recs: Rec[], s: Pick<Secrets, 'recipient' | 'sign'>, by: Pack['by'] = 'app'): Promise<Uint8Array> { const data = await seal(JSON.stringify({ v: 1, recs }), s.recipient); return utf8(JSON.stringify({ by, sig: await signature(path, data, s.sign), data: b64(data) } satisfies Pack)); }
/** Returns null for a file that is damaged, altered or not signed by the person's own devices or job. */
export async function unpack(path: string, raw: Uint8Array, s: Secrets, jobVerify?: string): Promise<Rec[] | null> {
  try {
    const p: Pack = JSON.parse(toText(raw)), data = unb64(p.data), job = p.by === 'job', key = job ? jobVerify : s.verify;
    if (!key || job !== path.startsWith('daily/') || !await verified(path, data, p.sig, key)) return null;
    const recs: Rec[] = JSON.parse(toText(await open(data, s.identity))).recs;
    return job ? recs.filter(r => JOB_MAY.has(r.t)) : recs;
  } catch { return null; }
}
export const opName = (dev: string, now = Date.now()) => `ops/${now}-${dev}-${b64(crypto.getRandomValues(new Uint8Array(6))).replace(/[+/]/g, '0')}.json`;

/** The branch the reports are on. It started as a copy of main, so its other files are old: nothing but reports/ may ever be read from it. */
export const REPORTS_ON = 'claude/project-thread-3x0ea5';
const MOST_REPORTS = 1500;
/** Reads the reports this device doesn't have yet, newest first, and forgets those that are gone. What it already got is kept when the connection drops halfway. */
export async function readReports(gh: GitHub, list: Map<string, string>, have: SavedReport[], save: (l: SavedReport[]) => Promise<void>) {
  const want = [...list].filter(([path]) => isReport(path)).sort((a, b) => a[0] < b[0] ? 1 : -1).slice(0, MOST_REPORTS), old = new Map(have.map(r => [r.path, r])), got = new Map<string, SavedReport>();
  const fresh = want.filter(([path, sha]) => { const o = old.get(path); if (o?.sha === sha) got.set(path, o); return o?.sha !== sha; }); if (!fresh.length && got.size === have.length) return;
  try { for (let i = 0; i < fresh.length; i += 6) await Promise.all(fresh.slice(i, i + 6).map(async ([path, sha]) => { const raw = await gh.read(sha); got.set(path, { path, sha, r: raw.length > 1e6 ? null : readReport(path, toText(raw)) }); })); }
  finally { await save(want.flatMap(([path]) => got.get(path) ?? old.get(path) ?? [])); }
}

export interface SyncState { seen: Record<string, string>; pending: string[]; files: string[] }
export interface Port { recs: Recs; secrets: Secrets; dev: string; job?: string; state: SyncState; apply: (r: Rec[]) => Promise<void>; save: (s: SyncState) => Promise<void>; readFile: (id: string) => Promise<Uint8Array | undefined>; summary?: string | null; reports?: { have: SavedReport[]; save: (l: SavedReport[]) => Promise<void> } }
export interface Result { got: number; sent: number; bad: string[] }

export async function sync(gh: GitHub, p: Port): Promise<Result> {
  const st = p.state, bad: string[] = []; let got = 0, sent = 0;
  let list = await gh.list();
  // read what others wrote
  const fresh = [...list].filter(([path, sha]) => /^(ops|base|daily)\//.test(path) && st.seen[path] !== sha).sort((a, b) => a[0] < b[0] ? -1 : 1);
  for (let i = 0; i < fresh.length; i += 6) await Promise.all(fresh.slice(i, i + 6).map(async ([path, sha]) => { const recs = await unpack(path, await gh.read(sha), p.secrets, p.job); if (!recs) { bad.push(path); return; } await p.apply(recs); got += recs.length; st.seen[path] = sha; }));
  for (const path of Object.keys(st.seen)) if (!list.has(path)) delete st.seen[path];
  // documents first, so no other device sees a document without its file
  for (const id of [...st.files]) { const f = await p.readFile(id); if (f && !list.has('files/' + id)) await gh.write('files/' + id, await seal(f, p.secrets.recipient)); st.files = st.files.filter(x => x !== id); await p.save(st); }
  // send own changes
  const ids = [...st.pending], recs = ids.flatMap(id => p.recs.get(id) ?? []);
  if (recs.length) { const path = opName(p.dev); await gh.write(path, await pack(path, recs, p.secrets)); const times = new Map(recs.map(r => [r.id, r.u])); st.pending = st.pending.filter(id => !times.has(id) || p.recs.get(id)!.u !== times.get(id)); sent = recs.length; }
  await p.save(st);
  const show = async (path: string, text: string | null) => { const old = list.get(path), want = text ?? '{"off":true}'; if ((text || old) && !(old && toText(await gh.read(old)) === want)) await gh.write(path, utf8(want), old); };
  if (p.summary !== undefined) await show('summary.json', p.summary);
  if (p.summary === null) await show('trading212.json', null);
  // an empty list means the branch is gone, and then the copies here stay
  if (p.reports) { const there = await gh.list(REPORTS_ON); if (there.size) await readReports(gh, there, p.reports.have, p.reports.save); }
  // many small files become one now and then
  const small = fresh.length ? [] : [...list.keys()].filter(x => /^(ops|base|daily)\//.test(x) && st.seen[x]);
  if (small.length > SQUASH_AT && !bad.length && !st.pending.length) { const path = `base/${Date.now()}-${p.dev}.json`; try { const data = await pack(path, [...p.recs.values()], p.secrets); await gh.swap(async () => ({ add: [{ path, data }], remove: small })); } catch { /* another device was writing; next time */ } }
  return { got, sent, bad };
}
