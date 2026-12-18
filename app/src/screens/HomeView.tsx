import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { BRAND } from '../lib/brand';
import { EMERGENCY } from '../lib/config';
import { dial } from '../lib/device';
import { readinessLines, type Readiness } from '../lib/slip';
import type { Profile } from '../lib/storage';
import { Button, IconButton } from '../ui/Button';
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
            bar={<TopBar title={BRAND} actions={<IconButton icon="settings" label="Mipangilio" onPress={() => router.push('/settings')} />} />}
            footer={
                <>
                    <Button
                        label="Nifuatilie mpaka nifike"
                        variant="outlined"
                        size={64}
                        icon="directions-walk"
                        disabled={!readiness.server}
                        onPress={() => router.push('/trip')}
                    />
                    <Button
                        label="SOS"
                        note={n === 1 ? 'Inamtumia SMS mtu wako 1' : `Inawatumia SMS watu wako ${n}`}
                        tone="alarm"
                        size={96}
                        onPress={() => router.push('/sos')}
                        accessibilityHint="Una sekunde 5 za kughairi kabla haijatumwa."
                    />
                    <View style={styles.calls}>
                        <View style={styles.call}>
                            <Button label={`Piga ${EMERGENCY.police}`} note="Polisi" variant="text" icon="call" onPress={() => dial(EMERGENCY.police)} />
                        </View>
                        <View style={styles.call}>
                            <Button label={`Piga ${EMERGENCY.helpline}`} note="Msaada, bure" variant="text" icon="call" onPress={() => dial(EMERGENCY.helpline)} />
                        </View>
                    </View>
                </>
            }
        >
            <Text variant="headline" accessibilityRole="header">
                {broken ? 'Kuna cha kurekebisha' : 'Uko tayari'}
            </Text>
            <Slip lines={lines} />
            {broken ? (
                <Button label="Rekebisha kwenye mipangilio" variant="tonal" icon="tune" onPress={() => router.push('/settings')} />
            ) : (
                <>
                    <Text variant="bodyMedium" color={c.inkSoft}>
                        Ukibonyeza SOS, una sekunde 5 za kughairi. Kisha SMS yenye mahali ulipo inafunguliwa tayari kutumwa.
                    </Text>
                    <Button label="Fanya mazoezi bila kutuma SMS" variant="tonal" icon="school" onPress={() => router.push('/practice')} />
                </>
            )}
        </Screen>
    );
}

const styles = StyleSheet.create({
    calls: { flexDirection: 'row', gap: space.s },
    call: { flex: 1 },
});
