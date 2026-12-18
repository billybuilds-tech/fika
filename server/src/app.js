import { createServer } from 'node:http';
import { hashToken, viewTokenFor } from './crypto.js';
import { clientAddress, createRateLimiter } from './limits.js';
import { alertMessage, batteryMessage, duressMessage, LANGS, overdueMessage, safeMessage, tanzaniaDay } from './messages.js';
import { loadStatics } from './statics.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const LIMITS = Object.freeze({
    bodyBytes: 16 * 1024,
    pointsPerBatch: 20,
    pointsPerSession: 5000,
    pointGapMs: 2000,
    viewPoints: 500,
    sealedPoint: 600,
    sealedProfile: 1200,
    sealedAck: 400,
    acksPerSession: 50,
    contacts: 5,
    minTripMs: 5 * MINUTE,
    maxTripMs: 24 * HOUR,
    keepEndedMs: DAY,
    keepIdleMs: 7 * DAY,
    smsAttempts: 5,
    smsPerNumberPerDay: 10,
});

// Per address. Mobile networks in Tanzania put many phones behind one address, so these are
// loose on purpose: they slow down a script, they must not stop a real person. An SOS never
// depends on this server anyway, the phone texts the contacts itself.
// "Nimeona" is counted per session and address, so that contacts who share a carrier's address
// never use up each other's allowance.
const RATES = { create: [120, HOUR], view: [600, MINUTE], ack: [10, HOUR], failed: [120, MINUTE] };

