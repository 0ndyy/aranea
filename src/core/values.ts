// Reads the past value of an investment from a table someone exported: any CSV with a date and an amount.
import { decode, parseCsv } from './csv.ts';
import { readDate, type Day } from './dates.ts';
import { readNumber } from './george.ts';
import { plain } from './categories.ts';
export interface Table { dates: number; /** Columns with amounts, the likeliest one first. */ amounts: { i: number; name: string; sample: string }[]; rows: string[][] }
const VALUE = /hodnot|value|stav|zustat|trzni|aktual|celk|balance|worth/, NOT = /\bcislo|number|\bid\b|isin|\bks\b|kus|pocet|kurz|cena|price|poplat|fee|symbol|smlouv/;
export function readTable(raw: Uint8Array): Table | string {
  if (raw[0] === 0x25 && raw[1] === 0x50) return 'This is a PDF. Export a CSV, or open the table in Excel and save it as CSV.';
  if (raw[0] === 0x50 && raw[1] === 0x4b) return 'This is an Excel file. Open it and save it as CSV first.';
  const all = parseCsv(decode(raw)), wide = Math.max(0, ...all.map(r => r.length)), isNum = (s = '') => /\d/.test(s) && !/[a-z]{4}/i.test(plain(s)) && !readDate(s) && readNumber(s) !== null;
  const cols = Array.from({ length: wide }, (_, i) => i), dates = cols.map(i => ({ i, n: all.filter(r => readDate(r[i] ?? '')).length })).sort((a, b) => b.n - a.n)[0]; if (!dates?.n) return "There's no column with dates in this file.";
  const rows = all.filter(r => readDate(r[dates.i] ?? '')), head = all.slice(0, all.indexOf(rows[0])).reverse().find(r => r.filter(Boolean).length > 1) ?? [];
  const amounts = cols.filter(i => i !== dates.i && rows.filter(r => isNum(r[i])).length >= rows.length * 0.6).map(i => ({ i, name: head[i] || `Column ${i + 1}`, sample: rows[0][i] })), score = (n: string) => (VALUE.test(plain(n)) ? 2 : 0) - (NOT.test(plain(n)) ? 3 : 0);
  if (!amounts.length) return "There's no column with amounts in this file."; return { dates: dates.i, amounts: amounts.sort((a, b) => score(b.name) - score(a.name)), rows };
}
/** One value a day, oldest first. With `add` the amounts are payments, so they add up. */
export function valuesOf(t: Table, col: number, add: boolean): { date: Day; amt: number }[] {
  const days = new Map<Day, number>(), list = t.rows.flatMap((r, n) => { const amt = readNumber(r[col] ?? ''); return amt === null ? [] : [{ date: readDate(r[t.dates])!, amt, n }]; }), down = list.length > 1 && list[0].date > list.at(-1)!.date; if (down) list.reverse();
  for (const x of list.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) days.set(x.date, add ? (days.get(x.date) ?? 0) + x.amt : x.amt);
  let s = 0; return [...days].map(([date, amt]) => ({ date, amt: Math.round((add ? s += amt : amt) * 100) / 100 }));
}
