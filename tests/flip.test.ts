import { expect, it, vi } from 'vitest';
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} })); vi.stubGlobal('addEventListener', () => {}); vi.stubGlobal('document', { documentElement: { classList: { toggle() {} } }, addEventListener() {} });
const { flipFinder } = await import('../src/ui/hide.ts');
type P = [ms: number, degrees: number];
/** Moves the phone through angles (0 is screen up, 180 screen down) and counts the flips. `extra` is movement on top of gravity. */
const run = (path: P[], extra: (t: number) => number = () => 0) => { let hits = 0, t = 1000, at = path[0][1]; const find = flipFinder(() => hits++);
  for (const [ms, to] of path) { const from = at, t0 = t; for (; t < t0 + ms; t += 16) { const a = (from + (to - from) * (t - t0) / ms) * Math.PI / 180; find(0, Math.sin(a) * 9.8, Math.cos(a) * 9.8 + extra(t), t); } at = to; } return hits; };
const hand: P = [500, 45];
it('turning the phone screen down counts once, and again only after it was up', () => {
  expect(run([hand, [300, 180], [3000, 180]])).toBe(1);
  expect(run([hand, [900, 175], [400, 175]])).toBe(1); // calmly
  expect(run([[500, 65], [300, 160], [300, 160]])).toBe(1); // held rather upright, turned in the hand
  expect(run([hand, [300, 180], [800, 180], [400, 45], [800, 45], [300, 180], [800, 180]])).toBe(2);
  expect(run([hand, [300, 180], [400, 180], [200, 120], [200, 180], [400, 180]])).toBe(1); // wobbles while lying there
});
it('lying down, tilting, shaking, bumps and waking up screen down do not', () => {
  expect(run([hand, [3000, 165], [5000, 165]])).toBe(0); // reading in bed, phone above you
  expect(run([hand, [300, 120], [1000, 120]])).toBe(0);
  expect(run([hand, [80, 180], [60, 180], [80, 45], [500, 45]])).toBe(0); // only for a blink
  expect(run([[2000, 45]], t => Math.sin(t / 160 * Math.PI) * 28)).toBe(0);
  expect(run([[2000, 45]], t => t % 700 < 40 ? -40 : 0)).toBe(0);
  expect(run([[2000, 180]])).toBe(0);
});
