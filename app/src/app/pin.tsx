import { router, useLocalSearchParams } from 'expo-router';
import * as SMS from 'expo-sms';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { explain, type Problem } from '../lib/errors';
import { cancelCall } from '../lib/fakecall';
import { checkPin, pinWait, waitWords } from '../lib/guard';
import { t, useLang } from '../lib/i18n';
import { clock, safeMessage } from '../lib/messages';
import { asActive, endPractice, extendPractice, practice as practiceRun } from '../lib/practice';
import { extendTrip, finish, finishUnderDuress, pendingEnds, stopTracking, sync } from '../lib/session';
import { type Active, forgetEverything, loadActive, loadProfile, type Profile } from '../lib/storage';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { PinField } from '../ui/PinField';
import { PracticeBanner } from '../ui/PracticeBanner';
import { Screen, TopBar } from '../ui/Screen';
import { Text } from '../ui/Text';
import { space, useTheme } from '../ui/theme';
import { useNow } from '../ui/useNow';

type Action = 'finish' | 'extend' | 'wipe';
type Phase = 'pin' | 'working' | 'failed' | 'tell' | 'practice-done';

const EXTEND_MINUTES = 15;

// Everything that switches protection off asks for the PIN here first.
export default function Pin() {
    const { c } = useTheme();
    useLang();
    const params = useLocalSearchParams<{ action?: string; practice?: string }>();
    const action: Action = params.action === 'extend' || params.action === 'wipe' ? params.action : 'finish';
    // Practice checks the PIN the real way, wrong tries and waits included, so that it can never
    // be used to try PINs faster. It changes nothing but the practice run.
    const practice = params.practice === '1' && action !== 'wipe';
    const [active, setActive] = useState<Active | null>(null);
    const [profile, setProfile] = useState<Profile | null>(null);
    const [pin, setPin] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [phase, setPhase] = useState<Phase>('pin');
    const [problem, setProblem] = useState<Problem | null>(null);
    const [until, setUntil] = useState(0);
    // The duress PIN was typed. Nothing on this screen may look different because of it.
    const duress = useRef(false);
    const now = useNow(1000, until > 0);
    const waiting = until > now;

    useEffect(() => {
        if (practice) {
            const run = practiceRun();
            setActive(run ? asActive(run) : null);
        } else {
            loadActive().then(setActive, () => {});
        }
        loadProfile().then(setProfile, () => {});
        pinWait().then((ms) => ms > 0 && setUntil(Date.now() + ms), () => {});
    }, []);

    const trip = active?.kind === 'trip' && active.status !== 'alert';
    const title =
        action === 'extend'
            ? t(`Ongeza dakika ${EXTEND_MINUTES}`, `Add ${EXTEND_MINUTES} minutes`)
            : action === 'wipe'
              ? t('Futa data yote', 'Delete all data')
              : trip
                ? t('Nimefika salama', 'I arrived safely')
                : t('Niko salama', 'I am safe');
    const newDeadline = clock(Math.max(active?.deadline ?? Date.now(), Date.now()) + EXTEND_MINUTES * 60_000);
    const what =
        action === 'extend'
            ? t(`Muda mpya utakuwa kabla ya saa ${newDeadline}.`, `The new time to confirm by is ${newDeadline}.`)
            : action === 'wipe'
              ? t(
                    'Jina lako, watu wako wa dharura na PIN vitafutwa kwenye simu hii. Utaanza upya.',
                    'Your name, emergency contacts and PIN will be deleted from this phone. You will start over.'
                )
              : trip
                ? t('Safari itaisha na mahali pako pataacha kutumwa.', 'The trip will end and your location will stop going out.')
                : t('SOS itazimwa na mahali pako pataacha kutumwa.', 'The SOS will be turned off and your location will stop going out.');

    async function submit() {
        if (waiting || pin.length < 4) {
            if (!waiting) setError(t('Andika PIN yako ya tarakimu 4 hadi 6.', 'Enter your PIN of 4 to 6 digits.'));
            return;
        }
        setPhase('working');
        const result = await checkPin(pin).catch(() => ({ ok: false as const, waitMs: 0 }));
        setPin('');
        // The duress PIN only means something when ending a session. Anywhere else it is wrong.
        if (!result.ok || (result.duress && action !== 'finish')) {
            setPhase('pin');
            if (!result.ok && result.waitMs > 0) {
                setUntil(Date.now() + result.waitMs);
                setError(null);
            } else {
                setError(t('PIN si sahihi. Jaribu tena.', 'Wrong PIN. Try again.'));
            }
            return;
        }
        duress.current = result.duress;
        await run();
    }

    // Runs once the PIN is right. A retry after a network failure does not ask for it again.
    async function run() {
        setPhase('working');
        setProblem(null);
        if (practice) {
            if (action === 'extend') {
                extendPractice(EXTEND_MINUTES);
                router.back();
            } else {
                setPhase('practice-done');
            }
            return;
        }
        try {
            if (action === 'finish') {
                const current = await loadActive();
                // She is offered to text "I am safe" herself when her own SOS message went out,
                // unless the server is about to send that news.
                let serverTells: boolean;
                if (duress.current) {
                    await finishUnderDuress().catch(() => {});
                    serverTells = !!current?.notified;
                } else {
                    serverTells = (await finish()) && !!current?.notified;
                }
                if (current?.smsAt && !serverTells) setPhase('tell');
                else router.back();
            } else if (action === 'extend') {
                await extendTrip(EXTEND_MINUTES);
                router.back();
            } else {
                const running = await loadActive();
                if (running) {
                    // A session hidden by the duress PIN must not show itself here.
                    setProblem(
                        running.hidden
                            ? { title: t('Imeshindikana kufuta data', 'Could not delete the data'), body: t('Jaribu tena baadaye.', 'Try again later.') }
                            : {
                                  title: t('Maliza SOS au safari kwanza', 'End the SOS or trip first'),
                                  body: t('Data haiwezi kufutwa wakati mahali pako panatumwa.', 'The data cannot be deleted while your location is going out.'),
                              }
                    );
                    setPhase('failed');
                    return;
                }
                // A session ended offline is still waiting to be ended on the server. Wiping now
                // would lose its token, and the server would text her contacts for nothing.
                if ((await pendingEnds()) > 0) await sync().catch(() => null);
                if ((await pendingEnds()) > 0) {
                    setProblem({
                        title: t('Subiri mtandao urudi', 'Wait for the connection to come back'),
                        body: t(
                            'Bado tunaiambia huduma kwamba uko salama. Ukifuta data sasa, watu wako wanaweza kutumiwa SMS bila sababu.',
                            'We are still telling the service that you are safe. If you delete the data now, your contacts may get a text for nothing.'
                        ),
                    });
                    setPhase('failed');
                    return;
                }
                await stopTracking();
                await cancelCall();
                await forgetEverything();
                router.dismissAll();
                router.replace('/setup');
            }
        } catch (e) {
            setProblem(explain(e));
            setPhase('failed');
        }
    }

    async function tellThem() {
        try {
            if (profile && (await SMS.isAvailableAsync())) {
                await SMS.sendSMSAsync(
                    profile.contacts.map((p) => p.phone),
                    safeMessage(profile.name)
                );
            }
        } catch {
            // Nothing more to do here; the SOS is already off.
        }
        router.back();
    }

    if (phase === 'practice-done') {
        const leave = () => {
            endPractice();
            router.dismissAll();
        };
        return (
            <Screen
                bar={<TopBar title={duress.current ? t('PIN ya hatari', 'Duress PIN') : t('Mazoezi yamekwisha', 'Practice over')} />}
                footer={<Button label={t('Rudi mwanzo', 'Back to the start')} size={64} onPress={leave} />}
            >
                <PracticeBanner />
                {duress.current ? (
                    <>
                        <Text variant="bodyLarge">
                            {t(
                                'Uliandika PIN yako ya hatari. Siku halisi, skrini ingerudi mwanzo kama vile imezimwa, na mtu anayekulazimisha angeona hivyo tu.',
                                'You typed your duress PIN. On a real day, the screen would go back to the start as if everything were off, and whoever is forcing you would see only that.'
                            )}
                        </Text>
                        <Text variant="bodyLarge">
                            {t(
                                'Kwa siri, mahali pako pangeendelea kutumwa na watu wako wangepata SMS kwamba huenda umelazimishwa. Ili kuzima kweli, ungefungua Fika, ukabonyeza SOS, kisha kuzima kwa PIN yako ya kawaida.',
                                'In secret, your location would keep going out and your contacts would get a text saying you may have been forced. To really turn it off, you would open Fika, press SOS, then turn it off with your usual PIN.'
                            )}
                        </Text>
                    </>
                ) : (
                    <Text variant="bodyLarge">
                        {t(
                            'Siku halisi, mahali pako pangeacha kutumwa na kufutwa mara moja. Kama watu wako walikuwa wametumiwa SMS, wangepata nyingine kwamba uko salama.',
                            'On a real day, your location would stop going out and be deleted at once. If your contacts had been texted, they would get another text saying you are safe.'
                        )}
                    </Text>
                )}
            </Screen>
        );
    }

    if (phase === 'tell') {
        return (
            <Screen
                bar={<TopBar title={t('Uko salama', 'You are safe')} titleColor={c.stamp} />}
                footer={
                    <>
                        <Button label={t('Tuma SMS: niko salama', 'Text them: I am safe')} tone="stamp" size={64} icon="sms" onPress={tellThem} />
                        <Button label={t('Hapana, rudi mwanzo', 'No, back to the start')} variant="text" onPress={() => router.back()} />
                    </>
                }
            >
                <Text variant="bodyLarge">
                    {t(
                        'Watu wako walipata SMS ya SOS kutoka kwako. Watumie SMS kwamba uko salama ili wasiendelee kuwa na wasiwasi.',
                        'Your contacts got an SOS text from you. Text them that you are safe so they stop worrying.'
                    )}
                </Text>
            </Screen>
        );
    }

    if (phase === 'failed' && problem) {
        return (
            <Screen
                bar={<TopBar title={title} back />}
                footer={
                    <>
                        <Button label={t('Jaribu tena', 'Try again')} size={64} onPress={run} />
                        <Button label={t('Rudi', 'Back')} variant="text" onPress={() => router.back()} />
                    </>
                }
            >
                <Notice title={problem.title} body={action === 'extend' ? t(`Muda haujaongezwa. ${problem.body}`, `The time was not extended. ${problem.body}`) : problem.body} />
            </Screen>
        );
    }

    return (
        <Screen
            bar={<TopBar title={title} back />}
            footer={
                <Button
                    label={action === 'wipe' ? t('Futa kila kitu', 'Delete everything') : t('Thibitisha', 'Confirm')}
                    tone={action === 'wipe' ? 'alarm' : action === 'finish' ? 'stamp' : 'ink'}
                    size={64}
                    busy={phase === 'working'}
                    disabled={waiting}
                    onPress={submit}
                />
            }
        >
            {practice ? <PracticeBanner /> : null}
            <Text variant="bodyLarge">{what}</Text>
            <View style={styles.field}>
                <PinField
                    label={t('PIN yako', 'Your PIN')}
                    value={pin}
                    onChangeText={(v) => {
                        setPin(v);
                        setError(null);
                    }}
                    onSubmit={submit}
                    error={error}
                    autoFocus={!waiting}
                    editable={!waiting && phase !== 'working'}
                />
            </View>
            {waiting ? (
                <Notice
                    title={t('Umekosea PIN mara nyingi', 'Too many wrong PINs')}
                    body={t(
                        `Subiri ${waitWords(until - now)} kabla ya kujaribu tena. SOS bado inaweza kuwashwa wakati wowote.`,
                        `Wait ${waitWords(until - now)} before trying again. You can still turn on SOS at any time.`
                    )}
                />
            ) : null}
        </Screen>
    );
}

const styles = StyleSheet.create({
    field: { gap: space.s },
});
