// Hides every amount on the screen: the eye button, or a shake of the phone. Remembered on this device only.
import { effect, signal } from '@preact/signals';
import { hideWhen } from '../core/money.ts';
import { phase } from '../store/app.ts';
import { say } from './nav.ts';
const KEY = 'aranea-hide', saved = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
export const hidden = signal(saved());
hideWhen(() => hidden.value);
effect(() => { document.documentElement.classList.toggle('hid', hidden.value); });
export function toggleHidden(tell = false) { hidden.value = !hidden.value; try { localStorage.setItem(KEY, hidden.value ? '1' : '0'); } catch { /* works until the app closes */ } if (tell) say(hidden.value ? 'Amounts hidden' : 'Amounts shown'); }

/** How hard the phone has to move, in m/s². A quick flick of the wrist reaches it, walking with the phone in hand doesn't. */
export const HARD = 6.5;
/** Finds a shake: twice there and back, quickly, or a bit slower when it's really hard (from `STRONG`), because steps are slow and soft. Turns closer than 70 ms are the phone rattling after a bump, not a hand. One long shake counts once: the next one needs a short rest first. */
const STRONG = 10;
export function shakeFinder(on: () => void) {
  let last = { x: 0, y: 0, z: 0 }, turns: { t: number; top: number }[] = [], hard = -1e9, rest = false;
  return (x: number, y: number, z: number, t: number) => {
    const f = Math.hypot(x, y, z); if (f < HARD) return; const calm = t - hard > 600; hard = t; if (rest && !calm) return; rest = false;
    turns = turns.filter(a => t - a.t < 1200); const was = turns.at(-1), turned = x * last.x + y * last.y + z * last.z < 0;
    if (turned && was && t - was.t < 70) return;
    last = { x, y, z }; if (turned || !was) turns.push({ t, top: f }); else { was.top = Math.max(was.top, f); return; }
    const four = turns.slice(-4); if (four.length === 4 && (t - four[0].t < 700 || four.slice(0, 3).every(a => a.top >= STRONG))) { turns = []; rest = true; on(); }
  };
}
export const canShake = () => 'DeviceMotionEvent' in window && matchMedia('(pointer: coarse)').matches;
/** What the motion sensor said last, for the shake test. `n` counts its messages. */
export const motion = { n: 0, force: 0, shakes: 0, /** Why the sensor wouldn't start, in the browser's own word. */ error: '' };
/** Two strong pulses: one short one is lost while the hand is still shaking. Chrome says no only before the first tap on the page; a phone set to stay quiet swallows it without a word. */
export const buzz = (): 'none' | 'refused' | 'sent' => !('vibrate' in navigator) ? 'none' : navigator.vibrate([120, 70, 180]) ? 'sent' : 'refused';
type V = [number, number, number];
type Sensor = EventTarget & { x?: number; y?: number; z?: number; start(): void; stop(): void };
type Extra = { requestPermission?: () => Promise<PermissionState> };
let listen = () => {}, other = () => {};
/** The browser wants a yes from the person before it lets Aranea feel a shake. */
export const mayAsk = signal(false);
const query = async () => { try { return await navigator.permissions.query({ name: 'accelerometer' as PermissionName }); } catch { return null; } };
/** Whether the browser lets Aranea feel movement. Chrome calls it motion sensors, '' means it doesn't say. */
export const motionAllowed = async (): Promise<PermissionState | ''> => (await query())?.state ?? '';
/** Chrome 151 and newer can ask. It needs a tap, and the sensor starts only for a listener added after the yes. */
export const askMotion = async (): Promise<PermissionState | ''> => {
  const ask = (DeviceMotionEvent as unknown as Extra).requestPermission; if (!ask) other(); // browsers that ask only when a sensor is started from a tap
  const r = await ask?.call(DeviceMotionEvent).catch(() => '' as const) || await motionAllowed(); if (ask) listen(); mayAsk.value = r === 'prompt'; return r;
};
export function watchShake() {
  if (!canShake()) return;
  const find = shakeFinder(() => { if (phase.value !== 'open') return; motion.shakes++; toggleHidden(true); buzz(); }), felt = (v: V, t: number) => { motion.n++; motion.error = ''; motion.force = Math.hypot(...v); find(...v, t); };
  // Gravity is taken off by following the slow part of the movement. Some phones also give a reading without gravity, but on others it's empty or always zero, so the stronger of the two counts.
  let g: V | null = null, second: Sensor | null = null, timer = 0;
  const free = (w: V): V => { g = g ? [0, 1, 2].map(i => g![i] * 0.9 + w[i] * 0.1) as V : w; return [w[0] - g[0], w[1] - g[1], w[2] - g[2]]; }, stop = () => { second?.stop(); second = null; };
  const heard = (e: DeviceMotionEvent) => { const b = e.accelerationIncludingGravity, a = e.acceleration; let v: V = [a?.x ?? 0, a?.y ?? 0, a?.z ?? 0];
    if (b?.x != null && b.y != null && b.z != null) { const m = free([b.x, b.y, b.z]); if (Math.hypot(...m) > Math.hypot(...v)) v = m; } else if (a?.x == null) return;
    if (second) stop(); felt(v, e.timeStamp); };
  // Chrome sends those events only once every sensor it wants has spoken, the gyroscope too. Reading the accelerometer alone works without the others, and says why when it can't.
  other = () => { const A = (window as { Accelerometer?: new (o: { frequency: number }) => Sensor }).Accelerometer; if (!A || second || motion.n) return;
    try { const s = second = new A({ frequency: 60 }); s.addEventListener('reading', e => { if (s === second && s.x != null) felt(free([s.x, s.y!, s.z!]), e.timeStamp); }); s.addEventListener('error', e => { motion.error = (e as Event & { error?: Error }).error?.name ?? 'Error'; if (s === second) second = null; }); s.start(); } catch (x) { motion.error = (x as Error).name; second = null; } };
  listen = () => { stop(); removeEventListener('devicemotion', heard); addEventListener('devicemotion', heard); clearTimeout(timer); timer = window.setTimeout(other, 1000); }; listen();
  void query().then(q => { if (!q) return; const see = () => { mayAsk.value = q.state === 'prompt'; }; see(); q.addEventListener('change', () => { see(); listen(); }); });
}
