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
it('a soft or uneven shake counts too, a rattle or a walk does not', () => {
  const wave = (half: number, top: number, back = top) => (i: number): [number, number, number] => { const w = Math.sin(i * 16 / half * Math.PI); return [w > 0 ? w * top : w * back, 1, 1]; };
  expect(run(wave(160, 8.5), 60, 16)).toBe(1); // from the wrist
  expect(run(wave(120, 22, 8), 60, 16)).toBe(1); // harder one way than back
  expect(run(wave(260, 16), 90, 16)).toBe(1); // slow, but hard
  expect(run(wave(160, 5), 300, 16)).toBe(0); // typing or turning the phone
  expect(run(wave(270, 9), 600, 16)).toBe(0); // brisk steps
  expect(run(i => [i > 5 && i < 20 ? 30 * (-1) ** i * (1 - i / 22) : 0, 0, 0], 60, 16)).toBe(0); // put down on a table
});
