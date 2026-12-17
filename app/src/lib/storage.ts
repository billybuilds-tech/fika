import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import type { Secrets } from './crypto';
import type { PinRecord } from './pin';

// Names, numbers, the PIN hash and the keys of a running session live in SecureStore, which
// Android encrypts with a key from its keystore. Only sealed locations waiting to be sent go to
// AsyncStorage, because they are already unreadable without the key.

export interface Contact {
    name: string;
    phone: string;
}

export interface Profile {
    name: string;
    contacts: Contact[];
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
    // The person said they are safe, and the server has not heard it yet.
    ending: boolean;
    lastSentAt: number | null;
    reminders: string[];
}

const KEYS = {
    profile: 'salama.profile',
    pin: 'salama.pin',
    failures: 'salama.pin.failures',
    active: 'salama.active',
    queue: 'salama.queue',
};

async function readJson<T>(key: string): Promise<T | null> {
    const text = await SecureStore.getItemAsync(key);
    if (!text) return null;
    try {
        return JSON.parse(text) as T;
    } catch {
        return null;
    }
}

const writeJson = (key: string, value: unknown) => SecureStore.setItemAsync(key, JSON.stringify(value));

export const loadProfile = () => readJson<Profile>(KEYS.profile);
export const saveProfile = (profile: Profile) => writeJson(KEYS.profile, profile);

export const loadPin = () => readJson<PinRecord>(KEYS.pin);
export const savePin = (record: PinRecord) => writeJson(KEYS.pin, record);

export interface Failures {
    count: number;
    last: number;
}
export const loadFailures = async () => (await readJson<Failures>(KEYS.failures)) ?? { count: 0, last: 0 };
export const saveFailures = (failures: Failures) => writeJson(KEYS.failures, failures);

export const loadActive = () => readJson<Active>(KEYS.active);
export const saveActive = (active: Active) => writeJson(KEYS.active, active);
export async function clearActive() {
    await SecureStore.deleteItemAsync(KEYS.active);
    await AsyncStorage.removeItem(KEYS.queue);
}

const QUEUE_LIMIT = 50;

export async function loadQueue(): Promise<string[]> {
    try {
        const value = JSON.parse((await AsyncStorage.getItem(KEYS.queue)) ?? '[]');
        return Array.isArray(value) ? value.filter((v) => typeof v === 'string') : [];
    } catch {
        return [];
    }
}

export async function saveQueue(points: string[]) {
    await AsyncStorage.setItem(KEYS.queue, JSON.stringify(points.slice(-QUEUE_LIMIT)));
}
