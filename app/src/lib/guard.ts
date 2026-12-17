import { lockoutMs, pinMatches } from './pin';
import { loadFailures, loadPin, saveFailures } from './storage';

export type PinCheck = { ok: true } | { ok: false; waitMs: number };

// Checks the PIN that stops an alert or a trip, counting wrong tries across app restarts.
export async function checkPin(pin: string, now = Date.now()): Promise<PinCheck> {
    const record = await loadPin();
    if (!record) return { ok: false, waitMs: 0 };

    const failures = await loadFailures();
    const wait = failures.last + lockoutMs(failures.count) - now;
    if (wait > 0) return { ok: false, waitMs: wait };

    if (await pinMatches(pin, record)) {
        await saveFailures({ count: 0, last: 0 });
        return { ok: true };
    }
    const next = { count: failures.count + 1, last: now };
    await saveFailures(next);
    return { ok: false, waitMs: lockoutMs(next.count) };
}
