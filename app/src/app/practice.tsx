import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { endPractice } from '../lib/practice';
import { HAS_SERVER } from '../lib/session';
import { loadDuressPin } from '../lib/storage';
import { Button } from '../ui/Button';
import { PracticeBanner } from '../ui/PracticeBanner';
import { Screen, TopBar } from '../ui/Screen';
import { Text } from '../ui/Text';
import { space, useTheme } from '../ui/theme';

// The way into practice. Any run left over from before starts again from nothing.
export default function PracticeStart() {
    const { c } = useTheme();
    const [hasDuress, setHasDuress] = useState(false);

    useFocusEffect(
        useCallback(() => {
            endPractice();
            loadDuressPin().then((d) => setHasDuress(!!d), () => {});
        }, [])
    );

    return (
        <Screen
            bar={<TopBar title="Mazoezi" back />}
            footer={
                <>
                    {HAS_SERVER ? (
                        <Button label="Jaribu safari" variant="outlined" size={64} icon="directions-walk" onPress={() => router.push('/trip?practice=1')} />
                    ) : null}
                    <Button label="Jaribu SOS" tone="alarm" size={64} onPress={() => router.push('/sos?practice=1')} />
                </>
            }
        >
            <PracticeBanner />
            <Text variant="bodyLarge">
                Jaribu SOS au safari ili ujue kila skrini kabla ya siku utakayoihitaji. Zitaonekana kama za kweli, lakini watu wako hawatapata
                chochote.
            </Text>
            <View style={styles.points}>
                <Text variant="bodyMedium" color={c.inkSoft}>
                    Utaombwa PIN yako kumaliza, kama siku halisi. Ukikosea mara nyingi, utasubiri kama kawaida.
                </Text>
                {hasDuress ? (
                    <Text variant="bodyMedium" color={c.inkSoft}>
                        Unaweza pia kujaribu PIN yako ya hatari unapomaliza, uone kitakachotokea.
                    </Text>
                ) : null}
            </View>
        </Screen>
    );
}

const styles = StyleSheet.create({
    points: { gap: space.s },
});
