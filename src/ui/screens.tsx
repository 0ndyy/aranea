import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { fmt } from '../core/money.ts';
import { addDays, addMonths, ago, dayOf, daysBetween, monthEnd, monthName, monthOf, shiftMonth, shortDay, shortMonth, weekday } from '../core/dates.ts';
import { colorOf, NONE } from '../core/categories.ts';
import type { HoldRow, T } from '../core/compute.ts';
import type { DocKind, Risk } from '../core/model.ts';
import { summary } from '../core/summary.ts';
import { isDemo, money, now, patch, ratesError, syncing } from '../store/app.ts';
import { amounts, Btn, Card, Head, Icon, IconBtn, Line, More, Roll, Seg, Tick } from './bits.tsx';
import { Forecast, NetWorth } from './graph.tsx';
import { add, showAccount, showDoc, showHold, showSub, showThing, showTx } from './forms.tsx';
import { CatList, Donut, Flow, MonthDays, Pace, PeriodBar, Tile, titleOf, YearBars, YearDays } from './charts.tsx';
import { go, onlyCat, onlyDay, recapAt, screen, spendAt, spendTab, wide, type Screen } from './nav.ts';
import { canShake, hidden, toggleHidden } from './hide.ts';
import { Security, SyncCard } from './settings.tsx';

export const TITLES: Record<Screen, string> = { home: 'Home', spending: 'Spending', invest: 'Investments', plan: 'Plan', more: 'More', recap: 'Recap', docs: 'Documents', accounts: 'Accounts and settings', claude: 'Claude' };
const Top = ({ s, back, plus, children }: { s: Screen; back?: Screen; plus?: [string, () => void]; children?: ComponentChildren }) => wide.value
  ? <div class="ltop"><h1>{TITLES[s]}</h1><div class="row g8">{children}{plus ? <Btn on={plus[1]}><Icon n="plus" z={16} />{plus[0]}</Btn> : null}</div></div>
  : <div class="head"><div class="row">{back ? <IconBtn n="back" label="Back" on={() => go(back)} /> : null}<h1>{TITLES[s]}</h1></div><div class="row">{plus ? <IconBtn n="plus" label={plus[0]} on={plus[1]} /> : null}{back ? null : <IconBtn n="more" label="More: recap, documents, accounts" on={() => go('more')} />}</div></div>;
const Cols = ({ c }: { c: [number, number, ComponentChildren][] }) => <div class="cols">{c.map(([f, b, x]) => <div style={{ flex: `${f} 1 ${b}px` }}>{x}</div>)}</div>;
const Empty = ({ t, children }: { t: string; children?: ComponentChildren }) => <Card cls="pad16"><p class="mut">{t}</p>{children}</Card>;

