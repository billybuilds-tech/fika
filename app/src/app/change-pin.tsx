import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { checkPin, pinWait, waitWords } from '../lib/guard';
import { t, useLang } from '../lib/i18n';
import { makePinRecord, pinMatches, pinProblem } from '../lib/pin';
import { loadDuressPin, savePin } from '../lib/storage';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { PinField } from '../ui/PinField';
import { Screen, TopBar } from '../ui/Screen';
import { Text } from '../ui/Text';
import { useTheme } from '../ui/theme';
import { useNow } from '../ui/useNow';

type Step = 'old' | 'new' | 'again';

export default function ChangePin() {
    const { c } = useTheme();
    useLang();
    const [step, setStep] = useState<Step>('old');
    const [value, setValue] = useState('');
    const [fresh, setFresh] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [until, setUntil] = useState(0);
    const now = useNow(1000, until > 0);
    const waiting = until > now;

    useEffect(() => {
        pinWait().then((ms) => ms > 0 && setUntil(Date.now() + ms), () => {});
    }, []);

    async function next() {
        if (busy || waiting) return;
        setError(null);
        if (step === 'old') {
            setBusy(true);
            const result = await checkPin(value).catch(() => ({ ok: false as const, waitMs: 0 }));
            setBusy(false);
            setValue('');
            if (result.ok && !result.duress) setStep('new');
            else if (!result.ok && result.waitMs > 0) setUntil(Date.now() + result.waitMs);
            else setError(t('PIN si sahihi. Jaribu tena.', 'Wrong PIN. Try again.'));
        } else if (step === 'new') {
            const problem = pinProblem(value);
            if (problem) {
                setError(problem);
                return;
            }
            const duress = await loadDuressPin();
            if (duress && (await pinMatches(value, duress))) {
                setError(t('Hii ni PIN yako ya hatari. Chagua nyingine.', 'That is your duress PIN. Choose another.'));
                return;
            }
            setFresh(value);
            setValue('');
            setStep('again');
        } else {
            if (value !== fresh) {
                setValue('');
                setError(t('PIN hazifanani. Anza tena kwa kuandika PIN mpya.', 'The PINs do not match. Start again with the new PIN.'));
                setFresh('');
                setStep('new');
                return;
            }
            setBusy(true);
            try {
                await savePin(await makePinRecord(fresh));
                router.back();
            } catch {
                setError(t('Imeshindikana kuhifadhi. Jaribu tena.', 'Could not save. Try again.'));
            } finally {
                setBusy(false);
            }
        }
    }

    const label =
        step === 'old'
            ? t('PIN ya sasa', 'Current PIN')
            : step === 'new'
              ? t('PIN mpya (tarakimu 4 hadi 6)', 'New PIN (4 to 6 digits)')
              : t('Andika PIN mpya tena', 'Type the new PIN again');

    return (
        <Screen
            bar={<TopBar title={t('Badilisha PIN', 'Change PIN')} back />}
            footer={<Button label={step === 'again' ? t('Hifadhi PIN', 'Save PIN') : t('Endelea', 'Continue')} size={64} busy={busy} disabled={waiting} onPress={next} />}
        >
            <Text variant="bodyLarge" color={c.inkSoft}>
                {step === 'old'
                    ? t('Kwanza andika PIN unayotumia sasa.', 'First type the PIN you use now.')
                    : t(
                          'Usitumie tarehe ya kuzaliwa wala namba ambazo mtu wa karibu anaweza kubahatisha.',
                          'Do not use a birth date or numbers someone close to you could guess.'
                      )}
            </Text>
            <PinField key={step} label={label} value={value} onChangeText={setValue} onSubmit={next} error={error} autoFocus={!waiting} editable={!waiting} />
            {waiting ? (
                <Notice
                    title={t('Umekosea PIN mara nyingi', 'Too many wrong PINs')}
                    body={t(`Subiri ${waitWords(until - now)} kabla ya kujaribu tena.`, `Wait ${waitWords(until - now)} before trying again.`)}
                />
            ) : null}
        </Screen>
    );
}
