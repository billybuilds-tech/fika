import { useSyncExternalStore } from 'react';

// Swahili first, English second. Every text is written where it is used, as a pair, so that
// whoever reads the code sees both and a missing translation cannot hide in a separate file.
// The choice is saved by storage.ts; this module stays free of storage so tests can use it.

export type Lang = 'sw' | 'en';

let lang: Lang = 'sw';
const listeners = new Set<() => void>();

export const currentLang = () => lang;

export function t(sw: string, en: string): string {
    return lang === 'en' ? en : sw;
}

export function setLang(next: Lang) {
    if (next === lang) return;
    lang = next;
    for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

// Screens call this so they draw again, in the new language, when she changes it.
export const useLang = (): Lang => useSyncExternalStore(subscribe, currentLang);
