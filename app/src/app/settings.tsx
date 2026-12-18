import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import { type ReactNode, useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { BRAND } from '../lib/brand';
import { EMERGENCY } from '../lib/config';
import { askForLocation, askForNotifications, dial, type LocationAccess, locationAccess, notificationsAllowed, openPhoneSettings } from '../lib/device';
import { cleanName, validName } from '../lib/names';
import { HAS_SERVER, pendingEnds, sync } from '../lib/session';
import type { Line } from '../lib/slip';
import { type Contact, loadActive, loadDuressPin, loadProfile, type Profile, saveProfile } from '../lib/storage';
import { Button } from '../ui/Button';
import { ContactsEditor } from '../ui/ContactsEditor';
import { Field } from '../ui/Field';
import { Screen, TopBar } from '../ui/Screen';
import { Slip } from '../ui/Slip';
import { Text } from '../ui/Text';
import { space, useTheme } from '../ui/theme';

function Section({ title, children }: { title: string; children: ReactNode }) {
    return (
        <View style={styles.section}>
            <Text variant="titleLarge" accessibilityRole="header">
                {title}
            </Text>
            {children}
        </View>
    );
}

export default function Settings() {
    const { c } = useTheme();
    const [profile, setProfile] = useState<Profile | null>(null);
    const [name, setName] = useState('');
    const [nameNote, setNameNote] = useState<{ error: boolean; text: string } | null>(null);
    const [running, setRunning] = useState(false);
    const [hasDuress, setHasDuress] = useState(false);
    // Sessions ended offline that the server has not heard about yet.
    const [ends, setEnds] = useState(0);
    const [location, setLocation] = useState<LocationAccess>('denied');
    const [notifications, setNotifications] = useState(false);

    useFocusEffect(
        useCallback(() => {
            loadProfile().then((p) => {
                setProfile(p);
                if (p) setName(p.name);
            }, () => {});
            // A session hidden by the duress PIN does not count as running here.
            loadActive().then((a) => setRunning(!!a && !a.hidden), () => {});
            loadDuressPin().then((d) => setHasDuress(!!d), () => {});
            pendingEnds().then(setEnds, () => {});
            sync().then(
                () => pendingEnds().then(setEnds),
                () => {}
            );
            locationAccess().then(setLocation, () => {});
            notificationsAllowed().then(setNotifications, () => {});
        }, [])
    );

    async function saveName() {
        if (!profile) return;
        if (!validName(name)) {
            setNameNote({ error: true, text: 'Andika jina kwa herufi tu, bila namba wala alama.' });
            return;
        }
        const next = { ...profile, name: cleanName(name) };
        await saveProfile(next);
        setProfile(next);
        setName(next.name);
        setNameNote({ error: false, text: 'Jina limehifadhiwa.' });
    }

    async function saveContacts(contacts: Contact[]) {
        if (!profile) return;
        const next = { ...profile, contacts };
        setProfile(next);
        await saveProfile(next).catch(() => {});
    }

    const permissionLines: Line[] = [
        location === 'always'
            ? { key: 'loc', mark: 'done', time: null, text: 'Mahali: muda wote' }
            : location === 'while-open'
              ? { key: 'loc', mark: 'failed', time: null, text: 'Mahali: app ikiwa wazi tu', detail: 'Skrini ikizimwa, mahali pako hapatatumwa.' }
              : { key: 'loc', mark: 'failed', time: null, text: 'Mahali: hapajaruhusiwa', detail: 'SMS ya SOS itaenda bila ramani.' },
        notifications
            ? { key: 'notif', mark: 'done', time: null, text: 'Arifa: zimeruhusiwa' }
            : { key: 'notif', mark: 'failed', time: null, text: 'Arifa: zimezimwa', detail: 'Hutakumbushwa muda wa safari ukikaribia kuisha.' },
    ];

    return (
        <Screen bar={<TopBar title="Mipangilio" back />}>
            {profile ? (
                <>
                    <Section title="Jina lako">
                        <Field
                            label="Jina linaloonekana kwenye SMS"
                            value={name}
                            onChangeText={(v) => {
                                setName(v);
                                setNameNote(null);
                            }}
                            error={nameNote?.error ? nameNote.text : null}
                            help={nameNote && !nameNote.error ? nameNote.text : undefined}
                            autoCapitalize="words"
                            maxLength={40}
                            returnKeyType="done"
                            onSubmitEditing={saveName}
                        />
                        <Button label="Hifadhi jina" variant="tonal" disabled={cleanName(name) === profile.name} onPress={saveName} />
                    </Section>

                    <Section title="Watu wa dharura">
                        {running ? (
                            <Text variant="bodyMedium" color={c.inkSoft}>
                                Mabadiliko yatatumika kuanzia SOS au safari inayofuata.
                            </Text>
                        ) : null}
                        <ContactsEditor contacts={profile.contacts} onChange={saveContacts} keepOne />
                    </Section>
                </>
            ) : null}

            <Section title="PIN">
                <Button label="Badilisha PIN" variant="tonal" icon="lock" onPress={() => router.push('/change-pin')} />
            </Section>

            {HAS_SERVER ? (
                <Section title="PIN ya hatari">
                    <Text variant="bodyLarge">
                        Mtu akikulazimisha kuzima SOS au safari, andika PIN ya hatari badala ya PIN yako. Skrini itaonekana kama imezimwa, lakini
                        mahali pako pataendelea kutumwa na watu wako watapata SMS kwamba huenda umelazimishwa.
                    </Text>
                    <Text variant="bodyMedium" color={c.inkSoft}>
                        Ukiwa salama, fungua Fika, bonyeza SOS, kisha zima kwa PIN yako ya kawaida. SMS inahitaji simu yako ipate mtandao.
                    </Text>
                    <View style={styles.stack}>
                        <Button
                            label={hasDuress ? 'Badilisha PIN ya hatari' : 'Weka PIN ya hatari'}
                            variant="tonal"
                            icon="lock"
                            onPress={() => router.push('/duress-pin')}
                        />
                        {hasDuress ? <Button label="Ondoa PIN ya hatari" variant="text" onPress={() => router.push('/duress-pin?remove=1')} /> : null}
                    </View>
                </Section>
            ) : null}

            <Section title="Ruhusa">
                <Slip lines={permissionLines} />
                <View style={styles.stack}>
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
                    <Button label="Fungua mipangilio ya simu" variant="text" icon="open-in-new" onPress={openPhoneSettings} />
                </View>
            </Section>

            <Section title="Namba za dharura">
                <View style={styles.stack}>
                    <Button label={`Piga ${EMERGENCY.police}`} note="Polisi na huduma za dharura" variant="outlined" icon="call" onPress={() => dial(EMERGENCY.police)} />
                    <Button label={`Piga ${EMERGENCY.helpline}`} note="Simu ya msaada ya C-Sema, bure, saa 24" variant="outlined" icon="call" onPress={() => dial(EMERGENCY.helpline)} />
                </View>
                <Text variant="bodyMedium" color={c.inkSoft}>
                    112 inaweza isifanye kazi kila mkoa. Kama haipatikani, nenda kituo cha polisi kilicho karibu.
                </Text>
            </Section>

            <Section title="Faragha">
                <Text variant="bodyLarge">
                    {`Jina lako, watu wako, namba zao na PIN vinakaa kwenye simu hii tu, vimefungwa. ${HAS_SERVER ? 'Ukiwasha SOS au safari, mahali pako panafungwa kwenye simu kabla ya kutumwa, na ufunguo uko ndani ya link pekee. Ukimaliza, mahali pako panafutwa kwenye huduma mara moja.' : 'Toleo hili halitumi mahali pako popote isipokuwa kwenye SMS unazotuma mwenyewe.'}`}
                </Text>
                {HAS_SERVER ? (
                    <Text variant="bodyMedium" color={c.inkSoft}>
                        SOS au safari ikiendelea, huduma inashika jina lako, namba za watu wako na link, vikiwa vimefungwa, ili iweze kuwatumia SMS yenyewe. Vinafutwa ukimaliza.
                    </Text>
                ) : null}
            </Section>

            <Section title="Futa data yote">
                <Text variant="bodyMedium" color={c.inkSoft}>
                    {running
                        ? 'Maliza SOS au safari inayoendelea kwanza.'
                        : ends > 0
                          ? 'Bado tunaiambia huduma kwamba uko salama. Subiri mtandao urudi kabla ya kufuta, ili watu wako wasitumiwe SMS bila sababu.'
                          : `Inafuta kila kitu ${BRAND} imehifadhi kwenye simu hii. Utaombwa PIN.`}
                </Text>
                <Button
                    label="Futa data yote"
                    variant="outlined"
                    tone="alarm"
                    icon="delete-forever"
                    disabled={running || ends > 0}
                    onPress={() => router.push('/pin?action=wipe')}
                />
            </Section>

            <Text variant="bodyMedium" color={c.inkSoft} tabular>
                {`${BRAND} ${Constants.expoConfig?.version ?? ''}`}
            </Text>
        </Screen>
    );
}

const styles = StyleSheet.create({
    section: { gap: space.m },
    stack: { gap: space.s },
});
