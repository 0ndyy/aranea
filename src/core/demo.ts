// Made-up numbers for looking around and for tests. Nobody's real money.
import type { Kinds, Rec, Snap } from './model.ts';
import { addDays, addMonths, day, monthEnd, monthOf, type Day } from './dates.ts';
export function demo(now: Day): Rec[] {
  const out: Rec[] = []; const put = <T extends keyof Kinds>(t: T, id: string, v: Kinds[T]) => { out.push({ id, t, u: 1, by: 'demo', v } as Rec); };
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const between = (a: number, b: number) => Math.round(a + rnd() * (b - a));
  let n = 0; const tx = (acc: string, date: Day, name: string, amt: number, more: Partial<Kinds['tx']> = {}) => { if (date <= addDays(now, -8)) put('tx', `tx:${acc}:demo${n++}`, { acc, date, amt, cur: 'CZK', name, src: 'george', at: 1, ...more }); };
  const ym0 = monthOf(now);
  for (let i = -30; i <= 0; i++) {
    const ym = addMonths(ym0, i), d = (x: number) => day(+ym.slice(0, 4), +ym.slice(5), Math.min(x, +monthEnd(ym).slice(8))), mo = +ym.slice(5);
    for (const x of [3, 9, 16, 22, 28]) tx('main', d(x), ['Albert', 'Lidl', 'Billa'][between(0, 2)], -between(180, 620));
    tx('main', d(4), 'Kantýna', -between(600, 1100)); tx('main', d(5), 'Lítačka jízdenka', -655); tx('main', d(24), 'Vodafone', -300); tx('main', d(26), 'Spotify', -170); tx('main', d(27), 'Netflix', -239);
    tx('main', d(3), 'Dropbox', -98, { orig: { amt: -4, cur: 'EUR' } });
    tx('main', d(13), 'České dráhy', -between(180, 420)); if (mo % 2) tx('main', d(18), 'Cinema City', -between(220, 480)); if (mo % 3 === 0) { tx('main', d(12), 'Zalando', -between(700, 1900)); tx('main', d(17), 'Zalando', 450, { hint: 'Nezatříděné příjmy|Vrácení platby kartou' }); }
    if (mo >= 7 && mo <= 9) tx('main', d(10), 'Výplata brigáda', mo === 9 ? 9000 : 26500);
    if (mo === 12) { tx('main', d(15), 'Alza dárky', -3900); tx('main', d(20), 'Dárek od babičky', 3000); }
    const move = mo === 8 ? -18000 : mo === 7 ? -12000 : 3500; tx('main', d(11), move > 0 ? 'Ze spoření' : 'Na spoření', move, { partner: '222222/0800' }); tx('sav', d(11), move > 0 ? 'Na běžný účet' : 'Z běžného účtu', -move, { partner: '111111/0800' });
    if (mo === 10 && i > -12) { tx('main', d(6), 'Alza notebook', -24000, { cat: 'Shopping' }); tx('main', d(5), 'Ze spoření', 21000, { partner: '222222/0800' }); tx('sav', d(5), 'Na běžný účet', -21000, { partner: '111111/0800' }); }
    const sent = { hint: 'Nezatříděné výdaje|Tuzemská odchozí úhrada' }; if (mo % 2 === 0) tx('main', d(14), 'Petr Vzor', mo % 4 ? -150 : -320, { ...sent, partner: '333333/0300' }); if (mo % 3 === 0) tx('main', d(19), 'Eva Vzorová', 250, { hint: 'Ostatní příjmy|Příchozí úhrada', partner: '555555/0300' });
    if (i >= -14) tx('main', d(15), 'Česká spořitelna - penzijní společnost', -500, { ...sent, partner: '444444/0800' });
    tx('sav', monthEnd(ym), 'Připsané úroky', between(180, 240));
  }
  tx('main', addDays(now, -9), 'KARTA 4471', -210); tx('main', addDays(now, -10), 'Datart sluchátka', -1290);
  const anchor = (amt: number, acc: string) => { const l = out.filter(r => r.t === 'tx' && (r.v as Kinds['tx']).acc === acc), to = l.map(r => (r.v as Kinds['tx']).date).sort().at(-1)!; return { anchor: { date: to, amt, seen: l.filter(r => (r.v as Kinds['tx']).date === to).map(r => r.id), at: Date.parse(addDays(now, -8)) }, lastImport: addDays(now, -8), dataTo: to }; };
  put('account', 'main', { name: 'Main account', kind: 'bank', number: '111111/0800', cur: 'CZK', role: 'main', ...anchor(4600, 'main') });
  put('account', 'sav', { name: 'Savings account', kind: 'bank', number: '222222/0800', cur: 'CZK', role: 'savings', ...anchor(80000, 'sav') });
  put('account', 't212', { name: 'Trading 212', kind: 'broker', cur: 'EUR' });
  // the account was connected 60 days ago; everything before that is worked out from its past orders
  const past = { acc: 't212', cur: 'EUR', made: now, days: [] as Day[], total: [] as number[], cash: [] as number[], items: [['VWCE', 'World fund'], ['IMEU', 'Europe fund'], ['SGLN', 'Gold']].map(([id, name]) => ({ id, name, first: 0, by: 'market' as const, worth: [] as number[] })) }, r2 = (n: number) => Math.round(n * 100) / 100;
  const act = (i: number, kind: Kinds['act']['kind'], amt: number, more: Partial<Kinds['act']> = {}) => put('act', `act:demo${i}${kind}${more.sym ?? ''}`, { acc: 't212', date: addDays(now, -i), kind, amt, cur: 'EUR', ...more });
  for (let i = 900; i > 0; i -= 30) { act(i, 'in', 168); act(i, 'buy', -90, { sym: 'VWCE', name: 'World fund', qty: 0.9, auto: true }); act(i, 'buy', -36, { sym: 'IMEU', name: 'Europe fund', qty: 1.2, auto: true }); act(i, 'buy', -23, { sym: 'SGLN', name: 'Gold', qty: 0.5 }); act(i - 9, 'interest', 0.9); if (i % 90 === 0) act(i - 4, 'dividend', 6.4, { sym: 'IMEU', name: 'Europe fund' }); }
  act(400, 'sell', 210, { sym: 'SGLN', name: 'Gold', qty: -4, gain: 31 });
  for (let i = 900; i >= 0; i -= i > 60 ? 7 : 1) { const grown = Math.min(1, 0.03 + 0.97 * (900 - i) / 870), k0 = 1 - Math.min(i, 390) / 390 * 0.14 + Math.sin(i / 23) * 0.025 + Math.sin(i / 5) * 0.006, k = k0 * grown, w = 3280 * k, e = 1240 * k, g = 800 * (1 - Math.min(i, 390) / 390 * 0.1) * grown, spare = 600 * grown, date = addDays(now, -i);
    if (i > 60) { past.days.push(date); past.total.push(r2(w + e + g + spare)); past.cash.push(r2(spare)); [w, e, g].forEach((v, j) => past.items[j].worth.push(r2(v))); }
    else put('snap', `snap:t212:${date}`, { acc: 't212', date, cur: 'EUR', total: w + e + g + spare, items: [{ id: 'VWCE', name: 'World fund', cur: 'EUR', value: w, cost: 2720, qty: 27.31 }, { id: 'IMEU', name: 'Europe fund', cur: 'EUR', value: e, cost: 1100, qty: 36.2 }, { id: 'SGLN', name: 'Gold', cur: 'EUR', value: g, cost: 700, qty: 11.4 }, { id: 't212:cash', name: 'Cash, not invested', cur: 'EUR', value: spare, cash: true }],
      pies: [{ id: '1', name: 'Long run', value: w * 0.8 + e, cost: 2720 * 0.8 + 1100, goal: 10000, div: 41, items: [{ id: 'VWCE', value: w * 0.8, cost: 2720 * 0.8, share: 0.68, want: 0.7 }, { id: 'IMEU', value: e, cost: 1100, share: 0.32, want: 0.3 }] }], waiting: i ? undefined : [{ id: 'w1', name: 'Gold', side: 'buy', type: 'limit', qty: 1, cur: 'EUR', at: 66 }] } as Snap);
    put('rate', `rate:${date}`, { date, src: 'demo', rates: { EUR: 24.6 + Math.sin(i / 40) * 0.35, USD: 22.4 + Math.sin(i / 31) * 0.5, THB: 0.69, GBP: 29.2 } }); }
  put('past', 'past:t212', past);
  put('risk', 'risk:VWCE', { risk: 'medium' }); put('risk', 'risk:IMEU', { risk: 'medium' }); put('risk', 'risk:SGLN', { risk: 'low' });
  put('invest', 'conseq', { name: 'Conseq bonds', where: 'Conseq', cur: 'CZK', cost: 48000, risk: 'low', values: [{ date: addDays(now, -900), amt: 48000 }, { date: addDays(now, -200), amt: 48900 }, { date: addDays(now, -20), amt: 50000 }] });
  put('thing', 'laptop', { name: 'Laptop', cur: 'CZK', amt: 24000, date: day(+addMonths(ym0, -2).slice(0, 4), +addMonths(ym0, -2).slice(5), 6) }); put('thing', 'oldphone', { name: 'Old phone', cur: 'CZK', amt: 6500, date: addDays(now, -700), gone: addDays(now, -95) }); put('thing', 'camera', { name: 'Camera', cur: 'EUR', amt: 456, date: addDays(now, -130) });
  put('goal', 'bike', { name: 'Bike', cur: 'CZK', target: 30000, saved: 18000, by: addMonths(ym0, 6) });
  put('income', 'job', { name: 'the summer job', amt: 25000, cur: 'CZK', date: day(+now.slice(0, 4) + (now.slice(5) > '05-01' ? 1 : 0), 7, 10), months: 2 });
  put('doc', 'd1', { name: 'Laptop invoice', kind: 'Invoices', date: addDays(now, -80), until: addDays(now, 650), amt: 24000, cur: 'CZK', thing: 'laptop' }); put('doc', 'd2', { name: 'Study confirmation', kind: 'Important', date: addDays(now, -90), until: addDays(now, 270) }); put('doc', 'd3', { name: 'Trading 212 statement', kind: 'Taxes', date: addDays(now, -20) });
  put('settings', 'settings', { cushion: 50000 });
  return out;
}
