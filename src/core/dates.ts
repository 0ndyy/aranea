// Dates are plain "2026-12-29" strings everywhere, so time zones can't shift a payment to another day.
export type Day = string;
const p2 = (n: number) => String(n).padStart(2, '0');
export const day = (y: number, m: number, d: number): Day => { const t = new Date(Date.UTC(y, m - 1, d)); return `${t.getUTCFullYear()}-${p2(t.getUTCMonth() + 1)}-${p2(t.getUTCDate())}`; };
export const dayOf = (t: Date): Day => day(t.getFullYear(), t.getMonth() + 1, t.getDate());
export const today = (): Day => dayOf(new Date());
const num = (d: Day) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5;
export const daysBetween = (a: Day, b: Day) => num(b) - num(a);
export const addDays = (d: Day, n: number): Day => day(+d.slice(0, 4), +d.slice(5, 7), +d.slice(8, 10) + n);
export const monthOf = (d: Day) => d.slice(0, 7);
export const addMonths = (ym: string, n: number) => day(+ym.slice(0, 4), +ym.slice(5, 7) + n, 1).slice(0, 7);
export const monthEnd = (ym: string): Day => day(+ym.slice(0, 4), +ym.slice(5, 7) + 1, 0);
/** Same day in another month, or that month's last day. */
export const shiftMonth = (d: Day, n: number): Day => { const ym = addMonths(monthOf(d), n), e = monthEnd(ym), x = `${ym}-${d.slice(8)}`; return x > e ? e : x; };
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = (ym: string) => MONTHS[+ym.slice(5, 7) - 1];
export const monthTitle = (ym: string) => `${monthName(ym)} ${ym.slice(0, 4)}`;
export const shortMonth = (ym: string) => `${monthName(ym).slice(0, 3)} ${ym.slice(0, 4)}`;
export const shortDay = (d: Day, now = today()) => `${+d.slice(8)} ${monthName(d).slice(0, 3)}${d.slice(0, 4) === now.slice(0, 4) || Math.abs(daysBetween(d, now)) < 120 ? '' : ' ' + d.slice(0, 4)}`;
/** "today", "yesterday", "5 days ago", and the date itself once it's longer. */
export const ago = (d: Day, now: Day) => { const n = daysBetween(d, now); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 31 ? `${n} days ago` : 'on ' + shortDay(d, now); };
export const weekday = (d: Day) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][(num(d) + 4) % 7];
/** Reads Czech, ISO and other common dates. Returns null when it isn't one. */
export function readDate(s: string): Day | null {
  const t = s.trim(); let m: RegExpMatchArray | null;
  if ((m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) return ok(+m[1], +m[2], +m[3]);
  if ((m = t.match(/^(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{4}|\d{2})(?!\d)/))) return ok(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  if ((m = t.match(/^(\d{4})(\d{2})(\d{2})$/))) return ok(+m[1], +m[2], +m[3]);
  return null;
}
const ok = (y: number, m: number, d: number) => { if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1990 || y > 2100) return null; const r = day(y, m, d); return +r.slice(8) === d ? r : null; };
