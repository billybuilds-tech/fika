import { useEffect, useState } from 'react';

// The current time, refreshed every `every` ms while the screen is mounted.
export function useNow(every = 1000, on = true) {
    const [now, setNow] = useState(Date.now());
    useEffect(() => {
        if (!on) return;
        setNow(Date.now());
        const timer = setInterval(() => setNow(Date.now()), every);
        return () => clearInterval(timer);
    }, [every, on]);
    return now;
}
