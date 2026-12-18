import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { LIMITS } from '../src/app.js';
import { hashToken } from '../src/crypto.js';
import { MINUTE, newSession, start, tripBody } from './helpers.js';

// A fresh server for every test, so trips from one test never send messages in another.
let s;
beforeEach(async () => {
    s = await start();
});
afterEach(() => s.close());

async function startTrip(changes) {
    const phone = newSession();
    const res = await s.call('/api/session', { method: 'PUT', token: phone.writeToken, body: tripBody(phone, s.clock, changes) });
    return { phone, res };
}

describe('starting a trip', () => {
    test('watches until the deadline', async () => {
        const { res } = await startTrip();
        assert.equal(res.status, 201);
        const body = await res.json();
        assert.equal(body.status, 'watching');
        assert.equal(body.deadline, s.clock.now + 30 * MINUTE);
    });

    test('keeps the phone numbers and the link sealed in the database', async () => {
        const { phone } = await startTrip();
        const dump = JSON.stringify(s.db.raw.prepare('SELECT * FROM sessions').all());
        assert.ok(!dump.includes('255712345678'));
        assert.ok(!dump.includes(phone.link.split('#')[1]));
        assert.ok(!dump.includes('Asha'));
    });

    for (const [label, changes] of [
        ['a deadline under five minutes away', { deadline: Date.UTC(2026, 11, 18, 9, 4) }],
        ['a deadline over a day away', { deadline: Date.UTC(2026, 11, 19, 9, 1) }],
        ['a deadline that is not a whole number', { deadline: '2026-12-18T10:00:00Z' }],
        ['a number outside Tanzania', { notify: { contacts: ['+254712345678'] } }],
        ['a landline number', { notify: { contacts: ['+255222123456'] } }],
        ['a local number without +255', { notify: { contacts: ['0712345678'] } }],
        ['the same number twice', { notify: { contacts: ['+255712345678', '+255712345678'] } }],
        ['six contacts', { notify: { contacts: ['+255712000001', '+255712000002', '+255712000003', '+255712000004', '+255712000005', '+255712000006'] } }],
        ['no contacts', { notify: { contacts: [] } }],
        ['a name with a link in it', { notify: { name: 'Asha www.evil.example' } }],
        ['a name with a phone number in it', { notify: { name: 'Asha 0712345678' } }],
        ['a name with a slash', { notify: { name: 'Asha/evil' } }],
        ['a name of 41 letters', { notify: { name: 'A'.repeat(41) } }],
        ['an empty name', { notify: { name: '   ' } }],
        ['a link to another site', { notify: { link: 'https://evil.example/v#AAAAAAAAAAAAAAAAAAAAAA.' + 'A'.repeat(43) } }],
    ]) {
        test(`refuses ${label}`, async () => {
            const { res } = await startTrip(changes);
            assert.equal(res.status, 400);
        });
    }

    test('refuses a link to this server that belongs to another session', async () => {
        const other = newSession();
        const { res } = await startTrip({ notify: { link: other.link } });
        assert.equal(res.status, 400);
        assert.equal((await res.json()).error, 'bad_link');
    });

    test('accepts a name with Swahili and other letters, apostrophes and hyphens', async () => {
        const { res } = await startTrip({ notify: { name: "  Mwanaid'i   Al-Amin Zoë " } });
        assert.equal(res.status, 201);
    });
});

describe('when the deadline passes', () => {
    test('texts every contact once with the link, then tells them when the person is safe', async () => {
        const { phone } = await startTrip();
        s.sent.length = 0;

        s.clock.now += 29 * MINUTE;
        await s.tick();
        assert.equal(s.sent.length, 0);

        s.clock.now += 2 * MINUTE;
        await s.tick();
        assert.equal(s.sent.length, 1);
        assert.deepEqual(s.sent[0].to, ['+255712345678', '+255655000111']);
        assert.match(s.sent[0].message, /Asha Mussa alitakiwa kuthibitisha/);
        assert.ok(s.sent[0].message.includes(phone.link));
        assert.match(s.sent[0].message, /saa 12:30/); // 09:30 UTC is 12:30 in Dar es Salaam

        const state = await (await s.call('/api/session', { token: phone.writeToken })).json();
        assert.equal(state.status, 'overdue');
        assert.equal(state.notified, true);

        await s.tick();
        assert.equal(s.sent.length, 1);

        await s.call('/api/session', { method: 'DELETE', token: phone.writeToken });
        await s.tick();
        assert.equal(s.sent.length, 2);
        assert.match(s.sent[1].message, /Asha Mussa amethibitisha kuwa yuko salama/);
    });

    test('keeps trying when the provider fails, then gives up after five tries', async () => {
        await startTrip();
        s.sent.length = 0;
        s.sms.failures = 2;
        s.clock.now += 31 * MINUTE;
        await s.tick();
        assert.equal(s.sent.length, 0);
        s.clock.now += 31_000;
        await s.tick();
        assert.equal(s.sent.length, 0);
        s.clock.now += 2 * MINUTE + 1000;
        await s.tick();
        assert.equal(s.sent.length, 1);

        await startTrip();
        s.sent.length = 0;
        s.sms.failures = LIMITS.smsAttempts;
        s.clock.now += 31 * MINUTE;
        for (let i = 0; i < LIMITS.smsAttempts; i += 1) {
            await s.tick();
            s.clock.now += 31 * MINUTE;
        }
        assert.equal(s.sent.length, 0);
        assert.equal(s.db.dueOutbox(s.clock.now + 365 * 24 * 60 * MINUTE, 10).length, 0);
        assert.ok(s.logs.some((line) => /Gave up on the overdue message after 5 tries/.test(line)));
    });

    test('sends nothing, and no "safe" message, when the trip ends in time', async () => {
        const { phone } = await startTrip();
        s.sent.length = 0;
        s.clock.now += 10 * MINUTE;
        await s.call('/api/session', { method: 'DELETE', token: phone.writeToken });
        s.clock.now += 60 * MINUTE;
        await s.tick();
        assert.equal(s.sent.length, 0);
    });

    test('drops a waiting overdue message when the person ends the trip before it went out', async () => {
        const { phone } = await startTrip();
        s.sent.length = 0;
        s.sms.failures = 1;
        s.clock.now += 31 * MINUTE;
        await s.tick();
        await s.call('/api/session', { method: 'DELETE', token: phone.writeToken });
        s.clock.now += 60 * MINUTE;
        await s.tick();
        assert.equal(s.sent.length, 0);
    });

    test('drops a message whose trip ended while an earlier message was still going out', async () => {
        await startTrip();
        const { phone: second } = await startTrip();
        s.sent.length = 0;
        const send = s.sms.send;
        let release;
        const gate = new Promise((resolve) => {
            release = resolve;
        });
        s.sms.send = async (to, message) => {
            s.sms.send = send;
            await gate;
            return send(to, message);
        };
        s.clock.now += 31 * MINUTE;
        const ticking = s.tick();
        // The first overdue message is on its way when the second person ends her trip.
        await s.call('/api/session', { method: 'DELETE', token: second.writeToken });
        release();
        await ticking;
        await s.tick();
        assert.equal(s.sent.length, 1);
    });
});

