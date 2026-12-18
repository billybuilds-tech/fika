import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import {
    CALL_CHANNEL,
    cancelCall,
    currentCall,
    due,
    GRACE,
    hangUp,
    isCallNotification,
    loadCallName,
    planCall,
    prepareCallChannels,
    QUIET_CALL_CHANNEL,
    restoreCall,
    ringIfDue,
} from '../fakecall';
import { setLang } from '../i18n';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

jest.mock('expo-notifications', () => {
    let n = 0;
    return {
        AndroidImportance: { MAX: 5 },
        AndroidNotificationPriority: { MAX: 'max' },
        AndroidNotificationVisibility: { PUBLIC: 1 },
        AndroidAudioUsage: { NOTIFICATION_RINGTONE: 6 },
        AndroidAudioContentType: { SONIFICATION: 4 },
        SchedulableTriggerInputTypes: { DATE: 'date' },
        setNotificationChannelAsync: jest.fn(async () => {}),
        scheduleNotificationAsync: jest.fn(async () => `call-${++n}`),
        cancelScheduledNotificationAsync: jest.fn(async () => {}),
        dismissNotificationAsync: jest.fn(async () => {}),
        getLastNotificationResponse: jest.fn(() => null),
        getPresentedNotificationsAsync: jest.fn(async () => []),
    };
});

const schedule = Notifications.scheduleNotificationAsync as jest.Mock;
const cancelScheduled = Notifications.cancelScheduledNotificationAsync as jest.Mock;
const dismiss = Notifications.dismissNotificationAsync as jest.Mock;
const lastTap = Notifications.getLastNotificationResponse as jest.Mock;
const presented = Notifications.getPresentedNotificationsAsync as jest.Mock;
const shown = (id: string | null, date: number) => ({ date, request: { identifier: id } });
const NOW = Date.UTC(2026, 11, 18, 9, 0, 0);

beforeEach(async () => {
    hangUp();
    await cancelCall();
    await AsyncStorage.clear();
    jest.clearAllMocks();
    lastTap.mockReturnValue(null);
    presented.mockResolvedValue([]);
    setLang('sw');
});

describe('when a planned call rings', () => {
    it('waits until its time, rings within two minutes after, and is dropped later', () => {
        expect(due(NOW, NOW - 1)).toBe('wait');
        expect(due(NOW, NOW)).toBe('ring');
        expect(due(NOW, NOW + GRACE)).toBe('ring');
        expect(due(NOW, NOW + GRACE + 1)).toBe('drop');
    });
});

describe('planning a call', () => {
    it('schedules a notification that rings on the ringtone channel, under the name she typed', async () => {
        const planned = await planCall({ name: '  Kaka   Juma ', delay: 30, sound: true }, NOW);
        expect(planned).toEqual({ name: 'Kaka Juma', at: NOW + 30_000, sound: true, notification: expect.any(String) });
        expect(schedule).toHaveBeenCalledWith({
            content: expect.objectContaining({ title: 'Kaka Juma', body: 'Simu inaingia', data: { kind: 'fake-call' } }),
            trigger: { type: 'date', date: NOW + 30_000, channelId: CALL_CHANNEL },
        });
        expect(currentCall().planned).toEqual(planned);
        expect(await loadCallName()).toBe('Kaka Juma');
    });

    it('uses the silent channel for vibrate only, and English words in English', async () => {
        setLang('en');
        await planCall({ name: 'Mum', delay: 10, sound: false }, NOW);
        expect(schedule.mock.calls[0][0].content.body).toBe('Incoming call');
        expect(schedule.mock.calls[0][0].trigger.channelId).toBe(QUIET_CALL_CHANNEL);
    });

    it('refuses a name with digits or a link, and a delay it does not offer', async () => {
        await expect(planCall({ name: 'Call 0712345678', delay: 30, sound: true }, NOW)).rejects.toThrow('bad_name');
        await expect(planCall({ name: 'fika.example/x', delay: 30, sound: true }, NOW)).rejects.toThrow('bad_name');
        await expect(planCall({ name: 'Mama', delay: 1, sound: true }, NOW)).rejects.toThrow('bad_delay');
        expect(schedule).not.toHaveBeenCalled();
        expect(currentCall().planned).toBeNull();
    });

    it('replaces a call planned earlier, so only one rings', async () => {
        const first = await planCall({ name: 'Mama', delay: 300, sound: true }, NOW);
        await planCall({ name: 'Dada', delay: 10, sound: true }, NOW);
        expect(cancelScheduled).toHaveBeenCalledWith(first.notification);
        expect(currentCall().planned?.name).toBe('Dada');
    });

    it('still plans the call when notifications cannot be scheduled', async () => {
        schedule.mockRejectedValueOnce(new Error('denied'));
        const planned = await planCall({ name: 'Mama', delay: 10, sound: true }, NOW);
        expect(planned.notification).toBeNull();
        await ringIfDue(NOW + 10_000, true);
        expect(currentCall().ringing).toEqual({ name: 'Mama', sound: true });
    });
});

