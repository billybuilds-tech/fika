import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing, Modal, Pressable, StyleSheet, Vibration, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cancelCall, hangUp, RING_FOR, ringIfDue, type Ringing, useFakeCall } from '../lib/fakecall';
import { t } from '../lib/i18n';
import { Button, type IconName } from './Button';
import { Text } from './Text';
import { space, useTheme } from './theme';
import { useNow } from './useNow';

const RING = require('../../assets/sounds/ring.wav');

// The call screen looks like a phone's own, not like Fika: someone glancing at it should see a
// call. Fixed colours, the same in light and dark mode, as a phone's call screen is.
const CALL = {
    ground: '#101317',
    ink: '#FFFFFF',
    soft: '#B9BEC8',
    avatar: '#2A3140',
    answer: '#1F9D55',
    decline: '#D7262E',
};

export const minutesAndSeconds = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

// Mounted once, at the root: watches the clock for a planned call and shows it when it rings.
export function FakeCallHost() {
    const { planned, ringing } = useFakeCall();

    useEffect(() => {
        if (!planned) return;
        const check = () => {
            ringIfDue(Date.now(), AppState.currentState === 'active').catch(() => {});
        };
        const timer = setTimeout(check, Math.max(0, planned.at - Date.now()) + 50);
        const sub = AppState.addEventListener('change', (next) => {
            if (next === 'active') check();
        });
        check();
        return () => {
            clearTimeout(timer);
            sub.remove();
        };
    }, [planned]);

    return ringing ? <CallScreen call={ringing} /> : null;
}

function CallScreen({ call }: { call: Ringing }) {
    const insets = useSafeAreaInsets();
    const [answeredAt, setAnsweredAt] = useState<number | null>(null);
    const now = useNow(1000, answeredAt !== null);
    const player = useAudioPlayer(call.sound ? RING : null);
    const pulse = useRef(new Animated.Value(0)).current;
    const ringing = answeredAt === null;

    useEffect(() => {
        if (!ringing) return;
        // Set when she answers or hangs up, so a promise that settles afterwards starts nothing.
        let over = false;
        AccessibilityInfo.announceForAccessibility(t(`Simu inaingia kutoka kwa ${call.name}`, `Incoming call from ${call.name}`));
        Vibration.vibrate([0, 1000, 1000], true);
        if (call.sound) {
            // Pauses her music the way a real call would.
            setAudioModeAsync({ interruptionMode: 'doNotMix', shouldPlayInBackground: false })
                .catch(() => {})
                .then(() => {
                    if (over) return;
                    player.loop = true;
                    player.play();
                })
                .catch(() => {});
        }
        let loop: Animated.CompositeAnimation | null = null;
        AccessibilityInfo.isReduceMotionEnabled().then(
            (reduce) => {
                if (reduce || over) return;
                loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1400, easing: Easing.out(Easing.quad), useNativeDriver: true }));
                loop.start();
            },
            () => {}
        );
        const missed = setTimeout(hangUp, RING_FOR);
        // Leaving Fika while it rings declines the call. Timers stop in the background, so the
        // vibration would otherwise go on in her pocket with nothing on the screen.
        const sub = AppState.addEventListener('change', (next) => {
            if (next === 'background') hangUp();
        });
        return () => {
            over = true;
            sub.remove();
            clearTimeout(missed);
            Vibration.cancel();
            loop?.stop();
            try {
                // On hanging up, the hook has already released the player, which stops it anyway.
                if (call.sound) player.pause();
            } catch {
                // Released: nothing is playing.
            }
        };
    }, [ringing, call, player, pulse]);

    const seconds = answeredAt === null ? 0 : Math.max(0, Math.floor((now - answeredAt) / 1000));
    const initial = call.name.charAt(0).toLocaleUpperCase();

    return (
        <Modal visible animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={hangUp}>
            <StatusBar style="light" />
            <View style={[styles.root, { paddingTop: insets.top + space.xxl, paddingBottom: insets.bottom + space.xxl }]}>
                <View style={styles.who} accessible accessibilityRole="header">
                    <Text variant="bodyLarge" color={CALL.soft}>
                        {ringing ? t('Simu inaingia', 'Incoming call') : minutesAndSeconds(seconds)}
                    </Text>
                    <Text variant="display" color={CALL.ink} numberOfLines={2} adjustsFontSizeToFit style={styles.name}>
                        {call.name}
                    </Text>
                </View>

                <View style={styles.middle} importantForAccessibility="no-hide-descendants">
                    {ringing ? (
                        <Animated.View
                            style={[
                                styles.halo,
                                {
                                    opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] }),
                                    transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] }) }],
                                },
                            ]}
                        />
                    ) : null}
                    <View style={styles.avatar}>
                        <Text variant="display" color={CALL.ink}>
                            {initial}
                        </Text>
                    </View>
                </View>

                <View style={styles.buttons}>
                    {ringing ? (
                        <>
                            <RoundButton
                                icon="call-end"
                                color={CALL.decline}
                                label={t('Kataa', 'Decline')}
                                spoken={t(`Kataa simu ya ${call.name}`, `Decline the call from ${call.name}`)}
                                onPress={hangUp}
                            />
                            <RoundButton
                                icon="call"
                                color={CALL.answer}
                                label={t('Pokea', 'Answer')}
                                spoken={t(`Pokea simu ya ${call.name}`, `Answer the call from ${call.name}`)}
                                onPress={() => setAnsweredAt(Date.now())}
                            />
                        </>
                    ) : (
                        <RoundButton icon="call-end" color={CALL.decline} label={t('Kata simu', 'End call')} spoken={t('Kata simu', 'End call')} onPress={hangUp} />
                    )}
                </View>
            </View>
        </Modal>
    );
}

