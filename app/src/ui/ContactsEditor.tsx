import { useRef, useState } from 'react';
import { StyleSheet, type TextInputInstance, View } from 'react-native';
import { t } from '../lib/i18n';
import { cleanName, validName } from '../lib/names';
import { normalizePhone, showPhone } from '../lib/phone';
import type { Contact } from '../lib/storage';
import { Button, IconButton } from './Button';
import { Field } from './Field';
import { Text } from './Text';
import { space, useTheme } from './theme';

export const MAX_CONTACTS = 5;

interface Props {
    contacts: Contact[];
    onChange: (contacts: Contact[]) => void;
    // Settings keeps at least one; first run starts from none.
    keepOne?: boolean;
}

export function ContactsEditor({ contacts, onChange, keepOne }: Props) {
    const { c } = useTheme();
    const [name, setName] = useState('');
    const [phone, setPhone] = useState('');
    const [nameError, setNameError] = useState<string | null>(null);
    const [phoneError, setPhoneError] = useState<string | null>(null);
    const phoneRef = useRef<TextInputInstance>(null);
    const full = contacts.length >= MAX_CONTACTS;

    function add() {
        const n = cleanName(name);
        const p = normalizePhone(phone);
        const badName = validName(n) ? null : t('Andika jina kwa herufi tu, bila namba wala alama.', 'Use letters only, with no numbers or symbols.');
        const badPhone = !p
            ? t('Andika namba ya simu ya Tanzania, kama 0712 345 678.', 'Enter a Tanzanian phone number, like 0712 345 678.')
            : contacts.some((x) => x.phone === p)
              ? t('Namba hii tayari imeongezwa.', 'This number is already on the list.')
              : null;
        setNameError(badName);
        setPhoneError(badPhone);
        if (badName || badPhone || !p) return;
        onChange([...contacts, { name: n, phone: p }]);
        setName('');
        setPhone('');
    }

    return (
        <View style={styles.wrap}>
            {contacts.length > 0 ? (
                <View style={[styles.list, { borderBottomColor: c.rule }]}>
                    {contacts.map((contact) => (
                        <View key={contact.phone} style={[styles.row, { borderTopColor: c.rule }]}>
                            <View style={styles.who}>
                                <Text variant="bodyLarge">{contact.name}</Text>
                                <Text variant="bodyMedium" color={c.inkSoft} tabular>
                                    {showPhone(contact.phone)}
                                </Text>
                            </View>
                            {keepOne && contacts.length === 1 ? null : (
                                <IconButton
                                    icon="close"
                                    label={t(`Ondoa ${contact.name}`, `Remove ${contact.name}`)}
                                    onPress={() => onChange(contacts.filter((x) => x.phone !== contact.phone))}
                                />
                            )}
                        </View>
                    ))}
                </View>
            ) : null}

            {full ? (
                <Text variant="bodyMedium" color={c.inkSoft}>
                    {t(
                        `Umefikia watu ${MAX_CONTACTS}, idadi ya juu. Ondoa mmoja ili kuongeza mwingine.`,
                        `You have ${MAX_CONTACTS} people, the most allowed. Remove one to add another.`
                    )}
                </Text>
            ) : (
                <View style={styles.form}>
                    <Field
                        label={t('Jina la mtu', 'Their name')}
                        value={name}
                        onChangeText={(v) => {
                            setName(v);
                            setNameError(null);
                        }}
                        error={nameError}
                        autoCapitalize="words"
                        autoComplete="off"
                        returnKeyType="next"
                        onSubmitEditing={() => phoneRef.current?.focus()}
                        maxLength={40}
                    />
                    <Field
                        ref={phoneRef}
                        label={t('Namba yake ya simu', 'Their phone number')}
                        value={phone}
                        onChangeText={(v) => {
                            setPhone(v);
                            setPhoneError(null);
                        }}
                        error={phoneError}
                        help={t('Namba za simu za Tanzania tu.', 'Tanzanian phone numbers only.')}
                        keyboardType="phone-pad"
                        autoComplete="off"
                        returnKeyType="done"
                        onSubmitEditing={add}
                        maxLength={16}
                    />
                    <Button label={contacts.length === 0 ? t('Ongeza mtu', 'Add a person') : t('Ongeza mtu mwingine', 'Add another person')} variant="tonal" icon="person-add" onPress={add} />
                </View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    wrap: { gap: space.l },
    list: { borderBottomWidth: StyleSheet.hairlineWidth },
    row: { flexDirection: 'row', alignItems: 'center', minHeight: 72, borderTopWidth: StyleSheet.hairlineWidth },
    who: { flex: 1, paddingVertical: space.s },
    form: { gap: space.m },
});
