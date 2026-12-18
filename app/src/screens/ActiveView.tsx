import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import * as SMS from 'expo-sms';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Share, StyleSheet, View } from 'react-native';
import { EMERGENCY } from '../lib/config';
import { dial } from '../lib/device';
import { t } from '../lib/i18n';
import { clock, sosMessage, tripMessage } from '../lib/messages';
import { endPractice, skipPractice } from '../lib/practice';
import { HAS_SERVER, linkFor, noteSms, quickPlace, tripLost } from '../lib/session';
import { sessionLines, timeLeft, type TrackingMode } from '../lib/slip';
import type { Active, Profile } from '../lib/storage';
import { Button } from '../ui/Button';
import { PlannedCallLine } from '../ui/FakeCall';
import { Notice } from '../ui/Notice';
import { PracticeBanner } from '../ui/PracticeBanner';
import { Screen, TopBar } from '../ui/Screen';
import { Slip } from '../ui/Slip';
import { Text } from '../ui/Text';
import { space, useTheme } from '../ui/theme';
import { useNow } from '../ui/useNow';

interface Props {
    active: Active;
    profile: Profile;
    tracking: TrackingMode;
    refresh: () => void;
    // A practice run: the same screen, but nothing reaches the outside world.
    practice?: boolean;
}

export function ActiveView({ active, profile, tracking, refresh, practice = false }: Props) {
    const { c } = useTheme();
    const now = useNow(1000);
    const [texting, setTexting] = useState(false);
    const [problem, setProblem] = useState<{ title: string; body: string } | null>(null);
    // In practice: what that tap would have done on a real day.
    const [note, setNote] = useState<string | null>(null);
    const suffix = practice ? '&practice=1' : '';
    const call = () =>
        practice
            ? setNote(t(`Siku halisi, hapa ungempigia ${EMERGENCY.police} (Polisi).`, `On a real day, this would call ${EMERGENCY.police} (Police).`))
            : dial(EMERGENCY.police);

    const trip = active.kind === 'trip';
    const alert = active.status === 'alert';
    const deadline = active.deadline ?? now;
    const late = !alert && trip && (active.status === 'overdue' || now >= deadline);
    const lost = tripLost(active);
    const link = linkFor(active);
    const phones = profile.contacts.map((p) => p.phone);
    const lines = sessionLines(active, { contacts: phones.length, tracking, server: HAS_SERVER });

    // A contact pressed "Nimeona": a buzz and, with a screen reader, the words, while she has
    // this screen open. No notification, which anyone holding the phone could read.
    const acks = active.acks ?? [];
    const seen = useRef(acks.length);
    useEffect(() => {
        if (acks.length > seen.current && !practice) {
            const newest = acks[acks.length - 1];
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            AccessibilityInfo.announceForAccessibility(
                newest.name ? t(`${newest.name} ameona`, `${newest.name} has seen it`) : t('Mtu mwenye link ameona', 'Someone with the link has seen it')
            );
        }
        seen.current = acks.length;
    }, [acks, practice]);

    // The one number that matters, at display size.
    let big: string;
    let caption: string;
    let bigColor = c.ink;
    if (alert) {
        if (HAS_SERVER && active.lastSentAt) {
            big = clock(active.lastSentAt);
            caption = t('Mahali pako palitumwa mara ya mwisho', 'When your location was last sent');
        } else {
            big = clock(active.raisedAt ?? active.startedAt);
            caption = t('SOS ilianza saa hii', 'When the SOS started');
        }
        bigColor = c.alarm;
    } else if (late) {
        big = `+${timeLeft(now - deadline)}`;
        caption = t(`Ulitakiwa kuthibitisha kabla ya saa ${clock(deadline)}`, `You were due to confirm by ${clock(deadline)}`);
        bigColor = c.alarm;
    } else {
        big = timeLeft(deadline - now);
        caption = t(`Zimebaki mpaka saa ${clock(deadline)}`, `Left until ${clock(deadline)}`);
    }

    async function sendSms() {
        if (practice) {
            setNote(
                t(
                    'Siku halisi, app ya SMS ingefunguka hapa na ujumbe ukiwa tayari. Ungebonyeza Tuma.',
                    'On a real day, your messages app would open here with the text ready. You would press Send.'
                )
            );
            return;
        }
        setProblem(null);
        if (!(await SMS.isAvailableAsync().catch(() => false))) {
            setProblem({
                title: t('Simu hii haiwezi kutuma SMS', 'This phone cannot send texts'),
                body: t(`Piga ${EMERGENCY.police}, au mpigie mtu wako moja kwa moja.`, `Call ${EMERGENCY.police}, or call one of your contacts directly.`),
            });
            return;
        }
        setTexting(true);
        try {
            const place = await quickPlace();
            await SMS.sendSMSAsync(phones, sosMessage(profile.name, link, place));
            await noteSms(active.secrets.writeToken, phones.length);
            refresh();
        } catch {
            setProblem({
                title: t('App ya SMS haikufunguka', 'The messages app did not open'),
                body: t('Jaribu tena, au mpigie mtu wako moja kwa moja.', 'Try again, or call one of your contacts directly.'),
            });
        } finally {
            setTexting(false);
        }
    }

    function shareLink() {
        if (practice) {
            setNote(t('Siku halisi, ungeweza kutuma link hii kwa WhatsApp au njia nyingine hapa.', 'On a real day, you could send the link by WhatsApp or another way here.'));
            return;
        }
        if (!link) return;
        const message = trip && !alert && active.deadline ? tripMessage(profile.name, link, active.deadline) : sosMessage(profile.name, link, null);
        Share.share({ message }).catch(() => {});
    }

    return (
        <Screen
            bar={<TopBar title={alert ? t('SOS imewashwa', 'SOS is on') : late ? t('Muda wa safari umeisha', 'Trip time ran out') : t('Safari inaendelea', 'Trip in progress')} titleColor={alert || late ? c.alarm : c.ink} />}
            footer={
                <View style={styles.pair}>
                    <View style={styles.half}>
                        {alert ? (
                            <Button label={t(`Piga ${EMERGENCY.police}`, `Call ${EMERGENCY.police}`)} variant="outlined" tone="alarm" size={64} icon="call" onPress={call} />
                        ) : (
                            <Button
                                label={t('SOS sasa', 'SOS now')}
                                tone="alarm"
                                size={64}
                                onPress={() => router.push(practice ? '/sos?practice=1' : '/sos')}
                                accessibilityHint={t('Una sekunde 5 za kughairi.', 'You have 5 seconds to cancel.')}
                            />
                        )}
                    </View>
                    <View style={styles.half}>
                        <Button
                            label={trip && !alert ? t('Nimefika salama', 'I arrived safely') : t('Niko salama', 'I am safe')}
                            tone="stamp"
                            size={64}
                            icon="check"
                            onPress={() => router.push(`/pin?action=finish${suffix}`)}
                            accessibilityHint={t('Utaombwa PIN yako.', 'You will be asked for your PIN.')}
                        />
                    </View>
                </View>
            }
        >
            {practice ? (
                <PracticeBanner
                    note={note}
                    onLeave={() => {
                        endPractice();
                        router.dismissAll();
                    }}
                />
            ) : null}

            <View style={styles.hero} accessible accessibilityLabel={`${big}. ${caption}`}>
                <Text variant="display" color={bigColor} tabular>
                    {big}
                </Text>
                <Text variant="bodyLarge" color={c.inkSoft}>
                    {caption}
                </Text>
            </View>

            {problem ? <Notice title={problem.title} body={problem.body} /> : null}

            <Slip lines={lines} />

            <View style={styles.actions}>
                {alert ? (
                    <Button
                        label={active.smsAt ? t('Tuma SMS tena', 'Send the text again') : t('Tuma SMS', 'Send text')}
                        variant={active.smsAt ? 'tonal' : 'filled'}
                        tone={active.smsAt ? 'ink' : 'alarm'}
                        icon="sms"
                        busy={texting}
                        onPress={sendSms}
                    />
                ) : null}
                {trip && active.status === 'watching' && !late && !lost ? (
                    <Button label={t('Ongeza dakika 15', 'Add 15 minutes')} variant="tonal" icon="more-time" onPress={() => router.push(`/pin?action=extend${suffix}`)} />
                ) : null}
                {practice && trip && active.status === 'watching' && !late ? (
                    <Button label={t('Ruka mpaka muda uishe', 'Skip to when time runs out')} variant="tonal" icon="fast-forward" onPress={() => skipPractice()} />
                ) : null}
                {link && !lost ? <Button label={t('Shiriki link kwa njia nyingine', 'Share the link another way')} variant="tonal" icon="share" onPress={shareLink} /> : null}
                <PlannedCallLine />
                <Button
                    label={t('Simu ya uongo', 'Fake call')}
                    note={t('Simu yako italia, upate sababu ya kuondoka', 'Your phone rings, so you have a reason to leave')}
                    variant="tonal"
                    icon="phone-callback"
                    onPress={() => router.push('/fake-call')}
                />
                {!alert ? (
                    <Button label={t(`Piga ${EMERGENCY.police} (Polisi)`, `Call ${EMERGENCY.police} (Police)`)} variant="text" tone="alarm" icon="call" onPress={call} />
                ) : null}
            </View>
        </Screen>
    );
}

const styles = StyleSheet.create({
    hero: { paddingTop: space.s, gap: space.s },
    actions: { gap: space.s },
    pair: { flexDirection: 'row', gap: space.s },
    half: { flex: 1 },
});
