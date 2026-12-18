import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import type { Secrets } from './crypto';
import { currentLang, type Lang, setLang } from './i18n';
import type { PinRecord } from './pin';

// Names, numbers, the PIN hash and the keys of a running session live in SecureStore, which
// Android encrypts with a key from its keystore. AsyncStorage holds only sealed locations waiting
// to be sent, which are unreadable without the key, and the language she picked.

export interface Contact {
    name: string;
    phone: string;
}

export interface Profile {
    name: string;
    contacts: Contact[];
    // Her own number, if she gave it (+255...). The contacts' page offers a button to call her.
    phone?: string;
}

export type Status = 'watching' | 'overdue' | 'alert' | 'ended';

export interface Active {
    kind: 'sos' | 'trip';
    secrets: Secrets;
    startedAt: number;
    deadline: number | null;
    status: Status;
    // The server knows about the session.
    synced: boolean;
    // The server has texted the contacts.
    notified: boolean;
    lastSentAt: number | null;
    // Accuracy in metres of the last location that went out.
    lastAccuracy: number | null;
    // When the phone's SMS app was opened with the message, and for how many people.
    smsAt: number | null;
    smsCount: number;
    // When a trip was turned into an SOS.
    raisedAt: number | null;
    reminders: string[];
    // The server has her contacts for this session and texts them itself. Always so for a trip.
    notifies?: boolean;
    // She ended it with the duress PIN: the server must be told, until it confirms.
    duress?: boolean;
    // The screens show no running session, though it runs. Cleared when she raises an SOS.
    hidden?: boolean;
    // Contacts who said on the page that they have seen the alert. name is '' when they gave none.
    acks?: Ack[];
    // The language of the server's texts and the contacts' page, fixed when the session starts.
    // A sync can run with no screen open, before the saved language has been read.
    lang?: Lang;
    // The battery ran low while it was running. Sent to the server until it confirms, once.
    lowBattery?: boolean;
    // The server has texted her contacts that the phone may die.
    batteryTold?: boolean;
}

export interface Ack {
    name: string;
    at: number;
}

// The last session that ended, kept so the home screen can say how it went. Times only.
export interface Finished {
    kind: 'sos' | 'trip';
    startedAt: number;
    endedAt: number;
}

const KEYS = {
    profile: 'fika.profile',
    pin: 'fika.pin',
    duressPin: 'fika.pin.duress',
    failures: 'fika.pin.failures',
    active: 'fika.active',
    finished: 'fika.finished',
    pendingEnds: 'fika.pending-ends',
    queue: 'fika.queue',
    lang: 'fika.lang',
};

async function readJson<T>(key: string): Promise<T | null> {
    try {
        // Android can lose the keystore key (after the lock screen is removed, for one), and
        // then the item cannot be read back. It is treated as missing rather than as a crash.
        const text = await SecureStore.getItemAsync(key);
        return text ? (JSON.parse(text) as T) : null;
    } catch {
        return null;
    }
}

const writeJson = (key: string, value: unknown) => SecureStore.setItemAsync(key, JSON.stringify(value));

export const loadProfile = () => readJson<Profile>(KEYS.profile);
export const saveProfile = (profile: Profile) => writeJson(KEYS.profile, profile);

export const loadPin = () => readJson<PinRecord>(KEYS.pin);
export const savePin = (record: PinRecord) => writeJson(KEYS.pin, record);

export const loadDuressPin = () => readJson<PinRecord>(KEYS.duressPin);
export const saveDuressPin = (record: PinRecord) => writeJson(KEYS.duressPin, record);
export const clearDuressPin = () => SecureStore.deleteItemAsync(KEYS.duressPin);

export interface Failures {
    count: number;
    last: number;
}
export const loadFailures = async () => (await readJson<Failures>(KEYS.failures)) ?? { count: 0, last: 0 };
export const saveFailures = (failures: Failures) => writeJson(KEYS.failures, failures);

export const loadFinished = () => readJson<Finished>(KEYS.finished);
export const saveFinished = (finished: Finished) => writeJson(KEYS.finished, finished);

// Wipes everything the app keeps: used by "Futa data yote" in settings. The language stays,
// because setup comes straight after, in the language she was using.
export async function forgetEverything() {
    for (const key of Object.values(KEYS)) {
        await SecureStore.deleteItemAsync(key).catch(() => {});
    }
    await AsyncStorage.clear();
    await AsyncStorage.setItem(KEYS.lang, currentLang()).catch(() => {});
}

// Sets the language for this run from the saved choice. Swahili when there is none.
export async function loadLang(): Promise<Lang> {
    try {
        const saved = await AsyncStorage.getItem(KEYS.lang);
        if (saved === 'sw' || saved === 'en') setLang(saved);
    } catch {
        // Swahili, then.
    }
    return currentLang();
}

export async function saveLang(lang: Lang) {
    setLang(lang);
    await AsyncStorage.setItem(KEYS.lang, lang).catch(() => {});
}

export const loadActive = () => readJson<Active>(KEYS.active);
export const saveActive = (active: Active) => writeJson(KEYS.active, active);
export async function clearActive() {
    await SecureStore.deleteItemAsync(KEYS.active);
    await AsyncStorage.removeItem(KEYS.queue);
}

// Sessions the person ended while the server could not be reached. Their write tokens stay
// here until the server confirms, so it never texts anyone about a trip that ended well.
export async function loadPendingEnds(): Promise<string[]> {
    const value = await readJson<unknown>(KEYS.pendingEnds);
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}
export const savePendingEnds = (tokens: string[]) => writeJson(KEYS.pendingEnds, tokens);

// Sealed locations waiting to be sent, tagged with the session they belong to, so a point
// that arrives as one session ends can never be sent under the next one.
const QUEUE_LIMIT = 50;

interface Queue {
    session: string;
    points: string[];
}

export async function loadQueue(session: string): Promise<string[]> {
    try {
        const value = JSON.parse((await AsyncStorage.getItem(KEYS.queue)) ?? 'null') as Queue | null;
        if (!value || value.session !== session || !Array.isArray(value.points)) return [];
        return value.points.filter((v) => typeof v === 'string');
    } catch {
        return [];
    }
}

export async function saveQueue(session: string, points: string[]) {
    const queue: Queue = { session, points: points.slice(-QUEUE_LIMIT) };
    await AsyncStorage.setItem(KEYS.queue, JSON.stringify(queue));
}
