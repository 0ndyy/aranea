import { expect, it } from 'vitest';
import { bits, blocks, demoReports, isReport, readReport, veil } from '../src/core/reports.ts';
const P = 'reports/2027-01-01.json', file = (o = {}) => JSON.stringify({ v: 1, date: '2027-01-01', made: '2027-01-01T18:00:00Z', kinds: ['daily', 'monthly'], title: 'A title', text: 'Hi', ...o });
it('reads a report and leaves out what it does not know', () => {
  expect(readReport(P, file({ chat: 'https://claude.ai/code/project/x', extra: 1 }))).toEqual({ date: '2027-01-01', made: '2027-01-01T18:00:00Z', kinds: ['daily', 'monthly'], title: 'A title', text: 'Hi', chat: 'https://claude.ai/code/project/x' });
  for (const chat of ['https://claude.ai.evil.com/x', 'http://claude.ai/', 'javascript:alert(1)', 'https://a@claude.ai/', 5]) expect(readReport(P, file({ chat }))!.chat).toBeUndefined();
  expect(readReport(P, file({ kinds: ['x', 'weekly'], title: 7 }))).toMatchObject({ kinds: ['weekly'], title: 'Checkup' });
  for (const bad of ['', '{', 'null', '[]', file({ v: 2 }), file({ text: 3 }), file({ text: ' ' })]) expect(readReport(P, bad), bad).toBeNull();
  expect(readReport('reports/2027-02-31.json', file())).toBeNull(); expect(readReport(P, file({ text: 'x'.repeat(3e5) }))!.text.length).toBe(200_000);
  expect(['reports/2027-01-01-b.json', P].every(isReport)).toBe(true); expect(['reports/x.json', 'reports/a/2027-01-01.json', 'ops/2027-01-01.json', P + 'x'].some(isReport)).toBe(false);
});
it('turns Markdown into pieces', () => {
  expect(blocks('# One\ntwo\nthree\n\n---\n> four')).toEqual([{ t: 'h', n: 1, c: ['One'] }, { t: 'p', c: ['two three'] }, { t: 'hr' }, { t: 'quote', c: [{ t: 'p', c: ['four'] }] }]);
  expect(blocks('1. a\n   - b\n   - c\n2. d\n\n- e')).toEqual([{ t: 'list', from: 1, items: [{ c: ['a'], kids: [{ t: 'list', from: undefined, items: [{ c: ['b'], kids: [] }, { c: ['c'], kids: [] }] }] }, { c: ['d'], kids: [] }] }, { t: 'list', from: undefined, items: [{ c: ['e'], kids: [] }] }]);
  expect(blocks('| A | B |\n|---|--:|\n| x | about 5 Kč |\n| y |\n\nend')).toEqual([{ t: 'table', head: [['A'], ['B']], rows: [[['x'], ['about 5 Kč']], [['y'], []]], num: [false, true] }, { t: 'p', c: ['end'] }]);
  expect(blocks('```\n# no\n```\nafter')).toEqual([{ t: 'pre', s: '# no' }, { t: 'p', c: ['after'] }]);
  expect(bits('a **b *c* d** `e` ~~f~~ \\*g')).toEqual(['a ', { t: 'b', c: ['b ', { t: 'i', c: ['c'] }, ' d'] }, ' ', { t: 'code', c: ['e'] }, ' ', { t: 's', c: ['f'] }, ' *g']);
  expect(bits('snake_case_x and 5 * 3 * 2 or 2*3*4')).toEqual(['snake_case_x and 5 * 3 * 2 or 2*3*4']);
});
it('never makes a dangerous link, and shows where a link leads', () => {
  expect(bits('[x](javascript:alert(1)) ![i](https://t.co/p.png) [y](http://a.b) <b>z</b>')).toEqual(['x i y <b>z</b>']);
  expect(bits('[my bank](https://evil.example/a) https://ecb.europa.eu/x.')).toEqual([{ t: 'a', href: 'https://evil.example/a', c: ['my bank'] }, ' (evil.example) ', { t: 'a', href: 'https://ecb.europa.eu/x', c: ['ecb.europa.eu/x'] }, '.']);
});
it('stays quick on nasty text', () => { const t = performance.now(); for (const s of ['*', '_', '[', '`', '- ', '> ', '|', '**a', '| - ', '1 ', '20 Jan ', '\\', '[a](']) { blocks(s.repeat(60000)); blocks((s + '\n').repeat(20000)); veil(s.repeat(60000)); } expect(performance.now() - t).toBeLessThan(15000); }, 60000);
it('hides amounts but not dates, percentages and names', () => {
  const v = (s: string) => veil(s);
  expect(v('You spent 12 345,50 Kč, or €1,200.00, −820 Kč and 5k')).toBe('You spent ••••••• Kč, or €••••••, ••• Kč and •k');
  for (const s of ['On 31 December 2026 and 2026-12-31', 'Trading 212 and the S&P 500 rose 1.2 % in 2026', 'Dec 31, 2026', 'up 15% since March 2026']) expect(v(s)).toBe(s);
  for (const s of ['2026 Kč', '€2026', '2 026 Kč', 'December 25 Kč', 'Dec 25 000 Kč', '12 026', 'CZK 2026', '3 Mar 2026 000 Kč', '2030.50']) expect(v(s), s).not.toMatch(/\d{3}|25/);
  expect(demoReports('2026-12-31').every(x => !/\d ?\d{3}/.test(v(x.r!.text)))).toBe(true);
});
