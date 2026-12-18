import * as Battery from 'expo-battery';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import {
    ApiError,
    createSession,
    endSession,
    moveDeadline,
    type Notify,
    raiseAlert,
    raiseDuress,
    readState,
    reportLowBattery,
    sendPoints,
    type ServerState,
} from './api';
import { API_URL } from './config';
import { hashToken, keyBytes, newSecrets, openSealed, seal, viewerLink, type Secrets } from './crypto';
import { prepareCallChannels } from './fakecall';
import { currentLang, type Lang, t } from './i18n';
import { clock, type Place } from './messages';
import { cleanName, validName } from './names';
import type { TrackingMode } from './slip';
import {
    type Ack,
    type Active,
    clearActive,
    loadActive,
    loadPendingEnds,
    loadProfile,
    loadQueue,
    type Profile,
    saveActive,
    saveFinished,
    savePendingEnds,
    saveQueue,
} from './storage';

export const LOCATION_TASK = 'fika-location';
export const REMINDER_CHANNEL = 'trip-reminders';
const MINUTE = 60_000;
const MAX_TRIP_MS = 24 * 60 * MINUTE;
const BATCH = 20;

// False in a build made without EXPO_PUBLIC_API_URL: SOS then works by text message alone.
export const HAS_SERVER = API_URL !== '';

export const linkFor = (active: Active) => (HAS_SERVER ? viewerLink(API_URL, active.secrets) : null);

// A trip the server no longer knows (its database was lost or restored). Nobody will be texted
// when it runs out, and the screen has to say so.
export const tripLost = (active: Active) => active.kind === 'trip' && active.status !== 'alert' && !active.synced;

// The contacts' page shows its words in the language of the session, and a call button when she
// gave her number. Sealed with the session key, so only people with the link can read either.
const sealProfile = (secrets: Secrets, profile: Profile, lang: Lang) =>
    seal(keyBytes(secrets), { name: profile.name, lang, ...(profile.phone ? { phone: profile.phone } : {}) }, 'profile');

const notifyFor = (profile: Profile, secrets: Secrets, lang: Lang): Notify => ({
    name: profile.name,
    contacts: profile.contacts.map((c) => c.phone),
    link: viewerLink(API_URL, secrets),
    lang,
});

// "Nimeona" from her contacts. Anyone with the link can send one, so what is inside is checked:
// a body that does not open is left out, and a name that breaks the name rule counts as no name.
// Each name is listed once, at most five of them (as many as she can have contacts), and all
// those without a name share one line, so a flood of presses cannot fill her screen.
const MAX_NAMED_ACKS = 5;

function openAcks(secrets: Secrets, list: NonNullable<ServerState['acks']>): Ack[] {
    const key = keyBytes(secrets);
    const named = new Set<string>();
    let unnamed = false;
    const out: Ack[] = [];
    for (const item of list.slice(0, 50)) {
        if (typeof item?.body !== 'string' || !Number.isSafeInteger(item.at)) continue;
        let name: string;
        try {
            const value = openSealed(key, item.body, 'ack') as { name?: unknown } | null;
            name = typeof value?.name === 'string' && validName(value.name) ? cleanName(value.name) : '';
        } catch {
            continue;
        }
        if (name) {
            if (named.has(name.toLowerCase()) || named.size >= MAX_NAMED_ACKS) continue;
            named.add(name.toLowerCase());
        } else {
            if (unnamed) continue;
            unnamed = true;
        }
        out.push({ name, at: item.at });
    }
    return out;
}

const fromServer = (state: ServerState, secrets: Secrets): Partial<Active> => ({
    status: state.status,
    deadline: state.deadline,
    notified: state.notified,
    ...(Array.isArray(state.acks) ? { acks: openAcks(secrets, state.acks) } : {}),
    ...(typeof state.batteryTold === 'boolean' ? { batteryTold: state.batteryTold } : {}),
});

