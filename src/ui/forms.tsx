// Panels for adding and changing things.
import { useMemo, useRef, useState } from 'preact/hooks';
import type { DocKind, Kinds, Risk } from '../core/model.ts';
import { merge } from '../core/model.ts';
import { fmt } from '../core/money.ts';
import { addMonths, monthEnd, monthOf, readDate, shortDay, today } from '../core/dates.ts';
import { guess, NONE, OWN, PICKS, SPEND } from '../core/categories.ts';
import { readFile as readBank, sameAccount, toTxs, type Columns, type Field as Col, type Read } from '../core/george.ts';
import { compute, type HoldRow, type SubRow, type T } from '../core/compute.ts';
import { isDemo, money, newId, now, patch, readFile, recs, remove, save, saveFile, type Draft } from '../store/app.ts';
import { Amount, amounts, Btn, Chips, Danger, Field, Go, Icon, Line, readAmount, Seg, Text, typed } from './bits.tsx';
import { closeSheet, go, openSheet, say } from './nav.ts';

const done = (m: string) => { closeSheet(); say(m); };
const Day = ({ l, v, on }: { l: string; v: string; on: (s: string) => void }) => <Field l={l}><input class="in" type="date" value={v} onInput={e => on(e.currentTarget.value)} /></Field>;
const MAX = 10 * 1024 * 1024;
function FilePick({ f, on, t = 'Add a photo or file' }: { f: File | null; on: (f: File | null) => void; t?: string }) {
  const ref = useRef<HTMLInputElement>(null), [e, setE] = useState('');
  return <><Btn on={() => ref.current?.click()}><Icon n="docs" z={16} /><span class="clip">{f ? f.name : t}</span></Btn><input ref={ref} type="file" accept="image/*,application/pdf,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt" hidden onChange={x => { const q = x.currentTarget.files?.[0] ?? null; if (q && q.size > MAX) { setE('This file is over 10 MB. Try a smaller one.'); return; } setE(''); on(q); }} />{e ? <p class="t13 bad" role="alert">{e}</p> : null}</>;
}
const docFor = async (f: File | null, v: Omit<Kinds['doc'], 'file'>): Promise<Draft[]> => f ? [{ t: 'doc', id: newId('doc'), v: { ...v, file: await saveFile(f) } }] : [];

