import { t } from './i18n';
import { clock } from './messages';
import type { Active, Finished } from './storage';

// The slip: what happened, line by line, each with the time it happened and a mark that says
// whether it is waiting, done, live or failed. Kept free of React so it can be tested.

export type Mark = 'pending' | 'done' | 'live' | 'failed';

export interface Line {
    key: string;
    mark: Mark;
    time: number | null;
    text: string;
    detail?: string;
}

export type TrackingMode = 'background' | 'foreground' | 'none';

export interface SessionFacts {
    contacts: number;
    tracking: TrackingMode;
    // The app was built with a server to send locations to.
    server: boolean;
}

// "watu wako 3 watatumiwa" or "mtu wako 1 atatumiwa"
const willBeTexted = (n: number) =>
    n === 1
        ? t('mtu wako 1 atatumiwa SMS', 'your 1 contact gets a text')
        : t(`watu wako ${n} watatumiwa SMS`, `your ${n} contacts get a text`);
const people = (n: number) => (n === 1 ? t('mtu 1', '1 person') : t(`watu ${n}`, `${n} people`));

export function sessionLines(a: Active, facts: SessionFacts): Line[] {
    const lines: Line[] = [];
    const trip = a.kind === 'trip';
    const lost = trip && a.status !== 'alert' && !a.synced;

    if (trip) {
        lines.push({
            key: 'start',
            mark: 'done',
            time: a.startedAt,
            text: t('Safari imeanza', 'Trip started'),
            detail: a.deadline
                ? t(`Thibitisha kufika kabla ya saa ${clock(a.deadline)}.`, `Confirm you arrived before ${clock(a.deadline)}.`)
                : undefined,
        });
        if (a.raisedAt) lines.push({ key: 'raised', mark: 'done', time: a.raisedAt, text: t('Umewasha SOS', 'You turned on SOS') });
    } else {
        lines.push({ key: 'start', mark: 'done', time: a.startedAt, text: t('SOS imewashwa', 'SOS turned on') });
    }

    if (a.status === 'alert') {
        lines.push(
            a.smsAt
                ? {
                      key: 'sms',
                      mark: 'done',
                      time: a.smsAt,
                      text: t(`SMS imeandaliwa kwa ${people(a.smsCount)}`, `Text written for ${people(a.smsCount)}`),
                      detail: t('Hakikisha ulibonyeza Tuma kwenye app ya SMS.', 'Make sure you pressed Send in your messages app.'),
                  }
                : {
                      key: 'sms',
                      mark: 'pending',
                      time: null,
                      text: t('SMS yako bado haijatumwa', 'Your text has not gone out yet'),
                      detail: t('Bonyeza "Tuma SMS" hapa chini.', 'Press "Send text" below.'),
                  }
        );
        if (a.synced && (trip || a.notifies)) {
            lines.push(
                a.notified
                    ? { key: 'server-sms', mark: 'done', time: null, text: t('Huduma imewatumia watu wako SMS ya SOS', 'The service texted your contacts about the SOS') }
                    : { key: 'server-sms', mark: 'pending', time: null, text: t('Huduma inawatumia watu wako SMS ya SOS', 'The service is texting your contacts about the SOS') }
            );
        }
    } else if (a.status === 'watching' && !lost) {
        lines.push({
            key: 'server-sms',
            mark: 'pending',
            time: a.deadline,
            text: t(`Usipothibitisha, ${willBeTexted(facts.contacts)}`, `If you do not confirm, ${willBeTexted(facts.contacts)}`),
        });
    } else if (a.status === 'overdue' && !lost) {
        lines.push(
            a.notified
                ? {
                      key: 'server-sms',
                      mark: 'failed',
                      time: a.deadline,
                      text: t('Muda umepita na watu wako wametumiwa SMS', 'Time ran out and your contacts got a text'),
                      detail: t(
                          'Kama uko salama, bonyeza "Nimefika salama" ili wapate SMS kwamba uko salama.',
                          'If you are safe, press "I arrived safely" so they get a text saying so.'
                      ),
                  }
                : {
                      key: 'server-sms',
                      mark: 'failed',
                      time: a.deadline,
                      text: t('Muda umepita, watu wako wanatumiwa SMS', 'Time ran out, your contacts are getting a text'),
                  }
        );
    }

    // Contacts who pressed "Nimeona" on the page: someone is on it.
    if (a.status === 'alert' || a.status === 'overdue') {
        (a.acks ?? []).forEach((ack, i) => {
            lines.push({
                key: `ack-${i}`,
                mark: 'done',
                time: ack.at,
                text: ack.name ? t(`${ack.name} ameona`, `${ack.name} has seen it`) : t('Mtu mwenye link ameona', 'Someone with the link has seen it'),
                detail: i === 0 ? t('Amebonyeza "Nimeona" kwenye ukurasa wa ramani.', 'They pressed "I have seen it" on the map page.') : undefined,
            });
        });
    }

    if (!facts.server) {
        lines.push({
            key: 'link',
            mark: 'failed',
            time: null,
            text: t('Hakuna link ya kufuatilia', 'No tracking link'),
            detail: t(
                'Toleo hili la app halina huduma ya kufuatilia. SMS yako ina ramani ya ulipokuwa tu.',
                'This version of the app has no tracking service. Your text only has a map of where you were.'
            ),
        });
        return lines;
    }
    if (lost) {
        lines.push({
            key: 'link',
            mark: 'failed',
            time: null,
            text: t('Huduma haiijui safari hii tena', 'The service no longer knows about this trip'),
            detail: t(
                'Muda ukiisha, hakuna atakayetumiwa SMS. Maliza safari hii kisha uanze nyingine.',
                'If time runs out, nobody will get a text. End this trip and start another.'
            ),
        });
    } else {
        lines.push(
            a.synced
                ? { key: 'link', mark: 'done', time: null, text: t('Link ya kufuatilia inafanya kazi', 'The tracking link works') }
                : {
                      key: 'link',
                      mark: 'pending',
                      time: null,
                      text: t('Link inasubiri mtandao', 'The link is waiting for a connection'),
                      detail: t('Itaanza kufanya kazi mtandao ukirudi.', 'It starts working when the connection is back.'),
                  }
        );
    }

    // Only said when the server texts her contacts: without it, nobody is told.
    if (a.lowBattery && a.synced && (trip || a.notifies)) {
        lines.push({
            key: 'battery',
            mark: a.batteryTold ? 'done' : 'pending',
            time: null,
            text: a.batteryTold
                ? t('Watu wako wameambiwa kuwa chaji iko chini', 'Your contacts were told your battery is low')
                : t('Watu wako wanaambiwa kuwa chaji iko chini', 'Your contacts are being told your battery is low'),
            detail: t('Weka simu kwenye chaji ukiweza.', 'Plug the phone in if you can.'),
        });
    }

    if (facts.tracking === 'none') {
        lines.push({
            key: 'place',
            mark: 'failed',
            time: null,
            text: t('Mahali pako hapatumwi', 'Your location is not being sent'),
            detail: t('Ruhusu mahali kwenye mipangilio ya simu.', 'Allow location in the phone settings.'),
        });
        return lines;
    }
    if (a.lastSentAt) {
        lines.push({
            key: 'place',
            mark: 'live',
            time: a.lastSentAt,
            text: t('Mahali pako panatumwa', 'Your location is being sent'),
            detail:
                a.lastAccuracy === null
                    ? undefined
                    : t(`Usahihi wa mwisho: takriban mita ${a.lastAccuracy}.`, `Last accuracy: about ${a.lastAccuracy} metres.`),
        });
    } else {
        lines.push({ key: 'place', mark: 'pending', time: null, text: t('Inatafuta mahali ulipo', 'Finding where you are') });
    }
    if (facts.tracking === 'foreground') {
        lines.push({
            key: 'foreground',
            mark: 'failed',
            time: null,
            text: t('Mahali patatumwa app ikiwa wazi tu', 'Location is sent only while the app is open'),
            detail: t(
                'Ruhusu mahali muda wote ili kuendelea hata skrini ikizimwa.',
                'Allow location all the time so it keeps going when the screen is off.'
            ),
        });
    }
    return lines;
}

