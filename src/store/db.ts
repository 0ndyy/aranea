// A tiny key-value store in the browser (IndexedDB). It only ever receives locked data and plain settings.
let conn: Promise<IDBDatabase> | null = null;
const db = () => conn ??= new Promise((ok, no) => { const r = indexedDB.open('aranea', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => { conn = null; no(r.error); }; });
const run = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest | void): Promise<T> => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction('kv', mode), q = f(t.objectStore('kv')); t.oncomplete = () => ok(q ? q.result : undefined as T); t.onerror = () => no(t.error); t.onabort = () => no(t.error); }); };
export const get = <T>(k: string) => run<T | undefined>('readonly', s => s.get(k));
export const put = (o: Record<string, unknown>) => run<void>('readwrite', s => { for (const [k, v] of Object.entries(o)) v === undefined ? s.delete(k) : s.put(v, k); });
export const keys = () => run<string[]>('readonly', s => s.getAllKeys() as IDBRequest);
export const wipe = () => run<void>('readwrite', s => { s.clear(); });
