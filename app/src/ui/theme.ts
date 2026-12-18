import { useColorScheme, type TextStyle } from 'react-native';

// The slip world: a white slip and ink in light, ink ground and slip-white type in dark.
// Green means confirmed or safe, red means SOS or failed, and blue means one thing only:
// your location is being shared right now. Every text pair here is at least 4.5:1.

export interface Palette {
    ground: string;
    raised: string;
    ink: string;
    inkSoft: string;
    rule: string;
    outline: string;
    stamp: string;
    stampFill: string;
    onStamp: string;
    alarm: string;
    alarmFill: string;
    onAlarm: string;
    alarmTint: string;
    onAlarmTint: string;
    live: string;
    ripple: string;
    rippleOnFill: string;
}

const light: Palette = {
    ground: '#FBFBF9',
    raised: '#F0F0EB',
    ink: '#141821',
    inkSoft: '#4B5263',
    rule: '#DCDDD7',
    outline: '#767C88',
    stamp: '#0F7B4B',
    stampFill: '#0F7B4B',
    onStamp: '#FFFFFF',
    alarm: '#D7262E',
    alarmFill: '#D7262E',
    onAlarm: '#FFFFFF',
    alarmTint: '#FBE8E8',
    onAlarmTint: '#8C1219',
    live: '#1F5EFF',
    ripple: 'rgba(20, 24, 33, 0.12)',
    rippleOnFill: 'rgba(255, 255, 255, 0.24)',
};

const dark: Palette = {
    ground: '#141821',
    raised: '#1E2330',
    ink: '#EEEEE9',
    inkSoft: '#A6ABB7',
    rule: '#2C3240',
    outline: '#8A909C',
    stamp: '#4CC38A',
    stampFill: '#0F7B4B',
    onStamp: '#FFFFFF',
    alarm: '#FF6B6B',
    alarmFill: '#D7262E',
    onAlarm: '#FFFFFF',
    alarmTint: '#3A1C22',
    onAlarmTint: '#FFB8B8',
    live: '#7FA2FF',
    ripple: 'rgba(238, 238, 233, 0.16)',
    rippleOnFill: 'rgba(255, 255, 255, 0.24)',
};

export type Tone = 'ink' | 'stamp' | 'alarm';

// Material's type roles. Hierarchy comes from size; weight only ever steps from 400 to 500.
export const type = {
    display: { fontSize: 56, lineHeight: 64, fontWeight: '400', letterSpacing: -0.25 },
    headline: { fontSize: 28, lineHeight: 36, fontWeight: '400' },
    titleLarge: { fontSize: 22, lineHeight: 28, fontWeight: '400' },
    titleMedium: { fontSize: 16, lineHeight: 24, fontWeight: '500', letterSpacing: 0.15 },
    bodyLarge: { fontSize: 16, lineHeight: 24, fontWeight: '400', letterSpacing: 0.5 },
    bodyMedium: { fontSize: 14, lineHeight: 20, fontWeight: '400', letterSpacing: 0.25 },
    labelLarge: { fontSize: 14, lineHeight: 20, fontWeight: '500', letterSpacing: 0.1 },
} satisfies Record<string, TextStyle>;

export type Role = keyof typeof type;

// Whole 8 dp cells.
export const cell = 8;
export const space = { s: cell, m: cell * 2, l: cell * 3, xl: cell * 4, xxl: cell * 6 };
export const radius = { field: 8, button: 12 };

// Exported for the test that keeps app.json's splash and window colours the same as these.
export const palettes = { light, dark };

export function useTheme() {
    const dark_ = useColorScheme() === 'dark';
    return { c: dark_ ? dark : light, dark: dark_ };
}

export function toneColor(c: Palette, tone: Tone) {
    return tone === 'stamp' ? c.stamp : tone === 'alarm' ? c.alarm : c.ink;
}
