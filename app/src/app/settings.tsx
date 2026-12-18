import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import { type ReactNode, useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { BRAND } from '../lib/brand';
import { EMERGENCY } from '../lib/config';
import { askForLocation, askForNotifications, dial, type LocationAccess, locationAccess, notificationsAllowed, openPhoneSettings } from '../lib/device';
import { t, useLang } from '../lib/i18n';
import { cleanName, validName } from '../lib/names';
import { ownPhone, ownPhoneError, ownPhoneHelp, showPhone } from '../lib/phone';
import { HAS_SERVER, pendingEnds, sync } from '../lib/session';
import type { Line } from '../lib/slip';
import { type Contact, loadActive, loadDuressPin, loadProfile, type Profile, saveProfile } from '../lib/storage';
import { Button } from '../ui/Button';
import { ContactsEditor } from '../ui/ContactsEditor';
import { Field } from '../ui/Field';
import { LanguagePicker } from '../ui/LanguagePicker';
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
    useLang();
    const [profile, setProfile] = useState<Profile | null>(null);
    const [name, setName] = useState('');
    const [nameNote, setNameNote] = useState<{ error: boolean; text: string } | null>(null);
    const [phone, setPhone] = useState('');
    const [phoneError, setPhoneError] = useState<string | null>(null);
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
                if (p) {
                    setName(p.name);
                    setPhone(p.phone ? showPhone(p.phone) : '');
                }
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

    async function saveAboutYou() {
        if (!profile) return;
        if (!validName(name)) {
            setNameNote({ error: true, text: t('Andika jina kwa herufi tu, bila namba wala alama.', 'Use letters only, with no numbers or symbols.') });
            return;
        }
        const own = ownPhone(phone);
        if (own === null) {
            setPhoneError(ownPhoneError());
            return;
        }
        const { phone: _old, ...rest } = profile;
        const next: Profile = { ...rest, name: cleanName(name), ...(own ? { phone: own } : {}) };
        await saveProfile(next);
        setProfile(next);
        setName(next.name);
        setPhone(own ? showPhone(own) : '');
        setNameNote({
            error: false,
            text: running
                ? t('Imehifadhiwa. Itatumika kuanzia SOS au safari inayofuata.', 'Saved. It is used from your next SOS or trip.')
                : t('Imehifadhiwa.', 'Saved.'),
        });
    }

    const own = ownPhone(phone);
    const unchanged = profile !== null && cleanName(name) === profile.name && (own ?? phone) === (profile.phone ?? '');

    async function saveContacts(contacts: Contact[]) {
        if (!profile) return;
        const next = { ...profile, contacts };
        setProfile(next);
        await saveProfile(next).catch(() => {});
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
                    mark: 'failed',
                    time: null,
                    text: t('Mahali: hapajaruhusiwa', 'Location: not allowed'),
                    detail: t('SMS ya SOS itaenda bila ramani.', 'The SOS text will go without a map.'),
                },
        notifications
            ? { key: 'notif', mark: 'done', time: null, text: t('Arifa: zimeruhusiwa', 'Notifications: allowed') }
            : {
                  key: 'notif',
                  mark: 'failed',
                  time: null,
                  text: t('Arifa: zimezimwa', 'Notifications: off'),
                  detail: t('Hutakumbushwa muda wa safari ukikaribia kuisha.', 'You will not be reminded when a trip is about to run out.'),
              },
    ];

    return (
        <Screen bar={<TopBar title={t('Mipangilio', 'Settings')} back />}>
            {/* Named in both languages, so she can find it whichever one the app is in. */}
            <Section title="Lugha / Language">
                <LanguagePicker />
                {running && HAS_SERVER ? (
                    <Text variant="bodyMedium" color={c.inkSoft}>
                        {t(
                            'SMS za huduma zitabadilika lugha kuanzia SOS au safari inayofuata.',
                            'The texts the service sends change language from your next SOS or trip.'
                        )}
                    </Text>
                ) : null}
            </Section>

            {profile ? (
                <>
                    <Section title={t('Jina na namba yako', 'Your name and number')}>
                        <Field
                            label={t('Jina linaloonekana kwenye SMS', 'The name shown in the texts')}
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
                            onSubmitEditing={saveAboutYou}
                        />
                        <Field
                            label={t('Namba yako ya simu', 'Your phone number')}
                            value={phone}
                            onChangeText={(v) => {
                                setPhone(v);
                                setPhoneError(null);
                                setNameNote(null);
                            }}
                            error={phoneError}
                            help={ownPhoneHelp()}
                            keyboardType="phone-pad"
                            autoComplete="tel"
                            maxLength={20}
                            returnKeyType="done"
                            onSubmitEditing={saveAboutYou}
                        />
                        <Button label={t('Hifadhi', 'Save')} variant="tonal" disabled={unchanged} onPress={saveAboutYou} />
                    </Section>

                    <Section title={t('Watu wa dharura', 'Emergency contacts')}>
                        {running ? (
                            <Text variant="bodyMedium" color={c.inkSoft}>
                                {t('Mabadiliko yatatumika kuanzia SOS au safari inayofuata.', 'Changes apply from your next SOS or trip.')}
                            </Text>
                        ) : null}
                        <ContactsEditor contacts={profile.contacts} onChange={saveContacts} keepOne />
                    </Section>
                </>
            ) : null}

            <Section title="PIN">
                <Button label={t('Badilisha PIN', 'Change PIN')} variant="tonal" icon="lock" onPress={() => router.push('/change-pin')} />
            </Section>

            {HAS_SERVER ? (
                <Section title={t('PIN ya hatari', 'Duress PIN')}>
                    <Text variant="bodyLarge">
                        {t(
                            'Mtu akikulazimisha kuzima SOS au safari, andika PIN ya hatari badala ya PIN yako. Skrini itaonekana kama imezimwa, lakini mahali pako pataendelea kutumwa na watu wako watapata SMS kwamba huenda umelazimishwa.',
                            'If someone forces you to turn off an SOS or a trip, type the duress PIN instead of your own. The screen will look as if it is off, but your location keeps going out and your contacts get a text saying you may have been forced.'
                        )}
                    </Text>
                    <Text variant="bodyMedium" color={c.inkSoft}>
                        {t(
                            'Ukiwa salama, fungua Fika, bonyeza SOS, kisha zima kwa PIN yako ya kawaida. SMS inahitaji simu yako ipate mtandao.',
                            'Once you are safe, open Fika, press SOS, then turn it off with your usual PIN. The text needs your phone to have a connection.'
                        )}
                    </Text>
                    <View style={styles.stack}>
                        <Button
                            label={hasDuress ? t('Badilisha PIN ya hatari', 'Change duress PIN') : t('Weka PIN ya hatari', 'Set a duress PIN')}
                            variant="tonal"
                            icon="lock"
                            onPress={() => router.push('/duress-pin')}
                        />
                        {hasDuress ? <Button label={t('Ondoa PIN ya hatari', 'Remove duress PIN')} variant="text" onPress={() => router.push('/duress-pin?remove=1')} /> : null}
                    </View>
                </Section>
            ) : null}

            <Section title={t('Ruhusa', 'Permissions')}>
                <Slip lines={permissionLines} />
                <View style={styles.stack}>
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
                    <Button label={t('Fungua mipangilio ya simu', 'Open phone settings')} variant="text" icon="open-in-new" onPress={openPhoneSettings} />
                </View>
            </Section>

            <Section title={t('Namba za dharura', 'Emergency numbers')}>
                <View style={styles.stack}>
                    <Button
                        label={t(`Piga ${EMERGENCY.police}`, `Call ${EMERGENCY.police}`)}
                        note={t('Polisi na huduma za dharura', 'Police and emergency services')} variant="outlined" icon="call" onPress={() => dial(EMERGENCY.police)} />
                    <Button
                        label={t(`Piga ${EMERGENCY.helpline}`, `Call ${EMERGENCY.helpline}`)}
                        note={t('Simu ya msaada ya C-Sema, bure, saa 24', 'C-Sema helpline, free, 24 hours')} variant="outlined" icon="call" onPress={() => dial(EMERGENCY.helpline)} />
                </View>
                <Text variant="bodyMedium" color={c.inkSoft}>
                    {t(
                        '112 inaweza isifanye kazi kila mkoa. Kama haipatikani, nenda kituo cha polisi kilicho karibu.',
                        '112 may not work in every region. If it does not go through, go to the nearest police station.'
                    )}
                </Text>
            </Section>

            <Section title={t('Faragha', 'Privacy')}>
                <Text variant="bodyLarge">
                    {HAS_SERVER
                        ? t(
                              'Jina lako, watu wako, namba zao na PIN vinakaa kwenye simu hii tu, vimefungwa. Ukiwasha SOS au safari, mahali pako panafungwa kwenye simu kabla ya kutumwa, na ufunguo uko ndani ya link pekee. Ukimaliza, mahali pako panafutwa kwenye huduma mara moja.',
                              'Your name, your contacts, their numbers and your PIN stay on this phone only, locked. When you turn on SOS or start a trip, your location is locked on the phone before it is sent, and the key is only inside the link. When you finish, your location is deleted from the service at once.'
                          )
                        : t(
                              'Jina lako, watu wako, namba zao na PIN vinakaa kwenye simu hii tu, vimefungwa. Toleo hili halitumi mahali pako popote isipokuwa kwenye SMS unazotuma mwenyewe.',
                              'Your name, your contacts, their numbers and your PIN stay on this phone only, locked. This version sends your location nowhere except in the texts you send yourself.'
                          )}
                </Text>
                {HAS_SERVER ? (
                    <Text variant="bodyMedium" color={c.inkSoft}>
                        {t(
                            'SOS au safari ikiendelea, huduma inashika jina lako, namba za watu wako na link, vikiwa vimefungwa, ili iweze kuwatumia SMS yenyewe. Vinafutwa ukimaliza. Namba yako, kama umeiweka, iko ndani ya link, ili wenye link waweze kukupigia.',
                            'While an SOS or trip is running, the service holds your name, your contacts\' numbers and the link, locked, so it can text them itself. They are deleted when you finish. Your own number, if you added it, is inside the link, so people who have the link can call you.'
                        )}
                    </Text>
                ) : null}
            </Section>

            <Section title={t('Futa data yote', 'Delete all data')}>
                <Text variant="bodyMedium" color={c.inkSoft}>
                    {running
                        ? t('Maliza SOS au safari inayoendelea kwanza.', 'End the running SOS or trip first.')
                        : ends > 0
                          ? t(
                                'Bado tunaiambia huduma kwamba uko salama. Subiri mtandao urudi kabla ya kufuta, ili watu wako wasitumiwe SMS bila sababu.',
                                'We are still telling the service that you are safe. Wait for the connection to come back before deleting, so your contacts do not get a text for nothing.'
                            )
                          : t(`Inafuta kila kitu ${BRAND} imehifadhi kwenye simu hii. Utaombwa PIN.`, `Deletes everything ${BRAND} keeps on this phone. You will be asked for your PIN.`)}
                </Text>
                <Button
                    label={t('Futa data yote', 'Delete all data')}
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
