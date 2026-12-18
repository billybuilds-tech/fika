// Adds an SOS shortcut to Fika's icon on Android: press and hold the icon, then SOS.
//
// The shortcut opens MainActivity with SHORTCUT_URL, which src/app/+native-intent.tsx turns into
// the SOS countdown (rules in src/lib/shortcut.ts, which must hold the same address). No intent
// filter claims that scheme, so a browser or a link in a message cannot open it. Android starts a
// static shortcut with FLAG_ACTIVITY_CLEAR_TASK, so a running app is restarted on the countdown.
//
// Written here rather than taken from a package: it is a few lines of XML, and the app does not
// need shortcuts that change at run time.
const fs = require('node:fs');
const path = require('node:path');
const { AndroidConfig, withAndroidManifest, withDangerousMod, withStringsXml } = require('expo/config-plugins');

const SHORTCUT_URL = 'fika-shortcut://sos';
const XML_NAME = 'fika_shortcuts';
const ICON = 'fika_shortcut_sos';
const LABEL = 'fika_shortcut_sos';

// The icon: a white mark on an alarm-red disc, on the pale red of the app's alarm notes. The
// adaptive version is used from Android 8, the plain one on Android 7.1.
const ALARM = '#D7262E';
const TINT = '#FBE8E8';

function shortcutsXml(pkg) {
    return `<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
    <shortcut
        android:shortcutId="sos"
        android:enabled="true"
        android:icon="@drawable/${ICON}"
        android:shortcutShortLabel="@string/${LABEL}"
        android:shortcutLongLabel="@string/${LABEL}">
        <intent
            android:action="android.intent.action.VIEW"
            android:targetPackage="${pkg}"
            android:targetClass="${pkg}.MainActivity"
            android:data="${SHORTCUT_URL}" />
    </shortcut>
</shortcuts>
`;
}

const plainIcon = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="48dp"
    android:height="48dp"
    android:viewportWidth="48"
    android:viewportHeight="48">
    <path android:fillColor="${TINT}" android:pathData="M24,2a22,22 0 1,1 0,44a22,22 0 1,1 0,-44z" />
    <path android:fillColor="${ALARM}" android:pathData="M24,12a12,12 0 1,1 0,24a12,12 0 1,1 0,-24z" />
    <path android:fillColor="#FFFFFF" android:pathData="M24,16.5c0.83,0 1.5,0.67 1.5,1.5v8c0,0.83 -0.67,1.5 -1.5,1.5s-1.5,-0.67 -1.5,-1.5v-8c0,-0.83 0.67,-1.5 1.5,-1.5z" />
    <path android:fillColor="#FFFFFF" android:pathData="M24,28.5a1.75,1.75 0 1,1 0,3.5a1.75,1.75 0 1,1 0,-3.5z" />
</vector>
`;

// The same drawing at twice the size, centred in the 108 dp adaptive canvas.
const adaptiveForeground = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path android:fillColor="${ALARM}" android:pathData="M54,30a24,24 0 1,1 0,48a24,24 0 1,1 0,-48z" />
    <path android:fillColor="#FFFFFF" android:pathData="M54,39c1.66,0 3,1.34 3,3v16c0,1.66 -1.34,3 -3,3s-3,-1.34 -3,-3v-16c0,-1.66 1.34,-3 3,-3z" />
    <path android:fillColor="#FFFFFF" android:pathData="M54,63a3.5,3.5 0 1,1 0,7a3.5,3.5 0 1,1 0,-7z" />
</vector>
`;

const adaptiveBackground = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path android:fillColor="${TINT}" android:pathData="M0,0h108v108h-108z" />
</vector>
`;

const adaptiveIcon = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/${ICON}_background" />
    <foreground android:drawable="@drawable/${ICON}_foreground" />
</adaptive-icon>
`;

// Paths under android/app/src/main/res and what goes in them.
function resourceFiles(pkg) {
    return {
        [`xml/${XML_NAME}.xml`]: shortcutsXml(pkg),
        [`drawable/${ICON}.xml`]: plainIcon,
        [`drawable/${ICON}_foreground.xml`]: adaptiveForeground,
        [`drawable/${ICON}_background.xml`]: adaptiveBackground,
        [`drawable-anydpi-v26/${ICON}.xml`]: adaptiveIcon,
    };
}

// Points the launcher activity at the shortcuts file. The shortcut names the activity by its full
// class name, so this refuses to build if the activity is not the MainActivity of the package.
function addShortcutsMeta(manifest, pkg) {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
    const name = activity.$['android:name'];
    if (name !== '.MainActivity' && name !== `${pkg}.MainActivity`) {
        throw new Error(`sos-shortcut: the launcher activity is ${name}, but the shortcut opens ${pkg}.MainActivity`);
    }
    const meta = activity['meta-data'] ?? (activity['meta-data'] = []);
    if (!meta.some((item) => item.$['android:name'] === 'android.app.shortcuts')) {
        meta.push({ $: { 'android:name': 'android.app.shortcuts', 'android:resource': `@xml/${XML_NAME}` } });
    }
    return manifest;
}

function withSosShortcut(config) {
    const pkg = config.android?.package;
    if (!pkg) throw new Error('sos-shortcut: set expo.android.package in app.json');

    config = withAndroidManifest(config, (mod) => {
        addShortcutsMeta(mod.modResults, pkg);
        return mod;
    });

    // "SOS" reads the same in Swahili and English, and Android cannot follow the language chosen
    // inside the app anyway.
    config = withStringsXml(config, (mod) => {
        mod.modResults = AndroidConfig.Strings.setStringItem([{ $: { name: LABEL, translatable: 'false' }, _: 'SOS' }], mod.modResults);
        return mod;
    });

    return withDangerousMod(config, [
        'android',
        async (mod) => {
            const res = path.join(mod.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res');
            for (const [file, text] of Object.entries(resourceFiles(pkg))) {
                const target = path.join(res, file);
                await fs.promises.mkdir(path.dirname(target), { recursive: true });
                await fs.promises.writeFile(target, text);
            }
            return mod;
        },
    ]);
}

module.exports = withSosShortcut;
module.exports.SHORTCUT_URL = SHORTCUT_URL;
module.exports.shortcutsXml = shortcutsXml;
module.exports.resourceFiles = resourceFiles;
module.exports.addShortcutsMeta = addShortcutsMeta;
