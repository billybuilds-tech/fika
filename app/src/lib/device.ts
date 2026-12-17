import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { Linking } from 'react-native';
import type { Readiness } from './slip';

export type LocationAccess = Readiness['location'];

export async function locationAccess(): Promise<LocationAccess> {
    try {
        if (!(await Location.getForegroundPermissionsAsync()).granted) return 'denied';
        return (await Location.getBackgroundPermissionsAsync()).granted ? 'always' : 'while-open';
    } catch {
        return 'denied';
    }
}

// Android asks for "while the app is open" first; "all the time" is a second request that opens
// the system settings page on Android 11 and later.
export async function askForLocation(): Promise<LocationAccess> {
    try {
        const fg = await Location.requestForegroundPermissionsAsync();
        if (!fg.granted) return 'denied';
        const bg = await Location.requestBackgroundPermissionsAsync();
        return bg.granted ? 'always' : 'while-open';
    } catch {
        return locationAccess();
    }
}

export async function notificationsAllowed(): Promise<boolean> {
    try {
        return (await Notifications.getPermissionsAsync()).granted;
    } catch {
        return false;
    }
}

export async function askForNotifications(): Promise<boolean> {
    try {
        return (await Notifications.requestPermissionsAsync()).granted;
    } catch {
        return false;
    }
}

export const openPhoneSettings = () => Linking.openSettings().catch(() => {});

// Opens the dialler with the number in it. Nothing is called until the person presses call.
export const dial = (number: string) => Linking.openURL(`tel:${number}`).catch(() => {});
