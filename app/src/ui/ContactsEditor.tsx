import { useRef, useState } from 'react';
import { StyleSheet, type TextInputInstance, View } from 'react-native';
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
        const badName = validName(n) ? null : 'Andika jina kwa herufi tu, bila namba wala alama.';
        const badPhone = !p
            ? 'Andika namba ya simu ya Tanzania, kama 0712 345 678.'
            : contacts.some((x) => x.phone === p)
              ? 'Namba hii tayari imeongezwa.'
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
                                    label={`Ondoa ${contact.name}`}
                                    onPress={() => onChange(contacts.filter((x) => x.phone !== contact.phone))}
                                />
                            )}
                        </View>
                    ))}
                </View>
            ) : null}

            {full ? (
                <Text variant="bodyMedium" color={c.inkSoft}>
                    Umefikia watu {MAX_CONTACTS}, idadi ya juu. Ondoa mmoja ili kuongeza mwingine.
                </Text>
            ) : (
                <View style={styles.form}>
                    <Field
                        label="Jina la mtu"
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
                        label="Namba yake ya simu"
                        value={phone}
                        onChangeText={(v) => {
                            setPhone(v);
                            setPhoneError(null);
                        }}
                        error={phoneError}
                        help="Namba za simu za Tanzania tu."
                        keyboardType="phone-pad"
                        autoComplete="off"
                        returnKeyType="done"
                        onSubmitEditing={add}
                        maxLength={16}
                    />
                    <Button label={contacts.length === 0 ? 'Ongeza mtu' : 'Ongeza mtu mwingine'} variant="tonal" icon="person-add" onPress={add} />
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
