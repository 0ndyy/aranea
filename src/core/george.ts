// Reads a transaction export from George (Česká spořitelna): CSV with any columns and separator, or JSON.
// George lets people pick columns, so they are found by name. If that fails, the person points at them once.
import { decode, parseCsv } from './csv.ts';
import { readDate, type Day } from './dates.ts';
import { plain } from './categories.ts';
import type { Tx } from './model.ts';

export type Field = 'date' | 'amt' | 'cur' | 'name' | 'partner' | 'note' | 'own' | 'origAmt' | 'origCur' | 'booked' | 'place' | 'ownName' | 'order' | 'noteMe' | 'memo' | 'type' | 'cat' | 'id' | 'acct' | 'acctName';
export type Columns = Partial<Record<Field, number>>;
export interface Row { date: Day; amt: number; cur: string; name: string; partner: string; note: string; own: string; ownName?: string; id?: string; hint?: string; orig?: { amt: number; cur: string } }
export interface Read { ok: true; rows: Row[]; skipped: number; own: string }
export interface Unread { ok: false; error: string; header?: string[]; sample?: string[][] }

// Most exact first. Compared without accents and capital letters.
const NAMES: Record<Field, string[]> = {
  date: ['datum provedeni', 'datum platby', 'datum transakce', 'transaction date', 'execution date', 'datum zauctovani', 'booking date', 'zauctovano', 'datum', 'date', 'valuta', 'datum valuty'],
  booked: ['datum zauctovani', 'booking date'],
  amt: ['castka', 'amount', 'castka v mene uctu', 'objem', 'suma', 'castka czk'],
  cur: ['mena', 'currency', 'mena uctu', 'mena castky'],
  name: ['nazev protiuctu', 'nazev protistrany', 'partner name', 'jmeno protistrany', 'nazev partnera', 'protistrana', 'partner', 'prijemce/platce', 'nazev'],
  place: ['misto pouziti karty', 'misto platby', 'misto transakce', 'nazev obchodnika', 'obchodnik', 'merchant name', 'merchant'],
  order: ['nazev prikazu/souhlasu', 'nazev prikazu', 'nazev souhlasu'],
  ownName: ['nazev uctu vlastnika', 'nazev vlastniho uctu', 'nazev meho uctu', 'own account name'],
  // Not said whose account it is. ownSide() decides.
  acct: ['cislo uctu', 'ucet', 'account number'], acctName: ['nazev uctu', 'account name'],
  partner: ['cislo protiuctu', 'protiucet', 'iban protiuctu', 'partner iban', 'partner account number', 'iban protistrany', 'cislo uctu protistrany', 'ucet protistrany', 'protiucet iban', 'iban'],
  note: ['zprava pro prijemce', 'message for recipient', 'popis', 'booking details', 'note', 'description', 'zprava', 'reference', 'booking info', 'informace k platbe'],
  noteMe: ['zprava pro me', 'message for me'], memo: ['poznamka', 'vlastni poznamka', 'my note'], type: ['typ transakce', 'typ platby', 'transaction type'], cat: ['kategorie', 'category'],
  id: ['id transakce', 'identifikace transakce', 'transaction id'],
  own: ['cislo uctu vlastnika', 'vlastni cislo uctu', 'cislo vlastniho uctu', 'own account number', 'own iban', 'vlastni ucet'],
  origAmt: ['puvodni castka', 'castka v puvodni mene', 'original amount', 'castka platby', 'castka v cizi mene'],
  origCur: ['puvodni mena', 'original currency', 'mena platby', 'cizi mena'],
};
const clean = (s: string) => plain(s).replace(/[^a-z0-9/ ]/g, ' ').replace(/\s+/g, ' ').trim();
export function findColumns(header: string[]): Columns {
  const h = header.map(clean), cols: Columns = {}, used = new Set<number>();
  for (const f of ['id', 'ownName', 'order', 'place', 'noteMe', 'memo', 'type', 'cat', 'amt', 'origAmt', 'origCur', 'cur', 'partner', 'name', 'note', 'date', 'own', 'acctName', 'acct'] as Field[])
    for (const pass of [(a: string, b: string) => a === b, (a: string, b: string) => b !== 'nazev' && b !== 'reference' && a.startsWith(b + ' ')])  // "Název ..." can be many things, so only a bare "Název" counts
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
  const rows: Row[] = []; let skipped = 0; const side = ownSide(table.slice(hi + 1), cols), at = (r: string[], f: Field) => cols[f] === undefined ? '' : r[cols[f]!] ?? '';
  for (const r of table.slice(hi + 1)) {
    const date = readDate(at(r, 'date')) ?? readDate(at(r, 'booked')), amt = readNumber(at(r, 'amt'));
    if (!date || amt === null) { skipped++; continue; }
    const cur = (at(r, 'cur') || at(r, 'amt').replace(/[^A-Za-zč]/g, '')).toUpperCase(), oa = readNumber(at(r, 'origAmt')), oc = at(r, 'origCur').toUpperCase();
    const acct = splitPartner(at(r, 'acct')), pa = splitPartner(at(r, 'partner')), other = side === 'acct' ? pa : acct.num ? { num: acct.num, words: acct.words || (side === 'partner' ? '' : pa.words) } : side === 'partner' ? acct : { num: pa.num, words: acct.words || pa.words }, { num, words } = other, own = tidy(at(r, 'own')) || (side === 'acct' ? acct.num : side === 'partner' ? pa.num : ''), notes = [...new Set([at(r, 'note'), at(r, 'noteMe'), at(r, 'memo')].map(tidy).filter(Boolean))], id = tidy(at(r, 'id')), kind = [at(r, 'cat'), at(r, 'type')].map(tidy), hint = kind.some(Boolean) ? kind.join(' | ') : '';
    rows.push(finish({ date, amt, cur, name: tidy(at(r, 'name')) || (side === 'acct' ? '' : tidy(at(r, 'acctName'))) || tidy(at(r, 'place')) || words || tidy(at(r, 'order')) || (notes[0] ?? '').slice(0, 60) || num || tidy(at(r, 'type')), partner: num, note: notes.join(' · '), own, ownName: tidy(at(r, 'ownName')) || (side === 'acct' ? tidy(at(r, 'acctName')) : ''), ...(id ? { id } : {}), ...(hint ? { hint } : {}) }, oa, oc));
  }
  if (!rows.length) return { ok: false, error: 'There are no payments in this file.', header: table[hi], sample: table.slice(hi + 1, hi + 4) };
  return { ok: true, rows, skipped, own: rows.find(r => r.own)?.own ?? '' };
}
/** Which column, if any, holds the person's own account: the one with the same number on every row while the other one changes. A savings account that only ever trades with one other account gives no answer, and then neither counts. */
function ownSide(rows: string[][], cols: Columns): 'acct' | 'partner' | null {
  const nums = (f: Field) => rows.filter(r => r.length > 1).map(r => cols[f] === undefined ? '' : splitPartner(r[cols[f]!] ?? '').num), a = nums('acct'), b = nums('partner'), same = (l: string[]) => l.length > 2 && !!l[0] && l.every(x => x === l[0]), many = (l: string[]) => new Set(l.filter(Boolean)).size > 1;
  return same(a) && many(b) ? 'acct' : same(b) && many(a) ? 'partner' : null;
}
const tidy = (s: string) => s.replace(/\s+/g, ' ').trim();
/** "Protiúčet" can hold an account number, a name, or both. */
const splitPartner = (s: string) => { const t = tidy(s), m = t.match(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b|(?:\d{1,6}-)?\d{2,10} ?\/ ?\d{4}\b|^(?:\d{1,6}-)?\d{2,10}$/); return m ? { num: m[0].replace(/\s/g, ''), words: tidy(t.replace(m[0], ' ').replace(/[(),;]/g, ' ')).replace(/^[-–\s]+|[-–\s]+$/g, '') } : /[a-z]/i.test(plain(t)) ? { num: '', words: t } : { num: t, words: '' }; };
const widest = (t: string[][]) => t.slice(0, 15).reduce((b, r, i) => r.length > (t[b]?.length ?? 0) ? i : b, 0);
function finish(r: Row, oa: number | null, oc: string): Row {
  const cur = r.cur === 'KČ' || r.cur === 'KC' || !/^[A-Z]{3}$/.test(r.cur) ? 'CZK' : r.cur;
  const orig = oa !== null && /^[A-Z]{3}$/.test(oc) && oc !== cur ? { amt: Math.abs(oa) * Math.sign(r.amt || -1), cur: oc } : undefined;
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
/** An account number as IBAN or as 19-2000145399/0800, in one form. The bank code is empty when the text has none. */
const split = (s: string) => { const t = s.replace(/\s/g, '').toUpperCase(), i = t.match(/^CZ\d{2}(\d{4})(\d{6})(\d{10})$/); if (i) return { no: `${+i[2]}-${+i[3]}`, bank: i[1] }; const m = t.match(/^(?:(\d{1,6})-)?(\d{2,10})(?:\/(\d{4}))?$/); return m ? { no: `${+(m[1] ?? 0)}-${+m[2]}`, bank: m[3] ?? '' } : { no: t, bank: '' }; };
/** A missing bank code matches any: the building savings bank has its own code, and exports may leave it out. */
export function sameAccount(a?: string, b?: string): boolean { if (!a || !b) return false; const x = split(a), y = split(b); return x.no === y.no && (x.bank === y.bank || !x.bank || !y.bank); }
/** One spelling for an account number, however the bank wrote it. */
export const accountKey = (s: string) => split(s).no;
export const tail = (own: string) => split(own).no.replace(/\D/g, '').slice(-4);

// ---- several accounts: George makes one file for each
export interface Group { file: string; own: string; ownName: string; files: Row[][] }
/** One file is one account. Only files that name the same own number are put together. */
export function groupRows(files: { name: string; rows: Row[] }[]): Group[] {
  const out: Group[] = [];
  for (const f of files) { const all = new Set(f.rows.map(r => r.own).filter(Boolean)), own = all.size === 1 ? [...all][0] : '', g = own ? out.find(g => sameAccount(g.own, own)) : undefined; if (g) { g.files.push(f.rows); g.file += ', ' + f.name; } else out.push({ file: f.name, own, ownName: f.rows.find(r => r.ownName)?.ownName ?? '', files: [f.rows] }); }
  return out;
}
export const KINDS = ['Main account', 'Savings account', 'Building savings'] as const;
/** A first guess at what to call a new account, from the file's name and what's in it. The person can change it. */
export function accountName(g: Group): string {
  const n = plain(`${g.file} ${g.ownName}`), rows = g.files.flat(), has = (re: RegExp) => rows.filter(r => re.test(plain(`${r.name} ${r.note} ${r.hint ?? ''}`))).length;
  if (/penz|\bdps\b/.test(n)) return 'Pension savings'; if (/staveb/.test(n) || has(/statni podpor|stavebni spor/)) return KINDS[2]; if (/spori|savings/.test(n)) return KINDS[1]; if (/bezn|osobni/.test(n) || plain(g.ownName) === 'ucet') return KINDS[0];
  return has(/\bkart(a|ou|y)\b|\bcard\b/) > 1 || rows.length > 40 ? KINDS[0] : has(/\burok/) ? KINDS[1] : '';
}
/** What stays the same in a file's name from one export to the next. */
export const stem = (file: string) => plain(file).replace(/\.\w+$/, '').replace(/[\d\s_().-]+/g, ' ').trim();
/** Which saved account a file belongs to: by its number, by payments already here, or by the file's name. */
export function matchAccount(g: Group, accounts: { id: string; v: { number?: string; file?: string } }[], saved: { id: string; v: Tx }[]): string | undefined {
  const by = accounts.find(a => sameAccount(a.v.number, g.own)); if (by) return by.id;
  const hits = accounts.map(a => ({ id: a.id, n: compareTxs(joinTxs(g.files, a.id, 0), saved.filter(t => t.v.acc === a.id)).same })).sort((a, b) => b.n - a.n); if (hits[0]?.n && hits[0].n > (hits[1]?.n ?? 0)) return hits[0].id;
  const digits = g.file.replace(/\D/g, ''), no = accounts.filter(a => { const d = a.v.number ? split(a.v.number).no.split('-')[1] : ''; return d && d.length > 5 && digits.includes(d); }); if (no.length === 1) return no[0].id;
  const s = stem(g.file), named = s ? accounts.filter(a => a.v.file === s) : []; return named.length === 1 ? named[0].id : undefined;
}
export const accountId = (g: Pick<Group, 'own'>, name: string) => 'acc:' + (g.own ? hash(split(g.own).no) : name === KINDS[0] ? 'main' : name === KINDS[1] ? 'savings' : hash(plain(name)));
const hash = (s: string) => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return ((b >>> 0).toString(36) + (a >>> 0).toString(36)); };
/** The same payment always gets the same id, so importing overlapping files never adds it twice. George's own transaction ID is used when the file has it. */
export function toTxs(rows: Row[], acc: string, at: number): { id: string; v: Tx }[] {
  const seen = new Map<string, number>();
  return rows.map(r => { const k = (r.id ? ['id', r.id, r.date, r.amt.toFixed(2), r.cur] : [r.date, r.amt.toFixed(2), r.cur, plain(r.name)]).join('|'), n = seen.get(k) ?? 0; seen.set(k, n + 1);
    const v: Tx = { acc, date: r.date, amt: r.amt, cur: r.cur, name: r.name, src: 'george', at }; if (r.note && r.note !== r.name) v.note = r.note; if (r.partner) v.partner = r.partner; if (r.orig) v.orig = r.orig; if (r.id) v.bid = r.id; if (r.hint) v.hint = r.hint;
    return { id: `tx:${acc}:${hash(k)}:${n}`, v }; });
}
type Saved = { id: string; v: Tx };
/** Files that overlap give each payment once. */
export const joinTxs = (files: Row[][], acc: string, at: number): Saved[] => [...new Map(files.flatMap(f => toTxs(f, acc, at)).map(t => [t.id, t])).values()];
/** Splits a file's payments into new ones and ones already saved. Saved ones get better names from a richer export, and keep the person's own choices. */
export function compareTxs(file: Saved[], saved: Saved[]): { add: Saved[]; fix: Saved[]; same: number; ids: Map<string, string> } {
  const byId = new Map(saved.map(t => [t.id, t])), byBank = new Map(saved.filter(t => t.v.bid).map(t => [`${t.v.bid}|${t.v.date}|${t.v.amt}`, t])), used = new Set<string>(), add: Saved[] = [], fix: Saved[] = [], ids = new Map<string, string>(), left: Saved[] = [];
  const pair = (t: Saved, o: Saved) => { used.add(o.id); ids.set(t.id, o.id); if (o.v.bid && !t.v.bid) return; const { cat, noDoc, at } = o.v, v: Tx = { ...t.v, ...(cat ? { cat } : {}), ...(noDoc ? { noDoc } : {}), ...(at ? { at } : {}) }, key = (x: Tx) => JSON.stringify([x.name, x.note ?? '', x.partner ?? '', x.bid ?? '', x.hint ?? '']); if (key(v) !== key(o.v)) fix.push({ id: o.id, v }); };
  for (const t of file) { const o = byId.get(t.id) ?? (t.v.bid ? byBank.get(`${t.v.bid}|${t.v.date}|${t.v.amt}`) : undefined); if (o && !used.has(o.id)) pair(t, o); else left.push(t); }
  // the same payment saved from an export without transaction IDs, or the other way round
  for (const t of left) { const like = saved.filter(o => !used.has(o.id) && !(o.v.bid && t.v.bid) && !!(o.v.bid || t.v.bid) && o.v.src === 'george' && o.v.date === t.v.date && o.v.cur === t.v.cur && Math.abs(o.v.amt - t.v.amt) < 0.005), o = like.find(o => plain(o.v.name) === plain(t.v.name)) ?? like[0]; if (o) pair(t, o); else { add.push(t); ids.set(t.id, t.id); } }
  return { add, fix, same: file.length - add.length, ids };
}
