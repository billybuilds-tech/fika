import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Pressable, StyleSheet, View } from 'react-native';
import { type Lang, useLang } from '../lib/i18n';
import { prepareNotifications } from '../lib/session';
import { saveLang } from '../lib/storage';
import { Text } from './Text';
import { space, useTheme } from './theme';

// Each language is named in itself, so she can find hers whichever one the screen is in.
const CHOICES: { lang: Lang; name: string }[] = [
    { lang: 'sw', name: 'Kiswahili' },
    { lang: 'en', name: 'English' },
];

export function LanguagePicker() {
    const { c } = useTheme();
    const lang = useLang();
    return (
        <View accessibilityRole="radiogroup" style={[styles.list, { borderBottomColor: c.rule }]}>
            {CHOICES.map((choice) => {
                const on = choice.lang === lang;
                return (
                    <Pressable
                        key={choice.lang}
                        onPress={() => {
                            saveLang(choice.lang);
                            // Renames the trip reminders' channel in Android's settings.
                            prepareNotifications().catch(() => {});
                        }}
                        android_ripple={{ color: c.ripple }}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                        accessibilityLabel={choice.name}
                        style={[styles.row, { borderTopColor: c.rule }]}
                    >
                        <MaterialIcons name={on ? 'radio-button-checked' : 'radio-button-unchecked'} size={24} color={on ? c.ink : c.inkSoft} />
                        <Text variant="bodyLarge">{choice.name}</Text>
                    </Pressable>
                );
            })}
        </View>
    );
}

const styles = StyleSheet.create({
    list: { borderBottomWidth: StyleSheet.hairlineWidth },
    row: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 56, borderTopWidth: StyleSheet.hairlineWidth },
});
