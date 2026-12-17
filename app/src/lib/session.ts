import * as Battery from 'expo-battery';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { ApiError, createSession, endSession, moveDeadline, raiseAlert, readState, sendPoints, type ServerState } from './api';
import { API_URL } from './config';
import { hashToken, keyBytes, newSecrets, seal, viewerLink, type Secrets } from './crypto';
import { clock, type Place } from './messages';
import {
    type Active,
    clearActive,
    loadActive,
    loadProfile,
    loadQueue,
    type Profile,
    saveActive,
    saveQueue,
} from './storage';

export const LOCATION_TASK = 'salama-location';
export const REMINDER_CHANNEL = 'trip-reminders';
const MINUTE = 60_000;
const MAX_TRIP_MS = 24 * 60 * MINUTE;

export const linkFor = (active: Active) => viewerLink(API_URL, active.secrets);

const sealProfile = (secrets: Secrets, name: string) => seal(keyBytes(secrets), { name }, 'profile');

function merge(active: Active, state: ServerState, extra: Partial<Active> = {}): Active {
    return { ...active, status: state.status, deadline: state.deadline, notified: state.notified, ...extra };
}

// Location ----------------------------------------------------------------------------------

let watcher: Location.LocationSubscription | null = null;

const TRACKING = {
    sos: { accuracy: Location.Accuracy.High, timeInterval: 10_000, distanceInterval: 0 },
    trip: { accuracy: Location.Accuracy.Balanced, timeInterval: 60_000, distanceInterval: 50 },
};

// Starts sending locations. With background permission this keeps going when the screen is off,
// under a notification Android requires. Without it, locations go only while the app is open,
// and the screen says so.
export async function startTracking(kind: 'sos' | 'trip'): Promise<'background' | 'foreground' | 'none'> {
    await stopTracking();
    try {
        await Location.startLocationUpdatesAsync(LOCATION_TASK, {
            ...TRACKING[kind],
            pausesUpdatesAutomatically: false,
            showsBackgroundLocationIndicator: true,
            foregroundService: {
                notificationTitle: 'Salama inashiriki mahali ulipo',
                notificationBody: 'Watu wako wa dharura wanaona ulipo mpaka useme uko salama.',
                notificationColor: '#D1343B',
                killServiceOnDestroy: false,
            },
        });
        return 'background';
    } catch {
        try {
            watcher = await Location.watchPositionAsync(TRACKING[kind], (location) => {
                onLocations([location]).catch(() => {});
            });
            return 'foreground';
        } catch {
            return 'none';
        }
    }
}

export async function stopTracking() {
    watcher?.remove();
    watcher = null;
    try {
        if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) {
            await Location.stopLocationUpdatesAsync(LOCATION_TASK);
        }
    } catch {
        // Not started, or already stopped by the system.
    }
}

export async function trackingMode(): Promise<'background' | 'foreground' | 'none'> {
    try {
        if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) return 'background';
    } catch {
        // Treated as not running.
    }
    return watcher ? 'foreground' : 'none';
}

function timeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
    return Promise.race([promise, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);
}

// A place for the first text message, fast: a recent fix if the phone has one, else a new one
// within eight seconds, else none (the live link still works once locations start).
export async function quickPlace(): Promise<Place | null> {
    try {
        const last = await Location.getLastKnownPositionAsync({ maxAge: 2 * MINUTE, requiredAccuracy: 200 });
        const fix = last ?? (await timeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), 8000));
        if (fix) return { lat: fix.coords.latitude, lng: fix.coords.longitude, at: fix.timestamp };
    } catch {
        // No permission or no fix: the message goes without a place.
    }
    return null;
}

const round = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places;

// Called by the background task and by the foreground watcher with new locations.
export async function onLocations(locations: Location.LocationObject[]) {
    const active = await loadActive();
    if (!active || active.ending || locations.length === 0) return;
    const battery = await Battery.getBatteryLevelAsync().catch(() => -1);
    const key = keyBytes(active.secrets);
    const sealed = locations.map((l) =>
        seal(
            key,
            {
                lat: round(l.coords.latitude, 5),
                lng: round(l.coords.longitude, 5),
                acc: l.coords.accuracy === null ? null : Math.round(l.coords.accuracy),
                bat: battery >= 0 ? round(battery, 2) : null,
                t: l.timestamp,
            },
            'point'
        )
    );
    await saveQueue([...(await loadQueue()), ...sealed]);
    await sync();
}

// Reminders ---------------------------------------------------------------------------------

export async function prepareNotifications() {
    await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL, {
        name: 'Vikumbusho vya safari',
        importance: Notifications.AndroidImportance.HIGH,
    });
}

async function scheduleReminders(deadline: number): Promise<string[]> {
    const ids: string[] = [];
    try {
        const early = deadline - 10 * MINUTE;
        if (early > Date.now() + MINUTE) {
            ids.push(
                await Notifications.scheduleNotificationAsync({
                    content: {
                        title: 'Umefika salama?',
                        body: `Thibitisha kwenye Salama kabla ya saa ${clock(deadline)}, la sivyo watu wako watapata SMS.`,
                    },
                    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: early, channelId: REMINDER_CHANNEL },
                })
            );
        }
        ids.push(
            await Notifications.scheduleNotificationAsync({
                content: {
                    title: 'Muda wa safari umeisha',
                    body: 'Kama uko salama, fungua Salama uthibitishe. Watu wako wanatumiwa SMS sasa.',
                },
                trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: deadline, channelId: REMINDER_CHANNEL },
            })
        );
    } catch {
        // Reminders are a help, not the safety net: the server keeps the deadline.
    }
    return ids;
}