describe('changing a trip', () => {
    test('moves the deadline while watching, not after it passed', async () => {
        const { phone } = await startTrip();
        const later = s.clock.now + 60 * MINUTE;
        const moved = await s.call('/api/session', { method: 'PATCH', token: phone.writeToken, body: { deadline: later } });
        assert.equal((await moved.json()).deadline, later);

        s.clock.now += 61 * MINUTE;
        await s.tick();
        const tooLate = await s.call('/api/session', {
            method: 'PATCH',
            token: phone.writeToken,
            body: { deadline: s.clock.now + 30 * MINUTE },
        });
        assert.equal(tooLate.status, 409);
    });

    test('raises an SOS and texts the contacts at once', async () => {
        const { phone } = await startTrip();
        s.sent.length = 0;
        const res = await s.call('/api/session', { method: 'PATCH', token: phone.writeToken, body: { status: 'alert' } });
        assert.equal((await res.json()).status, 'alert');
        await s.tick();
        assert.equal(s.sent.length, 1);
        assert.match(s.sent[0].message, /amebonyeza SOS/);

        await s.call('/api/session', { method: 'PATCH', token: phone.writeToken, body: { status: 'alert' } });
        await s.tick();
        assert.equal(s.sent.length, 1);
    });

    test('refuses an empty change', async () => {
        const { phone } = await startTrip();
        const res = await s.call('/api/session', { method: 'PATCH', token: phone.writeToken, body: {} });
        assert.equal(res.status, 400);
    });
});

describe('text message limits', () => {
    test('holds messages back once the daily limit is reached, and sends them the next day', async () => {
        const small = await start({ dailyLimit: 2 });
        try {
            const first = newSession();
            const second = newSession();
            await small.call('/api/session', { method: 'PUT', token: first.writeToken, body: tripBody(first, small.clock) });
            await small.call('/api/session', { method: 'PUT', token: second.writeToken, body: tripBody(second, small.clock) });
            small.clock.now += 31 * MINUTE;
            await small.tick();
            assert.equal(small.sent.length, 1);
            assert.ok(small.logs.some((line) => /daily limit of 2 text messages/.test(line)));

            small.clock.now += 24 * 60 * MINUTE;
            await small.tick();
            assert.equal(small.sent.length, 2);
        } finally {
            await small.close();
        }
    });

    test('stops texting a number that has had its share for the day', async () => {
        const busy = await start();
        try {
            for (let i = 0; i < LIMITS.smsPerNumberPerDay + 1; i += 1) {
                const phone = newSession();
                await busy.call('/api/session', {
                    method: 'PUT',
                    token: phone.writeToken,
                    body: tripBody(phone, busy.clock, { notify: { contacts: ['+255712345678'] } }),
                });
                await busy.call('/api/session', { method: 'PATCH', token: phone.writeToken, body: { status: 'alert' } });
            }
            await busy.tick();
            assert.equal(busy.sent.length, LIMITS.smsPerNumberPerDay);
        } finally {
            await busy.close();
        }
    });

    test('counts texts per number under a hash that cannot be checked against every number', async () => {
        await startTrip();
        s.clock.now += 31 * MINUTE;
        await s.tick();
        const stored = s.db.raw.prepare('SELECT number FROM sms_numbers').all().map((row) => row.number);
        assert.equal(stored.length, 2);
        for (const number of ['+255712345678', '+255655000111']) assert.ok(!stored.includes(hashToken(number)));
    });

    test('never writes a full phone number, a token or a link to the log', async () => {
        const { phone } = await startTrip();
        s.clock.now += 31 * MINUTE;
        await s.tick();
        const text = s.logs.join('\n');
        assert.ok(!text.includes('712345678'));
        assert.ok(!text.includes(phone.writeToken));
        assert.ok(!text.includes(phone.viewToken));
        assert.ok(!s.db.sessionByWrite(hashToken(phone.writeToken)).notify.includes('255'));
    });
});
