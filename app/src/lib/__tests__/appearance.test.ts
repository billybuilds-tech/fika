import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { palettes } from '../../ui/theme';

// The config plugin is plain CommonJS, run by Expo at build time.
const nightPlugin = require('../../../plugins/night-background') as {
    setNightBackground(colors: unknown, color: string): { resources: { color?: { $: { name: string }; _: string }[] } };
};
const expo = JSON.parse(readFileSync(join(__dirname, '../../../app.json'), 'utf8')).expo;

const pluginOptions = (name: string) => {
    const entry = expo.plugins.find((p: unknown) => Array.isArray(p) && p[0] === name);
    if (!entry) throw new Error(`${name} is not configured in app.json`);
    return entry[1];
};

describe('the colours Android shows before and between screens', () => {
    it('match the slip in light mode and the ink ground in dark mode', () => {
        expect(expo.userInterfaceStyle).toBe('automatic');
        expect(expo.backgroundColor).toBe(palettes.light.ground);
        expect(pluginOptions('./plugins/night-background.js').color).toBe(palettes.dark.ground);

        const splash = pluginOptions('expo-splash-screen');
        expect(splash.backgroundColor).toBe(palettes.light.ground);
        expect(splash.dark.backgroundColor).toBe(palettes.dark.ground);
        expect(splash.image).not.toBe(splash.dark.image);
    });

    it('sets the dark window colour under the name expo-system-ui uses for the light one', () => {
        const colors = nightPlugin.setNightBackground({ resources: {} }, '#141821');
        expect(colors.resources.color).toEqual([{ $: { name: 'activityBackground' }, _: '#141821' }]);
        // Running twice keeps one entry.
        expect(nightPlugin.setNightBackground(colors, '#141821').resources.color).toHaveLength(1);
    });
});
