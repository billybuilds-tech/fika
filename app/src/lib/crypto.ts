import { gcm } from '@noble/ciphers/aes.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { getRandomBytes } from 'expo-crypto';
import { fromBase64url, toBase64url } from './base64url';

// Everything the server stores about where someone is gets sealed here first, with AES-256-GCM
// and a key that only the phone and the link hold. The server keeps the result and cannot open
// it. The format matches server/public/seal.js and test-vectors/sealed.json.

// ack: a contact's "Nimeona", sealed by the contacts' page and opened here.
export type Purpose = 'profile' | 'point' | 'ack';

const encoder = new TextEncoder();
const purposeBytes = (purpose: Purpose) => encoder.encode(`fika-${purpose}-v1`);

export function seal(key: Uint8Array, value: unknown, purpose: Purpose, nonce: Uint8Array = getRandomBytes(12)): string {
    if (key.length !== 32 || nonce.length !== 12) throw new Error('Wrong key or nonce size');
    const body = gcm(key, nonce, purposeBytes(purpose)).encrypt(encoder.encode(JSON.stringify(value)));
    const out = new Uint8Array(nonce.length + body.length);
    out.set(nonce);
    out.set(body, nonce.length);
    return toBase64url(out);
}

export function openSealed(key: Uint8Array, sealed: string, purpose: Purpose): unknown {
    const bytes = fromBase64url(sealed);
    if (bytes.length < 12 + 16) throw new Error('Too short');
    const plain = gcm(key, bytes.subarray(0, 12), purposeBytes(purpose)).decrypt(bytes.subarray(12));
    return JSON.parse(new TextDecoder().decode(plain));
}

export function hashToken(token: string): string {
    return toBase64url(sha256(encoder.encode(token)));
}

// Made on the phone, never by the server. The write token proves to the server that a request
// comes from this phone. The view token and the key go in the link for the contacts.
export interface Secrets {
    writeToken: string;
    viewToken: string;
    key: string;
}

export function newSecrets(): Secrets {
    const writeToken = toBase64url(getRandomBytes(32));
    return { writeToken, viewToken: viewTokenFor(writeToken), key: toBase64url(getRandomBytes(32)) };
}

// The view token is made from the write token, so the server can tell that a link belongs to
// the phone registering it, and someone holding only the link cannot register the session first
// and take it over. Must match viewTokenFor in server/src/crypto.js.
const VIEW_LABEL = encoder.encode('fika-view-v1');

export function viewTokenFor(writeToken: string): string {
    const write = fromBase64url(writeToken);
    const input = new Uint8Array(VIEW_LABEL.length + write.length);
    input.set(VIEW_LABEL);
    input.set(write, VIEW_LABEL.length);
    return toBase64url(sha256(input).subarray(0, 16));
}

export const keyBytes = (secrets: Secrets) => fromBase64url(secrets.key);

export function viewerLink(apiUrl: string, secrets: Secrets): string {
    return `${apiUrl}/v#${secrets.viewToken}.${secrets.key}`;
}

// Compares two strings in time that does not depend on where they first differ.
export function sameText(a: string, b: string): boolean {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
}
