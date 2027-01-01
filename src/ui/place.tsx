// A page of its own for every account, pie, holding, kind of money and shop. Each one leads a level deeper or back up.
import type { ComponentChildren } from 'preact';
import { signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import { fmt } from '../core/money.ts';
import { ago, dayOf, monthEnd, monthOf, monthTitle, shortDay, shortMonth } from '../core/dates.ts';
import type { HoldRow, Portfolio, T } from '../core/compute.ts';
import type { Risk } from '../core/model.ts';
import { INTEREST, INVEST, OWN, PENSION } from '../core/categories.ts';
import { money, patch, save } from '../store/app.ts';
import { amounts, Btn, Card, CatIcon, Head, Icon, IconBtn, Line, More, Roll, Seg, Signed } from './bits.tsx';
import { Tile, YearBars } from './charts.tsx';
import { Graph } from './graph.tsx';
import { back, go, open, wide, type Screen } from './nav.ts';
import { ActLine, Gain, Part, pieces, Since, WaitingOrders } from './portfolio.tsx';
import { add, PensionInfo, RISK, showAccount, showChange, showThing, showTx } from './forms.tsx';
import { Cols, TxRows } from './screens.tsx';

const box = () => wide.value ? 'pad16' : '', sumOf = <A,>(l: A[], f: (x: A) => number) => l.reduce((s, x) => s + f(x), 0);
const account = (id: string) => money.value.accounts.find(a => a.id === id), holdOf = (id: string) => money.value.holds.find(h => h.id === id);
/** "hold:X" is one holding, "pie:account:X" one pie, "who:X" one shop or person, "where:X" a place outside the broker. The rest are account ids, 'bank', 'things', 'pension' and 'paid' (dividends and interest). */
const kindOf = (id: string) => { const k = id.split(':')[0]; return ['hold', 'pie', 'who', 'where'].includes(k) && id.includes(':') ? k as 'hold' | 'pie' | 'who' | 'where' : id === 'bank' || id === 'things' || id === 'pension' || id === 'paid' ? id : 'acc' as const; };
const rest = (id: string) => id.slice(id.indexOf(':') + 1), pieIds = (id: string) => { const [, acc, pie] = id.split(':'); return { acc, pie }; };
const pieOf = (id: string) => { const { acc, pie } = pieIds(id), pf = money.value.portfolio(acc), p = pf?.pies.find(x => x.id === pie); return pf && p ? { pf, p } : null; };
const inPlace = (id: string) => money.value.holds.filter(h => h.whereId === id);
/** The part of the app a page belongs to, lit up in the navigation. */
export const rootOf = (id: string): Screen => { const k = kindOf(id); return k === 'who' ? 'spending' : k === 'bank' || k === 'pension' || k === 'paid' || (k === 'acc' && account(id)?.v.kind !== 'broker') ? 'home' : 'invest'; };
export function placeName(id: string): string {
  const k = kindOf(id), m = money.value;
  return (k === 'bank' ? 'In the bank' : k === 'things' ? 'Things I own' : k === 'pension' ? PENSION : k === 'paid' ? INTEREST : k === 'hold' ? holdOf(rest(id))?.name ?? m.acts.find(a => a.sym === rest(id))?.name : k === 'pie' ? pieOf(id)?.p.name : k === 'who' ? m.txs.find(t => t.key === rest(id))?.name : k === 'where' ? rest(id) : account(id)?.v.name) ?? 'Not here any more';
}
/** The way up from a page. */
function above(id: string): [string, () => void][] {
  const k = kindOf(id), m = money.value, home: [string, () => void] = ['Home', () => go('home')], inv: [string, () => void] = ['Investments', () => go('invest')], to = (x: string): [string, () => void] => [placeName(x), () => open(x)];
  if (k === 'hold') { const h = holdOf(rest(id)), w = h?.whereId ?? m.acts.find(a => a.sym === rest(id))?.acc; return w && !(h?.typed && inPlace(w).length < 2) ? [inv, to(w)] : [inv]; }
  if (k === 'pie') return [inv, to(pieIds(id).acc)]; if (k === 'who') return [['Spending', () => go('spending')]]; if (rootOf(id) === 'invest') return [inv];
  return k === 'acc' && !m.penAcc.has(id) && m.banks.length - m.penAcc.size > 1 ? [home, to('bank')] : [home];
}
function Frame({ id, plus, children }: { id: string; plus?: [string, () => void]; children: ComponentChildren }) {
  const up = above(id), way = <nav class="way t13 mut" aria-label="Where you are">{up.map(([n, on], i) => <><button type="button" class="tap" key={i} onClick={on}>{n}</button><Icon n="fwd" z={12} /></>)}<span class="clip" aria-current="page">{placeName(id)}</span></nav>;
  return wide.value ? <>{way}<div class="ltop" style="margin-top:-10px"><div class="row g4"><span style="margin-left:-12px"><IconBtn n="back" label="Back" on={back} /></span><h1>{placeName(id)}</h1></div>{plus ? <Btn on={plus[1]}>{plus[0]}</Btn> : null}</div>{children}</>
    : <><div class="head"><div class="row grow"><IconBtn n="back" label="Back" on={back} /><h1 class="clip">{placeName(id)}</h1></div>{plus ? <button type="button" class="addp solo" onClick={plus[1]}>{plus[0]}</button> : null}</div>{way}{children}</>;
}
const Gone = ({ id }: { id: string }) => <Frame id={id}><Card cls="pad16"><p class="mut">This isn't here any more.</p><Btn on={back}>Go back</Btn></Card></Frame>;
/** The graph of a page, or only the number when there is no past yet. */
function Worth({ id, name, now, note, children }: { id: string; name: string; now: number; note?: string; children?: ComponentChildren }) {
  const t = money.value.track(id); return t && t.from < money.value.now ? <Graph key={id} track={t} name={name} id={'t' + id.replace(/[^a-zA-Z0-9]/g, '')} note={note}>{children}</Graph>
    : <Card cls="pad16"><div class="col g2"><span class="t13 mut">{name} today</span><span class="big"><Roll v={now} /></span></div>{children}<p class="t13 mut">Its graph starts today and grows by itself.</p></Card>;
}
const Sides = ({ a, b }: { a: ComponentChildren; b: ComponentChildren }) => wide.value ? <Cols c={[[1.6, 440, a], [1, 320, b]]} /> : <>{a}{b}</>;
const GainRow = ({ cost, gain, czk }: { cost: number; gain: number; czk: number }) => <div class="row sb t13 g12"><span class="mut">What you hold cost {fmt(cost)}</span><span class="b num nw"><Gain v={gain} of={czk} /></span></div>;

// ---- a list that opens inside itself
export interface Node { /** Its page. Without one, the row only opens. */ id?: string; key: string; name: string; czk: number; gain?: number; /** What the gain is a share of, when some of the money (cash) isn't invested. */ of?: number; sub?: ComponentChildren; color?: string; kids?: Node[] }
const opened = signal<Record<string, boolean>>({});
/** Every row leads to its own page, and the arrow before it shows what's inside without leaving. */
export function Tree({ nodes, path = '', auto }: { nodes: Node[]; path?: string; /** Start with the first level open. */ auto?: boolean }) {
  const total = sumOf(nodes, n => Math.max(0, n.czk)) || 1, some = nodes.some(n => n.kids?.length);
  return <div class="col">{nodes.map(n => { const k = `${path}/${n.key}`, on = opened.value[k] ?? !!auto, flip = () => { opened.value = { ...opened.value, [k]: !on }; }, has = !!n.kids?.length;
    return <div class="tnode" key={n.key}><div class="row top">{has ? <button type="button" class="tog" aria-expanded={on} aria-label={`${on ? 'Hide' : 'Show'} what's inside ${n.name}`} onClick={flip}><Icon n="fwd" z={15} /></button> : some ? <span class="tog" /> : null}
      <Part name={n.name} czk={n.czk} gain={n.gain} of={n.of} share={n.czk / total} sub={n.sub} color={n.color} on={n.id ? () => open(n.id!) : has ? flip : undefined} /></div>{has && on ? <div class="tkids fade"><Tree nodes={n.kids!} path={k} /></div> : null}</div>; })}</div>;
}
const holdNode = (h: HoldRow): Node => ({ id: 'hold:' + h.id, key: h.id, name: h.name, czk: h.czk, gain: h.gain, sub: h.cash ? 'waiting in the account' : h.cur === 'CZK' ? undefined : fmt(h.value, h.cur) });
/** Pies first, then what isn't in any pie, then cash. */
function brokerNodes(p: Portfolio): Node[] {
  const inside = new Map<string, number>(); p.pies.forEach(x => x.items.forEach(i => inside.set(i.id, (inside.get(i.id) ?? 0) + i.czk)));
  // both numbers are read a moment apart, so a small rest is only a price that moved
  const loose = p.holds.flatMap((h): Node[] => { const used = inside.get(h.id) ?? 0, left = h.czk - used; return !used ? [holdNode(h)] : left > Math.max(25, h.czk * 0.03) ? [{ ...holdNode(h), czk: left, gain: undefined, sub: 'the part outside pies' }] : []; });
  const pies = p.pies.map((x): Node => ({ id: `pie:${p.id}:${x.id}`, key: x.id, name: x.name, czk: x.czk, gain: x.gain, sub: `pie, ${x.items.length} inside`, kids: x.items.map(i => ({ id: 'hold:' + i.id, key: i.id, name: i.name, czk: i.czk, gain: i.gain, sub: i.want === undefined ? undefined : `aim ${Math.round(i.want * 100)}%` })) }));
  const cash = inPlace(p.id).filter(h => h.cash).map(holdNode), alone = pies.length > 0 && loose.length > 1 ? [{ key: 'loose', name: 'Not in a pie', czk: sumOf(loose, n => n.czk), sub: `${loose.length} holdings`, kids: loose }] : loose;
  return [...pies, ...alone, ...cash];
}
/** All investments by the place they're in. */
export const placeNodes = (): Node[] => money.value.sources.filter(s => s.group === 'invest').map((s): Node => {
  const m = money.value, l = inPlace(s.id), pf = m.portfolio(s.id), known = l.filter(h => h.gain !== undefined), gain = known.length ? sumOf(known, h => h.gain!) : undefined, d = m.snapDate(s.id);
  return { id: s.id, key: s.id, name: s.name, czk: s.now, gain, of: sumOf(known, h => h.czk), sub: pf ? d === m.now ? 'updated today' : `updated ${ago(d!, m.now)}` : l.length > 1 ? `${l.length} investments` : l[0] && l[0].name !== s.name ? l[0].name : undefined, kids: pf ? brokerNodes(pf) : l.length > 1 ? l.map(holdNode) : undefined };
}).filter(n => n.czk > 0.5 || n.kids?.length);
const RN: Record<Risk, string> = { low: 'Low risk', medium: 'Medium risk', high: 'High risk' };
export const riskNodes = (): Node[] => (['high', 'medium', 'low', undefined] as const).flatMap((r): Node[] => { const l = money.value.holds.filter(h => h.risk === r); return l.length ? [{ key: r ?? 'none', name: r ? RN[r] : 'Risk not set', czk: sumOf(l, h => h.czk), sub: `${l.length} holding${l.length === 1 ? '' : 's'}`, kids: l.map(holdNode) }] : []; });

// ---- money in the bank
/** What came in and went out, month by month. Tapping a month shows only its payments. */
function InOut<A extends { date: string; czk: number }>({ list, words, month, set, extra, exact }: { exact?: boolean; list: A[]; words: [string, string]; month: string; set: (ym: string) => void; extra?: (l: A[]) => ComponentChildren }) {
  const m = money.value, first = list.length ? monthOf(list.at(-1)!.date) : monthOf(m.now), last = list.length ? list[0].date.slice(0, 4) : m.now.slice(0, 4), [y, setY] = useState(last), sums = new Map<string, { spent: number; income: number }>();
  for (const t of list) { const k = monthOf(t.date), s = sums.get(k) ?? { spent: 0, income: 0 }; if (t.czk < 0) s.spent -= t.czk; else s.income += t.czk; sums.set(k, s); }
  const mine = list.filter(t => t.date.startsWith(y)), inn = sumOf(mine, t => Math.max(0, t.czk)), out = sumOf(mine, t => Math.max(0, -t.czk)), both = list.some(t => t.czk > 0) && list.some(t => t.czk < 0), turn = (n: number) => { setY(String(+y + n)); set(''); };
  return <Card cls={box()}><Head t="Month by month"><div class="row" style="margin-right:-12px"><button type="button" class="ib" aria-label="Previous year" disabled={y <= first.slice(0, 4)} onClick={() => turn(-1)}><Icon n="back" z={18} /></button><span class="b num fade" key={y}>{y}</span><button type="button" class="ib" aria-label="Next year" disabled={y >= m.now.slice(0, 4)} onClick={() => turn(1)}><Icon n="fwd" z={18} /></button></div></Head>
    <YearBars y={y} both={both} side={both || list.some(t => t.czk < 0) ? 'out' : 'in'} of={ym => sums.get(ym) ?? { spent: 0, income: 0 }} first={first} words={words} picked={month} on={ym => set(month === ym ? '' : ym)} h={wide.value ? 160 : 120} />
    <div class="tiles">{inn ? <Tile a={`${words[1][0].toUpperCase() + words[1].slice(1)}, ${y}`} b={fmt(inn, 'CZK', { exact })} /> : null}{out ? <Tile a={`${words[0][0].toUpperCase() + words[0].slice(1)}, ${y}`} b={fmt(out)} /> : null}{extra?.(mine)}</div></Card>;
}
function PayList({ list, month, set, signed }: { list: T[]; month: string; set: (ym: string) => void; signed?: boolean }) {
  const [find, setFind] = useState(''), [n, setN] = useState(30), w = find.trim().toLowerCase(), l = list.filter(t => w ? `${t.name} ${t.cat} ${t.note}`.toLowerCase().includes(w) : !month || monthOf(t.date) === month);
  return <Card cls={box()}><Head t="Payments"><span class="t13 mut num">{l.length}</span></Head>{list.length > 12 ? <input class="in" type="search" aria-label="Find a payment here" placeholder="Find a payment here" value={find} onInput={e => { setFind(e.currentTarget.value); setN(30); }} /> : null}{month && !w ? <div class="row"><button type="button" class="chip row g8" onClick={() => set('')}>{monthTitle(month)} only<Icon n="x" z={14} /></button></div> : null}
    <div><TxRows list={l.slice(0, n)} signed={signed} />{l.length ? null : <div class="line mut">{w ? 'Nothing called that' : 'No payments here'}</div>}</div>{l.length > n ? <Btn on={() => setN(n + 200)}>Show more</Btn> : null}</Card>;
}
function BankAccount({ id }: { id: string }) {
  const m = money.value, a = account(id)!, src = m.sources.find(s => s.id === id), list = m.txs.filter(t => t.acc === id), [month, set] = useState(''), v = a.v, own = (src?.now ?? 0) / m.rate(v.cur), pen = m.penAcc.has(id);
  const facts = <Card cls={box()}><Head t="About this account"><More on={() => showAccount(id)}>Change</More></Head><div class="lines">{v.number ? <Line plain a="Account number" b={v.number} /> : null}<Line plain a="Balance" b={fmt(own, v.cur, { exact: true })} sub={v.anchor ? `checked with George ${ago(dayOf(new Date(v.anchor.at)), m.now)}` : <span class="late">never checked with George</span>} on={() => showAccount(id)} />
    <Line plain a="Payments up to" b={v.dataTo ? shortDay(v.dataTo) : 'none yet'} sub={v.lastImport ? `imported ${ago(v.lastImport, m.now)}` : undefined} on={add.bank} />{list.length ? <Line plain a="First payment here" b={shortDay(list.at(-1)!.date)} /> : null}</div>{pen ? <p class="t13 mut">Pension savings count in your net worth, but never as money to spend or as your investments.</p> : null}</Card>;
  const moved = (l: T[]) => { const o = sumOf(l.filter(t => t.own), t => t.czk), i = -sumOf(l.filter(t => t.cat === INVEST), t => t.czk); return <>{Math.abs(o) >= 1 ? <Tile a="From your other accounts" b={<Signed v={o} />} c="after what you sent back" /> : null}{i >= 1 ? <Tile a="Sent to investments" b={fmt(i)} on={() => go('invest')} /> : null}</>; };
  const flow = list.length ? <InOut list={list} words={['went out', 'came in']} month={month} set={set} extra={pen ? undefined : moved} /> : null, pays = <PayList list={list} month={month} set={set} signed />;
  return <Frame id={id} plus={['Import', add.bank]}><Sides a={<><Worth id={id} name={v.name} now={src?.now ?? 0} />{flow}{wide.value ? null : facts}</>} b={wide.value ? <>{facts}{pays}</> : pays} /></Frame>;
}
function Bank() {
  const m = money.value, l = m.sources.filter(s => s.group === 'bank'), list = m.txs.filter(t => l.some(s => s.id === t.acc) && t.cat !== OWN), [month, set] = useState(''), flow = list.length ? <InOut list={list} words={['went out', 'came in']} month={month} set={set} /> : null;
  return <Frame id="bank" plus={['Import', add.bank]}><Sides a={<><Worth id="bank" name="In the bank" now={m.bankNow} />{wide.value ? flow : null}</>} b={<><Card cls={box()}><h2>Accounts</h2><Tree nodes={l.map(s => ({ id: s.id, key: s.id, name: s.name, czk: s.now, color: s.color, sub: account(s.id)?.v.dataTo ? `up to ${shortDay(account(s.id)!.v.dataTo!)}` : undefined }))} /><p class="t12 mut">Transfers between these accounts aren't counted as money in or out.</p></Card>{wide.value ? null : flow}<PayList list={list} month={month} set={set} signed /></>} /></Frame>;
}

// ---- investments
function Broker({ id }: { id: string }) {
  const m = money.value, p = m.portfolio(id), [old, setOld] = useState(false); if (!p) return <Gone id={id} />; const l = inPlace(id), known = l.filter(h => h.gain !== undefined), gain = sumOf(known, h => h.gain!), held = new Set(l.map(h => h.id));
  const sold = [...new Map(p.acts.filter(a => a.sym && !held.has(a.sym) && (a.kind === 'buy' || a.kind === 'sell')).map(a => [a.sym!, a.name ?? a.sym!]))];
  const inside = <Card cls={box()}><Head t="What's inside"><span class="t13 mut">{p.date === m.now ? 'updated today' : `updated ${ago(p.date, m.now)}`}</span></Head><Tree nodes={brokerNodes(p)} path={id} />{sold.length ? <><button type="button" class="note tap" aria-expanded={old} onClick={() => setOld(!old)}><span class="mut">Sold and gone</span><span class="mut num">{sold.length}</span></button>{old ? <div class="lines">{sold.map(([k, n]) => <Line key={k} a={n} b={<Icon n="fwd" z={14} />} on={() => open('hold:' + k)} />)}</div> : null}</> : null}</Card>;
  return <Frame id={id}><Sides a={<><Worth id={id} name={p.name} now={p.total} note=", with money you added">{known.length ? <GainRow cost={sumOf(known, h => h.czk) - gain} gain={gain} czk={sumOf(known, h => h.czk)} /> : null}</Worth>{inside}</>} b={<><Since p={p} /><WaitingOrders p={p} /></>} /></Frame>;
}
function Where({ id }: { id: string }) {
  const m = money.value, l = inPlace(id), known = l.filter(h => h.gain !== undefined), gain = sumOf(known, h => h.gain!), now = sumOf(l, h => h.czk);
  return <Frame id={id} plus={['Add', () => add.invest(placeName(id))]}><Sides a={<Worth id={id} name={placeName(id)} now={now} note=", with money you added">{known.length ? <GainRow cost={sumOf(known, h => h.czk) - gain} gain={gain} czk={sumOf(known, h => h.czk)} /> : null}</Worth>} b={<Card cls={box()}><h2>What's inside</h2><Tree nodes={l.map(holdNode)} /></Card>} /></Frame>;
}
function Pie({ id }: { id: string }) {
  const x = pieOf(id); if (!x) return <Gone id={id} />; const { p, pf } = x, far = p.items.filter(i => i.want !== undefined && Math.abs(i.want - i.share) >= 0.03);
  return <Frame id={id}><Sides a={<><Worth id={id} name={p.name} now={p.czk} note=", with money you added"><GainRow cost={p.czk - p.gain} gain={p.gain} czk={p.czk} /></Worth><Card cls={box()}><h2>What's inside</h2><Tree nodes={p.items.map(i => ({ id: 'hold:' + i.id, key: i.id, name: i.name, czk: i.czk, gain: i.gain, sub: i.want === undefined ? undefined : `aim ${Math.round(i.want * 100)}%` }))} />{far.length ? <p class="t13 mut">{far.length === 1 ? `${far[0].name} is` : `${far.length} parts are`} 3 points or more away from the aim you set in Trading 212.</p> : null}</Card></>}
    b={<Card cls={box()}><h2>About this pie</h2><div class="tiles"><Tile a="You put in" b={fmt(p.czk - p.gain)} /><Tile a={`Of ${pf.name}`} b={`${Math.round(100 * p.czk / (pf.total || 1))}%`} on={() => open(pf.id)} />{p.div >= 0.005 ? <Tile a="Dividends" b={fmt(p.div, 'CZK', { exact: true })} /> : null}{p.goal ? <Tile a="Goal" b={fmt(p.goal, pf.cur)} c={`${Math.round(100 * p.value / p.goal)}% there`} /> : null}{p.cash >= 0.5 ? <Tile a="Cash inside" b={fmt(p.cash)} /> : null}</div><p class="t13 mut">Trading 212 doesn't say what a pie was worth before, so its graph starts on the first day Aranea read it. Each holding inside has its longer past.</p></Card>} /></Frame>;
}
function Holding({ id }: { id: string }) {
  const m = money.value, key = rest(id), h = holdOf(key), acts0 = m.acts.filter(a => a.sym === key), acc = h ? h.typed ? null : h.whereId : acts0[0]?.acc, pf = acc ? m.portfolio(acc) : null, acts = h?.cash ? m.acts.filter(a => a.acc === acc && !a.sym) : acts0, [n, setN] = useState(6); if (!h && !acts.length) return <Gone id={id} />;
  const of = (...k: string[]) => sumOf(acts.filter(a => k.includes(a.kind)), a => a.czk), div = of('dividend', 'interest'), cost = h?.gain === undefined ? undefined : h.czk - h.gain, pies = pf?.pies.filter(p => p.items.some(i => i.id === key)) ?? [], profit = sumOf(acts, a => a.gain ? m.czk(a.gain, a.cur, a.date) : 0), name = placeName(id), inv = h?.typed ? m.invests.find(i => i.id === key)?.v : undefined;
  const about = <Card cls={box()}><Head t={h ? 'About it' : 'You sold all of it'}>{inv ? <More on={() => showChange(key)}>Change</More> : null}</Head><div class="tiles">{h ? <>{cost === undefined ? null : <Tile a="You put in" b={fmt(cost)} />}<Tile a="Of all investments" b={`${Math.round(100 * h.czk / (m.investNow || 1))}%`} on={() => go('invest')} />{h.cur === 'CZK' ? null : <Tile a="In its own currency" b={fmt(h.value, h.cur)} />}{h.qty ? <><Tile a="You own" b={pieces(h.qty)} /><Tile a="One is worth" b={fmt(h.czk / h.qty)} c={cost === undefined ? undefined : `you paid ${fmt(cost / h.qty)}`} /></> : null}</> : <><Tile a="Bought for" b={fmt(-of('buy'))} /><Tile a="Sold for" b={fmt(of('sell'))} /></>}
    {div >= 0.005 ? <Tile a={h?.cash ? 'Interest' : 'Dividends from it'} b={fmt(div, 'CZK', { exact: true })} /> : null}{Math.abs(profit) >= 1 ? <Tile a="Profit from sales" b={<Signed v={profit} />} /> : null}</div>
    {pies.length ? <div class="lines">{pies.map(p => <Line key={p.id} plain a={`In the pie ${p.name}`} b={fmt(p.items.find(i => i.id === key)!.czk)} on={() => open(`pie:${acc}:${p.id}`)} />)}</div> : null}
    {h ? <div class="col g6"><span class="t13 mut">Risk</span><Seg label="Risk" items={RISK} value={h.risk ?? ('' as Risk)} on={r => void (inv ? patch('invest', key, { risk: r }) : save([{ t: 'risk', id: 'risk:' + key, v: { risk: r } }]))} /></div> : null}{h && !h.typed ? <p class="t13 mut">Comes from {h.where} once a day.</p> : null}</Card>;
  const values = inv ? [...inv.values].sort((a, b) => a.date < b.date ? 1 : -1) : [];
  const past = acts.length ? <Card cls={box()}><h2>What happened</h2><div class="lines">{acts.slice(0, n).map(a => <ActLine key={a.id} a={a} name={false} />)}</div>{acts.length > n ? <Btn on={() => setN(n + 50)}>Show more</Btn> : null}</Card>
    : inv ? <Card cls={box()}><Head t="Values you saved"><span class="t13 mut num">{values.length}</span></Head><div class="lines">{values.slice(0, n).map(v => <Line key={v.date} plain a={shortDay(v.date)} b={fmt(v.amt, inv.cur)} />)}</div>{values.length > n ? <Btn on={() => setN(n + 50)}>Show more</Btn> : null}<div class="row wrap g8"><Btn solid on={() => showChange(key)}>Add today's value</Btn><Btn on={() => showChange(key, true)}><Icon n="docs" z={16} />Add its history from a file</Btn></div></Card> : null;
  return <Frame id={id}><Sides a={<><Worth id={key} name={name} now={h?.czk ?? 0} note=", with money you added">{h?.gain !== undefined ? <GainRow cost={cost!} gain={h.gain} czk={h.czk} /> : null}</Worth>{wide.value ? past : null}</>} b={<>{about}{wide.value ? null : past}</>} /></Frame>;
}

// ---- the rest
function Things() {
  const m = money.value, mine = m.things.filter(t => !t.v.gone || t.v.gone > m.now), gone = m.things.filter(t => t.v.gone && t.v.gone <= m.now), now = sumOf(mine, t => m.czk(t.v.amt, t.v.cur)); if (!m.things.length) return <Gone id="things" />;
  const list = (t: typeof mine, dim = false) => t.map(t => <Line key={t.id} dim={dim} a={t.v.name} sub={dim ? `${shortMonth(monthOf(t.v.date))} to ${shortDay(t.v.gone!)}` : 'Since ' + shortMonth(monthOf(t.v.date))} {...amounts(t.v.amt, t.v.cur)} on={() => showThing(t.id)} />);
  return <Frame id="things" plus={['Add', add.thing]}><Sides a={<Worth id="things" name="Things I own" now={now} />} b={<><Card cls={box()}><h2>What you have</h2><div class="lines">{mine.length ? list(mine) : <div class="line mut">Nothing now</div>}</div></Card>{gone.length ? <Card cls={box()}><h2>Not yours any more</h2><div class="lines">{list(gone, true)}</div></Card> : null}</>} /></Frame>;
}
/** Everything with one shop or person. */
function Who({ id }: { id: string }) {
  const m = money.value, list = m.txs.filter(t => t.key === rest(id)), [month, set] = useState(''); if (!list.length) return <Gone id={id} />;
  const out = -sumOf(list, t => Math.min(0, t.czk)), inn = sumOf(list, t => Math.max(0, t.czk)), n = list.length, first = list.at(-1)!, big = [...list].sort((a, b) => Math.abs(b.czk) - Math.abs(a.czk))[0], sub = m.subs.find(s => s.key === rest(id)), whole = m.now < monthEnd(monthOf(m.now)) ? monthOf(m.now) : '', months = new Set(list.map(t => monthOf(t.date)).filter(x => x !== whole)).size;
  const head = <Card cls="pad16"><div class="row g12"><CatIcon c={list[0].cat} z={40} /><div class="col g2"><span class="t13 mut">{out ? 'You paid' : 'You got'} in total</span><span class="fig"><Roll v={out || inn} /></span></div></div><div class="tiles">{out && inn ? <Tile a="You got back" b={fmt(inn)} /> : null}<Tile a="Payments" b={String(n)} c={`since ${shortDay(first.date)}`} /><Tile a="One on average" b={fmt((out || inn) / list.filter(t => out ? t.czk < 0 : t.czk > 0).length)} />{n > 1 ? <Tile a="The biggest" b={fmt(Math.abs(big.czk))} c={shortDay(big.date)} /> : null}{months ? <Tile a="Months with a payment" b={String(months)} /> : null}</div><div class="lines"><Line plain a="Category" b={list[0].cat} />{sub ? <Line plain a={sub.every === 'month' ? 'Repeats every month' : 'Repeats every year'} b={`next ${shortDay(sub.next)}`} /> : null}</div></Card>;
  return <Frame id={id}><Sides a={<>{head}<InOut list={list} words={['paid', 'got']} month={month} set={set} /></>} b={<PayList list={list} month={month} set={set} signed />} /></Frame>;
}
function Pension() { const p = money.value.pension; return p ? <Frame id="pension" plus={['Import', add.bank]}><Sides a={<Worth id="pension" name={PENSION} now={p.now} />} b={<Card cls="pad16"><h2>About it</h2><PensionInfo /></Card>} /></Frame> : <Gone id="pension" />; }
/** Dividends and interest from every place together: the broker's and the bank's. */
function PaidPage() {
  const m = money.value, all = m.paidList, [month, set] = useState(''), [n, setN] = useState(20); if (!all.length) return <Gone id="paid" />;
  const l = month ? all.filter(x => monthOf(x.date) === month) : all, total = sumOf(l, x => x.czk), from = new Map<string, { name: string; where: string; go: string; czk: number; n: number }>(), year = all.filter(x => x.date.startsWith(m.now.slice(0, 4)));
  for (const x of l) { const f = from.get(x.go) ?? { name: x.name, where: x.where, go: x.go, czk: 0, n: 0 }; f.czk += x.czk; f.n++; from.set(x.go, f); }
  const only = month ? <div class="row"><button type="button" class="chip row g8" onClick={() => set('')}>{monthTitle(month)} only<Icon n="x" z={14} /></button></div> : null;
  const who = <Card cls={box()}><h2>Who paid it</h2>{only}<div class="col">{[...from.values()].sort((a, b) => b.czk - a.czk).map(f => <Part key={f.go} name={f.name} exact czk={f.czk} share={f.czk / (total || 1)} sub={`${f.where && !f.name.startsWith(f.where) ? f.where + ', ' : ''}${f.n === 1 ? 'once' : f.n + ' times'}`} on={() => open(f.go)} />)}</div>{l.length ? null : <div class="line mut">Nothing in this month</div>}<p class="t12 mut">Interest from the bank also counts as money in. What your investments paid stays there.</p></Card>;
  const each = <Card cls={box()}><Head t="One by one"><span class="t13 mut num">{l.length}</span></Head><div class="lines">{l.slice(0, n).map(x => <Line key={x.id} plain a={x.name} sub={`${shortDay(x.date)}${x.where && !x.name.startsWith(x.where) ? ', ' + x.where : ''}`} b={<span class="up">{fmt(x.czk, 'CZK', { sign: true, exact: true })}</span>} on={() => x.tx ? showTx(x.id) : open(x.go)} />)}</div>{l.length > n ? <Btn on={() => setN(n + 200)}>Show more</Btn> : null}</Card>;
  return <Frame id="paid"><Sides a={<><Card cls="pad16"><div class="col g2"><span class="t13 mut">Paid to you in {m.now.slice(0, 4)}</span><span class="big"><Roll v={sumOf(year, x => x.czk)} exact /></span><span class="t13 mut">{fmt(sumOf(all, x => x.czk), 'CZK', { exact: true })} since {shortDay(all.at(-1)!.date)}</span></div></Card><InOut exact list={all} words={['went out', 'came in']} month={month} set={ym => { set(ym); setN(20); }} />{wide.value ? each : null}</>} b={<>{who}{wide.value ? null : each}</>} /></Frame>;
}
export function Place({ id }: { id: string }) {
  const k = kindOf(id); if (k === 'bank') return <Bank />; if (k === 'things') return <Things />; if (k === 'pension') return <Pension />; if (k === 'paid') return <PaidPage />; if (k === 'pie') return <Pie id={id} />; if (k === 'hold') return <Holding id={id} />; if (k === 'who') return <Who id={id} />;
  if (k === 'where') { const l = inPlace(id); return !l.length ? <Gone id={id} /> : l.length === 1 ? <Holding id={'hold:' + l[0].id} /> : <Where id={id} />; }
  const a = account(id); return !a ? <Gone id={id} /> : a.v.kind === 'broker' ? <Broker id={id} /> : <BankAccount id={id} />;
}
