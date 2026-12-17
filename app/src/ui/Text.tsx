import { Text as RNText, type TextProps } from 'react-native';
import { type Role, type, useTheme } from './theme';

interface Props extends TextProps {
    variant?: Role;
    color?: string;
    // Times, counts and distances line up as they change.
    tabular?: boolean;
}

export function Text({ variant = 'bodyLarge', color, tabular, style, ...rest }: Props) {
    const { c } = useTheme();
    return (
        <RNText
            {...rest}
            // The big number would push everything off a small screen at the largest font sizes.
            maxFontSizeMultiplier={variant === 'display' ? 1.3 : variant === 'headline' ? 1.6 : undefined}
            style={[type[variant], { color: color ?? c.ink }, tabular && { fontVariant: ['tabular-nums'] }, style]}
        />
    );
}
