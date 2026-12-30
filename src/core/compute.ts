// Turns the saved records into everything the screens show. Nothing here changes any data.
import { all, type Account, type Holding, type Recs, type Risk, type Tx, type Snap, type Invest, type Settings } from './model.ts';
import { addDays, addMonths, daysBetween, monthEnd, monthOf, shiftMonth, shortDay, shortMonth, monthName, monthTitle, today as realToday, type Day } from './dates.ts';
import { FRIENDS, fromBank, guess, INCOME, INVEST, merchantKey, nameKey, NONE, OWN, PENSION, plain, isPerson } from './categories.ts';
import { accountKey, sameAccount } from './george.ts';
import { CURRENCIES, FALLBACK_RATES, type Rates } from './money.ts';

export interface T { id: string; acc: string; date: Day; amt: number; cur: string; czk: number; name: string; note: string; partner: string; orig?: { amt: number; cur: string };
  cat: string; own: boolean; invest: boolean; pension: boolean; spend: number; income: number; key: string; docs: string[]; noDoc: boolean; typed: boolean }
export interface Source { id: string; name: string; color: string; group: 'bank' | 'invest' | 'pension' | 'thing'; at: (d: Day) => number; now: number }
export interface HoldRow { id: string; name: string; where: string; whereId: string; risk?: Risk; cur: string; value: number; czk: number; gain?: number; cash?: boolean; typed?: boolean }
export interface SubRow { key: string; id?: string; name: string; amt: number; cur: string; czk: number; every: 'month' | 'year'; next: Day; found: boolean }
export type Range = 'm1' | 'm6' | 'y1' | 'all';
export interface Change { name: string; amt: number; go?: 'spending' | 'invest'; note?: string }

/** Each kind of money has its own colour everywhere. A second account of the same kind gets a darker step of it. */
export const KIND_COLORS: Record<Source['group'], string[]> = { bank: ['#7FA6D6', '#5D7FA9', '#465F80', '#384B64'], invest: ['#5BB0A0', '#43867A', '#33665D', '#284F48'], pension: ['#9A88D1'], thing: ['#7A828E'] };
const sum = <A,>(a: A[], f: (x: A) => number) => a.reduce((s, x) => s + f(x), 0);
const lastBy = <A extends { date: Day }>(sorted: A[], d: Day): A | undefined => { let lo = 0, hi = sorted.length; while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m].date <= d) lo = m + 1; else hi = m; } return sorted[lo - 1]; };

