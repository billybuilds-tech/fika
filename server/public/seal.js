// The phone seals every location with AES-256-GCM before it leaves: a 12-byte nonce, then the
// ciphertext with its 16-byte tag, written as base64url. The key is in the link after the #, a
// part of the address that browsers never send to the server. The page seals one thing the same
// way: a contact's "Nimeona", which only her phone and the page can read.

const PURPOSES = {
    profile: new TextEncoder().encode('fika-profile-v1'),
    point: new TextEncoder().encode('fika-point-v1'),
    ack: new TextEncoder().encode('fika-ack-v1'),
};

export function fromBase64url(text) {
    const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

export function toBase64url(bytes) {
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// "#<view token>.<key>": 16 random bytes that find the session, 32 that open it.
export function parseFragment(hash) {
    const match = /^#?([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/.exec(hash);
    return match ? { viewToken: match[1], key: fromBase64url(match[2]) } : null;
}

export function importKey(bytes) {
    return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['decrypt', 'encrypt']);
}

export async function openSealed(key, sealed, purpose) {
    const bytes = fromBase64url(sealed);
    const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: bytes.subarray(0, 12), additionalData: PURPOSES[purpose] },
        key,
        bytes.subarray(12)
    );
    return JSON.parse(new TextDecoder().decode(plain));
}

export async function seal(key, value, purpose) {
    const nonce = crypto.getRandomValues(new Uint8Array(12));
    const body = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: nonce, additionalData: PURPOSES[purpose] },
        key,
        new TextEncoder().encode(JSON.stringify(value))
    );
    const out = new Uint8Array(12 + body.byteLength);
    out.set(nonce);
    out.set(new Uint8Array(body), 12);
    return toBase64url(out);
}

// The same rule the server and the app use for her name: letters, spaces, apostrophes and
// hyphens, at most 40. Anything else, or none, is shown as no name.
const NAME = /^\p{L}[\p{L}\p{M}' -]{0,39}$/u;
export const cleanName = (value) => (typeof value === 'string' ? value.normalize('NFC').trim().replace(/\s+/g, ' ') : '');
export const validName = (value) => NAME.test(value);

// A location is used only when every number in it makes sense.
export function validPoint(value) {
    if (!value || typeof value !== 'object') return null;
    const { lat, lng, acc, bat, t } = value;
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) return null;
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) return null;
    return {
        lat,
        lng,
        acc: Number.isFinite(acc) && acc >= 0 && acc < 100000 ? acc : null,
        bat: Number.isFinite(bat) && bat >= 0 && bat <= 1 ? bat : null,
        t: Number.isSafeInteger(t) ? t : null,
    };
}
