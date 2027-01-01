// The spending charts and the month and year picker. Everything can be tapped, and every chart has its numbers next to it.
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { fmt } from '../core/money.ts';
import { colorOf, COLORS } from '../core/categories.ts';
import { addMonths, monthEnd, monthName, monthOf, monthTitle, shortDay, shortMonth, weekday } from '../core/dates.ts';
import { money } from '../store/app.ts';
import { CatIcon, Icon, Seg } from './bits.tsx';
import { Plot } from './graph.tsx';
import { closeSheet, openSheet, wide } from './nav.ts';

type Pick = { get: () => string; set: (p: string) => void; first: string };
const isYear = (p: string) => p.length === 4;
export const titleOf = (p: string) => isYear(p) ? p : monthTitle(p);
const step = (p: string, n: number) => isYear(p) ? String(+p + n) : addMonths(p, n);
const r2 = (n: number) => n.toFixed(2);
/** How strong a day or month is coloured, 0 to 5. The square root keeps one big payment from hiding the rest. */
const level = (v: number, top: number) => v < 0.5 ? 0 : Math.max(1, Math.min(5, Math.ceil(5 * Math.sqrt(v / (top || 1)))));

// ---- picking a month or a year
export function PeriodBar({ p }: { p: Pick }) {
  const v = p.get(), y = isYear(v), now = monthOf(money.value.now), last = y ? now.slice(0, 4) : now, first = y ? p.first.slice(0, 4) : p.first;
  const flip = (k: string) => { if (k === 'y') p.set(v.slice(0, 4)); else { const m = v.slice(0, 4) === now.slice(0, 4) ? now : v + '-12'; p.set(m < p.first ? p.first : m); } };
  return <div class="period"><div class="row grow"><button type="button" class="ib" aria-label={y ? 'Previous year' : 'Previous month'} disabled={v <= first} onClick={() => p.set(step(v, -1))}><Icon n="back" /></button>
    <button type="button" class="ptitle tap" aria-label={`${titleOf(v)}, open the calendar`} onClick={() => openSheet('Calendar', () => <Calendar p={p} />)}><span class="fade" key={v}>{wide.value || y ? titleOf(v) : shortMonth(v)}</span><Icon n="recap" z={16} /></button>
    <button type="button" class="ib" aria-label={y ? 'Next year' : 'Next month'} disabled={v >= last} onClick={() => p.set(step(v, 1))}><Icon n="fwd" /></button></div>
    <div class="pseg"><Seg label="Show a month or a year" items={[['m', 'Month'], ['y', 'Year']]} value={y ? 'y' : 'm'} on={flip} /></div></div>;
}
/** The whole year at once: twelve months, coloured by how much was spent. */
function Calendar({ p }: { p: Pick }) {
  const m = money.value, v = p.get(), now = monthOf(m.now), [y, setY] = useState(+v.slice(0, 4)), months = Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`), spent = months.map(x => m.month(x).spent), sorted = spent.filter(v => v > 0.5).sort((a, b) => a - b), lo = sorted[0] ?? 0, hi = sorted.at(-2) ?? sorted[0] ?? 0, shade = (v: number) => v < 0.5 ? 0 : hi > lo ? 1 + Math.round(4 * Math.min(1, (v - lo) / (hi - lo))) : 3, pick = (x: string) => { p.set(x); closeSheet(); };
  return <><div class="row sb"><button type="button" class="ib" aria-label="Previous year" disabled={y <= +p.first.slice(0, 4)} onClick={() => setY(y - 1)}><Icon n="back" /></button><span class="fig fade" key={y}>{y}</span><button type="button" class="ib" aria-label="Next year" disabled={y >= +now.slice(0, 4)} onClick={() => setY(y + 1)}><Icon n="fwd" /></button></div>
    <div class="months fade" key={y}>{months.map((x, i) => <button type="button" key={x} class={'mon h' + shade(spent[i])} aria-current={x === v ? 'date' : undefined} disabled={x > now || x < p.first} onClick={() => pick(x)}><span class="b">{monthName(x).slice(0, 3)}</span><span class="t12 num">{x > now || x < p.first ? '' : fmt(spent[i])}</span></button>)}</div>
    <button type="button" class="btn full" onClick={() => pick(String(y))}>See all of {y}</button></>;
}

// ---- where the money went
/** Slices keep the same colour and the same order in every month, so months can be compared by eye. */
export function Donut({ cats, on, picked, label, z = 168 }: { cats: { name: string; amt: number }[]; on: (c: string) => void; picked: string; label: string; z?: number }) {
  const [hov, setHov] = useState(''), order = Object.keys(COLORS), total = cats.reduce((s, c) => s + c.amt, 0) || 1, list = [...cats].sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name)), c = 2 * Math.PI * 50, show = cats.find(x => x.name === (hov || picked)), gap = list.length > 1 ? 2.5 : 0; let at = 0;
  return <div class="donut" style={{ width: z + 'px', height: z + 'px' }}><svg viewBox="0 0 120 120" aria-hidden="true">{list.map(x => { const len = c * x.amt / total, a = at; at += len; return <circle key={x.name} cx="60" cy="60" r="50" fill="none" stroke={colorOf(x.name)} stroke-width={show?.name === x.name ? 17 : 14} opacity={show && show.name !== x.name ? 0.35 : 1} stroke-dasharray={`${r2(Math.max(0.8, len - gap))} ${r2(c)}`} stroke-dashoffset={r2(-a)} transform="rotate(-90 60 60)" onPointerEnter={e => { if (e.pointerType === 'mouse') setHov(x.name); }} onPointerLeave={() => setHov('')} onClick={() => on(x.name)} />; })}</svg>
    <div class="hole"><span class="t12 mut">{show ? show.name : label}</span><span class="t20 num">{fmt(show ? show.amt : total)}</span>{show ? <span class="t12 mut">{Math.round(100 * show.amt / total)}%</span> : null}</div></div>;
}
/** Categories with their share, and how they moved when there is something to compare with. */
export function CatList({ cats, before, on, picked, n = 20 }: { cats: { name: string; amt: number }[]; before?: { name: string; amt: number }[] | null; on: (c: string) => void; picked?: string; n?: number }) {
  const total = cats.reduce((s, c) => s + c.amt, 0) || 1, rows = cats.slice(0, n);
  return <div class="lines">{rows.map(c => { const old = before?.find(b => b.name === c.name)?.amt ?? 0; return <button type="button" class="line tap" style="padding:6px 0;gap:10px" key={c.name} aria-pressed={picked === c.name} onClick={() => on(c.name)}><CatIcon c={c.name} z={28} /><span class="grow clip" style={{ fontWeight: picked === c.name ? 600 : 400 }}>{c.name}</span>{before ? <Diff now={c.amt} old={old} /> : <span class="t12 mut num">{c.amt / total < 0.005 ? '<1' : Math.round(100 * c.amt / total)}%</span>}<span class="b num right" style="min-width:76px">{fmt(c.amt)}</span></button>; })}{rows.length ? null : <div class="line mut">Nothing spent</div>}</div>;
}
/** "+300 Kč" next to an arrow. Small differences stay quiet. */
export function Diff({ now, old }: { now: number; old: number }) { const d = now - old; return Math.abs(d) < Math.max(50, old * 0.05) ? <span class="t12 mut">same</span> : <span class={'t12 num nw ' + (d > 0 ? 'more-sp' : 'less-sp')}>{d > 0 ? '▲' : '▼'} {fmt(Math.abs(d))}</span>; }

/** Spending adding up through the month. The amber line is this month, the grey one is what's usual. */
export function Pace({ ym, h = 104 }: { ym: string; h?: number }) {
  const { n, real, usual } = money.value.pace(ym), [hp, setHp] = useState<number | null>(null); if (real.length < 2) return null;
  const hi = Math.max(...real, ...(usual ?? [0]), 1) * 1.04, X = (i: number) => 100 * i / (n - 1), Y = (v: number) => 100 - 100 * Math.max(0, v) / hi, path = (a: number[]) => 'M' + a.map((v, i) => `${r2(X(i))} ${r2(Y(v))}`).join('L'), at = hp === null ? real.length - 1 : Math.min(hp, usual ? n - 1 : real.length - 1), v = real[at];
  const scrub = (e: PointerEvent) => { if (e.pointerType === 'touch' && !e.buttons && e.type === 'pointermove') return; const b = (e.currentTarget as Element).getBoundingClientRect(); setHp(Math.min(n - 1, Math.max(0, Math.round((e.clientX - b.left) / b.width * (n - 1))))); };
  return <div class="col g6"><div class="row wrap t12 mut" style="gap:2px 14px;min-height:17px"><span class="row g6"><i class="key" style="background:var(--amber)" />{v === undefined ? 'no data yet' : `${fmt(v)} by ${shortDay(`${ym}-${String(at + 1).padStart(2, '0')}`)}`}</span>{usual ? <span class="row g6"><i class="key" style="background:#747C89" />usually {fmt(usual[at])}</span> : null}</div>
    <Plot h={h} hi={hi} cls="graph" onPointerDown={scrub} onPointerMove={scrub} onPointerLeave={() => setHp(null)}><svg class="lay" role="img" aria-label={`Spending through ${monthName(ym)}`} viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible">{usual ? <path d={path(usual)} fill="none" stroke="#747C89" stroke-width="1.5" vector-effect="non-scaling-stroke" /> : null}<path d={path(real) + `L${r2(X(real.length - 1))} 100L0 100Z`} fill="#DBB061" opacity="0.1" /><path d={path(real)} fill="none" stroke="#DBB061" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke" />{hp !== null ? <path d={`M${r2(X(at))} 0V100`} stroke="#666C76" vector-effect="non-scaling-stroke" /> : null}</svg>{v === undefined ? null : <span class="pin" style={{ left: X(at) + '%', top: Y(v) + '%' }} />}</Plot>
    <div class="row sb t12 mut" style="margin-left:38px"><span>1</span><span>{Math.round(n / 2)}</span><span>{n}</span></div></div>;
}

/** Twelve months side by side. Tapping one opens it. */
export function YearBars({ y, on, both, side = 'out', h = 132, of, first: from, words = ['spent', 'came in'], picked }: { y: string; on: (ym: string) => void; both?: boolean; /** Another source of numbers than all payments, for example one account. */ of?: (ym: string) => { spent: number; income: number }; first?: string; words?: [string, string]; picked?: string; /** With one bar a month: what was spent, or what came in. */ side?: 'out' | 'in'; h?: number }) {
  const m = money.value, now = monthOf(m.now), first = from ?? (m.firstTx ? monthOf(m.firstTx) : now), list = Array.from({ length: 12 }, (_, i) => { const ym = `${y}-${String(i + 1).padStart(2, '0')}`, q = (of ?? m.month)(ym); return { ym, out: side === 'in' ? q.income : Math.max(0, q.spent), inn: q.income, on: ym <= now && ym >= first }; }), [hov, setHov] = useState(''), top = Math.max(1, ...list.map(x => Math.max(x.out, both ? x.inn : 0))), avg = side === 'in' || of ? 0 : m.period(y).avg ?? 0, s = list.find(x => x.ym === (hov || picked));
  return <div class="col g6"><div class="row wrap t12 mut" style="gap:2px 14px;min-height:17px">{s ? <><span class="b" style="color:var(--ink)">{monthName(s.ym)}</span><span class="num">{fmt(s.out)} {side === 'in' ? words[1] : words[0]}</span>{both ? <span class="num">{fmt(s.inn)} {words[1]}</span> : null}</> : both ? <><span class="row g6"><i class="key" style="background:var(--up)" />{words[1]}</span><span class="row g6"><i class="key" style="background:var(--minus)" />{words[0]}</span></> : avg ? <span class="row g6"><i class="key" style="background:#666C76" />a full month is {fmt(avg)} on average</span> : null}</div>
    <Plot h={h} hi={top}><div class="ybars">{avg && !both ? <span class="avg" aria-hidden="true" style={{ bottom: 100 * avg / top + '%' }} /> : null}{list.map(x => <button type="button" key={x.ym} class={(hov || picked) === x.ym ? 'hot' : ''} disabled={!x.on} aria-pressed={of ? picked === x.ym : undefined} aria-label={`${monthTitle(x.ym)}, ${fmt(x.out)} ${side === 'in' ? words[1] : words[0]}${both ? `, ${fmt(x.inn)} ${words[1]}` : ''}`} onPointerEnter={e => { if (e.pointerType === 'mouse') setHov(x.ym); }} onPointerLeave={() => setHov('')} onFocus={() => setHov(x.ym)} onBlur={() => setHov('')} onClick={() => on(x.ym)}>{both ? <i style={{ height: 100 * x.inn / top + '%', background: 'var(--up)' }} /> : null}<i style={{ height: 100 * x.out / top + '%', background: both ? 'var(--minus)' : side === 'in' ? hov && hov !== x.ym ? '#5C8F77' : 'var(--up)' : hov === x.ym || (!hov && x.ym === now) ? 'var(--amber)' : '#8E96A3' }} /></button>)}</div></Plot>
    <div class="ylab t12 mut" style="margin-left:38px" aria-hidden="true">{list.map(x => <span key={x.ym}>{monthName(x.ym)[0]}</span>)}</div></div>;
}

// ---- days
const Less = () => <div class="row g4 t12 mut" aria-hidden="true"><span>less</span>{[0, 1, 2, 3, 4, 5].map(i => <i key={i} class={'sq h' + i} />)}<span>more</span></div>;
const blanks = (ym: string) => (['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(weekday(ym + '-01')));
const daysOf = (ym: string) => Array.from({ length: +monthEnd(ym).slice(8) }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`);
/** One month as a calendar. The stronger the colour, the more was spent that day. */
export function MonthDays({ ym, picked, on }: { ym: string; picked: string; on: (d: string) => void }) {
  const m = money.value, q = m.month(ym), top = Math.max(0, ...q.days.values());
  return <><div class="days">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} class="t12 mut ctr">{d}</span>)}{Array.from({ length: blanks(ym) }, (_, i) => <span key={'b' + i} />)}{daysOf(ym).map(d => { const v = q.days.get(d) ?? 0, off = d > m.knownTo || !m.firstTx || d < m.firstTx; return <button type="button" key={d} class={'day h' + (off ? 'x' : level(v, top))} disabled={off} aria-pressed={picked === d} aria-label={`${shortDay(d)}, ${fmt(Math.max(0, v))} spent`} title={off ? undefined : fmt(Math.max(0, v))} onClick={() => on(d)}>{+d.slice(8)}</button>; })}</div><Less /></>;
}
/** All days of a year, one small calendar for each month. */
export function YearDays({ y, on }: { y: string; on: (ym: string) => void }) {
  const m = money.value, q = m.between(y + '-01-01', y + '-12-31'), sorted = [...q.days.values()].filter(v => v > 0).sort((a, b) => a - b), top = sorted[Math.floor(sorted.length * 0.97)] ?? 0, now = monthOf(m.now), first = m.firstTx ? monthOf(m.firstTx) : now;
  return <><div class="ydays">{Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`).map(ym => <button type="button" key={ym} class="tap" disabled={ym > now || ym < first} aria-label={`Open ${monthTitle(ym)}`} onClick={() => on(ym)}><span class="t12 b">{monthName(ym).slice(0, 3)}</span><span class="mini" aria-hidden="true">{Array.from({ length: blanks(ym) }, (_, i) => <i key={'b' + i} />)}{daysOf(ym).map(d => <i key={d} class={'h' + (d > m.knownTo || !m.firstTx || d < m.firstTx ? 'x' : level(q.days.get(d) ?? 0, top))} />)}</span></button>)}</div><Less /></>;
}

// ---- recap
/** What pushed the total up or down, as bars left and right of a middle line. */
export function Flow({ rows, on }: { rows: { name: string; amt: number; note?: string; go?: string; exact?: boolean }[]; on: (s: string) => void }) {
  const top = Math.max(1, ...rows.map(r => Math.abs(r.amt)));
  return <div class="flow">{[...rows].sort((a, b) => b.amt - a.amt).map(r => { const w = Math.max(1, 50 * Math.abs(r.amt) / top) + '%', kids = <><span class="row sb full"><span>{r.name}{r.note ? <span class="t12 mut"> {r.note}</span> : null}</span><span class="b num nw">{fmt(r.amt, 'CZK', { sign: true, exact: r.exact })}</span></span><span class="axis" aria-hidden="true"><i style={r.amt < 0 ? { right: '50%', width: w, background: 'var(--minus)', borderRadius: '4px 0 0 4px' } : { left: '50%', width: w, background: 'var(--up)', borderRadius: '0 4px 4px 0' }} /></span></>; return r.go ? <button type="button" class="tap" key={r.name} onClick={() => on(r.go!)}>{kids}</button> : <div key={r.name}>{kids}</div>; })}</div>;
}
export const Tile = ({ a, b, c, on }: { a: string; b: ComponentChildren; c?: ComponentChildren; on?: () => void }) => { const k = <><span class="t12 mut">{a}</span><span class="t17 clip">{b}</span>{c ? <span class="t12 mut clip">{c}</span> : null}</>; return on ? <button type="button" class="tile tap" onClick={on}>{k}</button> : <div class="tile">{k}</div>; };
