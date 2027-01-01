// Amounts: typing them ("40kc", "15eur", "120+45", "55$") and showing them ("40 Kč", "€15.00").
export type Rates = Record<string, number>; // crowns for one unit: { EUR: 24.5 }

const NBSP = '\u00a0';
export const MINUS = '\u2212';

interface Cur { sym: string; after?: boolean; dp: number; words: string[] }
export const CURRENCIES: Record<string, Cur> = {
  CZK: { sym: 'Kč', after: true, dp: 0, words: ['kč', 'kc', 'czk', 'korun', 'koruna', 'koruny'] },
  EUR: { sym: '€', dp: 2, words: ['€', 'eur', 'euro', 'euros', 'eura'] },
  USD: { sym: '$', dp: 2, words: ['$', 'usd', 'dollar', 'dollars'] },
  THB: { sym: '฿', dp: 2, words: ['฿', 'thb', 'bht', 'baht', 'bat'] },
  GBP: { sym: '£', dp: 2, words: ['£', 'gbp'] },
  CHF: { sym: 'CHF', after: true, dp: 2, words: ['chf'] },
  PLN: { sym: 'zł', after: true, dp: 2, words: ['zł', 'zl', 'pln'] },
  HUF: { sym: 'Ft', after: true, dp: 0, words: ['ft', 'huf'] },
  JPY: { sym: '¥', dp: 0, words: ['¥', 'jpy', 'yen'] },
  SEK: { sym: 'kr', after: true, dp: 2, words: ['sek'] },
  NOK: { sym: 'NOK', after: true, dp: 2, words: ['nok'] },
  DKK: { sym: 'DKK', after: true, dp: 2, words: ['dkk'] },
  CAD: { sym: 'C$', dp: 2, words: ['cad', 'c$'] },
  AUD: { sym: 'A$', dp: 2, words: ['aud', 'a$'] },
  TRY: { sym: '₺', dp: 2, words: ['₺', 'try'] },
  RON: { sym: 'lei', after: true, dp: 2, words: ['ron', 'lei'] },
};
const WORD = new Map(Object.entries(CURRENCIES).flatMap(([code, c]) => c.words.map(w => [w, code] as const)));

// Used only until the first real rates arrive (rough values, December 2026).
export const FALLBACK_RATES: Rates = { CZK: 1, EUR: 24.5, USD: 22.9, GBP: 29.3, CHF: 26.5, THB: 0.7, PLN: 5.8, HUF: 0.063, JPY: 0.15, SEK: 2.2, NOK: 2.1, DKK: 3.28, CAD: 16.5, AUD: 15, TRY: 0.55, RON: 4.85 };

export const toCzk = (amt: number, cur: string, rates: Rates) => cur === 'CZK' ? amt : amt * (rates[cur] ?? FALLBACK_RATES[cur] ?? 1);

const group = (s: string) => s.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
let hide = () => false;
/** The app can ask for every amount to show as dots. Things that aren't about the person, like exchange rates, pass `open`. */
export const hideWhen = (f: () => boolean) => { hide = f; };
/** How many places an amount shows. Crowns are whole unless `exact` is asked for, but less than one crown never turns into 0. */
export const places = (amt: number, cur = 'CZK', exact = false) => { const dp = CURRENCIES[cur]?.dp ?? 2, a = Math.abs(amt); return (exact && a % 1 > 0.004) || (a >= 0.005 && a < 1) ? 2 : dp; };
export function fmt(amt: number, cur = 'CZK', o: { sign?: boolean; exact?: boolean; open?: boolean } = {}): string {
  const c = CURRENCIES[cur] ?? { sym: cur, after: true, dp: 2, words: [] };
  const dp = places(amt, cur, o.exact);
  const [i, d] = Math.abs(amt).toFixed(dp).split('.');
  const zero = Number(Math.abs(amt).toFixed(dp)) === 0;
  const n = d ? `${group(i)}${cur === 'CZK' ? ',' : '.'}${d}` : group(i);
  if (!o.open && hide()) { const dots = n.replace(/\d/g, '•' + NBSP).trimEnd(); return c.after ? dots + NBSP + c.sym : c.sym + dots; } // a dot and a space for each digit: about as long as the number
  const sign = zero ? '' : amt < 0 ? MINUS : o.sign ? '+' : '';
  return sign + (c.after ? n + NBSP + c.sym : c.sym + n);
}

