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

/** Finds a shake: at least four hard moves back and forth within a second. Walking or putting the phone down isn't enough. */
export function shakeFinder(on: () => void) {
  let last = { x: 0, y: 0, z: 0 }, turns: number[] = [], quiet = 0;
  return (x: number, y: number, z: number, t: number) => {
    if (Math.hypot(x, y, z) < 14 || t < quiet) return;
    if (x * last.x + y * last.y + z * last.z < 0 || !turns.length) turns = [...turns.filter(a => t - a < 1000), t];
    last = { x, y, z }; if (turns.length >= 4) { turns = []; quiet = t + 1500; on(); }
  };
}
export const canShake = () => 'DeviceMotionEvent' in window && matchMedia('(pointer: coarse)').matches;
export function watchShake() {
  const find = shakeFinder(() => { if (phase.value !== 'open') return; toggleHidden(true); navigator.vibrate?.(30); });
  // without the gravity-free reading, gravity is taken off by following the slow part of the movement
  let g: [number, number, number] | null = null;
  addEventListener('devicemotion', e => { const a = e.acceleration; if (a?.x != null && a.y != null && a.z != null) return find(a.x, a.y, a.z, e.timeStamp);
    const b = e.accelerationIncludingGravity; if (b?.x == null || b.y == null || b.z == null) return; const v: [number, number, number] = [b.x, b.y, b.z]; g = g ? [0, 1, 2].map(i => g![i] * 0.9 + v[i] * 0.1) as typeof g : v; find(v[0] - g![0], v[1] - g![1], v[2] - g![2], e.timeStamp); });
}
