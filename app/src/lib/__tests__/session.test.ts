// The session logic decides whether contacts get a false alarm, so its races are tested here
// with the phone's storage, location and the server all replaced by fakes.

jest.mock('expo-crypto', () => ({
    getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)),
}));

jest.mock('expo-secure-store', () => {
    const items = new Map<string, string>();
    return {
        getItemAsync: async (key: string) => items.get(key) ?? null,
        setItemAsync: async (key: string, value: string) => void items.set(key, value),
        deleteItemAsync: async (key: string) => void items.delete(key),
        __items: items,
    };
});

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

jest.mock('expo-battery', () => ({
    BatteryState: { UNKNOWN: 0, UNPLUGGED: 1, CHARGING: 2, FULL: 3, NOT_CHARGING: 4 },
    getBatteryLevelAsync: jest.fn(async () => 0.5),
    getBatteryStateAsync: jest.fn(async () => 1),
}));

jest.mock('expo-location', () => ({
    Accuracy: { Balanced: 3, High: 4 },
    startLocationUpdatesAsync: jest.fn(async () => {}),
    stopLocationUpdatesAsync: jest.fn(async () => {}),
    hasStartedLocationUpdatesAsync: jest.fn(async () => false),
    watchPositionAsync: jest.fn(async () => ({ remove() {} })),
    getLastKnownPositionAsync: jest.fn(async () => null),
    getCurrentPositionAsync: jest.fn(async () => null),
}));

jest.mock('expo-notifications', () => {
    let n = 0;
    return {
        AndroidImportance: { HIGH: 4 },
        SchedulableTriggerInputTypes: { DATE: 'date' },
        setNotificationChannelAsync: jest.fn(async () => {}),
        scheduleNotificationAsync: jest.fn(async () => `reminder-${++n}`),
        cancelScheduledNotificationAsync: jest.fn(async () => {}),
    };
});

jest.mock('../config', () => ({ API_URL: 'https://fika.example', EMERGENCY: { police: '112', helpline: '116' } }));

jest.mock('../api', () => {
    const actual = jest.requireActual('../api');
    return {
        ApiError: actual.ApiError,
        createSession: jest.fn(),
        sendPoints: jest.fn(),
        readState: jest.fn(),
        raiseAlert: jest.fn(),
        raiseDuress: jest.fn(),
        reportLowBattery: jest.fn(),
        moveDeadline: jest.fn(),
        endSession: jest.fn(),
    };
});

import { gcm } from '@noble/ciphers/aes.js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Battery from 'expo-battery';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import * as api from '../api';
import { fromBase64url } from '../base64url';
import { keyBytes, openSealed, seal } from '../crypto';
import { ApiError, type ServerState } from '../api';
import { checkPin } from '../guard';
import { setLang } from '../i18n';
import { makePinRecord } from '../pin';
import { finish, finishUnderDuress, onLocations, resumeTracking, startSos, startTrip, stopTracking, sync, trackingMode, tripLost } from '../session';
import { loadActive, loadFinished, loadPendingEnds, loadQueue, saveDuressPin, savePendingEnds, savePin, saveProfile, saveQueue } from '../storage';

const mocked = api as jest.Mocked<typeof api>;
const level = Battery.getBatteryLevelAsync as jest.Mock;
const charging = Battery.getBatteryStateAsync as jest.Mock;
const offline = () => Promise.reject(new ApiError(0, 'offline'));
const state = (s: Partial<ServerState> = {}): ServerState => ({ kind: 'sos', status: 'alert', deadline: null, notified: false, duress: false, endedAt: null, ...s });

const fix = (lat: number, t = Date.now()) =>
    ({ coords: { latitude: lat, longitude: 39.28, accuracy: 12, altitude: null, altitudeAccuracy: null, heading: null, speed: null }, timestamp: t }) as Location.LocationObject;

beforeEach(async () => {
    jest.clearAllMocks();
    (SecureStore as unknown as { __items: Map<string, string> }).__items.clear();
    await AsyncStorage.clear();
    await saveProfile({ name: 'Asha', contacts: [{ name: 'Mama', phone: '+255712345678' }] });
    mocked.createSession.mockImplementation(offline);
    mocked.sendPoints.mockImplementation(offline);
    mocked.readState.mockImplementation(offline);
    mocked.endSession.mockImplementation(offline);
    mocked.raiseAlert.mockImplementation(offline);
    mocked.raiseDuress.mockImplementation(offline);
    mocked.reportLowBattery.mockImplementation(offline);
    level.mockResolvedValue(0.5);
    charging.mockResolvedValue(Battery.BatteryState.UNPLUGGED);
});

