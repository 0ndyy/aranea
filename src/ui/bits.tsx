import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import NumberFlow from 'number-flow';
import { ATM, colorOf, FRIENDS, GIFTS, INCOME, INTEREST, INVEST, NONE, OWN, PENSION, REFUND } from '../core/categories.ts';
import { CURRENCIES, fmt, MINUS, parseAmount, places } from '../core/money.ts';
import { money } from '../store/app.ts';
import { hidden } from './hide.ts';
import { closeSheet } from './nav.ts';
void NumberFlow;

const IC = { eye: 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12zM12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6z', eyeoff: 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12zM12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6zM4 4l16 16', home: 'M3 11l9-8 9 8v10h-6v-6H9v6H3z', spending: 'M3 6h18v12H3zM3 10h18M7 14.5h4', invest: 'M3 17l6-6 4 4 8-9M15 6h6v6', plan: 'M5 21V4h13l-3 4 3 4H5', plus: 'M12 5v14M5 12h14', more: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', docs: 'M6 3h8l5 5v13H6zM14 3v5h5', reports: 'M5 4h14v16H5zM9 16v-3M12 16V8M15 16v-5', back: 'M15 5l-7 7 7 7', x: 'M6 6l12 12M18 6L6 18', fwd: 'M9 5l7 7-7 7', accounts: 'M3 9l9-5 9 5zM5 9v9M10 9v9M14 9v9M19 9v9M3 20h18', claude: 'M4 5h16v11H9l-5 4z', recap: 'M4 6h16v15H4zM4 10h16M8 3v4M16 3v4' };
export type IconName = keyof typeof IC;
export const Icon = ({ n, z = 20 }: { n: IconName; z?: number }) => <svg aria-hidden="true" width={z} height={z} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d={IC[n]} /></svg>;
const CI: Record<string, string> = { Food: 'M5 3v6a3 3 0 0 0 6 0V3M8 3v18M18 21V3c-2.5 1.5-3.5 4.5-3.5 8v3H18', Shopping: 'M5 8h14l1 13H4zM9 8V7a3 3 0 0 1 6 0v1', Travel: 'M4 8h16v12H4zM9 8V5h6v3M9 8v12M15 8v12', Transport: 'M6 4h12v13H6zM6 11h12M9 17l-2 3M15 17l2 3M9.5 14h.01M14.5 14h.01', Home: IC.home,
  Fun: 'M3 7h18v3.5a1.5 1.5 0 0 0 0 3V17H3v-3.5a1.5 1.5 0 0 0 0-3zM14 7v2M14 11v2M14 15v2', [FRIENDS]: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.5a3.5 3.5 0 0 1 0 6.2M18 14.6c2.2.8 3.5 2.8 3.5 5.4', Subscriptions: 'M4 11a8 8 0 0 1 14-4.5L20 9M20 4v5h-5M20 13a8 8 0 0 1-14 4.5L4 15M4 20v-5h5', Clothes: 'M8 4L3 7.5 5.5 11 7 10v10h10V10l1.5 1L21 7.5 16 4a4 4 0 0 1-8 0z', Health: 'M9 4h6v5h5v6h-5v5H9v-5H4V9h5z', [ATM]: 'M3 7h18v10H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM6 12h.01M18 12h.01', [GIFTS]: 'M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7c-1-3-5-4.5-5-2s3 2 5 2c2 0 5 .5 5-2s-4-1-5 2z', Education: 'M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v14', Fees: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', Other: 'M5 12h.01M12 12h.01M19 12h.01',
  [OWN]: 'M4 8h15l-4-4M20 16H5l4 4', [INVEST]: 'M3 17l6-6 4 4 8-9M15 6h6v6', [PENSION]: 'M7 3h10M7 21h10M8 3c0 5 8 6 8 9s-8 4-8 9M16 3c0 5-8 6-8 9s8 4 8 9', [REFUND]: 'M8.5 5L4.5 9l4 4M4.5 9H14a5.5 5.5 0 0 1 0 11H9', [INTEREST]: 'M6 18L18 6M7.5 5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM16.5 14a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z', [INCOME]: 'M12 4v11M7 10.5l5 5 5-5M4 20h16', [NONE]: 'M9 9.5a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 18h.01' };
/** A category's sign on its own colour, the same everywhere. */
export const CatIcon = ({ c, z = 34 }: { c: string; z?: number }) => <span class="ci" aria-hidden="true" style={{ width: z + 'px', height: z + 'px', color: colorOf(c), background: `color-mix(in srgb, ${colorOf(c)} 15%, transparent)` }}><svg width={z * 0.53} height={z * 0.53} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d={CI[c] ?? CI.Other} /></svg></span>;
export const Tick = () => <svg aria-hidden="true" class="tick" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#DBB061" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
export const Logo = ({ h = 19 }: { h?: number }) => <svg role="img" aria-label="Aranea" height={h} width={h * 3318 / 740} viewBox="0 -10 3318 740" fill="#ECEEF1" style="display:block"><path d="M20 710L276 0H413L669 710H554L344 103L135 710ZM189 400Q344.500 510 500 400L534 495Q344.500 605 155 495ZM742 710V178H839L843 319L834 316Q845 244 878 211Q912 178 969 178H1020V273H969Q929 273 902 286Q875 299 862 326Q848 353 848 396V710ZM1277 722Q1194 722 1144 684Q1095 646 1095 577Q1095 508 1136 470Q1178 431 1265 414L1448 379Q1448 317 1419 286Q1390 256 1333 256Q1282 256 1253 278Q1224 301 1213 345L1104 338Q1119 258 1178 212Q1238 166 1333 166Q1441 166 1498 224Q1554 281 1554 385V592Q1554 611 1560 618Q1567 626 1582 626H1601V710Q1596 711 1585 712Q1574 713 1562 713Q1528 713 1504 702Q1479 691 1467 666Q1455 640 1455 597L1466 602Q1458 637 1432 664Q1405 691 1364 706Q1324 722 1277 722ZM1294 638Q1342 638 1376 620Q1410 601 1429 568Q1448 535 1448 493V459L1292 489Q1244 498 1224 518Q1205 537 1205 567Q1205 601 1228 620Q1252 638 1294 638ZM1685 710V178H1782L1786 320L1773 313Q1782 261 1807 229Q1832 197 1868 182Q1904 166 1946 166Q2006 166 2046 192Q2085 219 2106 264Q2126 310 2126 368V710H2020V400Q2020 353 2010 321Q2000 289 1977 272Q1954 255 1917 255Q1861 255 1826 292Q1791 329 1791 400V710ZM2487 722Q2409 722 2352 688Q2296 654 2266 591Q2235 528 2235 444Q2235 360 2266 298Q2296 235 2352 200Q2408 166 2484 166Q2556 166 2611 200Q2666 233 2696 296Q2727 359 2727 448V475H2345Q2349 553 2386 592Q2424 631 2488 631Q2535 631 2566 609Q2597 587 2609 550L2719 557Q2698 631 2636 676Q2575 722 2487 722ZM2345 395H2615Q2610 324 2574 290Q2539 256 2484 256Q2427 256 2390 292Q2354 327 2345 395ZM2985 722Q2902 722 2852 684Q2803 646 2803 577Q2803 508 2844 470Q2886 431 2973 414L3156 379Q3156 317 3127 286Q3098 256 3041 256Q2990 256 2961 278Q2932 301 2921 345L2812 338Q2827 258 2886 212Q2946 166 3041 166Q3149 166 3206 224Q3262 281 3262 385V592Q3262 611 3268 618Q3275 626 3290 626H3309V710Q3304 711 3293 712Q3282 713 3270 713Q3236 713 3212 702Q3187 691 3175 666Q3163 640 3163 597L3174 602Q3166 637 3140 664Q3113 691 3072 706Q3032 722 2985 722ZM3002 638Q3050 638 3084 620Q3118 601 3137 568Q3156 535 3156 493V459L3000 489Q2952 498 2932 518Q2913 537 2913 567Q2913 601 2936 620Q2960 638 3002 638Z" /></svg>;

type Kids = { children?: ComponentChildren };
export const Btn = ({ on, solid, danger, full, disabled, children }: Kids & { on: () => void; solid?: boolean; danger?: boolean; full?: boolean; disabled?: boolean }) => <button type="button" disabled={disabled} onClick={on} class={`btn${solid ? ' solid' : ''}${danger ? ' danger' : ''}${full ? ' full' : ''}`}>{children}</button>;
export const IconBtn = ({ n, label, on }: { n: IconName; label: string; on: () => void }) => <button type="button" class="ib" aria-label={label} onClick={on}><Icon n={n} /></button>;
export const More = ({ on, children = 'See all' }: Kids & { on: () => void }) => <button type="button" class="more" onClick={on}>{children}<Icon n="fwd" z={14} /></button>;
export const Head = ({ t, children }: Kids & { t: string }) => <div class="hd"><h2>{t}</h2>{children}</div>;
export const Card = ({ children, cls = '' }: Kids & { cls?: string }) => <section class={'card ' + cls}>{children}</section>;
export function Line({ a, b, sub, small, on, plain, dim, icon }: { icon?: ComponentChildren; a: ComponentChildren; b?: ComponentChildren; sub?: ComponentChildren; small?: ComponentChildren; on?: () => void; plain?: boolean; dim?: boolean }) {
  const body = <>{icon}<span class="col grow"><span class={'any ' + (plain ? '' : 'b')}>{a}</span>{sub ? <span class="t12 mut">{sub}</span> : null}</span><span class="col nw num right"><span class="b">{b}</span>{small ? <span class="t12 mut">{small}</span> : null}</span></>;
  return on ? <button type="button" class={'line tap' + (dim ? ' mut' : '')} onClick={on}>{body}</button> : <div class={'line' + (dim ? ' mut' : '')}>{body}</div>;
}
/** Money in its own currency, with crowns small underneath when it isn't in crowns. */
export const amounts = (amt: number, cur: string, o: { sign?: boolean; date?: string } = {}) => ({ b: fmt(amt, cur, o), small: cur === 'CZK' ? undefined : '\u2248 ' + fmt(Math.abs(money.value.czk(amt, cur, o.date))) });
export function Seg<K extends string>({ items, value, on, label }: { items: [K, string][]; value: K; on: (k: K) => void; label: string }) {
  const n = items.length, i = Math.max(0, items.findIndex(x => x[0] === value));
  return <div class="seg" role="group" aria-label={label}><span class="thumb" aria-hidden="true" style={{ width: `calc((100% - ${6 + 4 * (n - 1)}px) / ${n})`, transform: `translateX(calc(${100 * i}% + ${4 * i}px))` }} />{items.map(([k, l]) => <button type="button" key={k} aria-pressed={k === value} onClick={() => on(k)}>{l}</button>)}</div>;
}
/** What came in is green, what went out is orange. */
export const Signed = ({ v, exact }: { v: number; exact?: boolean }) => <span class={Math.abs(v) < 0.005 ? '' : v > 0 ? 'up' : 'down'}>{fmt(v, 'CZK', { sign: true, exact })}</span>;
export const Chips = <K extends string>({ items, value, on, cats }: { items: readonly K[]; value?: K; on: (k: K) => void; cats?: boolean }) => <div class="row wrap g6">{items.map(k => <button type="button" key={k} class={'chip' + (cats ? ' cc' : '')} aria-pressed={k === value} onClick={() => on(k)}>{cats ? <CatIcon c={k} z={26} /> : null}{k}</button>)}</div>;

/** An amount whose digits roll to the new value. */
export function Roll(p: Rolled) { return hidden.value ? <span class="dots">{p.pre}{fmt(p.v, p.cur)}</span> : <Digits {...p} />; }
type Rolled = { v: number; cur?: string; sign?: boolean; pre?: string; /** Show what's after the decimal point when there is something. */ exact?: boolean };
function Digits({ v, cur = 'CZK', sign, pre = '', exact }: Rolled) {
  const ref = useRef<any>(null), first = useRef(true), c0 = CURRENCIES[cur] ?? { sym: cur, after: true, dp: 2 }, c = { ...c0, dp: places(v, cur, exact) };
  useLayoutEffect(() => { const e = ref.current; if (typeof e?.update !== 'function') return; const E = 'cubic-bezier(0.23,1,0.32,1)', r = Number(v.toFixed(c.dp));
    if (first.current) { e.transformTiming = { duration: 450, easing: E }; e.spinTiming = { duration: 450, easing: E }; e.opacityTiming = { duration: 220, easing: 'ease-out' }; first.current = false; }
    e.locales = c.after ? 'cs-CZ' : 'en-US'; e.format = { minimumFractionDigits: c.dp, maximumFractionDigits: c.dp, useGrouping: !!c.after };
    e.numberPrefix = pre + (r < 0 ? MINUS : sign && r > 0 ? '+' : '') + (c.after ? '' : c.sym); e.numberSuffix = c.after ? '\u00a0' + c.sym : ''; e.update(Math.abs(r)); }, [v, cur, sign, pre, exact]);
  const F = 'number-flow' as any; return <F ref={ref} aria-label={pre + fmt(v, cur, { sign, exact })} />;
}

export const Field = ({ l, children }: Kids & { l: string }) => <label class="f">{l}{children}</label>;
export const Text = ({ l, v, on, ph, type = 'text', auto }: { l: string; v: string; on: (s: string) => void; ph?: string; type?: string; auto?: string }) => <Field l={l}><input class="in" type={type as 'text'} value={v} placeholder={ph} autocomplete={auto ?? 'off'} autocapitalize={type === 'text' ? 'sentences' : 'none'} onInput={e => on(e.currentTarget.value)} /></Field>;
/** Understands 40kc, 15eur, 55$, 120+45. Shows the result while typing. */
export function Amount({ l = 'Amount', v, on, ph = '40kc, 15eur, 120+45' }: { l?: string; v: string; on: (s: string) => void; ph?: string }) {
  const p = parseAmount(v, money.value.ratesNow);
  return <div class="col g8"><Field l={l}><input class="in amt" value={v} placeholder={hidden.value ? '40kc, 15eur, 120+45' : ph} autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck={false} enterkeyhint="done" onInput={e => on(e.currentTarget.value)} /></Field>
    {p.ok ? <div class="row sb base" aria-live="polite"><span class="fig"><Roll v={p.amt} cur={p.cur} exact /></span>{p.cur !== 'CZK' ? <span class="mut num"><Roll v={money.value.czk(p.amt, p.cur)} pre={'\u2248 '} /></span> : null}</div> : p.empty ? null : <span class="t13 mut" role="status">{p.error}</span>}</div>;
}
export const readAmount = (s: string) => { const p = parseAmount(s, money.value.ratesNow); return p.ok ? p : null; };
/** How a saved amount looks when it's put back into a field. */
export const typed = (amt: number, cur: string) => `${Math.round(amt * 100) / 100} ${CURRENCIES[cur]?.sym ?? cur}`;
export function Danger({ t, sure, on }: { t: string; sure: string; on: () => void }) { const [s, set] = useState(false); return <Btn danger on={() => s ? on() : set(true)}>{s ? sure : t}</Btn>; }
/** A save button that waits, and shows what went wrong. */
export function Go({ t, busy: wait = 'Working', on, disabled, solid = true }: { t: ComponentChildren; busy?: string; on: () => Promise<unknown> | void; disabled?: boolean; solid?: boolean }) {
  const [b, setB] = useState(false), [e, setE] = useState('');
  return <><Btn solid={solid} full disabled={b || disabled} on={async () => { setE(''); setB(true); try { await on(); } catch (x) { setE(x instanceof Error && x.message ? x.message : 'Something went wrong. Try again.'); } setB(false); }}>{b ? wait : t}</Btn>{e ? <p class="t13 bad" role="alert">{e}</p> : null}</>;
}
export { closeSheet };
