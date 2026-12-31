// Panels for adding and changing things.
import { useMemo, useRef, useState } from 'preact/hooks';
import type { DocKind, Kinds, Risk } from '../core/model.ts';
import { merge } from '../core/model.ts';
import { fmt } from '../core/money.ts';
import { addMonths, dayOf, monthEnd, monthOf, readDate, shortDay, today } from '../core/dates.ts';
import { guess, INTEREST, NONE, OWN, PENSION, PICKS, PICKS_IN, REFUND, SPEND } from '../core/categories.ts';
import { accountId, accountName, compareTxs, groupRows, joinTxs, KINDS as ACCOUNTS, matchAccount, readFile as readBank, sameAccount, stem, type Columns, type Field as Col, type Group, type Row } from '../core/george.ts';
import { compute, inKey, ruleKey, type HoldRow, type SubRow, type T } from '../core/compute.ts';
import { isDemo, money, newId, now, patch, readFile, recs, remove, save, saveFile, type Draft } from '../store/app.ts';
import { Amount, amounts, Btn, Chips, Danger, Field, Go, Icon, Line, readAmount, Seg, Text, Tick, typed } from './bits.tsx';
import { closeSheet, deeper, go, open, openSheet, say } from './nav.ts';
import { readTable, valuesOf, type Table } from '../core/values.ts';

const done = (m: string) => { closeSheet(); say(m); }, /** Also leaves the page of what was just deleted. */ gone = (m: string) => { closeSheet(true); say(m); };
const Day = ({ l, v, on }: { l: string; v: string; on: (s: string) => void }) => <Field l={l}><input class="in" type="date" value={v} onInput={e => on(e.currentTarget.value)} /></Field>;
const MAX = 10 * 1024 * 1024;
function FilePick({ f, on, t = 'Add a photo or file' }: { f: File | null; on: (f: File | null) => void; t?: string }) {
  const ref = useRef<HTMLInputElement>(null), [e, setE] = useState('');
  return <><Btn on={() => ref.current?.click()}><Icon n="docs" z={16} /><span class="clip">{f ? f.name : t}</span></Btn><input ref={ref} type="file" accept="image/*,application/pdf,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt" hidden onChange={x => { const q = x.currentTarget.files?.[0] ?? null; if (q && q.size > MAX) { setE('This file is over 10 MB. Try a smaller one.'); return; } setE(''); on(q); }} />{e ? <p class="t13 bad" role="alert">{e}</p> : null}</>;
}
const docFor = async (f: File | null, v: Omit<Kinds['doc'], 'file'>): Promise<Draft[]> => f ? [{ t: 'doc', id: newId('doc'), v: { ...v, file: await saveFile(f) } }] : [];

