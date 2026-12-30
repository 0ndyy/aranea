import type { Day } from './dates.ts';
// Everything Aranea saves is a list of small records. Each has an id, a time and a device,
// so two devices can edit at once and the newest change wins per record.
export interface Rec<T extends keyof Kinds = keyof Kinds> { id: string; t: T; u: number; by: string; del?: 1; v: Kinds[T] }

export interface Account { name: string; kind: 'bank' | 'broker'; number?: string; cur: string; role?: 'main' | 'savings';
  /** What the bank showed on a day. Balances on other days are counted from here. `seen` = that day's payments already included. */
  anchor?: { date: Day; amt: number; seen: string[]; at: number }; lastImport?: Day; dataTo?: Day;
  /** Pension savings at the bank: part of the net worth, but not bank money to spend. Unset means Aranea decides from the name and the payments. */ pension?: boolean;
  /** What its exported files are called, to recognise the next one. */ file?: string }
export interface Tx { acc: string; date: Day; amt: number; cur: string; name: string; note?: string; partner?: string;
  /** What was paid in the shop's own currency, when it differs. */ orig?: { amt: number; cur: string }; cat?: string; noDoc?: boolean; /** Has no category and the person wants to sort it another time. */ later?: boolean; src: 'george' | 'typed'; at?: number;
  /** George's transaction ID, and its category and type of payment. */ bid?: string; hint?: string }
export interface Holding { id: string; name: string; cur: string; value: number; cost?: number; cash?: boolean; qty?: number }
export interface Pie { id: string; name: string; value: number; cost: number; cash?: number; goal?: number; div?: number; items: { id: string; value: number; cost: number; share?: number; want?: number }[] }
export interface Waiting { id: string; name: string; side: 'buy' | 'sell'; type: string; qty?: number; amt?: number; cur?: string; at?: number }
export interface Snap { acc: string; date: Day; cur: string; total: number; items: Holding[]; paidIn?: number; pies?: Pie[]; waiting?: Waiting[]; /** Permissions the key doesn't have, as Trading 212 calls them. */ lacks?: string[] }
/** One thing that happened in a broker account. `amt` is what it did to the cash there. */
export interface Act { acc: string; date: Day; kind: 'buy' | 'sell' | 'change' | 'dividend' | 'interest' | 'in' | 'out' | 'fee'; amt: number; cur: string; sym?: string; name?: string; qty?: number; /** Profit taken by a sale. */ gain?: number; auto?: boolean; what?: string }
/** What a broker account was worth before it was connected, worked out by the daily job from past orders. An estimate, never a value the broker showed. */
export interface Past { acc: string; cur: string; made: Day; days: Day[]; total: number[]; cash: number[]; items: { id: string; name: string; /** Index of its first day. */ first: number; by: 'market' | 'trades'; worth: number[] }[]; /** Something in the past is missing or doesn't add up. */ gaps?: boolean }
export interface Invest { name: string; where?: string; cur: string; cost?: number; risk?: Risk; values: { date: Day; amt: number }[];
  /** The bank's pension savings. Its value grows with every payment sent there, and it stays out of the person's own investments. */ pension?: true }
export interface Thing { name: string; cur: string; amt: number; date: Day; /** The first day it wasn't theirs any more. It stays in the past. */ gone?: Day }
export interface Goal { name: string; cur: string; target: number; saved: number; by?: string }
export interface Doc { name: string; kind: DocKind; date: Day; until?: Day; tx?: string; thing?: string; amt?: number; cur?: string; file?: { id: string; name: string; type: string; size: number } }
/** `key` is a shop's name (merchantKey), or "acc:" and the other account's number. */
export interface Rule { key: string; cat: string }
export interface Sub { key?: string; name: string; amt: number; cur: string; every: 'month' | 'year'; next: Day; hidden?: boolean }
export interface Income { name: string; amt: number; cur: string; date: Day; months: number }
export interface RateDay { date: Day; rates: Record<string, number>; src: string }
export interface Settings { cushion?: number; spend?: number; lockMin?: number; claude?: boolean }
export type Risk = 'low' | 'medium' | 'high';
export type DocKind = 'Receipts' | 'Invoices' | 'Taxes' | 'Important';
export interface Kinds { account: Account; tx: Tx; snap: Snap; invest: Invest; thing: Thing; goal: Goal; doc: Doc; rule: Rule; sub: Sub; income: Income; rate: RateDay; settings: Settings; risk: { risk: Risk }; act: Act; past: Past }

export type Recs = Map<string, Rec>;
export const newer = (a: Rec, b: Rec) => a.u !== b.u ? a.u > b.u : a.by > b.by;
/** Adds records to a set, keeping the newest version of each. Returns the ones that changed it. */
export function merge(into: Recs, recs: Rec[]): Rec[] { const out: Rec[] = []; for (const r of recs) { const old = into.get(r.id); if (!old || newer(r, old)) { into.set(r.id, r); out.push(r); } } return out; }
export function all<T extends keyof Kinds>(recs: Recs, t: T): { id: string; v: Kinds[T] }[] { const out: { id: string; v: Kinds[T] }[] = []; for (const r of recs.values()) if (r.t === t && !r.del) out.push({ id: r.id, v: r.v as Kinds[T] }); return out; }
