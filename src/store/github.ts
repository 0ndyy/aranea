// The few GitHub calls sync needs. The token can reach one private repository and nothing else.
import { b64, unb64 } from './crypto.ts';
export interface Remote { repo: string; token: string }
export class SyncError extends Error { constructor(m: string, public status = 0) { super(m); } }
export function github(r: Remote, f: typeof fetch = (...a) => fetch(...a)) {
  const call = async (path: string, init: RequestInit = {}, raw = false) => {
    let q: Response;
    try { q = await f(`https://api.github.com/repos/${r.repo}${path}`, { ...init, cache: 'no-store', headers: { Authorization: `Bearer ${r.token}`, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } }); }
    catch { throw new SyncError('No connection to GitHub. Everything is saved here and will sync later.'); }
    if (q.ok) return q;
    if (q.status === 401) throw new SyncError('GitHub no longer accepts the token. Make a new one and connect again.', 401);
    if (q.status === 403 || q.status === 429) throw new SyncError("GitHub refused. The token may lack write access to the repository's contents.", q.status);
    if (q.status === 404) throw new SyncError("GitHub can't find the repository, or the token can't reach it.", 404);
    throw new SyncError(`GitHub answered with an error (${q.status}).`, q.status);
  };
  return {
    info: async () => await (await call('')).json() as { private: boolean; default_branch: string; permissions?: { push?: boolean } },
    /** Every file with its fingerprint. An empty repository gives an empty list. */
    list: async (branch = 'HEAD') => { try { const j = await (await call(`/git/trees/${encodeURIComponent(branch)}?recursive=1`)).json() as { sha: string; truncated: boolean; tree: { path: string; sha: string; type: string }[] }; return new Map(j.tree.filter(t => t.type === 'blob').map(t => [t.path, t.sha])); } catch (e) { if (e instanceof SyncError && (e.status === 404 || e.status === 409)) return new Map<string, string>(); throw e; } },
    read: async (sha: string) => new Uint8Array(await (await call(`/git/blobs/${sha}`, {}, true)).arrayBuffer()),
    write: async (path: string, data: Uint8Array, sha?: string) => {
      for (let i = 0; ; i++) try { await call(`/contents/${path.split('/').map(encodeURIComponent).join('/')}`, { method: 'PUT', body: JSON.stringify({ message: 'Sync', content: b64(data), ...(sha ? { sha } : {}) }) }); return; }
      catch (e) { if (!(e instanceof SyncError) || e.status !== 409 || i >= 4) throw e; await new Promise(z => setTimeout(z, 300 * 2 ** i + Math.random() * 300)); }
    },
    /** Adds and removes many files in a single step, so no moment exists where data is missing. Fails when someone else wrote meanwhile. */
    swap: async (build: (list: Map<string, string>) => Promise<{ add: { path: string; data: Uint8Array }[]; remove: string[] }>, on = '') => {
      const branch = on || (await (await call('')).json()).default_branch as string, head = (await (await call(`/git/ref/heads/${branch}`)).json()).object.sha as string, base = (await (await call(`/git/commits/${head}`)).json()).tree.sha as string;
      const j = await (await call(`/git/trees/${base}?recursive=1`)).json() as { tree: { path: string; sha: string; type: string }[] }, list = new Map(j.tree.filter(t => t.type === 'blob').map(t => [t.path, t.sha]));
      const post = async (p: string, body: unknown) => (await (await call(p, { method: 'POST', body: JSON.stringify(body) })).json()).sha as string;
      const { add, remove } = await build(list), put: { path: string; sha: string }[] = []; for (const f of add) put.push({ path: f.path, sha: await post('/git/blobs', { content: b64(f.data), encoding: 'base64' }) });
      const row = (path: string, sha: string | null) => ({ path, mode: '100644', type: 'blob', sha });
      const tree = await post('/git/trees', { base_tree: base, tree: [...put.map(f => row(f.path, f.sha)), ...remove.filter(x => list.has(x) && !put.some(f => f.path === x)).map(x => row(x, null))] });
      const commit = await post('/git/commits', { message: 'Tidy up', tree, parents: [head] });
      await call(`/git/refs/heads/${branch}`, { method: 'PATCH', body: JSON.stringify({ sha: commit, force: false }) });
    },
  };
}
export type GitHub = ReturnType<typeof github>;
export { unb64 };