export const add = {
  menu: () => openSheet('Add', () => <div class="lines">{([['Import George CSV', money.value.todo.dataTo ? 'Data up to ' + shortDay(money.value.todo.dataTo) : 'Your bank payments', add.bank], ['Purchase', 'Paid in cash or another way', add.purchase], ['Thing I own', 'Laptop, camera, bike', add.thing], ['Investment', 'Anything outside Trading 212', () => add.invest()], ['Document', 'Receipt, invoice, tax paper', () => add.doc()], ['Goal', 'Something to save for', () => add.goal()], ['Expected income', 'A summer job, a scholarship', () => add.income()]] as const).map(([a, s, on]) => <button type="button" class="line tap" style="padding:12px 0" onClick={on}><span class="col"><span class="t15 b">{a}</span><span class="t13 mut">{s}</span></span><Icon n="fwd" z={16} /></button>)}</div>),
  purchase: () => openSheet('Add a purchase', () => <Purchase />), thing: () => openSheet('Add a thing I own', () => <Thing />), invest: (where?: string) => openSheet('Add an investment', () => <Invest where={typeof where === 'string' ? where : ''} />),
  doc: (v?: { tx?: T }) => openSheet('Add a document', () => <Doc tx={v?.tx} />), goal: (id?: string) => openSheet(id ? 'Change the goal' : 'Add a goal', () => <Goal id={id} />), income: (id?: string) => openSheet(id ? 'Expected income' : 'Add expected income', () => <Income id={id} />),
  sub: () => openSheet('Add a subscription', () => <Sub />), bank: () => openSheet('Import George CSV', () => <Import />), cushion: () => openSheet('Your cushion', () => <Cushion />),
};
function Purchase() {
  const [n, setN] = useState(''), [a, setA] = useState(''), [d, setD] = useState(now.value), [c, setC] = useState<string>(), [f, setF] = useState<File | null>(null), p = readAmount(a), cat = c ?? (n ? guess(n, -1) : undefined);
  return <><Text l="Name" v={n} on={setN} ph="What was it?" /><Amount v={a} on={setA} /><div class="col g6"><span class="t13 mut">Category</span><Chips cats items={SPEND} value={cat as any} on={setC} /></div><Day l="Date" v={d} on={setD} /><FilePick f={f} on={setF} t="Add a receipt" />
    <p class="t13 mut">For payments that aren't in George. It counts as spending and doesn't change your bank balance. Cash you took from an ATM is already counted when you take it out.</p>
    <Go t="Save" disabled={!n.trim() || !p || p.amt <= 0 || !d} on={async () => { const id = newId('tx'); await save([{ t: 'tx', id, v: { acc: '', date: d, amt: -p!.amt, cur: p!.cur, name: n.trim(), cat: cat ?? 'Other', src: 'typed' } }, ...await docFor(f, { name: n.trim() + ' receipt', kind: 'Receipts', date: d, tx: id, amt: p!.amt, cur: p!.cur })]); done('Purchase saved'); }} /></>;
}
function Thing() {
  const [n, setN] = useState(''), [a, setA] = useState(''), [d, setD] = useState(now.value), [f, setF] = useState<File | null>(null), p = readAmount(a);
  return <><Text l="Name" v={n} on={setN} ph="What is it?" /><Amount l="What it's worth" v={a} on={setA} /><Day l="Owned since" v={d} on={setD} /><FilePick f={f} on={setF} t="Add an invoice" /><Go t="Save" disabled={!n.trim() || !p || !d} on={async () => { const id = newId('thing'); await save([{ t: 'thing', id, v: { name: n.trim(), cur: p!.cur, amt: p!.amt, date: d } }, ...await docFor(f, { name: n.trim() + ' invoice', kind: 'Invoices', date: d, thing: id, amt: p!.amt, cur: p!.cur })]); done('Saved to things you own'); }} /></>;
}
export const RISK: [Risk, string][] = [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']];
function Invest({ where }: { where: string }) {
  const [n, setN] = useState(''), [w, setW] = useState(where), [a, setA] = useState(''), [c, setC] = useState(''), [r, setR] = useState<Risk>('medium'), p = readAmount(a), q = c.trim() ? readAmount(c) : null;
  const cost = q && p ? (q.cur === p.cur ? q.amt : money.value.czk(q.amt, q.cur) / money.value.rate(p.cur)) : undefined;
  return <><Text l="Name" v={n} on={setN} ph="Conseq bonds" /><Text l="Where it is (optional)" v={w} on={setW} ph="Conseq" /><Amount l="Worth now" v={a} on={setA} /><Amount l="You put in (optional)" v={c} on={setC} /><div class="col g6"><span class="t13 mut">Risk</span><Seg label="Risk" items={RISK} value={r} on={setR} /></div>
    <Go t="Save" disabled={!n.trim() || !p || (!!c.trim() && !q)} on={async () => { await save([{ t: 'invest', id: newId('invest'), v: { name: n.trim(), ...(w.trim() ? { where: w.trim() } : {}), cur: p!.cur, risk: r, ...(cost !== undefined ? { cost: Math.round(cost * 100) / 100 } : {}), values: [{ date: now.value, amt: p!.amt }] } }]); done('Investment saved'); }} /></>;
}
const KINDS: DocKind[] = ['Receipts', 'Invoices', 'Taxes', 'Important'];
function Doc({ tx }: { tx?: T }) {
  const [n, setN] = useState(tx ? tx.name + ' receipt' : ''), [k, setK] = useState<DocKind>(tx ? 'Receipts' : 'Invoices'), [d, setD] = useState(tx?.date ?? now.value), [u, setU] = useState(''), [f, setF] = useState<File | null>(null);
  return <><FilePick f={f} on={x => { setF(x); if (x && !n) setN(x.name.replace(/\.[^.]+$/, '')); }} /><Text l="Name" v={n} on={setN} ph="What is it?" /><Chips items={KINDS} value={k} on={setK} /><Day l="Date" v={d} on={setD} /><Day l="Warranty or valid until (optional)" v={u} on={setU} />
    <Go t="Save" busy="Locking the file" disabled={!n.trim() || !f || !d} on={async () => { await save(await docFor(f, { name: n.trim(), kind: k, date: d, ...(u ? { until: u } : {}), ...(tx ? { tx: tx.id, amt: Math.abs((tx.orig ?? tx).amt), cur: (tx.orig ?? tx).cur } : {}) })); done('Document saved'); }} /></>;
}
function Goal({ id }: { id?: string }) {
  const old = id ? recs.value.get(id)?.v as Kinds['goal'] : undefined, [n, setN] = useState(old?.name ?? ''), [a, setA] = useState(old ? typed(old.target, old.cur) : ''), [s, setS] = useState(old ? typed(old.saved, old.cur) : ''), [by, setBy] = useState(old?.by ?? ''), p = readAmount(a), q = s.trim() ? readAmount(s) : { amt: 0, cur: p?.cur ?? 'CZK' };
  return <><Text l="Name" v={n} on={setN} ph="What are you saving for?" /><Amount l="How much you need" v={a} on={setA} /><Amount l="Saved so far" v={s} on={setS} ph="0" /><Field l="By (optional)"><input class="in" type="month" value={by} onInput={e => setBy(e.currentTarget.value)} /></Field>
    <Go t="Save" disabled={!n.trim() || !p || p.amt <= 0 || !q} on={async () => { const saved = q!.cur === p!.cur ? q!.amt : money.value.czk(q!.amt, q!.cur) / money.value.rate(p!.cur); await save([{ t: 'goal', id: id ?? newId('goal'), v: { name: n.trim(), cur: p!.cur, target: p!.amt, saved: Math.round(saved * 100) / 100, ...(/^\d{4}-\d{2}$/.test(by) ? { by } : {}) } }]); done('Goal saved'); }} />{id ? <Danger t="Delete this goal" sure="Tap again to delete" on={async () => { await remove([id]); done('Goal deleted'); }} /> : null}</>;
}
function Income({ id }: { id?: string }) {
  const old = id ? recs.value.get(id)?.v as Kinds['income'] : undefined, [n, setN] = useState(old?.name ?? ''), [a, setA] = useState(old ? typed(old.amt, old.cur) : ''), [d, setD] = useState(old?.date ?? ''), [k, setK] = useState(String(old?.months ?? 1)), p = readAmount(a), m = Math.round(+k);
  return <><Text l="Name" v={n} on={setN} ph="the summer job" /><Amount l="Each time" v={a} on={setA} /><Day l="First payment" v={d} on={setD} /><Field l="How many months in a row"><input class="in" type="number" min="1" max="24" inputMode="numeric" value={k} onInput={e => setK(e.currentTarget.value)} /></Field><p class="t13 mut">Used only in the forecast. The real money appears when you import it.</p>
    <Go t="Save" disabled={!n.trim() || !p || p.amt <= 0 || !d || !(m >= 1 && m <= 24)} on={async () => { await save([{ t: 'income', id: id ?? newId('income'), v: { name: n.trim(), amt: p!.amt, cur: p!.cur, date: d, months: m } }]); done('Added to the forecast'); }} />{id ? <Danger t="Delete" sure="Tap again to delete" on={async () => { await remove([id]); done('Deleted'); }} /> : null}</>;
}
function Sub() {
  const [n, setN] = useState(''), [a, setA] = useState(''), [e, setE] = useState<'month' | 'year'>('month'), [d, setD] = useState(now.value), p = readAmount(a);
  return <><Text l="Name" v={n} on={setN} ph="Cloud storage" /><Amount v={a} on={setA} /><Seg label="How often" items={[['month', 'Every month'], ['year', 'Once a year']]} value={e} on={setE} /><Day l="Next payment" v={d} on={setD} /><Go t="Save" disabled={!n.trim() || !p || p.amt <= 0 || !d} on={async () => { await save([{ t: 'sub', id: newId('sub'), v: { name: n.trim(), amt: p!.amt, cur: p!.cur, every: e, next: d } }]); done('Subscription saved'); }} /></>;
}
function Cushion() { const m = money.value, [a, setA] = useState(m.cushion ? typed(m.cushion, 'CZK') : ''), p = readAmount(a); return <><p>The amount you never want your bank money to fall under. The forecast warns you before it does.</p><Amount v={a} on={setA} ph="50 000" /><Go t="Save" disabled={!p || p.amt < 0} on={async () => { await patch('settings', 'settings', { cushion: Math.round(m.czk(p!.amt, p!.cur)) }); done('Cushion saved'); }} /></>; }

// ---- details
export const showTx = (id: string) => deeper(money.value.txs.find(t => t.id === id)?.name ?? 'Payment', () => <Tx id={id} />);
function Tx({ id }: { id: string }) {
  const m = money.value, t = m.txs.find(x => x.id === id); const [every, setEvery] = useState(true); if (!t) return null;
  const s = t.orig ?? t, acc = m.accounts.find(a => a.id === t.acc)?.v.name ?? 'Cash or other', all = m.txs.filter(x => x.key === t.key).length, byAcc = t.own && !!t.partner, key = byAcc ? ruleKey(t.partner) : t.amt > 0 ? inKey(t.key) : t.key, same = m.txs.filter(x => (byAcc ? x.partner && ruleKey(x.partner) === key : x.key === t.key && x.amt > 0 === t.amt > 0) && x.id !== t.id && !(recs.value.get(x.id)!.v as Kinds['tx']).cat).length, conv = s.cur === 'CZK' ? '' : '≈ ' + fmt(Math.abs(t.czk));
  const pick = async (cat: string) => { const tx = recs.value.get(id)!.v as Kinds['tx']; if (every && !(byAcc && (cat === INTEREST || cat === REFUND)) /* one payment of interest doesn't make every transfer interest */ && (cat !== OWN || byAcc) && (!t.own || byAcc)) { const { cat: _, ...rest } = tx; await save([{ t: 'rule', id: 'rule:' + key, v: { key, cat } }, ...(tx.cat ? [{ t: 'tx', id, v: rest } as Draft] : [])]); } else await patch('tx', id, { cat }); say(`${t.name} is ${cat}`); };
  return <><div class="row sb base"><span class="fig">{fmt(s.amt, s.cur, { exact: true })}</span><span class="mut num">{conv}</span></div>
    <div class="lines"><Line plain a="Date" b={shortDay(t.date)} /><Line plain a="Account" b={acc} on={t.acc ? () => open(t.acc) : undefined} />{all > 1 ? <Line plain a={`Everything with ${t.name}`} b={`${all} payments`} on={() => open('who:' + t.key)} /> : null}<Line plain a="Category" b={t.cat} />{t.cat === PENSION ? <Line plain a="Counted as" b="Pension savings, not spending" /> : null}{t.note ? <Line plain a="Note" b={<span class="any" style="white-space:normal">{t.note}</span>} /> : null}</div>
    <div class="col g8"><span class="b">{t.cat === NONE ? 'Which category fits?' : 'Change the category'}</span><Chips cats items={t.amt > 0 ? PICKS_IN : PICKS} value={t.cat as any} on={c => void pick(c)} />{t.typed ? null : <label class="row g8 t13 mut" style="min-height:32px"><input type="checkbox" checked={every} onChange={e => setEvery(e.currentTarget.checked)} style="width:18px;height:18px;accent-color:#ECEEF1" />Remember for {byAcc ? 'transfers with this account' : t.amt > 0 ? `money from ${t.name}` : t.name}{same ? ` (${same} more)` : ''}</label>}</div>
    {t.docs.map(d => { const v = recs.value.get(d)?.v as Kinds['doc']; return <button type="button" class="note tap" key={d} onClick={() => showDoc(d)}><span class="row g8 b"><Icon n="docs" />{v.name}</span><span class="t12 mut">{shortDay(v.date)}</span></button>; })}
    <Btn on={() => add.doc({ tx: t })}><Icon n="docs" z={16} />Attach a receipt</Btn>{t.typed ? <Danger t="Delete this purchase" sure="Tap again to delete" on={async () => { await remove([id]); done('Purchase deleted'); }} /> : null}</>;
}
export const showDoc = (id: string) => deeper((recs.value.get(id)?.v as Kinds['doc']).name, () => <DocView id={id} />);
function DocView({ id }: { id: string }) {
  const v = recs.value.get(id)?.v as Kinds['doc']; const [url, setUrl] = useState(''), img = v.file?.type.startsWith('image/'), pay = money.value.txs.find(t => t.id === v.tx), thing = money.value.things.find(t => t.id === v.thing);
  const load = async () => { const b = await readFile(v.file!.id, v.file!.type); setUrl(URL.createObjectURL(b)); };
  return <><div class="lines"><Line plain a="Kind" b={v.kind} /><Line plain a="Date" b={shortDay(v.date)} />{v.until ? <Line plain a="Until" b={shortDay(v.until)} /> : null}{v.amt ? <Line plain a="Amount" {...amounts(v.amt, v.cur!, { date: v.date })} /> : null}{pay ? <Line plain a="For the payment" b={pay.name} on={() => showTx(pay.id)} /> : null}{thing ? <Line plain a="Belongs to" b={thing.v.name} on={() => showThing(thing.id)} /> : null}</div>
    {v.file ? url ? <>{img ? <img src={url} alt={v.name} style="width:100%;border-radius:9px" /> : null}<a class="btn" href={url} download={v.file.name}>Save a copy</a></> : <Go solid={false} t="Open the file" busy="Unlocking" on={load} /> : <p class="t13 mut">No file, only this note.</p>}
    <Danger t="Delete this document" sure="Tap again to delete" on={async () => { await remove([id]); done('Document deleted'); }} /></>;
}
/** The page of one holding. */
export const showHold = (h: HoldRow) => open('hold:' + h.id);
/** Changing an investment the person typed in. */
export const showChange = (id: string, file = false) => { const n = (recs.value.get(id)?.v as Kinds['invest']).name; if (file) openSheet('Its history from a file', () => <PastFile id={id} />); else openSheet(n, () => <Change id={id} />); };
function Change({ id }: { id: string }) {
  const inv = recs.value.get(id)?.v as Kinds['invest'] | undefined, has = inv ? [...inv.values].sort((a, b) => a.date < b.date ? 1 : -1)[0]?.amt ?? 0 : 0, [a, setA] = useState(''), [d, setD] = useState(now.value), [n, setN] = useState(inv?.name ?? ''), [w, setW] = useState(inv?.where ?? ''), [c, setC] = useState(inv?.cost === undefined ? '' : typed(inv.cost, inv.cur)), p = readAmount(a), q = c.trim() ? readAmount(c) : null; if (!inv) return null;
  const own = (x: { amt: number; cur: string }, day = now.value) => x.cur === inv.cur ? x.amt : Math.round(money.value.czk(x.amt, x.cur, day) / money.value.rate(inv.cur, day) * 100) / 100;
  return <><Amount l={d === now.value ? 'Worth today' : `Worth on ${shortDay(d)}`} v={a} on={setA} ph={typed(has, inv.cur)} /><Day l="Day" v={d} on={setD} /><Text l="Name" v={n} on={setN} /><Text l="Where it is (optional)" v={w} on={setW} ph="Conseq" /><Amount l="You put in (optional)" v={c} on={setC} />
    <Go t="Save" disabled={!n.trim() || !d || d > now.value || (!!a.trim() && !p) || (!!c.trim() && !q)} on={async () => { await patch('invest', id, { name: n.trim(), where: w.trim() || undefined, cost: q ? own(q) : undefined, ...(p ? { values: [...inv.values.filter(v => v.date !== d), { date: d, amt: own(p, d) }] } : {}) }); done(p ? 'Value saved' : 'Saved'); }} />
    <Btn on={() => deeper('Its history from a file', () => <PastFile id={id} />)}><Icon n="docs" z={16} />Add its history from a file</Btn>
    <Btn on={async () => { await patch('invest', id, { values: [...inv.values.filter(v => v.date < now.value), { date: now.value, amt: 0 }] }); gone('Moved to the past'); }}>I don't have this any more</Btn><Danger t="Delete it completely" sure="Tap again to delete it and its history" on={async () => { await remove([id]); gone('Investment deleted'); }} /></>;
}
/** Past values of something the app can't read by itself, from any exported table. */
function PastFile({ id }: { id: string }) {
  const v = recs.value.get(id)?.v as Kinds['invest'], ref = useRef<HTMLInputElement>(null), [e, setE] = useState(''), [t, setT] = useState<Table | null>(null), [col, setCol] = useState(0), [mode, setMode] = useState<'value' | 'add'>('value'), l = t ? valuesOf(t, col, mode === 'add') : []; if (!v) return null;
  return <><p class="mut">Any table with a date and an amount on each row works, saved as CSV. For example the overview from Conseq.</p>{e ? <p class="bad" role="alert">{e}</p> : null}<Btn solid={!t} on={() => ref.current?.click()}>{t ? 'Choose another file' : 'Choose the file'}</Btn>
    <input ref={ref} type="file" hidden accept=".csv,.txt,text/csv" onChange={async x => { const f = x.currentTarget.files?.[0]; x.currentTarget.value = ''; if (!f) return; const q = readTable(new Uint8Array(await f.arrayBuffer())); if (typeof q === 'string') { setE(q); setT(null); return; } setE(''); setT(q); setCol(q.amounts[0].i); }} />
    {t ? <>{t.amounts.length > 1 ? <Field l="Which column is the amount?"><select class="in" value={col} onChange={x => setCol(+x.currentTarget.value)}>{t.amounts.map(a => <option key={a.i} value={a.i}>{a.name} ({a.sample})</option>)}</select></Field> : null}<div class="col g6"><span class="t13 mut">What is each amount?</span><Seg label="What is each amount?" items={[['value', 'What it was worth'], ['add', 'A payment into it']]} value={mode} on={setMode} /></div>
      {l.length ? <div class="lines"><Line plain a={`First, ${shortDay(l[0].date)}`} b={fmt(l[0].amt, v.cur)} /><Line plain a={`Last, ${shortDay(l.at(-1)!.date)}`} b={fmt(l.at(-1)!.amt, v.cur)} /></div> : <p class="bad">No amounts in this column.</p>}{mode === 'add' ? <p class="t13 mut">Payments only show what you put in, not how the price moved.</p> : null}
      <Go t={`Add ${l.length} day${l.length === 1 ? '' : 's'}`} disabled={!l.length} on={async () => { const days = new Set(l.map(x => x.date)); await patch('invest', id, { values: [...v.values.filter(x => !days.has(x.date)), ...l.filter(x => x.date <= now.value)] }); done('History added'); }} /></> : null}</>;
}
/** Pension payments whose own account isn't imported. */
export function PensionInfo() {
  const p = money.value.pension; if (!p) return null;
  return <><p class="mut">Counted from the payments you sent there. Import the account's CSV from George to see its real value, and Aranea uses that instead.</p>{p.sent ? <div class="lines"><Line plain a="You sent" b={fmt(p.sent)} sub={p.month ? `about ${fmt(p.month)} a month` : undefined} /></div> : null}
    <Btn on={add.bank}>Import George CSV</Btn>{p.id ? <Danger t="Delete the value I typed" sure="Tap again to delete it" on={async () => { await remove([p.id!]); say('Deleted'); }} /> : null}</>;
}
export const showThing = (id: string) => deeper((recs.value.get(id)?.v as Kinds['thing']).name, () => <ThingView id={id} />);
function ThingView({ id }: { id: string }) {
  const v = recs.value.get(id)?.v as Kinds['thing']; const [a, setA] = useState(v ? typed(v.amt, v.cur) : ''), [end, setEnd] = useState(false), [d, setD] = useState(v?.gone ?? now.value), p = readAmount(a); if (!v) return null;
  return <><div class="lines"><Line plain a="Owned since" b={shortDay(v.date)} />{v.gone ? <Line plain a="Not yours since" b={shortDay(v.gone)} /> : null}{money.value.docs.filter(d => d.v.thing === id).map(d => <Line key={d.id} a={d.v.name} b={<Icon n="fwd" z={14} />} on={() => showDoc(d.id)} />)}</div><Amount l="What it's worth" v={a} on={setA} /><Go t="Save" disabled={!p} on={async () => { await patch('thing', id, { amt: p!.amt, cur: p!.cur }); done('Value updated'); }} />
    {v.gone ? <Btn on={async () => { await patch('thing', id, { gone: undefined }); done("It's back with your things"); }}>I have it again</Btn> : end ? <><Day l="Since when don't you have it?" v={d} on={setD} /><p class="t13 mut">Until that day it stays in your net worth and its graph.</p><Go t="Move it to the past" disabled={!d || d < v.date || d > now.value} on={async () => { await patch('thing', id, { gone: d }); done('Moved to the past'); }} /></> : <Btn on={() => setEnd(true)}>I don't own this any more</Btn>}
    <Danger t="Delete it completely" sure="Tap again to remove it from the past too" on={async () => { await remove([id]); done('Deleted'); }} /></>;
}
export const showSub = (s: SubRow) => openSheet(s.name, () => <><div class="row sb base"><span class="fig">{fmt(s.amt, s.cur)}</span><span class="mut">{s.every === 'month' ? 'every month' : 'once a year'}</span></div><div class="lines"><Line plain a="Next" b={shortDay(s.next)} />{s.found ? <Line plain a="Every payment so far" b={fmt(-money.value.txs.filter(t => t.key === s.key).reduce((a, t) => a + t.czk, 0))} on={() => open('who:' + s.key)} /> : null}</div>{s.found ? <><p class="t13 mut">Found in your payments, because it repeats.</p><Btn on={async () => { await save([{ t: 'sub', id: 'subhide:' + s.key, v: { key: s.key, name: s.name, amt: s.amt, cur: s.cur, every: s.every, next: s.next, hidden: true } }]); done('Hidden'); }}>This isn't a subscription</Btn></> : <Danger t="Delete" sure="Tap again to delete" on={async () => { await remove([s.id!]); done('Deleted'); }} />}</>);
export const showAccount = (id: string) => openSheet((recs.value.get(id)?.v as Kinds['account']).name, () => <Acc id={id} />);
function Acc({ id }: { id: string }) {
  const v = recs.value.get(id)?.v as Kinds['account'], m = money.value, src = m.sources.find(s => s.id === id), [n, setN] = useState(v?.name ?? ''), [num, setNum] = useState(v?.number ?? ''), [a, setA] = useState(''), p = a.trim() ? readAmount(a) : null; if (!v) return null;
  const count = m.txs.filter(t => t.acc === id).length, ids = m.txs.filter(t => t.acc === id).map(t => t.id);
  const has = Math.round((src?.now ?? 0) / m.rate(v.cur) * 100) / 100, off = p ? Math.round((p.amt - has) * 100) / 100 : 0;
  const keep = async (amt?: number) => { const last = v.dataTo ?? now.value; await patch('account', id, { name: n.trim() || v.name, number: num.trim() || undefined, ...(amt !== undefined ? { anchor: { date: last, amt, seen: m.txs.filter(t => t.acc === id && t.date === last).map(t => t.id), at: Date.now() } } : {}) }); done(amt !== undefined ? 'Balance checked' : 'Account saved'); };
  return <><div class="lines"><Line plain a="Aranea counts" b={fmt(has, v.cur, { exact: true })} sub={v.dataTo ? 'with payments up to ' + shortDay(v.dataTo) : ''} />{v.anchor ? <Line plain a="Balance last checked" b={shortDay(dayOf(new Date(v.anchor.at)))} /> : null}</div>
    <Amount l="Check it: what does George show?" v={a} on={setA} ph="4 600" />{p ? Math.abs(off) < 1 ? <p class="row g8"><Tick />It matches.</p> : <p>George has {fmt(Math.abs(off), v.cur, { exact: true })} {off > 0 ? 'more' : 'less'}. {v.dataTo && v.dataTo < now.value ? `Payments after ${shortDay(v.dataTo)} aren't here yet, so import a new file first. ` : ''}If you save it, Aranea counts from George's number.</p> : null}
    <Text l="Name" v={n} on={setN} /><Text l="Account number" v={num} on={setNum} ph="19-2000145399/0800" />
    {v.kind === 'bank' ? <label class="row g8 t13 mut" style="min-height:32px"><input type="checkbox" checked={m.penAcc.has(id)} onChange={e => void patch('account', id, { pension: e.currentTarget.checked })} style="width:18px;height:18px;accent-color:#ECEEF1" />This is pension savings, not money to spend</label> : null}
    <Go t={p ? 'Save the balance' : 'Save'} disabled={!n.trim() || (!!a.trim() && !p)} on={() => keep(p?.amt)} />
    <Danger t="Delete this account" sure={`Tap again to delete it with ${count} payments`} on={async () => { await remove([id, ...ids]); gone('Account deleted'); }} /></>;
}

// ---- payments without a category
export const showSort = () => openSheet('Sort payments', () => <Sort />);
function Sort() {
  const m = money.value, [open, setOpen] = useState<string>(''), [kept, setKept] = useState(false);
  const group = (l: T[]) => { const g = new Map<string, T[]>(); l.forEach(t => g.set(t.key, [...g.get(t.key) ?? [], t])); return [...g.values()]; }, list = group(m.uncategorised), later = group(m.forLater);
  const pick = async (l: T[], cat: string) => { await save([{ t: 'rule', id: 'rule:' + l[0].key, v: { key: l[0].key, cat } }]); setOpen(''); say(`${l[0].name} is ${cat}`); }, put = async (l: T[], on: boolean) => { await save(l.map(t => ({ t: 'tx', id: t.id, v: { ...(recs.value.get(t.id)!.v as Kinds['tx']), later: on || undefined } }) as Draft)); setOpen(''); };
  const now = open || list[0]?.[0].key, row = (l: T[], wait: boolean) => { const t = l[0], on = t.key === now, sum = l.reduce((s, x) => s + x.czk, 0); return <div class="line" style="display:block;padding:6px 0" key={t.key}><button type="button" class="row sb g12 full tap" style="min-height:40px" aria-expanded={on} onClick={() => setOpen(on ? '' : t.key)}><span class="col grow"><span class="b any">{t.name}</span><span class="t12 mut">{l.length > 1 ? `${l.length} payments, last on ${shortDay(t.date)}` : shortDay(t.date)}{t.note && t.note !== t.name ? `, ${t.note.slice(0, 60)}` : ''}</span></span><span class="b num nw">{fmt(sum)}</span></button>
    {on ? <div class="col g12 fade" style="padding:8px 0 10px"><Chips cats items={PICKS} on={c => void pick(l, c)} /><div class="row wrap g8"><Btn on={() => void put(l, !wait)}>{wait ? 'Back to the list' : 'Skip for later'}</Btn><Btn on={() => showTx(t.id)}>Details</Btn></div></div> : null}</div>; };
  return <>{list.length ? <p class="mut">Pick a category and it's remembered for that name.</p> : <p class="row g8"><Tick />{later.length ? 'Only the ones you skipped are left.' : 'Everything has a category.'}</p>}<div class="lines">{list.map(l => row(l, false))}</div>
    {later.length ? <><button type="button" class="note tap" aria-expanded={kept} onClick={() => setKept(!kept)}><span class="b">Skipped for later</span><span class="mut">{later.reduce((s, l) => s + l.length, 0)}</span></button>{kept || !list.length ? <div class="lines">{later.map(l => row(l, true))}</div> : null}</> : null}</>;
}

// ---- George import
type Got = { rows: { name: string; rows: Row[] }[]; skipped: number };
function Import() {
  const banks = money.value.banks, bankTx = [...recs.value.values()].filter(r => r.t === 'tx' && !r.del && ((r.v as Kinds['tx']).src === 'george' || banks.some(b => b.id === (r.v as Kinds['tx']).acc))).map(r => r.id);
  const ref = useRef<HTMLInputElement>(null), [e, setE] = useState(''), [got, setGot] = useState<Got | null>(null), [ask, setAsk] = useState<{ name: string; raw: Uint8Array; rest: { name: string; raw: Uint8Array }[]; done: Got; header: string[]; sample: string[][] } | null>(null);
  // files are read one after another, and only one with unknown columns stops to ask
  const take = (files: { name: string; raw: Uint8Array }[], done: Got, c?: Columns) => { const rows = [...done.rows]; let skipped = done.skipped;
    for (let i = 0; i < files.length; i++) { const f = files[i], q = readBank(f.raw, i ? undefined : c); if (q.ok) { rows.push({ name: f.name, rows: q.rows }); skipped += q.skipped; continue; }
      setE(files.length + rows.length > 1 ? `${f.name}: ${q.error}` : q.error); setAsk(q.header?.length ? { ...f, rest: files.slice(i + 1), done: { rows, skipped }, header: q.header, sample: q.sample ?? [] } : null); return; }
    setE(''); setAsk(null); setGot({ rows, skipped }); };
  if (got) return <Preview got={got} />;
  return <>{ask ? <Mapping header={ask.header} sample={ask.sample} error={e} on={c => take([{ name: ask.name, raw: ask.raw }, ...ask.rest], ask.done, c)} /> : <><ol style="margin:0;padding-left:20px;line-height:1.6"><li>In George on the web, open the account and its history.</li><li>Press the download arrow above the payments.</li><li>Choose CSV and the period. You can tick every field. The important ones are Název účtu, Číslo účtu, Datum zaúčtování, Protiúčet, Částka, Kategorie and ID transakce.</li><li>Do the same for each account. One file is one account.</li></ol>{e ? <p class="bad" role="alert">{e}</p> : null}<Btn solid on={() => ref.current?.click()}>Choose files</Btn><p class="t13 mut">Pick the files of all your accounts at once if you like. Periods you already have are fine, nothing gets added twice.</p>{banks.length ? <Danger t="Start over: remove everything from George" sure={`Tap again to remove ${banks.length} account${banks.length === 1 ? '' : 's'} and ${bankTx.length} payments`} on={async () => { await remove([...banks.map(b => b.id), ...bankTx]); say('Removed. You can import again'); }} /> : null}</>}
    <input ref={ref} type="file" multiple hidden accept=".csv,.json,.txt,text/csv,application/json,application/vnd.ms-excel" onChange={async x => { const l = [...x.currentTarget.files ?? []]; x.currentTarget.value = ''; if (l.length) take(await Promise.all(l.map(async f => ({ name: f.name, raw: new Uint8Array(await f.arrayBuffer()) }))), { rows: [], skipped: 0 }); }} /></>;
}
function Mapping({ header, sample, error, on }: { header: string[]; sample: string[][]; error: string; on: (c: Columns) => void }) {
  const [c, setC] = useState<Columns>({}), want: [Col, string][] = [['date', 'Date'], ['amt', 'Amount'], ['name', 'Who was paid'], ['partner', 'Their account (optional)'], ['note', 'Message (optional)']];
  return <><p>{error} Which column is which?</p>{want.map(([k, l]) => <Field key={k} l={l}><select class="in" value={c[k] ?? ''} onChange={e => { const v = e.currentTarget.value; setC({ ...c, [k]: v === '' ? undefined : +v }); }}><option value="">Not in the file</option>{header.map((h, i) => <option value={i}>{h || `Column ${i + 1}`}{sample[0]?.[i] ? ` (${sample[0][i].slice(0, 24)})` : ''}</option>)}</select></Field>)}<Btn solid disabled={c.date === undefined || c.amt === undefined} on={() => on(c)}>Continue</Btn></>;
}
interface Choice { pick: string; name: string; bal: string }
function Preview({ got }: { got: Got }) {
  const m = money.value, banks = m.banks, options = [...banks.map(b => [b.id, b.v.name]), ['new', 'A new account']], [groups] = useState<Group[]>(() => groupRows(got.rows)), saved0 = useMemo(() => [...recs.value.values()].filter(r => r.t === 'tx' && !r.del).map(r => ({ id: r.id, v: r.v as Kinds['tx'] })), []);
  const [ch, setCh] = useState<Choice[]>(() => groups.map(g => { const guess = accountName(g), name = groups.filter(x => accountName(x) === guess).length > 1 ? '' : guess; return { pick: matchAccount(g, banks, saved0) ?? (banks.length ? '' : 'new'), name, bal: '' }; }));
  const set = (i: number, c: Partial<Choice>) => setCh(ch.map((x, j) => j === i ? { ...x, ...c } : x));
  const plans = useMemo(() => { const at = Date.now(), saved = [...recs.value.values()].filter(r => r.t === 'tx' && !r.del).map(r => ({ id: r.id, v: r.v as Kinds['tx'] }));
    const list = groups.map((g, i) => { const c = ch[i], fresh = c.pick === 'new'; if (!c.pick || (fresh && !c.name.trim())) return null; const name = c.name.trim(), id = fresh ? accountId(g, name) : c.pick, old = recs.value.get(id)?.del ? undefined : recs.value.get(id)?.v as Kinds['account'] | undefined, all = joinTxs(g.files, id, at), dates = all.map(t => t.v.date).sort(), last = dates.at(-1)!;
      const v: Kinds['account'] = { name, kind: 'bank', cur: all[0].v.cur, ...old, lastImport: today(), dataTo: old?.dataTo && old.dataTo > last ? old.dataTo : last, file: stem(g.file) }; if (!v.number && g.own) v.number = g.own;
      return { id, v, all, first: dates[0], last, ...compareTxs(all, saved.filter(s => s.v.acc === id)), need: !old?.anchor }; });
    // what the app will make of them, with every account known, so transfers between them are recognised
    const test = new Map(recs.value), ok = list.filter(p => p !== null); merge(test, ok.flatMap(p => [{ t: 'account' as const, id: p.id, u: at, by: 'x', v: p.v }, ...[...p.add, ...p.fix].map(t => ({ t: 'tx' as const, id: t.id, u: at, by: 'x', v: t.v }))])); const c = compute(test, now.value), seen = new Map(c.txs.map(t => [t.id, t]));
    return list.map(p => p && { ...p, view: p.add.map(t => seen.get(t.id)!).filter(Boolean) }); }, [groups, ch.map(c => c.pick + '|' + c.name).join('\n')]);
  const picked = plans.map(p => p?.id), twice = picked.some((x, i) => x && picked.indexOf(x) !== i), bal = ch.map(c => c.bal.trim() ? readAmount(c.bal) : null), n = plans.reduce((s, p) => s + (p?.add.length ?? 0), 0), fixed = plans.reduce((s, p) => s + (p?.fix.length ?? 0), 0), ready = !twice && plans.every((p, i) => p && (!p.need || bal[i]));
  return <>{groups.length > 1 ? <p class="mut">{groups.length} files, one for each account.</p> : null}{groups.map((g, i) => { const c = ch[i], p = plans[i], known = banks.find(b => sameAccount(b.v.number, g.own)), opts = options, own = p?.view.filter(t => t.own).length ?? 0, none = p?.view.filter(t => t.cat === NONE).length ?? 0, look = p?.view.filter(t => !t.own).slice(0, 3) ?? [];
    return <section class="acc" key={i}><div class="col"><span class="t17">{known?.v.name ?? (c.pick && c.pick !== 'new' ? banks.find(b => b.id === c.pick)!.v.name : c.name || 'Which account is this?')}</span><span class="t12 mut any">{g.file}{g.own ? ` · ${g.own}` : ''}</span></div>
      {known || opts.length === 1 && c.pick === 'new' ? null : <div class="row wrap g6">{opts.map(([k, l]) => <button type="button" key={k} class="chip" aria-pressed={c.pick === k} onClick={() => set(i, { pick: k })}>{l}</button>)}</div>}
      {c.pick === 'new' ? <><Text l="Call it" v={c.name} on={name => set(i, { name })} ph="Main account" /><Chips items={ACCOUNTS as readonly string[]} value={c.name} on={name => set(i, { name })} /></> : null}
      {p ? <><div class="lines"><Line a="New payments" b={String(p.add.length)} sub={p.first === p.last ? shortDay(p.last) : `${shortDay(p.first)} to ${shortDay(p.last)}`} />{p.same ? <Line a="Already here, skipped" b={String(p.same)} sub={p.fix.length ? `${p.fix.length} get a better name or details` : undefined} /> : null}{own ? <Line a="Moved between your accounts" b={String(own)} sub="not counted as spending" /> : null}{none ? <Line a="No category yet" b={String(none)} sub="you can sort them later" /> : null}</div>
        {look.length ? <div class="note" style="display:block"><span class="t12 mut">Do these names look right?</span>{look.map(t => <div class="row sb g8" key={t.id}><span class="clip">{t.name}</span><span class="num nw">{fmt(t.amt, t.cur)}</span></div>)}</div> : null}
        {p.need ? <Amount l={`Balance on ${shortDay(p.last)}, after the last payment`} v={c.bal} on={b => set(i, { bal: b })} ph="4 600" /> : null}</> : null}</section>; })}
    {plans.some(p => p?.need) ? <p class="t13 mut">George leaves the balance out of the file. You type it once for each account, and Aranea counts it from then on.</p> : null}{got.skipped ? <p class="t13 mut">{got.skipped} row{got.skipped === 1 ? '' : 's'} without a date or amount left out.</p> : null}{twice ? <p class="bad" role="alert">Two files are set to the same account. If they really are, import them one after the other.</p> : null}
    <Go t={n ? `Add ${n} payment${n === 1 ? '' : 's'}` : fixed ? 'Update the details' : plans.every(Boolean) && plans.some(p => p?.need) ? 'Save the accounts' : plans.every(Boolean) ? 'Done, nothing new' : 'Add payments'} disabled={!ready} on={async () => { const at = Date.now();
      await save(plans.flatMap((p, i): Draft[] => { const v = { ...p!.v }; if (p!.need) v.anchor = { date: p!.last, amt: bal[i]!.amt, seen: p!.all.filter(t => t.v.date === p!.last).map(t => p!.ids.get(t.id) ?? t.id), at }; return [{ t: 'account', id: p!.id, v }, ...[...p!.add, ...p!.fix].map(t => ({ t: 'tx' as const, id: t.id, v: t.v }))]; })); done(n ? `${n} payment${n === 1 ? '' : 's'} added` : 'George is up to date'); }} /></>;
}
export { go, isDemo, addMonths, monthEnd, monthOf, readDate };