const clock = (t: number) => new Date(t).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' }), cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const checkedOn = (a: { at: number }) => dayOf(new Date(a.at));
// ---- home
function Todo() {
  const m = money.value, x = m.todo, none = m.uncategorised.filter(t => daysBetween(t.date, m.now) < 62), first = none[0], items: ComponentChildren[] = [];
  const row = (k: string, a: string, sub: string, b: ComponentChildren) => items.push(<div class="line" key={k} style="padding:6px 0"><span class="col grow"><span class="b any">{a}</span><span class="t12 mut">{sub}</span></span><span class="row g4">{b}</span></div>);
  if (m.banks.length && (x.age === null || x.age >= 7)) row('imp', 'Import George CSV', x.age === null ? 'Nothing imported yet' : `Last one is ${x.age} days old`, <Btn solid on={add.bank}>Import</Btn>);
  if (first) row('cat', `What was ${first.name}?`, `${fmt(-first.czk)} on ${shortDay(first.date)}${none.length > 1 ? `, and ${none.length - 1} more` : ''}`, <Btn on={() => showTx(first.id)}>Sort</Btn>);
  if (x.wantDoc) { const t = x.wantDoc; row('rec', `Receipt for ${t.name}?`, `${fmt(-t.czk)} on ${shortDay(t.date)}`, <><Btn on={() => add.doc({ tx: t })}>Add</Btn><span style="margin-right:-12px"><IconBtn n="x" label="No receipt needed" on={() => void patch('tx', t.id, { noDoc: true })} /></span></>); }
  if (x.oldInvest) { const i = x.oldInvest; row('inv', `Is ${i.v.name} still worth the same?`, 'Not updated for three months', <Btn on={() => showHold(m.holds.find(h => h.id === i.id)!)}>Update</Btn>); }
  if (!items.length) return m.banks.length ? <div class="row g8 t13 mut fade" style="padding:0 12px;min-height:44px"><Tick /><span>All done for this week.</span></div> : null;
  return <Card><h2>{items.length} thing{items.length === 1 ? ' needs' : 's need'} you</h2><div class="lines">{items}</div></Card>;
}
/** One quiet line: when everything was last updated. An amber dot means it's been too long. */
function Freshness() {
  const m = money.value, s = syncing.value, dot = (k: string, late: boolean, t: string) => <span class="row g6" key={k}><i class={late ? 'old' : ''} aria-hidden="true" />{t}{late ? <span class="sr">, needs an update</span> : null}</span>; if (!m.fresh.length && !s.on) return null;
  return <button type="button" class="fresh t12 mut tap" aria-label="When everything was last updated" onClick={() => go('accounts')}>{m.fresh.map(f => dot(f.name, f.late, `${f.name} ${f.at ? ago(f.at, m.now) : 'not imported yet'}`))}{s.on ? dot('sync', !!s.error, s.busy ? 'Syncing' : s.error ? 'Not synced' : s.last ? 'Synced ' + clock(s.last) : 'Sync on') : null}</button>;
}
function Start() {
  const m = money.value, step = (ok: boolean, a: string, sub: string, b: string, on: () => void) => <div class="line" style="padding:8px 0"><span class="col grow"><span class="b">{a}</span><span class="t12 mut">{sub}</span></span>{ok ? <Tick /> : <Btn on={on}>{b}</Btn>}</div>;
  const s = [m.banks.length > 0, m.invests.length + m.things.length > 0, syncing.value.on]; if (s.every(Boolean) || isDemo.value || (s[0] && s[2])) return null;
  return <Card><h2>Set up Aranea</h2><div class="lines">{step(s[0], 'Bank payments', 'Import a CSV from George', 'Import', add.bank)}{step(s[1], 'Things outside the bank', 'Conseq bonds, a laptop, a bike', 'Add', add.menu)}{step(s[2], 'Phone, laptop and Trading 212', 'Connect your private GitHub storage', 'Connect', () => go('accounts'))}</div></Card>;
}
const Portfolio = () => { const m = money.value, pos = m.sources.filter(s => s.now > 0); if (!m.sources.length) return null; const total = pos.reduce((a, s) => a + s.now, 0) || 1;
  return <Card cls={wide.value ? 'pad16' : ''}><Head t="Portfolio"><More on={() => go('invest')} /></Head><div class="parts" aria-hidden="true">{pos.map(s => <span key={s.id} style={{ flex: s.now, background: s.color }} />)}</div>
    <div class="lines">{m.sources.map(s => <button type="button" class="line tap" key={s.id} style="padding:6px 0;gap:10px" onClick={() => s.group === 'bank' ? showAccount(s.id) : go(s.group === 'thing' ? 'accounts' : 'invest')}><span class="sw" style={{ background: s.color }} /><span class="grow clip">{s.name}</span><span class="t12 mut">{Math.round(100 * Math.max(0, s.now) / total)}%</span><span class="b num right" style="min-width:88px">{fmt(s.now)}</span></button>)}</div></Card>; };
const Changed = () => { const m = money.value, ym = monthOf(m.now), before = monthEnd(addMonths(ym, -1)), from = before > m.start ? before : m.start; if (!m.hasMoney) return null; const { rows } = m.changes(from, m.now);
  return <Card><Head t={from === before ? `What changed in ${monthName(ym)}` : `What changed since ${shortDay(from)}`}><More on={() => go('recap')}>Recap</More></Head><div class="lines">{rows.length ? rows.map(r => <Line key={r.name} a={r.name} sub={r.note} b={fmt(r.amt, 'CZK', { sign: true })} on={r.go ? () => go(r.go!) : undefined} />) : <div class="line mut">Nothing yet</div>}</div></Card>; };
const Coming = () => { const m = money.value; return m.subs.length ? <Card><Head t="Coming up"><More on={() => { spendTab.value = 'sub'; go('spending'); }} /></Head><div class="lines">{m.subs.slice(0, 3).map(s => <Line key={s.key} a={s.name} sub={`${weekday(s.next)} ${shortDay(s.next)}`} {...amounts(s.amt, s.cur)} on={() => showSub(s)} />)}</div></Card> : null; };
export function Home() {
  const plus: [string, () => void] = [wide.value ? 'Add' : 'Add something', add.menu], m = money.value;
  if (!m.hasMoney) return <><Top s="home" plus={plus} /><Start />{isDemo.value ? null : <p class="t13 mut" style="padding:0 12px">Your net worth and its graph appear here after the first step.</p>}</>;
  if (wide.value) return <><Top s="home" plus={plus} /><Cols c={[[2, 480, <><NetWorth /><Cols c={[[1, 220, <Changed />], ...(m.subs.length ? [[1, 220, <Coming />] as [number, number, ComponentChildren]] : [])]} /></>], [1, 300, <><Start /><Todo /><Portfolio /><Freshness /></>]]} /></>;
  return <><Top s="home" plus={plus} /><NetWorth /><Start /><Todo /><Portfolio /><Changed /><Freshness /></>;
}

