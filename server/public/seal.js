// The phone seals every location with AES-256-GCM before it leaves: a 12-byte nonce, then the
// ciphertext with its 16-byte tag, written as base64url. The key is in the link after the #, a
// part of the address that browsers never send to the server.

const PURPOSES = {
    profile: new TextEncoder().encode('salama-profile-v1'),
    point: new TextEncoder().encode('salama-point-v1'),
};

export function fromBase64url(text) {
    const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

// "#<view token>.<key>": 16 random bytes that find the session, 32 that open it.
export function parseFragment(hash) {
    const match = /^#?([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/.exec(hash);
    return match ? { viewToken: match[1], key: fromBase64url(match[2]) } : null;
}

export function importKey(bytes) {
    return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['decrypt']);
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