function RoundButton({ icon, color, label, spoken, onPress }: { icon: IconName; color: string; label: string; spoken: string; onPress: () => void }) {
    return (
        <View style={styles.roundWrap}>
            <View style={[styles.round, { backgroundColor: color }]}>
                <Pressable
                    onPress={onPress}
                    android_ripple={{ color: 'rgba(255, 255, 255, 0.24)' }}
                    accessibilityRole="button"
                    accessibilityLabel={spoken}
                    style={styles.roundPress}
                >
                    <MaterialIcons name={icon} size={32} color={CALL.ink} />
                </Pressable>
            </View>
            <Text variant="labelLarge" color={CALL.ink} importantForAccessibility="no">
                {label}
            </Text>
        </View>
    );
}

// On the home and trip screens while a call is planned: who, how long until it rings, and a
// way to call it off. Worded as a plain call, for anyone who glances at the screen.
export function PlannedCallLine() {
    const { planned } = useFakeCall();
    if (!planned) return null;
    return <Countdown name={planned.name} at={planned.at} />;
}

function Countdown({ name, at }: { name: string; at: number }) {
    const { c } = useTheme();
    const now = useNow(1000);
    const left = minutesAndSeconds(Math.max(0, Math.ceil((at - now) / 1000)));
    return (
        <View style={[styles.planned, { borderColor: c.rule }]}>
            <MaterialIcons name="phone-callback" size={24} color={c.inkSoft} importantForAccessibility="no" />
            <Text variant="bodyMedium" color={c.ink} style={styles.plannedText}>
                {t(`Simu kutoka kwa ${name} baada ya ${left}`, `Call from ${name} in ${left}`)}
            </Text>
            <Button label={t('Ghairi', 'Cancel')} variant="text" onPress={() => cancelCall().catch(() => {})} />
        </View>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1, backgroundColor: CALL.ground, paddingHorizontal: space.l, justifyContent: 'space-between' },
    who: { alignItems: 'center', gap: space.s },
    name: { textAlign: 'center' },
    middle: { alignItems: 'center', justifyContent: 'center' },
    halo: { position: 'absolute', width: 128, height: 128, borderRadius: 64, backgroundColor: CALL.ink },
    avatar: { width: 128, height: 128, borderRadius: 64, backgroundColor: CALL.avatar, alignItems: 'center', justifyContent: 'center' },
    buttons: { flexDirection: 'row', justifyContent: 'space-around' },
    roundWrap: { alignItems: 'center', gap: space.s },
    round: { width: 72, height: 72, borderRadius: 36, overflow: 'hidden' },
    roundPress: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    planned: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.m,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderBottomWidth: StyleSheet.hairlineWidth,
        paddingLeft: space.s,
    },
    plannedText: { flex: 1 },
});
