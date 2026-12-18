import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { hashToken } from '../src/crypto.js';
import { LIMITS } from '../src/app.js';
import { newSession, sosBody, start } from './helpers.js';

let s;
before(async () => {
    s = await start();
});
after(() => s.close());

describe('starting an SOS session', () => {
    test('creates it once and answers the same when the phone sends again', async () => {
        const phone = newSession();
        const first = await s.call('/api/session', { method: 'PUT', token: phone.writeToken, body: sosBody(phone) });
        assert.equal(first.status, 201);
        assert.deepEqual(await first.json(), { kind: 'sos', status: 'alert', deadline: null, notified: false, duress: false, lowBattery: false, batteryTold: false, endedAt: null, acks: [] });

        const again = await s.call('/api/session', { method: 'PUT', token: phone.writeToken, body: sosBody(phone) });
        assert.equal(again.status, 200);
        assert.equal((await again.json()).status, 'alert');
    });

    test('stores hashes of the tokens, never the tokens', async () => {
        const phone = newSession();
        await s.call('/api/session', { method: 'PUT', token: phone.writeToken, body: sosBody(phone) });
        const row = s.db.sessionByWrite(hashToken(phone.writeToken));
        assert.ok(row);
        const dump = JSON.stringify(s.db.raw.prepare('SELECT * FROM sessions').all());
        assert.ok(!dump.includes(phone.writeToken));
        assert.ok(!dump.includes(phone.viewToken));
    });

    test('refuses a second session that reuses a view hash', async () => {
        const one = newSession();
        const two = newSession();
        await s.call('/api/session', { method: 'PUT', token: one.writeToken, body: sosBody(one) });
        const clash = await s.call('/api/session', { method: 'PUT', token: two.writeToken, body: sosBody(one) });
        assert.equal(clash.status, 400);
    });

    test('refuses a view hash that was not made from the write token', async () => {
        const phone = newSession();
        await s.call('/api/session', { method: 'PUT', token: phone.writeToken, body: sosBody(phone) });
        const other = newSession();
        const changed = await s.call('/api/session', {
            method: 'PUT',
            token: phone.writeToken,
            body: { ...sosBody(phone), viewHash: other.viewHash },
        });
        assert.equal(changed.status, 400);
    });

    test('someone holding only the link cannot register the session before the phone does', async () => {
        // An SOS text can go out before the phone has data. The link has the view token and the
        // key, so a reader could seal a profile, but not make a write token that fits the link.
        const victim = newSession();
        const attacker = newSession();
        const early = await s.call('/api/session', {
            method: 'PUT',
            token: attacker.writeToken,
            body: { kind: 'sos', viewHash: victim.viewHash, profile: victim.profile },
        });
        assert.equal(early.status, 400);
        const real = await s.call('/api/session', { method: 'PUT', token: victim.writeToken, body: sosBody(victim) });
        assert.equal(real.status, 201);
    });

    for (const [label, token] of [
        ['no token', undefined],
        ['a short token', 'abc'],
        ['a token with other characters', `${'a'.repeat(42)}=`],
    ]) {
        test(`answers 401 to ${label}`, async () => {
            const phone = newSession();
            const res = await s.call('/api/session', { method: 'PUT', token, body: sosBody(phone) });
            assert.equal(res.status, 401);
        });
    }

    for (const [label, change] of [
        ['an unknown kind', { kind: 'party' }],
        ['a view hash of the wrong length', { viewHash: 'abc' }],
        ['a profile that is not base64url', { profile: `${'a'.repeat(50)}<script>` }],
        ['a profile that is too long', { profile: 'a'.repeat(LIMITS.sealedProfile + 1) }],
    ]) {
        test(`answers 400 to ${label}`, async () => {
            const phone = newSession();
            const res = await s.call('/api/session', {
                method: 'PUT',
                token: phone.writeToken,
                body: { ...sosBody(phone), ...change },
            });
            assert.equal(res.status, 400);
        });
    }

    test('answers 415 to a body that is not JSON', async () => {
        const phone = newSession();
        const res = await s.call('/api/session', {
            method: 'PUT',
            token: phone.writeToken,
            body: 'kind=sos',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        });
        assert.equal(res.status, 415);
    });

    test('answers 400 to broken JSON and to a JSON array', async () => {
        const phone = newSession();
        for (const body of ['{"kind":', '[]', 'null']) {
            const res = await s.call('/api/session', { method: 'PUT', token: phone.writeToken, body });
            assert.equal(res.status, 400, body);
        }
    });

    test('answers 413 to a body over the limit', async () => {
        const phone = newSession();
        const res = await s.call('/api/session', {
            method: 'PUT',
            token: phone.writeToken,
            body: { ...sosBody(phone), padding: 'x'.repeat(LIMITS.bodyBytes) },
        });
        assert.equal(res.status, 413);
    });
});

