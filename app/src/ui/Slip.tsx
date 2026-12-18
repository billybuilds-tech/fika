import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import { t } from '../lib/i18n';
import { clock } from '../lib/messages';
import type { Line, Mark as MarkKind } from '../lib/slip';
import { Text } from './Text';
import { space, useTheme } from './theme';

// The printed marks: hollow while waiting, filled when done, struck through in red when it
// failed, and one blue mark that breathes while the location is going out.

const say = (mark: MarkKind) =>
    ({
        pending: t('Inasubiri', 'Waiting'),
        done: t('Imekamilika', 'Done'),
        live: t('Inaendelea sasa', 'Going on now'),
        failed: t('Tatizo', 'Problem'),
    })[mark];

function useReduceMotion() {
    const [reduce, setReduce] = useState(false);
    useEffect(() => {
        AccessibilityInfo.isReduceMotionEnabled().then(setReduce, () => {});
        const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
        return () => sub.remove();
    }, []);
    return reduce;
}

function Breath({ color }: { color: string }) {
    const reduce = useReduceMotion();
    const t = useRef(new Animated.Value(0)).current;
    useEffect(() => {
        if (reduce) return;
        const loop = Animated.loop(
            Animated.timing(t, { toValue: 1, duration: 2000, easing: Easing.out(Easing.exp), useNativeDriver: true })
        );
        loop.start();
        return () => loop.stop();
    }, [reduce, t]);
    if (reduce) return <View style={[styles.ring, { borderColor: color, opacity: 0.5 }]} />;
    return (
        <Animated.View
            style={[
                styles.ring,
                {
                    borderColor: color,
                    opacity: t.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }),
                    transform: [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1.4] }) }],
                },
            ]}
        />
    );
}

export function Mark({ kind }: { kind: MarkKind }) {
    const { c } = useTheme();
    return (
        <View style={styles.markBox} importantForAccessibility="no-hide-descendants">
            {kind === 'live' ? <Breath color={c.live} /> : null}
            <View
                style={[
                    styles.dot,
                    kind === 'pending' && { borderWidth: 2, borderColor: c.inkSoft },
                    kind === 'done' && { backgroundColor: c.stamp },
                    kind === 'live' && { backgroundColor: c.live },
                    kind === 'failed' && { borderWidth: 2, borderColor: c.alarm },
                ]}
            />
            {kind === 'failed' ? <View style={[styles.strike, { backgroundColor: c.alarm }]} /> : null}
        </View>
    );
}

export function SlipLine({ line }: { line: Line }) {
    const { c } = useTheme();
    const failed = line.mark === 'failed';
    const time = line.time === null ? null : clock(line.time);
    const spoken = [say(line.mark), line.text, line.detail, time && t(`saa ${time}`, `at ${time}`)].filter(Boolean).join('. ');
    return (
        <View
            style={[styles.line, { borderTopColor: c.rule }]}
            accessible
            accessibilityLabel={spoken}
        >
            <Mark kind={line.mark} />
            <View style={styles.words}>
                <Text variant="bodyLarge" color={failed ? c.alarm : c.ink}>
                    {line.text}
                </Text>
                {line.detail ? (
                    <Text variant="bodyMedium" color={c.inkSoft}>
                        {line.detail}
                    </Text>
                ) : null}
            </View>
            {time ? (
                <Text variant="bodyMedium" color={c.inkSoft} tabular style={styles.time}>
                    {time}
                </Text>
            ) : null}
        </View>
    );
}

export function Slip({ lines }: { lines: Line[] }) {
    const { c } = useTheme();
    return (
        <View style={[styles.slip, { borderBottomColor: c.rule }]}>
            {lines.map((line) => (
                <SlipLine key={line.key} line={line} />
            ))}
        </View>
    );
}

const MARK = 16;

const styles = StyleSheet.create({
    slip: { borderBottomWidth: StyleSheet.hairlineWidth },
    line: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: space.m,
        paddingVertical: space.m,
        borderTopWidth: StyleSheet.hairlineWidth,
    },
    markBox: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
    dot: { width: MARK, height: MARK, borderRadius: MARK / 2 },
    ring: { position: 'absolute', width: 24, height: 24, borderRadius: 12, borderWidth: 2 },
    strike: { position: 'absolute', width: 20, height: 2, transform: [{ rotate: '-45deg' }] },
    words: { flex: 1, gap: 0 },
    time: { minWidth: 48, textAlign: 'right', paddingTop: 2 },
});