export function compute(recs: Recs, now: Day = realToday()) {
  const settings: Settings = all(recs, 'settings')[0]?.v ?? {};
  // ---- exchange rates: each day uses the latest known rate, days before the first one use the first
  const rateDays = all(recs, 'rate').map(r => r.v).sort((a, b) => a.date < b.date ? -1 : 1);
  const rate = (cur: string, d: Day = now): number => {
    if (cur === 'CZK') return 1;
    for (let r = lastBy(rateDays, d), i = r ? rateDays.indexOf(r) : -1; i >= 0; i--) if (rateDays[i].rates[cur]) return rateDays[i].rates[cur];
    return rateDays.find(r => r.rates[cur])?.rates[cur] ?? FALLBACK_RATES[cur] ?? 1;
  };
  const czk = (amt: number, cur: string, d: Day = now) => amt * rate(cur, d);
  const ratesNow: Rates = Object.fromEntries(Object.keys(CURRENCIES).map(c => [c, rate(c)]));
  const rateDate = rateDays.at(-1)?.date;

  const accounts = all(recs, 'account'), banks = accounts.filter(a => a.v.kind === 'bank'), brokers = accounts.filter(a => a.v.kind === 'broker');
  const docs = all(recs, 'doc').sort((a, b) => a.v.date < b.v.date ? 1 : -1);
  const docsOf = new Map<string, string[]>(); docs.forEach(d => { if (d.v.tx) docsOf.set(d.v.tx, [...docsOf.get(d.v.tx) ?? [], d.id]); });
  const rules = new Map(all(recs, 'rule').map(r => [r.v.key, r.v.cat]));

  // ---- payments
  const raw = all(recs, 'tx').sort((a, b) => a.v.date === b.v.date ? (a.id < b.id ? -1 : 1) : a.v.date < b.v.date ? 1 : -1);
  const ownIds = findOwn(raw, banks);
  const me = new Set(raw.filter(({ id, v }) => ownIds.has(id) || (v.hint && fromBank(v.hint) === OWN)).map(r => nameKey(r.v.name))); // the person's own name, so that money sent to themselves isn't "Friends"
  const txs: T[] = raw.map(({ id, v }) => {
    const key = merchantKey(v.name), hint = v.hint ? fromBank(v.hint) : undefined, byAcc = v.partner ? rules.get(ruleKey(v.partner)) : undefined, first = guess(`${v.name} ${v.note ?? ''}`, v.amt, true), person = !!v.partner && isPerson(v.name, v.hint ?? '') && !me.has(nameKey(v.name)), own = v.cat ? v.cat === OWN : byAcc ? byAcc === OWN : ownIds.has(id) || (hint === OWN && first !== PENSION);
    const cat = own ? OWN : v.cat ?? byAcc ?? rules.get(key) ?? first ?? (v.amt < 0 ? hint : undefined) ?? (person ? FRIENDS : v.amt > 0 ? INCOME : NONE);
    const isOwn = cat === OWN, invest = cat === INVEST, pension = cat === PENSION, k = czk(v.amt, v.cur, v.date), income = cat === INCOME || (cat === FRIENDS && k > 0) ? k : 0;
    const to = isOwn && v.partner ? banks.find(b => b.id !== v.acc && sameAccount(b.v.number, v.partner)) : undefined; // both sides carry the person's own name, which says nothing
    return { id, acc: v.acc, date: v.date, amt: v.amt, cur: v.cur, czk: k, name: to ? `${v.amt < 0 ? 'To' : 'From'} ${to.v.name}` : v.name, note: v.note ?? '', partner: v.partner ?? '', orig: v.orig, cat, own: isOwn, invest, pension,
      income, spend: isOwn || invest || pension || cat === INCOME || income ? 0 : -k, key, docs: docsOf.get(id) ?? [], noDoc: !!v.noDoc, typed: v.src === 'typed' };
  });
  const firstTx = txs.at(-1)?.date;

  // ---- what each place is worth on any day
  const contrib = (re: RegExp, from: Day, to: Day) => -sum(txs.filter(t => t.invest && t.date > from && t.date <= to && re.test(plain(`${t.name} ${t.note}`))), t => t.czk);
  const bankAt = (id: string, a: Account) => {
    const list = raw.filter(t => t.v.acc === id).map(t => ({ id: t.id, date: t.v.date, amt: t.v.amt })), an = a.anchor, seen = new Set(an?.seen);
    return (d: Day) => { let b = an?.amt ?? 0; if (!an) { for (const t of list) if (t.date <= d) b += t.amt; return b; }
      for (const t of list) { const after = t.date > an.date || (t.date === an.date && !seen.has(t.id)); if (after && t.date <= d) b += t.amt; else if (!after && t.date > d) b -= t.amt; } return b; };
  };
  const snaps = all(recs, 'snap').map(s => s.v).sort((a, b) => a.date < b.date ? -1 : 1);
  const snapsOf = (id: string) => snaps.filter(s => s.acc === id);
  const T212 = /trading ?212/;
  const brokerAt = (id: string) => { const l = snapsOf(id); return (d: Day) => { if (!l.length) return 0; const s = lastBy(l, d); if (s) return czk(s.total, s.cur, d); return Math.max(0, czk(l[0].total, l[0].cur, l[0].date) - contrib(T212, d, l[0].date)); }; };
  const allInvests = all(recs, 'invest'), invests = allInvests.filter(i => !i.v.pension), things = all(recs, 'thing').sort((a, b) => a.v.date < b.v.date ? 1 : -1);
  const word = (v: Invest) => new RegExp(plain(v.where || v.name).split(/\s+/)[0].replace(/[^a-z0-9]/g, '') || '$^');
  const investAt = (v: Invest) => { const l = [...v.values].sort((a, b) => a.date < b.date ? -1 : 1), re = word(v); return (d: Day) => { if (!l.length) return 0; const x = lastBy(l, d); return x ? czk(x.amt, v.cur, d) : Math.max(0, czk(l[0].amt, v.cur, l[0].date) - contrib(re, d, l[0].date)); }; };
  // Pension savings: what the bank last showed, plus everything sent since. Until a value is typed, what was sent.
  const pen = allInvests.find(i => i.v.pension), penTx = txs.filter(t => t.pension), sentTo = (from: Day, to: Day) => -sum(penTx.filter(t => t.date > from && t.date <= to), t => t.czk);
  const penValues = pen ? [...pen.v.values].sort((a, b) => a.date < b.date ? -1 : 1) : [], penAt = (d: Day) => { const x = lastBy(penValues, d), f = penValues[0]; return Math.max(0, x ? czk(x.amt, pen!.v.cur, d) + sentTo(x.date, d) : f ? czk(f.amt, pen!.v.cur, f.date) - sentTo(d, f.date) : sentTo('', d)); };
  const groups = new Map<string, typeof invests>(); invests.forEach(i => { const w = i.v.where?.trim() || i.v.name; groups.set(w, [...groups.get(w) ?? [], i]); });

  const src: Omit<Source, 'color' | 'now'>[] = [
    ...banks.map(b => { const at = bankAt(b.id, b.v); return { id: b.id, name: b.v.name, group: 'bank' as const, at: (d: Day) => czk(at(d), b.v.cur, d) }; }),
    ...brokers.filter(b => snapsOf(b.id).length).map(b => ({ id: b.id, name: b.v.name, group: 'invest' as const, at: brokerAt(b.id) })),
    ...[...groups].map(([w, l]) => { const f = l.map(i => investAt(i.v)); return { id: 'where:' + w, name: w, group: 'invest' as const, at: (d: Day) => sum(f, g => g(d)) }; }),
    ...(pen || penTx.length ? [{ id: 'pension', name: PENSION, group: 'pension' as const, at: penAt }] : []),
    ...(things.length ? [{ id: 'things', name: 'Things I own', group: 'thing' as const, at: (d: Day) => sum(things.filter(t => t.v.date <= d), t => czk(t.v.amt, t.v.cur, d)) }] : []),
  ];
  const kinds = Object.keys(KIND_COLORS) as Source['group'][], sources: Source[] = src.map(s => ({ ...s, now: s.at(now), color: '' })).sort((a, b) => kinds.indexOf(a.group) - kinds.indexOf(b.group) || b.now - a.now);
  sources.forEach((s, i) => { const c = KIND_COLORS[s.group], n = i - sources.findIndex(x => x.group === s.group); s.color = c[Math.min(n, c.length - 1)]; });
  const groupAt = (g: Source['group'], d: Day) => sum(sources.filter(s => s.group === g), s => s.at(d));
  const netAt = (d: Day) => sum(sources, s => s.at(d));
  const net = sum(sources, s => s.now), hasMoney = sources.length > 0;
  const starts = [firstTx, ...snaps.map(s => s.date), ...allInvests.flatMap(i => i.v.values.map(v => v.date)), ...things.map(t => t.v.date)].filter((x): x is Day => !!x).sort();
  const start = starts[0] ?? now;

  // ---- graph: a stretch of time, and the same stretch further back
  const frame = (range: Range, back = 0): { from: Day; to: Day; title: string } => {
    const ym = monthOf(now), y = +now.slice(0, 4) - back;
    if (range === 'all') return { from: start, to: now, title: 'Everything so far' };
    if (!back) return { from: range === 'm1' ? shiftMonth(now, -1) : monthEnd(addMonths(ym, range === 'm6' ? -6 : -12)), to: now, title: range === 'm1' ? 'Last month' : range === 'm6' ? 'Last 6 months' : 'Last 12 months' };
    if (range === 'y1') return { from: `${y - 1}-12-31`, to: `${y}-12-31`, title: String(y) };
    if (range === 'm1') return { from: monthEnd(addMonths(ym, -back - 1)), to: monthEnd(addMonths(ym, -back)), title: monthTitle(addMonths(ym, -back)) };
    const last = addMonths(ym, -6 * back), first = addMonths(last, -5); return { from: monthEnd(addMonths(first, -1)), to: monthEnd(last), title: `${first.slice(0, 4) === last.slice(0, 4) ? monthName(first).slice(0, 3) : shortMonth(first)} to ${shortMonth(last)}` };
  };
  /** Is there anything to see one step further back? */
  const older = (range: Range, back: number) => range !== 'all' && frame(range, back + 1).to > start;
  const series = (range: Range, back = 0) => {
    const f = frame(range, back), from = f.from > start ? f.from : start, to = f.to, span = Math.max(0, daysBetween(from, to));
    let days: Day[] = [];
    if (range !== 'm1' && span > 80) { for (let d = from === start ? monthEnd(monthOf(start)) : from; d < to; d = monthEnd(addMonths(monthOf(d), 1))) days.push(d); if (days.length > 37) { const step = Math.ceil(days.length / 36), n = days.length; days = days.filter((_, i) => (n - 1 - i) % step === 0); } if (from === start && days[0] !== start) days.unshift(start); }
    else { const n = Math.min(10, Math.max(1, span)); days = Array.from({ length: n }, (_, i) => addDays(from, Math.round(i * span / n))); }
    return [...new Set([...days, to])].map(d => ({ date: d, label: d === now ? 'Today' : range === 'm1' || d !== monthEnd(monthOf(d)) ? shortDay(d, now) : shortMonth(monthOf(d)), net: netAt(d) }));
  };

  // ---- what moved the total between two days. The rows always add up to the whole change.
  const changes = (from: Day, to: Day): { rows: Change[]; total: number } => {
    const rows: Change[] = [], inside = txs.filter(t => t.date > from && t.date <= to && t.acc); let fx = 0; const fxCur = new Set<string>();
    const total = netAt(to) - netAt(from);
    for (const s of sources.filter(s => s.group === 'invest')) {
      const b = brokers.find(b => b.id === s.id); let d = s.at(to) - s.at(from);
      d -= b ? contrib(T212, from, to) : sum(groups.get(s.name) ?? [], i => 0) + contrib(new RegExp(plain(s.name).split(/\s+/)[0].replace(/[^a-z0-9]/g, '') || '$^'), from, to);
      const cur = b ? snapsOf(b.id)[0].cur : groups.get(s.name)![0].v.cur;
      if (cur !== 'CZK') { const e = s.at(from) * (rate(cur, to) / rate(cur, from) - 1); d -= e; if (Math.abs(e) >= 1) { fx += e; fxCur.add(cur); } }
      rows.push({ name: b ? `${s.name} prices` : s.name, amt: d, go: 'invest' });
    }
    const grown = penAt(to) - penAt(from) - sentTo(from, to); if (Math.abs(grown) >= 1) rows.push({ name: PENSION, amt: grown, go: 'invest' });
    const only = [...fxCur]; if (only.length) rows.push({ name: only.length === 1 && only[0] === 'EUR' ? 'Euro to crown rate' : 'Exchange rates', amt: fx });
    const inc = sum(inside, t => t.income), sp = sum(inside, t => t.spend), th = sum(things.filter(t => t.v.date > from && t.v.date <= to), t => czk(t.v.amt, t.v.cur, t.v.date));
    rows.push({ name: 'Money in', amt: inc }, { name: 'Spending', amt: -sp, go: 'spending' }, { name: 'New things I own', amt: th });
    const rest = total - sum(rows, r => r.amt); rows.push({ name: 'Other moves', amt: rest, note: 'transfers and rounding' });
    return { rows: rows.filter(r => Math.abs(r.amt) >= 1), total };
  };

  // ---- spending in any stretch of days
  const between = (from: Day, to: Day) => { const list = txs.filter(t => t.date >= from && t.date <= to), cats = new Map<string, number>(), days = new Map<Day, number>(), shops = new Map<string, { name: string; n: number; amt: number }>(); let big: T | undefined;
    for (const t of list) { if (!t.spend) continue; cats.set(t.cat, (cats.get(t.cat) ?? 0) + t.spend); days.set(t.date, (days.get(t.date) ?? 0) + t.spend); if (t.spend < 0) continue; if (!big || t.spend > big.spend) big = t; const s = shops.get(t.key) ?? { name: t.name, n: 0, amt: 0 }; s.n++; s.amt += t.spend; shops.set(t.key, s); }
    return { list, days, big, shops: [...shops.values()].sort((a, b) => b.amt - a.amt), spent: sum(list, t => t.spend), income: sum(list, t => t.income), friends: { sent: cats.get(FRIENDS) ?? 0, got: sum(list, t => t.cat === FRIENDS ? t.income : 0) }, cats: [...cats].filter(c => c[1] > 0.5).sort((a, b) => b[1] - a[1]).map(([name, amt]) => ({ name, amt })) }; };
  const month = (ym: string) => between(ym + '-01', monthEnd(ym));
  /** The last day the payments are known for: the newest import or a newer typed purchase. */
  const known = [firstTx ?? '', txs[0]?.date ?? '', ...banks.map(b => b.v.dataTo ?? '')].sort().at(-1)!, knownTo = known && known < now ? known : now;
  /** A month "2026-11" or a year "2026": its days, the part that has data, and the stretch before it when that one is complete enough to compare. */
  const period = (p: string) => {
    const y = p.length === 4, first = y ? p + '-01-01' : p + '-01', end = y ? p + '-12-31' : monthEnd(p), open = end >= now, to = end > knownTo ? knownTo : end, from = firstTx && firstTx > first ? firstTx : first, prev = y ? String(+p - 1) : addMonths(p, -1), pf = y ? prev + '-01-01' : prev + '-01', pe = y ? prev + '-12-31' : monthEnd(prev);
    const pto = open ? (y ? shiftMonth(to, -12) : shiftMonth(to, -1)) : pe, fair = !!firstTx && to >= first && daysBetween(pf, firstTx) <= 6;
    const whole = y ? Array.from({ length: 12 }, (_, i) => `${p}-${String(i + 1).padStart(2, '0')}`).filter(x => x + '-01' >= from && monthEnd(x) <= to) : [];
    /** What a full month costs on average that year. */ const avg = whole.length > 1 ? sum(whole, x => month(x).spent) / whole.length : null;
    return { whole, avg, first, end, from, to, open, empty: !firstTx || to < from, now: between(first, end), prev, before: fair ? between(pf, pto) : null, days: Math.max(0, daysBetween(from, to) + 1) };
  };
  /** Spending day by day in a month, next to the average of up to six full months before it. */
  const pace = (ym: string) => {
    const q = period(ym), run = (m: string) => { const d = month(m).days, n = +monthEnd(m).slice(8); let s = 0; return Array.from({ length: n }, (_, i) => s += d.get(`${m}-${String(i + 1).padStart(2, '0')}`) ?? 0); };
    const n = +monthEnd(ym).slice(8), real = q.empty ? [] : run(ym).slice(0, +q.to.slice(8)), old = Array.from({ length: 6 }, (_, i) => addMonths(ym, -i - 1)).filter(m => firstTx && daysBetween(m + '-01', firstTx) <= 6).map(run);
    return { n, real, usual: old.length >= 2 ? Array.from({ length: n }, (_, i) => sum(old, o => o[Math.min(i, o.length - 1)]) / old.length) : null };
  };
  const uncategorised = txs.filter(t => t.cat === NONE);

  // ---- subscriptions: the same shop, a similar amount, evenly spaced
  const saved = all(recs, 'sub'), hidden = new Set(saved.filter(s => s.v.hidden).map(s => s.v.key)), subs: SubRow[] = [];
  const byKey = new Map<string, T[]>(); txs.forEach(t => { if (t.spend > 0) byKey.set(t.key, [...byKey.get(t.key) ?? [], t]); });
  for (const [key, every0] of byKey) {
    if (hidden.has(key)) continue; const l = every0.slice(0, 6); // only the newest ones, so an old gap or price doesn't matter
    const gaps = l.slice(1).map((t, i) => daysBetween(t.date, l[i].date)), steady = (a: number, b: number) => gaps.length > 0 && gaps.every(g => g >= a && g <= b), amts = l.map(t => t.spend), mid = [...amts].sort((a, b) => a - b)[amts.length >> 1];
    const even = amts.every(a => Math.abs(a - mid) <= mid * 0.2), known = l[0].cat === 'Subscriptions';
    const every = steady(26, 35) && even && (l.length >= 3 || known) ? 'month' as const : steady(350, 380) && even && !['Shopping', 'Food', 'Clothes', 'Fun', 'Travel'].includes(l[0].cat) ? 'year' as const : null; if (!every) continue;
    let next = shiftMonth(l[0].date, every === 'month' ? 1 : 12); if (daysBetween(next, now) > 12) continue; if (next < now) next = now;
    const o = l[0].orig; subs.push({ key, name: l[0].name, amt: o ? -o.amt : -l[0].amt, cur: o ? o.cur : l[0].cur, czk: l[0].spend, every, next, found: true });
  }
  for (const s of saved) if (!s.v.hidden) { let next = s.v.next; while (next < now) next = shiftMonth(next, s.v.every === 'month' ? 1 : 12); subs.push({ key: s.id, id: s.id, name: s.v.name, amt: s.v.amt, cur: s.v.cur, czk: czk(s.v.amt, s.v.cur), every: s.v.every, next, found: false }); }
  subs.sort((a, b) => a.next < b.next ? -1 : 1);
  const subMonth = sum(subs, s => s.every === 'month' ? s.czk : 0), subYear = sum(subs, s => s.every === 'month' ? s.czk * 12 : s.czk);

  // ---- investments
  const risks = new Map(all(recs, 'risk').map(r => [r.id, r.v.risk]));
  const holds: HoldRow[] = [
    ...brokers.flatMap(b => { const s = snapsOf(b.id).at(-1); return s ? s.items.map((h: Holding) => ({ id: h.id, name: h.name, where: b.v.name, whereId: b.id, risk: risks.get('risk:' + h.id) ?? (h.cash ? 'low' as const : undefined), cur: h.cur, value: h.value, czk: czk(h.value, h.cur), gain: h.cost == null ? undefined : czk(h.value - h.cost, h.cur), cash: h.cash })) : []; }),
    ...invests.map(i => { const v = [...i.v.values].sort((a, b) => a.date < b.date ? 1 : -1)[0]?.amt ?? 0; return { id: i.id, name: i.v.name, where: i.v.where?.trim() || i.v.name, whereId: 'where:' + (i.v.where?.trim() || i.v.name), risk: i.v.risk, cur: i.v.cur, value: v, czk: czk(v, i.v.cur), gain: i.v.cost == null ? undefined : czk(v - i.v.cost, i.v.cur), typed: true }; }),
  ].sort((a, b) => b.czk - a.czk);
  const investNow = sum(holds, h => h.czk), gain = sum(holds, h => h.gain ?? 0), gainKnown = holds.some(h => h.gain !== undefined);
  const snapDate = (id: string) => snapsOf(id).at(-1)?.date;

  // ---- forecast: bank money only
  const incomes = all(recs, 'income').sort((a, b) => a.v.date < b.v.date ? -1 : 1);
  const bankNow = groupAt('bank', now), cushion = settings.cushion ?? 0;
  const full = Array.from({ length: 6 }, (_, i) => addMonths(monthOf(now), i - 6)).filter(m => firstTx && m >= monthOf(firstTx)).map(m => month(m).spent).sort((a, b) => a - b);
  const typical = full.length ? Math.max(500, Math.round(full[full.length >> 1] / 500) * 500) : 8000, spendPlan = settings.spend ?? typical;
  /** What usually goes to pension savings each month. It leaves the bank, so the forecast counts it. */
  const sent = Array.from({ length: 3 }, (_, i) => addMonths(monthOf(now), -i - 1)).map(m => sum(penTx.filter(t => monthOf(t.date) === m), t => -t.czk)).sort((a, b) => a - b), pensionMonth = Math.max(0, Math.round(sent[1]));
  const forecast = (spend: number) => {
    const past = Array.from({ length: 6 }, (_, i) => monthEnd(addMonths(monthOf(now), i - 6))).filter(d => d >= start).map(d => ({ ym: monthOf(d), v: groupAt('bank', d) }));
    let b = bankNow; const left = (daysBetween(now, monthEnd(monthOf(now)))) / 30;
    const next = Array.from({ length: 7 }, (_, i) => { const ym = addMonths(monthOf(now), i), inc = sum(incomes, r => { let s = 0; for (let k = 0; k < r.v.months; k++) if (monthOf(shiftMonth(r.v.date, k)) === ym && shiftMonth(r.v.date, k) > now) s += czk(r.v.amt, r.v.cur); return s; }); b += inc - (spend + pensionMonth) * (i ? 1 : left); return { ym, v: b, inc }; });
    const before = next.find(n => n.inc > 0), i = before ? next.indexOf(before) : -1, stop = i > 0 ? next[i - 1] : next.at(-1)!, who = i > 0 ? incomes.find(r => monthOf(r.v.date) <= before!.ym && monthOf(shiftMonth(r.v.date, r.v.months - 1)) >= before!.ym) : undefined;
    const span = i > 0 ? next.slice(0, i) : next, zero = span.find(n => n.v < 0), under = next.find(n => n.v < cushion);
    const day1 = `1 ${monthName(addMonths(stop.ym, 1))}`;
    return { past, next, head: stop.v, broke: zero ? monthName(zero.ym) : '', sub: zero ? `in ${monthName(zero.ym)}${who ? `, before ${who.v.name}` : ''}` : `left in the bank on ${day1}${who ? `, before ${who.v.name}` : ''}`,
      warn: !cushion ? '' : under ? `Goes under your cushion in ${monthName(under.ym)}` : 'Stays above your cushion' };
  };

  // ---- to-do list
  // Accounts where nothing has moved for weeks, like building savings, don't ask for a new file every week.
  const ends = banks.map(b => b.v.dataTo ?? '').sort().at(-1) ?? '', lively = banks.filter(b => !b.v.dataTo || daysBetween(b.v.dataTo, ends) <= 45);
  const imports = lively.map(b => b.v.lastImport ?? '').sort(), lastImport = imports[0] || '', age = lastImport ? daysBetween(lastImport, now) : null;
  const dataTo = banks.map(b => b.v.dataTo ?? '').filter(Boolean).sort().at(-1) ?? '';
  const wantDoc = txs.find(t => !t.docs.length && !t.noDoc && t.spend >= 1000 && daysBetween(t.date, now) <= 30 && ['Shopping', 'Clothes', 'Home', 'School', 'Travel', 'Other', 'Fun'].includes(t.cat));
  const oldInvest = invests.filter(i => daysBetween([...i.v.values].sort((a, b) => a.date < b.date ? 1 : -1)[0]?.date ?? now, now) > 90)[0];

  /** When each source last brought something, and whether that is too long ago. */
  const fresh: Fresh[] = [
    ...(banks.length ? [{ name: 'George', at: lastImport, late: age === null || age >= 7 }] : []),
    ...brokers.flatMap(b => { const d = snapDate(b.id); return d ? [{ name: b.v.name, at: d, late: daysBetween(d, now) >= 3 }] : []; }),
  ];

  return { fresh, now, settings, rate, czk, ratesNow, rateDate, accounts, banks, brokers, docs, rules, txs, firstTx, start, sources, netAt, groupAt, net, hasMoney, series, frame, older, changes, month, between, period, pace, knownTo, uncategorised, subs, subMonth, subYear, holds, investNow, gain, gainKnown, snapDate,
    pension: pen || penTx.length ? { id: pen?.id, cur: pen?.v.cur ?? 'CZK', now: penAt(now), sent: sentTo('', now), checked: penValues.at(-1)?.date, month: pensionMonth, last: penTx[0]?.date } : null, invests, things, incomes, bankNow, cushion, typical, spendPlan, forecast, goals: all(recs, 'goal'), todo: { age, lastImport, dataTo, wantDoc, oldInvest } };
}
/** Rules for transfers go by the other account's number, because the name is often the person's own. */
export const ruleKey = (partner: string) => 'acc:' + accountKey(partner);
export interface Fresh { name: string; at: Day; late: boolean }
export type Money = ReturnType<typeof compute>;

