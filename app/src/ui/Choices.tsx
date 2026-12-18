import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { radius, space, useTheme } from './theme';

interface Props<T> {
    options: readonly { value: T; label: string }[];
    value: T;
    onChange: (value: T) => void;
    // What the group is for, read out before its options.
    label?: string;
}

// A set of radio buttons drawn as chips, two to a row; the chosen one is filled with ink.
export function Choices<T extends string | number>({ options, value, onChange, label }: Props<T>) {
    const { c } = useTheme();
    return (
        <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel={label}>
            {options.map((option) => {
                const on = option.value === value;
                return (
                    <View key={String(option.value)} style={[styles.chip, { borderColor: on ? c.ink : c.outline, backgroundColor: on ? c.ink : 'transparent' }]}>
                        <Pressable
                            onPress={() => onChange(option.value)}
                            android_ripple={{ color: on ? c.rippleOnFill : c.ripple }}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: on }}
                            style={styles.press}
                        >
                            <Text variant="labelLarge" color={on ? c.ground : c.ink} style={styles.label}>
                                {option.label}
                            </Text>
                        </Pressable>
                    </View>
                );
            })}
        </View>
    );
}

const styles = StyleSheet.create({
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
    chip: { flexBasis: '47%', flexGrow: 1, borderWidth: 1, borderRadius: radius.field, overflow: 'hidden' },
    press: { minHeight: 56, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.m },
    label: { textAlign: 'center' },
});
