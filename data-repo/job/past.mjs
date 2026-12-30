// Works out what the Trading 212 account held and was worth on past days: past orders and payments say what was held,
// public market prices say what it was worth. Without a market price, the person's own trades do.
const DAY = 864e5, sum = a => a.reduce((s, x) => s + x, 0), r2 = n => Math.round(n * 100) / 100;
const prague = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague' });
export const dayOf = t => prague.format(new Date(t));
const plus = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10), weekday = d => new Date(d + 'T00:00Z').getUTCDay();
/** The last value on or before a day in a sorted list of [day, value], or the first one after it. */
export const near = (l, d) => { let lo = 0, hi = l.length; while (lo < hi) { const m = (lo + hi) >> 1; if (l[m][0] <= d) lo = m + 1; else hi = m; } return (l[lo - 1] ?? l[0])?.[1]; };
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };

// ---- one list of everything that happened, whatever Trading 212 calls it. `amt` is what it did to the cash in the account.
const id = s => String(s).replace(/[^\w.-]/g, '');
export function fromOrder({ order: o = {}, fill: f }) {
  if (!f?.filledAt || !f.quantity) return null;
  const w = f.walletImpact ?? {}, trade = (f.type ?? 'TRADE') === 'TRADE', sell = o.side === 'SELL' || f.quantity < 0 || (!o.side && o.quantity < 0), net = Math.abs(w.netValue ?? 0), qty = trade ? Math.abs(f.quantity) * (sell ? -1 : 1) : f.quantity;
  const v = { acc: 't212', date: dayOf(f.filledAt), kind: trade ? sell ? 'sell' : 'buy' : 'change', amt: trade ? sell ? net : -net : /ACQUISITION/.test(f.type) ? net : 0, cur: w.currency, sym: o.ticker ?? o.instrument?.ticker, name: o.instrument?.name ?? o.ticker, qty };
  if (!v.cur || !v.sym) return null;
  if (sell && w.realisedProfitLoss) v.gain = w.realisedProfitLoss; if (/AUTOINVEST/.test(o.initiatedFrom ?? '')) v.auto = true; if (!trade) v.what = f.type;
  return { id: `act:o${id(f.id ?? o.id)}`, v };
}
export const fromDividend = d => d.paidOn && d.amount ? { id: `act:d${id(d.reference ?? '')}-${id(d.ticker ?? '')}-${dayOf(d.paidOn)}`, v: { acc: 't212', date: dayOf(d.paidOn), kind: 'dividend', amt: d.amount, cur: d.currency, sym: d.ticker, name: d.instrument?.name ?? d.ticker } } : null;
const MOVE = { DEPOSIT: ['in', 1], WITHDRAW: ['out', -1], FEE: ['fee', -1], INTEREST_ON_FREE_CASH: ['interest', 1], LENDING_INTEREST: ['interest', 1] };
export function fromMove(t) { if (!t.dateTime || !t.amount) return null; const [kind, sign] = MOVE[t.type] ?? [t.amount > 0 ? 'in' : 'out', Math.sign(t.amount)]; return { id: `act:t${id(t.reference ?? t.dateTime + t.type)}`, v: { acc: 't212', date: dayOf(t.dateTime), kind, amt: Math.abs(t.amount) * sign, cur: t.currency } }; }

// ---- exchange rates of past days: how much of each currency one euro bought
export async function pastRates(get, from, to, codes) {
  const out = []; for (let y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) { const a = `${y}-01-01` > from ? `${y}-01-01` : from, b = `${y}-12-31` < to ? `${y}-12-31` : to; const j = await get(`https://api.frankfurter.dev/v1/${a}..${b}?base=EUR&symbols=${codes.filter(c => c !== 'EUR').join(',')}`); out.push(...Object.entries(j.rates ?? {}).map(([d, r]) => [d, { ...r, EUR: 1 }])); }
  return out.sort((a, b) => a[0] < b[0] ? -1 : 1);
}

