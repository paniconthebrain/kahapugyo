// The locked tab. Everything is encrypted here in the page with AES-256-GCM, using a key
// made from the master password (PBKDF2-SHA256). The server and the saved file only ever
// see scrambled text, and the master password is never saved anywhere.
const ROUNDS = 600000, AAD = new TextEncoder().encode('kaha-vault-1');
const b64 = b => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s); };
const raw = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const rnd = n => crypto.getRandomValues(new Uint8Array(n));

async function makeKey(master, salt, rounds) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(master.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function seal(lock, items) {
  const iv = rnd(12), ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: AAD }, lock.key, new TextEncoder().encode(JSON.stringify(items)));
  return { v: 1, rounds: lock.rounds, salt: lock.salt, iv: b64(iv), ct: b64(ct) };
}
export async function create(master) {
  const salt = rnd(16);
  return { key: await makeKey(master, salt, ROUNDS), salt: b64(salt), rounds: ROUNDS };
}
const read = async (key, v) => JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw(v.iv), additionalData: AAD }, key, raw(v.ct))));
// Throws when the master password is wrong or the saved text was changed.
export async function unlock(master, v) {
  const key = await makeKey(master, raw(v.salt), v.rounds);
  return { lock: { key, salt: v.salt, rounds: v.rounds }, items: await read(key, v), ct: v.ct };
}
// Reads a newer copy with the key that is already open. Throws when the master password was changed since.
export async function again(lock, v) {
  if (v?.salt !== lock.salt) throw new Error('The master password was changed.');
  return read(lock.key, v);
}
export function password(n = 20) {
  const set = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%*-_=+', top = 256 - 256 % set.length;
  let s = '';
  while (s.length < n) for (const x of rnd(n)) if (x < top && s.length < n) s += set[x % set.length];
  return s;
}
