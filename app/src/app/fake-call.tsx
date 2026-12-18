import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { DELAYS, loadCallName, planCall } from '../lib/fakecall';
import { t, useLang } from '../lib/i18n';
import { validName } from '../lib/names';
import { Button } from '../ui/Button';
import { Choices } from '../ui/Choices';
import { PlannedCallLine } from '../ui/FakeCall';
import { Field } from '../ui/Field';
import { Screen, TopBar } from '../ui/Screen';
import { Text } from '../ui/Text';
import { useTheme } from '../ui/theme';

const delayLabel = (seconds: number) =>
    seconds < 60 ? t(`Sekunde ${seconds}`, `${seconds} seconds`) : seconds === 60 ? t('Dakika 1', '1 minute') : t(`Dakika ${seconds / 60}`, `${seconds / 60} minutes`);

export default function FakeCallSetup() {
    const { c } = useTheme();
    useLang();
    const [name, setName] = useState('');
    const [delay, setDelay] = useState(30);
    const [sound, setSound] = useState<'ring' | 'vibrate'>('ring');
    const [error, setError] = useState<string | null>(null);
    const [notificationsOff, setNotificationsOff] = useState(false);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        loadCallName().then((saved) => setName((current) => current || saved || t('Mama', 'Mum')));
        Notifications.getPermissionsAsync().then(
            (p) => setNotificationsOff(!p.granted),
            () => {}
        );
    }, []);

    async function plan() {
        if (!validName(name)) {
            setError(t('Andika jina kwa herufi tu, bila namba wala alama.', 'Use letters only, with no numbers or symbols.'));
            return;
        }
        setBusy(true);
        try {
            await planCall({ name, delay, sound: sound === 'ring' });
            router.back();
        } finally {
            setBusy(false);
        }
    }

    return (
        <Screen
            bar={<TopBar title={t('Simu ya uongo', 'Fake call')} back />}
            footer={<Button label={t('Panga simu', 'Set up the call')} size={64} icon="phone-callback" busy={busy} onPress={plan} />}
        >
            <Text variant="bodyLarge" color={c.inkSoft}>
                {t(
                    'Simu yako italia kama simu ya kawaida, ili upate sababu ya kuondoka. Hakuna anayepigiwa, na hakuna SMS inayotumwa.',
                    'Your phone rings like a normal call, so you have a reason to leave. Nobody is called and no text goes out.'
                )}
            </Text>

            <PlannedCallLine />

            <Field
                label={t('Nani anapiga?', 'Who is calling?')}
                value={name}
                onChangeText={(text) => {
                    setName(text);
                    setError(null);
                }}
                error={error}
                maxLength={40}
                autoCapitalize="words"
                autoCorrect={false}
                returnKeyType="done"
            />

            <Text variant="titleMedium" accessibilityRole="header">
                {t('Italia baada ya', 'Rings in')}
            </Text>
            <Choices label={t('Italia baada ya', 'Rings in')} options={DELAYS.map((s) => ({ value: s, label: delayLabel(s) }))} value={delay} onChange={setDelay} />

            <Text variant="titleMedium" accessibilityRole="header">
                {t('Mlio', 'Sound')}
            </Text>
            <Choices
                label={t('Mlio', 'Sound')}
                options={[
                    { value: 'ring', label: t('Mlio na mtetemo', 'Ring and vibrate') },
                    { value: 'vibrate', label: t('Mtetemo tu', 'Vibrate only') },
                ]}
                value={sound}
                onChange={setSound}
            />

            <Text variant="bodyMedium" color={c.inkSoft}>
                {notificationsOff
                    ? t(
                          'Arifa za Fika zimezimwa, kwa hiyo simu italia tu Fika ikiwa wazi na skrini ikiwaka. Ziruhusu kwenye mipangilio ya simu ili ilie hata skrini ikizimwa.',
                          'Fika notifications are off, so the call rings only while Fika is open with the screen on. Allow them in the phone settings so it rings with the screen off too.'
                      )
                    : t(
                          'Unaweza kufunga Fika au kuzima skrini. Ikizimwa, simu italia kama arifa; ibonyeze ili kupokea.',
                          'You can leave Fika or turn the screen off. Then the call rings as a notification; tap it to answer.'
                      )}
            </Text>
        </Screen>
    );
}
