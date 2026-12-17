import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

// Tokens are stored only as SHA-256 hashes. They are 128 or 256 random bits made on the phone,
// so a plain hash is enough: there is nothing to guess, only a database copy to make useless.
export function hashToken(token) {
    return createHash('sha256').update(token, 'utf8').digest('base64url');
}

export function newVaultKey() {
    return randomBytes(32).toString('base64url');
}

// The vault seals what the server must be able to read back later: the phone numbers and the
// link for a trip, and text messages waiting to be sent. A copy of the database alone does not
// reveal them; the key lives in the environment, not on the disk.
const AAD = Buffer.from('salama-vault-v1');

export function createVault(keyText) {
    const key = Buffer.from(keyText, 'base64url');
    if (key.length !== 32) throw new Error('The vault key must be 32 bytes');

    return {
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
