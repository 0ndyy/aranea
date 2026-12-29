// Opens the built app in Chrome for checks. Set CHROME to use another browser.
import { chromium } from 'playwright-core'; import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname } from 'node:path';
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
export async function start() {
  const root = new URL('../../dist', import.meta.url).pathname, srv = createServer(async (q, r) => { const p = new URL(q.url, 'http://x').pathname; try { const f = await readFile(root + (p === '/' ? '/index.html' : p)); r.writeHead(200, { 'content-type': T[extname(p === '/' ? '.html' : p) || '.html'] ?? 'application/octet-stream' }); r.end(f); } catch { r.writeHead(404); r.end(); } });
  await new Promise(z => srv.listen(0, '127.0.0.1', z)); const url = `http://localhost:${srv.address().port}/`, browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errors = []; const open = async (o = {}) => { const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'cs-CZ', timezoneId: 'Europe/Prague', ...o }); await c.route(u => u.hostname !== 'localhost', r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => errors.push(String(e))); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); }); return p; };
  return { url, open, errors, stop: async () => { await browser.close(); srv.close(); } };
}
