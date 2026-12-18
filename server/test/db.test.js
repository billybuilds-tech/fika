import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { openDatabase } from '../src/db.js';

test('brings a database from the first version up to date and keeps its sessions', () => {
    const folder = mkdtempSync(join(tmpdir(), 'fika-db-'));
    const path = join(folder, 'fika.db');
    try {
        // The sessions table as the first version made it.
        const old = new DatabaseSync(path);
        old.exec(`CREATE TABLE sessions (
            id INTEGER PRIMARY KEY, write_hash TEXT NOT NULL UNIQUE, view_hash TEXT NOT NULL UNIQUE,
            kind TEXT NOT NULL, status TEXT NOT NULL, profile TEXT NOT NULL, deadline INTEGER, trip TEXT,
            notified INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
            last_point_at INTEGER, ended_at INTEGER)`);
        old.exec(`INSERT INTO sessions (write_hash, view_hash, kind, status, profile, trip, created_at, updated_at)
                  VALUES ('w', 'v', 'trip', 'watching', 'p', 'sealed-contacts', 1, 1)`);
        old.close();

        const db = openDatabase(path);
        const row = db.sessionByWrite('w');
        assert.equal(row.notify, 'sealed-contacts');
        assert.equal(row.duress, 0);
        assert.equal(row.low_battery_at, null);
        assert.equal(row.battery_told, 0);
        assert.equal(db.raw.prepare('PRAGMA user_version').get().user_version, 2);
        db.close();

        // Opening it again changes nothing.
        const again = openDatabase(path);
        assert.equal(again.sessionByWrite('w').notify, 'sealed-contacts');
        again.close();
    } finally {
        rmSync(folder, { recursive: true, force: true });
    }
});

test('adds the low battery columns to a database of version 1', () => {
    const folder = mkdtempSync(join(tmpdir(), 'fika-db-'));
    const path = join(folder, 'fika.db');
    try {
        const old = new DatabaseSync(path);
        old.exec(`CREATE TABLE sessions (
            id INTEGER PRIMARY KEY, write_hash TEXT NOT NULL UNIQUE, view_hash TEXT NOT NULL UNIQUE,
            kind TEXT NOT NULL, status TEXT NOT NULL, profile TEXT NOT NULL, deadline INTEGER, notify TEXT,
            notified INTEGER NOT NULL DEFAULT 0, duress INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL, last_point_at INTEGER, ended_at INTEGER)`);
        old.exec(`INSERT INTO sessions (write_hash, view_hash, kind, status, profile, notify, duress, created_at, updated_at)
                  VALUES ('w', 'v', 'sos', 'alert', 'p', 'sealed-contacts', 1, 1, 1)`);
        old.exec('PRAGMA user_version = 1');
        old.close();

        const db = openDatabase(path);
        const row = db.sessionByWrite('w');
        assert.equal(row.duress, 1);
        assert.equal(row.low_battery_at, null);
        assert.equal(row.battery_told, 0);
        assert.equal(db.setLowBattery(row.id, 5), true);
        assert.equal(db.setLowBattery(row.id, 6), false);
        assert.equal(db.raw.prepare('PRAGMA user_version').get().user_version, 2);
        db.close();
    } finally {
        rmSync(folder, { recursive: true, force: true });
    }
});
