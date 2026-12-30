// Which screen and which panel is open. Works with the phone's back button.
import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
/** The five places in the phone's bottom bar. Everything else opens from More. */
export type Screen = 'home' | 'spending' | 'invest' | 'plan' | 'more' | 'recap' | 'docs' | 'accounts' | 'claude';
export const TABS: Screen[] = ['home', 'spending', 'invest', 'plan', 'more'];
export const tabOf = (s: Screen): Screen => TABS.includes(s) ? s : 'more';
export const wideQuery = matchMedia('(min-width: 900px)'); export const wide = signal(wideQuery.matches); wideQuery.addEventListener('change', e => { wide.value = e.matches; });
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const screen = signal<Screen>('home'), leaving = signal<{ s: Screen; dir: string; top: number } | null>(null), entering = signal('');
export const spendTab = signal<'all' | 'tx' | 'sub'>('all'), onlyCat = signal(''), onlyDay = signal(''), /** Shows where money went, or where it came from. */ spendSide = signal<'out' | 'in'>('out'), onlyFrom = signal('');
/** Which month ("2026-11") or year ("2026") a page shows. Empty means its usual start. */
export const spendAt = signal(''), recapAt = signal('');
const order = (): Screen[] => wide.value ? ['home', 'spending', 'invest', 'plan', 'recap', 'docs', 'accounts', 'claude'] : ['home', 'spending', 'invest', 'plan', 'more', 'recap', 'docs', 'accounts', 'claude'];
let t: ReturnType<typeof setTimeout> | undefined;
function show(s: Screen) {
  if (s === screen.value) return; const o = order(), fwd = o.indexOf(s) > o.indexOf(screen.value), main = document.querySelector('main');
  leaving.value = calm() ? null : { s: screen.value, dir: wide.value ? (fwd ? 'out-d' : 'out-u') : (fwd ? '' : 'out-l'), top: main?.scrollTop ?? 0 }; entering.value = wide.value ? (fwd ? 'in-d' : 'in-u') : (fwd ? 'in-r' : 'in-l');
  screen.value = s; clearTimeout(t); t = setTimeout(() => { leaving.value = null; }, 150); if (main) main.scrollTop = 0;
}
const depth = (): number => history.state?.d ?? 0; let want: Screen | '' = '';
/** Follows a link: the back button returns to where it was pressed. */
export function go(s: Screen) { if (sheet.value) { drop(); history.replaceState({ s, d: depth() }, ''); } else if (s !== screen.value) history.pushState({ s, d: depth() + 1 }, ''); show(s); }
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
export function deeper(title: string, body: () => ComponentChildren) { if (!sheet.value || sheetOut.value) return openSheet(title, body); under.push(sheet.value); sheetDepth.value = under.length; history.pushState({ s: screen.value, sheet: under.length + 1, d: depth() + 1 }, ''); sheet.value = { title, body, key: ++n }; }
export function openSheet(title: string, body: () => ComponentChildren) { clearTimeout(st); toastOn.value = false; if (!sheet.value) history.pushState({ s: screen.value, sheet: 1, d: depth() + 1 }, ''); sheetOut.value = false; sheet.value = { title, body, key: ++n }; }
function drop() { if (!sheet.value) return; under.length = 0; sheetDepth.value = 0; sheetOut.value = true; clearTimeout(st); st = setTimeout(() => { sheet.value = null; sheetOut.value = false; }, calm() ? 0 : 270); }
export function closeSheet() { if (!sheet.value || sheetOut.value) return; const k = under.length + 1; drop(); if (history.state?.sheet) history.go(-k); }
addEventListener('popstate', e => { if (want) { history.replaceState({ s: want, d: depth() }, ''); want = ''; return; } const k = e.state?.sheet as number | undefined; if (sheet.value && !sheetOut.value) { if (!k) drop(); else if (k <= under.length) { const s = under[k - 1]; under.length = k - 1; sheetDepth.value = k - 1; sheet.value = { ...s, key: ++n }; } } show((e.state?.s as Screen) ?? 'home'); });
export function resetNav() { clearTimeout(st); sheet.value = null; under.length = 0; sheetDepth.value = 0; spendSide.value = 'out'; onlyFrom.value = ''; sheetOut.value = false; screen.value = 'home'; leaving.value = null; entering.value = ''; spendTab.value = 'all'; onlyCat.value = onlyDay.value = spendAt.value = recapAt.value = ''; }

export const toast = signal(''), toastOn = signal(false); let tt: ReturnType<typeof setTimeout> | undefined;
export function say(m: string) { toast.value = m; toastOn.value = true; clearTimeout(tt); tt = setTimeout(() => { toastOn.value = false; }, 2600); }