describe('ending a session', () => {
    it('keeps telling the server until it confirms, so no one is texted about a trip that ended well', async () => {
        mocked.createSession.mockResolvedValueOnce(state({ kind: 'trip', status: 'watching', deadline: Date.now() + 30 * 60_000 }));
        const trip = await startTrip({ name: 'Asha', contacts: [{ name: 'Mama', phone: '+255712345678' }] }, 30);

        expect(await finish()).toBe(false);
        expect(await loadActive()).toBeNull();
        expect(await loadPendingEnds()).toEqual([trip.secrets.writeToken]);

        await sync();
        expect(await loadPendingEnds()).toEqual([trip.secrets.writeToken]);

        mocked.endSession.mockResolvedValueOnce(state({ status: 'ended' }));
        await sync();
        expect(mocked.endSession).toHaveBeenLastCalledWith(trip.secrets.writeToken);
        expect(await loadPendingEnds()).toEqual([]);
    });

    it('counts a session the server never heard of as ended', async () => {
        await startSos();
        mocked.endSession.mockRejectedValueOnce(new ApiError(404, 'not_found'));
        expect(await finish()).toBe(true);
        expect(await loadPendingEnds()).toEqual([]);
    });

    it('drops locations that arrive after the session ended', async () => {
        const sos = await startSos();
        await finish();
        await onLocations([fix(-6.8)]);
        expect(await loadQueue(sos.secrets.writeToken)).toEqual([]);
        expect(mocked.sendPoints).not.toHaveBeenCalled();
    });

    it('stops when the server says the session is over', async () => {
        await startSos();
        mocked.createSession.mockResolvedValueOnce(state());
        mocked.readState.mockResolvedValueOnce(state({ status: 'ended' }));
        expect(await sync()).toBeNull();
        expect(await loadActive()).toBeNull();
    });
});

describe('locations', () => {
    it('never sends points queued for one session under the next', async () => {
        await saveQueue('old-session', ['sealed-point-from-before']);
        const sos = await startSos();
        expect(await loadQueue(sos.secrets.writeToken)).toEqual([]);
    });

    it('sends the newest 20 and keeps what arrived while they were on the way', async () => {
        const sos = await startSos();
        const token = sos.secrets.writeToken;
        mocked.createSession.mockResolvedValue(state());
        await sync();

        const queued = Array.from({ length: 25 }, (_, i) => `p${i}`);
        await saveQueue(token, queued);
        mocked.sendPoints.mockImplementationOnce(async () => {
            // A new location is queued while the batch is in flight.
            await saveQueue(token, [...(await loadQueue(token)), 'p-late']);
            return state();
        });
        await sync();

        expect(mocked.sendPoints).toHaveBeenCalledWith(token, queued.slice(-20));
        expect(await loadQueue(token)).toEqual(['p-late']);
        expect((await loadActive())?.lastSentAt).not.toBeNull();
    });

    it('seals what it queues', async () => {
        const sos = await startSos();
        await onLocations([fix(-6.81234)]);
        const [point] = await loadQueue(sos.secrets.writeToken);
        expect(point).toMatch(/^[A-Za-z0-9_-]+$/);
        expect(point).not.toContain('6.81');
    });
});

describe('SOS without a network', () => {
    it('starts at once and reaches the server later, still as an SOS', async () => {
        const sos = await startSos();
        expect(sos.status).toBe('alert');
        expect(sos.synced).toBe(false);

        mocked.createSession.mockResolvedValueOnce(state({ status: 'watching' }));
        mocked.readState.mockResolvedValueOnce(state({ status: 'watching' }));
        await sync();
        const after = await loadActive();
        expect(after?.synced).toBe(true);
        expect(after?.status).toBe('alert');
        expect(mocked.createSession.mock.calls[0][1].kind).toBe('sos');
    });

    it('registers once when two syncs run at the same time', async () => {
        await startSos();
        mocked.createSession.mockResolvedValue(state());
        mocked.readState.mockResolvedValue(state());
        await Promise.all([sync(), sync(), sync()]);
        expect(mocked.createSession).toHaveBeenCalledTimes(1);
    });
});

