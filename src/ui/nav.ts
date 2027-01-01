// Which screen and which panel is open. Works with the phone's back button.
import { batch, signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
/** The five places in the phone's bottom bar. Everything else opens from More. */
export type Screen = 'home' | 'spending' | 'invest' | 'plan' | 'more' | 'recap' | 'docs' | 'accounts' | 'claude' | 'reports' | 'place';
export const TABS: Screen[] = ['home', 'spending', 'invest', 'plan', 'more'];
export const wideQuery = matchMedia('(min-width: 900px)'); export const wide = signal(wideQuery.matches); wideQuery.addEventListener('change', e => { wide.value = e.matches; });
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const screen = signal<Screen>('home'), /** What the open page is about: an account, a pie, one holding or a shop when the screen is 'place', a file when it's 'reports'. */ placeId = signal(''), leaving = signal<{ s: Screen; p: string; dir: string; top: number } | null>(null), entering = signal('');
export const spendTab = signal<'all' | 'tx' | 'sub'>('all'), onlyCat = signal(''), onlyDay = signal(''), /** Shows where money went, or where it came from. */ spendSide = signal<'out' | 'in'>('out'), onlyFrom = signal('');
/** Which month ("2026-11") or year ("2026") a page shows. Empty means its usual start. */
export const spendAt = signal(''), recapAt = signal('');
const order = (): Screen[] => wide.value ? ['home', 'spending', 'invest', 'plan', 'recap', 'docs', 'reports', 'accounts', 'claude'] : ['home', 'spending', 'invest', 'plan', 'more', 'recap', 'docs', 'reports', 'accounts', 'claude'];
let t: ReturnType<typeof setTimeout> | undefined;
/** How far down each page was scrolled, so that back returns to the same spot. */
const tops: number[] = []; export const wantTop = { v: 0 };
function show(s: Screen, p = '', back = false, top = 0) {
  if (s === screen.value && p === placeId.value) return; const o = order(), deep = s === 'place' || screen.value === 'place' || s === screen.value, fwd = deep ? !back : o.indexOf(s) > o.indexOf(screen.value), main = document.querySelector('main'), up = wide.value && !deep;
  leaving.value = calm() ? null : { s: screen.value, p: placeId.value, dir: up ? (fwd ? 'out-d' : 'out-u') : (fwd ? '' : 'out-l'), top: main?.scrollTop ?? 0 }; entering.value = up ? (fwd ? 'in-d' : 'in-u') : (fwd ? 'in-r' : 'in-l');
  wantTop.v = top; batch(() => { screen.value = s; placeId.value = p; }); clearTimeout(t); t = setTimeout(() => { leaving.value = null; }, 150);
}
const depth = (): number => history.state?.d ?? 0; let want: Screen | '' = '';
/** Follows a link: the back button returns to where it was pressed. */
export function go(s: Screen, p = '') { const y = document.querySelector('main')?.scrollTop ?? 0; for (let i = depth() - (sheet.value ? under.length + 1 : 0); i <= depth(); i++) tops[i] = y; if (sheet.value) { drop(); history.replaceState({ s, p, d: depth() }, ''); } else if (s !== screen.value || p !== placeId.value) history.pushState({ s, p, d: depth() + 1 }, ''); show(s, p); }
/** Opens the page of one account, pie, holding or shop. */
export const open = (id: string) => go('place', id);
/** A press in the phone's bottom bar. Tabs don't pile up: the back button goes to Home from any of them, then out of the app. The open tab goes to its top. */
export function tab(s: Screen) {
  if (s === screen.value) { document.querySelector('main')?.scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' }); if (s === 'spending') { spendTab.value = 'all'; onlyCat.value = onlyDay.value = onlyFrom.value = spendAt.value = ''; spendSide.value = 'out'; } return; }
  const to = s === 'home' ? 0 : 1, d = depth(); if (d === to) history.replaceState({ s, d }, ''); else if (d < to) history.pushState({ s, d: to }, ''); else { want = s; history.go(to - d); } show(s);
}
export const back = () => { if (depth() > 0) history.back(); else tab('more'); };

export interface Sheet { title: string; body: () => ComponentChildren; key: number }
export const sheet = signal<Sheet | null>(null), sheetOut = signal(false); let st: ReturnType<typeof setTimeout> | undefined, n = 0;
/** Panels waiting under the open one. Back returns to them. */
const under: Sheet[] = []; export const sheetDepth = signal(0);
/** Opens a panel on top of the open one, so that back returns to where it was. */
export function deeper(title: string, body: () => ComponentChildren) { if (!sheet.value || sheetOut.value) return openSheet(title, body); under.push(sheet.value); sheetDepth.value = under.length; history.pushState({ s: screen.value, p: placeId.value, sheet: under.length + 1, d: depth() + 1 }, ''); sheet.value = { title, body, key: ++n }; }
export function openSheet(title: string, body: () => ComponentChildren) { clearTimeout(st); toastOn.value = false; if (!sheet.value) history.pushState({ s: screen.value, p: placeId.value, sheet: 1, d: depth() + 1 }, ''); sheetOut.value = false; sheet.value = { title, body, key: ++n }; }
function drop() { if (!sheet.value) return; under.length = 0; sheetDepth.value = 0; sheetOut.value = true; clearTimeout(st); st = setTimeout(() => { sheet.value = null; sheetOut.value = false; }, calm() ? 0 : 270); }
/** `leave` also leaves the page under the panel, for when the thing it shows was just deleted. */
export function closeSheet(leave = false) { if (!sheet.value || sheetOut.value) return; const k = under.length + 1; drop(); if (history.state?.sheet) history.go(-k - (leave === true && screen.value === 'place' ? 1 : 0)); }
addEventListener('popstate', e => { if (want) { history.replaceState({ s: want, d: depth() }, ''); want = ''; return; } const k = e.state?.sheet as number | undefined; if (sheet.value && !sheetOut.value) { if (!k) drop(); else if (k <= under.length) { const s = under[k - 1]; under.length = k - 1; sheetDepth.value = k - 1; sheet.value = { ...s, key: ++n }; } } show((e.state?.s as Screen) ?? 'home', e.state?.p ?? '', true, tops[depth()] ?? 0); });
export function resetNav() { clearTimeout(st); sheet.value = null; under.length = 0; sheetDepth.value = 0; spendSide.value = 'out'; onlyFrom.value = ''; sheetOut.value = false; screen.value = 'home'; placeId.value = ''; tops.length = 0; leaving.value = null; entering.value = ''; spendTab.value = 'all'; onlyCat.value = onlyDay.value = spendAt.value = recapAt.value = ''; }

export const toast = signal(''), toastOn = signal(false); let tt: ReturnType<typeof setTimeout> | undefined;
export function say(m: string) { toast.value = m; toastOn.value = true; clearTimeout(tt); tt = setTimeout(() => { toastOn.value = false; }, 2600); }