// Every change to the running session goes through here. It reads the stored session again
// and changes it only if it is still the same one, so a slow network call can never write an
// old copy over a session that has since ended or been replaced.
async function patch(token: string, change: (active: Active) => Partial<Active>): Promise<Active | null> {
    const current = await loadActive();
    if (!current || current.secrets.writeToken !== token) return null;
    const next = { ...current, ...change(current) };
    await saveActive(next);
    return next;
}

// Location ----------------------------------------------------------------------------------

let watcher: Location.LocationSubscription | null = null;

const TRACKING = {
    sos: { accuracy: Location.Accuracy.High, timeInterval: 10_000, distanceInterval: 0 },
    trip: { accuracy: Location.Accuracy.Balanced, timeInterval: 60_000, distanceInterval: 50 },
};

export type { TrackingMode };

// The notification Android requires while locations go out with the screen off. A session
// ended with the duress PIN keeps going under one that does not say what it is doing.
const notice = (quiet: boolean) =>
    quiet
        ? { notificationTitle: 'Fika', notificationBody: t('Inafanya kazi.', 'Running.'), notificationColor: '#141821' }
        : {
              notificationTitle: t('Mahali ulipo panashirikiwa', 'Your location is being shared'),
              notificationBody: t(
                  'Watu wako wa dharura wanaona ulipo mpaka useme uko salama.',
                  'Your emergency contacts can see where you are until you say you are safe.'
              ),
              notificationColor: '#1F5EFF',
          };

// Starts sending locations. With background permission this keeps going when the screen is off,
// under a notification Android requires. Without it, locations go only while the app is open,
// and the screen says so.
export async function startTracking(kind: 'sos' | 'trip', quiet = false): Promise<TrackingMode> {
    await stopTracking();
    try {
        await Location.startLocationUpdatesAsync(LOCATION_TASK, {
            ...TRACKING[kind],
            pausesUpdatesAutomatically: false,
            showsBackgroundLocationIndicator: !quiet,
            foregroundService: { ...notice(quiet), killServiceOnDestroy: false },
        });
        return 'background';
    } catch {
        try {
            const next = await Location.watchPositionAsync(TRACKING[kind], (location) => {
                onLocations([location]).catch(() => {});
            });
            // Two starts at once must not leave a watcher behind that nothing can stop.
            watcher?.remove();
            watcher = next;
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

export async function trackingMode(): Promise<TrackingMode> {
    try {
        if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) return 'background';
    } catch {
        // Treated as not running.
    }
    return watcher ? 'foreground' : 'none';
}

// The foreground watcher lives only as long as the app's process. When Android kills the app
// and she opens it again, a running session has to start sharing again. The background service
// normally survives on its own, but if the system stopped it, it is started again here too.
let resuming: Promise<TrackingMode> | null = null;

export function resumeTracking(): Promise<TrackingMode> {
    resuming ??= resume().finally(() => {
        resuming = null;
    });
    return resuming;
}

async function resume(): Promise<TrackingMode> {
    const active = await loadActive();
    if (!active || !HAS_SERVER) return 'none';
    const mode = await trackingMode();
    if (mode !== 'none') return mode;
    const started = await startTracking(active.status === 'alert' ? 'sos' : 'trip', !!active.hidden);
    // She may have ended the session while tracking was starting.
    if ((await loadActive())?.secrets.writeToken !== active.secrets.writeToken) {
        await stopTracking();
        return 'none';
    }
    return started;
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

// At or under this level, with no charger, her contacts are told the phone may die.
export const LOW_BATTERY = 0.1;
const PLUGGED = [Battery.BatteryState.CHARGING, Battery.BatteryState.FULL, Battery.BatteryState.NOT_CHARGING];

// The state is read only near empty, which is rare. An unknown state counts as on battery.
export async function batteryRunningOut(level: number): Promise<boolean> {
    if (level < 0 || level > LOW_BATTERY) return false;
    const state = await Battery.getBatteryStateAsync().catch(() => Battery.BatteryState.UNKNOWN);
    return !PLUGGED.includes(state);
}

const round = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places;

// Called by the background task and by the foreground watcher with new locations.
export async function onLocations(locations: Location.LocationObject[]) {
    const active = await loadActive();
    if (!active || locations.length === 0) return;
    const token = active.secrets.writeToken;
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
    const accuracy = locations[locations.length - 1].coords.accuracy;
    const low = !active.lowBattery && (await batteryRunningOut(battery));
    // The session may have ended while the points were sealed; then they are dropped.
    const still = await patch(token, () => ({
        lastAccuracy: accuracy === null ? null : Math.round(accuracy),
        ...(low ? { lowBattery: true } : {}),
    }));
    if (!still) return;
    await saveQueue(token, [...(await loadQueue(token)), ...sealed]);
    await sync();
}

// Notes that the phone's SMS app was opened with the alert, for the slip.
export async function noteSms(token: string, count: number) {
    await patch(token, () => ({ smsAt: Date.now(), smsCount: count }));
}

// Reminders ---------------------------------------------------------------------------------

export async function prepareNotifications() {
    await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL, {
        name: t('Vikumbusho vya safari', 'Trip reminders'),
        importance: Notifications.AndroidImportance.HIGH,
    });
    await prepareCallChannels();
}

async function scheduleReminders(deadline: number): Promise<string[]> {
    const ids: string[] = [];
    try {
        const early = deadline - 10 * MINUTE;
        if (early > Date.now() + MINUTE) {
            ids.push(
                await Notifications.scheduleNotificationAsync({
                    content: {
                        title: t('Umefika salama?', 'Did you arrive safely?'),
                        body: t(
                            `Thibitisha kabla ya saa ${clock(deadline)}, la sivyo watu wako watapata SMS.`,
                            `Confirm before ${clock(deadline)}, or your contacts will get a text.`
                        ),
                    },
                    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: early, channelId: REMINDER_CHANNEL },
                })
            );
        }
        ids.push(
            await Notifications.scheduleNotificationAsync({
                content: {
                    title: t('Muda wa safari umeisha', 'Your trip time ran out'),
                    body: t(
                        'Kama uko salama, fungua app uthibitishe. Watu wako wanatumiwa SMS sasa.',
                        'If you are safe, open the app and confirm. Your contacts are getting a text now.'
                    ),
                },
                trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: deadline, channelId: REMINDER_CHANNEL },
            })
        );
    } catch {
        // Reminders are a help, not the safety net: the server keeps the deadline.
    }
    return ids;
}

