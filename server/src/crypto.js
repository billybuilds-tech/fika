import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes } from 'node:crypto';

// Tokens are stored only as SHA-256 hashes. They are 128 or 256 random bits made on the phone,
// so a plain hash is enough: there is nothing to guess, only a database copy to make useless.
export function hashToken(token) {
    return createHash('sha256').update(token, 'utf8').digest('base64url');
}

// The view token in a link is made from the session's write token. That lets the server check,
// when a phone registers a session, that the link belongs to that phone. Someone who only has
// the link cannot work back to the write token, so cannot register the session before the
// phone does and take it over. Must match viewTokenFor in app/src/lib/crypto.ts.
export function viewTokenFor(writeToken) {
    return createHash('sha256')
        .update('fika-view-v1')
        .update(Buffer.from(writeToken, 'base64url'))
        .digest()
        .subarray(0, 16)
        .toString('base64url');
}

export function newVaultKey() {
    return randomBytes(32).toString('base64url');
}

// The vault seals what the server must be able to read back later: the phone numbers and the
// link for a trip, and text messages waiting to be sent. A copy of the database alone does not
// reveal them; the key lives in the environment, not on the disk.
const AAD = Buffer.from('fika-vault-v1');

export function createVault(keyText) {
    const key = Buffer.from(keyText, 'base64url');
    if (key.length !== 32) throw new Error('The vault key must be 32 bytes');
    const tagKey = Buffer.from(hkdfSync('sha256', key, Buffer.alloc(0), 'fika-tag-v1', 32));

    return {
        // A keyed hash for values few enough to try one by one, such as Tanzanian phone numbers.
        // A plain SHA-256 of a number could be reversed by hashing every possible number; this
        // one cannot be without the vault key.
        tag(text) {
            return createHmac('sha256', tagKey).update(text, 'utf8').digest('base64url');
        },
        seal(value) {
            const iv = randomBytes(12);
            const cipher = createCipheriv('aes-256-gcm', key, iv).setAAD(AAD);
            const body = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
            return Buffer.concat([iv, body, cipher.getAuthTag()]).toString('base64url');
        },
        open(sealed) {
            const bytes = Buffer.from(sealed, 'base64url');
            if (bytes.length < 29) throw new Error('Sealed value is too short');
            const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12)).setAAD(AAD);
            decipher.setAuthTag(bytes.subarray(bytes.length - 16));
            const text = Buffer.concat([decipher.update(bytes.subarray(12, bytes.length - 16)), decipher.final()]);
            return JSON.parse(text.toString('utf8'));
        },
    };
}