describe('an SOS raised during a trip', () => {
    it('reaches the server on a later sync when it was raised offline, and stays an SOS meanwhile', async () => {
        mocked.createSession.mockResolvedValueOnce(state({ kind: 'trip', status: 'watching', deadline: Date.now() + 30 * 60_000 }));
        await startTrip({ name: 'Asha', contacts: [{ name: 'Mama', phone: '+255712345678' }] }, 30);

        await startSos();
        expect((await loadActive())?.status).toBe('alert');

        // Back online: the server still has the trip as watching.
        mocked.readState.mockResolvedValueOnce(state({ kind: 'trip', status: 'watching' }));
        mocked.raiseAlert.mockImplementationOnce(offline);
        await sync();
        expect((await loadActive())?.status).toBe('alert');

        mocked.readState.mockResolvedValueOnce(state({ kind: 'trip', status: 'watching' }));
        mocked.raiseAlert.mockResolvedValueOnce(state({ kind: 'trip', status: 'alert' }));
        await sync();
        expect(mocked.raiseAlert).toHaveBeenCalledTimes(3);
        expect((await loadActive())?.status).toBe('alert');
    });
});

describe('starting a trip', () => {
    const asha = { name: 'Asha', contacts: [{ name: 'Mama', phone: '+255712345678' }] };
    const watching = () => state({ kind: 'trip', status: 'watching', deadline: Date.now() + 30 * 60_000 });

    it('ends a trip the server started when its answer was lost on the way back', async () => {
        // The server took the trip, but the phone timed out before the answer came.
        mocked.createSession.mockImplementationOnce(offline);
        await expect(startTrip(asha, 30)).rejects.toBeInstanceOf(ApiError);
        const token = mocked.createSession.mock.calls[0][0];
        expect(await loadActive()).toBeNull();
        expect(await loadPendingEnds()).toEqual([token]);

        mocked.endSession.mockResolvedValueOnce(state({ kind: 'trip', status: 'ended' }));
        await sync();
        expect(mocked.endSession).toHaveBeenLastCalledWith(token);
        expect(await loadPendingEnds()).toEqual([]);
    });

    it('is not ended by a sync that runs while the server is answering', async () => {
        mocked.endSession.mockResolvedValue(state({ status: 'ended' }));
        mocked.createSession.mockImplementationOnce(async () => {
            await sync();
            return watching();
        });
        const trip = await startTrip(asha, 30);
        expect(mocked.endSession).not.toHaveBeenCalled();
        expect(await loadActive()).toMatchObject({ kind: 'trip', status: 'watching' });
        expect(await loadPendingEnds()).not.toContain(trip.secrets.writeToken);
    });

    it('never ends the running trip, even when its token was left on the list', async () => {
        mocked.createSession.mockResolvedValueOnce(watching());
        mocked.readState.mockResolvedValue(watching());
        mocked.endSession.mockResolvedValue(state({ status: 'ended' }));
        const trip = await startTrip(asha, 30);
        await savePendingEnds([trip.secrets.writeToken]);
        await sync();
        expect(mocked.endSession).not.toHaveBeenCalled();
        expect(await loadActive()).not.toBeNull();
    });
});

describe('after Android killed the app', () => {
    const background = Location.startLocationUpdatesAsync as jest.Mock;
    const foreground = Location.watchPositionAsync as jest.Mock;

    afterEach(() => stopTracking());

    it('starts sharing again for a running SOS', async () => {
        await startSos();
        background.mockClear();
        expect(await resumeTracking()).toBe('background');
        expect(background).toHaveBeenCalledWith('fika-location', expect.objectContaining({ accuracy: Location.Accuracy.High }));
    });

    it('starts the watcher again when there is no background permission, and only once', async () => {
        background.mockRejectedValue(new Error('no background permission'));
        try {
            await startSos();
            await stopTracking(); // what a killed process leaves behind
            foreground.mockClear();
            expect(await trackingMode()).toBe('none');

            await Promise.all([resumeTracking(), resumeTracking()]);
            expect(await trackingMode()).toBe('foreground');
            await resumeTracking();
            expect(foreground).toHaveBeenCalledTimes(1);
        } finally {
            background.mockImplementation(async () => {});
        }
    });

    it('does nothing when no session runs', async () => {
        expect(await resumeTracking()).toBe('none');
        expect(background).not.toHaveBeenCalled();
        expect(foreground).not.toHaveBeenCalled();
    });
});