const WRITE_TOKEN = /^[A-Za-z0-9_-]{43}$/;
const VIEW_TOKEN = /^[A-Za-z0-9_-]{22}$/;
const HASH = /^[A-Za-z0-9_-]{43}$/;
const SEALED = /^[A-Za-z0-9_-]+$/;
// Letters, spaces, apostrophes and hyphens. No digits, dots or slashes, so a name cannot carry a
// link or a phone number into a message that goes out under the service's name.
const NAME = /^\p{L}[\p{L}\p{M}' -]{0,39}$/u;
const PHONE = /^\+255[67]\d{8}$/;
const LINK = /^(.+)\/v#([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/;
const RETRY_MS = [30_000, 2 * MINUTE, 10 * MINUTE, 30 * MINUTE];

const CSP_PAGE = [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data: https://tile.openstreetmap.org",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
].join('; ');
const CSP_API = "default-src 'none'; frame-ancestors 'none'";

class HttpError extends Error {
    constructor(status, code, headers = {}) {
        super(code);
        this.status = status;
        this.code = code;
        this.headers = headers;
    }
}

const fail = (status, code, headers) => {
    throw new HttpError(status, code, headers);
};

function sealed(value, max) {
    return typeof value === 'string' && value.length >= 40 && value.length <= max && SEALED.test(value);
}

export function createApp({ config, db, sms, vault, now = Date.now, log = console }) {
    const statics = loadStatics();
    const rates = Object.fromEntries(
        Object.entries(RATES).map(([name, [max, windowMs]]) => [name, createRateLimiter({ max, windowMs, now })])
    );

    function limit(name, key) {
        if (!rates[name].take(key)) fail(429, 'slow_down', { 'Retry-After': String(rates[name].retryAfter(key)) });
    }

    function common(res) {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Referrer-Policy', 'strict-origin');
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
        res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
        if (config.publicUrl.startsWith('https://')) {
            res.setHeader('Strict-Transport-Security', 'max-age=31536000');
        }
    }

    function json(res, status, body, headers = {}) {
        res.writeHead(status, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            'Content-Security-Policy': CSP_API,
            ...headers,
        });
        res.end(JSON.stringify(body));
    }

    async function readJson(req) {
        if (!/^application\/json\s*(;|$)/i.test(String(req.headers['content-type'] ?? ''))) {
            fail(415, 'json_only');
        }
        if (Number(req.headers['content-length'] ?? 0) > LIMITS.bodyBytes) {
            fail(413, 'too_large', { Connection: 'close' });
        }
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
            size += chunk.length;
            if (size > LIMITS.bodyBytes) fail(413, 'too_large', { Connection: 'close' });
            chunks.push(chunk);
        }
        let value;
        try {
            value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        } catch {
            fail(400, 'bad_json');
        }
        if (!value || typeof value !== 'object' || Array.isArray(value)) fail(400, 'bad_json');
        return value;
    }

    function bearer(req, pattern) {
        const match = /^Bearer ([A-Za-z0-9_-]+)$/.exec(String(req.headers.authorization ?? ''));
        return match && pattern.test(match[1]) ? match[1] : null;
    }

    const state = (s) => ({
        kind: s.kind,
        status: s.status,
        deadline: s.deadline,
        notified: s.notified === 1,
        duress: s.duress === 1,
        lowBattery: s.low_battery_at !== null,
        batteryTold: s.battery_told === 1,
        endedAt: s.ended_at,
        acks: db.acks(s.id),
    });

    function checkDeadline(value, time) {
        if (!Number.isSafeInteger(value) || value < time + LIMITS.minTripMs || value > time + LIMITS.maxTripMs) {
            fail(400, 'bad_deadline');
        }
        return value;
    }

    // Who the server texts for this session, and with what name and link.
    function checkNotify(notify, viewHash) {
        if (!notify || typeof notify !== 'object') fail(400, 'bad_notify');
        const name = typeof notify.name === 'string' ? notify.name.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
        if (!NAME.test(name)) fail(400, 'bad_name');

        const contacts = notify.contacts;
        if (!Array.isArray(contacts) || contacts.length < 1 || contacts.length > LIMITS.contacts) {
            fail(400, 'bad_contacts');
        }
        if (!contacts.every((c) => typeof c === 'string' && PHONE.test(c)) || new Set(contacts).size !== contacts.length) {
            fail(400, 'bad_contacts');
        }

        // The link must be this server's viewer for this very session. Anything else would let
        // a caller put their own link into a message that the server sends.
        const match = typeof notify.link === 'string' ? LINK.exec(notify.link) : null;
        if (!match || match[1] !== config.publicUrl || hashToken(match[2]) !== viewHash) fail(400, 'bad_link');

        // Phones from before English was added send none, and get Swahili.
        const lang = notify.lang ?? 'sw';
        if (!LANGS.includes(lang)) fail(400, 'bad_lang');

        return { name, contacts, link: notify.link, lang };
    }

    function openNotify(session) {
        if (!session.notify) return null;
        try {
            return vault.open(session.notify);
        } catch {
            log.error(`The contacts of session ${session.id} could not be opened; was VAULT_KEY changed?`);
            return null;
        }
    }

    // The language goes along so that a "safe" message sent later can be written in it too.
    function enqueue(sessionId, to, message, name, kind, time, lang) {
        db.enqueue(sessionId, vault.seal({ to, message, name, kind, lang }), to.length, time);
    }

    async function createSession(req, res, token, ip) {
        const body = await readJson(req);
        // The link's view token must come from this write token; see viewTokenFor.
        if (body.viewHash !== hashToken(viewTokenFor(token))) {
            limit('failed', ip);
            fail(400, 'bad_view_hash');
        }
        const writeHash = hashToken(token);
        const existing = db.sessionByWrite(writeHash);
        if (existing) {
            // The phone sends again when it did not hear back. Same session: same answer.
            if (existing.view_hash !== body.viewHash || existing.kind !== body.kind) fail(409, 'conflict');
            return json(res, 200, state(existing));
        }

        limit('create', ip);
        if (body.kind !== 'sos' && body.kind !== 'trip') fail(400, 'bad_kind');
        if (typeof body.viewHash !== 'string' || !HASH.test(body.viewHash)) fail(400, 'bad_view_hash');
        if (!sealed(body.profile, LIMITS.sealedProfile)) fail(400, 'bad_profile');

        const time = now();
        const sos = body.kind === 'sos';
        const deadline = sos ? null : checkDeadline(body.deadline, time);
        // A trip needs to know who to text. An SOS may bring the same, so that the server texts the
        // contacts too, in case her own message never goes out (the phone taken before she pressed
        // send, say).
        const notify = sos && body.notify === undefined ? null : checkNotify(body.notify, body.viewHash);

        let id;
        try {
            id = db.transaction(() => {
                const created = db.insertSession({
                    writeHash,
                    viewHash: body.viewHash,
                    kind: body.kind,
                    status: sos ? 'alert' : 'watching',
                    profile: body.profile,
                    deadline,
                    notify: notify && vault.seal(notify),
                    now: time,
                });
                if (sos && notify) {
                    enqueue(created, notify.contacts, alertMessage(notify.name, notify.link, notify.lang), notify.name, 'alert', time, notify.lang);
                }
                return created;
            });
        } catch (error) {
            if (/UNIQUE/.test(error.message)) fail(409, 'conflict');
            throw error;
        }
        log.info(`Session ${id} started (${body.kind}).`);
        return json(res, 201, state(db.sessionById(id)));
    }

    async function addPoints(req, res, session) {
        const body = await readJson(req);
        if (session.status === 'ended') fail(409, 'ended');
        const points = body.points;
        if (!Array.isArray(points) || points.length < 1 || points.length > LIMITS.pointsPerBatch) fail(400, 'bad_points');
        if (!points.every((p) => sealed(p, LIMITS.sealedPoint))) fail(400, 'bad_points');

        const time = now();
        if (session.last_point_at !== null && time - session.last_point_at < LIMITS.pointGapMs) {
            fail(429, 'slow_down', { 'Retry-After': '2' });
        }
        db.addPoints(session.id, points, time, LIMITS.pointsPerSession);
        return json(res, 200, state(db.sessionById(session.id)));
    }

    async function updateSession(req, res, session) {
        const body = await readJson(req);
        if (session.status === 'ended') fail(409, 'ended');
        const time = now();

        if (body.duress === true) {
            // Her phone now looks as if the session is over, and keeps sharing. Her contacts are
            // told, even if they already had an SOS message, because this one says more.
            if (db.setDuress(session.id, time)) {
                log.warn(`Session ${session.id} was ended with the duress PIN.`);
                const notify = openNotify(session);
                if (notify) {
                    enqueue(session.id, notify.contacts, duressMessage(notify.name, notify.link, notify.lang), notify.name, 'duress', time, notify.lang);
                }
            }
        } else if (body.status === 'alert') {
            if (db.setAlert(session.id, time)) {
                log.warn(`Session ${session.id} raised an SOS.`);
                const notify = openNotify(session);
                if (notify) {
                    enqueue(session.id, notify.contacts, alertMessage(notify.name, notify.link, notify.lang), notify.name, 'alert', time, notify.lang);
                }
            }
        } else if (body.lowBattery === true) {
            // Sent by her phone once, when its battery is nearly empty and it is not charging.
            if (db.setLowBattery(session.id, time)) {
                log.info(`Session ${session.id} reported a low battery.`);
                const notify = openNotify(session);
                if (notify) {
                    const deadline = session.status === 'watching' ? session.deadline : null;
                    enqueue(session.id, notify.contacts, batteryMessage(notify.name, notify.link, deadline, notify.lang), notify.name, 'battery', time, notify.lang);
                }
            }
        } else if (body.deadline !== undefined) {
            if (session.kind !== 'trip' || session.status !== 'watching') fail(409, 'not_watching');
            db.setDeadline(session.id, checkDeadline(body.deadline, time), time);
        } else {
            fail(400, 'nothing_to_change');
        }
        return json(res, 200, state(db.sessionById(session.id)));
    }

    function endSession(res, session) {
        if (session.status !== 'ended') {
            const time = now();
            const told = session.notified === 1 || session.battery_told === 1;
            const notify = told ? openNotify(session) : null;
            // Ending drops the locations, who to text and any message still waiting.
            db.end(session.id, time);
            // The contacts were told something was wrong, or that her phone might die, so they
            // hear that it is over.
            if (notify) enqueue(session.id, notify.contacts, safeMessage(notify.name, notify.lang), notify.name, 'safe', time, notify.lang);
            log.info(`Session ${session.id} ended.`);
        }
        return json(res, 200, state(db.sessionById(session.id)));
    }

    function viewed(req, ip) {
        const token = bearer(req, VIEW_TOKEN);
        const session = token ? db.sessionByView(hashToken(token)) : null;
        if (!session) {
            limit('failed', ip);
            fail(404, 'not_found');
        }
        return session;
    }

    // A contact says they have seen the alert. Only while there is something to see: an SOS or a
    // trip that ran out. Her phone shows it on its next sync, and the other contacts on the page.
    async function acknowledge(req, res, ip) {
        const session = viewed(req, ip);
        const body = await readJson(req);
        if (!sealed(body.ack, LIMITS.sealedAck)) fail(400, 'bad_ack');
        if (session.status !== 'alert' && session.status !== 'overdue') fail(409, 'not_alert');
        limit('ack', `${session.id} ${ip}`);
        if (!db.addAck(session.id, body.ack, now(), LIMITS.acksPerSession)) fail(409, 'too_many');
        log.info(`Session ${session.id} was acknowledged by a contact.`);
        return json(res, 201, { acks: db.acks(session.id) });
    }

    function view(req, res, url, ip) {
        limit('view', ip);
        const session = viewed(req, ip);
        const after = Number(url.searchParams.get('after') ?? 0);
        if (!Number.isSafeInteger(after) || after < 0) fail(400, 'bad_after');

        const points =
            session.status === 'ended'
                ? []
                : after > 0
                  ? db.pointsAfter(session.id, after, LIMITS.viewPoints)
                  : db.latestPoints(session.id, LIMITS.viewPoints);
        return json(res, 200, {
            kind: session.kind,
            status: session.status,
            duress: session.duress === 1,
            deadline: session.deadline,
            createdAt: session.created_at,
            endedAt: session.ended_at,
            profile: session.profile,
            points: points.map((p) => ({ id: p.id, at: p.received_at, body: p.body })),
            acks: db.acks(session.id),
        });
    }

    async function api(req, res, path, url) {
        const ip = clientAddress(req, config.trustProxy);
        if (path === '/api/view') {
            if (req.method !== 'GET') fail(405, 'method', { Allow: 'GET' });
            return view(req, res, url, ip);
        }
        if (path === '/api/view/ack') {
            if (req.method !== 'POST') fail(405, 'method', { Allow: 'POST' });
            return acknowledge(req, res, ip);
        }
        if (path !== '/api/session' && path !== '/api/session/points') fail(404, 'not_found');

        const token = bearer(req, WRITE_TOKEN);
        if (!token) {
            limit('failed', ip);
            fail(401, 'token');
        }
        if (path === '/api/session' && req.method === 'PUT') return createSession(req, res, token, ip);

        const session = db.sessionByWrite(hashToken(token));
        if (!session) {
            limit('failed', ip);
            fail(404, 'not_found');
        }
        if (path === '/api/session/points') {
            if (req.method !== 'POST') fail(405, 'method', { Allow: 'POST' });
            return addPoints(req, res, session);
        }
        switch (req.method) {
            case 'GET':
                return json(res, 200, state(session));
            case 'PATCH':
                return updateSession(req, res, session);
            case 'DELETE':
                return endSession(res, session);
            default:
                fail(405, 'method', { Allow: 'PUT, GET, PATCH, DELETE' });
        }
    }

    function page(req, res, path) {
        const file = statics.get(path);
        if (!file) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Security-Policy': CSP_API });
            return res.end('Hakuna ukurasa huu.\n');
        }
        if (req.method !== 'GET' && req.method !== 'HEAD') {
            res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Security-Policy': CSP_API });
            return res.end();
        }
        const headers = { 'Cache-Control': 'no-cache', ETag: file.etag, 'Content-Security-Policy': CSP_PAGE };
        if (req.headers['if-none-match'] === file.etag) {
            res.writeHead(304, headers);
            return res.end();
        }
        res.writeHead(200, { ...headers, 'Content-Type': file.type, 'Content-Length': file.body.length });
        return res.end(req.method === 'HEAD' ? undefined : file.body);
    }

    async function handle(req, res) {
        common(res);
        const url = new URL(req.url ?? '/', 'http://localhost');
        if (url.pathname.startsWith('/api/')) return api(req, res, url.pathname, url);
        if (url.pathname === '/healthz') return json(res, 200, { ok: true });
        return page(req, res, url.pathname);
    }

    const server = createServer((req, res) => {
        handle(req, res).catch((error) => {
            if (res.headersSent) return res.destroy();
            if (error instanceof HttpError) return json(res, error.status, { error: error.code }, error.headers);
            log.error(`Request failed: ${error.message}`);
            return json(res, 500, { error: 'server' });
        });
    });
    server.headersTimeout = 10_000;
    server.requestTimeout = 20_000;

    async function deliver(due, time) {
        // The due messages were listed before the first send, and one send can take seconds.
        // A session ended in the meantime has had its messages taken out, so each is read again.
        const row = db.outboxById(due.id);
        if (!row) return;
        let message;
        try {
            message = vault.open(row.payload);
        } catch {
            log.error('A waiting text message could not be opened and was dropped. Was VAULT_KEY changed?');
            db.sent(row.id);
            return;
        }

        const day = tanzaniaDay(time);
        if (db.smsToday(day) + message.to.length > config.sms.dailyLimit) {
            db.postpone(row.id, time + 10 * MINUTE);
            log.error(`The daily limit of ${config.sms.dailyLimit} text messages is reached; the ${message.kind} message waits.`);
            return;
        }
        const to = message.to.filter((n) => db.numberToday(day, vault.tag(n)) < LIMITS.smsPerNumberPerDay);
        if (to.length === 0) {
            db.sent(row.id);
            log.warn(`The ${message.kind} message was dropped: its numbers had all reached their daily limit.`);
            return;
        }

        try {
            const accepted = await sms.send(to, message.message);
            db.sent(row.id);
            db.countSms(day, accepted);
            for (const number of to) db.countNumber(day, vault.tag(number));
            log.info(`Sent the ${message.kind} message to ${accepted} number(s).`);
            if (row.session_id === null) return;
            // Her phone reads notified as "your contacts were texted about the SOS", so a battery
            // warning sets a flag of its own.
            if (message.kind === 'battery') db.markBatteryTold(row.session_id);
            else db.markNotified(row.session_id);
            // The session ended while this message was on its way: tell them that too.
            const session = db.sessionById(row.session_id);
            if (message.kind !== 'safe' && session?.status === 'ended') {
                enqueue(session.id, message.to, safeMessage(message.name, message.lang), message.name, 'safe', now(), message.lang);
            }
        } catch (error) {
            if (row.attempts + 1 >= LIMITS.smsAttempts) {
                db.sent(row.id);
                log.error(`Gave up on the ${message.kind} message after ${row.attempts + 1} tries: ${error.message}`);
            } else {
                db.retry(row.id, time + RETRY_MS[row.attempts]);
                log.warn(`Could not send the ${message.kind} message (try ${row.attempts + 1}): ${error.message}`);
            }
        }
    }

    let busy = false;
    async function tick() {
        if (busy) return;
        busy = true;
        try {
            const time = now();
            for (const session of db.dueTrips(time)) {
                if (!db.markOverdue(session.id, time)) continue;
                log.warn(`Trip ${session.id} is overdue.`);
                const notify = openNotify(session);
                if (notify) {
                    enqueue(
                        session.id,
                        notify.contacts,
                        overdueMessage(notify.name, session.deadline, notify.link, notify.lang),
                        notify.name,
                        'overdue',
                        time,
                        notify.lang
                    );
                }
            }
            for (const row of db.dueOutbox(time, 20)) await deliver(row, time);
            db.purge(time - LIMITS.keepEndedMs, time - LIMITS.keepIdleMs, tanzaniaDay(time - 2 * DAY));
        } finally {
            busy = false;
        }
    }

    return { server, tick };
}