export const add = {
  menu: () => openSheet('Add', () => <div class="lines">{([['Import George CSV', money.value.todo.dataTo ? 'Data up to ' + shortDay(money.value.todo.dataTo) : 'Your bank payments', add.bank], ['Purchase', 'Paid in cash or another way', add.purchase], ['Thing I own', 'Laptop, camera, bike', add.thing], ['Investment', 'Anything outside Trading 212', add.invest], ['Document', 'Receipt, invoice, tax paper', () => add.doc()], ['Goal', 'Something to save for', () => add.goal()], ['Expected income', 'A summer job, a scholarship', () => add.income()]] as const).map(([a, s, on]) => <button type="button" class="line tap" style="padding:12px 0" onClick={on}><span class="col"><span class="t15 b">{a}</span><span class="t13 mut">{s}</span></span><Icon n="fwd" z={16} /></button>)}</div>),
  purchase: () => openSheet('Add a purchase', () => <Purchase />), thing: () => openSheet('Add a thing I own', () => <Thing />), invest: () => openSheet('Add an investment', () => <Invest />),
  doc: (v?: { tx?: T }) => openSheet('Add a document', () => <Doc tx={v?.tx} />), goal: (id?: string) => openSheet(id ? 'Change the goal' : 'Add a goal', () => <Goal id={id} />), income: (id?: string) => openSheet(id ? 'Expected income' : 'Add expected income', () => <Income id={id} />),
  sub: () => openSheet('Add a subscription', () => <Sub />), bank: () => openSheet('Import George CSV', () => <Import />), cushion: () => openSheet('Your cushion', () => <Cushion />),
};
function Purchase() {
  const [n, setN] = useState(''), [a, setA] = useState(''), [d, setD] = useState(now.value), [c, setC] = useState<string>(), [f, setF] = useState<File | null>(null), p = readAmount(a), cat = c ?? (n ? guess(n, -1) : undefined);
  return <><Text l="Name" v={n} on={setN} ph="What was it?" /><Amount v={a} on={setA} /><div class="col g6"><span class="t13 mut">Category</span><Chips items={SPEND} value={cat as any} on={setC} /></div><Day l="Date" v={d} on={setD} /><FilePick f={f} on={setF} t="Add a receipt" />
    <p class="t13 mut">For cash and other payments that aren't in George. It counts as spending and doesn't change your bank balance.</p>
    <Go t="Save" disabled={!n.trim() || !p || p.amt <= 0 || !d} on={async () => { const id = newId('tx'); await save([{ t: 'tx', id, v: { acc: '', date: d, amt: -p!.amt, cur: p!.cur, name: n.trim(), cat: cat ?? 'Other', src: 'typed' } }, ...await docFor(f, { name: n.trim() + ' receipt', kind: 'Receipts', date: d, tx: id, amt: p!.amt, cur: p!.cur })]); done('Purchase saved'); }} /></>;
}
function Thing() {
  const [n, setN] = useState(''), [a, setA] = useState(''), [d, setD] = useState(now.value), [f, setF] = useState<File | null>(null), p = readAmount(a);
  return <><Text l="Name" v={n} on={setN} ph="What is it?" /><Amount l="What it's worth" v={a} on={setA} /><Day l="Owned since" v={d} on={setD} /><FilePick f={f} on={setF} t="Add an invoice" /><Go t="Save" disabled={!n.trim() || !p || !d} on={async () => { const id = newId('thing'); await save([{ t: 'thing', id, v: { name: n.trim(), cur: p!.cur, amt: p!.amt, date: d } }, ...await docFor(f, { name: n.trim() + ' invoice', kind: 'Invoices', date: d, thing: id, amt: p!.amt, cur: p!.cur })]); done('Saved to things you own'); }} /></>;
}
const RISK: [Risk, string][] = [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']];
function Invest() {
  const [n, setN] = useState(''), [w, setW] = useState(''), [a, setA] = useState(''), [c, setC] = useState(''), [r, setR] = useState<Risk>('medium'), p = readAmount(a), q = c.trim() ? readAmount(c) : null;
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
export const showTx = (id: string) => openSheet(money.value.txs.find(t => t.id === id)?.name ?? 'Payment', () => <Tx id={id} />);
function Tx({ id }: { id: string }) {
  const m = money.value, t = m.txs.find(x => x.id === id); const [every, setEvery] = useState(true); if (!t) return null;
  const s = t.orig ?? t, acc = m.accounts.find(a => a.id === t.acc)?.v.name ?? 'Cash or other', same = m.txs.filter(x => x.key === t.key && x.id !== t.id && !(recs.value.get(x.id)!.v as Kinds['tx']).cat).length, conv = s.cur === 'CZK' ? '' : '≈ ' + fmt(Math.abs(t.czk));
  const pick = async (cat: string) => { const tx = recs.value.get(id)!.v as Kinds['tx']; if (every && cat !== OWN) { const { cat: _, ...rest } = tx; await save([{ t: 'rule', id: 'rule:' + t.key, v: { key: t.key, cat } }, ...(tx.cat ? [{ t: 'tx', id, v: rest } as Draft] : [])]); } else await patch('tx', id, { cat }); say(`${t.name} is ${cat}`); };
  return <><div class="row sb base"><span class="fig">{fmt(s.amt, s.cur, { exact: true })}</span><span class="mut num">{conv}</span></div>
    <div class="lines"><Line plain a="Date" b={shortDay(t.date)} /><Line plain a="Account" b={acc} /><Line plain a="Category" b={t.cat} />{t.note ? <Line plain a="Note" b={<span class="any" style="white-space:normal">{t.note}</span>} /> : null}</div>
    <div class="col g8"><span class="b">{t.cat === NONE ? 'Which category fits?' : 'Change the category'}</span><Chips items={t.amt > 0 ? [...PICKS, 'Income'] : PICKS} value={t.cat as any} on={c => void pick(c)} />{t.typed ? null : <label class="row g8 t13 mut" style="min-height:32px"><input type="checkbox" checked={every} onChange={e => setEvery(e.currentTarget.checked)} style="width:18px;height:18px;accent-color:#ECEEF1" />Remember for {t.name}{same ? ` (${same} more)` : ''}</label>}</div>
    {t.docs.map(d => { const v = recs.value.get(d)?.v as Kinds['doc']; return <button type="button" class="note tap" key={d} onClick={() => showDoc(d)}><span class="row g8 b"><Icon n="docs" />{v.name}</span><span class="t12 mut">{shortDay(v.date)}</span></button>; })}
    <Btn on={() => add.doc({ tx: t })}><Icon n="docs" z={16} />Attach a receipt</Btn>{t.typed ? <Danger t="Delete this purchase" sure="Tap again to delete" on={async () => { await remove([id]); done('Purchase deleted'); }} /> : null}</>;
}
export const showDoc = (id: string) => openSheet((recs.value.get(id)?.v as Kinds['doc']).name, () => <DocView id={id} />);
function DocView({ id }: { id: string }) {
  const v = recs.value.get(id)?.v as Kinds['doc']; const [url, setUrl] = useState(''), img = v.file?.type.startsWith('image/');
  const load = async () => { const b = await readFile(v.file!.id, v.file!.type); setUrl(URL.createObjectURL(b)); };
  return <><div class="lines"><Line plain a="Kind" b={v.kind} /><Line plain a="Date" b={shortDay(v.date)} />{v.until ? <Line plain a="Until" b={shortDay(v.until)} /> : null}{v.amt ? <Line plain a="Amount" {...amounts(v.amt, v.cur!, { date: v.date })} /> : null}</div>
    {v.file ? url ? <>{img ? <img src={url} alt={v.name} style="width:100%;border-radius:9px" /> : null}<a class="btn" href={url} download={v.file.name}>Save a copy</a></> : <Go solid={false} t="Open the file" busy="Unlocking" on={load} /> : <p class="t13 mut">No file, only this note.</p>}
    <Danger t="Delete this document" sure="Tap again to delete" on={async () => { await remove([id]); done('Document deleted'); }} /></>;
}
export const showHold = (h: HoldRow) => openSheet(h.name, () => <Hold h={h} />);
function Hold({ h }: { h: HoldRow }) {
  const inv = h.typed ? recs.value.get(h.id)?.v as Kinds['invest'] : undefined, [a, setA] = useState(''), p = readAmount(a), risk = inv ? inv.risk : money.value.holds.find(x => x.id === h.id)?.risk;
  return <><div class="row sb base"><span class="fig">{fmt(h.czk)}</span><span class="mut num">{h.cur === 'CZK' ? '' : fmt(h.value, h.cur)}</span></div>{h.gain !== undefined ? <p class="mut">{fmt(h.gain, 'CZK', { sign: true })} since you bought it</p> : null}
    <div class="col g6"><span class="t13 mut">Risk</span><Seg label="Risk" items={RISK} value={risk ?? ('' as Risk)} on={r => void (inv ? patch('invest', h.id, { risk: r }) : save([{ t: 'risk', id: 'risk:' + h.id, v: { risk: r } }]))} /></div>
    {inv ? <><Amount l="Worth today" v={a} on={setA} ph={typed(h.value, h.cur)} /><Go t="Update the value" disabled={!p} on={async () => { const amt = p!.cur === inv.cur ? p!.amt : Math.round(money.value.czk(p!.amt, p!.cur) / money.value.rate(inv.cur) * 100) / 100; await patch('invest', h.id, { values: [...inv.values.filter(v => v.date !== now.value), { date: now.value, amt }] }); done('Value updated'); }} /><Danger t="Delete this investment" sure="Tap again to delete it and its history" on={async () => { await remove([h.id]); done('Investment deleted'); }} /></> : <p class="t13 mut">Comes from Trading 212 once a day.</p>}</>;
}
export const showThing = (id: string) => openSheet((recs.value.get(id)?.v as Kinds['thing']).name, () => <ThingView id={id} />);
function ThingView({ id }: { id: string }) {
  const v = recs.value.get(id)?.v as Kinds['thing']; const [a, setA] = useState(v ? typed(v.amt, v.cur) : ''), p = readAmount(a); if (!v) return null;
  return <><div class="lines"><Line plain a="Owned since" b={shortDay(v.date)} />{money.value.docs.filter(d => d.v.thing === id).map(d => <Line key={d.id} a={d.v.name} b={<Icon n="fwd" z={14} />} on={() => showDoc(d.id)} />)}</div><Amount l="What it's worth" v={a} on={setA} /><Go t="Save" disabled={!p} on={async () => { await patch('thing', id, { amt: p!.amt, cur: p!.cur }); done('Value updated'); }} /><Danger t="I don't own this any more" sure="Tap again to remove it" on={async () => { await remove([id]); done('Removed'); }} /></>;
}
export const showSub = (s: SubRow) => openSheet(s.name, () => <><div class="row sb base"><span class="fig">{fmt(s.amt, s.cur)}</span><span class="mut">{s.every === 'month' ? 'every month' : 'once a year'}</span></div><div class="lines"><Line plain a="Next" b={shortDay(s.next)} /></div>{s.found ? <><p class="t13 mut">Found in your payments, because it repeats.</p><Btn on={async () => { await save([{ t: 'sub', id: 'subhide:' + s.key, v: { key: s.key, name: s.name, amt: s.amt, cur: s.cur, every: s.every, next: s.next, hidden: true } }]); done('Hidden'); }}>This isn't a subscription</Btn></> : <Danger t="Delete" sure="Tap again to delete" on={async () => { await remove([s.id!]); done('Deleted'); }} />}</>);
export const showAccount = (id: string) => openSheet((recs.value.get(id)?.v as Kinds['account']).name, () => <Acc id={id} />);
function Acc({ id }: { id: string }) {
  const v = recs.value.get(id)?.v as Kinds['account'], m = money.value, src = m.sources.find(s => s.id === id), [n, setN] = useState(v?.name ?? ''), [num, setNum] = useState(v?.number ?? ''), [a, setA] = useState(''), p = a.trim() ? readAmount(a) : null; if (!v) return null;
  const count = m.txs.filter(t => t.acc === id).length, ids = m.txs.filter(t => t.acc === id).map(t => t.id);
  return <><Text l="Name" v={n} on={setN} /><Text l="Account number" v={num} on={setNum} ph="19-2000145399/0800" /><div class="lines"><Line plain a="Aranea counts" b={fmt((src?.now ?? 0) / m.rate(v.cur), v.cur, { exact: true })} sub={v.dataTo ? 'with payments up to ' + shortDay(v.dataTo) : ''} /></div><Amount l="Different in George? Type what it shows" v={a} on={setA} ph="4 600" />
    <Go t="Save" disabled={!n.trim() || (!!a.trim() && !p)} on={async () => { const last = v.dataTo ?? now.value; await patch('account', id, { name: n.trim(), number: num.trim() || undefined, ...(p ? { anchor: { date: last, amt: p.amt, seen: m.txs.filter(t => t.acc === id && t.date === last).map(t => t.id), at: Date.now() } } : {}) }); done('Account saved'); }} />
    <Danger t="Delete this account" sure={`Tap again to delete it with ${count} payments`} on={async () => { await remove([id, ...ids]); done('Account deleted'); }} /></>;
}

// ---- George import
function Import() {
  const ref = useRef<HTMLInputElement>(null), [e, setE] = useState(''), [raw, setRaw] = useState<Uint8Array | null>(null), [r, setR] = useState<Read | null>(null), [ask, setAsk] = useState<{ header: string[]; sample: string[][] } | null>(null);
  const take = (b: Uint8Array, c?: Columns) => { const q = readBank(b, c); if (q.ok) { setR(q); setAsk(null); setE(''); return; } setE(q.error); setAsk(q.header?.length ? { header: q.header, sample: q.sample ?? [] } : null); };
  if (r) return <Preview r={r} />;
  return <>{ask && raw ? <Mapping {...ask} error={e} on={c => take(raw, c)} /> : <><ol style="margin:0;padding-left:20px;line-height:1.6"><li>In George on the web, open the account and its history.</li><li>Press the download arrow above the payments.</li><li>Choose CSV and the period. Keep every field checked.</li></ol>{e ? <p class="bad" role="alert">{e}</p> : null}<Btn solid on={() => ref.current?.click()}>Choose file</Btn><p class="t13 mut">One file for each account. Choosing a period you already have is fine, nothing gets added twice.</p></>}
    <input ref={ref} type="file" hidden accept=".csv,.json,.txt,text/csv,application/json,application/vnd.ms-excel" onChange={async x => { const f = x.currentTarget.files?.[0]; x.currentTarget.value = ''; if (!f) return; const b = new Uint8Array(await f.arrayBuffer()); setRaw(b); take(b); }} /></>;
}
function Mapping({ header, sample, error, on }: { header: string[]; sample: string[][]; error: string; on: (c: Columns) => void }) {
  const [c, setC] = useState<Columns>({}), want: [Col, string][] = [['date', 'Date'], ['amt', 'Amount'], ['name', 'Who was paid'], ['partner', 'Their account (optional)'], ['note', 'Message (optional)']];
  return <><p>{error} Which column is which?</p>{want.map(([k, l]) => <Field key={k} l={l}><select class="in" value={c[k] ?? ''} onChange={e => { const v = e.currentTarget.value; setC({ ...c, [k]: v === '' ? undefined : +v }); }}><option value="">Not in the file</option>{header.map((h, i) => <option value={i}>{h || `Column ${i + 1}`}{sample[0]?.[i] ? ` (${sample[0][i].slice(0, 24)})` : ''}</option>)}</select></Field>)}<Btn solid disabled={c.date === undefined || c.amt === undefined} on={() => on(c)}>Continue</Btn></>;
}
function Preview({ r }: { r: Read }) {
  const m = money.value, banks = m.banks, dates = r.rows.map(x => x.date).sort(), last = dates.at(-1)!, cur = r.rows[0].cur, known = banks.find(b => sameAccount(b.v.number, r.own));
  type Pick = string; const news: [Pick, string][] = [...banks.map(b => [b.id, b.v.name] as [string, string]), ...(!banks.some(b => b.v.role === 'main') ? [['new:main', 'Main'] as [string, string]] : []), ...(!banks.some(b => b.v.role === 'savings') ? [['new:savings', 'Savings'] as [string, string]] : [])];
  const [pick, setPick] = useState<Pick>(known?.id ?? (news.length === 1 ? news[0][0] : '')), fresh = pick.startsWith('new:'), acc = pick && !fresh ? banks.find(b => b.id === pick) : undefined, [a, setA] = useState(''), p = a.trim() ? readAmount(a) : null, need = !!pick && !acc?.v.anchor;
  const id = fresh ? 'acc:' + pick.slice(4) : pick;
  const plan = useMemo(() => { if (!pick) return null; const at = Date.now(), all = toTxs(r.rows, id, at), add = all.filter(t => !recs.value.has(t.id)), old = acc?.v; const v: Kinds['account'] = { name: pick === 'new:savings' ? 'Savings account' : 'Main account', kind: 'bank', cur, role: pick === 'new:savings' ? 'savings' : 'main', ...old, lastImport: today(), dataTo: old?.dataTo && old.dataTo > last ? old.dataTo : last }; if (!v.number && r.own) v.number = r.own;
    const test = new Map(recs.value); merge(test, [{ t: 'account', id, u: at, by: 'x', v }, ...add.map(t => ({ t: 'tx' as const, id: t.id, u: at, by: 'x', v: t.v }))]); const c = compute(test, now.value), ids = new Set(add.map(t => t.id)), mine = c.txs.filter(t => ids.has(t.id)); return { add, v, same: all.length - add.length, own: mine.filter(t => t.own).length, none: mine.filter(t => t.cat === NONE).length, all }; }, [pick]);
  const span = `${shortDay(dates[0])} to ${shortDay(last)}`;
  return <>{known ? null : <div class="col g6"><span class="t13 mut">Which account is this file from?</span><Seg label="Account" items={news} value={pick} on={setPick} /></div>}
    {plan ? <><div class="lines"><Line a="New payments" b={String(plan.add.length)} sub={span} /><Line a="Already here, skipped" b={String(plan.same)} /><Line a="Moved between your accounts" b={String(plan.own)} sub="not counted as spending" /><Line a="No category yet" b={String(plan.none)} sub="you can sort them later" />{r.skipped ? <Line a="Rows without a date or amount" b={String(r.skipped)} sub="left out" /> : null}</div>
      {need ? <><Amount l={`What did this account hold on ${shortDay(last)}, after its last payment?`} v={a} on={setA} ph="4 600" /><p class="t13 mut">George leaves the balance out of the file. You type it once, and Aranea counts it from then on.</p></> : null}</> : null}
    <Go t={!plan ? 'Add payments' : plan.add.length ? `Add ${plan.add.length} payment${plan.add.length === 1 ? '' : 's'}` : 'Done, nothing new'} disabled={!plan || (need && !p)} on={async () => { const v = { ...plan!.v }; if (need && p) v.anchor = { date: last, amt: p.amt, seen: plan!.all.filter(t => t.v.date === last).map(t => t.id), at: Date.now() };
      await save([{ t: 'account', id, v }, ...plan!.add.map(t => ({ t: 'tx' as const, id: t.id, v: t.v }))]); const k = plan!.add.length; done(k ? `${k} payment${k === 1 ? '' : 's'} added` : 'George is up to date'); }} /></>;
}
export { go, isDemo, addMonths, monthEnd, monthOf, readDate };