describe('a trip the server lost', () => {
    it('is not registered again as an SOS, and the screen can tell', async () => {
        mocked.createSession.mockResolvedValueOnce(state({ kind: 'trip', status: 'watching', deadline: Date.now() + 30 * 60_000 }));
        await startTrip({ name: 'Asha', contacts: [{ name: 'Mama', phone: '+255712345678' }] }, 30);

        mocked.readState.mockRejectedValueOnce(new ApiError(404, 'not_found'));
        await sync();
        const lost = await loadActive();
        expect(lost && tripLost(lost)).toBe(true);

        await sync();
        expect(mocked.createSession).toHaveBeenCalledTimes(1);
    });
});

describe('"Nimeona" from her contacts', () => {
    const sealAck = (key: string, value: unknown) => seal(fromBase64url(key), value, 'ack');

    it('is opened with the session key and kept on the session, once per name', async () => {
        const sos = await startSos();
        const key = sos.secrets.key;
        mocked.createSession.mockResolvedValue(
            state({
                acks: [
                    { at: 1000, body: sealAck(key, { name: ' Juma  Ali ' }) },
                    { at: 2000, body: sealAck(key, { name: '' }) },
                    { at: 3000, body: sealAck(key, { name: 'juma ali' }) },
                    // Someone with the link sent a name that breaks the rule: shown as no name.
                    { at: 4000, body: sealAck(key, { name: 'call 0712345678' }) },
                ],
            })
        );
        await sync();
        expect((await loadActive())?.acks).toEqual([
            { name: 'Juma Ali', at: 1000 },
            { name: '', at: 2000 },
        ]);
    });

    it('lists at most five names and one line for everyone who gave none, however many press', async () => {
        const sos = await startSos();
        const names = ['Asha', 'Bahati', 'Chausiku', 'Dotto', 'Eliya', 'Faraji', 'Gift'];
        mocked.createSession.mockResolvedValue(
            state({
                acks: [
                    ...Array.from({ length: 30 }, (_, i) => ({ at: i, body: sealAck(sos.secrets.key, { name: '' }) })),
                    ...names.map((name, i) => ({ at: 100 + i, body: sealAck(sos.secrets.key, { name }) })),
                ],
            })
        );
        await sync();
        expect((await loadActive())?.acks).toEqual([{ name: '', at: 0 }, ...names.slice(0, 5).map((name, i) => ({ name, at: 100 + i }))]);
    });

    it('leaves out what does not open with the key, or is not an ack', async () => {
        const sos = await startSos();
        const other = fromBase64url(sos.secrets.key).map((b) => b ^ 1);
        mocked.createSession.mockResolvedValue(
            state({
                acks: [
                    { at: 1000, body: seal(other, { name: 'Mama' }, 'ack') },
                    { at: 2000, body: seal(fromBase64url(sos.secrets.key), { name: 'Mama' }, 'point') },
                    { at: 3000, body: 'not sealed at all' },
                ],
            })
        );
        await sync();
        expect((await loadActive())?.acks).toEqual([]);
    });

    it('keeps what it had when an older server sends none', async () => {
        const sos = await startSos();
        mocked.createSession.mockResolvedValue(state({ acks: [{ at: 1000, body: sealAck(sos.secrets.key, { name: 'Mama' }) }] }));
        await sync();
        const { acks: _gone, ...older } = state();
        mocked.readState.mockResolvedValue(older);
        await sync();
        expect((await loadActive())?.acks).toEqual([{ name: 'Mama', at: 1000 }]);
    });
});