export interface Readiness {
    contacts: string[];
    pin: boolean;
    location: 'always' | 'while-open' | 'denied';
    notifications: boolean;
    server: boolean;
    pendingEnds: number;
    finished: Finished | null;
}

const day = (ms: number) => {
    const d = new Date(ms);
    return `${d.getDate()}/${d.getMonth() + 1}`;
};

export function readinessLines(r: Readiness): Line[] {
    const lines: Line[] = [];
    if (r.pendingEnds > 0) {
        lines.push({
            key: 'pending-end',
            mark: 'pending',
            time: null,
            text: t('Bado tunaiambia huduma kwamba uko salama', 'Still telling the service that you are safe'),
            detail: t(
                'Itajaribu tena mtandao ukirudi, ili watu wako wasitumiwe SMS bila sababu.',
                'It tries again when the connection is back, so your contacts do not get a text for nothing.'
            ),
        });
    }
    lines.push(
        r.contacts.length > 0
            ? {
                  key: 'contacts',
                  mark: 'done',
                  time: null,
                  text: t(`Watu wa dharura: ${r.contacts.length}`, `Emergency contacts: ${r.contacts.length}`),
                  detail: r.contacts.join(', '),
              }
            : {
                  key: 'contacts',
                  mark: 'failed',
                  time: null,
                  text: t('Hakuna watu wa dharura', 'No emergency contacts'),
                  detail: t('Waongeze kwenye mipangilio.', 'Add them in settings.'),
              }
    );
    lines.push(
        r.location === 'always'
            ? { key: 'location', mark: 'done', time: null, text: t('Ruhusa ya mahali: muda wote', 'Location: allowed all the time') }
            : r.location === 'while-open'
              ? {
                    key: 'location',
                    mark: 'failed',
                    time: null,
                    text: t('Ruhusa ya mahali: app ikiwa wazi tu', 'Location: only while the app is open'),
                    detail: t('Skrini ikizimwa, mahali pako hapatatumwa.', 'When the screen is off, your location will not be sent.'),
                }
              : {
                    key: 'location',
                    mark: 'failed',
                    time: null,
                    text: t('Hakuna ruhusa ya mahali', 'Location not allowed'),
                    detail: t('SMS ya SOS itaenda bila ramani.', 'The SOS text will go without a map.'),
                }
    );
    if (!r.notifications) {
        lines.push({
            key: 'notifications',
            mark: 'failed',
            time: null,
            text: t('Arifa zimezimwa', 'Notifications are off'),
            detail: t('Hutakumbushwa muda wa safari ukikaribia kuisha.', 'You will not be reminded when a trip is about to run out.'),
        });
    }
    if (!r.server) {
        lines.push({
            key: 'server',
            mark: 'failed',
            time: null,
            text: t('Hakuna huduma ya kufuatilia', 'No tracking service'),
            detail: t('SOS itatuma SMS pekee, bila link. Safari haziwezekani.', 'SOS sends a text only, with no link. Trips are not available.'),
        });
    }
    lines.push(
        r.pin
            ? { key: 'pin', mark: 'done', time: null, text: t('PIN imewekwa', 'PIN is set') }
            : {
                  key: 'pin',
                  mark: 'failed',
                  time: null,
                  text: t('PIN haijawekwa', 'No PIN yet'),
                  detail: t('Iweke kwenye mipangilio.', 'Set one in settings.'),
              }
    );
    if (r.finished) {
        lines.push({
            key: 'finished',
            mark: 'done',
            time: r.finished.endedAt,
            text:
                r.finished.kind === 'trip'
                    ? t('Safari ya mwisho iliisha salama', 'Your last trip ended safely')
                    : t('SOS ya mwisho ilizimwa', 'Your last SOS was turned off'),
            detail: t(
                `${day(r.finished.startedAt)}, saa ${clock(r.finished.startedAt)} hadi ${clock(r.finished.endedAt)}`,
                `${day(r.finished.startedAt)}, ${clock(r.finished.startedAt)} to ${clock(r.finished.endedAt)}`
            ),
        });
    }
    return lines;
}

// What is left of a trip, for the big number: 1:05:09 or 24:10.
export function timeLeft(ms: number): string {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const two = (n: number) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

// 15 → "dakika 15", 90 → "saa 1 na nusu", 120 → "saa 2"
// 15 → "15 minutes", 90 → "1 hour 30 minutes", 120 → "2 hours"
export function duration(minutes: number): string {
    if (minutes < 60) return t(`dakika ${minutes}`, `${minutes} minutes`);
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    const hours = h === 1 ? '1 hour' : `${h} hours`;
    if (m === 0) return t(`saa ${h}`, hours);
    if (m === 30) return t(`saa ${h} na nusu`, `${hours} 30 minutes`);
    return t(`saa ${h} na dakika ${m}`, `${hours} ${m} minutes`);
}