describe('ringing', () => {
    it('rings only once its time has come, and only with Fika in front', async () => {
        const planned = await planCall({ name: 'Mama', delay: 30, sound: true }, NOW);
        await ringIfDue(NOW + 29_000, true);
        expect(currentCall().ringing).toBeNull();
        await ringIfDue(NOW + 30_000, false);
        expect(currentCall().ringing).toBeNull();
        expect(currentCall().planned).not.toBeNull();

        await ringIfDue(NOW + 31_000, true);
        expect(currentCall()).toEqual({ planned: null, ringing: { name: 'Mama', sound: true } });
        // The notification is called off, or taken down if it already rang.
        expect(cancelScheduled).toHaveBeenCalledWith(planned.notification);
        expect(dismiss).toHaveBeenCalledWith(planned.notification);
        expect(await AsyncStorage.getItem('fika.fake-call')).toBeNull();
    });

    it('rings once when the timer and the notification arrive together', async () => {
        await planCall({ name: 'Mama', delay: 10, sound: true }, NOW);
        const seen: unknown[] = [];
        const before = currentCall().ringing;
        await Promise.all([
            ringIfDue(NOW + 10_000, true).then(() => seen.push(currentCall().ringing)),
            ringIfDue(NOW + 10_001, true).then(() => seen.push(currentCall().ringing)),
        ]);
        expect(before).toBeNull();
        expect(currentCall().ringing).toEqual({ name: 'Mama', sound: true });
        // A second ring would start the call screen over: the same call object both times.
        expect(seen[0]).toBe(seen[1]);
        expect(cancelScheduled).toHaveBeenCalledTimes(1);
        hangUp();
        expect(currentCall()).toEqual({ planned: null, ringing: null });
    });

    it('drops a call she comes back to long after its time, instead of ringing out of nowhere', async () => {
        await planCall({ name: 'Mama', delay: 60, sound: true }, NOW);
        await ringIfDue(NOW + 60_000 + GRACE + 1, true);
        expect(currentCall()).toEqual({ planned: null, ringing: null });
    });

    it('rings when she taps a notification that Android held back while the phone slept', async () => {
        const planned = await planCall({ name: 'Mama', delay: 30, sound: true }, NOW);
        const late = NOW + 30_000 + GRACE + 3 * 60_000;
        lastTap.mockReturnValue({ notification: shown(planned.notification, late - 5_000) });
        await ringIfDue(late, true);
        expect(currentCall().ringing).toEqual({ name: 'Mama', sound: true });
    });

    it('counts the two minutes from when a held-back notification showed', async () => {
        const planned = await planCall({ name: 'Mama', delay: 30, sound: true }, NOW);
        const showedAt = NOW + 30_000 + 10 * 60_000;
        presented.mockResolvedValue([shown(planned.notification, showedAt)]);
        await ringIfDue(showedAt + GRACE, true);
        expect(currentCall().ringing).toEqual({ name: 'Mama', sound: true });
    });

    it('does not count a tap on an older call, or a notification that showed long ago', async () => {
        const planned = await planCall({ name: 'Mama', delay: 30, sound: true }, NOW);
        const late = NOW + 30_000 + GRACE + 60_000;
        lastTap.mockReturnValue({ notification: shown('call-older', late) });
        presented.mockResolvedValue([shown(planned.notification, late - GRACE - 1)]);
        await ringIfDue(late, true);
        expect(currentCall()).toEqual({ planned: null, ringing: null });
    });

    it('can be called off before it rings', async () => {
        const planned = await planCall({ name: 'Mama', delay: 60, sound: true }, NOW);
        await cancelCall();
        expect(cancelScheduled).toHaveBeenCalledWith(planned.notification);
        await ringIfDue(NOW + 60_000, true);
        expect(currentCall().ringing).toBeNull();
    });

    it('knows its own notification from a trip reminder', () => {
        const note = (data: unknown) => ({ request: { content: { data } } }) as unknown as Notifications.Notification;
        expect(isCallNotification(note({ kind: 'fake-call' }))).toBe(true);
        expect(isCallNotification(note({}))).toBe(false);
        expect(isCallNotification(note(undefined))).toBe(false);
    });
});

