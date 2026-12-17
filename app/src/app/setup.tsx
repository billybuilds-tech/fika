import { router } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, type TextInputInstance, View } from 'react-native';
import { BRAND } from '../lib/brand';
import { askForLocation, askForNotifications, type LocationAccess, locationAccess, notificationsAllowed } from '../lib/device';
import { cleanName, validName } from '../lib/names';
import { makePinRecord, pinProblem } from '../lib/pin';
import type { Line } from '../lib/slip';
import { type Contact, loadPin, loadProfile, saveFailures, savePin, saveProfile } from '../lib/storage';
import { Button } from '../ui/Button';
import { ContactsEditor } from '../ui/ContactsEditor';
import { Field } from '../ui/Field';
import { PinField } from '../ui/PinField';
import { Screen, TopBar } from '../ui/Screen';
import { Slip } from '../ui/Slip';
import { Text } from '../ui/Text';
import { space, useTheme } from '../ui/theme';

const STEPS = 4;

// First run: name, emergency contacts, PIN, permissions. Nothing is saved until the PIN step,
// so leaving halfway leaves nothing half set up.
export default function Setup() {
    const { c } = useTheme();
    const [step, setStep] = useState(0);
    const [name, setName] = useState('');
    const [nameError, setNameError] = useState<string | null>(null);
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
            setNameError('Andika jina kwa herufi tu, bila namba wala alama. Herufi 40 au chache.');
            return;
        }
        setName(cleanName(name));
        setStep(1);
    }

    async function savePinStep() {
        const problem = pinProblem(pin);
        if (problem) {
            setPinError(problem);
            return;
        }
        if (pin !== pin2) {
            setPin2Error('PIN hazifanani. Andika ile ile mara mbili.');
            setPin2('');
            return;
        }
        setBusy(true);
        try {
            if (await loadPin()) {
                router.replace('/');
                return;
            }
            await saveProfile({ name: cleanName(name), contacts });
            await savePin(await makePinRecord(pin));
            await saveFailures({ count: 0, last: 0 });
            setPin('');
            setPin2('');
            setStep(3);
        } catch {
            setPinError('Imeshindikana kuhifadhi. Jaribu tena.');
        } finally {
            setBusy(false);
        }
    }

    const permissionLines: Line[] = [
        location === 'always'
            ? { key: 'loc', mark: 'done', time: null, text: 'Mahali: muda wote' }
            : location === 'while-open'
              ? { key: 'loc', mark: 'failed', time: null, text: 'Mahali: app ikiwa wazi tu', detail: 'Skrini ikizimwa, mahali pako hapatatumwa.' }
              : { key: 'loc', mark: 'pending', time: null, text: 'Mahali: bado', detail: 'Bila ruhusa hii, SMS ya SOS itaenda bila ramani.' },
        notifications
            ? { key: 'notif', mark: 'done', time: null, text: 'Arifa: zimeruhusiwa' }
            : { key: 'notif', mark: 'pending', time: null, text: 'Arifa: bado', detail: 'Zinakukumbusha muda wa safari ukikaribia kuisha.' },
    ];

    const titles = ['Jina lako', 'Watu wa dharura', 'Weka PIN', 'Ruhusa'];

    let body: ReactNode;
    let footer: ReactNode;
    if (step === 0) {
        body = (
            <>
                <Text variant="bodyLarge" color={c.inkSoft}>
                    {`Karibu ${BRAND}. Ukiwasha SOS, watu unaowaamini wanapata SMS yenye mahali ulipo. Ukianza safari, wanapata SMS usipothibitisha kwamba umefika.`}
                </Text>
                <Field
                    label="Jina lako"
                    help="Litaonekana kwenye SMS na kwenye ukurasa wa watu wako."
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
            </>
        );
        footer = <Button label="Endelea" size={64} onPress={nextFromName} />;
    } else if (step === 1) {
        body = (
            <>
                <Text variant="bodyLarge" color={c.inkSoft}>
                    Ongeza watu 1 hadi 5. Watapata SMS ukiwasha SOS au usipothibitisha kufika. Waambie kabla kwamba umewaweka.
                </Text>
                <ContactsEditor contacts={contacts} onChange={setContacts} />
            </>
        );
        footer = <Button label="Endelea" size={64} disabled={contacts.length === 0} onPress={() => setStep(2)} />;
    } else if (step === 2) {
        body = (
            <>
                <Text variant="bodyLarge" color={c.inkSoft}>
                    PIN inahitajika kuzima SOS au kumaliza safari. Mtu akichukua simu yako, hawezi kuzima bila PIN.
                </Text>
                <PinField
                    label="PIN mpya (tarakimu 4 hadi 6)"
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
                    label="Andika PIN tena"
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
        footer = <Button label="Hifadhi PIN" size={64} busy={busy} onPress={savePinStep} />;
    } else {
        body = (
            <>
                <Text variant="bodyLarge" color={c.inkSoft}>
                    Ruhusa ya mahali inaweka ramani kwenye SMS na inaruhusu watu wako kukuona. Android itauliza mara mbili: chagua kuruhusu, kisha kuruhusu muda wote.
                </Text>
                <Slip lines={permissionLines} />
                <View style={styles.asks}>
                    {location !== 'always' ? (
                        <Button
                            label={location === 'denied' ? 'Ruhusu mahali' : 'Ruhusu mahali muda wote'}
                            variant="tonal"
                            icon="location-on"
                            onPress={() => askForLocation().then(setLocation)}
                        />
                    ) : null}
                    {!notifications ? (
                        <Button label="Ruhusu arifa" variant="tonal" icon="notifications" onPress={() => askForNotifications().then(setNotifications)} />
                    ) : null}
                </View>
            </>
        );
        footer = <Button label="Maliza" size={64} onPress={() => router.replace('/')} />;
    }

    if (!allowed) return <Screen scroll={false}>{null}</Screen>;

    return (
        <Screen
            bar={<TopBar title={titles[step]} back={step > 0 && step < 3 ? () => setStep(step - 1) : undefined} />}
            footer={
                <>
                    <Text variant="bodyMedium" color={c.inkSoft} tabular>
                        {`Hatua ${step + 1} kati ya ${STEPS}`}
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
