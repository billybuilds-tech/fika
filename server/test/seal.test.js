import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fromBase64url, importKey, openSealed, parseFragment, validPoint } from '../public/seal.js';
import { viewTokenFor } from '../src/crypto.js';

const vector = JSON.parse(readFileSync(new URL('../../test-vectors/sealed.json', import.meta.url), 'utf8'));

test('the viewer opens the shared test vector', async () => {
    const key = await importKey(fromBase64url(vector.key));
    assert.deepEqual(await openSealed(key, vector.profile.sealed, 'profile'), JSON.parse(vector.profile.plaintext));
    assert.deepEqual(await openSealed(key, vector.point.sealed, 'point'), JSON.parse(vector.point.plaintext));
});

test('a profile cannot be passed off as a location, or the other way round', async () => {
    const key = await importKey(fromBase64url(vector.key));
    await assert.rejects(openSealed(key, vector.profile.sealed, 'point'));
    await assert.rejects(openSealed(key, vector.point.sealed, 'profile'));
});

test('a changed byte or another key is refused', async () => {
    const key = await importKey(fromBase64url(vector.key));
    const bytes = fromBase64url(vector.point.sealed);
    bytes[20] ^= 1;
    const tampered = Buffer.from(bytes).toString('base64url');
    await assert.rejects(openSealed(key, tampered, 'point'));

    const other = await importKey(new Uint8Array(32));
    await assert.rejects(openSealed(other, vector.point.sealed, 'point'));
});

test('the link fragment needs a 22-character token and a 43-character key', () => {
    const fragment = `#${vector.viewToken}.${vector.key}`;
    const parsed = parseFragment(fragment);
    assert.equal(parsed.viewToken, vector.viewToken);
    assert.equal(parsed.key.length, 32);
    for (const bad of ['', '#', `#${vector.viewToken}`, `#${vector.viewToken}.${vector.key}x`, `#${vector.viewToken}.${vector.key.slice(1)}`, `#a.${vector.key}`]) {
        assert.equal(parseFragment(bad), null, bad);
    }
});

test('a location with impossible numbers is not shown', () => {
    assert.equal(validPoint({ lat: 91, lng: 0 }), null);
    assert.equal(validPoint({ lat: 0, lng: -181 }), null);
    assert.equal(validPoint({ lat: '1', lng: 2 }), null);
    assert.equal(validPoint(null), null);
    assert.deepEqual(validPoint({ lat: -6.8, lng: 39.2, acc: -1, bat: 2, t: 1.5 }), { lat: -6.8, lng: 39.2, acc: null, bat: null, t: null });
});

test('the view token is made from the write token the same way as on the phone', () => {
    assert.equal(viewTokenFor(vector.view.writeToken), vector.view.viewToken);
});
