import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { useSyncExternalStore } from 'react';
import { t } from './i18n';
import { cleanName, validName } from './names';

// A fake incoming call: her phone rings with a name she chose, so she has a reason to step away
// or leave. Nobody is called and nothing reaches the server or her contacts.
//
// With Fika open, a timer brings up the call screen. With the screen off or another app in front,
// a notification rings instead, on a channel with the same ringtone, and tapping it opens the call.

export const CALL_CHANNEL = 'fika-call';
export const QUIET_CALL_CHANNEL = 'fika-call-quiet';
export const DELAYS = [10, 30, 60, 300]; // seconds
// A call that came due while she was away still rings when she comes back this soon after,
// which covers tapping the notification. Later than that it would ring out of nowhere.
export const GRACE = 2 * 60_000;
// Unanswered, it stops ringing after this long, as a real call goes to voicemail.
export const RING_FOR = 45_000;
// One second on, one off, for as long as the notification's ringtone plays.
export const RING_VIBRATION = [0, ...Array.from({ length: 15 }, () => 1000)];

export interface PlannedCall {
    name: string;
    at: number;
    sound: boolean;
    // The notification that rings if Fika is not in front; null when it could not be scheduled.
    notification: string | null;
}

export interface Ringing {
    name: string;
    sound: boolean;
}

interface State {
    planned: PlannedCall | null;
    ringing: Ringing | null;
}

let state: State = { planned: null, ringing: null };
const listeners = new Set<() => void>();

function set(next: Partial<State>) {
    state = { ...state, ...next };
    for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export const currentCall = () => state;
export const useFakeCall = (): State => useSyncExternalStore(subscribe, currentCall);

// The planned call is kept so that a tap on the notification still rings after Android closed
// the app. The name is kept so the form starts with the one she used last.
const PLANNED = 'fika.fake-call';
const LAST_NAME = 'fika.fake-call.name';

export type Due = 'wait' | 'ring' | 'drop';

export function due(at: number, now: number): Due {
    if (now < at) return 'wait';
    return now - at <= GRACE ? 'ring' : 'drop';
}

export async function prepareCallChannels() {
    const shared = {
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: RING_VIBRATION,
        enableVibrate: true,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    };
    await Notifications.setNotificationChannelAsync(CALL_CHANNEL, {
        ...shared,
        name: t('Simu ya uongo', 'Fake call'),
        sound: 'ring.wav',
        // Played as a ringtone, so it follows the ringer volume and silent mode like a real call.
        audioAttributes: {
            usage: Notifications.AndroidAudioUsage.NOTIFICATION_RINGTONE,
            contentType: Notifications.AndroidAudioContentType.SONIFICATION,
        },
    });
    await Notifications.setNotificationChannelAsync(QUIET_CALL_CHANNEL, {
        ...shared,
        name: t('Simu ya uongo, mtetemo tu', 'Fake call, vibrate only'),
        sound: null,
    });
}

export async function loadCallName(): Promise<string | null> {
    try {
        return await AsyncStorage.getItem(LAST_NAME);
    } catch {
        return null;
    }
}

export async function planCall(input: { name: string; delay: number; sound: boolean }, now = Date.now()): Promise<PlannedCall> {
    const name = cleanName(input.name);
    if (!validName(name)) throw new Error('bad_name');
    if (!DELAYS.includes(input.delay)) throw new Error('bad_delay');
    await cancelCall();
    const at = now + input.delay * 1000;
    let notification: string | null = null;
    try {
        notification = await Notifications.scheduleNotificationAsync({
            content: {
                title: name,
                body: t('Simu inaingia', 'Incoming call'),
                data: { kind: 'fake-call' },
                priority: Notifications.AndroidNotificationPriority.MAX,
            },
            trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: input.sound ? CALL_CHANNEL : QUIET_CALL_CHANNEL },
        });
    } catch {
        // Without notifications the call still rings while Fika is open.
    }
    const planned: PlannedCall = { name, at, sound: input.sound, notification };
    set({ planned });
    await AsyncStorage.setItem(PLANNED, JSON.stringify(planned)).catch(() => {});
    await AsyncStorage.setItem(LAST_NAME, name).catch(() => {});
    return planned;
}

async function forget(planned: PlannedCall | null) {
    if (planned?.notification) {
        await Notifications.cancelScheduledNotificationAsync(planned.notification).catch(() => {});
        await Notifications.dismissNotificationAsync(planned.notification).catch(() => {});
    }
    await AsyncStorage.removeItem(PLANNED).catch(() => {});
}

export async function cancelCall() {
    const { planned } = state;
    set({ planned: null });
    await forget(planned);
}

// Fika does not ask to set exact alarms, so with the phone asleep Android can hold the call's
// notification back for minutes. A tap on it always brings up the call, and the two minutes run
// from when it showed rather than from the planned time.
async function rangLate(planned: PlannedCall, now: number): Promise<boolean> {
    const id = planned.notification;
    if (!id) return false;
    try {
        if (Notifications.getLastNotificationResponse()?.notification.request.identifier === id) return true;
        const shown = (await Notifications.getPresentedNotificationsAsync()).find((n) => n.request.identifier === id);
        return shown !== undefined && now - shown.date <= GRACE;
    } catch {
        return false;
    }
}

// Rings now if the planned call is due and Fika is in front. Called by the timer, when Fika comes
// to the front, and when its notification arrives while Fika is open.
export async function ringIfDue(now: number, foreground: boolean) {
    const { planned } = state;
    if (!planned) return;
    let when = due(planned.at, now);
    if (when === 'drop' && (await rangLate(planned, now))) when = 'ring';
    // The timer, the notification and Fika coming to the front can all ask at once: one rings.
    if (state.planned !== planned) return;
    if (when === 'wait') return;
    if (when === 'drop') {
        set({ planned: null });
        await forget(planned);
        return;
    }
    if (!foreground) return;
    set({ planned: null, ringing: { name: planned.name, sound: planned.sound } });
    await forget(planned);
}

export function hangUp() {
    set({ ringing: null });
}

// Picks up a call planned before Android closed the app.
export async function restoreCall(now = Date.now()) {
    let saved: PlannedCall | null = null;
    try {
        saved = JSON.parse((await AsyncStorage.getItem(PLANNED)) ?? 'null') as PlannedCall | null;
    } catch {
        saved = null;
    }
    if (!saved || typeof saved.name !== 'string' || typeof saved.at !== 'number' || !validName(saved.name)) {
        await AsyncStorage.removeItem(PLANNED).catch(() => {});
        return;
    }
    const notification = typeof saved.notification === 'string' ? saved.notification : null;
    const planned: PlannedCall = { name: saved.name, at: saved.at, sound: saved.sound !== false, notification };
    const stale = due(planned.at, now) === 'drop' && !(await rangLate(planned, now));
    // A call planned or ringing in the meantime is the one that counts, and its record stays.
    if (state.planned || state.ringing) return;
    if (stale) {
        await forget(planned);
        return;
    }
    set({ planned });
}

// A notification for the fake call that arrives while Fika is open: the call screen takes its
// place, so the phone does not show both.
export function isCallNotification(notification: Notifications.Notification) {
    return (notification.request.content.data as { kind?: unknown } | undefined)?.kind === 'fake-call';
}
