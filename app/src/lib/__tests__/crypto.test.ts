import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromBase64url, toBase64url } from '../base64url';
import { hashToken, newSecrets, openSealed, sameText, seal, viewerLink, viewTokenFor } from '../crypto';

jest.mock('expo-crypto', () => ({
    getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)),
}));

const vector = JSON.parse(readFileSync(join(__dirname, '../../../../test-vectors/sealed.json'), 'utf8'));

describe('sealing', () => {
    it('matches the shared test vector byte for byte, so the viewer page can open it', () => {
        const key = fromBase64url(vector.key);
        const profile = seal(key, JSON.parse(vector.profile.plaintext), 'profile', fromBase64url(vector.profile.nonce));
        const point = seal(key, JSON.parse(vector.point.plaintext), 'point', fromBase64url(vector.point.nonce));
        expect(profile).toBe(vector.profile.sealed);
        expect(point).toBe(vector.point.sealed);
    });

    it('uses a new nonce every time', () => {
        const key = new Uint8Array(32);
        expect(seal(key, { a: 1 }, 'point')).not.toBe(seal(key, { a: 1 }, 'point'));
    });

    it('refuses a key or nonce of the wrong size', () => {
        expect(() => seal(new Uint8Array(16), {}, 'point')).toThrow();
        expect(() => seal(new Uint8Array(32), {}, 'point', new Uint8Array(8))).toThrow();
    });

    it('opens a "Nimeona" sealed by the contacts\' page, and only as one', () => {
        const key = fromBase64url(vector.key);
        expect(openSealed(key, vector.ack.sealed, 'ack')).toEqual(JSON.parse(vector.ack.plaintext));
        expect(() => openSealed(key, vector.ack.sealed, 'point')).toThrow();
        expect(() => openSealed(new Uint8Array(32), vector.ack.sealed, 'ack')).toThrow();
        expect(() => openSealed(key, 'AAAA', 'ack')).toThrow();
    });
});

describe('base64url', () => {
    it('round-trips any length and matches Node', () => {
        for (let n = 0; n < 70; n += 1) {
            const bytes = new Uint8Array(randomBytes(n));
            const text = toBase64url(bytes);
            expect(text).toBe(Buffer.from(bytes).toString('base64url'));
            expect(Array.from(fromBase64url(text))).toEqual(Array.from(bytes));
        }
    });

    it('rejects characters outside the alphabet', () => {
        expect(() => fromBase64url('ab+/')).toThrow();
        expect(() => fromBase64url('abcde')).toThrow();
    });
});

describe('secrets and links', () => {
    it('makes tokens of the sizes the server expects', () => {
        const secrets = newSecrets();
        expect(secrets.writeToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
        expect(secrets.viewToken).toMatch(/^[A-Za-z0-9_-]{22}$/);
        expect(secrets.key).toMatch(/^[A-Za-z0-9_-]{43}$/);
        expect(newSecrets().writeToken).not.toBe(secrets.writeToken);
    });

    it('makes the view token from the write token, as the server checks it', () => {
        expect(viewTokenFor(vector.view.writeToken)).toBe(vector.view.viewToken);
        const secrets = newSecrets();
        expect(secrets.viewToken).toBe(viewTokenFor(secrets.writeToken));
    });

    it('hashes a token the way the server does', () => {
        const expected = require('node:crypto').createHash('sha256').update(vector.viewToken).digest('base64url');
        expect(hashToken(vector.viewToken)).toBe(expected);
    });

    it('puts the token and key after the #, where the browser keeps them to itself', () => {
        const link = viewerLink('https://fika.example', { writeToken: 'WRITE_TOKEN_STAYS_ON_THE_PHONE', viewToken: vector.viewToken, key: vector.key });
        expect(link).toBe(`https://fika.example/v#${vector.viewToken}.${vector.key}`);
        expect(link).not.toContain('WRITE_TOKEN');
    });

    it('compares secrets without stopping early', () => {
        expect(sameText('abc', 'abc')).toBe(true);
        expect(sameText('abc', 'abd')).toBe(false);
        expect(sameText('abc', 'abcd')).toBe(false);
    });
});
