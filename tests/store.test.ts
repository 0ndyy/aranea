import 'fake-indexeddb/auto';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as C from '../src/store/crypto.ts';
import type { Rec } from '../src/core/model.ts';
import { REPORTS_ON } from '../src/store/sync.ts';
// @ts-ignore plain JS
import { allowed, collect, lock as jobLock } from '../data-repo/job/daily.mjs';

/** A pretend GitHub repository. */
class Repo { files = new Map<string, Uint8Array>(); /** The branch with the advisor's reports. */ side = new Map<string, Uint8Array>();
  on = (branch: string) => branch === 'main' ? this.files : branch === REPORTS_ON ? this.side : new Map<string, Uint8Array>(); private = true; fail = 0; writes = 0; empty = true;
  sha = (b: Uint8Array) => createHash('sha1').update(b).digest('hex');
  fetch = async (url: any, init: any = {}): Promise<Response> => {
    const u = new URL(String(url)), json = (x: unknown, s = 200) => new Response(JSON.stringify(x), { status: s });
    if (u.host !== 'api.github.com') return json({}, 500); if (this.fail) return json({}, this.fail);
    const p = decodeURIComponent(u.pathname).replace('/repos/me/data', '');
    if (p === '') return json({ private: this.private, default_branch: 'main', permissions: { push: true } });
    if (p === '/git/trees/HEAD') return this.files.size ? json({ tree: [...this.files].map(([path, b]) => ({ path, type: 'blob', sha: this.sha(b) })) }) : json({}, 409);
    if (p === '/git/trees/' + REPORTS_ON) return this.side.size ? json({ tree: [...this.side].map(([path, b]) => ({ path, type: 'blob', sha: this.sha(b) })) }) : json({}, 404);
    if (p.startsWith('/git/blobs/')) { const f = [...this.files.values(), ...this.side.values()].find(b => this.sha(b) === p.slice(11)); return f ? new Response(f as Uint8Array<ArrayBuffer>) : json({}, 404); }
    if (p.startsWith('/contents/') && init.method === 'PUT') { const b = JSON.parse(init.body), k = p.slice(10), old = this.files.get(k); if (old && b.sha !== this.sha(old)) return json({}, 409); this.files.set(k, C.unb64(b.content)); this.head++; this.writes++; return json({}, 201); }
    // the plumbing behind one-step changes: a commit is a full copy of the files
    if (p.startsWith('/git/ref/heads/')) return json({ object: { sha: `c${this.head}@${p.slice(15)}` } }); if (p.startsWith('/git/commits/')) return json({ tree: { sha: 't@' + p.split('@')[1] } }); if (p.startsWith('/git/trees/t@')) return json({ tree: [...this.on(p.slice(13))].map(([path, b]) => ({ path, type: 'blob', sha: this.sha(b) })) });
    const b = init.body ? JSON.parse(init.body) : {}, id = () => 'x' + ++this.n;
    if (p === '/git/blobs') { const d = C.unb64(b.content); this.loose.set(this.sha(d), d); return json({ sha: this.sha(d) }, 201); }
    if (p === '/git/trees') { const f = new Map(this.on(b.base_tree.slice(2))), k = id(); for (const t of b.tree) t.sha ? f.set(t.path, this.loose.get(t.sha)!) : f.delete(t.path); this.trees.set(k, f); return json({ sha: k }, 201); }
    if (p === '/git/commits') { const k = id(); this.trees.set(k, this.trees.get(b.tree)!); this.parents.set(k, b.parents[0]); return json({ sha: k }, 201); }
    if (p.startsWith('/git/refs/heads/')) { const x = p.slice(16); if (this.dropPatch || this.parents.get(b.sha) !== `c${this.head}@${x}`) return json({}, 422); if (x === 'main') this.files = this.trees.get(b.sha)!; else this.side = this.trees.get(b.sha)!; this.head++; if (this.lostAnswer) { this.lostAnswer = false; throw new TypeError('network'); } return json({}); }
    return json({}, 404); };
  head = 0; n = 0; loose = new Map<string, Uint8Array>(); trees = new Map<string, Map<string, Uint8Array>>(); parents = new Map<string, string>(); dropPatch = false; lostAnswer = false;
}
let repo: Repo; const remote = { repo: 'me/data', token: 't' };
const device = async () => { vi.resetModules(); const { IDBFactory } = await import('fake-indexeddb'); (globalThis as any).indexedDB = new IDBFactory(); const d = await import('../src/store/app.ts'); used.push(d); return d; };
const used: { disconnect: () => Promise<void> }[] = []; afterEach(async () => { for (const d of used.splice(0)) await d.disconnect(); });
beforeEach(() => { repo = new Repo(); vi.stubGlobal('fetch', repo.fetch); vi.stubGlobal('location', { search: '', protocol: 'https:', hostname: 'x', reload() {} }); });
const thing = (id: string, name: string, amt = 1) => ({ t: 'thing' as const, id, v: { name, cur: 'CZK', amt, date: '2027-01-01' } });
const PASS = 'one two three four five six';