async function cancelReminders(ids: string[]) {
    for (const id of ids) await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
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
    lastSentAt: null,
    lastAccuracy: null,
    smsAt: null,
    smsCount: 0,
    raisedAt: null,
    reminders: [],
    notifies: kind === 'trip',
    duress: false,
    hidden: false,
    lang: currentLang(),
});

// SOS never waits for the server. It is saved and tracking starts at once; the server hears
// about it whenever the network allows, and the person's own text message goes out regardless.
export async function startSos(): Promise<Active> {
    const existing = await loadActive();
    if (existing) return escalate(existing);

    const active = fresh('sos', newSecrets());
    await saveActive(active);
    if (HAS_SERVER) {
        await startTracking('sos');
        sync().catch(() => {});
    }
    return active;
}

// Write tokens of trips being started right now, which flushEnds() must leave alone.
const starting = new Set<string>();

// A trip needs the server from the start, because the server is what texts the contacts if
// the phone is lost or switched off. If it cannot be reached, the trip does not start.
export async function startTrip(profile: Profile, minutes: number): Promise<Active> {
    const existing = await loadActive();
    // A session ended with the duress PIN is still running: it comes back into view as an SOS.
    if (existing?.hidden) return escalate(existing);
    if (existing) throw new Error('A session is already running');
    const secrets = newSecrets();
    const token = secrets.writeToken;
    const lang = currentLang();
    let reminders: string[] = [];
    let active: Active | null = null;
    starting.add(token);
    try {
        // Until the trip is saved on this phone, it is also on the list of sessions to end. If
        // the server's answer is lost on the way back, the server holds a trip this phone knows
        // nothing about, and it would text her contacts when the time ran out. Listed here, it
        // is ended on the next sync instead.
        await savePendingEnds([...(await loadPendingEnds()), token]);
        const state = await createSession(token, {
            kind: 'trip',
            viewHash: hashToken(secrets.viewToken),
            profile: sealProfile(secrets, profile, lang),
            deadline: Date.now() + minutes * MINUTE,
            notify: notifyFor(profile, secrets, lang),
        });
        reminders = await scheduleReminders(state.deadline ?? Date.now());
        active = { ...fresh('trip', secrets), ...fromServer(state, secrets), synced: true, reminders, lang };
        await saveActive(active);
    } finally {
        starting.delete(token);
        if (!active) {
            await cancelReminders(reminders);
            sync().catch(() => {});
        }
    }
    // If this fails, the token stays listed, but flushEnds() never ends the running session.
    await savePendingEnds((await loadPendingEnds()).filter((t) => t !== token)).catch(() => {});
    await startTracking('trip');
    return active;
}