/** Round numbers for the fine lines behind a graph, about `n` of them between two values. */
export function ticks(lo: number, hi: number, n = 4): number[] {
  const raw = (hi - lo) / n; if (!(raw > 0)) return []; const p = 10 ** Math.floor(Math.log10(raw)), k = raw / p, step = Math.max(1, (k > 5 ? 10 : k > 2.5 ? 5 : k > 2 ? 2.5 : k > 1 ? 2 : 1) * p), out: number[] = [];
  for (let i = Math.ceil(lo / step - 1e-9); i * step <= hi + step * 1e-9; i++) out.push(i * step + 0); return out;
}
/** A rough amount for the side of a graph: 300k, 1.2M. */
export const rough = (v: number) => { if (hide()) return ''; const a = Math.abs(v), [d, u] = a >= 1e6 ? [1e6, 'M'] : a >= 1000 ? [1000, 'k'] : [1, '']; return (v < 0 ? MINUS : '') + String(Math.round(a / d * 100) / 100) + u; };

export interface Parsed { ok: true; amt: number; cur: string }
export interface ParseFail { ok: false; empty?: boolean; error: string }

const parseNumber = (raw: string): number => {
  let s = raw.replace(/[\s\u00a0\u202f']/g, '');
  const comma = s.lastIndexOf(','), dot = s.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) { const dec = comma > dot ? ',' : '.'; s = s.split(dec === ',' ? '.' : ',').join('').replace(dec, '.'); }
  else if (comma >= 0) s = (s.match(/,/g)!.length > 1) ? s.replace(/,/g, '') : s.replace(',', '.');
  else if (dot >= 0 && s.match(/\./g)!.length > 1) s = s.replace(/\./g, '');
  return Number(s);
};

/** Reads what a person types: a sum, with a currency before or after any number. */
export function parseAmount(text: string, rates: Rates, fallback = 'CZK'): Parsed | ParseFail {
  const src = text.trim().toLowerCase().replace(/[−–]/g, '-').replace(/[×x](?=\s*\d)/g, '*').replace(/[÷:]/g, '/').replace(/,-+/g, '').replace(/(\d)[.,](?=\s*($|[^\d\s]))/g, '$1'); // "500,-" and a comma that's still waiting for its digits
  if (!src) return { ok: false, empty: true, error: 'Type an amount' };
  type Tok = { k: 'n'; v: number } | { k: 'c'; v: string } | { k: 'o'; v: string };
  const toks: Tok[] = [];
  const re = /\s*(?:(\d[\d\s\u00a0\u202f]*(?:[.,]\d+)*|[.,]\d+)|([+\-*/()])|([^\d\s+\-*/().,]+))/y;
  while (re.lastIndex < src.length) {
    const at = re.lastIndex, m = re.exec(src);
    if (!m) { if (!src.slice(at).trim()) break; return { ok: false, error: `I can't read "${src.slice(at).trim()}"` }; }
    if (m[1] !== undefined) { const v = parseNumber(m[1]); if (!Number.isFinite(v)) return { ok: false, error: `I can't read "${m[1].trim()}"` }; toks.push({ k: 'n', v }); }
    else if (m[2]) toks.push({ k: 'o', v: m[2] });
    else { const c = WORD.get(m[3]); if (!c) return { ok: false, error: `I don't know the currency "${m[3]}"` }; toks.push({ k: 'c', v: c }); }
  }
  const first = toks.find(t => t.k === 'c');
  const cur = first ? first.v as string : fallback;
  let i = 0;
  const peek = (v: string) => toks[i]?.k === 'o' && toks[i].v === v;
  const inCur = (n: number, c: string) => c === cur ? n : toCzk(n, c, rates) / toCzk(1, cur, rates);
  const atom = (): number => {
    if (peek('-')) { i++; return -atom(); }
    if (peek('+')) { i++; return atom(); }
    let c: string | undefined;
    if (toks[i]?.k === 'c') c = toks[i++].v as string;
    let v: number;
    if (peek('(')) { i++; v = sum(); if (peek(')')) i++; }
    else if (toks[i]?.k === 'n') v = toks[i++].v as number;
    else throw 0;
    if (toks[i]?.k === 'c') c = toks[i++].v as string;
    return c ? inCur(v, c) : v;
  };
  const product = (): number => { let v = atom(); for (;;) { if (peek('*')) { i++; v *= atom(); } else if (peek('/')) { i++; v /= atom(); } else return v; } };
  const sum = (): number => { let v = product(); for (;;) { if (peek('+')) { i++; if (i >= toks.length) return v; v += product(); } else if (peek('-')) { i++; if (i >= toks.length) return v; v -= product(); } else return v; } };
  try {
    const v = sum();
    if (i < toks.length || !Number.isFinite(v)) throw 0;
    return { ok: true, amt: Math.round(v * 100) / 100, cur };
  } catch { return { ok: false, error: 'Finish the amount' }; }
}
