import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { redirectSystemPath } from '../../app/+native-intent';
import { routeFor, SOS_SHORTCUT } from '../shortcut';
import { type Profile, savePin, saveProfile } from '../storage';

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

// The config plugin is plain CommonJS, run by Expo at build time.
const plugin = require('../../../plugins/sos-shortcut') as {
    SHORTCUT_URL: string;
    shortcutsXml(pkg: string): string;
    resourceFiles(pkg: string): Record<string, string>;
    addShortcutsMeta(manifest: unknown, pkg: string): unknown;
};
const appJson = JSON.parse(readFileSync(join(__dirname, '../../../app.json'), 'utf8')).expo;
const PKG = 'tz.co.billybuilds.fika';

const secureItems = () => (require('expo-secure-store') as { __items: Map<string, string> }).__items;

beforeEach(() => secureItems().clear());

describe('routeFor', () => {
    it('opens the countdown from the shortcut on a phone that is set up', () => {
        expect(routeFor(SOS_SHORTCUT, true, true)).toBe('/sos');
        expect(routeFor(SOS_SHORTCUT, false, true)).toBe('/sos');
    });

    it('sends the shortcut home before setup, since there is nobody to text', () => {
        expect(routeFor(SOS_SHORTCUT, true, false)).toBe('/');
        expect(routeFor(SOS_SHORTCUT, false, false)).toBeNull();
    });

    it('lets no other link reach a screen', () => {
        for (const url of ['fika://sos', 'fika://setup', 'fika:///sos', 'fika-shortcut://sos/', 'fika-shortcut://sos?x=1', 'FIKA-SHORTCUT://SOS', 'fika-shortcut://setup', '/sos', 'https://fika.example/sos']) {
            expect(routeFor(url, true, true)).toBe('/');
            expect(routeFor(url, false, true)).toBeNull();
        }
    });
});

describe('redirectSystemPath', () => {
    const profile: Profile = { name: 'Asha', contacts: [{ name: 'Mama', phone: '+255712345678' }] } as Profile;

    it('reads setup from storage: profile and PIN both needed', async () => {
        expect(await redirectSystemPath({ path: SOS_SHORTCUT, initial: true })).toBe('/');
        await saveProfile(profile);
        expect(await redirectSystemPath({ path: SOS_SHORTCUT, initial: true })).toBe('/');
        await savePin({ salt: 's', hash: 'h' } as never);
        expect(await redirectSystemPath({ path: SOS_SHORTCUT, initial: true })).toBe('/sos');
        expect(await redirectSystemPath({ path: SOS_SHORTCUT, initial: false })).toBe('/sos');
    });

    it('still keeps fika:// links away from setup on a phone that is set up', async () => {
        await saveProfile(profile);
        await savePin({ salt: 's', hash: 'h' } as never);
        expect(await redirectSystemPath({ path: 'fika://setup', initial: true })).toBe('/');
        expect(await redirectSystemPath({ path: 'fika://setup', initial: false })).toBeNull();
    });
});

describe('the Android shortcut plugin', () => {
    it('uses the address the app listens for', () => {
        expect(plugin.SHORTCUT_URL).toBe(SOS_SHORTCUT);
        expect(plugin.shortcutsXml(PKG)).toContain(`android:data="${SOS_SHORTCUT}"`);
    });

    it('names the activity directly, as a single intent', () => {
        const xml = plugin.shortcutsXml(PKG);
        expect(xml).toContain(`android:targetPackage="${PKG}"`);
        expect(xml).toContain(`android:targetClass="${PKG}.MainActivity"`);
        expect(xml.match(/<intent\b/g)).toHaveLength(1);
        expect(xml.match(/<shortcut\b/g)).toHaveLength(1);
    });

    it('is listed in app.json, whose only scheme stays fika', () => {
        expect(appJson.plugins).toContain('./plugins/sos-shortcut.js');
        // A scheme in app.json gets a browsable intent filter. fika-shortcut must never have one,
        // or any web page could start the countdown.
        expect(appJson.scheme).toBe('fika');
        expect(JSON.stringify(appJson)).not.toContain('fika-shortcut');
        expect(appJson.android.package).toBe(PKG);
    });

    it('writes each icon resource it points at', () => {
        const files = plugin.resourceFiles(PKG);
        expect(Object.keys(files).sort()).toEqual([
            'drawable-anydpi-v26/fika_shortcut_sos.xml',
            'drawable/fika_shortcut_sos.xml',
            'drawable/fika_shortcut_sos_background.xml',
            'drawable/fika_shortcut_sos_foreground.xml',
            'xml/fika_shortcuts.xml',
        ]);
        for (const ref of files['drawable-anydpi-v26/fika_shortcut_sos.xml'].matchAll(/@drawable\/(\w+)/g)) {
            expect(files).toHaveProperty([`drawable/${ref[1]}.xml`]);
        }
    });

    const manifest = (name: string) => ({
        manifest: {
            application: [
                {
                    activity: [
                        {
                            $: { 'android:name': name },
                            'intent-filter': [{ action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }], category: [{ $: { 'android:name': 'android.intent.category.LAUNCHER' } }] }],
                        },
                    ],
                },
            ],
        },
    });
    const metaOf = (m: ReturnType<typeof manifest>) => (m.manifest.application[0].activity[0] as { 'meta-data'?: unknown[] })['meta-data'];

    it('points the launcher activity at the shortcuts once', () => {
        const m = manifest('.MainActivity');
        plugin.addShortcutsMeta(m, PKG);
        plugin.addShortcutsMeta(m, PKG);
        expect(metaOf(m)).toEqual([{ $: { 'android:name': 'android.app.shortcuts', 'android:resource': '@xml/fika_shortcuts' } }]);
    });

    it('refuses to build when the launcher activity is not the one the shortcut opens', () => {
        expect(() => plugin.addShortcutsMeta(manifest('.OtherActivity'), PKG)).toThrow(/MainActivity/);
    });
});