describe('an SOS the server texts about too', () => {
    it('brings her contacts and the link, so the server can text them', async () => {
        const sos = await startSos();
        mocked.createSession.mockResolvedValue(state());
        await sync();
        const body = mocked.createSession.mock.calls.at(-1)![1];
        expect(body.notify).toEqual({
            name: 'Asha',
            contacts: ['+255712345678'],
            link: expect.stringContaining(`/v#${sos.secrets.viewToken}.${sos.secrets.key}`),
            lang: 'sw',
        });
        expect((await loadActive())?.notifies).toBe(true);
    });

    it('asks for the texts and the contacts\' page in the language she started the SOS in', async () => {
        setLang('en');
        try {
            const sos = await startSos();
            // Android may sync from the background task, with no screen open to read her choice.
            setLang('sw');
            mocked.createSession.mockResolvedValue(state());
            await sync();
            const body = mocked.createSession.mock.calls.at(-1)![1];
            expect(body.notify?.lang).toBe('en');
            const sealed = fromBase64url(body.profile);
            const key = fromBase64url(sos.secrets.key);
            const open = gcm(key, sealed.slice(0, 12), new TextEncoder().encode('fika-profile-v1')).decrypt(sealed.slice(12));
            expect(JSON.parse(new TextDecoder().decode(open))).toEqual({ name: 'Asha', lang: 'en' });
        } finally {
            setLang('sw');
        }
    });

    it('registers without them when the server refuses them, so the live link still works', async () => {
        mocked.createSession.mockRejectedValueOnce(new ApiError(400, 'bad_contacts')).mockResolvedValueOnce(state());
        await startSos();
        await sync();
        expect(mocked.createSession).toHaveBeenCalledTimes(2);
        expect(mocked.createSession.mock.calls[1][1].notify).toBeUndefined();
        expect(await loadActive()).toMatchObject({ synced: true, notifies: false });
    });
});

describe('the duress PIN', () => {
    const asha = { name: 'Asha', contacts: [{ name: 'Mama', phone: '+255712345678' }] };
    const background = Location.startLocationUpdatesAsync as jest.Mock;
    const quiet = expect.objectContaining({ showsBackgroundLocationIndicator: false, foregroundService: expect.objectContaining({ notificationTitle: 'Fika' }) });

    async function trip() {
        mocked.createSession.mockResolvedValueOnce(state({ kind: 'trip', status: 'watching', deadline: Date.now() + 30 * 60_000 }));
        return startTrip(asha, 30);
    }

    afterEach(() => stopTracking());

    it('is told apart from her own PIN, and leaves no wait behind that someone watching could notice', async () => {
        await savePin(await makePinRecord('2580'));
        await saveDuressPin(await makePinRecord('1397'));
        expect(await checkPin('2580')).toEqual({ ok: true, duress: false });
        for (let i = 0; i < 4; i += 1) await checkPin('0000');
        expect(await checkPin('1397')).toEqual({ ok: true, duress: true });
        expect(await checkPin('0000')).toEqual({ ok: false, waitMs: 0 });
        // About fifteen real PBKDF2 hashes in plain JavaScript: slow on a busy machine.
    }, 30_000);

    it('hides the session from the screens while it goes on as an SOS under a quiet notification', async () => {
        const started = await trip();
        background.mockClear();
        await finishUnderDuress();

        expect(await loadActive()).toMatchObject({ hidden: true, duress: true, status: 'alert', reminders: [] });
        expect(await loadFinished()).toMatchObject({ kind: 'trip', startedAt: started.startedAt });
        expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalled();
        expect(await loadPendingEnds()).toEqual([]);
        expect(background).toHaveBeenLastCalledWith('fika-location', quiet);

        // Still quiet when Android kills the app and it opens again.
        await stopTracking();
        background.mockClear();
        await resumeTracking();
        expect(background).toHaveBeenLastCalledWith('fika-location', quiet);
    });

    it('tells the server on every sync until it confirms', async () => {
        await trip();
        await finishUnderDuress();
        mocked.readState.mockResolvedValue(state({ kind: 'trip', status: 'watching' }));
        await sync();
        expect(mocked.raiseDuress).toHaveBeenCalled();

        mocked.raiseDuress.mockResolvedValueOnce(state({ kind: 'trip', status: 'alert', duress: true }));
        await sync();
        mocked.readState.mockResolvedValue(state({ kind: 'trip', status: 'alert', duress: true }));
        const calls = mocked.raiseDuress.mock.calls.length;
        await sync();
        expect(mocked.raiseDuress).toHaveBeenCalledTimes(calls);
        expect(await loadActive()).toMatchObject({ hidden: true, status: 'alert' });
    });

    it('comes back into view when she raises an SOS, with the usual notification', async () => {
        await trip();
        await finishUnderDuress();
        background.mockClear();
        await startSos();
        expect(await loadActive()).toMatchObject({ hidden: false, duress: true, status: 'alert' });
        expect(background).toHaveBeenLastCalledWith('fika-location', expect.objectContaining({ showsBackgroundLocationIndicator: true }));
    });

    it('comes back into view when she starts a trip, rather than failing', async () => {
        await trip();
        await finishUnderDuress();
        const back = await startTrip(asha, 30);
        expect(back).toMatchObject({ hidden: false, status: 'alert' });
    });
});

