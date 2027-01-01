import { render } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import './ui/style.css';
import { boot, endDemo, isDemo, money, phase, syncing, watch } from './store/app.ts';
import { Icon, IconBtn, Logo, Tick, type IconName } from './ui/bits.tsx';
import { closeSheet, entering, go, leaving, resetNav, screen, sheet, sheetDepth, sheetOut, tab, TABS, placeId, toast, toastOn, wantTop, wide, type Screen } from './ui/nav.ts';
import { Freshness, SCREENS, TITLES } from './ui/screens.tsx';
import { placeName, rootOf } from './ui/place.tsx';
import { Locked, Welcome } from './ui/start.tsx';
import { hidden, toggleHidden, watchFlip } from './ui/hide.ts';
import { resetGraph } from './ui/graph.tsx';

const SIDE: [Screen, string][] = [['home', 'Home'], ['spending', 'Spending'], ['invest', 'Investments'], ['plan', 'Plan'], ['recap', 'Recap'], ['docs', 'Documents'], ['reports', 'Reports'], ['accounts', 'Accounts'], ['claude', 'Claude']];
function Panel() {
  const s = sheet.value, ref = useRef<HTMLDivElement>(null), scrim = useRef<HTMLButtonElement>(null), drag = useRef<{ y0: number; y: number; t: number; v: number; at: number; h: number } | null>(null), from = useRef<Element | null>(null);
  useLayoutEffect(() => { if (!s) return; from.current ??= document.activeElement; ref.current?.focus({ preventScroll: true }); if (ref.current) ref.current.scrollTop = 0; }, [s?.key]);
  useEffect(() => { if (s) return; (from.current as HTMLElement | null)?.focus?.({ preventScroll: true }); from.current = null; }, [!s]);
  if (!s) return null; const style = (y: string, o: string, on = false) => { const a = ref.current!, b = scrim.current!; a.style.transition = b.style.transition = on ? 'none' : ''; a.style.transform = y; b.style.opacity = o; };
  // the panel follows the finger from its header; a flick or a long pull closes it
  const down = (e: PointerEvent) => { if (wide.value || e.button > 0 || (e.target as Element).closest('button')) return; (e.currentTarget as Element).setPointerCapture(e.pointerId); drag.current = { y0: e.clientY, y: e.clientY, t: performance.now(), v: 0, at: 0, h: ref.current!.offsetHeight }; };
  const move = (e: PointerEvent) => { const g = drag.current; if (!g) return; const t = performance.now(); if (e.clientY !== g.y) { g.v = (e.clientY - g.y) / Math.max(8, t - g.t); g.y = e.clientY; g.t = t; } const y = e.clientY - g.y0; g.at = y > 0 ? y : -24 * (1 - Math.exp(y / 80)); style(`translateY(${g.at}px)`, String(1 - Math.max(0, g.at) / g.h), true); };
  const up = (e: PointerEvent) => { const g = drag.current; if (!g) return; drag.current = null; const v = performance.now() - g.t > 50 ? 0 : g.v; style('', ''); if (e.type !== 'pointercancel' && ((v > 0.4 && g.at > 8) || (v > -0.11 && g.at > g.h * 0.4))) closeSheet(); };
  return <div class={'layer' + (sheetOut.value ? ' out' : '')} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); closeSheet(); } }}><button type="button" ref={scrim} class="scrim" tabIndex={-1} aria-label="Close" onClick={() => closeSheet()} />
    <div ref={ref} class="sheet" role="dialog" aria-modal="true" aria-label={s.title} tabIndex={-1}><div class="grip" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}><span class="row grow">{sheetDepth.value ? <span style="margin-left:-12px"><IconBtn n="back" label="Back to the panel before" on={() => history.back()} /></span> : null}<h2 class="clip">{s.title}</h2></span><IconBtn n="x" label="Close" on={() => closeSheet()} /></div><div class="col g12 fade" key={s.key}>{s.body()}</div></div></div>;
}
function Screens() { const l = leaving.value, s = screen.value, p = placeId.value, ref = useRef<HTMLElement>(null); useLayoutEffect(() => { if (ref.current) ref.current.scrollTop = wantTop.v; }, [s, p]); return <main ref={ref}>{l ? <div class={'leave ' + l.dir} inert key={'out' + l.s + l.p} style={{ top: -l.top + 'px', height: `calc(100% + ${l.top}px)` }}><div class="scr">{SCREENS[l.s](l.p)}</div></div> : null}<div class={'scr ' + entering.value} key={s + p} id="screen">{SCREENS[s](p)}</div></main>; }
const Toast = () => <div class="toast" role="status"><div class={toastOn.value ? '' : 'off'}><Tick /><span>{toast.value}</span></div></div>;
/** The laptop's side bar: money on top, the app itself at the bottom with when everything was last updated. */
function Side({ s: at, off }: { s: Screen; off: boolean }) {
  const s = at === 'place' ? rootOf(placeId.value) : at;
  const nav = useRef<HTMLElement>(null), mark = useRef<HTMLSpanElement>(null), y = syncing.value, m = money.value;
  useLayoutEffect(() => { const at = nav.current?.querySelector<HTMLElement>('[aria-current]'), k = mark.current; if (!at || !k) return; const put = () => { k.style.transform = `translateY(${at.offsetTop}px)`; k.style.opacity = '1'; }; put(); addEventListener('resize', put); return () => removeEventListener('resize', put); });
  const item = ([k, l]: [Screen, string]) => <button type="button" key={k} class="side" aria-current={s === k ? 'page' : undefined} onClick={() => go(k)}><Icon n={k as IconName} z={19} />{l}</button>;
  return <nav ref={nav} aria-label="Main" inert={off}><span ref={mark} class="mark" aria-hidden="true" /><span class="brand"><Logo /></span>{SIDE.slice(0, 7).map(item)}<span class="grow" />
    {m.fresh.length || y.on ? <button type="button" class="status tap" aria-label="When everything was last updated" onClick={() => go('accounts')}><Freshness /></button> : null}{SIDE.slice(7).map(item)}<button type="button" class="side" aria-pressed={hidden.value} onClick={() => toggleHidden()}><Icon n={hidden.value ? 'eyeoff' : 'eye'} z={19} />{hidden.value ? 'Show amounts' : 'Hide amounts'}</button></nav>;
}
function Tabs({ s, off }: { s: Screen; off: boolean }) {
  const root = s === 'place' ? rootOf(placeId.value) : s, now = TABS.includes(root) ? root : 'more', late = !!syncing.value.error;
  return <nav class="tabs" aria-label="Main" inert={off}><span class="mark" aria-hidden="true" style={{ transform: `translateX(${TABS.indexOf(now) * 100}%)` }} />{TABS.map(k => <button type="button" key={k} aria-current={now === k ? 'page' : undefined} onClick={() => tab(k)}><span class="pic"><Icon n={k as IconName} z={22} />{k === 'more' && late ? <i role="img" aria-label="Not synced" /> : null}</span><span>{TITLES[k]}</span></button>)}</nav>;
}
function Open() {
  const s = screen.value, p = placeId.value, blocked = !!sheet.value; useEffect(() => { document.title = s === 'home' ? 'Aranea' : `${s === 'place' ? placeName(p) : TITLES[s]}, Aranea`; }, [s, p]);
  return wide.value ? <div class="laptop"><Side s={s} off={blocked} /><Screens /><Panel /><Toast /></div> : <div class="phone"><Screens /><Tabs s={s} off={blocked} /><Panel /><Toast /></div>;
}
function App() {
  const p = phase.value; useEffect(() => { if (p !== 'open') { resetNav(); resetGraph(); } else history.replaceState({ s: 'home' }, ''); }, [p]);
  if (p === 'loading') return null; if (p === 'welcome') return <Welcome />; if (p === 'locked') return <Locked />;
  return isDemo.value ? <div class="shell"><div class="demo"><span>Made-up numbers</span><button type="button" onClick={endDemo}>Leave</button></div><Open /></div> : <Open />;
}
// Another page could show Aranea inside itself and trick a person into pressing things, so it only opens on its own.
if (window.top !== window.self) render(<p style="padding:24px">Aranea only opens in its own window. <a href={location.href} target="_blank" rel="noopener noreferrer">Open it</a></p>, document.getElementById('app')!);
else { render(<App />, document.getElementById('app')!); void boot(); watch(); watchFlip(); }
// The page only lets a script address through this one rule, and it knows one address.
const workerUrl = (): string => { const t = (window as any).trustedTypes; return t ? t.createPolicy('aranea', { createScriptURL: () => './sw.js' }).createScriptURL('') : './sw.js'; };
if (window.top === window.self && 'serviceWorker' in navigator && import.meta.env.PROD && (location.protocol === 'https:' || location.hostname === 'localhost')) addEventListener('load', () => void navigator.serviceWorker.register(workerUrl()));
