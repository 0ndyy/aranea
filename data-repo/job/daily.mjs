// Runs once a day on GitHub. Reads Trading 212 (only reads: every call here is a GET), exchange rates and public prices,
// locks the result with the public key, signs it and saves it in daily/. It can't unlock anything.
// While Claude's access is on in the app, today's holdings are also saved unlocked in trading212.json.
import { Encrypter } from 'age-encryption';
import { createHash, createPrivateKey, sign as edSign } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { dayOf, fromDividend, fromMove, fromOrder, near, pastRates, rebuild } from './past.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms));
const T212 = 'https://live.trading212.com';
const CODES = 'EUR,USD,GBP,CHF,THB,PLN,HUF,JPY,SEK,NOK,DKK,CAD,AUD,TRY,RON';

/** Which permission a page of Trading 212 needs, the way its key screen names it. */
const NEEDS = [['account', 'Account data'], ['positions', 'Portfolio'], ['history/orders', 'History - Orders'], ['history/dividends', 'History - Dividends'], ['history/transactions', 'History - Transactions'], ['pies', 'Pies - Read'], ['orders', 'Orders - Read']];
async function read(f, url, headers = {}, tries = 4) {
  for (let i = 0; ; i++) {
    const q = await f(url, { headers }).catch(() => null);
    if (q?.ok) return q.json();
    if (url.startsWith(T212) && q?.status === 401) throw new Error('Trading 212 did not accept the key. Check the T212_KEY and T212_SECRET secrets.');
    if (url.startsWith(T212) && q?.status === 403) { const lack = NEEDS.find(([p]) => url.includes('/equity/' + p))?.[1] ?? 'a permission'; throw Object.assign(new Error(`The Trading 212 key is missing a permission: ${lack}.`), { lack }); }
    if (i >= tries || (q && q.status !== 429 && q.status < 500)) throw new Error(`${new URL(url).host} did not answer (${q?.status ?? 'no connection'}).`);
    const reset = +(q?.headers?.get?.('x-ratelimit-reset') ?? 0) * 1000 - Date.now(); await wait(f.quick ? 0 : reset > 0 && reset < 90e3 ? reset + 500 : 6000 * (i + 1));
  }
}
/** One page after another, newest first. `full` reads everything, otherwise the newest page is enough. */
async function pages(f, path, headers, full) {
  const out = [], seen = new Set(); let next = `${path}?limit=50`;
  while (next && !seen.has(next) && seen.size < 400) { seen.add(next); const j = await read(f, T212 + next, headers); out.push(...j.items ?? []); const n = j.nextPagePath; next = !full || !n ? '' : n.startsWith('/') ? n : `${path}?${n.replace(/^\?/, '')}`; }
  return out;
}
/** @param full also read everything that ever happened and work out the value of past days */
export async function collect({ key, secret, now = new Date(), f = fetch, full = false }) {
  const date = dayOf(now), u = now.getTime(), recs = [], past = [], notes = []; let open = null; const rec = (t, id, v) => ({ id, t, u, by: 'job', v });
  if (key && secret) {
    const headers = { Authorization: 'Basic ' + Buffer.from(`${key}:${secret}`).toString('base64') }, api = T212 + '/api/v0/equity', lacks = [];
    const sum = await read(f, `${api}/account/summary`, headers), pos = await read(f, `${api}/positions`, headers), cur = sum.currency;
    // anything below is extra: when a part is missing, the day's value is saved anyway
    const extra = async (what, get, none) => { try { return await get(); } catch (e) { if (e.lack) lacks.push(e.lack); notes.push(`${what}: ${e.message}`); return none; } };
    const items = pos.map(p => ({ id: p.instrument.ticker, name: p.instrument.name, cur: p.walletImpact.currency, value: p.walletImpact.currentValue, cost: p.walletImpact.totalCost, ...(p.quantity ? { qty: p.quantity } : {}) }));
    const free = (sum.cash?.availableToTrade ?? 0) + (sum.cash?.inPies ?? 0) + (sum.cash?.reservedForOrders ?? 0);
    if (free >= 0.01) items.push({ id: 't212:cash', name: 'Cash, not invested', cur, value: free, cash: true });
    const total = Math.round(items.filter(i => i.cur === cur).reduce((a, i) => a + i.value, 0) * 100) / 100, called = new Map(pos.map(p => [p.instrument.ticker, p.instrument.name]));
    const pies = await extra('Pies', async () => { const out = []; for (const p of await read(f, `${api}/pies`, headers)) { const d = await read(f, `${api}/pies/${p.id}`, headers), s = d.settings ?? {}; out.push({ id: String(p.id), name: s.name || 'Pie', value: p.result?.priceAvgValue ?? 0, cost: p.result?.priceAvgInvestedValue ?? 0, cash: p.cash || undefined, goal: s.goal || undefined, div: p.dividendDetails?.gained || undefined, items: (d.instruments ?? []).map(i => ({ id: i.ticker, value: i.result?.priceAvgValue ?? 0, cost: i.result?.priceAvgInvestedValue ?? 0, share: i.currentShare, want: i.expectedShare })) }); } return out; }, null);
    const waiting = await extra('Waiting orders', async () => (await read(f, `${api}/orders`, headers)).map(o => ({ id: String(o.id), name: o.instrument?.name ?? called.get(o.ticker) ?? o.ticker, side: o.side === 'SELL' || o.quantity < 0 ? 'sell' : 'buy', type: String(o.type ?? '').toLowerCase().replace('_', ' '), qty: o.quantity ? Math.abs(o.quantity) : undefined, amt: o.value ? Math.abs(o.value) : undefined, cur: o.currency, at: o.limitPrice ?? o.stopPrice ?? undefined })), null);
    const one = async (what, path, make) => extra(what, async () => (await pages(f, `/api/v0/equity/history/${path}`, headers, full)).flatMap(x => { const a = make(x); return a ? [{ ...a, isin: x.order?.instrument?.isin ?? x.instrument?.isin }] : []; }), null);
    const orders = await one('Past orders', 'orders', fromOrder), dividends = await one('Dividends', 'dividends', fromDividend), moves = await one('Deposits', 'transactions', fromMove);
    const acts = [...new Map([...orders ?? [], ...dividends ?? [], ...moves ?? []].map(a => [a.id, a])).values()];
    const snap = { acc: 't212', date, cur, total, items, ...(pies?.length ? { pies } : {}), ...(waiting?.length ? { waiting } : {}), ...(lacks.length ? { lacks } : {}) };
    recs.push(rec('snap', `snap:t212:${date}`, snap));
    open = readable({ ...snap, pies }, new Map(pos.map(p => [p.instrument.ticker, p.instrument.isin])), now);
    (full ? past : recs).push(...acts.map(a => rec('act', a.id, a.v)));
    if (full && orders && moves && acts.length) await extra('Past values', async () => {
      const from = acts.map(a => a.v.date).sort()[0], quiet = async url => { if (!f.quick) await wait(700); return read(f, url, { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64)', Accept: 'application/json' }, 2); };
      const rates = await pastRates(quiet, from, date, ['CZK', ...CODES.split(',')]).catch(() => { notes.push('Past exchange rates could not be read.'); return []; });
      const fx = (a, b, d) => { if (a === b) return 1; const r = near(rates, d); return r?.[a] && r[b] ? r[b] / r[a] : NaN; };
      // one rate a week is enough for amounts from the past
      const weeks = new Map(); for (const [d, r] of rates) if (r.CZK && d < date) weeks.set(Math.floor((Date.parse(d) / 864e5 + 3) / 7), [d, r]);
      for (const [d, r] of weeks.values()) past.push(rec('rate', `rate:${d}`, { date: d, src: 'ECB', rates: Object.fromEntries(Object.entries(r).filter(([c, x]) => c !== 'CZK' && x > 0).map(([c, x]) => [c, Math.round(1e6 * r.CZK / x) / 1e6])) }));
      const isins = new Map(pos.map(p => [p.instrument.ticker, p.instrument.isin])), v = await rebuild({ acts, date, cur, get: quiet, fx, now: { cash: free, items: items.filter(i => !i.cash).map(i => ({ ...i, isin: isins.get(i.id) })) } });
      if (v) { past.push(rec('past', 'past:t212', v)); notes.push(`Past values: ${v.items.filter(i => i.by === 'market').length} of ${v.items.length} with market prices.`); }
    }, null);
  } else notes.push('No Trading 212 key yet, only exchange rates were saved.');
  try {
    const j = await read(f, `https://api.frankfurter.dev/v1/latest?base=CZK&symbols=${CODES}`, {}, 2), rates = Object.fromEntries(Object.entries(j.rates).filter(([, r]) => r > 0).map(([c, r]) => [c, Math.round(1e6 / r) / 1e6]));
    recs.push(rec('rate', `rate:${j.date}`, { date: j.date, rates, src: 'ECB' }));
  } catch (e) { notes.push('Exchange rates: ' + e.message); }
  return { date, recs, past, notes, open };
}
const r2 = x => Math.round(x * 100) / 100;
/** What Claude may read about one day at Trading 212: holdings and pies, no orders, payments or account number. */
export function readable({ cur, total, items, pies }, isins, now) {
  return {
    about: `Trading 212 holdings, written by the nightly job. Read-only. Amounts are in ${cur} unless a holding names another currency.`,
    read: now.toISOString(), currency: cur, total: r2(total), cash: r2(items.filter(i => i.cash).reduce((a, i) => a + i.value, 0)),
    holdings: items.filter(i => !i.cash).map(i => ({ ticker: i.id, isin: isins.get(i.id) ?? null, name: i.name, shares: i.qty ?? null, currency: i.cur, value: r2(i.value), cost: r2(i.cost), gain: r2(i.value - i.cost) })),
    // null when pies could not be read, which is not the same as having none
    pies: pies && pies.map(p => ({ name: p.name, value: r2(p.value), cost: r2(p.cost), parts: p.items.map(i => ({ ticker: i.id, value: r2(i.value), cost: r2(i.cost) })) })),
  };
}
/** Claude's access is on when the app has left a summary that isn't switched off. */
export const allowed = text => { try { const s = JSON.parse(text); return !!s && typeof s === 'object' && !s.off; } catch { return false; } };
export async function lock(path, recs, recipient, signKey) {
  const e = new Encrypter(); e.addRecipient(recipient);
  const data = await e.encrypt(JSON.stringify({ v: 1, recs }));
  const msg = Buffer.concat([Buffer.from(`aranea1\n${path}\n`), createHash('sha256').update(data).digest()]);
  const sig = edSign(null, msg, createPrivateKey({ key: Buffer.from(signKey, 'base64'), format: 'der', type: 'pkcs8' })).toString('base64');
  return JSON.stringify({ by: 'job', sig, data: Buffer.from(data).toString('base64') });
}
async function main() {
  const root = new URL('../', import.meta.url), pub = new URL('keys/public.json', root);
  if (!existsSync(pub)) { console.log('The app is not connected to this repository yet. Nothing to do.'); return; }
  if (!process.env.JOB_SIGN_KEY) { console.log('The JOB_SIGN_KEY secret is missing. Nothing to do.'); return; }
  // the past is read again once a week, and whenever the person starts the job by hand
  const dir = new URL('daily/', root); mkdirSync(dir, { recursive: true });
  const old = readdirSync(dir).filter(n => /^history-\d{4}-\d\d-\d\d\.json$/.test(n)), full = process.env.GITHUB_EVENT_NAME === 'workflow_dispatch' || !old.some(n => Date.now() - Date.parse(n.slice(8, 18)) < 6.5 * 864e5);
  const { date, recs, past, notes, open } = await collect({ key: process.env.T212_KEY?.trim(), secret: process.env.T212_SECRET?.trim(), full });
  notes.forEach(n => console.log(n));
  const recipient = JSON.parse(readFileSync(pub, 'utf8')).recipient, put = async (name, l) => writeFileSync(new URL(name, dir), await lock('daily/' + name, l, recipient, process.env.JOB_SIGN_KEY.trim()));
  if (recs.length) await put(`${date}.json`, recs);
  if (past.length) { for (const n of old) rmSync(new URL(n, dir)); await put(`history-${date}.json`, past); }
  const file = new URL('trading212.json', root), sum = new URL('summary.json', root);
  if (!existsSync(sum) || !allowed(readFileSync(sum, 'utf8'))) { if (existsSync(file)) writeFileSync(file, '{"off":true}'); }
  else if (open) writeFileSync(file, JSON.stringify(open, null, 1));
  console.log('Saved.'); // never print amounts: logs aren't encrypted
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(e => { console.error(e.message); process.exit(1); });