describe('a low battery', () => {
    it('is noted once and sent to the server until it confirms', async () => {
        mocked.createSession.mockResolvedValue(state({ lowBattery: false }));
        mocked.sendPoints.mockResolvedValue(state({ lowBattery: false }));
        const sos = await startSos();
        await sync();

        level.mockResolvedValue(0.08);
        await onLocations([fix(-6.8)]);
        expect((await loadActive())?.lowBattery).toBe(true);
        expect(mocked.reportLowBattery).toHaveBeenCalledTimes(1);

        // Offline the first time; the next sync tries again and reads that the text went out.
        mocked.readState.mockResolvedValue(state({ lowBattery: false }));
        mocked.reportLowBattery.mockResolvedValueOnce(state({ lowBattery: true, batteryTold: true }));
        await sync();
        expect(mocked.reportLowBattery).toHaveBeenLastCalledWith(sos.secrets.writeToken);
        expect((await loadActive())?.batteryTold).toBe(true);

        mocked.sendPoints.mockResolvedValue(state({ lowBattery: true, batteryTold: true }));
        mocked.readState.mockResolvedValue(state({ lowBattery: true, batteryTold: true }));
        await onLocations([fix(-6.8)]);
        await sync();
        expect(mocked.reportLowBattery).toHaveBeenCalledTimes(2);
    });

    it('is not noted above 10% or with a charger in', async () => {
        await startSos();
        level.mockResolvedValue(0.11);
        await onLocations([fix(-6.8)]);
        expect(charging).not.toHaveBeenCalled();

        level.mockResolvedValue(0.05);
        for (const plugged of [Battery.BatteryState.CHARGING, Battery.BatteryState.FULL, Battery.BatteryState.NOT_CHARGING]) {
            charging.mockResolvedValueOnce(plugged);
            await onLocations([fix(-6.8)]);
        }
        expect((await loadActive())?.lowBattery).toBeUndefined();

        level.mockResolvedValue(-1);
        await onLocations([fix(-6.8)]);
        expect((await loadActive())?.lowBattery).toBeUndefined();
    });

    it('counts a battery state the phone cannot read as no charger', async () => {
        await startSos();
        level.mockResolvedValue(0.1);
        charging.mockRejectedValueOnce(new Error('no battery service'));
        await onLocations([fix(-6.8)]);
        expect((await loadActive())?.lowBattery).toBe(true);
    });

    it('is not sent to a server older than the warning', async () => {
        mocked.createSession.mockResolvedValue(state());
        mocked.sendPoints.mockResolvedValue(state());
        await startSos();
        level.mockResolvedValue(0.05);
        await onLocations([fix(-6.8)]);
        expect((await loadActive())?.lowBattery).toBe(true);
        expect(mocked.reportLowBattery).not.toHaveBeenCalled();
    });
});

describe('her own number', () => {
    const contacts = [{ name: 'Mama', phone: '+255712345678' }];
    const sealedProfile = async () => {
        mocked.createSession.mockResolvedValue(state());
        const sos = await startSos();
        await sync();
        const body = mocked.createSession.mock.calls[0][1];
        return openSealed(keyBytes(sos.secrets), body.profile, 'profile');
    };

    it('goes into the sealed profile when she gave it, for the call button on the page', async () => {
        await saveProfile({ name: 'Asha', contacts, phone: '+255754000111' });
        expect(await sealedProfile()).toEqual({ name: 'Asha', lang: 'sw', phone: '+255754000111' });
    });

    it('is left out when she did not', async () => {
        expect(await sealedProfile()).toEqual({ name: 'Asha', lang: 'sw' });
    });

    it('never goes to the server in the clear', async () => {
        await saveProfile({ name: 'Asha', contacts, phone: '+255754000111' });
        mocked.createSession.mockResolvedValue(state());
        await startSos();
        await sync();
        expect(JSON.stringify(mocked.createSession.mock.calls)).not.toMatch(/754000111/);
    });
});
