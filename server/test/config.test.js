import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from '../src/config.js';
import { newVaultKey } from '../src/crypto.js';

const production = { NODE_ENV: 'production', PUBLIC_URL: 'https://salama.example', VAULT_KEY: newVaultKey() };

test('development needs no settings', () => {
    const config = loadConfig({});
    assert.equal(config.publicUrl, 'http://localhost:8080');
    assert.equal(config.sms.provider, 'log');
    assert.equal(config.vaultKey, null);
});

test('production refuses plain http links and a missing vault key', () => {
    assert.doesNotThrow(() => loadConfig(production));
    assert.throws(() => loadConfig({ ...production, PUBLIC_URL: 'http://salama.example' }), /https/);
    assert.throws(() => loadConfig({ ...production, VAULT_KEY: '' }), /VAULT_KEY is required/);
});

test('refuses a public URL with a path, and a vault key of the wrong size', () => {
    assert.throws(() => loadConfig({ PUBLIC_URL: 'https://salama.example/app' }), /path/);
    assert.throws(() => loadConfig({ PUBLIC_URL: 'salama.example' }), /full URL/);
    assert.throws(() => loadConfig({ VAULT_KEY: 'short' }), /43 characters/);
});

test("Africa's Talking needs its username and key", () => {
    assert.throws(() => loadConfig({ SMS_PROVIDER: 'africastalking' }), /AT_USERNAME/);
    assert.throws(() => loadConfig({ SMS_PROVIDER: 'carrier-pigeon' }), /SMS_PROVIDER/);
    const config = loadConfig({ SMS_PROVIDER: 'africastalking', AT_USERNAME: 'sandbox', AT_API_KEY: 'k' });
    assert.equal(config.sms.username, 'sandbox');
});

test('numbers must be whole and in range', () => {
    assert.throws(() => loadConfig({ PORT: '80.5' }), /PORT/);
    assert.throws(() => loadConfig({ TRUST_PROXY: '9' }), /TRUST_PROXY/);
    assert.throws(() => loadConfig({ SMS_DAILY_LIMIT: '0' }), /SMS_DAILY_LIMIT/);
});
