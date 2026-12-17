// The server is fixed when the app is built, from EXPO_PUBLIC_API_URL. A release build only
// accepts https: the links the contacts open carry the key to the locations.
const raw = (process.env.EXPO_PUBLIC_API_URL ?? '').trim().replace(/\/+$/, '');

export const API_URL = /^https:\/\/[^/]+$/.test(raw) || (__DEV__ && /^http:\/\/[^/]+$/.test(raw)) ? raw : '';

export const EMERGENCY = {
    police: '112',
    helpline: '116',
};
