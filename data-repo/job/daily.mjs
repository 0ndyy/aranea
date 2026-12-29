// Runs once a day on GitHub. Reads Trading 212 (only reads: every call here is a GET) and exchange rates,
// locks the result with the public key, signs it and saves it in daily/. It can't unlock anything.
import { Encrypter } from 'age-encryption';
import { createHash, createPrivateKey, sign as edSign } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const wait = ms => new Promise(r => setTimeout(r, ms));
const T212 = 'https://live.trading212.com';
const CODES = 'EUR,USD,GBP,CHF,THB,PLN,HUF,JPY,SEK,NOK,DKK,CAD,AUD,TRY,RON';

async function read(f, url, headers = {}, tries = 4) {
  for (let i = 0; ; i++) {
    const q = await f(url, { headers }).catch(() => null);
    if (q?.ok) return q.json();
    if (q && [401, 403].includes(q.status)) throw new Error(q.status === 401 ? 'Trading 212 did not accept the key. Check the T212_KEY and T212_SECRET secrets.' : 'The Trading 212 key is missing a permission. It needs Account data and Portfolio.');
    if (i >= tries) throw new Error(`${new URL(url).host} did not answer (${q?.status ?? 'no connection'}).`);
    await wait(f.quick ? 0 : 6000 * (i + 1));
  }
}
export async function collect({ key, secret, now = new Date(), f = fetch }) {
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague' }).format(now), u = now.getTime(), recs = [], notes = [];
  if (key && secret) {
    const headers = { Authorization: 'Basic ' + Buffer.from(`${key}:${secret}`).toString('base64') };
    const sum = await read(f, `${T212}/api/v0/equity/account/summary`, headers), pos = await read(f, `${T212}/api/v0/equity/positions`, headers), cur = sum.currency;
    const items = pos.map(p => ({ id: p.instrument.ticker, name: p.instrument.name, cur: p.walletImpact.currency, value: p.walletImpact.currentValue, cost: p.walletImpact.totalCost }));
    const cash = (sum.cash?.availableToTrade ?? 0) + (sum.cash?.inPies ?? 0) + (sum.cash?.reservedForOrders ?? 0);
    if (cash >= 0.01) items.push({ id: 't212:cash', name: 'Cash, not invested', cur, value: cash, cash: true });
    const total = items.filter(i => i.cur === cur).reduce((a, i) => a + i.value, 0);
    recs.push({ id: `snap:t212:${date}`, t: 'snap', u, by: 'job', v: { acc: 't212', date, cur, total: Math.round(total * 100) / 100, items } });
  } else notes.push('No Trading 212 key yet, only exchange rates were saved.');
  try {
    const j = await read(f, `https://api.frankfurter.dev/v1/latest?base=CZK&symbols=${CODES}`, {}, 2), rates = Object.fromEntries(Object.entries(j.rates).filter(([, r]) => r > 0).map(([c, r]) => [c, Math.round(1e6 / r) / 1e6]));
    recs.push({ id: `rate:${j.date}`, t: 'rate', u, by: 'job', v: { date: j.date, rates, src: 'ECB' } });
  } catch (e) { notes.push('Exchange rates: ' + e.message); }
  return { date, recs, notes };
}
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
  const { date, recs, notes } = await collect({ key: process.env.T212_KEY?.trim(), secret: process.env.T212_SECRET?.trim() });
  notes.forEach(n => console.log(n));
  if (!recs.length) return;
  const path = `daily/${date}.json`; mkdirSync(new URL('daily/', root), { recursive: true });
  writeFileSync(new URL(path, root), await lock(path, recs, JSON.parse(readFileSync(pub, 'utf8')).recipient, process.env.JOB_SIGN_KEY.trim()));
  console.log('Saved.'); // never print amounts: logs aren't encrypted
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(e => { console.error(e.message); process.exit(1); });
