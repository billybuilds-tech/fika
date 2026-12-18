import { Redirect, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState, View } from 'react-native';
import { locationAccess, notificationsAllowed } from '../lib/device';
import { useLang } from '../lib/i18n';
import { HAS_SERVER, pendingEnds, sync, trackingMode } from '../lib/session';
import type { Readiness, TrackingMode } from '../lib/slip';
import { type Active, loadActive, loadFinished, loadPin, loadProfile, type Profile } from '../lib/storage';
import { ActiveView } from '../screens/ActiveView';
import { HomeView } from '../screens/HomeView';
import { useTheme } from '../ui/theme';

interface Loaded {
    profile: Profile | null;
    pin: boolean;
    active: Active | null;
    tracking: TrackingMode;
    readiness: Readiness | null;
}

async function load(): Promise<Loaded> {
    const [profile, pin, active] = await Promise.all([loadProfile(), loadPin(), loadActive()]);
    // A session hidden by the duress PIN runs on, and this screen looks as if it had ended.
    if (active && !active.hidden) return { profile, pin: !!pin, active, tracking: await trackingMode(), readiness: null };
    const [location, notifications, ends, finished] = await Promise.all([locationAccess(), notificationsAllowed(), pendingEnds(), loadFinished()]);
    return {
        profile,
        pin: !!pin,
        active: null,
        tracking: 'none',
        readiness: {
            contacts: profile?.contacts.map((c) => c.name) ?? [],
            pin: !!pin,
            location,
            notifications,
            server: HAS_SERVER,
            pendingEnds: ends,
            finished,
        },
    };
}

// One screen with two faces: home when nothing is running, the live slip when an SOS or a trip is.
export default function Index() {
    const { c } = useTheme();
    useLang();
    const [state, setState] = useState<Loaded | null>(null);

    const refresh = useCallback(() => {
        load().then(setState, () => {});
    }, []);

    useFocusEffect(
        useCallback(() => {
            let alive = true;
            const run = () => {
                load().then((s) => alive && setState(s), () => {});
            };
            const syncNow = () => {
                sync().then(run, run);
            };
            run();
            syncNow();
            // Background locations update the stored session; reading it is cheap.
            const read = setInterval(run, 4000);
            const talk = setInterval(syncNow, 30_000);
            const sub = AppState.addEventListener('change', (s) => {
                if (s === 'active') syncNow();
            });
            return () => {
                alive = false;
                clearInterval(read);
                clearInterval(talk);
                sub.remove();
            };
        }, [])
    );

    if (!state) return <View style={{ flex: 1, backgroundColor: c.ground }} />;
    if (!state.profile || !state.pin) return <Redirect href="/setup" />;
    if (state.active) return <ActiveView active={state.active} profile={state.profile} tracking={state.tracking} refresh={refresh} />;
    return <HomeView profile={state.profile} readiness={state.readiness!} />;
}
