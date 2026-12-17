import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { radius, space, useTheme } from './theme';

// A problem the person has to read before going on: what went wrong and what to do now.
export function Notice({ title, body }: { title: string; body?: string }) {
    const { c } = useTheme();
    return (
        <View style={[styles.box, { backgroundColor: c.alarmTint }]} accessible accessibilityLiveRegion="assertive" accessibilityLabel={[title, body].filter(Boolean).join('. ')}>
            <MaterialIcons name="error-outline" size={24} color={c.onAlarmTint} />
            <View style={styles.words}>
                <Text variant="titleMedium" color={c.onAlarmTint}>
                    {title}
                </Text>
                {body ? (
                    <Text variant="bodyMedium" color={c.onAlarmTint}>
                        {body}
                    </Text>
                ) : null}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    box: { flexDirection: 'row', gap: space.m, padding: space.m, borderRadius: radius.field },
    words: { flex: 1 },
});
