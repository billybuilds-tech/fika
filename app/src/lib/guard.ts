import { t } from './i18n';
import { lockoutMs, pinMatches } from './pin';
import { loadDuressPin, loadFailures, loadPin, saveFailures } from './storage';

// duress: the PIN typed was her duress PIN, not her own. Only the screen that ends a session
// acts on it; everywhere else it counts as wrong.
export type PinCheck = { ok: true; duress: boolean } | { ok: false; waitMs: number };

// "sekunde 30" or "dakika 4" ("30 seconds", "4 minutes"), for the wait after wrong tries.
export function waitWords(ms: number): string {
    const s = Math.ceil(ms / 1000);
    if (s < 60) return t(`sekunde ${s}`, s === 1 ? '1 second' : `${s} seconds`);
    const m = Math.ceil(s / 60);
    return t(`dakika ${m}`, m === 1 ? '1 minute' : `${m} minutes`);
}

// How long until the next try is allowed, so the screen can say it before anyone types.
export async function pinWait(now = Date.now()): Promise<number> {
    const failures = await loadFailures();
    return Math.max(0, failures.last + lockoutMs(failures.count) - now);
}

// Checks the PIN that stops an alert or a trip, counting wrong tries across app restarts.
export async function checkPin(pin: string, now = Date.now()): Promise<PinCheck> {
    const record = await loadPin();
    if (!record) return { ok: false, waitMs: 0 };

    const failures = await loadFailures();
    const wait = failures.last + lockoutMs(failures.count) - now;
    if (wait > 0) return { ok: false, waitMs: wait };

    if (await pinMatches(pin, record)) {
        await saveFailures({ count: 0, last: 0 });
        return { ok: true, duress: false };
    }
    const duress = await loadDuressPin();
    if (duress && (await pinMatches(pin, duress))) {
        // Counted as a right PIN, so no wait follows that someone watching could notice.
        await saveFailures({ count: 0, last: 0 });
        return { ok: true, duress: true };
    }
    const next = { count: failures.count + 1, last: now };
    await saveFailures(next);
    return { ok: false, waitMs: lockoutMs(next.count) };
}
