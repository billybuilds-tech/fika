import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { newSession, sosBody, start, tripBody } from './helpers.js';

let s;
beforeEach(async () => {
    s = await start();
});
afterEach(() => s.close());

const CONTACTS = ['+255712345678', '+255655000111'];

const patch = (phone, body) => s.call('/api/session', { method: 'PATCH', token: phone.writeToken, body });
const end = (phone) => s.call('/api/session', { method: 'DELETE', token: phone.writeToken });
const read = async (phone) => (await s.call('/api/session', { token: phone.writeToken })).json();

async function sos(contacts = CONTACTS) {
    const phone = newSession();
    await s.call('/api/session', { method: 'PUT', token: phone.writeToken, body: sosBody(phone, contacts) });
    return phone;
}

async function trip(changes) {
    const phone = newSession();
    await s.call('/api/session', { method: 'PUT', token: phone.writeToken, body: tripBody(phone, s.clock, changes) });
    return phone;
}

describe('a low battery during an SOS', () => {
    test('texts her contacts once, with the link and 112', async () => {
        const phone = await sos();
        await s.tick();
        assert.equal(s.sent.length, 1);

        const res = await patch(phone, { lowBattery: true });
        assert.equal(res.status, 200);
        const state = await res.json();
        assert.equal(state.lowBattery, true);
        assert.equal(state.batteryTold, false);

        await patch(phone, { lowBattery: true });
        await s.tick();
        assert.equal(s.sent.length, 2);
        assert.deepEqual(s.sent[1].to, CONTACTS);
        assert.match(s.sent[1].message, /Chaji ya simu ya Asha Mussa iko chini/);
        assert.match(s.sent[1].message, /piga 112/);
        assert.ok(s.sent[1].message.includes(phone.link));
        assert.equal((await read(phone)).batteryTold, true);
    });

    test('is noted but texts no one when the server has no contacts for it', async () => {
        const phone = await sos(null);
        const state = await (await patch(phone, { lowBattery: true })).json();
        assert.equal(state.lowBattery, true);
        await s.tick();
        assert.equal(s.sent.length, 0);
    });
});

describe('a low battery on a trip', () => {
    test('tells them the server will still text at the deadline, without saying something is wrong', async () => {
        const phone = await trip();
        await patch(phone, { lowBattery: true });
        await s.tick();
        assert.equal(s.sent.length, 1);
        assert.match(s.sent[0].message, /huenda ikazima akiwa safarini/);
        assert.match(s.sent[0].message, /Muda wa safari ukiisha kabla hajathibitisha/);
        assert.doesNotMatch(s.sent[0].message, /12:30/);

        // Her phone reads notified as "your contacts were texted about the SOS".
        const state = await read(phone);
        assert.equal(state.notified, false);
        assert.equal(state.batteryTold, true);
        assert.equal(state.status, 'watching');
    });

    test('is followed by "she is safe" when she arrives', async () => {
        const phone = await trip();
        await patch(phone, { lowBattery: true });
        await s.tick();
        await end(phone);
        await s.tick();
        assert.equal(s.sent.length, 2);
        assert.match(s.sent[1].message, /amethibitisha kuwa yuko salama/);
    });

    test('sends nothing at all when she arrives before the warning goes out', async () => {
        const phone = await trip();
        await patch(phone, { lowBattery: true });
        await end(phone);
        await s.tick();
        assert.equal(s.sent.length, 0);
    });

    test('is written in English for a session in English', async () => {
        const phone = await trip({ notify: { lang: 'en' } });
        await patch(phone, { lowBattery: true });
        await s.tick();
        assert.match(s.sent[0].message, /Asha Mussa's phone battery is low and may die during their trip/);
        assert.match(s.sent[0].message, /trip time runs out before they confirm/);
    });

    test('after the deadline passed, warns as during an alert', async () => {
        const phone = await trip();
        s.clock.now += 31 * 60_000;
        await s.tick();
        assert.equal(s.sent.length, 1);
        await patch(phone, { lowBattery: true });
        await s.tick();
        assert.equal(s.sent.length, 2);
        assert.match(s.sent[1].message, /Ramani itaonyesha mahali pa mwisho simu ilipotuma/);
    });
});

describe('the low battery flag', () => {
    test('is refused once the session ended', async () => {
        const phone = await trip();
        await end(phone);
        const res = await patch(phone, { lowBattery: true });
        assert.equal(res.status, 409);
    });

    test('must be exactly true', async () => {
        const phone = await trip();
        for (const lowBattery of ['yes', 1, false, null]) {
            const res = await patch(phone, { lowBattery });
            assert.equal(res.status, 400);
            assert.equal((await res.json()).error, 'nothing_to_change');
        }
        assert.equal((await read(phone)).lowBattery, false);
    });
});
