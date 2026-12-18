import { routeFor, SOS_SHORTCUT } from '../lib/shortcut';
import { loadPin, loadProfile } from '../lib/storage';

// Every link from outside the app passes through here before it reaches a screen. The rules are
// in lib/shortcut.ts: only the SOS shortcut goes anywhere but home.
export async function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
    return routeFor(path, initial, path === SOS_SHORTCUT && (await isSetUp()));
}

async function isSetUp(): Promise<boolean> {
    try {
        const [profile, pin] = await Promise.all([loadProfile(), loadPin()]);
        return !!profile && !!pin;
    } catch {
        return false;
    }
}
