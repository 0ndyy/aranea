// The daily job against a made-up Trading 212 account whose real past is known. Invented funds and amounts only.
import { describe, expect, it } from 'vitest';
// @ts-ignore plain JS
import { collect } from '../data-repo/job/daily.mjs';
import { compute } from '../src/core/compute.ts';
import { merge, type Kinds, type Rec, type Recs } from '../src/core/model.ts';

const day = (n: number) => new Date(Date.UTC(2026, 0, 5 + n)).toISOString().slice(0, 10), LAST = 280, at = (n: number) => day(n) + 'T12:00:00.000Z';
const weekend = (n: number) => [0, 6].includes(new Date(day(n)).getUTCDay());
const price = { FUNDd_EQ: (n: number) => 100 + n * 0.1 + Math.sin(n / 9) * 3, SHAR_US_EQ: (n: number) => (n < 150 ? 200 + n * 0.3 : (200 + n * 0.3) / 4) }; // SHAR splits 4 for 1 on day 150
const usd = (n: number) => 1.1 + n * 0.0002, INST: any = { FUNDd_EQ: { ticker: 'FUNDd_EQ', name: 'Made-up world fund', isin: 'IE00TEST0001', currency: 'EUR' }, SHAR_US_EQ: { ticker: 'SHAR_US_EQ', name: 'Made-up share', isin: 'US00TEST0002', currency: 'USD' } };
/** Plays the account forward and keeps what it was really worth each day. */
function account() {
  let cash = 0; const has: Record<string, number> = {}, cost: Record<string, number> = {}, orders: any[] = [], moves: any[] = [], dividends: any[] = [], truth = new Map<string, number>(); let id = 1;
  const eur = (t: string, n: number) => t === 'SHAR_US_EQ' ? price[t](n) / usd(n) : price.FUNDd_EQ(n);
  const buy = (n: number, t: string, qty: number) => { const v = Math.abs(qty) * eur(t, n); cash -= Math.sign(qty) * v; has[t] = (has[t] ?? 0) + qty; cost[t] = (cost[t] ?? 0) + Math.sign(qty) * v; orders.push({ order: { id: id++, side: qty > 0 ? 'BUY' : 'SELL', ticker: t, instrument: INST[t], status: 'FILLED', initiatedFrom: 'AUTOINVEST' }, fill: { id: id++, filledAt: at(n), quantity: qty, price: price[t as 'FUNDd_EQ'](n), type: 'TRADE', walletImpact: { currency: 'EUR', netValue: v, realisedProfitLoss: qty < 0 ? 12.5 : 0 } } }); };
  const move = (n: number, type: string, amount: number) => { cash += type === 'WITHDRAW' ? -Math.abs(amount) : amount; moves.push({ type, amount, currency: 'EUR', dateTime: at(n), reference: 'm' + id++ }); };
  for (let n = 0; n <= LAST; n++) {
    if (n % 28 === 0) { move(n, 'DEPOSIT', 300); buy(n, 'FUNDd_EQ', 1.5); buy(n, 'SHAR_US_EQ', n < 150 ? 0.4 : 1.6); }
    if (n === 100) { cash += 4.2; dividends.push({ amount: 4.2, currency: 'EUR', paidOn: at(n), reference: 'd1', ticker: 'FUNDd_EQ', instrument: INST.FUNDd_EQ, type: 'ORDINARY' }); }
    if (n === 150) { const more = has.SHAR_US_EQ * 3; has.SHAR_US_EQ += more; orders.push({ order: { id: id++, ticker: 'SHAR_US_EQ', instrument: INST.SHAR_US_EQ, side: 'BUY' }, fill: { id: id++, filledAt: at(n), quantity: more, type: 'STOCK_SPLIT', walletImpact: { currency: 'EUR', netValue: 0 } } }); }
    if (n === 200) { buy(n, 'FUNDd_EQ', -4); move(n, 'WITHDRAW', -150); }
    truth.set(day(n), cash + Object.keys(has).reduce((s, t) => s + has[t] * eur(t, n), 0));
  }
  return { cash, orders: orders.reverse(), moves: moves.reverse(), dividends, truth, positions: Object.keys(has).map(t => ({ quantity: has[t], instrument: INST[t], walletImpact: { currency: 'EUR', currentValue: has[t] * eur(t, LAST), totalCost: cost[t] } })) };
}
const A = account(), json = (x: unknown, s = 200) => new Response(JSON.stringify(x), { status: s });
function server({ market = true, forbid = [] as string[], pies = true } = {}) {
  const asked: string[] = [], f: any = async (url: string, o: any) => {
    const u = new URL(url), p = u.pathname; asked.push(url + '|' + JSON.stringify(o?.headers ?? {})); if (forbid.some(x => p.endsWith(x))) return json({}, 403);
    const page = (l: any[]) => { const from = +(u.searchParams.get('cursor') ?? 0), end = from + 5; return json({ items: l.slice(from, end), nextPagePath: end < l.length ? (from ? `limit=50&cursor=${end}` : `${p}?limit=50&cursor=${end}`) : null }); };
    if (p.endsWith('/account/summary')) return json({ currency: 'EUR', cash: { availableToTrade: A.cash, inPies: 0, reservedForOrders: 0 } });
    if (p.endsWith('/positions')) return json(A.positions); if (p.endsWith('/history/orders')) return page(A.orders); if (p.endsWith('/history/dividends')) return page(A.dividends); if (p.endsWith('/history/transactions')) return page(A.moves);
    if (p.endsWith('/equity/orders')) return json([{ id: 9, ticker: 'FUNDd_EQ', side: 'BUY', type: 'LIMIT', quantity: 1, limitPrice: 90, currency: 'EUR' }]);
    if (p.endsWith('/pies')) return pies ? json([{ id: 5, cash: 1, progress: 0.4, dividendDetails: { gained: 4.2 }, result: { priceAvgInvestedValue: 1000, priceAvgValue: 1100 } }]) : json({}, 410);
    if (p.endsWith('/pies/5')) return json({ settings: { id: 5, name: 'Long run', goal: 5000 }, instruments: [{ ticker: 'FUNDd_EQ', currentShare: 0.6, expectedShare: 0.55, ownedQuantity: 3, result: { priceAvgInvestedValue: 600, priceAvgValue: 650 } }, { ticker: 'SHAR_US_EQ', currentShare: 0.4, expectedShare: 0.45, ownedQuantity: 1, result: { priceAvgInvestedValue: 400, priceAvgValue: 450 } }] });
    if (u.host.includes('frankfurter')) { if (p.endsWith('/latest')) return json({ date: day(LAST), rates: { EUR: 0.04 } }); const [a, b] = p.split('/').at(-1)!.split('..'), rates: any = {}; for (let n = 0; n <= LAST; n++) if (!weekend(n) && day(n) >= a && day(n) <= b) rates[day(n)] = { USD: usd(n), CZK: 24 + n * 0.005 }; return json({ rates }); }
    if (u.host.includes('yahoo')) { if (!market) return json({}, 429);
      if (p.includes('/search')) return json({ quotes: u.searchParams.get('q') === 'IE00TEST0001' ? [{ symbol: 'WRONG' }, { symbol: 'FUND.DE' }] : [] });
      const s = decodeURIComponent(p.split('/').at(-1)!), t = s === 'FUND.DE' ? 'FUNDd_EQ' : s === 'SHAR' ? 'SHAR_US_EQ' : ''; if (!t && s !== 'WRONG') return json({}, 404); const days = Array.from({ length: LAST + 1 }, (_, n) => n).filter(n => !weekend(n));
      return json({ chart: { result: [{ meta: { currency: t === 'SHAR_US_EQ' ? 'USD' : 'EUR', gmtoffset: 0 }, timestamp: days.map(n => Date.parse(at(n)) / 1000), events: t === 'SHAR_US_EQ' ? { splits: { x: { date: Date.parse(at(150)) / 1000, numerator: 4, denominator: 1 } } } : undefined, indicators: { quote: [{ close: days.map(n => !t ? 7 : t === 'SHAR_US_EQ' ? price[t](n) / (n < 150 ? 4 : 1) : price.FUNDd_EQ(n)) }] } }] } }); }
    return json({}, 404); };
  f.quick = true; return { f, asked };
}
const run = (o = {}, full = true) => { const s = server(o); return collect({ key: 'KEY', secret: 'SECRET', now: new Date(day(LAST) + 'T20:00:00Z'), f: s.f, full }).then((r: any) => ({ ...r, asked: s.asked })); };
const pastOf = (r: any): Kinds['past'] => r.past.find((x: Rec) => x.t === 'past').v;
describe('the past of a Trading 212 account', () => {
  it('meets what the account was really worth, through a split, a sale, dollars and a wrong price source', async () => {
    const v = pastOf(await run()); expect(v.gaps).toBeUndefined(); expect(v.days[0]).toBe(day(0)); expect(v.items.map(i => i.by)).toEqual(['market', 'market']); expect(v.days.length).toBeGreaterThan(195);
    v.days.forEach((d, i) => { if (![0, 6].includes(new Date(d).getUTCDay())) expect(Math.abs(v.total[i] - A.truth.get(d)!), d).toBeLessThan(0.05 + A.truth.get(d)! * 0.0005); });
  });
  it('gets close from the own trades alone when no market price can be read', async () => {
    const r = await run({ market: false }), v = pastOf(r); expect(v.items.every(i => i.by === 'trades')).toBe(true); v.days.forEach((d, i) => { if (d < day(145) || d > day(170)) expect(Math.abs(v.total[i] / A.truth.get(d)! - 1), d).toBeLessThan(0.06); }); expect(r.recs.some((x: Rec) => x.t === 'snap')).toBe(true);
  });
  it('tells the price source nothing but which fund it asks about, and only ever reads', async () => {
    const { asked } = await run(); for (const a of asked.filter((x: string) => !x.startsWith('https://live.trading212.com'))) expect(a).not.toMatch(/KEY|SECRET|Authorization|Basic|300|1\.5/i);
  });
  it('says which permission is missing and still saves the day', async () => {
    const r = await run({ forbid: ['/history/orders', '/pies'] }); expect(r.recs[0].v.lacks).toEqual(['Pies - Read', 'History - Orders']); expect(r.recs[0].v.total).toBeGreaterThan(0); expect(r.past.some((x: Rec) => x.t === 'past')).toBe(false); expect(r.notes.join()).toMatch(/missing a permission: Pies - Read/);
    expect((await run({ pies: false })).recs[0].v.lacks).toBeUndefined();
  });
  it('an everyday run reads one page of each and leaves the past alone', async () => { const r = await run({}, false); expect(r.past).toEqual([]); expect(r.recs.filter((x: Rec) => x.t === 'act').length).toBeGreaterThan(8); expect(r.asked.some((x: string) => x.includes('yahoo'))).toBe(false); });
  it('the app shows it all: the graph before the first day, one fund, a pie, dividends and what was put in', async () => {
    const r = await run(), m: Recs = new Map(); merge(m, [...r.recs, ...r.past, { id: 't212', t: 'account', u: 1, by: 'a', v: { name: 'Trading 212', kind: 'broker', cur: 'EUR' } } as Rec]); const c = compute(m, day(LAST)), p = c.portfolio('t212')!, rate = 24 + 100 * 0.005;
    expect(c.start).toBe(day(0)); expect(Math.abs(c.netAt(day(100)) / (A.truth.get(day(100))! * rate) - 1)).toBeLessThan(0.002); expect(c.netAt(day(-3))).toBe(0); expect(c.real).toBe(day(LAST)); expect(c.series('all').filter(x => x.guess).length).toBeGreaterThan(5); expect(c.series('all').at(-1)!.guess).toBe(false);
    expect(p.all).toMatchObject({ gaps: false, guessed: [] }); expect(p.all!.put).toBeGreaterThan(3300 * 24); expect(p.all!.gain).toBeCloseTo(p.total - p.all!.put + p.all!.taken, 5); expect(p.all!.dividends).toBeCloseTo(4.2 * rate, 0);
    expect(p.pies[0]).toMatchObject({ name: 'Long run' }); expect(p.pies[0].items.map(i => i.name)).toEqual(['Made-up world fund', 'Made-up share']); expect(p.waiting[0]).toMatchObject({ side: 'buy', type: 'limit', at: 90, name: 'Made-up world fund' });
    const t = c.track('FUNDd_EQ')!; expect(t.from).toBe(day(0)); expect(t.at(day(140))).toBeGreaterThan(0); expect(c.track('invest')!.from).toBe(day(0));
    const ch = c.changes(day(90), day(110)); expect(ch.rows.find(x => x.name === 'Dividends and interest')!.amt).toBeCloseTo(4.2 * rate, 0); expect(Math.abs(ch.rows.reduce((s, x) => s + x.amt, 0) - ch.total)).toBeLessThan(4);
  });
});
