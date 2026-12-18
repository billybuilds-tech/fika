import { StyleSheet, View } from 'react-native';
import { t } from '../lib/i18n';
import { Button } from './Button';
import { Text } from './Text';
import { radius, space, useTheme } from './theme';

// Marks every practice screen, like a specimen slip: dashed edge, plain words, and the way out.
// note: what would have happened just now on a real day, after she taps something that would
// reach the outside world.
export function PracticeBanner({ note, onLeave }: { note?: string | null; onLeave?: () => void }) {
    const { c } = useTheme();
    const what = t('Hakuna SMS inayotumwa na mahali pako hapatumwi popote.', 'No texts go out and your location is not sent anywhere.');
    return (
        <View style={[styles.box, { backgroundColor: c.raised, borderColor: c.outline }]}>
            <View accessible accessibilityLiveRegion="polite" accessibilityLabel={[`${t('Mazoezi', 'Practice')}. ${what}`, note].filter(Boolean).join(' ')}>
                <Text variant="titleMedium">{t('Mazoezi', 'Practice')}</Text>
                <Text variant="bodyMedium" color={c.inkSoft}>
                    {what}
                </Text>
                {note ? (
                    <Text variant="bodyMedium" style={styles.note}>
                        {note}
                    </Text>
                ) : null}
            </View>
            {onLeave ? <Button label={t('Maliza mazoezi', 'End practice')} variant="text" icon="close" onPress={onLeave} /> : null}
        </View>
    );
}

const styles = StyleSheet.create({
    box: { borderWidth: 1, borderStyle: 'dashed', borderRadius: radius.field, padding: space.m, gap: space.s },
    note: { marginTop: space.s },
});
