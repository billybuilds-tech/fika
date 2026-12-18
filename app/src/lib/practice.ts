import { useSyncExternalStore } from 'react';
import type { Active } from './storage';

// A practice run lives only in memory. Nothing is saved, texted, shared or sent to the server,
// and closing the app ends it. It goes through the same screens as a real session so that she
// sees what she will see on the day.

export interface Practice {
    kind: 'sos' | 'trip';
    startedAt: number;
    deadline: number | null;
    status: 'watching' | 'overdue' | 'alert';
    raisedAt: number | null;
}

const MINUTE = 60_000;
let current: Practice | null = null;
const listeners = new Set<() => void>();

function set(next: Practice | null) {
    current = next;
    for (const listener of listeners) listener();
}

export const practice = () => current;

export function usePractice(): Practice | null {
    return useSyncExternalStore(
        (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        () => current
    );
}

export function startPracticeSos(now = Date.now()) {
    // An SOS pressed during a practice trip raises that trip, as it would for real.
    if (current?.kind === 'trip') return raisePractice(now);
    set({ kind: 'sos', startedAt: now, deadline: null, status: 'alert', raisedAt: null });
}

export function startPracticeTrip(minutes: number, now = Date.now()) {
    set({ kind: 'trip', startedAt: now, deadline: now + minutes * MINUTE, status: 'watching', raisedAt: null });
}

export function raisePractice(now = Date.now()) {
    if (current) set({ ...current, status: 'alert', raisedAt: current.raisedAt ?? now });
}

export function extendPractice(minutes: number, now = Date.now()) {
    if (current?.kind !== 'trip' || current.status !== 'watching') return;
    set({ ...current, deadline: Math.max(current.deadline ?? now, now) + minutes * MINUTE });
}

// Jumps to the end of a practice trip, to see what happens when she does not confirm.
export function skipPractice(now = Date.now()) {
    if (current?.kind !== 'trip' || current.status !== 'watching') return;
    set({ ...current, deadline: now, status: 'overdue' });
}

export const endPractice = () => set(null);

// The practice run dressed as a session, so the live screen and its slip show it the way they
// would show a real one: link working, location going out, the server texting when it would.
export function asActive(p: Practice, now = Date.now()): Active {
    return {
        kind: p.kind,
        secrets: { writeToken: 'practice', viewToken: 'practice', key: 'practice' },
        startedAt: p.startedAt,
        deadline: p.deadline,
        status: p.status,
        synced: true,
        notified: p.status === 'overdue' || (p.status === 'alert' && p.kind === 'trip'),
        lastSentAt: now,
        lastAccuracy: 12,
        smsAt: null,
        smsCount: 0,
        raisedAt: p.raisedAt,
        reminders: [],
        notifies: true,
        duress: false,
        hidden: false,
    };
}
