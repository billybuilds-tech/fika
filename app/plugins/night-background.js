// The window colour behind Fika's screens in dark mode. expo-system-ui writes it from app.json's
// backgroundColor for light mode only, so without this a start in dark mode shows the light slip
// until the first screen draws. src/app/_layout.tsx keeps the colour in step after that, because
// Android does not restart Fika when the phone switches between light and dark.
const { AndroidConfig, withAndroidColorsNight } = require('expo/config-plugins');

// The same resource name expo-system-ui gives the light colour.
const NAME = 'activityBackground';

function setNightBackground(colors, color) {
    return AndroidConfig.Colors.assignColorValue(colors, { name: NAME, value: color });
}

function withNightBackground(config, options) {
    const color = options?.color;
    if (!/^#[0-9A-Fa-f]{6}$/.test(color ?? '')) throw new Error('night-background: give a colour such as #141821');
    return withAndroidColorsNight(config, (mod) => {
        mod.modResults = setNightBackground(mod.modResults, color);
        return mod;
    });
}

module.exports = withNightBackground;
module.exports.setNightBackground = setNightBackground;
