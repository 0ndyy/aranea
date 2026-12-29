import { useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { addPasskey, changePass, changeRecovery, connect, disconnect, eraseDevice, hasPasskey, isDemo, jobKeys, lock, money, patch, removePasskey, save, syncing, syncNow } from '../store/app.ts';
import { canPasskey, newPassphrase, newRecovery } from '../store/crypto.ts';
import { Btn, Card, Danger, Go, Head, Line, Seg, Text } from './bits.tsx';
import { closeSheet, openSheet, say } from './nav.ts';

const passkeyOk = signal(false); void canPasskey().then(x => { passkeyOk.value = x; }).catch(() => {});
/** Set when the browser offers to install the app. */
export const installer = signal<(Event & { prompt: () => Promise<void> }) | null>(null); addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer.value = e as never; }); addEventListener('appinstalled', () => { installer.value = null; });
const A = ({ h, children }: { h: string; children: any }) => <a href={h} target="_blank" rel="noopener noreferrer">{children}</a>;
export const tidyRepo = (s: string) => s.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$|\/$/g, '');
export const REPO_OK = /^[\w.-]+\/[\w.-]+$/;
export const TokenHelp = ({ repo }: { repo: string }) => <ol style="margin:0;padding-left:20px;line-height:1.6" class="t13"><li>Open <A h="https://github.com/settings/personal-access-tokens/new">GitHub's new token page</A>.</li><li>Name it Aranea and pick the longest expiry you're fine with.</li><li>Under Repository access choose <strong>Only select repositories</strong> and pick {REPO_OK.test(repo) ? repo.split('/')[1] : 'your private data repository'}.</li><li>Under Permissions, add <strong>Contents</strong> and set it to <strong>Read and write</strong>. Nothing else.</li><li>Generate it, copy it and paste it here.</li></ol>;

