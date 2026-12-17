import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { radius, space, type Tone, toneColor, type, useTheme } from './theme';

export type IconName = ComponentProps<typeof MaterialIcons>['name'];

interface Props {
    label: string;
    // A second line under the label, for what the button will do.
    note?: string;
    onPress: () => void;
    variant?: 'filled' | 'tonal' | 'outlined' | 'text';
    tone?: Tone;
    size?: 48 | 64 | 96;
    icon?: IconName;
    disabled?: boolean;
    busy?: boolean;
    accessibilityHint?: string;
}

export function Button({ label, note, onPress, variant = 'filled', tone = 'ink', size = 48, icon, disabled, busy, accessibilityHint }: Props) {
    const { c } = useTheme();
    const off = disabled || busy;

    const fill =
        variant === 'filled' ? (tone === 'stamp' ? c.stampFill : tone === 'alarm' ? c.alarmFill : c.ink) : variant === 'tonal' ? c.raised : 'transparent';
    const fg = variant === 'filled' ? (tone === 'stamp' ? c.onStamp : tone === 'alarm' ? c.onAlarm : c.ground) : toneColor(c, tone);
    const big = size === 96;

    return (
        <View
            style={[
                styles.shell,
                { minHeight: size, backgroundColor: off && variant !== 'text' ? c.rule : fill },
                variant === 'outlined' && { borderWidth: 1, borderColor: off ? c.rule : tone === 'ink' ? c.outline : fg },
            ]}
        >
            <Pressable
                onPress={onPress}
                disabled={off}
                android_ripple={{ color: variant === 'filled' ? c.rippleOnFill : c.ripple }}
                accessibilityRole="button"
                accessibilityLabel={note ? `${label}. ${note}` : label}
                accessibilityHint={accessibilityHint}
                accessibilityState={{ disabled: !!off, busy: !!busy }}
                style={[styles.press, { minHeight: size, paddingHorizontal: variant === 'text' ? space.m : space.l }]}
            >
                {busy ? (
                    <ActivityIndicator color={off ? c.inkSoft : fg} />
                ) : (
                    <>
                        {icon ? <MaterialIcons name={icon} size={big ? 32 : 24} color={off ? c.inkSoft : fg} /> : null}
                        <View style={styles.labels}>
                            <Text variant={big ? 'headline' : size === 64 ? 'titleMedium' : 'labelLarge'} color={off ? c.inkSoft : fg} style={big && styles.bigLabel}>
                                {label}
                            </Text>
                            {note ? (
                                <Text variant="bodyMedium" color={off ? c.inkSoft : fg}>
                                    {note}
                                </Text>
                            ) : null}
                        </View>
                    </>
                )}
            </Pressable>
        </View>
    );
}

interface IconButtonProps {
    icon: IconName;
    label: string;
    onPress: () => void;
    color?: string;
    disabled?: boolean;
}

export function IconButton({ icon, label, onPress, color, disabled }: IconButtonProps) {
    const { c } = useTheme();
    return (
        <Pressable
            onPress={onPress}
            disabled={disabled}
            hitSlop={0}
            android_ripple={{ color: c.ripple, borderless: true, radius: 24 }}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ disabled: !!disabled }}
            style={styles.icon}
        >
            <MaterialIcons name={icon} size={24} color={disabled ? c.rule : (color ?? c.ink)} />
        </Pressable>
    );
}

const styles = StyleSheet.create({
    shell: { borderRadius: radius.button, overflow: 'hidden', alignSelf: 'stretch' },
    press: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s, paddingVertical: space.s },
    labels: { alignItems: 'center', flexShrink: 1 },
    bigLabel: { fontWeight: type.labelLarge.fontWeight, letterSpacing: 1 },
    icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
});
