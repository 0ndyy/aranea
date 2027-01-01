// Checkup reports that the person's Claude advisor leaves in the data repository. They are readable text that nobody signed,
// so everything here treats them as written by a stranger: checked, cut to size, and turned into plain pieces, never into HTML.
import { addDays, type Day } from './dates.ts';

export const KINDS = ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'] as const;
export type Kind = typeof KINDS[number];
export interface Report { date: Day; made?: string; kinds: Kind[]; title: string; text: string; /** Where to talk about it. */ chat?: string }
/** One file, as it was read. `r` is empty when the file makes no sense, so it isn't read again and again. */
export interface SavedReport { path: string; sha: string; r: Report | null }
/** reports/2027-01-01.json, or with an ending (-b) for a second one on the same day. */
export const isReport = (path: string) => /^reports\/\d{4}-\d{2}-\d{2}(-[a-z0-9]{1,20})?\.json$/.test(path);
const MOST = 200_000;
/** Only Claude itself may be linked as the place to talk. */
const chatLink = (x: unknown) => { try { const u = new URL(String(x)); return u.origin === 'https://claude.ai' && !u.username ? u.href : undefined; } catch { return undefined; } };
export function readReport(path: string, raw: string): Report | null {
  try {
    const j = JSON.parse(raw), date = path.slice(8, 18); if (!isReport(path) || j?.v !== 1 || typeof j.text !== 'string' || !j.text.trim() || addDays(date, 0) !== date) return null;
    const kinds = KINDS.filter(k => Array.isArray(j.kinds) && j.kinds.includes(k)), title = typeof j.title === 'string' ? j.title.replace(/\s+/g, ' ').trim().slice(0, 160) : '', chat = chatLink(j.chat);
    return { date, ...(typeof j.made === 'string' && !isNaN(Date.parse(j.made)) ? { made: j.made } : {}), kinds, title: title || 'Checkup', text: j.text.slice(0, MOST), ...(chat ? { chat } : {}) };
  } catch { return null; }
}

