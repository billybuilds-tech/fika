import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { MINUTE, newSession, seal, sosBody, start, tripBody } from './helpers.js';

let s;
beforeEach(async () => {
    s = await start();
});
afterEach(() => s.close());

async function sos() {
    const phone = newSession();
    await s.call('/api/session', { method: 'PUT', token: phone.writeToken, body: sosBody(phone) });
    return phone;
}

const ack = (phone, name = 'Mama Asha') =>
    s.call('/api/view/ack', { method: 'POST', token: phone.viewToken, body: { ack: seal(phone.key, { name }, 'ack') } });
const view = async (phone) => (await s.call('/api/view', { token: phone.viewToken })).json();
const phoneState = async (phone) => (await s.call('/api/session', { token: phone.writeToken })).json();

describe('"Nimeona" from the contacts\' page', () => {
    test('reaches her phone and the other contacts, sealed', async () => {
        const phone = await sos();
        const res = await ack(phone);
        assert.equal(res.status, 201);

        const mine = await phoneState(phone);
        assert.equal(mine.acks.length, 1);
        assert.equal(mine.acks[0].at, s.clock.now);
        const theirs = await view(phone);
        assert.deepEqual(theirs.acks, mine.acks);
        // Stored as the browser sent it: the server has no key to read the name.
        assert.doesNotMatch(JSON.stringify(s.db.raw.prepare('SELECT * FROM acks').all()), /Mama/);
    });

    test('waits for a trip to run out: before then there is nothing to see', async () => {
        const phone = newSession();
        await s.call('/api/session', { method: 'PUT', token: phone.writeToken, body: tripBody(phone, s.clock) });
        const early = await ack(phone);
        assert.equal(early.status, 409);
        assert.equal((await early.json()).error, 'not_alert');

        s.clock.now += 31 * MINUTE;
        await s.tick();
        assert.equal((await ack(phone)).status, 201);
    });

    test('is deleted when she ends, and refused after that', async () => {
        const phone = await sos();
        await ack(phone);
        await s.call('/api/session', { method: 'DELETE', token: phone.writeToken });
        assert.deepEqual((await view(phone)).acks, []);
        assert.equal(s.db.raw.prepare('SELECT COUNT(*) AS n FROM acks').get().n, 0);
        assert.equal((await ack(phone)).status, 409);
    });

    test('takes only a sealed value of a sensible size', async () => {
        const phone = await sos();
        for (const value of ['Mama Asha', 'x'.repeat(41) + '!', 'A'.repeat(401), 42, null]) {
            const res = await s.call('/api/view/ack', { method: 'POST', token: phone.viewToken, body: { ack: value } });
            assert.equal(res.status, 400, String(value).slice(0, 20));
        }
    });

    test('needs the view token of a session', async () => {
        const phone = await sos();
        const other = newSession();
        const res = await s.call('/api/view/ack', { method: 'POST', token: other.viewToken, body: { ack: seal(phone.key, { name: 'X' }, 'ack') } });
        assert.equal(res.status, 404);
        const write = await s.call('/api/view/ack', { method: 'POST', token: phone.writeToken, body: { ack: seal(phone.key, { name: 'X' }, 'ack') } });
        assert.equal(write.status, 404);
    });

    test('takes 10 an hour per session from one address, without touching other sessions there', async () => {
        const first = await sos();
        for (let i = 0; i < 10; i += 1) assert.equal((await ack(first)).status, 201);
        assert.equal((await ack(first)).status, 429);
        // Another session behind the same address (a carrier's NAT) is not held back.
        assert.equal((await ack(await sos())).status, 201);
    });

    test('counts only valid requests against that allowance', async () => {
        const phone = await sos();
        for (let i = 0; i < 12; i += 1) {
            await s.call('/api/view/ack', { method: 'POST', token: phone.viewToken, body: { ack: 'not sealed' } });
        }
        assert.equal((await ack(phone)).status, 201);
    });

    test('keeps at most 50 per session', async () => {
        await s.close();
        s = await start({ trustProxy: 1 });
        const phone = await sos();
        const from = (n) => ({ 'X-Forwarded-For': `10.0.0.${n}` });
        for (let i = 0; i < 50; i += 1) {
            const res = await s.call('/api/view/ack', {
                method: 'POST',
                token: phone.viewToken,
                headers: from(Math.floor(i / 10)),
                body: { ack: seal(phone.key, { name: '' }, 'ack') },
            });
            assert.equal(res.status, 201);
        }
        const full = await s.call('/api/view/ack', { method: 'POST', token: phone.viewToken, headers: from(9), body: { ack: seal(phone.key, { name: '' }, 'ack') } });
        assert.equal(full.status, 409);
        assert.equal((await full.json()).error, 'too_many');
    });

    test('starts again when a trip that ran out becomes an SOS, and when the duress PIN is used', async () => {
        const phone = newSession();
        await s.call('/api/session', { method: 'PUT', token: phone.writeToken, body: tripBody(phone, s.clock) });
        s.clock.now += 31 * MINUTE;
        await s.tick();
        await ack(phone, 'Juma');
        assert.equal((await phoneState(phone)).acks.length, 1);

        await s.call('/api/session', { method: 'PATCH', token: phone.writeToken, body: { status: 'alert' } });
        assert.deepEqual((await phoneState(phone)).acks, []);
        await ack(phone, 'Juma');
        assert.equal((await view(phone)).acks.length, 1);

        await s.call('/api/session', { method: 'PATCH', token: phone.writeToken, body: { duress: true } });
        assert.deepEqual((await view(phone)).acks, []);
    });
});
