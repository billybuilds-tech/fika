import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ApiError } from '../lib/api';
import { locationAccess } from '../lib/device';
import { explain, type Problem } from '../lib/errors';
import { t, useLang } from '../lib/i18n';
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
    useLang();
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
                setProblem({ title: t('Hakuna watu wa dharura', 'No emergency contacts'), body: t('Waongeze kwenye mipangilio kwanza.', 'Add them in settings first.') });
                return;
            }
            if (await loadActive()) {
                router.back();
                return;
            }
            await startTrip(profile, minutes);
            router.back();
        } catch (error) {
            // A build with no server fails with status 0 too, and explain() says so.
            const offline = error instanceof ApiError && error.status === 0 && error.code !== 'no_server';
            setProblem(
                offline
                    ? {
                          title: t('Hakuna mtandao', 'No connection'),
                          body: t(
                              'Safari inahitaji mtandao mwanzoni, ili huduma iweze kuwatumia watu wako SMS muda ukiisha. Jaribu tena, au tumia SOS ukihitaji msaada sasa.',
                              'A trip needs a connection at the start, so the service can text your contacts when time runs out. Try again, or use SOS if you need help now.'
                          ),
                      }
                    : explain(error)
            );
        } finally {
            setBusy(false);
        }
    }

    const confirmBy = t('Utathibitisha kufika kabla ya saa', 'You will confirm you arrived before');

    return (
        <Screen
            bar={<TopBar title={t('Nifuatilie mpaka nifike', 'Watch me until I arrive')} back />}
            footer={<Button label={t('Anza safari', 'Start trip')} size={64} icon="directions-walk" busy={busy} onPress={start} />}
        >
            {practice ? <PracticeBanner /> : null}
            <Text variant="bodyLarge" color={c.inkSoft}>
                {t(
                    'Chagua muda unaohitaji kufika. Usipothibitisha kwamba umefika, watu wako watatumiwa SMS yenye link ya kuona ulipo.',
                    'Choose how long you need to get there. If you do not confirm you arrived, your contacts get a text with a link that shows where you are.'
                )}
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

            <View style={[styles.when, { borderColor: c.rule }]} accessible accessibilityLabel={`${confirmBy} ${clock(now + minutes * 60_000)}`}>
                <Text variant="bodyMedium" color={c.inkSoft}>
                    {confirmBy}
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
                ? t(
                      'Mahali hapajaruhusiwa, kwa hiyo link haitaonyesha ulipo. SMS bado zitatumwa muda ukiisha.',
                      'Location is not allowed, so the link will not show where you are. The texts still go out when time runs out.'
                  )
                : t(
                      'Mahali pataonekana app ikiwa wazi tu. Ruhusu mahali muda wote kwenye mipangilio ili kuendelea hata skrini ikizimwa.',
                      'Your location shows only while the app is open. Allow location all the time in settings so it keeps going when the screen is off.'
                  )}
        </Text>
    );
}

const styles = StyleSheet.create({
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
    chip: { flexBasis: '47%', flexGrow: 1, borderWidth: 1, borderRadius: radius.field, overflow: 'hidden' },
    chipPress: { minHeight: 56, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.m },
    when: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: space.m },
});
