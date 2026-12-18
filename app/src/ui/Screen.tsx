import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '../lib/i18n';
import { IconButton } from './Button';
import { Text } from './Text';
import { space, useTheme } from './theme';

interface TopBarProps {
    title: string;
    titleColor?: string;
    back?: boolean | (() => void);
    actions?: ReactNode;
}

// Material's small top app bar: 64 dp, the title, a back arrow when there is somewhere to go.
export function TopBar({ title, titleColor, back, actions }: TopBarProps) {
    const { c } = useTheme();
    return (
        <View style={styles.bar}>
            {back ? (
                <IconButton icon="arrow-back" label={t('Rudi', 'Back')} onPress={typeof back === 'function' ? back : () => router.back()} />
            ) : (
                <View style={styles.barInset} />
            )}
            <Text variant="titleLarge" color={titleColor ?? c.ink} numberOfLines={1} style={styles.title} accessibilityRole="header">
                {title}
            </Text>
            <View style={styles.actions}>{actions}</View>
        </View>
    );
}

interface ScreenProps {
    bar?: ReactNode;
    children: ReactNode;
    // Fixed at the bottom, in thumb reach, outside the scroll.
    footer?: ReactNode;
    scroll?: boolean;
}

export function Screen({ bar, children, footer, scroll = true }: ScreenProps) {
    const { c, dark } = useTheme();
    const insets = useSafeAreaInsets();
    const Body = scroll ? ScrollView : View;
    return (
        <View style={[styles.root, { backgroundColor: c.ground, paddingTop: insets.top }]}>
            <StatusBar style={dark ? 'light' : 'dark'} />
            {bar}
            <Body
                style={styles.body}
                {...(scroll
                    ? { contentContainerStyle: [styles.content, !footer && { paddingBottom: insets.bottom + space.l }], keyboardShouldPersistTaps: 'handled' as const }
                    : {})}
            >
                {scroll ? children : <View style={[styles.content, styles.fill]}>{children}</View>}
            </Body>
            {footer ? (
                <View style={[styles.footer, { paddingBottom: insets.bottom + space.m, borderTopColor: c.rule, backgroundColor: c.ground }]}>{footer}</View>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1 },
    bar: { height: 64, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 },
    barInset: { width: 12 },
    title: { flex: 1, marginHorizontal: 4 },
    actions: { flexDirection: 'row' },
    body: { flex: 1 },
    content: { paddingHorizontal: space.m, paddingTop: space.s, gap: space.l },
    fill: { flex: 1 },
    footer: { paddingHorizontal: space.m, paddingTop: space.m, gap: space.m, borderTopWidth: StyleSheet.hairlineWidth },
});