// ---- Markdown, only what a report needs
export type Bit = string | { t: 'b' | 'i' | 's' | 'code'; c: Bit[] } | { t: 'a'; href: string; c: Bit[] };
export interface Item { c: Bit[]; kids: Block[] }
export type Block = { t: 'h'; n: number; c: Bit[] } | { t: 'p'; c: Bit[] } | { t: 'hr' } | { t: 'pre'; s: string } | { t: 'quote'; c: Block[] } | { t: 'list'; from?: number; items: Item[] } | { t: 'table'; head: Bit[][]; rows: Bit[][][]; num: boolean[] };
const webLink = (s: string) => { try { const u = new URL(s); return u.protocol === 'https:' && !u.username ? u.href : ''; } catch { return ''; } };
const BIT = /\\([\\`*_{}[\]()#+\-.!|~>$])|`([^`\n]{1,500})`|\*\*(?=\S)([^\n]{1,2000}?)\*\*|__(?=\S)([^\n]{1,2000}?)__(?!\w)|~~([^~\n]{1,500})~~|(?<!\w)\*(?=[^\s*])([^*\n]{1,1000})\*(?!\w)|(?<!\w)_(?=[^\s_])([^_\n]{1,1000})_(?!\w)|!?\[([^\]\n]{0,300})\]\(([^()\s]{1,1000}(?:\([^()\s]{0,200}\))?)(?:\s"[^"\n]{0,200}")?\)|(https:\/\/[^\s<>()|*`]{3,1000})/g;
export function bits(s: string, deep = 0): Bit[] {
  if (deep > 4) return [s]; const out: Bit[] = [], text = (x: string) => { if (!x) return; const l = out.at(-1); if (typeof l === 'string') out[out.length - 1] = l + x; else out.push(x); }; let at = 0;
  for (const m of s.matchAll(BIT)) { const [all, esc, code, b1, b2, del, i1, i2, label, to, bare] = m; text(s.slice(at, m.index)); at = m.index + all.length;
    if (esc) text(esc); else if (code) out.push({ t: 'code', c: [code] }); else if (b1 ?? b2) out.push({ t: 'b', c: bits(b1 ?? b2, deep + 1) }); else if (del) out.push({ t: 's', c: bits(del, deep + 1) }); else if (i1 ?? i2) out.push({ t: 'i', c: bits(i1 ?? i2, deep + 1) });
    else if (bare) { const end = bare.replace(/[.,;:!?'"]+$/, ''), href = webLink(end); if (href) { out.push({ t: 'a', href, c: [end.replace(/^https:\/\/(www\.)?/, '')] }); text(bare.slice(end.length)); } else text(bare); }
    else { const href = all[0] === '!' ? '' : webLink(to); if (!href) bits(label, deep + 1).forEach(x => typeof x === 'string' ? text(x) : out.push(x)); else { const host = new URL(href).host.replace(/^www\./, ''); out.push({ t: 'a', href, c: [label || host] }); if (label && !label.includes(host)) text(` (${host})`); } } } // the address stays visible, so a link can't pretend to lead elsewhere
  text(s.slice(at)); return out;
}
const MARK = /^(\s*)(?:[-*+]|(\d{1,9})[.)])\s+(.*)$/, HEAD = /^ {0,3}(#{1,6})\s+(.*?)\s*#*$/, RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/, FENCE = /^ {0,3}(```|~~~)/, BAR = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const cells = (l: string) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(x => bits(x.trim()));
export function blocks(text: string, deep = 0): Block[] {
  const L = text.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n'), out: Block[] = []; let i = 0;
  const wide = (l: string) => l.length - l.trimStart().length, tableAt = (k: number) => L[k].includes('|') && k + 1 < L.length && L[k + 1].includes('-') && L[k + 1].includes('|') && BAR.test(L[k + 1]), starts = (k: number) => !L[k].trim() || HEAD.test(L[k]) || RULE.test(L[k]) || FENCE.test(L[k]) || /^ {0,3}>/.test(L[k]) || MARK.test(L[k]) || tableAt(k);
  while (i < L.length) { const l = L[i]; let m: RegExpMatchArray | null;
    if (!l.trim()) i++;
    else if (FENCE.test(l)) { const end = l.trim().slice(0, 3), s: string[] = []; for (i++; i < L.length && !L[i].trim().startsWith(end); i++) s.push(L[i]); i++; out.push({ t: 'pre', s: s.join('\n') }); }
    else if (m = l.match(HEAD)) { out.push({ t: 'h', n: m[1].length, c: bits(m[2]) }); i++; }
    else if (RULE.test(l)) { out.push({ t: 'hr' }); i++; }
    else if (/^ {0,3}>/.test(l)) { const s: string[] = []; for (; i < L.length && /^ {0,3}>/.test(L[i]); i++) s.push(L[i].replace(/^ {0,3}> ?/, '')); out.push(deep < 4 ? { t: 'quote', c: blocks(s.join('\n'), deep + 1) } : { t: 'p', c: bits(s.join(' ')) }); }
    else if (tableAt(i)) { const head = cells(l), rows: Bit[][][] = []; for (i += 2; i < L.length && L[i].trim() && L[i].includes('|'); i++) { const r = cells(L[i]); rows.push(head.map((_, k) => r[k] ?? [])); }
      const flat = (b: Bit[]): string => b.map(x => typeof x === 'string' ? x : flat(x.c)).join(''); out.push({ t: 'table', head, rows, num: head.map((_, k) => k > 0 && rows.some(r => /\d/.test(flat(r[k]))) && rows.every(r => /^(?:about |around )?[\s~≈+−–-]*([€$£฿]?\s?[\d\s.,]+\s?(%|[^\d\s]{1,3})?)?\s*$/.test(flat(r[k])))) }); }
    else if (m = l.match(MARK)) { const base = m[1].length, numbered = m[2] !== undefined, items: Item[] = [], from = numbered ? +m[2] : undefined;
      for (;;) { const h = i < L.length ? L[i].match(MARK) : null; if (!h || h[1].length > base + 1 || h[1].length < base || (h[2] !== undefined) !== numbered || RULE.test(L[i])) break;
        const s = [h[3]], more: string[] = []; for (i++; i < L.length; i++) { const x = L[i]; if (!x.trim()) { const n = L.slice(i + 1).findIndex(y => y.trim()); if (n < 0 || wide(L[i + 1 + n]) < base + 2) break; more.push(''); } else if (wide(x) >= base + 2) { if (more.length || starts(i)) more.push(x.slice(base + 2)); else s.push(x.trim()); } else if (!more.length && !starts(i)) s.push(x.trim()); else break; }
        items.push({ c: bits(s.join(' ')), kids: more.length && deep < 6 ? blocks(more.join('\n'), deep + 1) : [] });
        let k = i; while (k < L.length && !L[k].trim()) k++; if (k > i && k < L.length && MARK.test(L[k])) i = k; }
      if (items.length) out.push({ t: 'list', from, items }); else { out.push({ t: 'p', c: bits(l.trim()) }); i++; } }
    else { const s = [l.trim()]; for (i++; i < L.length && !starts(i); i++) s.push(L[i].trim()); out.push({ t: 'p', c: bits(s.join(' ')) }); } }
  return out;
}

// ---- hiding amounts
// What the first alternatives match stays readable; only the last one, in brackets, is hidden.
const MON = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*', DAY = '(?:3[01]|[12]\\d|0?[1-9])', NOT = '(?!\\d|[.,]\\d|[\\s\\u00a0\\u202f]\\d{3}|[\\s\\u00a0\\u202f]?(?:Kč|kc|CZK|EUR|USD|GBP|THB|[€$£฿]|crowns?|korun|euros?|dollars?|tis|thousand|mil|[kKM]\\b))';
const SAFE = new RegExp(`Trading 212|S&P 500|Nasdaq[- ]100|STOXX \\d{2,3}|(?<![\\d.,])\\d{1,3}(?:[.,]\\d+)?[\\s\\u00a0\\u202f]?%|(?<!\\d)(?:19|20)\\d\\d-\\d\\d(?:-\\d\\d)?(?!\\d)|(?<![\\d.,]|\\d\\s)${DAY} ${MON}(?: 20\\d\\d${NOT})?(?!\\w)|\\b${MON} ${DAY}${NOT}(?:, 20\\d\\d${NOT})?|(?<![\\d.,€$£฿]|[\\d€$£฿]\\s|(?:CZK|EUR|USD|GBP|THB)\\s)20[2-4]\\d${NOT}|((?:(?<!\\w)[+\\u2212-])?\\d(?:[\\d.,\\s\\u00a0\\u202f]*\\d)?)`, 'g');
/** Turns every number into dots, apart from dates, percentages and a few names. What isn't surely harmless gets hidden. */
export const veil = (s: string) => s.replace(SAFE, (x, amount?: string) => amount ? x.replace(/\D/g, '').replace(/\d/g, '•') : x);

/** Made-up reports for the made-up numbers. */
export function demoReports(now: Day): SavedReport[] {
  const one = (n: number, kinds: Kind[], title: string, text: string): SavedReport => { const date = addDays(now, -n), path = `reports/${date}.json`; return { path, sha: path, r: { date, kinds, title, text, chat: 'https://claude.ai/' } }; };
  return [
    one(0, ['daily', 'monthly'], 'December cost more than usual', `You spent **9 743 Kč** this month, about **1 759 Kč more** than by this day in a usual month. Most of it was food and one train ticket.\n\n## What to do\n\n1. **Import George.** The last file is 8 days old.\n2. Leave the investments alone. Nothing here needs a decision.\n   - The Europe fund fell by 1.2 % in a week, which is normal for it.\n\n## Where the money is\n\n| Place | Now | Change |\n|---|---:|---:|\n| In the bank | 180 400 Kč | +3 250 Kč |\n| Trading 212 | 96 300 Kč | -820 Kč |\n| Conseq bonds | 50 000 Kč | +40 Kč |\n\n## How sure this is\n\nThe Conseq value is *typed by hand* and 20 days old. Prices come from [Trading 212](https://www.trading212.com/).\n\n> These numbers are made up, like everything in this preview.`),
    one(1, ['daily'], 'A quiet day', 'Nothing happened that needs you. Holdings moved by **0.3 %**, about 290 Kč.'),
    one(3, ['daily', 'weekly'], 'The week in short', `- Spent: 2 310 Kč\n- Came in: 0 Kč\n- Biggest payment: 640 Kč for a train ticket\n\nThe World fund is at 70 % of its pie, right where you want it.`),
    one(33, ['monthly'], 'November in review', 'Food was the biggest part again, with 4 120 Kč. Subscriptions stayed at 517 Kč a month.'),
  ];
}
