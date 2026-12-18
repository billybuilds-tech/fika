// The SOS shortcut: on Android, press and hold Fika's icon, then SOS. It opens the app with this
// address, and src/app/+native-intent.tsx turns it into the SOS countdown. The shortcut itself is
// added to the Android build by plugins/sos-shortcut.js, which uses the same address.
//
// No intent filter claims the fika-shortcut scheme (app.json registers only fika), so a web page
// or a link in a message cannot open it. Other apps on the phone cannot send it either: the plugin
// makes MainActivity drop the address unless it came through the shortcut's own alias.
export const SOS_SHORTCUT = 'fika-shortcut://sos';

// Where a link from outside the app goes. The SOS shortcut opens the countdown on a phone that is
// set up; before setup there is nobody to text. Every other link opens the app at home when it
// starts the app, and is ignored while the app runs: a fika:// link that reached a screen could
// otherwise open first-run setup and replace the PIN that guards ending an alert.
export function routeFor(url: string, initial: boolean, setUp: boolean): string | null {
    if (url === SOS_SHORTCUT && setUp) return '/sos';
    return initial ? '/' : null;
}
