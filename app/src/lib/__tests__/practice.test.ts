import { asActive, endPractice, extendPractice, practice, raisePractice, skipPractice, startPracticeSos, startPracticeTrip } from '../practice';
import { sessionLines } from '../slip';

const MINUTE = 60_000;
const at = Date.UTC(2026, 11, 18, 9, 0);
const facts = { contacts: 2, tracking: 'background' as const, server: true };

afterEach(() => endPractice());

describe('a practice run', () => {
    it('starts an SOS that shows as running, with the link working and the location going out', () => {
        startPracticeSos(at);
        expect(practice()).toEqual({ kind: 'sos', startedAt: at, deadline: null, status: 'alert', raisedAt: null });
        const keys = sessionLines(asActive(practice()!, at), facts).map((l) => `${l.key}:${l.mark}`);
        expect(keys).toEqual(expect.arrayContaining(['link:done', 'place:live']));
    });

    it('runs a trip: more time, then the deadline passes and the contacts would be texted', () => {
        startPracticeTrip(30, at);
        extendPractice(15, at);
        expect(practice()?.deadline).toBe(at + 45 * MINUTE);

        skipPractice(at + MINUTE);
        expect(practice()).toMatchObject({ status: 'overdue', deadline: at + MINUTE });
        const lines = sessionLines(asActive(practice()!, at + MINUTE), facts);
        expect(lines.find((l) => l.key === 'server-sms')?.text).toBe('Muda umepita na watu wako wametumiwa SMS');

        // An overdue trip cannot be extended, as on a real day.
        extendPractice(15, at + MINUTE);
        expect(practice()?.deadline).toBe(at + MINUTE);
    });

    it('raises a practice trip when SOS is pressed during it', () => {
        startPracticeTrip(30, at);
        startPracticeSos(at + MINUTE);
        expect(practice()).toMatchObject({ kind: 'trip', status: 'alert', raisedAt: at + MINUTE });
        raisePractice(at + 2 * MINUTE);
        expect(practice()?.raisedAt).toBe(at + MINUTE);
    });

    it('is gone once it ends', () => {
        startPracticeSos(at);
        endPractice();
        expect(practice()).toBeNull();
    });
});
