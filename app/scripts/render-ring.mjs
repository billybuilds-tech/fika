// Renders assets/sounds/ring.wav, the ringtone of the fake call. It is our own tune, made from
// sine waves, so the app ships no one else's sound.
// Usage: node scripts/render-ring.mjs
import { mkdirSync, writeFileSync } from 'node:fs';

const RATE = 16_000;
const BAR = 2.2; // seconds: the tune, then a rest, like a phone's ring and pause
const BARS = 7; // about 15 seconds, which is how long the notification rings with the screen off

// [start in seconds, frequency in Hz]: E5 A5 B5 E6, then D6 B5 A5.
const TUNE = [
    [0.0, 659.26],
    [0.13, 880.0],
    [0.26, 987.77],
    [0.39, 1318.51],
    [0.65, 1174.66],
    [0.78, 987.77],
    [0.91, 880.0],
];

const total = Math.round(RATE * BAR * BARS);
const mix = new Float64Array(total);

// A struck bar: the note, plus a quieter partial four times higher that dies away sooner.
function strike(start, freq) {
    const length = Math.round(RATE * 1.2);
    for (let i = 0; i < length; i++) {
        const t = i / RATE;
        const attack = Math.min(1, t / 0.003);
        const body = Math.exp(-t / 0.18) * Math.sin(2 * Math.PI * freq * t);
        const shine = 0.25 * Math.exp(-t / 0.05) * Math.sin(2 * Math.PI * freq * 4 * t);
        // Tails that run past the end wrap round to the start, so the file loops without a click.
        mix[(start + i) % total] += attack * (body + shine);
    }
}

for (let bar = 0; bar < BARS; bar++) {
    for (const [at, freq] of TUNE) strike(Math.round(RATE * (bar * BAR + at)), freq);
}

let peak = 0;
for (const v of mix) peak = Math.max(peak, Math.abs(v));
const gain = 0.8 / peak;

const data = Buffer.alloc(total * 2);
for (let i = 0; i < total; i++) data.writeInt16LE(Math.round(mix[i] * gain * 32767), i * 2);

const header = Buffer.alloc(44);
header.write('RIFF', 0, 'ascii');
header.writeUInt32LE(36 + data.length, 4);
header.write('WAVE', 8, 'ascii');
header.write('fmt ', 12, 'ascii');
header.writeUInt32LE(16, 16); // size of the fmt chunk
header.writeUInt16LE(1, 20); // PCM
header.writeUInt16LE(1, 22); // mono
header.writeUInt32LE(RATE, 24);
header.writeUInt32LE(RATE * 2, 28); // bytes per second
header.writeUInt16LE(2, 32); // bytes per frame
header.writeUInt16LE(16, 34); // bits per sample
header.write('data', 36, 'ascii');
header.writeUInt32LE(data.length, 40);

const folder = new URL('../assets/sounds/', import.meta.url);
mkdirSync(folder, { recursive: true });
writeFileSync(new URL('ring.wav', folder), Buffer.concat([header, data]));
console.log(`ring.wav: ${(total / RATE).toFixed(1)} s, ${Math.round((44 + data.length) / 1024)} KiB`);