describe('locking', () => {
  it('passphrases and codes look right', () => { expect(C.newPassphrase().split(' ').length).toBe(6); expect(C.newRecovery()).toMatch(/^([A-Z0-9]{5}-){5}[A-Z0-9]{5}$/); expect(C.newPassphrase()).not.toBe(C.newPassphrase()); });
  it('a wrong passphrase does not open it', async () => { const s = await C.newSecrets(), w = await C.wrap(s, 'a', 10); await expect(C.unwrap(w, 'b')).rejects.toThrow(); expect((await C.unwrap(w, 'a')).identity).toBe(s.identity); });
});
describe('two devices', () => {
  it('syncs both ways, unlocks again, keeps files unreadable, and handles offline edits', async () => {
    const a = await device(); await a.boot(); expect(a.phase.value).toBe('welcome'); const code = C.newRecovery(); await a.create(PASS, code);
    await a.save([thing('thing:1', 'Laptop secret-word')]); await a.connect(remote); expect(a.syncing.value.error).toBe('');
    for (const [k, f] of repo.files) expect(C.toText(f), k).not.toContain('secret-word');
    const dbA = indexedDB;
    const b = await device(); await b.boot(); await expect(b.join(remote, 'wrong words')).rejects.toThrow("doesn't fit"); await b.join(remote, code.toLowerCase()); await b.syncNow();
    expect(b.recs.value.get('thing:1')!.v).toMatchObject({ name: 'Laptop secret-word' });
    await b.save([thing('thing:1', 'Laptop B', 5), thing('thing:2', 'Bike')]); await a.save([thing('thing:3', 'Camera')]);
    await b.syncNow(); await a.syncNow(); await b.syncNow();
    expect([...a.recs.value.keys()].sort()).toEqual([...b.recs.value.keys()].sort()); expect(a.recs.value.get('thing:1')!.v).toMatchObject({ name: 'Laptop B' });
    await a.remove(['thing:2']); await a.syncNow(); await b.syncNow(); expect(b.money.value.things.map(t => t.id)).not.toContain('thing:2');
    repo.fail = 401; await a.save([thing('thing:4', 'Desk')]); await a.syncNow(); expect(a.syncing.value.error).toContain('token'); repo.fail = 0; await a.syncNow(); await b.syncNow(); expect(b.recs.value.has('thing:4')).toBe(true);
    // lock and open again from what is stored on the device
    (globalThis as any).indexedDB = dbA; a.lock(); await new Promise(r => setTimeout(r, 20)); expect(a.recs.value.size).toBe(0); await expect(a.unlock('nope')).rejects.toThrow(); await a.unlock('  One two THREE four five six '); expect(a.recs.value.has('thing:4')).toBe(true);
    // a passphrase changed on one device reaches the other
    await a.changePass('new pass words here'); await a.syncNow(); await b.syncNow(); b.lock(); await new Promise(r => setTimeout(r, 20)); await b.unlock('new pass words here'); expect(b.phase.value).toBe('open');
  }, 60000);
  it('brings the advisor\'s reports to every device, keeps them locked there, and deletes them everywhere', async () => {
    const put = (day: string, o = {}) => repo.side.set(`reports/${day}.json`, C.utf8(JSON.stringify({ v: 1, date: day, kinds: ['daily'], title: 'Made up ' + day, text: 'secret-report', ...o }))), titles = (d: any) => d.reports.value.map((x: any) => x.r?.title);
    const a = await device(); await a.boot(); await a.create(PASS, C.newRecovery()); await a.connect(remote); // the branch also holds old copies of other files, and none of them may be read or touched
    const rest = () => ['ops/1-x.json', 'keys/public.json', 'summary.json'].map(k => C.toText(repo.side.get(k)!)).join();
    repo.side.set('ops/1-x.json', C.utf8('old copy')); repo.side.set('keys/public.json', C.utf8('{}')); repo.side.set('summary.json', C.utf8('old')); repo.files.set('reports/2026-12-01.json', C.utf8('{}')); put('2026-12-30'); put('2026-12-31'); put('2026-12-29', { v: 9 }); repo.side.set('reports/notes.txt', C.utf8('x')); await a.syncNow();
    expect(a.syncing.value).toMatchObject({ error: '', bad: 0 }); expect(titles(a)).toEqual(['Made up 2026-12-31', 'Made up 2026-12-30', undefined]);
    const db = await import('../src/store/db.ts'), raw = await db.get<Uint8Array>('reports'); expect(C.toText(raw!)).not.toContain('secret-report');
    const writes = repo.writes; put('2026-12-31', { title: 'Better' }); repo.side.delete('reports/2026-12-30.json'); await a.syncNow(); expect(titles(a)).toEqual(['Better', undefined]); expect(repo.writes).toBe(writes); // only ever reads them
    await a.newKeys('six other words made for this', C.newRecovery()); expect(repo.side.has('reports/2026-12-31.json')).toBe(true); a.lock(); await new Promise(r => setTimeout(r, 20)); expect(a.reports.value).toEqual([]); repo.fail = 500; await a.unlock('six other words made for this'); expect(titles(a)).toEqual(['Better', undefined]); repo.fail = 0; await a.syncNow();
    await a.dropReports(); expect(a.reports.value).toEqual([]); expect([...repo.side.keys()].filter(k => k.startsWith('reports/'))).toEqual(['reports/notes.txt']); expect(rest()).toBe('old copy,{},old'); expect(repo.files.has('reports/2026-12-01.json')).toBe(true); await a.syncNow(); expect(a.syncing.value.error).toBe(''); expect(a.reports.value).toEqual([]);
    put('2026-12-31'); await a.syncNow(); repo.side = new Map(); await a.syncNow(); expect(a.syncing.value.error).toBe(''); expect(titles(a)).toEqual(['Made up 2026-12-31']); // the branch was deleted, the copies stay
  }, 60000);
  it('a passphrase changed in the middle of a sync is never undone', async () => {
    const a = await device(); await a.boot(); await a.create(PASS, C.newRecovery()); await a.connect(remote);
    for (const wait of [0, 2, 5, 10, 20]) { const run = a.syncNow(); await new Promise(r => setTimeout(r, wait)); const p = 'changed while syncing ' + wait; await a.changePass(p); await run; await a.syncNow(); a.lock(); await new Promise(r => setTimeout(r, 20)); await expect(a.unlock(PASS)).rejects.toThrow(); await a.unlock(p); }
  }, 90000);
  it('ignores altered, moved and forged files', async () => {
    const a = await device(); await a.boot(); await a.create(PASS, C.newRecovery()); await a.save([thing('thing:1', 'Real')]); await a.connect(remote);
    const [k, f] = [...repo.files].find(([k]) => k.startsWith('ops/'))!; repo.files.set('ops/9-evil-x.json', f); const j = JSON.parse(C.toText(f)); j.data = j.data.slice(0, -8) + 'AAAAAAA='; repo.files.set('ops/8-evil-y.json', C.utf8(JSON.stringify(j))); void k;
    const { recipient } = JSON.parse(C.toText(repo.files.get('keys/public.json')!)); const evil = await C.newSignKey(); const bad: Rec = { id: 'thing:9', t: 'thing', u: 9e15, by: 'x', v: { name: 'Fake', cur: 'CZK', amt: 1, date: '2027-01-01' } };
    repo.files.set('daily/2027-01-01.json', C.utf8(await jobLock('daily/2027-01-01.json', [bad], recipient, evil.sign)));
    await a.syncNow(); expect(a.syncing.value.bad).toBe(3); expect(a.recs.value.has('thing:9')).toBe(false);
  }, 60000);
  it('refuses a public repository and a repository of another setup', async () => {
    const a = await device(); await a.boot(); await a.create(PASS, C.newRecovery()); repo.private = false; await expect(a.connect(remote)).rejects.toThrow('public'); repo.private = true; await a.connect(remote);
    const b = await device(); await b.boot(); await b.create(PASS, C.newRecovery()); await expect(b.connect(remote)).rejects.toThrow('another');
  }, 60000);
  it('shares the summary only when switched on, and takes it back', async () => {
    const a = await device(); await a.boot(); await a.create(PASS, C.newRecovery()); await a.connect(remote); expect(repo.files.has('summary.json')).toBe(false);
    await a.patch('settings', 'settings', { claude: true }); await a.syncNow(); expect(JSON.parse(C.toText(repo.files.get('summary.json')!)).netWorth).toBeTruthy(); const w = repo.writes; await a.syncNow(); expect(repo.writes).toBe(w);
    repo.files.set('trading212.json', C.utf8('{"total":1}')); await a.syncNow(); expect(C.toText(repo.files.get('trading212.json')!)).toBe('{"total":1}'); expect(a.syncing.value.bad).toBe(0);
    await a.patch('settings', 'settings', { claude: false }); await a.syncNow(); expect(C.toText(repo.files.get('summary.json')!)).toBe('{"off":true}');
    expect(C.toText(repo.files.get('trading212.json')!)).toBe('{"off":true}'); const off = repo.writes; await a.syncNow(); expect(repo.writes).toBe(off);
  }, 60000);
});
describe('new keys', () => {
  const NEW = 'fresh words nobody ever heard before', wait = () => new Promise(r => setTimeout(r, 20));
  const pair = async () => { const a = await device(); await a.boot(); await a.create(PASS, C.newRecovery()); await a.save([thing('thing:1', 'Laptop')]); await a.connect(remote); const f = await a.saveFile(new File(['receipt'], 'r.pdf', { type: 'application/pdf' })); await a.syncNow(); await a.syncNow(); const dbA = indexedDB; const b = await device(); await b.boot(); await b.join(remote, PASS); await b.syncNow(); return { a, b, f, dbA, dbB: indexedDB }; };
  it('locks everything again, and the other device follows without losing its changes', async () => {
    const { a, b, f, dbA } = await pair(), code = C.newRecovery(), before = JSON.parse(C.toText(repo.files.get('keys/public.json')!)).recipient, oldFile = repo.files.get('files/' + f.id)!, oldPass = JSON.parse(C.toText(repo.files.get('keys/pass.age')!)).data, old = await C.unwrap(oldPass, PASS), job = a.jobKeys.value!.sign;
    await a.newKeys(NEW, code); expect(a.syncing.value).toMatchObject({ error: '', bad: 0 }); expect(a.jobKeys.value!.sign).toBe(job);
    const pub = JSON.parse(C.toText(repo.files.get('keys/public.json')!)); expect(pub.recipient).not.toBe(before); expect(repo.files.get('files/' + f.id)).not.toEqual(oldFile); expect([...repo.files.keys()].filter(k => /^(ops|daily)/.test(k))).toEqual([]);
    for (const [k, v] of repo.files) if (/^(base|files)/.test(k)) await expect(C.open(k.startsWith('files') ? v : C.unb64(JSON.parse(C.toText(v)).data), old.identity), k).rejects.toThrow(); // the old key opens nothing that is there now
    (globalThis as any).indexedDB = dbA; a.lock(); await wait(); await expect(a.unlock(PASS)).rejects.toThrow(); await a.unlock(NEW); expect(a.recs.value.has('thing:1')).toBe(true); expect(await (await a.readFile(f.id, 'application/pdf')).text()).toBe('receipt'); a.lock(); await wait(); await a.unlock(code);
    const n = repo.files.size; await b.save([thing('thing:2', 'Bike')]); await b.syncNow(); expect(b.syncing.value.newKeys).toBe(true); expect(repo.files.size).toBe(n); // sends nothing with the old keys
    await expect(b.takeKeys(PASS)).rejects.toThrow("doesn't fit"); await b.takeKeys(NEW); expect(b.syncing.value).toMatchObject({ error: '', newKeys: false }); await a.syncNow(); expect(a.recs.value.has('thing:2')).toBe(true); expect(await (await b.readFile(f.id, 'application/pdf')).text()).toBe('receipt'); b.lock(); await wait(); await b.unlock(NEW);
    // the old key file put back by someone is refused
    repo.files.set('keys/public.json', C.utf8(JSON.stringify({ ...pub, recipient: before }))); await a.syncNow(); expect(a.syncing.value.error).toMatch(/someone else/); expect(a.syncing.value.newKeys).toBeFalsy();
  }, 120000);
  it('a stop halfway loses nothing', async () => {
    const { a, dbA } = await pair(); (globalThis as any).indexedDB = dbA; repo.dropPatch = true; const files = new Map(repo.files); await expect(a.newKeys(NEW, C.newRecovery())).rejects.toThrow(); expect(repo.files).toEqual(files); repo.dropPatch = false; a.lock(); await wait(); await a.unlock(PASS); await a.syncNow(); expect(a.syncing.value.error).toBe('');
    repo.lostAnswer = true; await expect(a.newKeys(NEW, C.newRecovery())).rejects.toThrow(); a.lock(); await wait(); await a.unlock(PASS); await a.save([thing('thing:9', 'Late')]); await a.syncNow(); expect(a.syncing.value.newKeys).toBe(true); await a.takeKeys(NEW); expect(a.syncing.value.error).toBe(''); expect(a.recs.value.has('thing:1') && a.recs.value.has('thing:9')).toBe(true);
  }, 120000);
  it('works without GitHub, and the daily job goes on with its own key', async () => {
    const a = await device(); await a.boot(); await a.create(PASS, C.newRecovery()); await a.save([thing('thing:1', 'Laptop')]); await a.newKeys(NEW, C.newRecovery()); await a.connect(remote); const { recipient } = JSON.parse(C.toText(repo.files.get('keys/public.json')!)), path = 'daily/2027-01-05.json';
    repo.files.set(path, C.utf8(await jobLock(path, [{ id: 'rate:2027-01-05', t: 'rate', u: 1, by: 'job', v: { date: '2027-01-05', rates: { EUR: 25 }, src: 'ECB' } }], recipient, a.jobKeys.value!.sign))); await a.syncNow(); expect(a.syncing.value).toMatchObject({ error: '', bad: 0 }); expect(a.recs.value.has('rate:2027-01-05')).toBe(true); a.lock(); await wait(); await a.unlock(NEW); expect(a.recs.value.has('thing:1')).toBe(true);
  }, 90000);
});
describe('safety', () => {
  it('stops syncing when the data repository becomes public', async () => { const a = await device(); await a.boot(); await a.create(PASS, C.newRecovery()); await a.connect(remote); const n = repo.files.size; repo.private = false; await a.save([{ t: 'thing', id: 'thing:x', v: { name: 'X', cur: 'CZK', amt: 1, date: '2027-01-01' } }]); await a.syncNow(); expect(a.syncing.value.error).toMatch(/public/); expect(repo.files.size).toBe(n); repo.private = true; await a.syncNow(); expect(a.syncing.value.error).toBe(''); expect(repo.files.size).toBeGreaterThan(n); }, 60000);
  it('a saved web page can never run as part of the app', async () => { const a = await device(); await a.boot(); await a.create(PASS, C.newRecovery()); const f = await a.saveFile(new File(['<script>1</script>'], 'x.html', { type: 'text/html' })); expect((await a.readFile(f.id, 'text/html')).type).toBe('application/octet-stream'); expect((await a.readFile(f.id, 'image/svg+xml')).type).toBe('application/octet-stream'); expect((await a.readFile(f.id, 'application/pdf')).type).toBe('application/pdf'); }, 60000);
  it('refuses easy passphrases, never its own', () => { for (const x of ['short', 'aaaaaaaaaaaaaaaa', 'abcabcabcabcabcabc', '12345678901234567890', 'heslo heslo heslo heslo']) expect(C.weakPass(x), x).not.toBe(''); for (let i = 0; i < 300; i++) expect(C.weakPass(C.newPassphrase())).toBe(''); expect(C.weakPass('zelená žába skáče přes plot')).toBe(''); });
});
describe('daily job', () => {
  const answers: Record<string, unknown> = { '/api/v0/equity/account/summary': { currency: 'EUR', cash: { availableToTrade: 10, inPies: 5, reservedForOrders: 0 }, totalValue: 115 }, '/api/v0/equity/positions': [{ quantity: 2, currentPrice: 9, instrument: { ticker: 'VWCEd_EQ', name: 'Vanguard', currency: 'EUR' }, walletImpact: { currency: 'EUR', currentValue: 100, totalCost: 80 } }], '/v1/latest': { date: '2027-01-04', rates: { EUR: 0.04 } } };
  it('reads Trading 212, and the app accepts it but only for investments and rates', async () => {
    const calls: string[] = []; const f: any = async (u: string, i: any) => { calls.push((i.method ?? 'GET')); return new Response(JSON.stringify(answers[new URL(u).pathname])); }; f.quick = true;
    const { date, recs } = await collect({ key: 'k', secret: 's', now: new Date('2027-01-04T21:30:00Z'), f }); expect(date).toBe('2027-01-04'); expect(recs[0].v).toMatchObject({ total: 115, cur: 'EUR' }); expect(recs[1].v.rates.EUR).toBe(25); expect(new Set(calls)).toEqual(new Set(['GET']));
    const a = await device(); await a.boot(); await a.create(PASS, C.newRecovery()); await a.connect(remote); const { recipient } = JSON.parse(C.toText(repo.files.get('keys/public.json')!)), path = `daily/${date}.json`;
    repo.files.set(path, C.utf8(await jobLock(path, [...recs, { id: 'thing:7', t: 'thing', u: 1, by: 'job', v: {} }], recipient, a.jobKeys.value!.sign))); await a.syncNow(); expect(a.syncing.value).toMatchObject({ error: '', bad: 0 });
    expect(a.recs.value.has('snap:t212:2027-01-04')).toBe(true); expect(a.recs.value.has('thing:7')).toBe(false);
  }, 60000);
  it('leaves Claude holdings with tickers and share counts, and nothing about orders', async () => {
    const more: Record<string, unknown> = { ...answers, '/api/v0/equity/orders': [{ id: 987, ticker: 'VWCEd_EQ', side: 'BUY', quantity: 3, type: 'LIMIT' }] }, f: any = async (u: string) => new Response(JSON.stringify(more[new URL(u).pathname] ?? [])); f.quick = true;
    const { open, recs } = await collect({ key: 'k', secret: 's', now: new Date('2027-01-04T21:30:00Z'), f }); expect(recs[0].v.waiting).toHaveLength(1);
    expect(open).toMatchObject({ read: '2027-01-04T21:30:00.000Z', currency: 'EUR', total: 115, cash: 15, pies: [], holdings: [{ ticker: 'VWCEd_EQ', name: 'Vanguard', shares: 2, value: 100, cost: 80, gain: 20 }] }); expect(JSON.stringify(open)).not.toMatch(/987|LIMIT|limit/);
    expect((await collect({ now: new Date(), f })).open).toBe(null);
    expect(['{"netWorth":{}}', '{"off":true}', '', 'null'].map(allowed)).toEqual([true, false, false, false]);
  });
  it('explains a refused key without printing it', async () => { const f: any = async () => new Response('', { status: 401 }); f.quick = true; await expect(collect({ key: 'SECRETKEY', secret: 's', f })).rejects.toThrow(/^(?!.*SECRETKEY).*did not accept/); });
});
