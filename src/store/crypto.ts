// Locking and unlocking. Uses age (an established open format) for everything that leaves the device.
import { Decrypter, Encrypter, generateX25519Identity, identityToRecipient } from 'age-encryption';
import { wordlist } from '@scure/bip39/wordlists/english.js';

/** Everything secret, kept in memory only while the app is unlocked. */
export interface Secrets { v: 1; identity: string; recipient: string; sign: string; verify: string }
export const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
export const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0));
const enc = new TextEncoder(), dec = new TextDecoder();
export const utf8 = (s: string) => enc.encode(s);
const buf = (u: Uint8Array) => u as Uint8Array<ArrayBuffer>;

export async function newSignKey() {
  const k = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']) as CryptoKeyPair;
  return { sign: b64(new Uint8Array(await crypto.subtle.exportKey('pkcs8', k.privateKey))), verify: b64(new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey))) };
}
export async function newSecrets(): Promise<Secrets> {
  const identity = await generateX25519Identity();
  return { v: 1, identity, recipient: await identityToRecipient(identity), ...await newSignKey() };
}
const pick = (n: number) => { const lim = Math.floor(2 ** 32 / n) * n, a = new Uint32Array(1); do crypto.getRandomValues(a); while (a[0] >= lim); return a[0] % n; };
export const newPassphrase = () => Array.from({ length: 6 }, () => wordlist[pick(wordlist.length)]).join(' ');
const ABC = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
export const newRecovery = () => Array.from({ length: 6 }, () => Array.from({ length: 5 }, () => ABC[pick(ABC.length)]).join('')).join('-');
/** Forgives extra spaces and capitals, which phone keyboards like to add. */
export const tidyPass = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
/** Why a passphrase someone made up is too easy to guess, or an empty text when it's fine. The locked keys also lie on GitHub, so this is what protects them there. */
export function weakPass(s: string): string { const t = tidyPass(s); return t.length < 14 ? 'Use at least 14 characters' : new Set(t.replace(/\s/g, '')).size < 8 || /^(.{1,7}?)\1+.{0,6}$/.test(t) ? 'Too much repeats in it' : /^\d+$/.test(t.replace(/\W/g, '')) ? 'Numbers alone are easy to guess' : ''; }
export const tidyCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

export async function wrap(s: Secrets, secret: string, logN = 17): Promise<string> { const e = new Encrypter(); e.setScryptWorkFactor(logN); e.setPassphrase(secret); return b64(await e.encrypt(JSON.stringify(s))); }
export async function unwrap(data: string, secret: string): Promise<Secrets> { const d = new Decrypter(); d.addPassphrase(secret); return JSON.parse(await d.decrypt(unb64(data), 'text')); }

export async function seal(data: Uint8Array | string, recipient: string) { const e = new Encrypter(); e.addRecipient(recipient); return e.encrypt(data); }
export async function open(data: Uint8Array, identity: string) { const d = new Decrypter(); d.addIdentity(identity); return d.decrypt(data); }
export async function signature(path: string, data: Uint8Array, sign: string) { const k = await crypto.subtle.importKey('pkcs8', unb64(sign), 'Ed25519', false, ['sign']); return b64(new Uint8Array(await crypto.subtle.sign('Ed25519', k, buf(await signed(path, data))))); }
export async function verified(path: string, data: Uint8Array, sig: string, verify: string) { try { const k = await crypto.subtle.importKey('raw', unb64(verify), 'Ed25519', false, ['verify']); return await crypto.subtle.verify('Ed25519', k, unb64(sig), buf(await signed(path, data))); } catch { return false; } }
/** The file's place is signed too, so a real file can't be passed off as another one. */
async function signed(path: string, data: Uint8Array) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', buf(data))), p = utf8('aranea1\n' + path + '\n'), o = new Uint8Array(p.length + h.length); o.set(p); o.set(h, p.length); return o; }

// On the device itself: AES-GCM with a key made from the private key, so it exists only while unlocked.
export const localKeyOf = async (s: Secrets) => new Uint8Array(await crypto.subtle.digest('SHA-256', utf8('aranea local\n' + s.identity)));
const aes = (raw: Uint8Array) => crypto.subtle.importKey('raw', buf(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);
export async function lockBytes(data: Uint8Array, key: Uint8Array) { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(key), buf(data))), o = new Uint8Array(12 + c.length); o.set(iv); o.set(c, 12); return o; }
export async function unlockBytes(data: Uint8Array, key: Uint8Array) { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf(data.subarray(0, 12)) }, await aes(key), buf(data.subarray(12)))); }
export const toText = (u: Uint8Array) => dec.decode(u);

// ---- fingerprint, face or Windows Hello: the device's own passkey gives a key that unlocks a copy of Secrets
// It has to be a passkey the phone keeps by itself (residentKey): Android gives keys only with those.
const SALT = utf8('aranea unlock v1');
const prfKey = async (out: BufferSource) => new Uint8Array(await crypto.subtle.digest('SHA-256', out));
export const canPasskey = async () => location.protocol === 'https:' || location.hostname === 'localhost' ? !!(await window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.()) : false;
const prfOf = (c: Credential | null) => (c as PublicKeyCredential | null)?.getClientExtensionResults() as { prf?: { enabled?: boolean; results?: { first?: BufferSource } } } | undefined;
export async function passkeyWrap(s: Secrets): Promise<{ id: string; data: string }> {
  const c = await navigator.credentials.create({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: 'Aranea' }, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'Aranea', displayName: 'Aranea' }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', requireResidentKey: true, userVerification: 'required' }, extensions: { prf: { eval: { first: SALT } } } as AuthenticationExtensionsClientInputs } }) as PublicKeyCredential;
  // Phones often say nothing about the key while the passkey is made and hand it over only at the next touch, so it's always asked for before giving up.
  const id = b64(new Uint8Array(c.rawId)), first = prfOf(c)?.prf?.results?.first ?? await passkeySecret(id);
  return { id, data: b64(await lockBytes(utf8(JSON.stringify(s)), await prfKey(first))) };
}
async function passkeySecret(id: string): Promise<BufferSource> {
  const c = await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: 'public-key', id: unb64(id) }], userVerification: 'required', extensions: { prf: { eval: { first: SALT } } } as AuthenticationExtensionsClientInputs } });
  const r = prfOf(c)?.prf?.results?.first; if (!r) throw new Error("This phone saved a passkey but gave no key with it, so it can't unlock the app. On Android, set Google Password Manager as the place for passkeys (Settings, Passwords, passkeys and accounts), then try again. The passphrase always works."); return r;
}
export async function passkeyUnwrap(p: { id: string; data: string }): Promise<Secrets> { return JSON.parse(toText(await unlockBytes(unb64(p.data), await prfKey(await passkeySecret(p.id))))); }
