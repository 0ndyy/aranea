// Hides every amount on the screen: the eye button, or turning the phone screen down. Remembered on this device only.
import { effect, signal } from '@preact/signals';
import { hideWhen } from '../core/money.ts';
import { phase } from '../store/app.ts';
import { say } from './nav.ts';
const KEY = 'aranea-hide', saved = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
export const hidden = signal(saved());
hideWhen(() => hidden.value);
effect(() => { document.documentElement.classList.toggle('hid', hidden.value); });
export function toggleHidden(tell = false) { hidden.value = !hidden.value; try { localStorage.setItem(KEY, hidden.value ? '1' : '0'); } catch { /* works until the app closes */ } if (tell) say(hidden.value ? 'Amounts hidden' : 'Amounts shown'); }

type V = [number, number, number];
/** How far the screen has to turn away, in degrees: 0 faces the sky, 180 the ground. Lying down and reading with the phone above you usually stays below it. */
export const DOWN = 148;
/** Finds the phone being turned screen down. It has to come quickly from facing up, so slowly lying down with the phone doesn't count, and stay there for a moment, so a shake or a bump doesn't either. The next flip needs the screen up first. Give it movement with gravity in it. */
export function flipFinder(on: () => void, told: (turn: number, slow: boolean) => void = () => {}) {
  let g: V = [0, 0, 0], last = -1e9, up = -1e9, since = 0, done = true;
  return (x: number, y: number, z: number, t: number) => {
    const dt = t - last; last = t; if (dt > 500) { g = [x, y, z]; up = -1e9; since = 0; } else { const k = 1 - Math.exp(-dt / 60); g = [x, y, z].map((v, i) => g[i] + (v - g[i]) * k) as V; }
    const f = Math.hypot(...g); if (f < 5 || f > 15) { since = 0; return; }
    const turn = Math.acos(Math.max(-1, Math.min(1, g[2] / f))) * 180 / Math.PI;
    if (turn < 75) { up = t; done = false; } if (turn < DOWN) since = 0; else since ||= t;
    const quick = since - up < 800, held = since > 0 && t - since > 120; told(turn, held && !done && !quick);
    if (held && !done && quick) { done = true; on(); }
  };
}
export const canFlip = () => 'DeviceMotionEvent' in window && matchMedia('(pointer: coarse)').matches;
/** What the motion sensor said last, for the flip test. `n` counts its messages, `turn` is how far the screen is turned away, in degrees. */
export const motion = { n: 0, turn: 0, slow: false, flips: 0, /** Why the sensor wouldn't start, in the browser's own word. */ error: '' };
/** One light tick. Chrome says no only before the first tap on the page; a phone set to stay quiet swallows it without a word. */
export const buzz = (): 'none' | 'refused' | 'sent' => !('vibrate' in navigator) ? 'none' : navigator.vibrate(50) ? 'sent' : 'refused';
type Sensor = EventTarget & { x?: number; y?: number; z?: number; start(): void; stop(): void };
type Extra = { requestPermission?: () => Promise<PermissionState> };
let listen = () => {}, other = () => {};
/** The browser wants a yes from the person before it lets Aranea feel a flip. */
export const mayAsk = signal(false);
const query = async () => { try { return await navigator.permissions.query({ name: 'accelerometer' as PermissionName }); } catch { return null; } };
/** Whether the browser lets Aranea feel movement. Chrome calls it motion sensors, '' means it doesn't say. */
export const motionAllowed = async (): Promise<PermissionState | ''> => (await query())?.state ?? '';
/** Chrome 151 and newer can ask. It needs a tap, and the sensor starts only for a listener added after the yes. */
export const askMotion = async (): Promise<PermissionState | ''> => {
  const ask = (DeviceMotionEvent as unknown as Extra).requestPermission; if (!ask) other(); // browsers that ask only when a sensor is started from a tap
  const r = await ask?.call(DeviceMotionEvent).catch(() => '' as const) || await motionAllowed(); if (ask) listen(); mayAsk.value = r === 'prompt'; return r;
};
export function watchFlip() {
  if (!canFlip()) return;
  // iPhones count the other way round: screen up is minus.
  const sign = /iPhone|iPad|iPod/.test(navigator.userAgent) ? -1 : 1; let second: Sensor | null = null, timer = 0;
  const find = flipFinder(() => { if (phase.value !== 'open') return; motion.flips++; toggleHidden(true); buzz(); }, (turn, slow) => { motion.turn = turn; motion.slow = slow; }), felt = (x: number, y: number, z: number, t: number) => { motion.n++; motion.error = ''; find(x, y, z, t); };
  const stop = () => { second?.stop(); second = null; }, heard = (e: DeviceMotionEvent) => { const b = e.accelerationIncludingGravity; if (b?.x == null || b.y == null || b.z == null) return; if (second) stop(); felt(b.x * sign, b.y * sign, b.z * sign, e.timeStamp); };
  // Chrome sends those events only once every sensor it wants has spoken, the gyroscope too. Reading the accelerometer alone works without the others, and says why when it can't.
  other = () => { const A = (window as { Accelerometer?: new (o: { frequency: number }) => Sensor }).Accelerometer; if (!A || second || motion.n) return;
    try { const s = second = new A({ frequency: 60 }); s.addEventListener('reading', e => { if (s === second && s.x != null) felt(s.x, s.y!, s.z!, e.timeStamp); }); s.addEventListener('error', e => { motion.error = (e as Event & { error?: Error }).error?.name ?? 'Error'; if (s === second) second = null; }); s.start(); } catch (x) { motion.error = (x as Error).name; second = null; } };
  listen = () => { stop(); removeEventListener('devicemotion', heard); addEventListener('devicemotion', heard); clearTimeout(timer); timer = window.setTimeout(other, 1000); }; listen();
  void query().then(q => { if (!q) return; const see = () => { mayAsk.value = q.state === 'prompt'; }; see(); q.addEventListener('change', () => { see(); listen(); }); });
}
