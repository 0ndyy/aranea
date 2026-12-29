/** Bank files come in several text encodings. Picks the one that reads cleanly. */
export function decode(bytes: Uint8Array): string {
  const dec = (e: string, fatal = false) => new TextDecoder(e, { fatal }).decode(bytes);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return dec('utf-16le').replace(/^\ufeff/, '');
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return dec('utf-16be').replace(/^\ufeff/, '');
  const head = bytes.subarray(0, 400); let zeros = 0; for (let i = 1; i < head.length; i += 2) if (!head[i]) zeros++;
  if (head.length > 8 && zeros > head.length / 5) return dec('utf-16le');
  try { return dec('utf-8', true).replace(/^\ufeff/, ''); } catch { return dec('windows-1250'); }
}
export function parseCsv(text: string): string[][] {
  const first = text.split(/\r?\n/).filter(l => l.trim()).slice(0, 12).join('\n');
  const count = (d: string) => { let q = '', n = 0; for (const c of first) { if (q) { if (c === q) q = ''; } else if (c === '"') q = c; else if (c === d) n++; } return n; };
  const sep = [';', ',', '\t', '|'].map(d => [count(d), d] as const).sort((a, b) => b[0] - a[0])[0][1];
  const quote = !text.includes('"') && new RegExp(`(^|\\n)'[^'\\n]*'${sep === '|' ? '\\|' : sep}`).test(text) ? "'" : '"';
  const rows: string[][] = []; let row: string[] = [], cell = '', q = false, fresh = true;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === quote) { if (text[i + 1] === quote) { cell += quote; i++; } else q = false; } else cell += c; }
    else if (c === quote && fresh) { q = true; fresh = false; }
    else if (c === sep) { row.push(cell); cell = ''; fresh = true; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); if (row.some(x => x.trim())) rows.push(row); row = []; cell = ''; fresh = true; }
    else { cell += c; if (c !== ' ') fresh = false; }
  }
  row.push(cell); if (row.some(x => x.trim())) rows.push(row);
  return rows.map(r => r.map(x => x.trim()));
}
