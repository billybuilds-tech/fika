import * as Notifications from 'expo-notifications';
import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { prepareNotifications, resumeTracking, sync } from '../lib/session';
import { useTheme } from '../ui/theme';

// Trip reminders show even while the app is open.
Notifications.setNotificationHandler({
    handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
    }),
});

export default function Root() {
    const { c } = useTheme();

    useEffect(() => {
        prepareNotifications().catch(() => {});
        // Tells the server about anything that ended or started while it could not be reached,
        // and starts sharing again if Android killed the app while a session was running.
        const wake = () => {
            sync().catch(() => {});
            resumeTracking().catch(() => {});
        };
        wake();
        const sub = AppState.addEventListener('change', (state) => {
            if (state === 'active') wake();
        });
        return () => sub.remove();
    }, []);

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
            </Stack>
        </SafeAreaProvider>
    );
}
