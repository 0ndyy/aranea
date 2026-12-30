import { describe, expect, it } from 'vitest';
import { fmt, parseAmount } from '../src/core/money.ts';
import { readFile, readNumber, sameAccount, toTxs } from '../src/core/george.ts';
import { readDate, shiftMonth, weekday } from '../src/core/dates.ts';
import { compute } from '../src/core/compute.ts';
import { demo } from '../src/core/demo.ts';
import { merge, type Kinds, type Rec, type Recs } from '../src/core/model.ts';
import { merchantKey } from '../src/core/categories.ts';
import { summary } from '../src/core/summary.ts';
const R = { CZK: 1, EUR: 25, USD: 20, THB: 0.7 }, s = (x: string) => x.replace(/\u00a0/g, ' ');
const p = (t: string) => { const r = parseAmount(t, R); return r.ok ? `${r.amt} ${r.cur}` : 'x ' + r.error; };
describe('typed amounts', () => {
  it.each([['40kc', '40 CZK'], ['40czk', '40 CZK'], ['40 Kč', '40 CZK'], ['15eur', '15 EUR'], ['24usd', '24 USD'], ['55$', '55 USD'], ['$55', '55 USD'], ['21bht', '21 THB'], ['€12.50', '12.5 EUR'], ['120+45', '165 CZK'], ['400usd+50', '450 USD'], ['10eur + 50kc', '12 EUR'],
    ['48+12.50 eur', '60.5 EUR'], ['1 200,50', '1200.5 CZK'], ['1.234,50 kč', '1234.5 CZK'], ['1,234.50 $', '1234.5 USD'], ['3*49', '147 CZK'], ['(10+5)*2 eur', '30 EUR'], ['100/4', '25 CZK'], ['120+', '120 CZK'], ['500,-', '500 CZK'], ['3 x 20', '60 CZK'], ['-20', '-20 CZK']])('%s', (a, b) => expect(p(a)).toBe(b));
  it.each(['', 'abc', '40 foo', '5/0', '10 20eur 5'])('rejects "%s"', a => expect(parseAmount(a, R).ok).toBe(false));
  it('shows symbols', () => { expect(s(fmt(-1200))).toBe('−1 200 Kč'); expect(fmt(24, 'USD')).toBe('$24.00'); expect(fmt(21, 'THB')).toBe('฿21.00'); expect(s(fmt(318000.4))).toBe('318 000 Kč'); expect(fmt(-0.2)).not.toContain('−'); expect(s(fmt(5, 'CZK', { sign: true }))).toBe('+5 Kč'); });
});
const bytes = (t: string, enc = 'utf-8') => enc === 'utf-16le' ? new Uint8Array([0xff, 0xfe, ...new Uint8Array(Buffer.from(t, 'utf16le'))]) : new Uint8Array(Buffer.from(t));
const HEAD = '"Datum zaúčtování","Název protiúčtu","Číslo protiúčtu","Částka","Měna","Zpráva pro příjemce"';
describe('George files', () => {
  const body = `${HEAD}\n"14.01.2027","Albert, Praha","","-312,50","CZK",""\n"13.01.2027","Jan ""Honza"" N.","19-2000145399/0800","1 000,00","CZK","díky"\n`;
  it('reads comma and quotes', () => { const r = readFile(bytes(body)); if (!r.ok) throw r; expect(r.rows.map(x => [x.date, x.amt, x.name])).toEqual([['2027-01-14', -312.5, 'Albert, Praha'], ['2027-01-13', 1000, 'Jan "Honza" N.']]); });
  it('reads UTF-16 and semicolons', () => { const r = readFile(bytes(`Booking Date;Partner Name;Amount;Currency\r\n2027-01-14;Žabka;-1234.50;CZK\r\n`, 'utf-16le')); if (!r.ok) throw r; expect(r.rows[0]).toMatchObject({ date: '2027-01-14', amt: -1234.5, name: 'Žabka' }); });
  it('reads windows-1250', () => { const t = 'Datum;N\xe1zev proti\xfa\xe8tu;\xc8\xe1stka;M\xecna\n1.2.2027;\x8eabka;-20,00;CZK\n'; const r = readFile(Uint8Array.from(t, c => c.charCodeAt(0))); if (!r.ok) throw r; expect(r.rows[0]).toMatchObject({ name: 'Žabka', amt: -20 }); });
  it('skips title lines above the header', () => { const r = readFile(bytes(`Historie transakcí\nÚčet;123/0800\n\nDatum;Popis;Částka\n1.2.2027;Kafe;-60,00\n`)); expect(r.ok && r.rows.length).toBe(1); });
  it('reads JSON', () => { const r = readFile(bytes(JSON.stringify([{ booking: '2027-01-14T00:00:00.000+0100', partnerName: 'Lidl', partnerAccount: { iban: '' }, amount: { value: -31250, precision: 2, currency: 'CZK' } }]))); expect(r.ok && r.rows[0].amt).toBe(-312.5); });
  it('asks when it cannot find the columns, then uses the answer', () => { const f = bytes('A;B;C\n1.2.2027;Kafe;-60,00\n'); const r = readFile(f); expect(r.ok).toBe(false); expect(!r.ok && r.header).toEqual(['A', 'B', 'C']); const q = readFile(f, { date: 0, name: 1, amt: 2 }); expect(q.ok && q.rows[0]).toMatchObject({ name: 'Kafe', amt: -60 }); });
  it('explains wrong files', () => { for (const h of ['%PDF-1.7', 'PK\x03\x04', '']) expect(readFile(bytes(h)).ok).toBe(false); });
  it('gives overlapping exports the same ids, and keeps real duplicates', () => { const row = (d: string) => ({ date: d, amt: -29, cur: 'CZK', name: 'Automat', partner: '', note: '', own: '' }); const a = toTxs([row('2027-01-01'), row('2027-01-01'), row('2027-01-02')], 'm', 1), b = toTxs([row('2027-01-02'), row('2027-01-03')], 'm', 2); expect(new Set(a.map(x => x.id)).size).toBe(3); expect(b[0].id).toBe(a[2].id); });
  it('numbers and accounts', () => { expect(readNumber('-1 234,50 CZK')).toBe(-1234.5); expect(readNumber('1,234.50')).toBe(1234.5); expect(readNumber('')).toBe(null); expect(sameAccount('CZ6508000000192000145399', '19-2000145399/0800')).toBe(true); expect(sameAccount('1/0800', '2/0800')).toBe(false); });
  it('dates', () => { expect(readDate('3. 2. 2027')).toBe('2027-02-03'); expect(readDate('31.2.2027')).toBe(null); expect(shiftMonth('2027-01-31', 1)).toBe('2027-02-28'); expect(weekday('2026-12-29')).toBe('Tue'); });
  it('shop names', () => { expect(merchantKey('ALBERT 0512 PRAHA 6')).toBe(merchantKey('Albert 0377 Brno')); expect(merchantKey('KARTA 4471')).not.toBe(merchantKey('KARTA 9912')); });
});
const rec = <T extends keyof Kinds>(t: T, id: string, v: Kinds[T]): Rec => ({ id, t, u: 1, by: 'a', v } as Rec);
const set = (l: Rec[]): Recs => { const m: Recs = new Map(); merge(m, l); return m; };
describe('money', () => {
  const tx = (id: string, acc: string, date: string, amt: number, name = 'Shop', more = {}) => rec('tx', id, { acc, date, amt, cur: 'CZK', name, src: 'george', ...more });
  const main = (a: object) => rec('account', 'main', { name: 'Main', kind: 'bank', cur: 'CZK', ...a }), sav = rec('account', 'sav', { name: 'Sav', kind: 'bank', cur: 'CZK', anchor: { date: '2027-01-10', amt: 5000, seen: ['s1'], at: 1 } });
  const base = [main({ anchor: { date: '2027-01-10', amt: 1000, seen: ['b'], at: 1 } }), sav, tx('a', 'main', '2027-01-05', -200), tx('b', 'main', '2027-01-10', 3000, 'From savings'), tx('s1', 'sav', '2027-01-10', -3000, 'To main'), tx('c', 'main', '2027-01-10', -50, 'Late booking'), tx('d', 'main', '2027-01-12', -100)];
  it('counts balances from the day the bank showed one', () => { const m = compute(set(base), '2027-01-15'), at = m.sources.find(s => s.id === 'main')!.at; expect(at('2027-01-15')).toBe(850); expect(at('2027-01-09')).toBe(-2000); expect(at('2027-01-01')).toBe(-1800); });
  it('does not shift balances when older history is imported later', () => { const m = compute(set([...base, tx('old', 'main', '2026-12-01', -999)]), '2027-01-15'); expect(m.sources.find(s => s.id === 'main')!.now).toBe(850); });
  it('own transfers are not spending or income', () => { const q = compute(set(base), '2027-01-15').month('2027-01'); expect(q.spent).toBe(350); expect(q.income).toBe(0); });
  it('interest that happens to match a shop payment is not a transfer', () => { const m = compute(set([main({ number: '1/0800' }), rec('account', 'sav', { name: 'S', kind: 'bank', cur: 'CZK', number: '2/0800' }), tx('x', 'main', '2027-01-02', -239, 'Netflix'), tx('y', 'sav', '2027-01-03', 239, 'Připsané úroky')]), '2027-01-15'); expect(m.month('2027-01').spent).toBe(239); expect(m.month('2027-01').income).toBe(239); });
  it('two people paying the same amount are not an own transfer', () => { const m = compute(set([main({ number: '1/0800' }), rec('account', 'sav', { name: 'S', kind: 'bank', cur: 'CZK', number: '2/0800' }), tx('x', 'main', '2027-01-02', -500, 'Rent', { partner: '99/0100' }), tx('y', 'sav', '2027-01-03', 500, 'Granny', { partner: '77/0300' })]), '2027-01-15'); expect(m.month('2027-01').spent).toBe(500); });
  it('changes always add up', () => { const m = compute(set(demo('2027-01-22')), '2027-01-22'); for (const [a, b] of [['2026-12-31', '2027-01-22'], ['2026-09-30', '2026-10-31'], ['2026-02-28', '2026-11-30']]) { const c = m.changes(a, b); expect(c.rows.reduce((q, r) => q + r.amt, 0)).toBeCloseTo(c.total, -1); } });
  it('money sent to Trading 212 is not a gain', () => { const snap = (date: string, total: number) => rec('snap', 'snap:' + date, { acc: 't', date, cur: 'CZK', total, items: [] }); const m = compute(set([main({ anchor: { date: '2027-01-01', amt: 9000, seen: [], at: 1 } }), rec('account', 't', { name: 'Trading 212', kind: 'broker', cur: 'CZK' }), snap('2027-01-01', 1000), snap('2027-01-15', 3100), tx('i', 'main', '2027-01-10', -2000, 'Trading 212 UK')]), '2027-01-15'); expect(m.net).toBe(10100); expect(m.month('2027-01').spent).toBe(0); expect(m.changes('2027-01-01', '2027-01-15').rows).toEqual([{ name: 'Trading 212 prices', amt: 100, go: 'invest' }]); });
  it('finds subscriptions, not groceries', () => { const m = compute(set(demo('2027-01-22')), '2027-01-22'), n = m.subs.map(x => x.name); expect(n).toEqual(expect.arrayContaining(['Vodafone', 'Spotify', 'Netflix', 'Dropbox'])); expect(n).not.toContain('Albert'); expect(m.subs.find(x => x.name === 'Dropbox')).toMatchObject({ amt: 4, cur: 'EUR' }); });
  it('newest change wins on every device, in any order', () => { const a = { ...base[2], u: 5, by: 'x' }, b = { ...base[2], u: 5, by: 'y', del: 1 as const }; const m1 = set([a, b]), m2 = set([b, a]); expect(m1.get('a')).toEqual(m2.get('a')); expect(m1.get('a')!.del).toBe(1); });
  it('survives an empty start', () => { const m = compute(new Map(), '2027-01-15'); expect(m.net).toBe(0); expect(m.series('y1').length).toBe(1); expect(m.forecast(8000).next.length).toBe(7); summary(m); });
  it('the summary for Claude has no payments, account numbers or documents', () => { const t = JSON.stringify(summary(compute(set(demo('2027-01-22')), '2027-01-22'))); for (const x of ['/0800', 'Albert', 'KARTA', 'invoice', 'babi']) expect(t).not.toContain(x); });
});
describe('months and years', () => {
  const m = compute(new Map(demo('2026-12-29').map(r => [r.id, r])), '2026-12-29');
  it('a year is the sum of its months', () => { const y = m.period('2025'), s = Array.from({ length: 12 }, (_, i) => m.month(`2025-${String(i + 1).padStart(2, '0')}`)); expect(y.now.spent).toBeCloseTo(s.reduce((a, x) => a + x.spent, 0)); expect(y.now.income).toBeCloseTo(s.reduce((a, x) => a + x.income, 0)); expect([...y.now.days.values()].reduce((a, b) => a + b, 0)).toBeCloseTo(y.now.spent); });
  it('a running month is compared with the same days of the month before', () => { const p = m.period('2026-12'); expect(p.open).toBe(true); expect(p.to).toBe(m.knownTo); expect(p.before!.list.every(t => t.date <= '2026-11-' + p.to.slice(8))).toBe(true); });
  it('the first year has nothing to compare with', () => { expect(m.period('2024').before).toBe(null); expect(m.period('2025').before).toBe(null); expect(m.period('2026').before).not.toBe(null); });
  it('graph steps back by calendar years and stops at the start', () => { const s = m.series('y1', 1); expect(m.frame('y1', 1).title).toBe('2025'); expect([s[0].date, s.at(-1)!.date, s.length]).toEqual(['2024-12-31', '2025-12-31', 13]); expect(m.older('y1', 1)).toBe(true); expect(m.older('y1', 2)).toBe(false); expect(m.series('y1', 2)[0].date).toBe(m.start); expect(m.series('all').at(-1)!.net).toBeCloseTo(m.net); expect(m.frame('m6', 1).title).toBe('Jan to Jun 2026'); expect(m.frame('m1', 1).title).toBe('November 2026'); });
  it('pace ends at the month total', () => { const p = m.pace('2026-11'); expect(p.real.length).toBe(30); expect(p.real.at(-1)).toBeCloseTo(m.month('2026-11').spent); expect(p.usual!.length).toBe(30); });
});