// ---- spending
const at = () => spendAt.value || monthOf(now.value);
const clear = () => { onlyCat.value = onlyDay.value = ''; };
const spendPick = () => ({ get: at, set: (p: string) => { spendAt.value = p === monthOf(now.value) ? '' : p; onlyDay.value = ''; }, first: money.value.firstTx ? monthOf(money.value.firstTx) : monthOf(money.value.now) });
const pickCat = (c: string) => { onlyCat.value = onlyCat.value === c ? '' : c; if (!wide.value && onlyCat.value) spendTab.value = 'tx'; };
const pickDay = (d: string) => { onlyDay.value = onlyDay.value === d ? '' : d; if (!wide.value && onlyDay.value) spendTab.value = 'tx'; };
function TxLine({ t }: { t: T }) { const s = t.orig ?? t, own = t.own; return <Line dim={own} a={<span class="row g8"><span class="sw" style={{ background: own || t.invest || t.income ? 'transparent' : colorOf(t.cat) }} /><span class="any">{t.name}</span></span>} sub={<span style="padding-left:18px">{t.cat}{t.docs.length ? ' · receipt' : ''}</span>} b={fmt(own ? Math.abs(s.amt) : s.amt, s.cur)} small={own || t.invest ? 'not counted' : s.cur === 'CZK' ? undefined : '≈ ' + fmt(Math.abs(t.czk))} on={() => showTx(t.id)} />; }
function Payments() {
  const m = money.value, p = m.period(at()), [find, setFind] = useState(''), w = find.trim().toLowerCase(), [n, setN] = useState(60);
  const list = (w ? m.txs.filter(t => `${t.name} ${t.cat} ${t.note}`.toLowerCase().includes(w)) : p.now.list).filter(t => (!onlyCat.value || t.cat === onlyCat.value) && (!onlyDay.value || w || t.date === onlyDay.value)), rows: ComponentChildren[] = [], sums = new Map<string, number>(); list.forEach(t => sums.set(t.date, (sums.get(t.date) ?? 0) + t.spend)); let last = '';
  for (const t of list.slice(0, n)) { if (t.date !== last) { last = t.date; const s = sums.get(last)!; rows.push(<div class="dayhead" key={last}><span>{weekday(last)} {shortDay(last)}</span>{s > 0.5 ? <span class="num">{fmt(-s)}</span> : null}</div>); } rows.push(<TxLine key={t.id} t={t} />); }
  const chip = (l: string, off: () => void) => <button type="button" class="chip row g8" onClick={off}>{l}<Icon n="x" z={14} /></button>;
  return <Card cls={wide.value ? 'pad16' : ''}>{wide.value ? <h2>Payments</h2> : null}<input class="in" type="search" aria-label="Find a payment" placeholder="Find in all payments" value={find} onInput={e => { setFind(e.currentTarget.value); setN(60); }} />{onlyCat.value || onlyDay.value ? <div class="row wrap g6">{onlyCat.value ? chip(`${onlyCat.value} only`, () => { onlyCat.value = ''; }) : null}{onlyDay.value && !w ? chip(`${shortDay(onlyDay.value)} only`, () => { onlyDay.value = ''; }) : null}</div> : null}
    <div>{rows}{list.length ? null : <div class="line mut">{w ? 'Nothing called that' : 'No payments here'}</div>}</div>{list.length > n ? <Btn on={() => setN(n + 200)}>Show more</Btn> : null}</Card>;
}
const box = () => wide.value ? 'pad16' : '';
/** The big number of a month or a year, with what it means underneath. */
function Spent() {
  const m = money.value, v = at(), p = m.period(v), q = p.now, y = v.length === 4, pc = y ? null : m.pace(v), d = pc?.usual && pc.real.length ? pc.real.at(-1)! - pc.usual[pc.real.length - 1] : null, old = y && p.before ? p.before.spent : null;
  const say = p.empty ? (p.open ? 'Nothing imported for this month yet' : 'No payments here') : d !== null ? (Math.abs(d) < Math.max(200, pc!.usual!.at(-1)! * 0.05) ? 'About as much as usual' : `${fmt(Math.abs(d))} ${d > 0 ? 'more' : 'less'} than usual${p.open ? ` by ${shortDay(p.to)}` : ''}`) : old !== null ? `${fmt(Math.abs(q.spent - old))} ${q.spent > old ? 'more' : 'less'} than in ${p.prev}${p.open ? ' by this day' : ''}` : y && m.firstTx && p.from > p.first ? `Your payments start on ${shortDay(m.firstTx)}` : '';
  return <Card cls="pad16"><div class="col g2"><span class="t13 mut">Spent in {titleOf(v)}{p.open ? ' so far' : ''}</span><span class={wide.value ? 'big' : 'big sm'}><Roll v={q.spent} /></span>{say ? <span class="t13">{say}</span> : null}</div>
    {y ? <><YearBars y={v} on={x => spendPick().set(x)} h={wide.value ? 180 : 132} /><div class="tiles">{p.avg ? <Tile a="A month, on average" b={fmt(p.avg)} /> : null}<Tile a="Came in" b={fmt(q.income)} /></div></> : <><Pace ym={v} h={wide.value ? 130 : 96} />{q.income > 0.5 ? <span class="t13 mut">{fmt(q.income)} came in</span> : null}</>}</Card>;
}
function Where() {
  const v = at(), q = money.value.period(v).now; if (!q.cats.length) return null; const d = <Donut cats={q.cats} on={pickCat} picked={onlyCat.value} label={v.length === 4 ? 'All of ' + v : 'All together'} z={wide.value ? 184 : 190} />;
  return <Card cls={box()}><h2>Where it went</h2>{d}<CatList cats={q.cats} on={pickCat} picked={onlyCat.value} /></Card>;
}
function Days() { const v = at(); return v.length === 4 ? <Card cls={box()}><h2>Every day of {v}</h2><YearDays y={v} on={x => spendPick().set(x)} /></Card> : <Card cls={box()}><h2>Day by day</h2><MonthDays ym={v} picked={onlyDay.value} on={pickDay} /></Card>; }
function Shops() { const q = money.value.period(at()).now; return q.shops.length ? <Card cls={box()}><h2>Most spent at</h2><div class="lines">{q.shops.slice(0, 5).map(s => <Line key={s.name} a={s.name} sub={s.n === 1 ? 'once' : `${s.n} times`} b={fmt(s.amt)} />)}</div></Card> : null; }
const Subs = () => { const m = money.value; return <Card cls={wide.value ? 'pad16' : ''}>{wide.value ? <Head t="Subscriptions"><More on={add.sub}>Add</More></Head> : null}<div class="lines">{m.subs.map(s => <Line key={s.key} a={s.name} sub={`Next: ${weekday(s.next)} ${shortDay(s.next)}${s.every === 'year' ? ', once a year' : ''}`} {...amounts(s.amt, s.cur)} on={() => showSub(s)} />)}{m.subs.length ? <div class="line t13 mut"><span>{fmt(m.subMonth)} a month</span><span>{fmt(m.subYear)} a year</span></div> : <div class="line mut">Payments that repeat show up here by themselves after about three months of data.</div>}</div>{wide.value ? null : <Btn on={add.sub}><Icon n="plus" z={16} />Add a subscription</Btn>}</Card>; };
const Need = () => { const l = money.value.uncategorised; return l.length ? <button type="button" class="note tap" onClick={() => showTx(l[0].id)}><span>{l.length} payment{l.length === 1 ? ' has' : 's have'} no category</span><span class="row g4 b">Sort {l.length === 1 ? 'it' : 'them'}<Icon n="fwd" z={14} /></span></button> : null; };
export function Spending() {
  const m = money.value, plus: [string, () => void] = ['Add a purchase', add.purchase], y = at().length === 4;
  if (!m.txs.length) return <><Top s="spending" plus={plus} /><Empty t="Your payments show up here after you import a CSV from George. Categories fill in by themselves."><Btn solid on={add.bank}>Import George CSV</Btn></Empty></>;
  if (wide.value) return <><Top s="spending" plus={plus}><PeriodBar p={spendPick()} /></Top><Need /><Cols c={y ? [[2, 420, <><Spent /><Days /></>], [1, 280, <><Where /><Shops /></>]] : [[1, 300, <><Spent /><Days /></>], [1, 270, <><Where /><Subs /></>], [1.2, 320, <Payments />]]} />{y ? <Payments /> : null}</>;
  const tab = spendTab.value;
  return <><Top s="spending" plus={plus} /><PeriodBar p={spendPick()} /><Seg label="Show" items={[['all', 'Overview'], ['tx', 'Payments'], ['sub', 'Subscriptions']]} value={tab} on={k => { spendTab.value = k; if (k !== 'tx') clear(); }} />
    <div class="col g12 fade" key={tab}>{tab === 'tx' ? <><Need /><Payments /></> : tab === 'sub' ? <Subs /> : <><Spent /><Need /><Where /><Days /><Shops /></>}</div></>;
}

