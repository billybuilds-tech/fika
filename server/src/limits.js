// A fixed-window counter per key, kept in memory. A restart forgets it, which is fine for limits
// meant to slow down abuse; the daily text message limit is kept in the database instead.
export function createRateLimiter({ max, windowMs, now = Date.now }) {
    const windows = new Map();

    return {
        take(key) {
            const time = now();
            let entry = windows.get(key);
            if (!entry || entry.resetAt <= time) {
                if (windows.size >= 10000) {
                    for (const [k, v] of windows) if (v.resetAt <= time) windows.delete(k);
                    // Still full: forget the oldest window rather than grow without end.
                    if (windows.size >= 10000) windows.delete(windows.keys().next().value);
                }
                entry = { count: 0, resetAt: time + windowMs };
                windows.set(key, entry);
            }
            entry.count += 1;
            return entry.count <= max;
        },
        retryAfter(key) {
            const entry = windows.get(key);
            return entry ? Math.max(1, Math.ceil((entry.resetAt - now()) / 1000)) : 1;
        },
    };
}

// The address of the caller. Behind a proxy (Railway has one) the last addresses in
// X-Forwarded-For were added by proxies we trust; anything before them could be made up.
export function clientAddress(req, trustedHops) {
    if (trustedHops > 0) {
        const forwarded = String(req.headers['x-forwarded-for'] ?? '')
            .split(',')
            .map((part) => part.trim())
            .filter(Boolean);
        if (forwarded.length >= trustedHops) return forwarded[forwarded.length - trustedHops];
    }
    return req.socket.remoteAddress ?? 'unknown';
}