function Connect() {
  const [r, setR] = useState(''), [t, setT] = useState(''), repo = tidyRepo(r);
  return <><Text l="Private data repository" v={r} on={setR} ph="yourname/aranea-data" type="url" /><TokenHelp repo={repo} /><Text l="Token" v={t} on={setT} type="password" ph="github_pat_…" /><p class="t13 mut">The token stays locked on this device. It only opens this one repository, which holds nothing readable.</p><Go t="Connect" busy="Connecting" disabled={!REPO_OK.test(repo) || !t.trim()} on={async () => { await connect({ repo, token: t.trim() }); closeSheet(); say(syncing.value.error ? 'Connected, but the first sync failed' : 'Connected and synced'); }} /></>;
}
function Broker() {
  const [ok, setOk] = useState(false), k = jobKeys.value, repo = syncing.value.repo, sec = `https://github.com/${repo}/settings/secrets/actions/new`;
  if (!k?.sign) return <p>Do this on the device where you first set up Aranea. The key it needs is only there.</p>;
  return <><ol style="margin:0;padding-left:20px;line-height:1.6"><li>In Trading 212, open Settings, then API, and make a new key. Allow only <strong>Account data</strong> and <strong>Portfolio</strong>. Never allow orders.</li><li>On <A h={sec}>GitHub's new secret page</A>, save the key with the name <strong>T212_KEY</strong>.</li><li>Do the same with the secret, named <strong>T212_SECRET</strong>.</li><li>Press Copy below and save that as <strong>JOB_SIGN_KEY</strong>. It proves that an update really came from your own daily job.</li><li>Open <A h={`https://github.com/${repo}/actions/workflows/daily.yml`}>the daily update</A> and press Run workflow.</li></ol>
    <Btn on={async () => { await navigator.clipboard.writeText(k.sign); setOk(true); }}>{ok ? 'Copied' : 'Copy JOB_SIGN_KEY'}</Btn><p class="t13 mut">Paste these only on GitHub, never into a chat. Aranea itself never sees your Trading 212 key.</p>
    <Go t="I've done this" on={async () => { await save([{ t: 'account', id: 't212', v: { name: 'Trading 212', kind: 'broker', cur: 'EUR' } }]); closeSheet(); say('Trading 212 appears after the first update'); void syncNow(); }} /></>;
}
export function SyncCard() {
  const s = syncing.value, m = money.value; if (isDemo.value) return <Card cls="pad16"><h2>Sync</h2><p class="mut">Not available with made-up numbers.</p></Card>;
  if (!s.on) return <Card cls="pad16"><h2>Sync</h2><p class="mut">Keeps your phone and laptop the same, and brings in Trading 212 every day. Everything is locked before it leaves this device.</p><Btn solid on={() => openSheet('Connect your storage', () => <Connect />)}>Connect GitHub storage</Btn></Card>;
  return <Card cls="pad16"><Head t="Sync"><span class="t13 mut">{s.busy ? 'Syncing' : s.error ? 'Not synced' : s.last ? 'Synced at ' + new Date(s.last).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' }) : 'On'}</span></Head>{s.error ? <p class="bad" role="alert">{s.error}</p> : null}{s.bad ? <p class="bad">{s.bad} file{s.bad === 1 ? " wasn't" : "s weren't"} written by your devices, so Aranea ignored {s.bad === 1 ? 'it' : 'them'}. If you didn't touch the repository, check who can reach your GitHub account.</p> : null}
    <div class="lines"><Line plain a="Storage" b={s.repo} /></div><div class="row wrap g8"><Btn disabled={s.busy} on={() => void syncNow()}>Sync now</Btn>{m.brokers.some(b => m.snapDate(b.id)) ? null : <Btn on={() => openSheet('Connect Trading 212', () => <Broker />)}>Connect Trading 212</Btn>}<Danger t="Disconnect" sure="Tap again, data stays here" on={() => void disconnect()} /></div></Card>;
}
function NewPass() { const [p, setP] = useState(newPassphrase()), [own, setOwn] = useState(false), ok = p.trim().length >= 14; return <>{own ? <Text l="New passphrase, at least 14 characters" v={p} on={setP} type="text" auto="new-password" /> : <div class="code">{p}</div>}<div class="row wrap g8"><Btn on={() => { setP(newPassphrase()); setOwn(false); }}>Different words</Btn><Btn on={() => { setOwn(true); setP(''); }}>Type my own</Btn></div><p class="t13 mut">Write it down before you save. Your other devices take the new one at their next sync.</p><Go t="I wrote it down, use it" busy="Locking" disabled={!ok} on={async () => { await changePass(p); closeSheet(); say('Passphrase changed'); }} /></>; }
function NewCode() { const [c] = useState(newRecovery()); return <><p>Write this on paper. It replaces the old code.</p><div class="code mono">{c}</div><Go t="I wrote it down, use it" busy="Locking" on={async () => { await changeRecovery(c); closeSheet(); say('Recovery code changed'); }} /></>; }
export function Security() {
  const m = money.value; if (isDemo.value) return null; const [e, setE] = useState('');
  return <Card cls="pad16"><Head t="Lock"><Btn on={lock}>Lock now</Btn></Head><div class="col g6"><span class="t13 mut">Lock by itself after</span><Seg label="Lock after" items={[['1', '1 min'], ['5', '5 min'], ['30', '30 min']]} value={String(m.settings.lockMin ?? 5)} on={k => void patch('settings', 'settings', { lockMin: +k })} /></div>
    <div class="lines">{passkeyOk.value ? <Line plain a="Fingerprint or device unlock" b={hasPasskey.value ? 'On' : 'Turn on'} on={async () => { setE(''); try { if (hasPasskey.value) { await removePasskey(); say('Turned off'); } else { await addPasskey(); say('Next time, unlock with your finger'); } } catch (x) { setE(x instanceof Error && x.name !== 'NotAllowedError' ? x.message : 'Not turned on. You can try again.'); } }} /> : null}<Line plain a="Change the passphrase" on={() => openSheet('New passphrase', () => <NewPass />)} /><Line plain a="Make a new recovery code" on={() => openSheet('New recovery code', () => <NewCode />)} />{installer.value ? <Line plain a="Install the app" b="Install" on={() => { void installer.value?.prompt(); installer.value = null; }} /> : null}</div>{e ? <p class="t13 bad" role="alert">{e}</p> : null}
    <Danger t="Erase Aranea from this device" sure={syncing.value.on ? 'Tap again. Your GitHub copy stays' : 'Tap again. There is no other copy!'} on={() => void eraseDevice()} /></Card>;
}
