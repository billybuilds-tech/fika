import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { locationAccess } from '../lib/device';
import { explain, type Problem } from '../lib/errors';
import { clock } from '../lib/messages';
import { startPracticeTrip } from '../lib/practice';
import { startTrip } from '../lib/session';
import { duration } from '../lib/slip';
import { loadActive, loadProfile } from '../lib/storage';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { PracticeBanner } from '../ui/PracticeBanner';
import { Screen, TopBar } from '../ui/Screen';
import { Text } from '../ui/Text';
import { radius, space, useTheme } from '../ui/theme';
import { useNow } from '../ui/useNow';

const CHOICES = [15, 30, 45, 60, 90, 120, 180, 240];

export default function Trip() {
    const { c } = useTheme();
    const practice = useLocalSearchParams<{ practice?: string }>().practice === '1';
    const now = useNow(15_000);
    const [minutes, setMinutes] = useState(30);
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<Problem | null>(null);

    async function start() {
        if (practice) {
            startPracticeTrip(minutes);
            router.replace('/practice-run');
            return;
        }
        setBusy(true);
        setProblem(null);
        try {
            const profile = await loadProfile();
            if (!profile || profile.contacts.length === 0) {
                setProblem({ title: 'Hakuna watu wa dharura', body: 'Waongeze kwenye mipangilio kwanza.' });
                return;
            }
            if (await loadActive()) {
                router.back();
                return;
            }
            await startTrip(profile, minutes);
            router.back();
        } catch (error) {
            const p = explain(error);
            setProblem(
                p.title === 'Hakuna mtandao'
                    ? { title: 'Hakuna mtandao', body: 'Safari inahitaji mtandao mwanzoni, ili huduma iweze kuwatumia watu wako SMS muda ukiisha. Jaribu tena, au tumia SOS ukihitaji msaada sasa.' }
                    : p
            );
        } finally {
            setBusy(false);
        }
    }

    return (
        <Screen
            bar={<TopBar title="Nifuatilie mpaka nifike" back />}
            footer={<Button label="Anza safari" size={64} icon="directions-walk" busy={busy} onPress={start} />}
        >
            {practice ? <PracticeBanner /> : null}
            <Text variant="bodyLarge" color={c.inkSoft}>
                Chagua muda unaohitaji kufika. Usipothibitisha kwamba umefika, watu wako watatumiwa SMS yenye link ya kuona ulipo.
            </Text>

            <View style={styles.grid} accessibilityRole="radiogroup">
                {CHOICES.map((m) => {
                    const on = m === minutes;
                    return (
                        <View key={m} style={[styles.chip, { borderColor: on ? c.ink : c.outline, backgroundColor: on ? c.ink : 'transparent' }]}>
                            <Pressable
                                onPress={() => setMinutes(m)}
                                android_ripple={{ color: on ? c.rippleOnFill : c.ripple }}
                                accessibilityRole="radio"
                                accessibilityState={{ checked: on }}
                                style={styles.chipPress}
                            >
                                <Text variant="labelLarge" color={on ? c.ground : c.ink}>
                                    {duration(m)}
                                </Text>
                            </Pressable>
                        </View>
                    );
                })}
            </View>

            <View style={[styles.when, { borderColor: c.rule }]} accessible accessibilityLabel={`Utathibitisha kufika kabla ya saa ${clock(now + minutes * 60_000)}`}>
                <Text variant="bodyMedium" color={c.inkSoft}>
                    Utathibitisha kufika kabla ya saa
                </Text>
                <Text variant="headline" tabular>
                    {clock(now + minutes * 60_000)}
                </Text>
            </View>

            {problem ? <Notice title={problem.title} body={problem.body} /> : null}

            {practice ? null : <LocationHint />}
        </Screen>
    );
}

// Says plainly when locations will only go out while the app is open.
function LocationHint() {
    const { c } = useTheme();
    const [access, setAccess] = useState<string | null>(null);
    useEffect(() => {
        locationAccess().then(setAccess, () => {});
    }, []);
    if (access === null || access === 'always') return null;
    return (
        <Text variant="bodyMedium" color={c.inkSoft}>
            {access === 'denied'
                ? 'Mahali hapajaruhusiwa, kwa hiyo link haitaonyesha ulipo. SMS bado zitatumwa muda ukiisha.'
                : 'Mahali pataonekana app ikiwa wazi tu. Ruhusu mahali muda wote kwenye mipangilio ili kuendelea hata skrini ikizimwa.'}
        </Text>
    );
}

const styles = StyleSheet.create({
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
    chip: { flexBasis: '47%', flexGrow: 1, borderWidth: 1, borderRadius: radius.field, overflow: 'hidden' },
    chipPress: { minHeight: 56, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.m },
    when: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: space.m },
});
