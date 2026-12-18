import { createCipheriv, randomBytes } from 'node:crypto';
import { createApp } from '../src/app.js';
import { createVault, hashToken, newVaultKey, viewTokenFor } from '../src/crypto.js';
import { openDatabase } from '../src/db.js';

export const MINUTE = 60_000;
export const PUBLIC_URL = 'https://fika.test';

// A server on a free port with a clock the test moves by hand and a fake text message sender.
export async function start({ dailyLimit = 100, trustProxy = 0 } = {}) {
    const clock = { now: Date.UTC(2026, 11, 18, 9, 0, 0) };
    const sent = [];
    const logs = [];
    const sms = {
        failures: 0,
        async send(to, message) {
            if (sms.failures > 0) {
                sms.failures -= 1;
                throw new Error('provider down');
            }
            sent.push({ to, message });
            return to.length;
        },
    };
    const log = { info: (m) => logs.push(m), warn: (m) => logs.push(m), error: (m) => logs.push(m) };
    const db = openDatabase(':memory:');
    const { server, tick } = createApp({
        config: { publicUrl: PUBLIC_URL, trustProxy, sms: { dailyLimit } },
        db,
        sms,
        vault: createVault(newVaultKey()),
        now: () => clock.now,
        log,
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;

    return {
        base,
        clock,
        sent,
        logs,
        sms,
        db,
        tick,
        call: (path, options) => call(base, path, options),
        close: () =>
            new Promise((resolve) => {
                server.closeAllConnections();
                server.close(resolve);
            }),
    };
}

export function call(base, path, { method = 'GET', token, body, headers = {} } = {}) {
    const all = { ...headers };
    if (token) all.Authorization = `Bearer ${token}`;
    if (body !== undefined && !all['Content-Type']) all['Content-Type'] = 'application/json';
    return fetch(base + path, {
        method,
        headers: all,
        body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
}

export function seal(key, value, purpose) {
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, nonce).setAAD(Buffer.from(`fika-${purpose}-v1`));
    const body = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
    return Buffer.concat([nonce, body, cipher.getAuthTag()]).toString('base64url');
}

// What the phone makes before it talks to the server.
export function newSession() {
    const writeToken = randomBytes(32).toString('base64url');
    const viewToken = viewTokenFor(writeToken);
    const key = randomBytes(32);
    return {
        writeToken,
        viewToken,
        key,
        viewHash: hashToken(viewToken),
        link: `${PUBLIC_URL}/v#${viewToken}.${key.toString('base64url')}`,
        profile: seal(key, { name: 'Asha Mussa' }, 'profile'),
        point: (lat = -6.8, lng = 39.28) => seal(key, { lat, lng, acc: 10, bat: 0.5, t: Date.now() }, 'point'),
    };
}

// An SOS, with the contacts for the server to text when they are given.
export function sosBody(s, contacts) {
    const body = { kind: 'sos', viewHash: s.viewHash, profile: s.profile };
    if (contacts) body.notify = { name: 'Asha Mussa', contacts, link: s.link };
    return body;
}

export function tripBody(s, clock, changes = {}) {
    return {
        kind: 'trip',
        viewHash: s.viewHash,
        profile: s.profile,
        deadline: clock.now + 30 * MINUTE,
        ...changes,
        notify: { name: 'Asha Mussa', contacts: ['+255712345678', '+255655000111'], link: s.link, ...changes.notify },
    };
}
