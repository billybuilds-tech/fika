import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { t, useLang } from '../lib/i18n';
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
    useLang();
    const [hasDuress, setHasDuress] = useState(false);

    useFocusEffect(
        useCallback(() => {
            endPractice();
            loadDuressPin().then((d) => setHasDuress(!!d), () => {});
        }, [])
    );

    return (
        <Screen
            bar={<TopBar title={t('Mazoezi', 'Practice')} back />}
            footer={
                <>
                    {HAS_SERVER ? (
                        <Button label={t('Jaribu safari', 'Try a trip')} variant="outlined" size={64} icon="directions-walk" onPress={() => router.push('/trip?practice=1')} />
                    ) : null}
                    <Button label={t('Jaribu SOS', 'Try SOS')} tone="alarm" size={64} onPress={() => router.push('/sos?practice=1')} />
                </>
            }
        >
            <PracticeBanner />
            <Text variant="bodyLarge">
                {t(
                    'Jaribu SOS au safari ili ujue kila skrini kabla ya siku utakayoihitaji. Zitaonekana kama za kweli, lakini watu wako hawatapata chochote.',
                    'Try an SOS or a trip so you know every screen before the day you need it. They look real, but your contacts get nothing.'
                )}
            </Text>
            <View style={styles.points}>
                <Text variant="bodyMedium" color={c.inkSoft}>
                    {t(
                        'Utaombwa PIN yako kumaliza, kama siku halisi. Ukikosea mara nyingi, utasubiri kama kawaida.',
                        'You will be asked for your PIN to finish, as on a real day. After too many wrong tries, you wait as usual.'
                    )}
                </Text>
                {hasDuress ? (
                    <Text variant="bodyMedium" color={c.inkSoft}>
                        {t(
                            'Unaweza pia kujaribu PIN yako ya hatari unapomaliza, uone kitakachotokea.',
                            'You can also try your duress PIN when you finish, to see what would happen.'
                        )}
                    </Text>
                ) : null}
            </View>
        </Screen>
    );
}

const styles = StyleSheet.create({
    points: { gap: space.s },
});