describe('locations', () => {
    let phone;
    beforeEach(async () => {
        phone = newSession();
        await s.call('/api/session', { method: 'PUT', token: phone.writeToken, body: sosBody(phone) });
        s.clock.now += 60_000;
    });

    test('are stored as sent and come back to the viewer in order', async () => {
        const points = [phone.point(-6.8, 39.28), phone.point(-6.81, 39.29)];
        const res = await s.call('/api/session/points', { method: 'POST', token: phone.writeToken, body: { points } });
        assert.equal(res.status, 200);

        const view = await s.call('/api/view', { token: phone.viewToken });
        assert.equal(view.status, 200);
        const data = await view.json();
        assert.deepEqual(
            data.points.map((p) => p.body),
            points
        );
        assert.equal(data.status, 'alert');
        assert.equal(data.profile, phone.profile);

        s.clock.now += 5000;
        const more = phone.point(-6.82, 39.3);
        await s.call('/api/session/points', { method: 'POST', token: phone.writeToken, body: { points: [more] } });
        const next = await (await s.call(`/api/view?after=${data.points.at(-1).id}`, { token: phone.viewToken })).json();
        assert.deepEqual(
            next.points.map((p) => p.body),
            [more]
        );
    });

    test('are refused when they come faster than the gap allows', async () => {
        const first = await s.call('/api/session/points', { method: 'POST', token: phone.writeToken, body: { points: [phone.point()] } });
        assert.equal(first.status, 200);
        const second = await s.call('/api/session/points', { method: 'POST', token: phone.writeToken, body: { points: [phone.point()] } });
        assert.equal(second.status, 429);
        assert.equal(second.headers.get('retry-after'), '2');
    });

    test('are refused when a batch is empty, too big or holds something that is not sealed', async () => {
        for (const points of [[], Array(LIMITS.pointsPerBatch + 1).fill(phone.point()), ['short'], [42], 'nope']) {
            const res = await s.call('/api/session/points', { method: 'POST', token: phone.writeToken, body: { points } });
            assert.equal(res.status, 400);
        }
    });

    test('are capped per session, dropping the oldest', async () => {
        const row = s.db.sessionByWrite(hashToken(phone.writeToken));
        s.db.addPoints(row.id, Array(LIMITS.pointsPerSession + 10).fill(phone.point()), s.clock.now, LIMITS.pointsPerSession);
        const count = s.db.raw.prepare('SELECT COUNT(*) AS n FROM points WHERE session_id = ?').get(row.id).n;
        assert.equal(count, LIMITS.pointsPerSession);
    });

    test('cannot be read with the write token, nor written with the view token', async () => {
        const asWriter = await s.call('/api/view', { token: phone.writeToken });
        assert.equal(asWriter.status, 404);
        const asViewer = await s.call('/api/session/points', { method: 'POST', token: phone.viewToken, body: { points: [phone.point()] } });
        assert.equal(asViewer.status, 401);
    });
});

describe('viewing', () => {
    test('answers 404 to a token nobody holds and to no token at all', async () => {
        const stranger = newSession();
        assert.equal((await s.call('/api/view', { token: stranger.viewToken })).status, 404);
        assert.equal((await s.call('/api/view')).status, 404);
    });

    test('rejects an "after" that is not a whole number', async () => {
        const phone = newSession();
        await s.call('/api/session', { method: 'PUT', token: phone.writeToken, body: sosBody(phone) });
        for (const value of ['-1', 'abc', '1.5']) {
            assert.equal((await s.call(`/api/view?after=${value}`, { token: phone.viewToken })).status, 400);
        }
    });
});

describe('ending', () => {
    test('drops the locations and tells the viewer the person is safe', async () => {
        const phone = newSession();
        await s.call('/api/session', { method: 'PUT', token: phone.writeToken, body: sosBody(phone) });
        s.clock.now += 60_000;
        await s.call('/api/session/points', { method: 'POST', token: phone.writeToken, body: { points: [phone.point()] } });

        const end = await s.call('/api/session', { method: 'DELETE', token: phone.writeToken });
        assert.equal(end.status, 200);
        assert.equal((await end.json()).status, 'ended');

        const row = s.db.sessionByWrite(hashToken(phone.writeToken));
        const left = s.db.raw.prepare('SELECT COUNT(*) AS n FROM points WHERE session_id = ?').get(row.id).n;
        assert.equal(left, 0);

        const view = await (await s.call('/api/view', { token: phone.viewToken })).json();
        assert.equal(view.status, 'ended');
        assert.deepEqual(view.points, []);

        const late = await s.call('/api/session/points', { method: 'POST', token: phone.writeToken, body: { points: [phone.point()] } });
        assert.equal(late.status, 409);
        const again = await s.call('/api/session', { method: 'DELETE', token: phone.writeToken });
        assert.equal(again.status, 200);
    });

    test('forgets the session a day after it ended, and idle sessions after a week', async () => {
        const ended = newSession();
        const idle = newSession();
        await s.call('/api/session', { method: 'PUT', token: ended.writeToken, body: sosBody(ended) });
        await s.call('/api/session', { method: 'PUT', token: idle.writeToken, body: sosBody(idle) });
        await s.call('/api/session', { method: 'DELETE', token: ended.writeToken });

        s.clock.now += LIMITS.keepEndedMs + 1000;
        await s.tick();
        assert.equal((await s.call('/api/view', { token: ended.viewToken })).status, 404);
        assert.equal((await s.call('/api/view', { token: idle.viewToken })).status, 200);

        s.clock.now += LIMITS.keepIdleMs;
        await s.tick();
        assert.equal((await s.call('/api/view', { token: idle.viewToken })).status, 404);
    });
});

describe('guessing', () => {
    test('slows down an address that keeps sending unknown tokens', async () => {
        const fresh = await start();
        try {
            let last;
            for (let i = 0; i < 121; i += 1) last = await fresh.call('/api/view', { token: newSession().viewToken });
            assert.equal(last.status, 429);
            assert.ok(Number(last.headers.get('retry-after')) > 0);
        } finally {
            await fresh.close();
        }
    });
});
