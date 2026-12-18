import * as Notifications from 'expo-notifications';
import { Stack } from 'expo-router';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { isCallNotification, restoreCall, ringIfDue } from '../lib/fakecall';
import { prepareNotifications, resumeTracking, sync } from '../lib/session';
import { loadLang } from '../lib/storage';
import { FakeCallHost } from '../ui/FakeCall';
import { useTheme } from '../ui/theme';

// Trip reminders show even while the app is open. A fake call that comes due with the app in
// front rings on the call screen instead of as a notification.
Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
        const front = AppState.currentState === 'active';
        if (isCallNotification(notification) && front) {
            await ringIfDue(Date.now(), true).catch(() => {});
            return { shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false };
        }
        return { shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false };
    },
});

// The SOS shortcut opens /sos straight away. Home goes under it, so Cancel and the back button
// land there as they do when SOS is pressed on home.
export const unstable_settings = { initialRouteName: 'index' };

export default function Root() {
    const { c } = useTheme();

    // The window behind the screens shows during transitions and while the keyboard opens. Android
    // does not restart Fika when the phone switches between light and dark, so it is set here.
    useEffect(() => {
        SystemUI.setBackgroundColorAsync(c.ground).catch(() => {});
    }, [c.ground]);

    // The first screen waits for the saved language, so it never shows in the wrong one first.
    const [ready, setReady] = useState(false);

    useEffect(() => {
        const loaded = loadLang().finally(() => {
            setReady(true);
            prepareNotifications().catch(() => {});
        });
        // Tells the server about anything that ended or started while it could not be reached,
        // and starts sharing again if Android killed the app while a session was running. Both
        // wait for the language: a session registered now carries it for the server's texts.
        const wake = () => {
            loaded.finally(() => {
                sync().catch(() => {});
                resumeTracking().catch(() => {});
            });
        };
        wake();
        restoreCall().catch(() => {});
        const sub = AppState.addEventListener('change', (state) => {
            if (state === 'active') wake();
        });
        return () => sub.remove();
    }, []);

    if (!ready) return null;

    return (
        <SafeAreaProvider>
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.ground } }}>
                <Stack.Screen name="index" />
                <Stack.Screen name="setup" options={{ gestureEnabled: false }} />
                <Stack.Screen name="sos" options={{ animation: 'fade' }} />
                <Stack.Screen name="trip" />
                <Stack.Screen name="pin" />
                <Stack.Screen name="settings" />
                <Stack.Screen name="change-pin" />
                <Stack.Screen name="duress-pin" />
                <Stack.Screen name="practice" />
                <Stack.Screen name="practice-run" />
                <Stack.Screen name="fake-call" />
            </Stack>
            <FakeCallHost />
        </SafeAreaProvider>
    );
}