export async function extendTrip(minutes: number): Promise<Active | null> {
    const active = await loadActive();
    if (!active || active.kind !== 'trip' || active.status !== 'watching') throw new Error('No trip to extend');
    const now = Date.now();
    const deadline = Math.min(Math.max(active.deadline ?? now, now) + minutes * MINUTE, now + MAX_TRIP_MS - MINUTE);
    const state = await moveDeadline(active.secrets.writeToken, deadline);
    await cancelReminders(active.reminders);
    const reminders = await scheduleReminders(state.deadline ?? deadline);
    return patch(active.secrets.writeToken, () => ({ ...fromServer(state, active.secrets), reminders }));
}

// From a trip to an SOS: the server texts the trip's contacts too, if it can be reached.
export async function escalate(active: Active): Promise<Active> {
    const token = active.secrets.writeToken;
    await cancelReminders(active.reminders);
    const raised =
        (await patch(token, (current) => ({ status: 'alert', raisedAt: current.raisedAt ?? Date.now(), reminders: [], hidden: false }))) ?? active;
    if (HAS_SERVER) await startTracking('sos');
    if (raised.synced) {
        try {
            const state = await raiseAlert(token);
            return (await patch(token, () => fromServer(state, active.secrets))) ?? raised;
        } catch {
            // The person's own text message is the way out here.
        }
    }
    return raised;
}

// The person is safe. On the phone it ends at once: tracking stops, the session and its
// queued points are gone. The server is told now if possible, and on every later sync until
// it confirms. Returns true when the server already knows.
export async function finish(): Promise<boolean> {
    const active = await loadActive();
    if (!active) return (await loadPendingEnds()).length === 0;
    await stopTracking();
    await cancelReminders(active.reminders);
    const pending = await loadPendingEnds();
    await savePendingEnds([...pending.filter((t) => t !== active.secrets.writeToken), active.secrets.writeToken]);
    await clearActive();
    await saveFinished({ kind: active.kind, startedAt: active.startedAt, endedAt: Date.now() });
    await sync();
    return (await loadPendingEnds()).length === 0;
}

// The duress PIN: someone is making her switch it off. The screens show it as over, the way
// finish() would leave them, while the session goes on as an SOS under a quiet notification and
// the server tells her contacts. She ends it for real by raising an SOS and using her own PIN.
export async function finishUnderDuress(): Promise<void> {
    const active = await loadActive();
    if (!active) return;
    await cancelReminders(active.reminders);
    const hidden = await patch(active.secrets.writeToken, (current) => ({
        status: 'alert',
        raisedAt: current.raisedAt ?? Date.now(),
        reminders: [],
        duress: true,
        hidden: true,
    }));
    if (!hidden) return;
    await saveFinished({ kind: active.kind, startedAt: active.startedAt, endedAt: Date.now() });
    if (HAS_SERVER) await startTracking('sos', true);
    sync().catch(() => {});
}

