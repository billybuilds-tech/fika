import { setLang } from '../i18n';
import { duration, readinessLines, sessionLines, timeLeft } from '../slip';
import type { Active } from '../storage';

const base: Active = {
    kind: 'sos',
    secrets: { writeToken: 'w', viewToken: 'v', key: 'k' },
    startedAt: new Date(2026, 11, 18, 14, 0).getTime(),
    deadline: null,
    status: 'alert',
    synced: true,
    notified: false,
    lastSentAt: null,
    lastAccuracy: null,
    smsAt: null,
    smsCount: 0,
    raisedAt: null,
    reminders: [],
};

const facts = { contacts: 3, tracking: 'background' as const, server: true };
const marks = (lines: { key: string; mark: string }[]) => Object.fromEntries(lines.map((l) => [l.key, l.mark]));

describe('the live slip', () => {
    it('shows an SOS whose SMS has not gone out as waiting', () => {
        expect(marks(sessionLines(base, facts))).toEqual({ start: 'done', sms: 'pending', link: 'done', place: 'pending' });
    });

    it('marks the location live once one has gone out, with its time', () => {
        const at = base.startedAt + 60_000;
        const place = sessionLines({ ...base, lastSentAt: at, lastAccuracy: 9, smsAt: at, smsCount: 3 }, facts).find((l) => l.key === 'place');
        expect(place).toMatchObject({ mark: 'live', time: at });
        expect(place?.detail).toContain('mita 9');
    });

    it('says plainly when locations only go out with the app open, or not at all', () => {
        expect(marks(sessionLines(base, { ...facts, tracking: 'foreground' })).foreground).toBe('failed');
        expect(marks(sessionLines(base, { ...facts, tracking: 'none' })).place).toBe('failed');
    });

    it('waits on the network for an SOS the server has not heard of yet', () => {
        expect(marks(sessionLines({ ...base, synced: false }, facts)).link).toBe('pending');
    });

    it('marks an overdue trip as failed at its deadline', () => {
        const deadline = base.startedAt + 30 * 60_000;
        const trip = { ...base, kind: 'trip' as const, status: 'overdue' as const, deadline, notified: true };
        expect(sessionLines(trip, facts).find((l) => l.key === 'server-sms')).toMatchObject({ mark: 'failed', time: deadline });
    });

    it('flags a trip the server lost instead of promising SMS that will not come', () => {
        const trip = { ...base, kind: 'trip' as const, status: 'watching' as const, deadline: base.startedAt + 1, synced: false };
        const lines = sessionLines(trip, facts);
        expect(lines.find((l) => l.key === 'server-sms')).toBeUndefined();
        expect(marks(lines).link).toBe('failed');
    });

    it('speaks of one person in the singular', () => {
        const trip = { ...base, kind: 'trip' as const, status: 'watching' as const, deadline: base.startedAt + 1 };
        expect(sessionLines(trip, { ...facts, contacts: 1 }).find((l) => l.key === 'server-sms')?.text).toContain('mtu wako 1 atatumiwa');
    });

    it('says when the build has no server', () => {
        const lines = sessionLines(base, { ...facts, server: false });
        expect(marks(lines).link).toBe('failed');
        expect(lines.find((l) => l.key === 'place')).toBeUndefined();
    });
});

describe('"Nimeona" on the slip', () => {
    const acks = [
        { name: 'Juma', at: base.startedAt + 60_000 },
        { name: '', at: base.startedAt + 120_000 },
    ];

    it('lists each contact who has seen the alert, at the time they said so', () => {
        const lines = sessionLines({ ...base, acks }, facts).filter((l) => l.key.startsWith('ack'));
        expect(lines.map((l) => [l.text, l.time, l.mark])).toEqual([
            ['Juma ameona', acks[0].at, 'done'],
            ['Mtu mwenye link ameona', acks[1].at, 'done'],
        ]);
    });

    it('says nothing of them while a trip is still running', () => {
        const watching = { ...base, kind: 'trip' as const, status: 'watching' as const, deadline: base.startedAt + 30 * 60_000, acks };
        expect(sessionLines(watching, facts).some((l) => l.key.startsWith('ack'))).toBe(false);
    });
});

describe('the readiness slip', () => {
    const ready = { contacts: ['Mama'], pin: true, location: 'always' as const, notifications: true, server: true, pendingEnds: 0, finished: null };

    it('is all done when everything is set', () => {
        expect(readinessLines(ready).every((l) => l.mark === 'done')).toBe(true);
    });

    it('puts an unconfirmed end first', () => {
        expect(readinessLines({ ...ready, pendingEnds: 1 })[0]).toMatchObject({ key: 'pending-end', mark: 'pending' });
    });

    it('fails on missing contacts and location', () => {
        const m = marks(readinessLines({ ...ready, contacts: [], location: 'denied' }));
        expect(m.contacts).toBe('failed');
        expect(m.location).toBe('failed');
    });
});

describe('times', () => {
    it('counts down in minutes and seconds, with hours when there are any', () => {
        expect(timeLeft(65_000)).toBe('1:05');
        expect(timeLeft(3_725_000)).toBe('1:02:05');
        expect(timeLeft(-5)).toBe('0:00');
        expect(timeLeft(500)).toBe('0:01');
    });

    it('names durations the way people say them', () => {
        expect([15, 60, 90, 120, 135].map(duration)).toEqual(['dakika 15', 'saa 1', 'saa 1 na nusu', 'saa 2', 'saa 2 na dakika 15']);
    });
});

describe('in English', () => {
    beforeAll(() => setLang('en'));
    afterAll(() => setLang('sw'));

    it('names durations', () => {
        expect([15, 60, 90, 120, 135].map(duration)).toEqual(['15 minutes', '1 hour', '1 hour 30 minutes', '2 hours', '2 hours 15 minutes']);
    });

    it('writes the slip with the same marks', () => {
        const lines = sessionLines(base, facts);
        expect(marks(lines)).toEqual({ start: 'done', sms: 'pending', link: 'done', place: 'pending' });
        expect(lines.map((l) => l.text)).toEqual(['SOS turned on', 'Your text has not gone out yet', 'The tracking link works', 'Finding where you are']);
        const trip = sessionLines({ ...base, kind: 'trip', status: 'watching', deadline: base.startedAt + 30 * 60_000 }, { ...facts, contacts: 1 });
        expect(trip.find((l) => l.key === 'server-sms')?.text).toBe('If you do not confirm, your 1 contact gets a text');
    });
});

describe('the low battery line', () => {
    it('says the contacts are being told, then that they were', () => {
        const trip: Active = { ...base, kind: 'trip', status: 'watching', deadline: base.startedAt + 3_600_000, lowBattery: true };
        expect(sessionLines(trip, facts).find((l) => l.key === 'battery')).toMatchObject({ mark: 'pending', text: 'Watu wako wanaambiwa kuwa chaji iko chini' });
        expect(sessionLines({ ...trip, batteryTold: true }, facts).find((l) => l.key === 'battery')).toMatchObject({ mark: 'done', text: 'Watu wako wameambiwa kuwa chaji iko chini' });
    });

    it('is left out when the server texts no one, or has not heard of the session', () => {
        const sos: Active = { ...base, lowBattery: true };
        expect(sessionLines({ ...sos, notifies: false }, facts).find((l) => l.key === 'battery')).toBeUndefined();
        expect(sessionLines({ ...sos, notifies: true, synced: false }, facts).find((l) => l.key === 'battery')).toBeUndefined();
        expect(sessionLines({ ...sos, notifies: true }, facts).find((l) => l.key === 'battery')).toBeDefined();
    });
});
