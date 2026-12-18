import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import * as SMS from 'expo-sms';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { type Place, sosMessage } from '../lib/messages';
import { practice as practiceRun, startPracticeSos } from '../lib/practice';
import { HAS_SERVER, linkFor, noteSms, quickPlace, startSos } from '../lib/session';
import { type Active, loadProfile } from '../lib/storage';
import { Button } from '../ui/Button';
import { PracticeBanner } from '../ui/PracticeBanner';
import { Screen, TopBar } from '../ui/Screen';
import { Text } from '../ui/Text';
import { space, useTheme } from '../ui/theme';

const SECONDS = 5;

// Five seconds to take it back, then the SOS starts and the SMS app opens with the message.
export default function Sos() {
    const { c } = useTheme();
    const practice = useLocalSearchParams<{ practice?: string }>().practice === '1';
    const [left, setLeft] = useState(SECONDS);
    const [sending, setSending] = useState(false);
    const [people, setPeople] = useState<number | null>(null);
    const fired = useRef(false);
    // The first fix is looked for during the countdown, so the message can carry it.
    const place = useRef<Promise<Place | null>>(Promise.resolve(null));

    useEffect(() => {
        if (!practice) place.current = quickPlace();
        loadProfile().then((p) => setPeople(p?.contacts.length ?? 0), () => {});
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        const timer = setInterval(() => setLeft((n) => n - 1), 1000);
        return () => clearInterval(timer);
    }, []);

    useEffect(() => {
        if (left > 0) {
            if (left < SECONDS) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
            return;
        }
        fire();
        // fire() is guarded by a ref and only ever runs once.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [left]);

    async function fire() {
        if (fired.current) return;
        fired.current = true;
        if (practice) {
            // From a practice trip, the trip is raised and its live screen is the one below.
            const raising = practiceRun()?.kind === 'trip';
            startPracticeSos();
            if (raising) router.back();
            else router.replace('/practice-run');
            return;
        }
        setSending(true);
        let active: Active | null = null;
        try {
            active = await startSos();
        } catch {
            // Storage failed. The text message below still goes out, without a live link.
        }
        try {
            const profile = await loadProfile();
            if (profile && (await SMS.isAvailableAsync())) {
                const phones = profile.contacts.map((p) => p.phone);
                await SMS.sendSMSAsync(phones, sosMessage(profile.name, active ? linkFor(active) : null, await place.current));
                if (active) await noteSms(active.secrets.writeToken, phones.length);
            }
        } catch {
            // The live screen shows the SMS as not sent, with a button to try again.
        }
        router.replace('/');
    }

    const who = people === null ? '' : people === 1 ? 'mtu wako 1' : `watu wako ${people}`;

    return (
        <Screen
            scroll={false}
            bar={<TopBar title="SOS" titleColor={c.alarm} back={sending ? undefined : true} />}
            footer={
                <>
                    <Button label="Tuma sasa" tone="alarm" size={64} busy={sending} onPress={() => setLeft(0)} />
                    <Button label="Ghairi" variant="outlined" size={64} icon="close" disabled={sending} onPress={() => router.back()} />
                </>
            }
        >
            {practice ? <PracticeBanner /> : null}
            <View style={styles.center}>
                {sending ? (
                    <Text variant="headline" color={c.alarm} accessibilityLiveRegion="assertive">
                        Inafungua SMS…
                    </Text>
                ) : (
                    <>
                        <Text variant="titleLarge">SOS itaanza baada ya</Text>
                        <Text
                            variant="display"
                            color={c.alarm}
                            tabular
                            style={styles.count}
                            accessibilityLiveRegion="assertive"
                            accessibilityLabel={`Sekunde ${Math.max(left, 0)}`}
                        >
                            {Math.max(left, 0)}
                        </Text>
                    </>
                )}
                <Text variant="bodyLarge" color={c.inkSoft} style={styles.what}>
                    {`SMS ya SOS yenye mahali ulipo itafunguliwa kwa ${who || 'watu wako'}. Bonyeza Tuma kwenye app ya SMS.${HAS_SERVER ? ' Fika nayo itawatumia SMS simu ikipata mtandao.' : ''} Mahali pako pataendelea kutumwa mpaka useme uko salama.`}
                </Text>
            </View>
        </Screen>
    );
}

const styles = StyleSheet.create({
    center: { flex: 1, justifyContent: 'center', gap: space.m },
    count: { fontSize: 112, lineHeight: 120 },
    what: { maxWidth: 480 },
});