// ---- market prices. The source learns only which fund or share is asked about, never how much of it there is or whose it is.
const PLACES = { l: '.L', d: '.DE', a: '.AS', p: '.PA', m: '.MI', e: '.MC', s: '.SW', v: '.VI', b: '.BR' }, SMALL = { GBp: ['GBP', 100], GBX: ['GBP', 100], ZAc: ['ZAR', 100], ILA: ['ILS', 100] };
const QUOTES = 'https://query1.finance.yahoo.com';
export const guessSymbol = t => { const us = /^(.+?)_US_EQ$/.exec(t); if (us) return us[1].replace(/_/g, '-'); const eu = /^([A-Z0-9]+)([a-z])_EQ$/.exec(t); return eu && PLACES[eu[2]] ? eu[1] + PLACES[eu[2]] : null; };
async function chart(get, symbol, from) {
  const j = await get(`${QUOTES}/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${Math.floor(Date.parse(from) / 1000) - 10 * 86400}&period2=${Math.floor(Date.now() / 1000)}&interval=1d&events=split`), q = j.chart?.result?.[0], close = q?.indicators?.quote?.[0]?.close;
  if (!q?.timestamp?.length || !close) return null; const [cur, unit] = SMALL[q.meta.currency] ?? [q.meta.currency, 1];
  return { cur, days: q.timestamp.map((t, i) => [new Date((t + (q.meta.gmtoffset ?? 0)) * 1000).toISOString().slice(0, 10), close[i] / unit]).filter(x => x[1] > 0), splits: Object.values(q.events?.splits ?? {}).map(s => [new Date(s.date * 1000).toISOString().slice(0, 10), s.numerator / s.denominator]) };
}
/** Prices of one share or fund in the account's currency. `own` are real prices from the person's trades and today: they decide whether the market's numbers belong to the same thing. */
export async function prices(get, { sym, isin, own, from }, fx, cur) {
  const names = []; if (isin) try { const j = await get(`${QUOTES}/v1/finance/search?q=${encodeURIComponent(isin)}&quotesCount=6&newsCount=0`); names.push(...(j.quotes ?? []).map(q => q.symbol).filter(Boolean)); } catch { /* the guess below may still do */ }
  const g = guessSymbol(sym); if (g) names.push(g); let best = null;
  for (const n of [...new Set(names)].slice(0, 5)) {
    const c = await chart(get, n, from).catch(() => null); if (!c?.days.length) continue;
    for (const raw of c.splits.length ? [true, false] : [false]) {
      const l = c.days.map(([d, p]) => [d, p * (raw ? c.splits.filter(s => s[0] > d).reduce((a, s) => a * s[1], 1) : 1) * fx(c.cur, cur, d)]).filter(x => x[1] > 0), ks = own.map(([d, p]) => p / near(l, d)).filter(k => k > 0); if (!l.length || !ks.length) continue;
      const mid = median(ks), fit = ks.filter(k => k > 0.88 && k < 1.14).length / ks.length; if (mid < 0.9 || mid > 1.11 || fit < 0.6) continue;
      const score = fit - Math.abs(mid - 1); if (!best || score > best.score) best = { score, list: Math.abs(mid - 1) < 0.02 ? l : l.map(([d, p]) => [d, p * mid]) };
    }
    if (best && best.score > 0.97) break;
  }
  return best?.list ?? null;
}
/** A straight line between the prices the person really paid or got. */
export const between = (own, d) => { const i = own.findIndex(x => x[0] >= d); if (i < 0) return own.at(-1)[1]; if (!i || own[i][0] === d) return own[i][1]; const [a, p] = own[i - 1], [b, q] = own[i]; return p + (q - p) * (Date.parse(d) - Date.parse(a)) / (Date.parse(b) - Date.parse(a)); };

/** @param now what is held today: {total, cash, items: [{id, name, qty, value, isin}]}. Everything is counted backwards from there, so the last day always meets the real value. */
export async function rebuild({ acts, now, date, cur, get, fx }) {
  const list = acts.map(a => a.v).filter(a => a.date <= date).sort((a, b) => a.date < b.date ? -1 : 1); if (!list.length) return null;
  const start = list[0].date, busy = new Set(list.map(a => a.date)), days = []; for (let d = start; d < date; d = plus(d, 1)) if (busy.has(d) || (weekday(d) % 6 && (Date.parse(date) - Date.parse(d) < 730 * DAY || weekday(d) === 5))) days.push(d);
  const inCur = a => a.cur === cur ? a.amt : a.amt * fx(a.cur, cur, a.date);
  /** What a running total was at the end of each day, counted back from today. */
  const back = (end, moves) => { const out = Array(days.length); let v = end, k = moves.length - 1; for (let i = days.length - 1; i >= 0; i--) { while (k >= 0 && moves[k][0] > days[i]) v -= moves[k--][1]; out[i] = v; } while (k >= 0) v -= moves[k--][1]; return { out, left: v }; };
  const c = back(now.cash, list.map(a => [a.date, inCur(a)])), cash = c.out.map(v => r2(Math.max(0, v))), paid = sum(list.filter(a => a.kind === 'in').map(inCur));
  let gaps = Math.abs(c.left) > Math.max(5, paid * 0.03); const items = [];
  for (const sym of new Set([...list.map(a => a.sym), ...now.items.map(i => i.id)].filter(Boolean))) {
    const mine = list.filter(a => a.sym === sym && a.qty), held = now.items.find(i => i.id === sym); if (!mine.length) { if (held) gaps = true; continue; }
    const q = back(held?.qty ?? 0, mine.map(a => [a.date, a.qty])), most = Math.max(...q.out.map(Math.abs), held?.qty ?? 0); if (Math.abs(q.left) > most * 0.01 + 1e-6) gaps = true;
    const own = [...mine.filter(a => a.kind !== 'change' && a.amt).map(a => [a.date, Math.abs(inCur(a) / a.qty)]), ...(held?.qty ? [[date, held.value / held.qty]] : [])]; if (!own.length) { gaps = true; continue; }
    const market = await prices(get, { sym, isin: held?.isin ?? acts.find(a => a.v.sym === sym && a.isin)?.isin, own, from: mine[0].date }, fx, cur).catch(() => null), first = days.findIndex(d => d >= mine[0].date);
    if (first < 0) continue; const worth = q.out.slice(first).map((n, i) => { const d = days[first + i]; return n > most * 1e-6 ? r2(n * (market ? near(market, d) : between(own, d))) : 0; });
    items.push({ id: sym, name: held?.name ?? mine.at(-1).name, first, by: market ? 'market' : 'trades', worth });
  }
  const total = days.map((_, i) => r2(cash[i] + sum(items.map(x => x.worth[i - x.first] ?? 0))));
  return { acc: 't212', cur, made: date, days, total, cash, items, ...(gaps ? { gaps: true } : {}) };
}
