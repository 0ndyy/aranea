import { defineConfig, type Plugin } from 'vite';
import { createHash } from 'node:crypto';

/** Writes sw.js, which keeps the app itself on the device so it opens without internet. Data is never cached by it. */
const offline = (): Plugin => ({ name: 'offline', apply: 'build', generateBundle(_, bundle) {
  const files = Object.keys(bundle).filter(f => f !== 'index.html' && !/cyrillic|vietnamese|-extra-|italic/.test(f)), v = createHash('sha256').update(files.sort().join()).digest('hex').slice(0, 12);
  this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const C='aranea-${v}',F=${JSON.stringify(['./', './manifest.webmanifest', './icon.svg', './icon-192.png', ...files.map(f => './' + f)])};
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
if(e.request.mode==='navigate')e.respondWith(fetch(e.request).then(r=>{if(r.ok){const c=r.clone();e.waitUntil(caches.open(C).then(x=>x.put('./',c)))}return r}).catch(()=>caches.match('./')));
else e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)))});` });
} });
export default defineConfig({ base: './', plugins: [offline()], oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } }, build: { target: 'es2022', modulePreload: { polyfill: false }, assetsInlineLimit: 0 } });