async function cancelReminders(active: Active) {
    for (const id of active.reminders) await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
}

// Sessions ----------------------------------------------------------------------------------

const fresh = (kind: 'sos' | 'trip', secrets: Secrets): Active => ({
    kind,
    secrets,
    startedAt: Date.now(),
    deadline: null,
    status: kind === 'sos' ? 'alert' : 'watching',
    synced: false,
    notified: false,
    ending: false,
    lastSentAt: null,
    reminders: [],
});

// SOS never waits for the server. It is saved and tracking starts at once; the server hears
// about it whenever the network allows, and the person's own text message goes out regardless.
export async function startSos(): Promise<Active> {
    const existing = await loadActive();
    if (existing && !existing.ending) return escalate(existing);
    if (existing?.ending) endSession(existing.secrets.writeToken).catch(() => {});

    const active = fresh('sos', newSecrets());
    await saveActive(active);
    await startTracking('sos');
    sync().catch(() => {});
    return active;
}

// A trip needs the server from the start, because the server is what texts the contacts if
// the phone is lost or switched off. If it cannot be reached, the trip does not start.
export async function startTrip(profile: Profile, minutes: number): Promise<Active> {
    const secrets = newSecrets();
    const state = await createSession(secrets.writeToken, {
        kind: 'trip',
        viewHash: hashToken(secrets.viewToken),
        profile: sealProfile(secrets, profile.name),
        deadline: Date.now() + minutes * MINUTE,
        trip: { name: profile.name, contacts: profile.contacts.map((c) => c.phone), link: viewerLink(API_URL, secrets) },
    });
    let active = merge(fresh('trip', secrets), state, { synced: true });
    active = { ...active, reminders: await scheduleReminders(state.deadline ?? Date.now()) };
    await saveActive(active);
    await startTracking('trip');
    return active;
}

export async function extendTrip(minutes: number): Promise<Active> {
    const active = await loadActive();
    if (!active || active.kind !== 'trip' || active.status !== 'watching') throw new Error('No trip to extend');
    const now = Date.now();
    const deadline = Math.min(Math.max(active.deadline ?? now, now) + minutes * MINUTE, now + MAX_TRIP_MS - MINUTE);
    const state = await moveDeadline(active.secrets.writeToken, deadline);
    await cancelReminders(active);
    const updated = merge(active, state, { reminders: await scheduleReminders(state.deadline ?? deadline) });
    await saveActive(updated);
    return updated;
}

// From a trip to an SOS: the server texts the trip's contacts too, if it can be reached.
export async function escalate(active: Active): Promise<Active> {
    let updated: Active = { ...active, status: 'alert' };
    await cancelReminders(active);
    updated.reminders = [];
    await saveActive(updated);
    await startTracking('sos');
    if (active.synced) {
        try {
            updated = merge(updated, await raiseAlert(active.secrets.writeToken));
            await saveActive(updated);
        } catch {
            // The person's own text message is the way out here.
        }
    }
    return updated;
}

// The person is safe. Tracking stops at once. The server is told now if possible, and on every
// later sync until it has heard, so it never texts the contacts about a trip that went fine.
export async function finish(): Promise<boolean> {
    const active = await loadActive();
    if (!active) return true;
    await stopTracking();
    await cancelReminders(active);
    await saveActive({ ...active, ending: true, reminders: [] });
    return (await sync()) === null;
}

let syncing: Promise<Active | null> | null = null;

// Brings the server and the phone in line. Safe to call often, from anywhere.
export function sync(): Promise<Active | null> {
    syncing ??= runSync().finally(() => {
        syncing = null;
    });
    return syncing;
}

async function runSync(): Promise<Active | null> {
    let active = await loadActive();
    if (!active) return null;
    const token = active.secrets.writeToken;

    if (active.ending) {
        try {
            await endSession(token);
        } catch (error) {
            // 404: the server never heard of it, so there is nothing to end there.
            if (!(error instanceof ApiError && error.status === 404)) return active;
        }
        await clearActive();
        return null;
    }

    if (!active.synced) {
        const profile = await loadProfile();
        if (!profile) return active;
        try {
            const state = await createSession(token, {
                kind: 'sos',
                viewHash: hashToken(active.secrets.viewToken),
                profile: sealProfile(active.secrets, profile.name),
            });
            active = merge(active, state, { synced: true, status: active.status });
            await saveActive(active);
        } catch {
            return active;
        }
    }

    const queue = await loadQueue();
    try {
        const state = queue.length > 0 ? await sendPoints(token, queue.slice(-20)) : await readState(token);
        if (queue.length > 0) await saveQueue([]);
        if (state.status === 'ended') {
            await stopTracking();
            await clearActive();
            return null;
        }
        active = merge(active, state, queue.length > 0 ? { lastSentAt: Date.now() } : {});
        await saveActive(active);
    } catch {
        // Offline or too soon: the points wait in the queue for the next try.
    }
    return active;
}
