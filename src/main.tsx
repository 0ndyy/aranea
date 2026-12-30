import { render } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import './ui/style.css';
import { boot, endDemo, isDemo, phase, syncing, watch } from './store/app.ts';
import { Icon, IconBtn, Logo, Tick } from './ui/bits.tsx';
import { closeSheet, entering, go, leaving, resetNav, screen, sheet, sheetOut, TABS, toast, toastOn, wide, type Screen } from './ui/nav.ts';
import { SCREENS, TITLES } from './ui/screens.tsx';
import { Locked, Welcome } from './ui/start.tsx';
import { hidden, toggleHidden, watchShake } from './ui/hide.ts';
import { resetGraph } from './ui/graph.tsx';

const SIDE: [Screen, string][] = [['home', 'Home'], ['spending', 'Spending'], ['invest', 'Investments'], ['plan', 'Plan'], ['recap', 'Recap'], ['docs', 'Documents'], ['accounts', 'Accounts'], ['claude', 'Claude']];
function Panel() {
  const s = sheet.value, ref = useRef<HTMLDivElement>(null), scrim = useRef<HTMLButtonElement>(null), drag = useRef<{ y0: number; y: number; t: number; v: number; at: number; h: number } | null>(null), from = useRef<Element | null>(null);
  useLayoutEffect(() => { if (!s) return; from.current ??= document.activeElement; ref.current?.focus({ preventScroll: true }); if (ref.current) ref.current.scrollTop = 0; }, [s?.key]);
  useEffect(() => { if (s) return; (from.current as HTMLElement | null)?.focus?.({ preventScroll: true }); from.current = null; }, [!s]);
  if (!s) return null; const style = (y: string, o: string, on = false) => { const a = ref.current!, b = scrim.current!; a.style.transition = b.style.transition = on ? 'none' : ''; a.style.transform = y; b.style.opacity = o; };
  // the panel follows the finger from its header; a flick or a long pull closes it
  const down = (e: PointerEvent) => { if (wide.value || e.button > 0 || (e.target as Element).closest('button')) return; (e.currentTarget as Element).setPointerCapture(e.pointerId); drag.current = { y0: e.clientY, y: e.clientY, t: performance.now(), v: 0, at: 0, h: ref.current!.offsetHeight }; };
  const move = (e: PointerEvent) => { const g = drag.current; if (!g) return; const t = performance.now(); if (e.clientY !== g.y) { g.v = (e.clientY - g.y) / Math.max(8, t - g.t); g.y = e.clientY; g.t = t; } const y = e.clientY - g.y0; g.at = y > 0 ? y : -24 * (1 - Math.exp(y / 80)); style(`translateY(${g.at}px)`, String(1 - Math.max(0, g.at) / g.h), true); };
  const up = (e: PointerEvent) => { const g = drag.current; if (!g) return; drag.current = null; const v = performance.now() - g.t > 50 ? 0 : g.v; style('', ''); if (e.type !== 'pointercancel' && ((v > 0.4 && g.at > 8) || (v > -0.11 && g.at > g.h * 0.4))) closeSheet(); };
  return <div class={'layer' + (sheetOut.value ? ' out' : '')} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); closeSheet(); } }}><button type="button" ref={scrim} class="scrim" tabIndex={-1} aria-label="Close" onClick={closeSheet} />
    <div ref={ref} class="sheet" role="dialog" aria-modal="true" aria-label={s.title} tabIndex={-1}><div class="grip" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}><h2 class="clip">{s.title}</h2><IconBtn n="x" label="Close" on={closeSheet} /></div><div class="col g12 fade" key={s.key}>{s.body()}</div></div></div>;
}
function Screens() { const l = leaving.value, s = screen.value; return <main>{l ? <div class={'leave ' + l.dir} inert key={'out' + l.s} style={{ top: -l.top + 'px', height: `calc(100% + ${l.top}px)` }}><div class="scr">{SCREENS[l.s]()}</div></div> : null}<div class={'scr ' + entering.value} key={s} id="screen">{SCREENS[s]()}</div></main>; }
const Toast = () => <div class="toast" role="status"><div class={toastOn.value ? '' : 'off'}><Tick /><span>{toast.value}</span></div></div>;
function Open() {
  const s = screen.value, blocked = !!sheet.value; useEffect(() => { document.title = s === 'home' ? 'Aranea' : `${TITLES[s]}, Aranea`; }, [s]);
  if (wide.value) { const i = SIDE.findIndex(x => x[0] === s); return <div class="laptop"><nav aria-label="Main" inert={blocked}><span class="mark" aria-hidden="true" style={{ transform: `translateY(${Math.max(0, i) * 48 + (i > 3 ? 25 : 0)}px)`, opacity: i < 0 ? 0 : 1 }} /><span class="row" style="height:52px;padding:0 12px 4px"><Logo /><span class="grow" /><IconBtn n={hidden.value ? 'eyeoff' : 'eye'} label={hidden.value ? 'Show amounts' : 'Hide amounts'} on={() => toggleHidden()} /></span>{SIDE.map(([k, l]) => <>{k === 'recap' ? <span aria-hidden="true" style="height:1px;background:var(--ln);margin:10px 12px" /> : null}<button type="button" key={k} class="side" aria-current={s === k ? 'page' : undefined} onClick={() => go(k)}><Icon n={k} />{l}</button></>)}<span class="grow" />{syncing.value.error ? <button type="button" class="side t13 bad" onClick={() => go('accounts')}>Not synced</button> : null}</nav><Screens /><Panel /><Toast /></div>; }
  const i = TABS.indexOf(s); return <div class="phone"><Screens /><nav class="tabs" aria-label="Main" inert={blocked}><span class="mark" aria-hidden="true" style={{ transform: `translateX(${Math.max(0, i) * 100}%)`, opacity: i < 0 ? 0 : 1 }} />{TABS.map(k => <button type="button" key={k} aria-current={s === k ? 'page' : undefined} style={{ opacity: s === k ? 1 : 0.62 }} onClick={() => go(k)}><Icon n={k as 'home'} z={22} /><span>{TITLES[k]}</span></button>)}</nav><Panel /><Toast /></div>;
}
function App() {
  const p = phase.value; useEffect(() => { if (p !== 'open') { resetNav(); resetGraph(); } else history.replaceState({ s: 'home' }, ''); }, [p]);
  if (p === 'loading') return null; if (p === 'welcome') return <Welcome />; if (p === 'locked') return <Locked />;
  return isDemo.value ? <div class="shell"><div class="demo"><span>Made-up numbers</span><button type="button" onClick={endDemo}>Leave</button></div><Open /></div> : <Open />;
}
// Another page could show Aranea inside itself and trick a person into pressing things, so it only opens on its own.
if (window.top !== window.self) render(<p style="padding:24px">Aranea only opens in its own window. <a href={location.href} target="_blank" rel="noopener noreferrer">Open it</a></p>, document.getElementById('app')!);
else { render(<App />, document.getElementById('app')!); void boot(); watch(); watchShake(); }
// The page only lets a script address through this one rule, and it knows one address.
const workerUrl = (): string => { const t = (window as any).trustedTypes; return t ? t.createPolicy('aranea', { createScriptURL: () => './sw.js' }).createScriptURL('') : './sw.js'; };
if (window.top === window.self && 'serviceWorker' in navigator && import.meta.env.PROD && (location.protocol === 'https:' || location.hostname === 'localhost')) addEventListener('load', () => void navigator.serviceWorker.register(workerUrl()));