describe('after Android closed the app', () => {
    async function closeApp() {
        const saved = await AsyncStorage.getItem('fika.fake-call');
        hangUp();
        await cancelCall(); // clears the memory, as a new process would start without it
        if (saved) await AsyncStorage.setItem('fika.fake-call', saved);
        jest.clearAllMocks();
    }

    it('picks up the planned call, so a tap on its notification rings', async () => {
        await planCall({ name: 'Mama', delay: 30, sound: false }, NOW);
        await closeApp();
        await restoreCall(NOW + 40_000);
        expect(currentCall().planned).toMatchObject({ name: 'Mama', at: NOW + 30_000, sound: false });
        await ringIfDue(NOW + 40_000, true);
        expect(currentCall().ringing).toEqual({ name: 'Mama', sound: false });
    });

    it('keeps a call whose late notification she tapped to open Fika', async () => {
        const planned = await planCall({ name: 'Mama', delay: 30, sound: true }, NOW);
        await closeApp();
        const late = NOW + 30_000 + GRACE + 5 * 60_000;
        lastTap.mockReturnValue({ notification: shown(planned.notification, late) });
        await restoreCall(late);
        await ringIfDue(late, true);
        expect(currentCall().ringing).toEqual({ name: 'Mama', sound: true });
    });

    it('forgets a call whose time is long gone', async () => {
        await planCall({ name: 'Mama', delay: 30, sound: true }, NOW);
        await closeApp();
        await restoreCall(NOW + 30_000 + GRACE + 1);
        expect(currentCall().planned).toBeNull();
        expect(await AsyncStorage.getItem('fika.fake-call')).toBeNull();
    });

    it('ignores a saved call that is not one of ours', async () => {
        await AsyncStorage.setItem('fika.fake-call', JSON.stringify({ name: 'https://x.example', at: NOW }));
        await restoreCall(NOW);
        expect(currentCall().planned).toBeNull();
        await AsyncStorage.setItem('fika.fake-call', '{not json');
        await restoreCall(NOW);
        expect(currentCall().planned).toBeNull();
        expect(await AsyncStorage.getItem('fika.fake-call')).toBeNull();
    });
});

describe('notification channels', () => {
    it('rings as a ringtone on one channel and only vibrates on the other', async () => {
        await prepareCallChannels();
        const set = Notifications.setNotificationChannelAsync as jest.Mock;
        expect(set).toHaveBeenCalledWith(CALL_CHANNEL, expect.objectContaining({ sound: 'ring.wav', audioAttributes: expect.objectContaining({ usage: 6 }) }));
        expect(set).toHaveBeenCalledWith(QUIET_CALL_CHANNEL, expect.objectContaining({ sound: null }));
    });
});