async function flushEnds() {
    // A token can be on the list while its session still runs: a trip that is starting, or one
    // whose start or end was cut short between two writes. Those are never ended from here.
    const running = (await loadActive())?.secrets.writeToken;
    for (const token of await loadPendingEnds()) {
        if (token === running || starting.has(token)) continue;
        try {
            await endSession(token);
        } catch (error) {
            // 404: the server never heard of it, so there is nothing to end there.
            if (!(error instanceof ApiError && error.status === 404)) continue;
        }
        await savePendingEnds((await loadPendingEnds()).filter((t) => t !== token));
    }
}

// One sync at a time, in order: a call made while another runs waits for it, then runs again
// with whatever changed in the meantime.
let chain: Promise<unknown> = Promise.resolve();

export function sync(): Promise<Active | null> {
    const run = chain.then(runSync, runSync);
    chain = run.catch(() => null);
    return run;
}

async function runSync(): Promise<Active | null> {
    await flushEnds();

    const active = await loadActive();
    if (!active || !HAS_SERVER || tripLost(active)) return active;
    const token = active.secrets.writeToken;

    if (!active.synced) {
        const profile = await loadProfile();
        if (!profile) return active;
        // Sessions saved before the language was stored take the current one.
        const lang = active.lang ?? currentLang();
        const body = { kind: 'sos' as const, viewHash: hashToken(active.secrets.viewToken), profile: sealProfile(active.secrets, profile, lang) };
        try {
            let state: ServerState;
            let notifies = true;
            try {
                state = await createSession(token, { ...body, notify: notifyFor(profile, active.secrets, lang) });
            } catch (error) {
                // The server refused the contacts. The live link matters more: register without
                // them, and her own text message is the one that goes out.
                if (!(error instanceof ApiError && error.status === 400)) throw error;
                state = await createSession(token, body);
                notifies = false;
            }
            // A trip raised to SOS stays an SOS whatever an older answer says.
            if (!(await patch(token, (current) => ({ ...fromServer(state, current.secrets), status: current.status, synced: true, notifies })))) return null;
        } catch {
            return loadActive();
        }
    }

    const queue = await loadQueue(token);
    const batch = queue.slice(-BATCH);
    try {
        let state = batch.length > 0 ? await sendPoints(token, batch) : await readState(token);
        if (batch.length > 0) {
            // Keep only what arrived after this batch; older points were skipped on purpose,
            // because the newest location matters more than a complete path.
            const now = await loadQueue(token);
            const last = now.lastIndexOf(batch[batch.length - 1]);
            await saveQueue(token, last >= 0 ? now.slice(last + 1) : now);
        }
        if (state.status === 'ended') {
            await stopTracking();
            await clearActive();
            return null;
        }
        // An SOS raised on a trip, or the duress PIN used, while offline: the server is told
        // again on every sync until it agrees.
        const latest = await loadActive();
        try {
            if (latest?.duress && !state.duress) state = await raiseDuress(token);
            else if (latest?.status === 'alert' && state.status !== 'alert') state = await raiseAlert(token);
        } catch {
            // Next sync.
        }
        // A server older than the warning says nothing about it, and is not asked.
        try {
            if (latest?.lowBattery && state.lowBattery === false) state = await reportLowBattery(token);
        } catch {
            // Next sync.
        }
        return patch(token, (current) => ({
            ...fromServer(state, current.secrets),
            // The phone's SOS stands even when an older answer from the server says otherwise.
            status: current.status === 'alert' ? 'alert' : state.status,
            ...(batch.length > 0 ? { lastSentAt: Date.now() } : {}),
        }));
    } catch (error) {
        if (error instanceof ApiError && error.status === 409) {
            // The server says this session already ended.
            await stopTracking();
            await clearActive();
            return null;
        }
        if (error instanceof ApiError && error.status === 404) {
            // The server lost it (a restore, say). An SOS is registered again on the next sync;
            // a trip cannot be, and tripLost() makes the screen say so.
            return patch(token, () => ({ synced: false }));
        }
        // Offline or too soon: the points wait in the queue for the next try.
        return loadActive();
    }
}

export const pendingEnds = async () => (await loadPendingEnds()).length;
