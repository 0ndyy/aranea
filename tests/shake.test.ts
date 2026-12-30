import { expect, it, vi } from 'vitest';
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} })); vi.stubGlobal('addEventListener', () => {}); vi.stubGlobal('document', { documentElement: { classList: { toggle() {} } }, addEventListener() {} });
const { shakeFinder } = await import('../src/ui/hide.ts');
const run = (f: (i: number) => [number, number, number], n: number, ms: number) => { let hits = 0; const find = shakeFinder(() => hits++); for (let i = 0; i < n; i++) find(...f(i), 1000 + i * ms); return hits; };
it('a shake counts once, and walking, one bump or a steady push do not', () => {
  expect(run(i => [Math.sin(i * 16 / 160 * Math.PI) * 28, 3, 2], 60, 16)).toBe(1); // about 3 shakes a second
  expect(run(i => [0, Math.sin(i * 16 / 250 * Math.PI) * 9, 0], 600, 16)).toBe(0);
  expect(run(i => [i > 5 && i < 12 ? 40 * (-1) ** (i >> 2) : 0, 0, 0], 60, 16)).toBe(0);
  expect(run(() => [25, 0, 0], 60, 16)).toBe(0);
  expect(run(i => [Math.sin(i * 16 / 170 * Math.PI) * 20, 0, 0], 300, 16)).toBe(1); // five seconds without a stop
  expect(run(i => [i > 60 && i < 120 ? 0 : Math.sin(i * 16 / 170 * Math.PI) * 14, 0, 0], 180, 16)).toBe(2);
});
