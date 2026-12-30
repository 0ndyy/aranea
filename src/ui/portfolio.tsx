// What the investments are made of and how each part is doing: pies, single holdings, and everything that happened.
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { fmt } from '../core/money.ts';
import { shortDay } from '../core/dates.ts';
import type { HoldRow, Portfolio } from '../core/compute.ts';
import { money } from '../store/app.ts';
import { Btn, Card, Head, Icon, Line, More, Seg, Signed } from './bits.tsx';
import { Tile } from './charts.tsx';
import { Graph } from './graph.tsx';
import { deeper, wide } from './nav.ts';
import { showHold } from './forms.tsx';

export const percent = (gain: number, value: number) => { const c = value - gain; return c > 0.5 ? `${gain < 0 ? '−' : '+'}${Math.abs(100 * gain / c).toFixed(Math.abs(gain / c) < 0.1 ? 1 : 0)}%` : ''; };
/** A gain in crowns and in percent. */
export const Gain = ({ v, of }: { v: number; of: number }) => <><Signed v={v} /> <span class={Math.abs(v) < 0.5 ? '' : v > 0 ? 'up' : 'down'}>{percent(v, of)}</span></>;
/** One part of a whole: its share is the length of the line under it. */
export const Part = ({ name, czk, gain, share, sub, on }: { name: string; czk: number; gain?: number; share: number; sub?: ComponentChildren; on?: () => void }) => <button type="button" class="hpart tap" onClick={on} disabled={!on}>
  <span class="row sb g12 full"><span class="b any">{name}</span><span class="b num nw">{fmt(czk)}</span></span><span class="shr" aria-hidden="true"><i style={{ width: Math.max(0.6, Math.min(100, 100 * share)) + '%' }} /></span>
  <span class="row sb g12 full t12 mut"><span>{100 * share < 1 ? '<1' : Math.round(100 * share)}%{sub ? <>, {sub}</> : null}</span>{gain === undefined ? null : <span class="num nw"><Gain v={gain} of={czk} /></span>}</span></button>;
