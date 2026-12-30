import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { fmt } from '../core/money.ts';
import type { Range } from '../core/compute.ts';
import { money } from '../store/app.ts';
import { Icon, Roll, Seg } from './bits.tsx';
import { calm, wide } from './nav.ts';
type P = { date: string; label: string; net: number };
const r2 = (n: number) => n.toFixed(2); let drawn = false; export const resetGraph = () => { drawn = false; };
const range = { v: 'y1' as Range };
/** The net worth line, with threads hanging under it like a web. It draws itself once each time the app opens. */
export function NetWorth() {
  const m = money.value, [rg, setRg] = useState(range.v), [back, setBack] = useState(0), [hp, setHp] = useState<number | null>(null), pts: P[] = m.series(rg, back), n = pts.length, line = useRef<SVGPathElement>(null), web = useRef<HTMLDivElement>(null), last = useRef('');
  const spin = useRef(!drawn && n > 1).current; drawn = drawn || n > 1; const h = wide.value ? 214 : 112;
  const vs = pts.map(p => p.net), lo = Math.min(...vs), hi = Math.max(...vs), pad = Math.max((hi - lo) * 0.08, Math.abs(hi) * 0.004, 1), at = hp !== null && hp < n ? hp : n - 1, cur = pts[at];
  const X = (i: number) => n > 1 ? 100 * i / (n - 1) : 100, Y = (v: number) => 100 - 100 * (v - lo + pad) / (hi - lo + 2 * pad), AX = 50, AY = 175, q = (i: number, k: number) => [AX + (X(i) - AX) * k, AY + (Y(vs[i]) - AY) * k];
  const d = 'M' + vs.map((v, i) => r2(X(i)) + ' ' + r2(Y(v))).join('L'), ray = (i: number) => 'M' + q(i, 1).map(r2).join(' ') + 'L' + q(i, 0.4).map(r2).join(' '), rays = vs.map((_, i) => ray(i)).join('');
  const ring = (k: number) => vs.map((_, i) => { const a = q(i, k); if (!i) return 'M' + a.map(r2).join(' '); const b = q(i - 1, k), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; return `Q${r2(mx + (AX - mx) * 0.05)} ${r2(my + (AY - my) * 0.05)} ${a.map(r2).join(' ')}`; }).join('');
  // the line bends into its new shape when the range changes
  useLayoutEffect(() => { const from = last.current, el = line.current; last.current = d; if (!el || !from || from === d || calm()) return;
    const read = (s: string) => s.slice(1).split('L').map(x => x.split(' ').map(Number)), A = read(from), B = read(d), on = (L: number[][], x: number) => { let i = 1; while (i < L.length - 1 && L[i][0] < x) i++; const a = L[i - 1], b = L[i] ?? a; return a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0] || 1))); };
    const mix = [...new Set([...A, ...B].map(x => x[0]))].sort((a, b) => a - b).map(x => [x, on(A, x), on(B, x)]); let id = 0; const t0 = performance.now(); web.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 200, fill: 'backwards' });
    const step = (t: number) => { const k = Math.min(1, Math.max(0, (t - t0) / 300)), e = 1 - (1 - k) ** 4; el.setAttribute('d', k >= 1 ? d : 'M' + mix.map(x => x[0] + ' ' + r2(x[1] + (x[2] - x[1]) * e)).join('L')); if (k < 1) id = requestAnimationFrame(step); }; step(t0); id = requestAnimationFrame(step); return () => { cancelAnimationFrame(id); el.setAttribute('d', d); }; }, [d]);
  const scrub = (e: PointerEvent) => { if (e.pointerType === 'touch' && !e.buttons && e.type === 'pointermove') return; const b = (e.currentTarget as HTMLElement).getBoundingClientRect(); setHp(Math.min(n - 1, Math.max(0, Math.round((e.clientX - b.left) / b.width * (n - 1))))); };
  const key = (e: KeyboardEvent) => { const s = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0; if (s) { e.preventDefault(); setHp(Math.min(n - 1, Math.max(0, at + s))); } };
  const svg = (kids: any, o = 'hidden') => <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ overflow: o }}>{kids}</svg>, path = (p: string, c: string, w: number, o = 1) => <path d={p} fill="none" stroke={c} stroke-width={w} opacity={o} stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />;
  const c = (k: string) => spin ? k : '';
  const move = (k: number) => { setBack(k); setHp(null); }, more = m.older(rg, back);
  const seg = <Seg label="Time" items={[['m1', '1 month'], ['m6', '6 months'], ['y1', '1 year'], ['all', 'All']]} value={rg} on={k => { range.v = k; setRg(k); move(0); }} />;
  // always the same row in the same place, whatever the number or the range is
  const ctl = <div class="gctl"><div class="row"><button type="button" class="ib" aria-label="Earlier" disabled={!more} onClick={() => move(back + 1)}><Icon n="back" /></button><span class="b fade" key={rg + back} aria-live="polite">{m.frame(rg, back).title}</span><button type="button" class="ib" aria-label="Later" disabled={!back} onClick={() => move(back - 1)}><Icon n="fwd" /></button></div>{seg}</div>;
  const nums = <div class="col g2"><span class="t13 mut">Net worth · {cur.label}</span><span class="big"><Roll v={cur.net} /></span>{n > 1 ? <span class="t13 mut"><Roll v={vs[n - 1] - vs[0]} sign /> {back ? `from ${pts[0].label} to ${pts[n - 1].label}` : `since ${pts[0].label}`}</span> : <span class="t13 mut">The graph starts today</span>}</div>;
  return <section class={'card hero' + (wide.value ? ' g16' : '')} style={wide.value ? 'padding:20px' : ''}>{nums}
    {n > 1 ? <><div class="graph" style={{ height: h + 'px' }} role="slider" tabIndex={0} aria-label="Net worth over time" aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={at} aria-valuetext={`${cur.label}: ${fmt(cur.net)}`} onKeyDown={key} onBlur={() => setHp(null)} onMouseLeave={() => setHp(null)} onPointerDown={scrub} onPointerMove={scrub}>
      <div class="lay" ref={web}><div class={'lay ' + c('w2')}>{svg(path(rays, '#9AA2AF', 0.8, 0.6))}</div>{[0.93, 0.85, 0.76, 0.66, 0.55].map((k, i) => <div key={k} class={'lay ' + c('w3')} style={{ animationDelay: 460 + i * 55 + 'ms' }}>{svg(path(ring(k), '#B9C0CB', 0.8, 0.55))}</div>)}{hp !== null ? svg(path(ray(at), '#E3B04B', 1.2)) : null}</div>
      <div class={'lay ' + c('w1')}><svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" style="overflow:visible"><path ref={line} d={d} fill="none" stroke="#F4F6F9" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" /></svg>{n > 26 ? null : pts.map((p, i) => <span key={p.date} class="pt" style={{ left: X(i) + '%', top: Y(p.net) + '%' }} />)}</div>
      <div class="dot" style={{ transform: `translate(${X(at)}%, ${Y(cur.net)}%)` }}><span class={c('w4')} /></div></div>
    <div class="row sb t12 mut"><span>{pts[0].label}</span><span>low {fmt(lo)} · high {fmt(hi)}</span><span>{pts[n - 1].label}</span></div>{ctl}</> : null}</section>;
}
/** Bank balance: solid is real, dotted is the forecast. */
export function Forecast({ past, next, cushion, h }: { past: { ym: string; v: number }[]; next: { ym: string; v: number }[]; cushion: number; h: number }) {
  const now = money.value.bankNow, all = [...past.map(p => p.v), now, ...next.map(p => p.v)], n = all.length, k = past.length, hi = Math.max(...all, cushion, 1) * 1.05, X = (i: number) => 100 * i / (n - 1), Y = (v: number) => 100 - 100 * Math.max(0, v) / hi, seq = (a: number[], o: number) => 'M' + a.map((v, i) => r2(X(i + o)) + ' ' + r2(Y(v))).join('L'), cy = Y(cushion);
  const p = (d: string, c: string, w: number, dash?: string) => <path d={d} fill="none" stroke={c} stroke-width={w} stroke-dasharray={dash} stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" />;
  return <div style={{ position: 'relative', height: h + 'px' }}><svg role="img" aria-label="Bank balance so far and forecast" viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible">{p('M0 100H100', '#292C31', 1)}{cushion ? p(`M0 ${r2(cy)}H100`, '#9DA3AD', 1.5, '6 4') : null}{p(seq([...past.map(q => q.v), now], 0), '#ECEEF1', 2)}{p(seq([now, ...next.map(q => q.v)], k), '#ECEEF1', 2, '1 5')}</svg>
    {cushion ? <span class="t12 mut" style={{ position: 'absolute', left: 0, top: `calc(${r2(Math.min(cy, 86))}% + 3px)` }}>Cushion {fmt(cushion)}</span> : null}<span aria-hidden="true" style={{ position: 'absolute', left: X(k) + '%', top: 0, bottom: 0, borderLeft: '1px solid #666C76' }} /><span class="t12 mut" style={{ position: 'absolute', left: `calc(${X(k)}% + 5px)`, top: 0 }}>Today</span></div>;
}
