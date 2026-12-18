import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { getRandomBytes } from 'expo-crypto';
import { fromBase64url, toBase64url } from './base64url';
import { sameText } from './crypto';
import { t } from './i18n';

// The PIN stops an alert or a trip, so someone who takes the phone cannot quietly switch it off.
// What really protects it is the wait after wrong tries. The stored hash only matters if someone
// copies the app's encrypted storage off the phone; four to six digits would not hold out long
// there whatever the hash, so the cost is kept low enough to feel instant on a cheap phone.

export const PIN_ITERATIONS = 20_000;

export interface PinRecord {
    salt: string;
    hash: string;
    iterations: number;
}

export function pinProblem(pin: string): string | null {
    if (!/^\d{4,6}$/.test(pin)) return t('PIN iwe na tarakimu 4 hadi 6.', 'The PIN needs 4 to 6 digits.');
    if (/^(\d)\1+$/.test(pin)) return t('Usitumie tarakimu moja inayojirudia.', 'Do not use one digit over and over.');
    const digits = [...pin].map(Number);
    const step = digits[1] - digits[0];
    if (Math.abs(step) === 1 && digits.every((d, i) => i === 0 || d - digits[i - 1] === step)) {
        return t('Usitumie tarakimu zinazofuatana kama 1234.', 'Do not use digits in a row like 1234.');
    }
    return null;
}

async function derive(pin: string, salt: Uint8Array, iterations: number): Promise<string> {
    return toBase64url(await pbkdf2Async(sha256, pin, salt, { c: iterations, dkLen: 32 }));
}

export async function makePinRecord(pin: string, salt: Uint8Array = getRandomBytes(16)): Promise<PinRecord> {
    return { salt: toBase64url(salt), hash: await derive(pin, salt, PIN_ITERATIONS), iterations: PIN_ITERATIONS };
}

export async function pinMatches(pin: string, record: PinRecord): Promise<boolean> {
    return sameText(await derive(pin, fromBase64url(record.salt), record.iterations), record.hash);
}

// Five tries free, then 30 seconds, doubling up to 15 minutes. Raising an SOS never waits.
export function lockoutMs(failures: number): number {
    if (failures < 5) return 0;
    return Math.min(30_000 * 2 ** (failures - 5), 15 * 60_000);
}
