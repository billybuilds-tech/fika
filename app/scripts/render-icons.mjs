// Renders the app's PNG icons from assets/source/mark.svg with headless Chrome.
// Usage: node scripts/render-icons.mjs <folder that holds the playwright package> [file ...]
// With file names, only those are drawn again.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const [playwrightDir, ...only] = process.argv.slice(2);
if (!playwrightDir) throw new Error('Pass the folder that holds the playwright package.');
const { chromium } = createRequire(join(playwrightDir, 'package.json'))('playwright');

const SLIP = '#FBFBF9';
// The file opens with a comment about the mark; only the <svg> element after it is drawn.
const source = readFileSync(new URL('../assets/source/mark.svg', import.meta.url), 'utf8');
const mark = source.slice(source.indexOf('<svg'));

// scale: how much of the canvas the mark fills; green and ink: its two colours (both white for
// the monochrome icon Android tints itself); ground: null for transparent.
const icons = [
    { file: 'icon.png', size: 1024, scale: 1.1, green: '#0F7B4B', ink: '#141821', ground: SLIP },
    { file: 'android-icon-foreground.png', size: 1024, scale: 0.8, green: '#0F7B4B', ink: '#141821', ground: null },
    { file: 'android-icon-monochrome.png', size: 1024, scale: 0.8, green: '#FFFFFF', ink: '#FFFFFF', ground: null },
    { file: 'favicon.png', size: 48, scale: 1.6, green: '#0F7B4B', ink: '#141821', ground: SLIP },
    // The splash screen, on the slip in light mode and on the ink ground in dark mode, so the dark
    // one takes the dark theme's ink and green (src/ui/theme.ts).
    { file: 'splash-icon.png', size: 1024, scale: 0.8, green: '#0F7B4B', ink: '#141821', ground: null },
    { file: 'splash-icon-dark.png', size: 1024, scale: 0.8, green: '#4CC38A', ink: '#EEEEE9', ground: null },
];
for (const file of only) {
    if (!icons.some((icon) => icon.file === file)) throw new Error(`No icon called ${file}`);
}

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
try {
    for (const icon of icons.filter((icon) => only.length === 0 || only.includes(icon.file))) {
        const page = await browser.newPage({ viewport: { width: icon.size, height: icon.size }, deviceScaleFactor: 1 });
        const svg = mark.replaceAll('#0F7B4B', icon.green).replaceAll('#141821', icon.ink);
        await page.setContent(`<!doctype html><html><body style="margin:0;background:${icon.ground ?? 'transparent'}">
<div style="width:${icon.size}px;height:${icon.size}px;transform:scale(${icon.scale})">${svg.replace('<svg ', `<svg width="${icon.size}" height="${icon.size}" `)}</div>
</body></html>`);
        const png = await page.screenshot({ omitBackground: icon.ground === null, clip: { x: 0, y: 0, width: icon.size, height: icon.size } });
        writeFileSync(new URL(`../assets/${icon.file}`, import.meta.url), png);
        await page.close();
        console.log(`${icon.file} ${icon.size}x${icon.size}`);
    }
} finally {
    await browser.close();
}