// ---- investments
const RN: Record<Risk, string> = { low: 'Low risk', medium: 'Medium risk', high: 'High risk' };
export function Investments() {
  const m = money.value, [by, setBy] = useState<'acc' | 'risk'>('acc'), plus: [string, () => void] = ['Add an investment', add.invest], cost = m.investNow - m.gain;
  const things = m.things.length ? <Card cls={wide.value ? 'pad16' : ''}><Head t="Things I own"><More on={add.thing}>Add</More></Head><div class="lines">{m.things.map(t => <Line key={t.id} a={t.v.name} sub={'Since ' + shortMonth(monthOf(t.v.date))} {...amounts(t.v.amt, t.v.cur)} on={() => showThing(t.id)} />)}</div></Card> : null;
  if (!m.holds.length) return <><Top s="invest" plus={plus} /><Empty t="Trading 212 fills in by itself once it's connected. Anything else, like Conseq bonds, you can add here."><div class="row wrap g8"><Btn solid on={add.invest}>Add an investment</Btn><Btn on={() => go('accounts')}>Connect Trading 212</Btn></div></Empty>{things}</>;
  if (wide.value) { const box = (a: string, v: number, sign = false) => <Card cls="pad16"><span class="t13 mut">{a}</span><span class="fig"><Roll v={v} sign={sign} /></span></Card>;
    return <><Top s="invest" plus={plus} /><Cols c={[[1, 160, box('Worth now', m.investNow)], ...(m.gainKnown ? [[1, 160, box('You put in', cost)], [1, 160, box('Gain', m.gain, true)]] as [number, number, ComponentChildren][] : [])]} />
      <Card cls="pad16"><div style="overflow-x:auto"><table><thead><tr>{['Holding', 'Where', 'Risk', 'Own currency', 'In crowns', 'Gain'].map(h => <th scope="col" key={h}>{h}</th>)}</tr></thead><tbody>{m.holds.map(h => <tr key={h.id} tabIndex={0} onClick={() => showHold(h)} onKeyDown={e => { if (e.key === 'Enter') showHold(h); }}><th scope="row">{h.name}</th><td>{h.where}</td><td>{h.risk ? h.risk[0].toUpperCase() + h.risk.slice(1) : 'Not set'}</td><td>{h.cur === 'CZK' ? '' : fmt(h.value, h.cur)}</td><td>{fmt(h.czk)}</td><td>{h.gain === undefined ? '' : fmt(h.gain, 'CZK', { sign: true })}</td></tr>)}</tbody></table></div></Card>{things}</>; }
  const groups = new Map<string, HoldRow[]>(); for (const h of m.holds) { const k = by === 'acc' ? h.where : h.risk ? RN[h.risk] : 'Risk not set'; groups.set(k, [...groups.get(k) ?? [], h]); }
  const order = by === 'risk' ? ['High risk', 'Medium risk', 'Low risk', 'Risk not set'].filter(k => groups.has(k)) : [...groups.keys()], note = (k: string, l: HoldRow[]) => { const d = by === 'acc' && !l[0].typed ? m.snapDate(l[0].whereId) : undefined; return d ? `${k}, ${d === m.now ? 'updated today' : 'updated ' + shortDay(d)}` : by === 'risk' ? `${k}, ${Math.round(100 * l.reduce((a, h) => a + h.czk, 0) / (m.investNow || 1))}%` : k; };
  return <><Top s="invest" plus={plus} /><Card><div class="row sb base"><span class="fig"><Roll v={m.investNow} /></span>{m.gainKnown ? <span class="t13 b num">{fmt(m.gain, 'CZK', { sign: true })} gain</span> : null}</div>{m.gainKnown ? <span class="t13 mut">You put in {fmt(cost)}</span> : null}</Card>
    <Card><Seg label="Group" items={[['acc', 'By account'], ['risk', 'By risk']]} value={by} on={setBy} /><div class="col g8 fade" key={by}>{order.map(k => { const l = groups.get(k)!; return <section key={k}><div class="row sb t13 mut" style="padding:8px 0 4px"><span>{note(k, l)}</span><span class="num">{fmt(l.reduce((a, h) => a + h.czk, 0))}</span></div>{l.map(h => <Line key={h.id} a={h.name} b={fmt(h.czk)} sub={h.gain !== undefined ? fmt(h.gain, 'CZK', { sign: true }) + ' gain' : h.cash ? 'waiting in the account' : undefined} small={h.cur === 'CZK' ? undefined : fmt(h.value, h.cur)} on={() => showHold(h)} />)}</section>; })}</div></Card>{things}</>;
}