/** Money moved between the person's own accounts is neither income nor spending. */
function findOwn(raw: { id: string; v: Tx }[], banks: { id: string; v: Account }[]): Set<string> {
  const own = new Set<string>(), votes = new Map<string, string[]>(), learn = (acc: string, no?: string) => { if (no && !banks.find(b => b.id === acc)?.v.number) votes.set(acc, [...votes.get(acc) ?? [], no]); };
  for (const t of raw) if (t.v.partner && banks.some(b => b.id !== t.v.acc && sameAccount(b.v.number, t.v.partner))) own.add(t.id);
  // The other side of a transfer: the same amount, opposite sign, another own account, within three days.
  const says = (v: Tx) => `${v.name} ${v.note ?? ''}`, kind = (v: Tx) => plain(`${says(v)} ${v.hint ?? ''}`), plus = raw.filter(t => t.v.amt > 0 && t.v.acc && !t.v.cat && (own.has(t.id) || !/\burok|interest/.test(kind(t.v)))), used = new Set<string>();
  for (const m of raw) { if (m.v.amt >= 0 || !m.v.acc || m.v.cat || (!own.has(m.id) && guess(says(m.v), -1))) continue; // a known shop is never a transfer
    const known = banks.find(b => b.id === m.v.acc)?.v.number;
    const p = plus.filter(p => !used.has(p.id) && p.v.acc !== m.v.acc && p.v.cur === m.v.cur && Math.abs(p.v.amt + m.v.amt) < 0.005 && Math.abs(daysBetween(m.v.date, p.v.date)) <= 3
      && (!m.v.partner || own.has(m.id) || !banks.find(b => b.id === p.v.acc)?.v.number) && (!p.v.partner || own.has(p.id) || !known))
      .sort((a, b) => Math.abs(daysBetween(m.v.date, a.v.date)) - Math.abs(daysBetween(m.v.date, b.v.date)))[0];
    if (p) { used.add(p.id); own.add(p.id); own.add(m.id); learn(p.v.acc, m.v.partner); learn(m.v.acc, p.v.partner); } }
  // Two matching transfers to the same number show that it belongs to one of the person's accounts, so transfers whose other side isn't imported yet count too.
  const mine = [...votes].flatMap(([acc, l]) => l.length > 1 && l.every(x => sameAccount(x, l[0])) ? [{ acc, no: l[0] }] : []);
  for (const t of raw) if (t.v.partner && mine.some(x => x.acc !== t.v.acc && sameAccount(x.no, t.v.partner))) own.add(t.id);
  return own;
}
export type { Snap };
