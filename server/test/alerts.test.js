import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { MINUTE, newSession, sosBody, start, tripBody } from './helpers.js';

// A fresh server for every test, so messages from one test never show up in another.
let s;
beforeEach(async () => {
    s = await start();
});
afterEach(() => s.close());

const CONTACTS = ['+255712345678', '+255655000111'];

async function sos(contacts = CONTACTS) {
    const phone = newSession();
    const res = await s.call('/api/session', { method: 'PUT', token: phone.writeToken, body: sosBody(phone, contacts) });
    return { phone, res };
}

async function trip() {
    const phone = newSession();
    await s.call('/api/session', { method: 'PUT', token: phone.writeToken, body: tripBody(phone, s.clock) });
    return phone;
}

const patch = (phone, body) => s.call('/api/session', { method: 'PATCH', token: phone.writeToken, body });
const view = async (phone) => (await s.call('/api/view', { token: phone.viewToken })).json();

describe('an SOS that brings her contacts', () => {
    test('texts them at once with the link, and again when she is safe', async () => {
        const { phone, res } = await sos();
        assert.equal(res.status, 201);
        await s.tick();
        assert.equal(s.sent.length, 1);
        assert.deepEqual(s.sent[0].to, CONTACTS);
        assert.match(s.sent[0].message, /Asha Mussa amebonyeza SOS/);
        assert.ok(s.sent[0].message.includes(phone.link));

        await s.call('/api/session', { method: 'DELETE', token: phone.writeToken });
        await s.tick();
        assert.equal(s.sent.length, 2);
        assert.match(s.sent[1].message, /amethibitisha kuwa yuko salama/);
    });

    test('texts them once when the phone registers it again', async () => {
        const { phone } = await sos();
        await s.call('/api/session', { method: 'PUT', token: phone.writeToken, body: sosBody(phone, CONTACTS) });
        await s.tick();
        assert.equal(s.sent.length, 1);
    });

    test('is refused when a contact is not a Tanzanian mobile number', async () => {
        const { res } = await sos(['+254712345678']);
        assert.equal(res.status, 400);
        assert.equal((await res.json()).error, 'bad_contacts');
    });

    test('works without contacts too, and then the server texts no one', async () => {
        const phone = newSession();
        const res = await s.call('/api/session', { method: 'PUT', token: phone.writeToken, body: sosBody(phone) });
        assert.equal(res.status, 201);
        await s.tick();
        assert.equal(s.sent.length, 0);
    });
});

describe('the duress PIN', () => {
    test('turns a trip into an alert, tells the contacts, and lets them keep watching', async () => {
        const phone = await trip();
        const res = await patch(phone, { duress: true });
        assert.equal(res.status, 200);
        assert.deepEqual(await res.json(), {
            kind: 'trip',
            status: 'alert',
            deadline: s.clock.now + 30 * MINUTE,
            notified: false,
            duress: true,
            lowBattery: false,
            batteryTold: false,
            endedAt: null,
            acks: [],
        });

        await s.tick();
        assert.equal(s.sent.length, 1);
        assert.match(s.sent[0].message, /PIN ya hatari/);
        assert.match(s.sent[0].message, /Usiamini ujumbe kwamba yuko salama/);
        assert.ok(s.sent[0].message.includes(phone.link));

        const seen = await view(phone);
        assert.equal(seen.status, 'alert');
        assert.equal(seen.duress, true);

        // The deadline passing changes nothing now.
        s.clock.now += 31 * MINUTE;
        await s.tick();
        assert.equal(s.sent.length, 1);
    });

    test('tells them once, however often the phone repeats it', async () => {
        const phone = await trip();
        await patch(phone, { duress: true });
        await patch(phone, { duress: true });
        await patch(phone, { status: 'alert' });
        await s.tick();
        assert.equal(s.sent.length, 1);
    });

    test('follows the SOS message when the SOS brought contacts', async () => {
        const { phone } = await sos();
        await s.tick();
        await patch(phone, { duress: true });
        await s.tick();
        assert.equal(s.sent.length, 2);
        assert.match(s.sent[1].message, /PIN ya hatari/);
    });

    test('is recorded even when the server has no one to text', async () => {
        const phone = newSession();
        await s.call('/api/session', { method: 'PUT', token: phone.writeToken, body: sosBody(phone) });
        const res = await patch(phone, { duress: true });
        assert.equal((await res.json()).duress, true);
        await s.tick();
        assert.equal(s.sent.length, 0);
    });

    test('cannot reopen a session that has ended', async () => {
        const phone = await trip();
        await s.call('/api/session', { method: 'DELETE', token: phone.writeToken });
        const res = await patch(phone, { duress: true });
        assert.equal(res.status, 409);
    });
});

describe('the texts, in the language she uses the app in', () => {
    const english = (phone) => ({ name: 'Asha Mussa', contacts: CONTACTS, link: phone.link, lang: 'en' });

    test('are in English for an SOS when she asks for English', async () => {
        const phone = newSession();
        await s.call('/api/session', { method: 'PUT', token: phone.writeToken, body: { ...sosBody(phone), notify: english(phone) } });
        await s.tick();
        assert.match(s.sent[0].message, /^Fika: Asha Mussa pressed SOS and needs help now\./);
        assert.ok(s.sent[0].message.includes(phone.link));

        await patch(phone, { duress: true });
        await s.tick();
        assert.match(s.sent[1].message, /duress PIN/);
        assert.match(s.sent[1].message, /Do not trust a message that they are safe/);
    });

    test('stay in English for a trip that runs out, and for the "safe" message after it', async () => {
        const phone = newSession();
        await s.call('/api/session', { method: 'PUT', token: phone.writeToken, body: tripBody(phone, s.clock, { notify: { lang: 'en' } }) });
        s.clock.now += 31 * MINUTE;
        await s.tick();
        assert.match(s.sent[0].message, /was due to confirm arriving safely by \d\d:\d\d, but has not/);

        await s.call('/api/session', { method: 'DELETE', token: phone.writeToken });
        await s.tick();
        assert.equal(s.sent[1].message, 'Fika: Asha Mussa has confirmed they are safe. Thank you for looking out for them.');
    });

    test('are in Swahili when the phone does not say, as phones from before English do', async () => {
        const { phone } = await sos();
        await s.tick();
        assert.match(s.sent[0].message, /amebonyeza SOS/);
        assert.ok(phone);
    });

    test('are refused in a language the server does not have', async () => {
        const phone = newSession();
        const res = await s.call('/api/session', {
            method: 'PUT',
            token: phone.writeToken,
            body: { ...sosBody(phone), notify: { ...english(phone), lang: 'fr' } },
        });
        assert.equal(res.status, 400);
        assert.equal((await res.json()).error, 'bad_lang');
    });
});
