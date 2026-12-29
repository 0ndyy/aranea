// Reads a transaction export from George (Česká spořitelna): CSV with any columns and separator, or JSON.
// George lets people pick columns, so they are found by name. If that fails, the person points at them once.
import { decode, parseCsv } from './csv.ts';
import { readDate, type Day } from './dates.ts';
import { plain } from './categories.ts';
import type { Tx } from './model.ts';

export type Field = 'date' | 'amt' | 'cur' | 'name' | 'partner' | 'note' | 'own' | 'origAmt' | 'origCur' | 'booked';
export type Columns = Partial<Record<Field, number>>;
export interface Row { date: Day; amt: number; cur: string; name: string; partner: string; note: string; own: string; orig?: { amt: number; cur: string } }
export interface Read { ok: true; rows: Row[]; skipped: number; own: string }
export interface Unread { ok: false; error: string; header?: string[]; sample?: string[][] }

// Most exact first. Compared without accents and capital letters.
const NAMES: Record<Field, string[]> = {
  date: ['datum provedeni', 'datum platby', 'datum transakce', 'transaction date', 'execution date', 'datum zauctovani', 'booking date', 'zauctovano', 'datum', 'date', 'valuta', 'datum valuty'],
  booked: ['datum zauctovani', 'booking date'],
  amt: ['castka', 'amount', 'castka v mene uctu', 'objem', 'suma', 'castka czk'],
  cur: ['mena', 'currency', 'mena uctu', 'mena castky'],
  name: ['nazev protiuctu', 'nazev protistrany', 'partner name', 'jmeno protistrany', 'nazev partnera', 'protistrana', 'obchodnik', 'merchant', 'partner', 'prijemce/platce', 'nazev'],
  partner: ['cislo protiuctu', 'protiucet', 'iban protiuctu', 'partner iban', 'partner account number', 'iban protistrany', 'cislo uctu protistrany', 'ucet protistrany', 'protiucet iban'],
  note: ['zprava pro prijemce', 'message for recipient', 'popis', 'booking details', 'poznamka', 'note', 'description', 'zprava pro me', 'zprava', 'reference', 'typ transakce', 'booking info', 'informace k platbe'],
  own: ['vlastni cislo uctu', 'cislo vlastniho uctu', 'own account number', 'own iban', 'iban', 'cislo uctu', 'vlastni ucet', 'ucet', 'account number'],
  origAmt: ['puvodni castka', 'castka v puvodni mene', 'original amount', 'castka platby', 'castka v cizi mene'],
  origCur: ['puvodni mena', 'original currency', 'mena platby', 'cizi mena'],
};
const clean = (s: string) => plain(s).replace(/[^a-z0-9/ ]/g, ' ').replace(/\s+/g, ' ').trim();
export function findColumns(header: string[]): Columns {
  const h = header.map(clean), cols: Columns = {}, used = new Set<number>();
  for (const f of ['amt', 'origAmt', 'origCur', 'cur', 'name', 'partner', 'note', 'date', 'own'] as Field[])
    for (const pass of [(a: string, b: string) => a === b, (a: string, b: string) => a.startsWith(b + ' ')])
      for (const n of NAMES[f]) { if (cols[f] !== undefined) break; const i = h.findIndex((x, j) => !used.has(j) && pass(x, n)); if (i >= 0) { cols[f] = i; used.add(i); } }
  return cols;
}
/** Bank style numbers: "-1 234,50", "1.234,50", "1,234.50", "-312,00 CZK". */
export function readNumber(s: string): number | null {
  let t = s.replace(/[−–]/g, '-').replace(/[^\d,.\-]/g, ''); const neg = t.startsWith('-') || t.endsWith('-'); t = t.replace(/-/g, '');
  if (!/\d/.test(t)) return null;
  const c = t.lastIndexOf(','), d = t.lastIndexOf('.');
  if (c >= 0 && d >= 0) t = c > d ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (c >= 0) t = t.split(',').length > 2 ? t.replace(/,/g, '') : t.replace(',', '.');
  else if (d >= 0 && t.split('.').length > 2) t = t.replace(/\./g, '');
  const n = Number(t); return Number.isFinite(n) ? (neg ? -n : n) : null;
}
export function readFile(bytes: Uint8Array, columns?: Columns): Read | Unread {
  if (bytes[0] === 0x25 && bytes[1] === 0x50) return { ok: false, error: 'This is a PDF. In George, choose CSV as the format.' };
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return { ok: false, error: 'This is an Excel file. In George, choose CSV as the format.' };
  const text = decode(bytes).trim();
  if (!text) return { ok: false, error: 'This file is empty.' };
  if (/^[[{]/.test(text)) return readJson(text);
  const table = parseCsv(text);
  let hi = 0, cols: Columns = columns ?? {};
  if (!columns) { hi = table.slice(0, 15).findIndex(r => { const c = findColumns(r); return c.date !== undefined && c.amt !== undefined; }); if (hi >= 0) cols = findColumns(table[hi]); }
  else hi = Math.max(0, widest(table));
  if (hi < 0) { const w = Math.max(0, widest(table)); return { ok: false, error: "I couldn't find the date and amount columns.", header: table[w] ?? [], sample: table.slice(w + 1, w + 4) }; }
  const rows: Row[] = []; let skipped = 0; const at = (r: string[], f: Field) => cols[f] === undefined ? '' : r[cols[f]!] ?? '';
  for (const r of table.slice(hi + 1)) {
    const date = readDate(at(r, 'date')) ?? readDate(at(r, 'booked')), amt = readNumber(at(r, 'amt'));
    if (!date || amt === null) { skipped++; continue; }
    const cur = (at(r, 'cur') || at(r, 'amt').replace(/[^A-Za-zč]/g, '')).toUpperCase(), oa = readNumber(at(r, 'origAmt')), oc = at(r, 'origCur').toUpperCase();
    rows.push(finish({ date, amt, cur, name: at(r, 'name'), partner: at(r, 'partner'), note: at(r, 'note'), own: at(r, 'own') }, oa, oc));
  }
  if (!rows.length) return { ok: false, error: 'There are no payments in this file.', header: table[hi], sample: table.slice(hi + 1, hi + 4) };
  return { ok: true, rows, skipped, own: rows.find(r => r.own)?.own ?? '' };
}
const widest = (t: string[][]) => t.slice(0, 15).reduce((b, r, i) => r.length > (t[b]?.length ?? 0) ? i : b, 0);
function finish(r: Row, oa: number | null, oc: string): Row {
  const cur = r.cur === 'KČ' || r.cur === 'KC' || !/^[A-Z]{3}$/.test(r.cur) ? 'CZK' : r.cur;
  const orig = oa !== null && /^[A-Z]{3}$/.test(oc) && oc !== cur ? { amt: Math.abs(oa) * Math.sign(r.amt || -1), cur: oc } : undefined;
  const tidy = (s: string) => s.replace(/\s+/g, ' ').trim();
  return { ...r, cur, name: tidy(r.name) || tidy(r.note).slice(0, 60) || r.partner || 'Payment', note: tidy(r.note), partner: tidy(r.partner), ...(orig ? { orig } : {}) };
}
function readJson(text: string): Read | Unread {
  try {
    const j = JSON.parse(text), list: any[] = Array.isArray(j) ? j : j.transactions ?? j.collection ?? [];
    const money = (a: any) => a == null ? null : typeof a === 'number' ? a : a.value / 10 ** (a.precision ?? 0);
    const acc = (a: any) => typeof a === 'string' ? a : a?.iban || [a?.number, a?.bankCode].filter(Boolean).join('/') || '';
    const rows = list.flatMap((t): Row[] => { const date = readDate(String(t.booking ?? t.bookingDate ?? t.valuation ?? '')), amt = money(t.amount); if (!date || amt == null) return [];
      return [finish({ date, amt, cur: t.amount?.currency ?? t.currency ?? '', name: t.partnerName ?? t.partner?.name ?? '', partner: acc(t.partnerAccount), note: t.reference ?? t.note ?? '', own: acc(t.ownerAccount ?? t.account) }, money(t.originalAmount ?? null), t.originalAmount?.currency ?? '')]; });
    return rows.length ? { ok: true, rows, skipped: list.length - rows.length, own: rows.find(r => r.own)?.own ?? '' } : { ok: false, error: 'There are no payments in this file.' };
  } catch { return { ok: false, error: "This file isn't complete. Try exporting it again." }; }
}
/** Compares Czech account numbers written as IBAN or as 19-2000145399/0800. */
export function sameAccount(a?: string, b?: string): boolean {
  const norm = (s: string) => { const t = s.replace(/\s/g, '').toUpperCase(); const i = t.match(/^CZ\d{2}(\d{4})(\d{6})(\d{10})$/); if (i) return `${+i[2]}-${+i[3]}/${i[1]}`; const m = t.match(/^(?:(\d{1,6})-)?(\d{2,10})(?:\/(\d{4}))?$/); return m ? `${+(m[1] ?? 0)}-${+m[2]}/${m[3] ?? '0800'}` : t; };
  return !!a && !!b && norm(a) === norm(b);
}
const hash = (s: string) => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return ((b >>> 0).toString(36) + (a >>> 0).toString(36)); };
/** The same payment always gets the same id, so importing overlapping files never adds it twice. */
export function toTxs(rows: Row[], acc: string, at: number): { id: string; v: Tx }[] {
  const seen = new Map<string, number>();
  return rows.map(r => { const k = [r.date, r.amt.toFixed(2), r.cur, plain(r.name)].join('|'), n = seen.get(k) ?? 0; seen.set(k, n + 1);
    const v: Tx = { acc, date: r.date, amt: r.amt, cur: r.cur, name: r.name, src: 'george', at }; if (r.note && r.note !== r.name) v.note = r.note; if (r.partner) v.partner = r.partner; if (r.orig) v.orig = r.orig;
    return { id: `tx:${acc}:${hash(k)}:${n}`, v }; });
}
