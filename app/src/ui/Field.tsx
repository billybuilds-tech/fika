import { forwardRef, useState } from 'react';
import { StyleSheet, TextInput, type TextInputInstance, type TextInputProps, type TextStyle, View } from 'react-native';
import { Text } from './Text';
import { radius, space, type, useTheme } from './theme';

interface Props extends Omit<TextInputProps, 'style'> {
    label: string;
    help?: string;
    error?: string | null;
    inputStyle?: TextStyle;
}

// An outlined text field with its label always visible above it, so the label never has to
// float or vanish when something is typed.
export const Field = forwardRef<TextInputInstance, Props>(function Field({ label, help, error, inputStyle, onFocus, onBlur, ...rest }, ref) {
    const { c } = useTheme();
    const [focused, setFocused] = useState(false);
    return (
        <View style={styles.wrap}>
            <Text variant="bodyMedium" color={error ? c.alarm : c.inkSoft}>
                {label}
            </Text>
            <TextInput
                ref={ref}
                {...rest}
                accessibilityLabel={label}
                accessibilityHint={error ?? help}
                placeholderTextColor={c.inkSoft}
                cursorColor={c.ink}
                selectionColor={c.outline}
                onFocus={(e) => {
                    setFocused(true);
                    onFocus?.(e);
                }}
                onBlur={(e) => {
                    setFocused(false);
                    onBlur?.(e);
                }}
                style={[
                    styles.input,
                    type.bodyLarge,
                    {
                        color: c.ink,
                        borderColor: error ? c.alarm : focused ? c.ink : c.outline,
                        borderWidth: focused || error ? 2 : 1,
                        paddingHorizontal: focused || error ? space.m - 1 : space.m,
                    },
                    inputStyle,
                ]}
            />
            {error ? (
                <Text variant="bodyMedium" color={c.alarm} accessibilityLiveRegion="polite">
                    {error}
                </Text>
            ) : help ? (
                <Text variant="bodyMedium" color={c.inkSoft}>
                    {help}
                </Text>
            ) : null}
        </View>
    );
});

const styles = StyleSheet.create({
    wrap: { gap: space.s },
    input: { minHeight: 56, borderRadius: radius.field },
});