export const WHAT: Record<Portfolio['acts'][number]['kind'], string> = { buy: 'Bought', sell: 'Sold', change: 'Changed', dividend: 'Dividend', interest: 'Interest', in: 'You sent', out: 'You took out', fee: 'Fee' };
const CHANGE: [RegExp, string][] = [[/SPLIT/, 'Split'], [/SPIN/, 'Spin-off'], [/DIVIDEND/, 'Dividend in shares'], [/ACQUISITION/, 'Taken over']];
export const pieces = (n: number) => `${+Math.abs(n).toPrecision(5)} pc`;
export function ActLine({ a, name = true }: { a: Portfolio['acts'][number]; name?: boolean }) {
  const what = a.kind === 'change' ? CHANGE.find(([r]) => r.test(a.what ?? ''))?.[1] ?? 'Changed' : WHAT[a.kind], gives = a.kind === 'dividend' || a.kind === 'interest';
  return <Line a={name && a.name ? a.name : what} sub={<>{name && a.name ? what + ', ' : ''}{shortDay(a.date)}{a.qty ? `, ${pieces(a.qty)}` : ''}{a.auto ? ', by autoinvest' : ''}{a.gain ? <>, <Signed v={money.value.czk(a.gain, a.cur, a.date)} /> profit</> : null}</>} b={a.amt ? gives ? <span class="up">{fmt(a.czk, 'CZK', { sign: true })}</span> : fmt(Math.abs(a.czk)) : ''} small={a.amt && a.cur !== 'CZK' ? fmt(Math.abs(a.amt), a.cur) : undefined} />;
}
type Show = 'all' | 'trades' | 'paid' | 'moved';
const PICK: Record<Show, (k: string) => boolean> = { all: () => true, trades: k => k === 'buy' || k === 'sell' || k === 'change', paid: k => k === 'dividend' || k === 'interest', moved: k => k === 'in' || k === 'out' || k === 'fee' };
function Acts({ id, first }: { id: string; first: Show }) {
  const [show, set] = useState(first), [n, setN] = useState(80), l = (money.value.portfolio(id)?.acts ?? []).filter(a => PICK[show](a.kind)), rows: ComponentChildren[] = []; let y = '';
  l.slice(0, n).forEach(a => { if (a.date.slice(0, 4) !== y) { y = a.date.slice(0, 4); const s = l.filter(x => x.date.startsWith(y)).reduce((t, x) => t + x.czk, 0); rows.push(<div class="dayhead" key={y}><span>{y}</span>{show === 'paid' || show === 'moved' ? <span class="num">{fmt(s)}</span> : null}</div>); } rows.push(<ActLine key={a.id} a={a} />); });
  return <><Seg label="Show" items={[['all', 'All'], ['trades', 'Trades'], ['paid', 'Dividends'], ['moved', 'Moved']]} value={show} on={k => { set(k); setN(80); }} /><div>{rows}{l.length ? null : <div class="line mut">Nothing here yet</div>}</div>{l.length > n ? <Btn on={() => setN(n + 200)}>Show more</Btn> : null}</>;
}
export const showActs = (id: string, first: Show = 'all') => deeper('What happened', () => <Acts id={id} first={first} />);
const showPie = (id: string, pie: string) => deeper(money.value.portfolio(id)!.pies.find(p => p.id === pie)!.name, () => <PieView id={id} pie={pie} />);
function PieView({ id, pie }: { id: string; pie: string }) {
  const m = money.value, pf = m.portfolio(id), p = pf?.pies.find(x => x.id === pie); if (!pf || !p) return null; const far = p.items.filter(i => i.want !== undefined && Math.abs(i.want - i.share) >= 0.03);
  return <><div class="row sb base wrap g8"><span class="fig">{fmt(p.czk)}</span><span class="t13 b num"><Gain v={p.gain} of={p.czk} /></span></div>
    <div class="tiles"><Tile a="You put in" b={fmt(p.czk - p.gain)} />{p.div >= 0.5 ? <Tile a="Dividends" b={fmt(p.div)} /> : null}{p.goal ? <Tile a="Goal" b={fmt(p.goal, pf.cur)} c={`${Math.round(100 * p.value / p.goal)}% there`} /> : null}{p.cash >= 0.5 ? <Tile a="Cash inside" b={fmt(p.cash)} /> : null}</div>
    <div class="col">{p.items.map(i => { const h = pf.holds.find(x => x.id === i.id); return <Part key={i.id} name={i.name} czk={i.czk} gain={i.gain} share={i.share} sub={i.want === undefined ? undefined : `aim ${Math.round(i.want * 100)}%`} on={h ? () => showHold(h) : undefined} />; })}</div>
    {far.length ? <p class="t13 mut">{far.length === 1 ? `${far[0].name} is` : `${far.length} parts are`} 3 points or more away from the aim you set in Trading 212.</p> : null}</>;
}
const pad = () => wide.value ? 'pad16' : '';
export function Pies({ p }: { p: Portfolio }) { const total = p.total || 1; return p.pies.length ? <Card cls={pad()}><Head t="Pies"><span class="t13 mut">{p.name}</span></Head><div class="col">{p.pies.map(x => <Part key={x.id} name={x.name} czk={x.czk} gain={x.gain} share={x.czk / total} sub={`${x.items.length} inside`} on={() => showPie(p.id, x.id)} />)}</div></Card> : null; }
/** The money side of the account since its first day. */
export function Since({ p }: { p: Portfolio }) {
  const a = p.all, lacks = p.lacks.length ? <p class="t13 mut">The key can't read {p.lacks.join(', ')}. In Trading 212, make a new key with every Read and History box ticked, and replace the two secrets on GitHub.</p> : null; if (!a) return p.acts.length || !lacks ? null : <Card cls={pad()}><h2>Some things are missing</h2>{lacks}</Card>; const paid = a.dividends + a.interest;
  return <Card cls={pad()}><Head t={`Since ${shortDay(a.since)}`}><More on={() => showActs(p.id)}>What happened</More></Head><div class="tiles"><Tile a="You sent there" b={fmt(a.put)} c={a.taken >= 0.5 ? `took out ${fmt(a.taken)}` : undefined} on={() => showActs(p.id, 'moved')} /><Tile a="Made in total" b={<Signed v={a.gain} />} c={a.put > 0 ? `${percent(a.gain, a.put + a.gain)} of what you sent` : undefined} /><Tile a="Dividends, interest" b={fmt(paid)} on={() => showActs(p.id, 'paid')} /><Tile a="Profit from sales" b={<Signed v={a.sold} />} on={() => showActs(p.id, 'trades')} /></div>
    {a.gaps ? <p class="t13 mut">Some older orders are missing in what Trading 212 sent, so the estimated part of the graph can be off.</p> : null}{a.guessed.length ? <p class="t13 mut">No market prices were found for {a.guessed.slice(0, 3).join(', ')}{a.guessed.length > 3 ? ` and ${a.guessed.length - 3} more` : ''}. Their past is drawn from the prices you paid.</p> : null}{lacks}</Card>;
}
export const WaitingOrders = ({ p }: { p: Portfolio }) => p.waiting.length ? <Card cls={pad()}><Head t="Waiting orders"><span class="t13 mut">not done yet</span></Head><div class="lines">{p.waiting.map(o => <Line key={o.id} plain a={`${o.side === 'buy' ? 'Buy' : 'Sell'} ${o.name}`} sub={[o.type, o.qty ? pieces(o.qty) : ''].filter(Boolean).join(', ')} b={o.amt && o.cur ? fmt(o.amt, o.cur) : o.at && o.cur ? `at ${fmt(o.at, o.cur)}` : ''} />)}</div></Card> : null;
/** The past of one holding, and what it paid. */
export function HoldFacts({ h }: { h: HoldRow }) {
  const m = money.value, t = m.track(h.id), pf = h.typed ? null : m.portfolio(h.whereId), acts = pf?.acts.filter(a => a.sym === h.id) ?? [], div = acts.filter(a => a.kind === 'dividend').reduce((s, a) => s + a.czk, 0), cost = h.gain === undefined ? undefined : h.czk - h.gain, pies = pf?.pies.filter(p => p.items.some(i => i.id === h.id)) ?? [], [n, setN] = useState(5);
  return <>{t && t.from < m.now ? <Graph track={t} name="Worth" id={h.id} bare /> : null}
    <div class="tiles">{cost === undefined ? null : <Tile a="You put in" b={fmt(cost)} />}<Tile a="Of all investments" b={`${Math.round(100 * h.czk / (m.investNow || 1))}%`} />{h.qty ? <><Tile a="You own" b={pieces(h.qty)} /><Tile a="One is worth" b={fmt(h.czk / h.qty)} c={cost === undefined ? undefined : `you paid ${fmt(cost / h.qty)}`} /></> : null}{div >= 0.5 ? <Tile a="Dividends from it" b={fmt(div)} /> : null}</div>
    {pies.length ? <p class="t13 mut">Part of {pies.map(p => p.name).join(' and ')}.</p> : null}
    {acts.length ? <div class="col"><span class="b">What happened</span>{acts.slice(0, n).map(a => <ActLine key={a.id} a={a} name={false} />)}{acts.length > n ? <Btn on={() => setN(n + 50)}>Show more<Icon n="plus" z={14} /></Btn> : null}</div> : null}</>;
}
