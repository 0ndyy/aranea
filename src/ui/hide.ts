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

/** How hard the phone has to move, in m/s². Walking stays under it. */
export const HARD = 10;
/** Finds a shake: at least four hard moves back and forth in a bit over a second. One long shake counts once: the next one needs a short rest first. */
export function shakeFinder(on: () => void) {
  let last = { x: 0, y: 0, z: 0 }, turns: number[] = [], hard = -1e9, rest = false;
  return (x: number, y: number, z: number, t: number) => {
    if (Math.hypot(x, y, z) < HARD) return; const calm = t - hard > 600; hard = t; if (rest && !calm) return; rest = false;
    if (x * last.x + y * last.y + z * last.z < 0 || !turns.length) turns = [...turns.filter(a => t - a < 1200), t];
    last = { x, y, z }; if (turns.length >= 4) { turns = []; rest = true; on(); }
  };
}
export const canShake = () => 'DeviceMotionEvent' in window && matchMedia('(pointer: coarse)').matches;
/** What the motion sensor said last, for the shake test. `n` counts its messages. */
export const motion = { n: 0, force: 0, shakes: 0 };
/** Two strong pulses: one short one is lost while the hand is still shaking. Chrome says no only before the first tap on the page; a phone set to stay quiet swallows it without a word. */
export const buzz = (): 'none' | 'refused' | 'sent' => !('vibrate' in navigator) ? 'none' : navigator.vibrate([120, 70, 180]) ? 'sent' : 'refused';
export function watchShake() {
  const find = shakeFinder(() => { if (phase.value !== 'open') return; motion.shakes++; toggleHidden(true); buzz(); });
  // Gravity is taken off by following the slow part of the movement. Some phones also give a reading without gravity, but on others it's empty or always zero, so the stronger of the two counts.
  let g: [number, number, number] | null = null;
  addEventListener('devicemotion', e => { const b = e.accelerationIncludingGravity, a = e.acceleration; let v: [number, number, number] = [a?.x ?? 0, a?.y ?? 0, a?.z ?? 0];
    if (b?.x != null && b.y != null && b.z != null) { const w: typeof v = [b.x, b.y, b.z]; g = g ? [0, 1, 2].map(i => g![i] * 0.9 + w[i] * 0.1) as typeof g : w; const m: typeof v = [w[0] - g![0], w[1] - g![1], w[2] - g![2]]; if (Math.hypot(...m) > Math.hypot(...v)) v = m; } else if (a?.x == null) return;
    motion.n++; motion.force = Math.hypot(...v); find(...v, e.timeStamp); });
}