// ---- plan
function ForecastCard() {
  const m = money.value, [spend, setSpend] = useState<number | null>(null), s = spend ?? m.spendPlan, f = m.forecast(s), top = Math.max(20000, Math.ceil(m.typical * 2 / 5000) * 5000);
  if (!m.banks.length) return <Card cls="pad16"><h2>Forecast</h2><p class="mut">The forecast counts your bank money, so it starts after the first George import.</p><Btn on={add.bank}>Import George CSV</Btn></Card>;
  return <Card cls={wide.value ? 'pad16' : ''}><h2>Forecast</h2><div class="col"><span class="fig">{f.broke ? 'Money runs out' : <Roll v={f.head} />}</span><span class="t13 mut">{f.sub}</span></div><Forecast past={f.past} next={f.next} cushion={m.cushion} h={wide.value ? 220 : 130} />
    <div class="row sb t12 mut"><span>{shortMonth(f.past[0]?.ym ?? monthOf(m.now))}</span><span>Solid: real, dotted: forecast</span><span>{shortMonth(f.next.at(-1)!.ym)}</span></div>
    <label class="col g4"><span class="row sb"><span>If I spend each month</span><span class="b num"><Roll v={s} /></span></span><input type="range" min="0" max={top} step="500" value={s} onInput={e => setSpend(+e.currentTarget.value)} onChange={e => void patch('settings', 'settings', { spend: +e.currentTarget.value })} /></label><span class="t13 mut">You usually spend about {fmt(m.typical)} a month</span>{f.warn ? <span class="t13 b">{f.warn}</span> : null}
    <div class="lines"><Line plain a="Cushion" b={m.cushion ? fmt(m.cushion) : 'Set'} on={add.cushion} />{m.incomes.map(i => <Line key={i.id} plain a={i.v.name[0].toUpperCase() + i.v.name.slice(1)} sub={`from ${shortDay(i.v.date)}${i.v.months > 1 ? `, ${i.v.months} months` : ''}`} {...amounts(i.v.amt, i.v.cur, { sign: true })} on={() => add.income(i.id)} />)}</div><Btn on={() => add.income()}><Icon n="plus" z={16} />Add expected income</Btn></Card>;
}
function Goals() {
  const m = money.value; return <Card cls={wide.value ? 'pad16' : ''}><Head t="Goals"><More on={() => add.goal()}>Add</More></Head><div class="lines">{m.goals.map(g => { const left = Math.max(0, g.v.target - g.v.saved), k = g.v.by ? Math.max(1, (+g.v.by.slice(0, 4) - +m.now.slice(0, 4)) * 12 + +g.v.by.slice(5) - +m.now.slice(5, 7)) : 0;
    return <button type="button" class="goal tap" key={g.id} onClick={() => add.goal(g.id)}><span class="row sb b full"><span>{g.v.name}</span><span class="num">{fmt(g.v.saved, g.v.cur)} of {fmt(g.v.target, g.v.cur)}</span></span><span class="track" aria-hidden="true"><span class="bar" style={{ width: Math.min(100, 100 * g.v.saved / g.v.target) + '%' }} /></span><span class="t12 mut">{!left ? 'Done' : k ? `By ${monthName(g.v.by!)}. ${fmt(left / k, g.v.cur)} a month gets you there` : `${fmt(left, g.v.cur)} to go`}</span></button>; })}
    {m.cushion ? <button type="button" class="goal tap" onClick={add.cushion}><span class="row sb b full"><span>Keep a cushion in the bank</span><span class="num">{fmt(m.cushion)}</span></span><span class="track" aria-hidden="true"><span class="bar" style={{ width: Math.max(0, Math.min(100, 100 * m.bankNow / m.cushion)) + '%' }} /></span><span class="t12 mut">You have {fmt(m.bankNow)} in the bank now</span></button> : null}{!m.goals.length && !m.cushion ? <div class="line mut">Nothing yet. Add something you're saving for.</div> : null}</div></Card>;
}
export const Plan = () => wide.value ? <><Top s="plan" /><Cols c={[[2, 480, <ForecastCard />], [1, 300, <><Goals /><Subs /></>]]} /></> : <><Top s="plan" /><ForecastCard /><Goals /></>;

// ---- more
export function MoreList() {
  const m = money.value, last = addMonths(monthOf(m.now), -1), row = (s: Screen, a: string, sub: string, n: 'recap' | 'docs' | 'accounts' | 'claude') => <button type="button" class="line tap" style="min-height:52px" onClick={() => go(s)}><Icon n={n} /><span class="grow col"><span class="t15 b">{a}</span><span class="t12 mut">{sub}</span></span><Icon n="fwd" z={16} /></button>;
  return <><Top s="more" back="home" /><Card><div class="lines">{row('recap', 'Recap', m.month(last).list.length ? `${monthName(last)} is ready, and every year` : 'Ready after your first full month', 'recap')}{row('docs', 'Documents', m.docs.length ? `${m.docs.length} saved` : 'Receipts, invoices, taxes', 'docs')}{row('accounts', 'Accounts and settings', m.todo.dataTo ? 'Bank data up to ' + shortDay(m.todo.dataTo) : 'Bank, Trading 212, sync', 'accounts')}{row('claude', 'Claude', m.settings.claude ? 'Can read your summary' : 'No access', 'claude')}<button type="button" class="line tap" style="min-height:52px" aria-pressed={hidden.value} onClick={() => toggleHidden()}><Icon n={hidden.value ? 'eyeoff' : 'eye'} /><span class="grow col"><span class="t15 b">{hidden.value ? 'Show amounts' : 'Hide amounts'}</span><span class="t12 mut">{canShake() ? 'Or shake the phone' : 'Every number turns into dots'}</span></span></button></div></Card></>;
}
const Page = ({ children }: { children: ComponentChildren }) => <div class="col" style={{ maxWidth: wide.value ? '720px' : '', gap: wide.value ? '16px' : '12px' }}>{children}</div>;
const recapPick = () => { const m = money.value, last = addMonths(monthOf(m.now), -1), first = monthOf(m.start); return { get: () => recapAt.value || (last < first ? monthOf(m.now) : last), set: (p: string) => { recapAt.value = p; }, first }; };
export function Recap() {
  const m = money.value, pick = recapPick(), v = pick.get(), y = v.length === 4, p = m.period(v), q = p.now, b = p.before, first = m.start > p.first ? m.start : addDays(p.first, -1), end = p.end < m.now ? p.end : m.now, c = m.changes(first, end), full = titleOf(v);
  const pc = y ? null : m.pace(v), usual = pc?.usual && pc.real.length ? pc.usual[pc.real.length - 1] : b?.spent ?? 0, k = usual > 0 && !p.empty ? q.spent / usual : 0, kind = !k ? full : k < 0.8 ? `${y ? 'A cheaper year' : 'A cheap month'}` : k > 1.25 ? `${y ? 'A pricier year' : 'An expensive month'}` : `A usual ${y ? 'year' : 'month'}`;
  const quiet = p.empty ? 0 : p.days - [...q.days.values()].filter(x => x > 0.5).length, dear = [...q.days].sort((a, z) => z[1] - a[1])[0], often = [...q.shops].filter(s => s.n > 1).sort((a, z) => z.n - a.n)[0], open = (s: 'spending' | 'invest') => { if (s === 'spending') { spendAt.value = v; spendTab.value = 'all'; clear(); } go(s); };
  const months = p.whole.map(x => ({ x, s: m.month(x).spent })).sort((a, z) => z.s - a.s);
  const head = <Card cls="pad16"><div class="col g4"><h2 class="t20">{kind}</h2><p class="mut">{p.empty ? 'No bank payments here.' : <>You spent {fmt(q.spent)}{q.income > 0.5 ? ` and ${fmt(q.income)} came in` : ''}{p.open ? ' so far' : ''}.</>}</p></div>
    <div class="ends" role="group" aria-label="Net worth"><div class="col"><span class="t12 mut">{shortDay(first)}</span><span class="t17 num">{fmt(m.netAt(first))}</span></div><Icon n="fwd" z={16} /><div class="col"><span class="t12 mut">{end === m.now ? 'Today' : shortDay(end)}</span><span class="t17 num">{fmt(m.netAt(end))}</span></div><div class="col right"><span class="t12 mut">Change</span><span class="t17 num"><Roll v={c.total} sign /></span></div></div>
    {c.rows.length ? <Flow rows={c.rows} on={open} /> : null}</Card>;
  const facts = p.empty ? null : <Card cls={box()}><h2>Worth knowing</h2><div class="tiles">{q.big ? <Tile a="Biggest payment" b={q.big.name} c={`${fmt(q.big.spend)}, ${shortDay(q.big.date)}`} on={() => showTx(q.big!.id)} /> : null}{often ? <Tile a="Paid most often" b={often.name} c={`${often.n} times, ${fmt(often.amt)}`} /> : null}
    {y ? months.length > 1 ? <><Tile a="Most expensive month" b={monthName(months[0].x)} c={fmt(months[0].s)} on={() => pick.set(months[0].x)} /><Tile a="Cheapest month" b={monthName(months.at(-1)!.x)} c={fmt(months.at(-1)!.s)} on={() => pick.set(months.at(-1)!.x)} /></> : null : dear ? <Tile a="Most expensive day" b={`${weekday(dear[0])} ${shortDay(dear[0])}`} c={fmt(dear[1])} /> : null}<Tile a="Days without spending" b={String(quiet)} c={`of ${p.days}`} />{p.avg ? <Tile a="A month, on average" b={fmt(p.avg)} c="spent" /> : null}</div></Card>;
  const cats = q.cats.length ? <Card cls={box()}><div class="col g2"><h2>Where it went</h2><span class="t12 mut">{b ? `Arrows compare with ${y ? p.prev : monthName(p.prev)}${p.open ? ', up to the same day' : ''}` : 'Share of all spending'}</span></div><CatList cats={q.cats} before={b?.cats} n={8} on={x => { spendAt.value = v; onlyDay.value = ''; onlyCat.value = x; spendTab.value = 'tx'; go('spending'); }} /></Card> : null;
  const bars = y ? <Card cls={box()}><h2>In and out, month by month</h2><YearBars y={v} both on={x => pick.set(x)} h={wide.value ? 180 : 132} /></Card> : null;
  if (!m.hasMoney) return <><Top s="recap" back="more" /><Empty t="Your first recap appears after you import a CSV from George or add an investment." /></>;
  return wide.value ? <><Top s="recap"><PeriodBar p={pick} /></Top><Cols c={[[1.2, 420, <>{head}{bars}</>], [1, 340, <>{facts}{cats}</>]]} /></> : <><Top s="recap" back="more" /><PeriodBar p={pick} /><div class="col g12 fade" key={v}>{head}{facts}{bars}{cats}</div></>;
}
export function Docs() {
  const m = money.value, kinds: DocKind[] = ['Receipts', 'Invoices', 'Taxes', 'Important'];
  return <><Top s="docs" back="more" plus={wide.value ? ['Add a document', () => add.doc()] : undefined} /><Page>{wide.value ? null : <Btn on={() => add.doc()}><Icon n="plus" z={16} />Add a document</Btn>}{m.docs.length ? <Card cls="pad16">{kinds.map(k => { const l = m.docs.filter(d => d.v.kind === k); return l.length ? <section key={k}><span class="t13 mut">{k}</span>{l.map(d => <Line key={d.id} a={d.v.name} sub={`${shortDay(d.v.date)}${d.v.until ? `, ${k === 'Important' ? 'valid' : 'warranty'} to ${shortMonth(monthOf(d.v.until))}` : ''}`} {...(d.v.amt ? amounts(d.v.amt, d.v.cur!, { date: d.v.date }) : {})} on={() => showDoc(d.id)} />)}</section> : null; })}</Card> : <Empty t="Receipts, invoices, warranties and tax papers. They're locked with the same key as your numbers." />}</Page></>;
}
export function Accounts() {
  const m = money.value, sn = m.brokers.map(b => m.snapDate(b.id)).filter(Boolean)[0], row = (a: string, sub: ComponentChildren, b: ComponentChildren) => <div class="line" style="padding:10px 0"><span class="col grow"><span class="b">{a}</span><span class="t12 mut">{sub}</span></span>{b}</div>;
  return <><Top s="accounts" back="more" /><Page><Card cls="pad16"><h2>Where the data comes from</h2><div class="lines">{row('Česká spořitelna', m.todo.age === null ? 'CSV from George, about once a week' : m.todo.age >= 7 ? `Last import ${ago(m.todo.lastImport, m.now)}, time for a new one` : 'Import again about once a week', <Btn solid={!m.banks.length} on={add.bank}>Import CSV</Btn>)}{m.banks.map(b => <Line key={b.id} plain a={b.v.name} sub={<>{b.v.dataTo ? `Payments up to ${shortDay(b.v.dataTo)}, imported ${ago(b.v.lastImport ?? b.v.dataTo, m.now)}` : 'Nothing imported yet'}<br />{b.v.anchor ? `Balance checked ${ago(checkedOn(b.v.anchor), m.now)}` : <span class="late">Balance never checked</span>}</>} b={fmt((m.sources.find(s => s.id === b.id)?.now ?? 0) / m.rate(b.v.cur), b.v.cur, { exact: true })} on={() => showAccount(b.id)} />)}
    {row('Trading 212', sn ? (daysBetween(sn, m.now) >= 3 ? <span class="late">Stopped updating. Check the daily update on GitHub</span> : 'Updates by itself, once a day') : syncing.value.on ? 'Waiting for the first daily update' : 'Needs the GitHub storage below', <span class="t13 mut">{sn ? cap(ago(sn, m.now)) : 'Not connected'}</span>)}{row('Other investments', m.invests.length ? `${m.invests.length} typed by you, oldest value from ${ago(m.invests.map(i => i.v.values.map(v => v.date).sort().at(-1) ?? m.now).sort()[0], m.now).replace(/^on /, '')}` : 'Conseq bonds and others', <Btn on={add.invest}>Add</Btn>)}{row('Things I own', m.things.length ? `${m.things.length} typed by you` : 'Laptop, camera, bike', <Btn on={add.thing}>Add</Btn>)}{m.things.map(t => <Line key={t.id} plain a={t.v.name} {...amounts(t.v.amt, t.v.cur)} on={() => showThing(t.id)} />)}</div></Card>
    <SyncCard /><Security /><Card cls="pad16"><Head t="Exchange rates"><span class="t13 mut">{m.rateDate ? `From ${ago(m.rateDate, m.now).replace(/^on /, '')}` : 'rough values'}</span></Head><div class="lines">{(['EUR', 'USD', 'GBP', 'THB'] as const).map(c => <Line key={c} plain a={fmt(1, c, { open: true })} b={m.rate(c).toFixed(2) + ' Kč'} />)}</div>{ratesError.value ? <p class="t13 mut">{ratesError.value}. Using the last known ones.</p> : null}</Card></Page></>;
}
export function Claude() {
  const m = money.value, on = !!m.settings.claude, [see, setSee] = useState(false), line = (a: string, b: string) => <Line plain a={a} b={b} />;
  return <><Top s="claude" back="more" /><Page><Card cls="pad16"><p>Type <strong style="font-weight:600">/aranea</strong> in Claude to ask about your money. Claude reads a summary of totals and can't change anything here.</p><Btn solid={!on} disabled={!syncing.value.on && !on} on={() => void patch('settings', 'settings', { claude: !on })}>{on ? "Stop Claude's access" : 'Let Claude read the summary'}</Btn>
    <p class="t13 mut">{!syncing.value.on ? 'Connect your GitHub storage in Accounts first.' : on ? 'The summary updates with every sync. Stopping empties it, but older versions stay in the private GitHub history.' : "The summary isn't locked like the rest: it sits as readable text in your private GitHub storage, so Claude can open it."}</p></Card>
    <Card cls="pad16"><h2>What the summary holds</h2><div class="lines">{line('Net worth and its history', 'Included')}{line('Holdings and gains', 'Included')}{line('Spending by category', 'Included')}{line('Forecast and goals', 'Included')}{line('Single payments', 'Left out')}{line('Account numbers, documents', 'Left out')}</div><Btn on={() => setSee(!see)}>{see ? 'Hide the summary' : 'See the exact summary'}</Btn>{see && hidden.value ? <p class="t13 mut">Amounts are hidden. Show them first to see the summary.</p> : see ? <pre class="t12 mut" style="margin:0;overflow:auto;max-height:320px;user-select:text">{JSON.stringify(summary(m), null, 1)}</pre> : null}</Card></Page></>;
}
export const SCREENS: Record<Screen, () => ComponentChildren> = { home: () => <Home />, spending: () => <Spending />, invest: () => <Investments />, plan: () => <Plan />, more: () => <MoreList />, recap: () => <Recap />, docs: () => <Docs />, accounts: () => <Accounts />, claude: () => <Claude /> };
export { screen, NONE, addDays, shiftMonth };
