import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { checkPin, pinWait, waitWords } from '../lib/guard';
import { t, useLang } from '../lib/i18n';
import { makePinRecord, pinMatches, pinProblem } from '../lib/pin';
import { clearDuressPin, loadPin, saveDuressPin } from '../lib/storage';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { PinField } from '../ui/PinField';
import { Screen, TopBar } from '../ui/Screen';
import { Text } from '../ui/Text';
import { useTheme } from '../ui/theme';
import { useNow } from '../ui/useNow';

type Step = 'own' | 'new' | 'again';

// Sets, changes or removes the duress PIN. Her own PIN comes first every time, so someone who
// picks up the phone cannot set one or take it away.
export default function DuressPin() {
    const { c } = useTheme();
    useLang();
    const remove = useLocalSearchParams<{ remove?: string }>().remove === '1';
    const [step, setStep] = useState<Step>('own');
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
        if (step === 'own') {
            setBusy(true);
            const result = await checkPin(value).catch(() => ({ ok: false as const, waitMs: 0 }));
            setValue('');
            if (result.ok && !result.duress) {
                if (!remove) {
                    setBusy(false);
                    setStep('new');
                    return;
                }
                try {
                    await clearDuressPin();
                    router.back();
                } catch {
                    setError(t('Imeshindikana kuondoa. Jaribu tena.', 'Could not remove it. Try again.'));
                }
            } else if (!result.ok && result.waitMs > 0) {
                setUntil(Date.now() + result.waitMs);
            } else {
                setError(t('PIN si sahihi. Jaribu tena.', 'Wrong PIN. Try again.'));
            }
            setBusy(false);
        } else if (step === 'new') {
            const problem = pinProblem(value);
            if (problem) {
                setError(problem);
                return;
            }
            // Her own PIN typed here would end a session under duress whenever she used it.
            // Compared directly, so that a different PIN does not count as a wrong try.
            setBusy(true);
            const own = await loadPin().catch(() => null);
            const same = own ? await pinMatches(value, own).catch(() => false) : false;
            setBusy(false);
            if (same) {
                setValue('');
                setError(t('Hii ni PIN yako ya kawaida. PIN ya hatari lazima iwe tofauti.', 'That is your usual PIN. The duress PIN has to be different.'));
                return;
            }
            setFresh(value);
            setValue('');
            setStep('again');
        } else {
            if (value !== fresh) {
                setValue('');
                setFresh('');
                setError(t('PIN hazifanani. Anza tena kwa kuandika PIN ya hatari.', 'The PINs do not match. Start again with the duress PIN.'));
                setStep('new');
                return;
            }
            setBusy(true);
            try {
                await saveDuressPin(await makePinRecord(fresh));
                router.back();
            } catch {
                setError(t('Imeshindikana kuhifadhi. Jaribu tena.', 'Could not save. Try again.'));
            } finally {
                setBusy(false);
            }
        }
    }

    const label =
        step === 'own'
            ? t('PIN yako ya kawaida', 'Your usual PIN')
            : step === 'new'
              ? t('PIN ya hatari (tarakimu 4 hadi 6)', 'Duress PIN (4 to 6 digits)')
              : t('Andika PIN ya hatari tena', 'Type the duress PIN again');
    const help =
        step === 'own'
            ? t('Kwanza andika PIN unayotumia kuzima SOS au safari.', 'First type the PIN you use to turn off an SOS or a trip.')
            : t(
                  'Chagua PIN utakayoikumbuka hata ukiwa na hofu, tofauti na PIN yako ya kawaida.',
                  'Choose a PIN you will remember even when you are scared, different from your usual PIN.'
              );

    return (
        <Screen
            bar={<TopBar title={remove ? t('Ondoa PIN ya hatari', 'Remove duress PIN') : t('PIN ya hatari', 'Duress PIN')} back />}
            footer={
                <Button
                    label={step === 'again' ? t('Hifadhi PIN ya hatari', 'Save duress PIN') : remove ? t('Ondoa', 'Remove') : t('Endelea', 'Continue')}
                    tone={remove ? 'alarm' : 'ink'}
                    size={64}
                    busy={busy}
                    disabled={waiting}
                    onPress={next}
                />
            }
        >
            <Text variant="bodyLarge" color={c.inkSoft}>
                {help}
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
