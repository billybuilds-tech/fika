import { StyleSheet, View } from 'react-native';
import { Button } from './Button';
import { Text } from './Text';
import { radius, space, useTheme } from './theme';

// Marks every practice screen, like a specimen slip: dashed edge, plain words, and the way out.
// note: what would have happened just now on a real day, after she taps something that would
// reach the outside world.
export function PracticeBanner({ note, onLeave }: { note?: string | null; onLeave?: () => void }) {
    const { c } = useTheme();
    return (
        <View style={[styles.box, { backgroundColor: c.raised, borderColor: c.outline }]}>
            <View accessible accessibilityLiveRegion="polite" accessibilityLabel={['Mazoezi. Hakuna SMS inayotumwa na mahali pako hapatumwi popote.', note].filter(Boolean).join(' ')}>
                <Text variant="titleMedium">Mazoezi</Text>
                <Text variant="bodyMedium" color={c.inkSoft}>
                    Hakuna SMS inayotumwa na mahali pako hapatumwi popote.
                </Text>
                {note ? (
                    <Text variant="bodyMedium" style={styles.note}>
                        {note}
                    </Text>
                ) : null}
            </View>
            {onLeave ? <Button label="Maliza mazoezi" variant="text" icon="close" onPress={onLeave} /> : null}
        </View>
    );
}

const styles = StyleSheet.create({
    box: { borderWidth: 1, borderStyle: 'dashed', borderRadius: radius.field, padding: space.m, gap: space.s },
    note: { marginTop: space.s },
});
