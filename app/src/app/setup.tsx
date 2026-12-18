import { router } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, type TextInputInstance, View } from 'react-native';
import { BRAND } from '../lib/brand';
import { askForLocation, askForNotifications, type LocationAccess, locationAccess, notificationsAllowed } from '../lib/device';
import { t, useLang } from '../lib/i18n';
import { cleanName, validName } from '../lib/names';
import { ownPhone, ownPhoneError, ownPhoneHelp, showPhone } from '../lib/phone';
import { makePinRecord, pinProblem } from '../lib/pin';
import type { Line } from '../lib/slip';
import { type Contact, loadPin, loadProfile, saveFailures, savePin, saveProfile } from '../lib/storage';
import { Button } from '../ui/Button';
import { ContactsEditor } from '../ui/ContactsEditor';
import { Field } from '../ui/Field';
import { LanguagePicker } from '../ui/LanguagePicker';
import { PinField } from '../ui/PinField';
import { Screen, TopBar } from '../ui/Screen';
import { Slip } from '../ui/Slip';
import { Text } from '../ui/Text';
import { space, useTheme } from '../ui/theme';

const STEPS = 4;

// First run: language and name, emergency contacts, PIN, permissions. Nothing is saved until the PIN step,
// so leaving halfway leaves nothing half set up.
export default function Setup() {
    const { c } = useTheme();
    useLang();
    const [step, setStep] = useState(0);
    const [name, setName] = useState('');
    const [nameError, setNameError] = useState<string | null>(null);
    const [phone, setPhone] = useState('');
    const [phoneError, setPhoneError] = useState<string | null>(null);
    const [contacts, setContacts] = useState<Contact[]>([]);
    const [pin, setPin] = useState('');
    const [pin2, setPin2] = useState('');
    const [pinError, setPinError] = useState<string | null>(null);
    const [pin2Error, setPin2Error] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [location, setLocation] = useState<LocationAccess>('denied');
    const [notifications, setNotifications] = useState(false);
    const pin2Ref = useRef<TextInputInstance>(null);

    // First run only. A phone that already has a PIN changes it in settings, where the old PIN is
    // asked for; otherwise anyone holding the phone could set a new PIN here and end an alert.
    const [allowed, setAllowed] = useState(false);
    useEffect(() => {
        loadPin().then(
            (pin) => {
                if (pin) {
                    router.replace('/');
                    return;
                }
                setAllowed(true);
                loadProfile().then((p) => {
                    if (!p) return;
                    setName(p.name);
                    setPhone(p.phone ? showPhone(p.phone) : '');
                    setContacts(p.contacts);
                }, () => {});
            },
            () => setAllowed(true)
        );
    }, []);

    useEffect(() => {
        if (step !== 3) return;
        locationAccess().then(setLocation, () => {});
        notificationsAllowed().then(setNotifications, () => {});
    }, [step]);

    // System Back walks back through the steps.
    useEffect(() => {
        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            if (step > 0 && step < 3) {
                setStep(step - 1);
                return true;
            }
            return false;
        });
        return () => sub.remove();
    }, [step]);

    function nextFromName() {
        if (!validName(name)) {
            setNameError(
                t('Andika jina kwa herufi tu, bila namba wala alama. Herufi 40 au chache.', 'Use letters only, with no numbers or symbols. 40 letters at most.')
            );
            return;
        }
        const own = ownPhone(phone);
        if (own === null) {
            setPhoneError(ownPhoneError());
            return;
        }
        setName(cleanName(name));
        setPhone(own ? showPhone(own) : '');
        setStep(1);
    }

    async function savePinStep() {
        const problem = pinProblem(pin);
        if (problem) {
            setPinError(problem);
            return;
        }
        if (pin !== pin2) {
            setPin2Error(t('PIN hazifanani. Andika ile ile mara mbili.', 'The PINs do not match. Type the same one twice.'));
            setPin2('');
            return;
        }
        setBusy(true);
        try {
            if (await loadPin()) {
                router.replace('/');
                return;
            }
            const own = ownPhone(phone);
            await saveProfile({ name: cleanName(name), contacts, ...(own ? { phone: own } : {}) });
            await savePin(await makePinRecord(pin));
            await saveFailures({ count: 0, last: 0 });
            setPin('');
            setPin2('');
            setStep(3);
        } catch {
            setPinError(t('Imeshindikana kuhifadhi. Jaribu tena.', 'Could not save. Try again.'));
        } finally {
            setBusy(false);
        }
    }

    const permissionLines: Line[] = [
        location === 'always'
            ? { key: 'loc', mark: 'done', time: null, text: t('Mahali: muda wote', 'Location: all the time') }
            : location === 'while-open'
              ? {
                    key: 'loc',
                    mark: 'failed',
                    time: null,
                    text: t('Mahali: app ikiwa wazi tu', 'Location: only while the app is open'),
                    detail: t('Skrini ikizimwa, mahali pako hapatatumwa.', 'When the screen is off, your location will not be sent.'),
                }
              : {
                    key: 'loc',
                    mark: 'pending',
                    time: null,
                    text: t('Mahali: bado', 'Location: not yet'),
                    detail: t('Bila ruhusa hii, SMS ya SOS itaenda bila ramani.', 'Without it, the SOS text goes without a map.'),
                },
        notifications
            ? { key: 'notif', mark: 'done', time: null, text: t('Arifa: zimeruhusiwa', 'Notifications: allowed') }
            : {
                  key: 'notif',
                  mark: 'pending',
                  time: null,
                  text: t('Arifa: bado', 'Notifications: not yet'),
                  detail: t('Zinakukumbusha muda wa safari ukikaribia kuisha.', 'They remind you when a trip is about to run out.'),
              },
    ];

    const titles = [t('Jina lako', 'Your name'), t('Watu wa dharura', 'Emergency contacts'), t('Weka PIN', 'Set a PIN'), t('Ruhusa', 'Permissions')];

    let body: ReactNode;
    let footer: ReactNode;
    if (step === 0) {
        body = (
            <>
                <LanguagePicker />
                <Text variant="bodyLarge" color={c.inkSoft}>
                    {t(
                        `Karibu ${BRAND}. Ukiwasha SOS, watu unaowaamini wanapata SMS yenye mahali ulipo. Ukianza safari, wanapata SMS usipothibitisha kwamba umefika.`,
                        `Welcome to ${BRAND}. When you turn on SOS, people you trust get a text with where you are. When you start a trip, they get a text if you do not confirm you arrived.`
                    )}
                </Text>
                <Field
                    label={t('Jina lako', 'Your name')}
                    help={t('Litaonekana kwenye SMS na kwenye ukurasa wa watu wako.', 'It shows in the texts and on the page your contacts see.')}
                    value={name}
                    onChangeText={(v) => {
                        setName(v);
                        setNameError(null);
                    }}
                    error={nameError}
                    autoCapitalize="words"
                    autoComplete="name"
                    maxLength={40}
                    returnKeyType="next"
                    onSubmitEditing={nextFromName}
                />
                <Field
                    label={t('Namba yako ya simu', 'Your phone number')}
                    help={ownPhoneHelp()}
                    value={phone}
                    onChangeText={(v) => {
                        setPhone(v);
                        setPhoneError(null);
                    }}
                    error={phoneError}
                    keyboardType="phone-pad"
                    autoComplete="tel"
                    maxLength={20}
                    returnKeyType="next"
                    onSubmitEditing={nextFromName}
                />
            </>
        );
        footer = <Button label={t('Endelea', 'Continue')} size={64} onPress={nextFromName} />;
    } else if (step === 1) {
        body = (
            <>
                <Text variant="bodyLarge" color={c.inkSoft}>
                    {t(
                        'Ongeza watu 1 hadi 5. Watapata SMS ukiwasha SOS au usipothibitisha kufika. Waambie kabla kwamba umewaweka.',
                        'Add 1 to 5 people. They get a text when you turn on SOS or do not confirm you arrived. Tell them first that you added them.'
                    )}
                </Text>
                <ContactsEditor contacts={contacts} onChange={setContacts} />
            </>
        );
        footer = <Button label={t('Endelea', 'Continue')} size={64} disabled={contacts.length === 0} onPress={() => setStep(2)} />;
    } else if (step === 2) {
        body = (
            <>
                <Text variant="bodyLarge" color={c.inkSoft}>
                    {t(
                        'PIN inahitajika kuzima SOS au kumaliza safari. Mtu akichukua simu yako, hawezi kuzima bila PIN.',
                        'You need the PIN to turn off SOS or end a trip. Someone who takes your phone cannot turn it off without it.'
                    )}
                </Text>
                <PinField
                    label={t('PIN mpya (tarakimu 4 hadi 6)', 'New PIN (4 to 6 digits)')}
                    value={pin}
                    onChangeText={(v) => {
                        setPin(v);
                        setPinError(null);
                    }}
                    onSubmit={() => pin2Ref.current?.focus()}
                    error={pinError}
                    autoFocus
                />
                <PinField
                    ref={pin2Ref}
                    label={t('Andika PIN tena', 'Type the PIN again')}
                    value={pin2}
                    onChangeText={(v) => {
                        setPin2(v);
                        setPin2Error(null);
                    }}
                    onSubmit={savePinStep}
                    error={pin2Error}
                />
            </>
        );
        footer = <Button label={t('Hifadhi PIN', 'Save PIN')} size={64} busy={busy} onPress={savePinStep} />;
    } else {
        body = (
            <>
                <Text variant="bodyLarge" color={c.inkSoft}>
                    {t(
                        'Ruhusa ya mahali inaweka ramani kwenye SMS na inaruhusu watu wako kukuona. Android itauliza mara mbili: chagua kuruhusu, kisha kuruhusu muda wote.',
                        'Location puts a map in the texts and lets your contacts see you. Android asks twice: allow it, then allow it all the time.'
                    )}
                </Text>
                <Slip lines={permissionLines} />
                <View style={styles.asks}>
                    {location !== 'always' ? (
                        <Button
                            label={location === 'denied' ? t('Ruhusu mahali', 'Allow location') : t('Ruhusu mahali muda wote', 'Allow location all the time')}
                            variant="tonal"
                            icon="location-on"
                            onPress={() => askForLocation().then(setLocation)}
                        />
                    ) : null}
                    {!notifications ? (
                        <Button label={t('Ruhusu arifa', 'Allow notifications')} variant="tonal" icon="notifications" onPress={() => askForNotifications().then(setNotifications)} />
                    ) : null}
                </View>
            </>
        );
        footer = <Button label={t('Maliza', 'Finish')} size={64} onPress={() => router.replace('/')} />;
    }

    if (!allowed) return <Screen scroll={false}>{null}</Screen>;

    return (
        <Screen
            bar={<TopBar title={titles[step]} back={step > 0 && step < 3 ? () => setStep(step - 1) : undefined} />}
            footer={
                <>
                    <Text variant="bodyMedium" color={c.inkSoft} tabular>
                        {t(`Hatua ${step + 1} kati ya ${STEPS}`, `Step ${step + 1} of ${STEPS}`)}
                    </Text>
                    {footer}
                </>
            }
        >
            {body}
        </Screen>
    );
}

const styles = StyleSheet.create({
    asks: { gap: space.s },
});
