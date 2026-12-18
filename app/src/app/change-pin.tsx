import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { checkPin, pinWait, waitWords } from '../lib/guard';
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
            else setError('PIN si sahihi. Jaribu tena.');
        } else if (step === 'new') {
            const problem = pinProblem(value);
            if (problem) {
                setError(problem);
                return;
            }
            const duress = await loadDuressPin();
            if (duress && (await pinMatches(value, duress))) {
                setError('Hii ni PIN yako ya hatari. Chagua nyingine.');
                return;
            }
            setFresh(value);
            setValue('');
            setStep('again');
        } else {
            if (value !== fresh) {
                setValue('');
                setError('PIN hazifanani. Anza tena kwa kuandika PIN mpya.');
                setFresh('');
                setStep('new');
                return;
            }
            setBusy(true);
            try {
                await savePin(await makePinRecord(fresh));
                router.back();
            } catch {
                setError('Imeshindikana kuhifadhi. Jaribu tena.');
            } finally {
                setBusy(false);
            }
        }
    }

    const label = step === 'old' ? 'PIN ya sasa' : step === 'new' ? 'PIN mpya (tarakimu 4 hadi 6)' : 'Andika PIN mpya tena';

    return (
        <Screen
            bar={<TopBar title="Badilisha PIN" back />}
            footer={<Button label={step === 'again' ? 'Hifadhi PIN' : 'Endelea'} size={64} busy={busy} disabled={waiting} onPress={next} />}
        >
            <Text variant="bodyLarge" color={c.inkSoft}>
                {step === 'old' ? 'Kwanza andika PIN unayotumia sasa.' : 'Usitumie tarehe ya kuzaliwa wala namba ambazo mtu wa karibu anaweza kubahatisha.'}
            </Text>
            <PinField key={step} label={label} value={value} onChangeText={setValue} onSubmit={next} error={error} autoFocus={!waiting} editable={!waiting} />
            {waiting ? <Notice title="Umekosea PIN mara nyingi" body={`Subiri ${waitWords(until - now)} kabla ya kujaribu tena.`} /> : null}
        </Screen>
    );
}
