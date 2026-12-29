import { useEffect, useRef, useState } from 'preact/hooks';
import { create, eraseDevice, hasPasskey, join, startDemo, unlock, unlockPasskey } from '../store/app.ts';
import { newPassphrase, newRecovery, tidyCode, tidyPass } from '../store/crypto.ts';
import { Btn, Danger, Go, Logo, Text } from './bits.tsx';
import { REPO_OK, tidyRepo, TokenHelp } from './settings.tsx';

export function Welcome() {
  const [step, setStep] = useState<'hi' | 'pass' | 'code' | 'check' | 'join'>('hi'), [pass, setPass] = useState(newPassphrase()), [own, setOwn] = useState(false), [code] = useState(newRecovery()), [again, setAgain] = useState(''), [tail, setTail] = useState(''), [repo, setRepo] = useState(''), [token, setToken] = useState(''), [key, setKey] = useState('');
  const back = (s: typeof step) => <Btn on={() => setStep(s)}>Back</Btn>, secure = typeof crypto !== 'undefined' && !!crypto.subtle && typeof indexedDB !== 'undefined';
  return <div class="start"><div><Logo h={26} />
    {!secure ? <p class="bad">This browser can't lock data safely. Open Aranea in an up-to-date Chrome.</p> : step === 'hi' ? <><p class="t15 mut">All your money in one place, locked with a key only you have.</p><Btn solid on={() => setStep('pass')}>Start fresh</Btn><Btn on={() => setStep('join')}>I already use Aranea</Btn><Btn on={startDemo}>Look around with made-up numbers</Btn></>
    : step === 'pass' ? <><h1>Your passphrase</h1><p>You'll type this to open Aranea. Write it down now.</p>{own ? <Text l="At least 14 characters" v={pass} on={setPass} auto="new-password" /> : <div class="code">{pass}</div>}<div class="row wrap g8"><Btn on={() => { setPass(newPassphrase()); setOwn(false); }}>Different words</Btn><Btn on={() => { setOwn(true); setPass(''); }}>Type my own</Btn></div><Btn solid disabled={tidyPass(pass).length < 14} on={() => setStep('code')}>I wrote it down</Btn>{back('hi')}</>
    : step === 'code' ? <><h1>Your recovery code</h1><p>This gets you back in if you forget the passphrase. Write it on paper and keep it at home, not in your phone.</p><div class="code mono">{code}</div><p class="bad">If you lose both, nobody can open your data. Not GitHub, not Claude.</p><Btn solid on={() => setStep('check')}>I wrote it on paper</Btn>{back('pass')}</>
    : step === 'check' ? <><h1>Quick check</h1><Text l="Type the passphrase" v={again} on={setAgain} type="password" /><Text l="The last five characters of the recovery code" v={tail} on={setTail} /><Go t="Open Aranea" busy="Making your keys" on={async () => { if (tidyPass(again) !== tidyPass(pass)) throw new Error("The passphrase doesn't match what you wrote down."); if (tidyCode(tail) !== code.slice(-5)) throw new Error("The recovery code doesn't match. Check the last group."); await create(pass, code); }} />{back('code')}</>
    : <><h1>Add this device</h1><Text l="Private data repository" v={repo} on={setRepo} ph="yourname/aranea-data" type="url" /><TokenHelp repo={tidyRepo(repo)} /><Text l="Token" v={token} on={setToken} type="password" ph="github_pat_…" /><Text l="Passphrase or recovery code" v={key} on={setKey} type="password" /><Go t="Open my data" busy="Unlocking" disabled={!REPO_OK.test(tidyRepo(repo)) || !token.trim() || !key.trim()} on={() => join({ repo: tidyRepo(repo), token: token.trim() }, key)} /><p class="t13 mut">Make a separate token for each device, so you can cancel only one if you lose it.</p>{back('hi')}</>}
  </div></div>;
}
export function Locked() {
  const [t, setT] = useState(''), [more, setMore] = useState(false), form = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!hasPasskey.value) form.current?.querySelector('input')?.focus(); }, []);
  return <div class="start"><div ref={form}><Logo h={26} />{hasPasskey.value ? <Go t="Unlock" busy="Waiting for your device" on={async () => { try { await unlockPasskey(); } catch (e) { throw new Error(e instanceof Error && e.message.startsWith('The device') ? e.message : "That didn't work. Try again or type the passphrase."); } }} /> : null}
    <form class="col g12" onSubmit={e => { e.preventDefault(); (e.currentTarget.querySelector('.btn') as HTMLButtonElement)?.click(); }}><Text l="Passphrase" v={t} on={setT} type="password" auto="current-password" /><Go t={hasPasskey.value ? 'Unlock with the passphrase' : 'Unlock'} solid={!hasPasskey.value} busy="Unlocking" disabled={!t.trim()} on={() => unlock(t)} /></form>
    {more ? <><p class="t13 mut">Type your recovery code in the same field. It opens Aranea too, and then you can set a new passphrase in Accounts and settings.</p><Danger t="Erase this device and start again" sure="Tap again to erase everything here" on={() => void eraseDevice()} /></> : <button type="button" class="more mut" onClick={() => setMore(true)}>Forgot it?</button>}</div></div>;
}
