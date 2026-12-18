import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { BRAND } from '../lib/brand';
import { EMERGENCY } from '../lib/config';
import { dial } from '../lib/device';
import { t } from '../lib/i18n';
import { readinessLines, type Readiness } from '../lib/slip';
import type { Profile } from '../lib/storage';
import { Button, IconButton } from '../ui/Button';
import { PlannedCallLine } from '../ui/FakeCall';
import { Screen, TopBar } from '../ui/Screen';
import { Slip } from '../ui/Slip';
import { Text } from '../ui/Text';
import { space, useTheme } from '../ui/theme';

export function HomeView({ profile, readiness }: { profile: Profile; readiness: Readiness }) {
    const { c } = useTheme();
    const lines = readinessLines(readiness);
    const broken = lines.some((l) => l.mark === 'failed');
    const n = profile.contacts.length;

    return (
        <Screen
            bar={<TopBar title={BRAND} actions={<IconButton icon="settings" label={t('Mipangilio', 'Settings')} onPress={() => router.push('/settings')} />} />}
            footer={
                <>
                    <Button
                        label={t('Nifuatilie mpaka nifike', 'Watch me until I arrive')}
                        variant="outlined"
                        size={64}
                        icon="directions-walk"
                        disabled={!readiness.server}
                        onPress={() => router.push('/trip')}
                    />
                    <Button
                        label="SOS"
                        note={n === 1 ? t('Inamtumia SMS mtu wako 1', 'Texts your 1 contact') : t(`Inawatumia SMS watu wako ${n}`, `Texts your ${n} contacts`)}
                        tone="alarm"
                        size={96}
                        onPress={() => router.push('/sos')}
                        accessibilityHint={t('Una sekunde 5 za kughairi kabla haijatumwa.', 'You have 5 seconds to cancel before it goes out.')}
                    />
                    <View style={styles.calls}>
                        <View style={styles.call}>
                            <Button label={t(`Piga ${EMERGENCY.police}`, `Call ${EMERGENCY.police}`)} note={t('Polisi', 'Police')} variant="text" icon="call" onPress={() => dial(EMERGENCY.police)} />
                        </View>
                        <View style={styles.call}>
                            <Button label={t(`Piga ${EMERGENCY.helpline}`, `Call ${EMERGENCY.helpline}`)} note={t('Msaada, bure', 'Helpline, free')} variant="text" icon="call" onPress={() => dial(EMERGENCY.helpline)} />
                        </View>
                    </View>
                </>
            }
        >
            <Text variant="headline" accessibilityRole="header">
                {broken ? t('Kuna cha kurekebisha', 'Something needs fixing') : t('Uko tayari', 'You are ready')}
            </Text>
            <Slip lines={lines} />
            {broken ? (
                <Button label={t('Rekebisha kwenye mipangilio', 'Fix it in settings')} variant="tonal" icon="tune" onPress={() => router.push('/settings')} />
            ) : (
                <>
                    <Text variant="bodyMedium" color={c.inkSoft}>
                        {t(
                            'Ukibonyeza SOS, una sekunde 5 za kughairi. Kisha SMS yenye mahali ulipo inafunguliwa tayari kutumwa.',
                            'When you press SOS, you have 5 seconds to cancel. Then a text with where you are opens, ready to send.'
                        )}
                    </Text>
                    <Button label={t('Fanya mazoezi bila kutuma SMS', 'Practise without sending texts')} variant="tonal" icon="school" onPress={() => router.push('/practice')} />
                </>
            )}
            <PlannedCallLine />
            <Button
                label={t('Simu ya uongo', 'Fake call')}
                note={t('Simu yako italia, upate sababu ya kuondoka', 'Your phone rings, so you have a reason to leave')}
                variant="tonal"
                icon="phone-callback"
                onPress={() => router.push('/fake-call')}
            />
        </Screen>
    );
}

const styles = StyleSheet.create({
    calls: { flexDirection: 'row', gap: space.s },
    call: { flex: 1 },
});
