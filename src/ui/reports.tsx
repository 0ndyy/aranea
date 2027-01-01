// Reports from the person's Claude advisor: the list, and one report drawn from its Markdown. The text may come from anyone who can
// write to the data repository, so it only ever becomes plain elements. Nothing in it can run, load a picture or hide where a link leads.
import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { ago, monthOf, monthTitle, shortDay, weekday } from '../core/dates.ts';
import { blocks, KINDS, veil, type Bit, type Block, type Report } from '../core/reports.ts';
import { money, reports, syncing, isDemo } from '../store/app.ts';
import { Btn, Card, Icon } from './bits.tsx';
import { hidden } from './hide.ts';
import { go, wide } from './nav.ts';

/** Report text with its amounts hidden, when amounts are hidden. */
export const veiled = (s: string) => hidden.value ? veil(s) : s;
const out = (href: string, children: ComponentChildren, cls?: string) => <a class={cls} href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
const Bits = ({ c }: { c: Bit[] }): any => c.map(b => { if (typeof b === 'string') return veiled(b); const x = <Bits c={b.c} />; return b.t === 'a' ? out(b.href, x) : b.t === 'b' ? <strong>{x}</strong> : b.t === 'i' ? <em>{x}</em> : b.t === 's' ? <s>{x}</s> : <code>{x}</code>; });
const Blocks = ({ l }: { l: Block[] }): any => l.map(b => {
  if (b.t === 'h') { const H = b.n < 3 ? 'h2' : 'h3'; return <H><Bits c={b.c} /></H>; }
  if (b.t === 'p') return <p><Bits c={b.c} /></p>; if (b.t === 'hr') return <hr />; if (b.t === 'pre') return <pre tabIndex={0}>{veiled(b.s)}</pre>; if (b.t === 'quote') return <blockquote><Blocks l={b.c} /></blockquote>;
  if (b.t === 'list') { const items = b.items.map(i => <li><Bits c={i.c} />{i.kids.length ? <Blocks l={i.kids} /> : null}</li>); return b.from === undefined ? <ul>{items}</ul> : <ol start={b.from}>{items}</ol>; }
  const n = (k: number) => b.num[k] ? 'num' : undefined; return <div class="wide" tabIndex={0} role="region" aria-label="Table"><table><thead><tr>{b.head.map((c, k) => <th class={n(k)}><Bits c={c} /></th>)}</tr></thead><tbody>{b.rows.map(r => <tr>{r.map((c, k) => <td class={n(k)}><Bits c={c} /></td>)}</tr>)}</tbody></table></div>;
});
const kindsOf = (r: Report) => { const k = r.kinds.length ? r.kinds : ['checkup']; const s = k.length > 1 ? k.slice(0, -1).join(', ') + ' and ' + k.at(-1) : k[0]; return s[0].toUpperCase() + s.slice(1); };
const chat = () => reports.value.find(x => x.r?.chat)?.r?.chat;
const Talk = ({ to }: { to?: string }) => to ? out(to, 'Talk to your advisor', 'btn') : null;

export function OneReport({ r }: { r: Report }) {
  const l = blocks(r.text); if (l[0]?.t === 'h' && l[0].n === 1) l.shift(); // the title is already on top
  return <Card cls="pad16 report"><p class="t13 mut">{kindsOf(r)}, {weekday(r.date)} {shortDay(r.date)}</p><div class="md"><Blocks l={l} /></div>{r.chat ?? chat() ? <div class="row"><Talk to={r.chat ?? chat()} /></div> : null}</Card>;
}
export function ReportList() {
  const [kind, setKind] = useState(''), [n, setN] = useState(40), m = money.value, all = reports.value.flatMap(x => x.r ? [{ path: x.path, r: x.r }] : []), bad = reports.value.length - all.length;
  if (!all.length) return <Card cls="pad16"><p class="mut">{bad ? "There are reports, but this version of Aranea can't read them." : syncing.value.on || isDemo.value ? 'No reports yet. Your Claude advisor saves one after each checkup, and it shows up here after the next sync.' : 'Your Claude advisor saves its checkups in your GitHub storage. Connect it in Accounts to read them here.'}</p></Card>;
  const have = KINDS.filter(k => all.some(x => x.r.kinds.includes(k))), list = all.filter(x => !kind || x.r.kinds.some(k => k === kind)), shown = list.slice(0, n), months = [...new Set(shown.map(x => monthOf(x.r.date)))];
  const talk = chat() ? <div class="row"><Talk to={chat()} /></div> : null;
  return <div class="col g12 reports">{talk}{have.length > 1 ? <div class="row wrap g6" role="group" aria-label="Which reports">{['', ...have].map(k => <button type="button" key={k} class="chip" aria-pressed={k === kind} onClick={() => { setKind(k); setN(40); }}>{k ? k[0].toUpperCase() + k.slice(1) : 'All'}</button>)}</div> : null}
    {months.map(ym => <Card cls={wide.value ? 'pad16' : ''} key={ym}><h2>{monthTitle(ym)}</h2><div class="lines">{shown.filter(x => monthOf(x.r.date) === ym).map(({ path, r }) => <button type="button" key={path} class="line tap tall" onClick={() => go('reports', path)}><span class="col grow"><span class="any b">{veiled(r.title)}</span><span class="t13 mut">{r.date === m.now ? 'Today' : ago(r.date, m.now) === 'yesterday' ? 'Yesterday' : `${weekday(r.date)} ${shortDay(r.date)}`}, {kindsOf(r).toLowerCase()}</span></span><Icon n="fwd" z={16} /></button>)}</div></Card>)}
    {list.length > n ? <Btn on={() => setN(n + 60)}>Show older</Btn> : null}{bad ? <p class="t13 mut">{bad === 1 ? "One report can't" : `${bad} reports can't`} be read, so {bad === 1 ? "it isn't" : "they aren't"} listed.</p> : null}</div>;
}
