import { router } from 'expo-router';
import * as SMS from 'expo-sms';
import { useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import { EMERGENCY } from '../lib/config';
import { dial } from '../lib/device';
import { clock, sosMessage, tripMessage } from '../lib/messages';
import { endPractice, skipPractice } from '../lib/practice';
import { HAS_SERVER, linkFor, noteSms, quickPlace, tripLost } from '../lib/session';
import { sessionLines, timeLeft, type TrackingMode } from '../lib/slip';
import type { Active, Profile } from '../lib/storage';
import { Button } from '../ui/Button';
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
    const call = () => (practice ? setNote(`Siku halisi, hapa ungempigia ${EMERGENCY.police} (Polisi).`) : dial(EMERGENCY.police));

    const trip = active.kind === 'trip';
    const alert = active.status === 'alert';
    const deadline = active.deadline ?? now;
    const late = !alert && trip && (active.status === 'overdue' || now >= deadline);
    const lost = tripLost(active);
    const link = linkFor(active);
    const phones = profile.contacts.map((p) => p.phone);
    const lines = sessionLines(active, { contacts: phones.length, tracking, server: HAS_SERVER });

    // The one number that matters, at display size.
    let big: string;
    let caption: string;
    let bigColor = c.ink;
    if (alert) {
        if (HAS_SERVER && active.lastSentAt) {
            big = clock(active.lastSentAt);
            caption = 'Mahali pako palitumwa mara ya mwisho';
        } else {
            big = clock(active.raisedAt ?? active.startedAt);
            caption = 'SOS ilianza saa hii';
        }
        bigColor = c.alarm;
    } else if (late) {
        big = `+${timeLeft(now - deadline)}`;
        caption = `Ulitakiwa kuthibitisha kabla ya saa ${clock(deadline)}`;
        bigColor = c.alarm;
    } else {
        big = timeLeft(deadline - now);
        caption = `Zimebaki mpaka saa ${clock(deadline)}`;
    }

    async function sendSms() {
        if (practice) {
            setNote('Siku halisi, app ya SMS ingefunguka hapa na ujumbe ukiwa tayari. Ungebonyeza Tuma.');
            return;
        }
        setProblem(null);
        if (!(await SMS.isAvailableAsync().catch(() => false))) {
            setProblem({ title: 'Simu hii haiwezi kutuma SMS', body: `Piga ${EMERGENCY.police}, au mpigie mtu wako moja kwa moja.` });
            return;
        }
        setTexting(true);
        try {
            const place = await quickPlace();
            await SMS.sendSMSAsync(phones, sosMessage(profile.name, link, place));
            await noteSms(active.secrets.writeToken, phones.length);
            refresh();
        } catch {
            setProblem({ title: 'App ya SMS haikufunguka', body: 'Jaribu tena, au mpigie mtu wako moja kwa moja.' });
        } finally {
            setTexting(false);
        }
    }

    function shareLink() {
        if (practice) {
            setNote('Siku halisi, ungeweza kutuma link hii kwa WhatsApp au njia nyingine hapa.');
            return;
        }
        if (!link) return;
        const message = trip && !alert && active.deadline ? tripMessage(profile.name, link, active.deadline) : sosMessage(profile.name, link, null);
        Share.share({ message }).catch(() => {});
    }

    return (
        <Screen
            bar={<TopBar title={alert ? 'SOS imewashwa' : late ? 'Muda wa safari umeisha' : 'Safari inaendelea'} titleColor={alert || late ? c.alarm : c.ink} />}
            footer={
                <View style={styles.pair}>
                    <View style={styles.half}>
                        {alert ? (
                            <Button label={`Piga ${EMERGENCY.police}`} variant="outlined" tone="alarm" size={64} icon="call" onPress={call} />
                        ) : (
                            <Button label="SOS sasa" tone="alarm" size={64} onPress={() => router.push(practice ? '/sos?practice=1' : '/sos')} accessibilityHint="Una sekunde 5 za kughairi." />
                        )}
                    </View>
                    <View style={styles.half}>
                        <Button
                            label={trip && !alert ? 'Nimefika salama' : 'Niko salama'}
                            tone="stamp"
                            size={64}
                            icon="check"
                            onPress={() => router.push(`/pin?action=finish${suffix}`)}
                            accessibilityHint="Utaombwa PIN yako."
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
                        label={active.smsAt ? 'Tuma SMS tena' : 'Tuma SMS'}
                        variant={active.smsAt ? 'tonal' : 'filled'}
                        tone={active.smsAt ? 'ink' : 'alarm'}
                        icon="sms"
                        busy={texting}
                        onPress={sendSms}
                    />
                ) : null}
                {trip && active.status === 'watching' && !late && !lost ? (
                    <Button label="Ongeza dakika 15" variant="tonal" icon="more-time" onPress={() => router.push(`/pin?action=extend${suffix}`)} />
                ) : null}
                {practice && trip && active.status === 'watching' && !late ? (
                    <Button label="Ruka mpaka muda uishe" variant="tonal" icon="fast-forward" onPress={() => skipPractice()} />
                ) : null}
                {link && !lost ? <Button label="Shiriki link kwa njia nyingine" variant="tonal" icon="share" onPress={shareLink} /> : null}
                {!alert ? (
                    <Button label={`Piga ${EMERGENCY.police} (Polisi)`} variant="text" tone="alarm" icon="call" onPress={call} />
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
