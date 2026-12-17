import type { LocationObject } from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { LOCATION_TASK, onLocations } from './lib/session';

// Defined when the bundle loads, before any screen: Android can start the app in the background
// just to hand over locations, and then no component is mounted.
TaskManager.defineTask<{ locations: LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
    if (error || !data?.locations) return;
    await onLocations(data.locations).catch(() => {});
});
