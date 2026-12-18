import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// What the server keeps. Locations arrive already encrypted by the phone (points.body), and the
// server has no key for them. Neither does it for acks.body, which the contacts' page seals. Who to text (sessions.notify) and waiting text messages are sealed
// with the vault.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY,
    write_hash TEXT NOT NULL UNIQUE,
    view_hash TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL CHECK (kind IN ('sos', 'trip')),
    status TEXT NOT NULL CHECK (status IN ('watching', 'overdue', 'alert', 'ended')),
    profile TEXT NOT NULL,
    deadline INTEGER,
    -- Her name, her contacts' numbers and the link, sealed, for the server's own text messages.
    notify TEXT,
    notified INTEGER NOT NULL DEFAULT 0,
    -- She ended the session with her duress PIN: her phone shows it as over, but it is not.
    duress INTEGER NOT NULL DEFAULT 0,
    -- Her phone said its battery was nearly empty, and when the contacts got a text about it.
    -- Kept apart from notified, which means they were told something is wrong.
    low_battery_at INTEGER,
    battery_told INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    last_point_at INTEGER,
    ended_at INTEGER
);
CREATE INDEX IF NOT EXISTS sessions_due ON sessions (status, deadline);

CREATE TABLE IF NOT EXISTS points (
    id INTEGER PRIMARY KEY,
    session_id INTEGER NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    received_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS points_session ON points (session_id, id);

-- A contact pressed "Nimeona" ("I have seen it") on the page. The body holds the name they gave,
-- sealed in their browser with the session key, so only her phone and the page can read it.
CREATE TABLE IF NOT EXISTS acks (
    id INTEGER PRIMARY KEY,
    session_id INTEGER NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    received_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS acks_session ON acks (session_id, id);

CREATE TABLE IF NOT EXISTS outbox (
    id INTEGER PRIMARY KEY,
    session_id INTEGER REFERENCES sessions (id) ON DELETE SET NULL,
    payload TEXT NOT NULL,
    recipients INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    next_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS outbox_due ON outbox (next_at);

CREATE TABLE IF NOT EXISTS sms_days (
    day TEXT PRIMARY KEY,
    sent INTEGER NOT NULL
);

-- Messages per phone number per day, so nobody can use the server to flood one number. The
-- number is stored as a keyed hash (vault.tag), which a copy of the database cannot reverse.
CREATE TABLE IF NOT EXISTS sms_numbers (
    day TEXT NOT NULL,
    number TEXT NOT NULL,
    sent INTEGER NOT NULL,
    PRIMARY KEY (day, number)
);
`;

// Databases made by an earlier version are brought up to this one. user_version counts the steps.
const VERSION = 2;

function migrate(db) {
    if (db.prepare('PRAGMA user_version').get().user_version >= VERSION) return;
    db.exec('BEGIN IMMEDIATE');
    try {
        const columns = db.prepare('PRAGMA table_info(sessions)').all().map((c) => c.name);
        // 1: trip details became "who to text", for an SOS as well as a trip; duress was added.
        if (columns.includes('trip')) db.exec('ALTER TABLE sessions RENAME COLUMN trip TO notify');
        if (!columns.includes('duress')) db.exec('ALTER TABLE sessions ADD COLUMN duress INTEGER NOT NULL DEFAULT 0');
        // 2: the low battery warning.
        if (!columns.includes('low_battery_at')) db.exec('ALTER TABLE sessions ADD COLUMN low_battery_at INTEGER');
        if (!columns.includes('battery_told')) db.exec('ALTER TABLE sessions ADD COLUMN battery_told INTEGER NOT NULL DEFAULT 0');
        db.exec(`PRAGMA user_version = ${VERSION}`);
        db.exec('COMMIT');
    } catch (error) {
        db.exec('ROLLBACK');
        throw error;
    }
}

export function openDatabase(path) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    const db = new DatabaseSync(path);
    db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
    db.exec(SCHEMA);
    migrate(db);

    const sql = (text) => db.prepare(text);
    const q = {
        byId: sql('SELECT * FROM sessions WHERE id = ?'),
        byWrite: sql('SELECT * FROM sessions WHERE write_hash = ?'),
        byView: sql('SELECT * FROM sessions WHERE view_hash = ?'),
        insert: sql(`INSERT INTO sessions (write_hash, view_hash, kind, status, profile, deadline, notify, created_at, updated_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`),
        addPoint: sql('INSERT INTO points (session_id, body, received_at) VALUES (?, ?, ?)'),
        touch: sql('UPDATE sessions SET last_point_at = ?, updated_at = ? WHERE id = ?'),
        trim: sql(`DELETE FROM points WHERE session_id = ? AND id <= (
                     SELECT id FROM points WHERE session_id = ? ORDER BY id DESC LIMIT 1 OFFSET ?)`),
        pointsAfter: sql('SELECT id, body, received_at FROM points WHERE session_id = ? AND id > ? ORDER BY id LIMIT ?'),
        latestPoints: sql('SELECT id, body, received_at FROM points WHERE session_id = ? ORDER BY id DESC LIMIT ?'),
        setDeadline: sql("UPDATE sessions SET deadline = ?, updated_at = ? WHERE id = ? AND status = 'watching'"),
        setAlert: sql("UPDATE sessions SET status = 'alert', updated_at = ? WHERE id = ? AND status IN ('watching', 'overdue')"),
        setDuress: sql("UPDATE sessions SET status = 'alert', duress = 1, updated_at = ? WHERE id = ? AND status <> 'ended' AND duress = 0"),
        setLowBattery: sql("UPDATE sessions SET low_battery_at = ?, updated_at = ? WHERE id = ? AND status <> 'ended' AND low_battery_at IS NULL"),
        due: sql("SELECT * FROM sessions WHERE status = 'watching' AND deadline <= ? ORDER BY deadline LIMIT 50"),
        markOverdue: sql("UPDATE sessions SET status = 'overdue', updated_at = ? WHERE id = ? AND status = 'watching'"),
        end: sql(`UPDATE sessions SET status = 'ended', notify = NULL, ended_at = ?, updated_at = ?
                  WHERE id = ? AND status <> 'ended'`),
        dropPoints: sql('DELETE FROM points WHERE session_id = ?'),
        addAck: sql('INSERT INTO acks (session_id, body, received_at) VALUES (?, ?, ?)'),
        acks: sql('SELECT body, received_at FROM acks WHERE session_id = ? ORDER BY id'),
        countAcks: sql('SELECT COUNT(*) AS n FROM acks WHERE session_id = ?'),
        dropAcks: sql('DELETE FROM acks WHERE session_id = ?'),
        notified: sql('UPDATE sessions SET notified = 1 WHERE id = ?'),
        batteryTold: sql('UPDATE sessions SET battery_told = 1 WHERE id = ?'),
        enqueue: sql('INSERT INTO outbox (session_id, payload, recipients, next_at, created_at) VALUES (?, ?, ?, ?, ?)'),
        cancelOutbox: sql('DELETE FROM outbox WHERE session_id = ?'),
        dueOutbox: sql('SELECT * FROM outbox WHERE next_at <= ? ORDER BY id LIMIT ?'),
        outboxById: sql('SELECT * FROM outbox WHERE id = ?'),
        sent: sql('DELETE FROM outbox WHERE id = ?'),
        retry: sql('UPDATE outbox SET attempts = attempts + 1, next_at = ? WHERE id = ?'),
        postpone: sql('UPDATE outbox SET next_at = ? WHERE id = ?'),
        smsToday: sql('SELECT sent FROM sms_days WHERE day = ?'),
        countSms: sql(`INSERT INTO sms_days (day, sent) VALUES (?, ?)
                       ON CONFLICT (day) DO UPDATE SET sent = sent + excluded.sent`),
        purgeSessions: sql(`DELETE FROM sessions
                            WHERE (ended_at IS NOT NULL AND ended_at < ?)
                               OR (ended_at IS NULL AND COALESCE(last_point_at, created_at) < ?)`),
        numberToday: sql('SELECT sent FROM sms_numbers WHERE day = ? AND number = ?'),
        countNumber: sql(`INSERT INTO sms_numbers (day, number, sent) VALUES (?, ?, 1)
                          ON CONFLICT (day, number) DO UPDATE SET sent = sent + 1`),
        purgeDays: sql('DELETE FROM sms_days WHERE day < ?'),
        purgeNumbers: sql('DELETE FROM sms_numbers WHERE day < ?'),
    };

    function transaction(work) {
        db.exec('BEGIN IMMEDIATE');
        try {
            const result = work();
            db.exec('COMMIT');
            return result;
        } catch (error) {
            db.exec('ROLLBACK');
            throw error;
        }
    }

    return {
        raw: db,
        transaction,
        sessionById: (id) => q.byId.get(id),
        sessionByWrite: (hash) => q.byWrite.get(hash),
        sessionByView: (hash) => q.byView.get(hash),
        insertSession: (s) =>
            q.insert.run(s.writeHash, s.viewHash, s.kind, s.status, s.profile, s.deadline, s.notify, s.now, s.now)
                .lastInsertRowid,
        addPoints(sessionId, bodies, now, keep) {
            transaction(() => {
                for (const body of bodies) q.addPoint.run(sessionId, body, now);
                q.touch.run(now, now, sessionId);
                q.trim.run(sessionId, sessionId, keep);
            });
        },
        pointsAfter: (sessionId, after, limit) => q.pointsAfter.all(sessionId, after, limit),
        latestPoints: (sessionId, limit) => q.latestPoints.all(sessionId, limit).reverse(),
        setDeadline: (id, deadline, now) => q.setDeadline.run(deadline, now, id).changes === 1,
        // A trip that ran out becoming an SOS, or the duress PIN, is news. Contacts who said they
        // had seen what came before are asked again, so "seen" on her phone means seen this.
        setAlert: (id, now) => transaction(() => {
            const changed = q.setAlert.run(now, id).changes === 1;
            if (changed) q.dropAcks.run(id);
            return changed;
        }),
        setDuress: (id, now) => transaction(() => {
            const changed = q.setDuress.run(now, id).changes === 1;
            if (changed) q.dropAcks.run(id);
            return changed;
        }),
        // Once per session. Returns whether this call was the first.
        setLowBattery: (id, now) => q.setLowBattery.run(now, now, id).changes === 1,
        dueTrips: (now) => q.due.all(now),
        markOverdue: (id, now) => q.markOverdue.run(now, id).changes === 1,
        end(id, now) {
            return transaction(() => {
                const changed = q.end.run(now, now, id).changes === 1;
                if (changed) {
                    q.dropPoints.run(id);
                    q.dropAcks.run(id);
                    q.cancelOutbox.run(id);
                }
                return changed;
            });
        },
        // Adds an ack unless the session already has `max`. Returns whether it was added.
        addAck(sessionId, body, now, max) {
            return transaction(() => {
                if (q.countAcks.get(sessionId).n >= max) return false;
                q.addAck.run(sessionId, body, now);
                return true;
            });
        },
        acks: (sessionId) => q.acks.all(sessionId).map((a) => ({ at: a.received_at, body: a.body })),
        markNotified: (id) => q.notified.run(id),
        markBatteryTold: (id) => q.batteryTold.run(id),
        enqueue: (sessionId, payload, recipients, now) => q.enqueue.run(sessionId, payload, recipients, now, now),
        dueOutbox: (now, limit) => q.dueOutbox.all(now, limit),
        outboxById: (id) => q.outboxById.get(id),
        sent: (id) => q.sent.run(id),
        retry: (id, nextAt) => q.retry.run(nextAt, id),
        postpone: (id, nextAt) => q.postpone.run(nextAt, id),
        smsToday: (day) => q.smsToday.get(day)?.sent ?? 0,
        countSms: (day, count) => q.countSms.run(day, count),
        numberToday: (day, number) => q.numberToday.get(day, number)?.sent ?? 0,
        countNumber: (day, number) => q.countNumber.run(day, number),
        purge(endedBefore, idleBefore, dayBefore) {
            const removed = q.purgeSessions.run(endedBefore, idleBefore).changes;
            q.purgeDays.run(dayBefore);
            q.purgeNumbers.run(dayBefore);
            return removed;
        },
        close: () => db.close(),
    };
}
