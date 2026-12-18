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
const willBeTexted = (n: number) => (n === 1 ? 'mtu wako 1 atatumiwa SMS' : `watu wako ${n} watatumiwa SMS`);
const people = (n: number) => (n === 1 ? 'mtu 1' : `watu ${n}`);

export function sessionLines(a: Active, facts: SessionFacts): Line[] {
    const lines: Line[] = [];
    const trip = a.kind === 'trip';
    const lost = trip && a.status !== 'alert' && !a.synced;

    if (trip) {
        lines.push({
            key: 'start',
            mark: 'done',
            time: a.startedAt,
            text: 'Safari imeanza',
            detail: a.deadline ? `Thibitisha kufika kabla ya saa ${clock(a.deadline)}.` : undefined,
        });
        if (a.raisedAt) lines.push({ key: 'raised', mark: 'done', time: a.raisedAt, text: 'Umewasha SOS' });
    } else {
        lines.push({ key: 'start', mark: 'done', time: a.startedAt, text: 'SOS imewashwa' });
    }

    if (a.status === 'alert') {
        lines.push(
            a.smsAt
                ? {
                      key: 'sms',
                      mark: 'done',
                      time: a.smsAt,
                      text: `SMS imeandaliwa kwa ${people(a.smsCount)}`,
                      detail: 'Hakikisha ulibonyeza Tuma kwenye app ya SMS.',
                  }
                : { key: 'sms', mark: 'pending', time: null, text: 'SMS yako bado haijatumwa', detail: 'Bonyeza "Tuma SMS" hapa chini.' }
        );
        if (a.synced && (trip || a.notifies)) {
            lines.push(
                a.notified
                    ? { key: 'server-sms', mark: 'done', time: null, text: 'Huduma imewatumia watu wako SMS ya SOS' }
                    : { key: 'server-sms', mark: 'pending', time: null, text: 'Huduma inawatumia watu wako SMS ya SOS' }
            );
        }
    } else if (a.status === 'watching' && !lost) {
        lines.push({
            key: 'server-sms',
            mark: 'pending',
            time: a.deadline,
            text: `Usipothibitisha, ${willBeTexted(facts.contacts)}`,
        });
    } else if (a.status === 'overdue' && !lost) {
        lines.push(
            a.notified
                ? {
                      key: 'server-sms',
                      mark: 'failed',
                      time: a.deadline,
                      text: 'Muda umepita na watu wako wametumiwa SMS',
                      detail: 'Kama uko salama, bonyeza "Nimefika salama" ili wapate SMS kwamba uko salama.',
                  }
                : { key: 'server-sms', mark: 'failed', time: a.deadline, text: 'Muda umepita, watu wako wanatumiwa SMS' }
        );
    }

    if (!facts.server) {
        lines.push({
            key: 'link',
            mark: 'failed',
            time: null,
            text: 'Hakuna link ya kufuatilia',
            detail: 'Toleo hili la app halina huduma ya kufuatilia. SMS yako ina ramani ya ulipokuwa tu.',
        });
        return lines;
    }
    if (lost) {
        lines.push({
            key: 'link',
            mark: 'failed',
            time: null,
            text: 'Huduma haiijui safari hii tena',
            detail: 'Muda ukiisha, hakuna atakayetumiwa SMS. Maliza safari hii kisha uanze nyingine.',
        });
    } else {
        lines.push(
            a.synced
                ? { key: 'link', mark: 'done', time: null, text: 'Link ya kufuatilia inafanya kazi' }
                : { key: 'link', mark: 'pending', time: null, text: 'Link inasubiri mtandao', detail: 'Itaanza kufanya kazi mtandao ukirudi.' }
        );
    }

    if (facts.tracking === 'none') {
        lines.push({
            key: 'place',
            mark: 'failed',
            time: null,
            text: 'Mahali pako hapatumwi',
            detail: 'Ruhusu mahali kwenye mipangilio ya simu.',
        });
        return lines;
    }
    if (a.lastSentAt) {
        lines.push({
            key: 'place',
            mark: 'live',
            time: a.lastSentAt,
            text: 'Mahali pako panatumwa',
            detail: a.lastAccuracy === null ? undefined : `Usahihi wa mwisho: takriban mita ${a.lastAccuracy}.`,
        });
    } else {
        lines.push({ key: 'place', mark: 'pending', time: null, text: 'Inatafuta mahali ulipo' });
    }
    if (facts.tracking === 'foreground') {
        lines.push({
            key: 'foreground',
            mark: 'failed',
            time: null,
            text: 'Mahali patatumwa app ikiwa wazi tu',
            detail: 'Ruhusu mahali muda wote ili kuendelea hata skrini ikizimwa.',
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
            text: 'Bado tunaiambia huduma kwamba uko salama',
            detail: 'Itajaribu tena mtandao ukirudi, ili watu wako wasitumiwe SMS bila sababu.',
        });
    }
    lines.push(
        r.contacts.length > 0
            ? { key: 'contacts', mark: 'done', time: null, text: `Watu wa dharura: ${r.contacts.length}`, detail: r.contacts.join(', ') }
            : { key: 'contacts', mark: 'failed', time: null, text: 'Hakuna watu wa dharura', detail: 'Waongeze kwenye mipangilio.' }
    );
    lines.push(
        r.location === 'always'
            ? { key: 'location', mark: 'done', time: null, text: 'Ruhusa ya mahali: muda wote' }
            : r.location === 'while-open'
              ? {
                    key: 'location',
                    mark: 'failed',
                    time: null,
                    text: 'Ruhusa ya mahali: app ikiwa wazi tu',
                    detail: 'Skrini ikizimwa, mahali pako hapatatumwa.',
                }
              : { key: 'location', mark: 'failed', time: null, text: 'Hakuna ruhusa ya mahali', detail: 'SMS ya SOS itaenda bila ramani.' }
    );
    if (!r.notifications) {
        lines.push({
            key: 'notifications',
            mark: 'failed',
            time: null,
            text: 'Arifa zimezimwa',
            detail: 'Hutakumbushwa muda wa safari ukikaribia kuisha.',
        });
    }
    if (!r.server) {
        lines.push({
            key: 'server',
            mark: 'failed',
            time: null,
            text: 'Hakuna huduma ya kufuatilia',
            detail: 'SOS itatuma SMS pekee, bila link. Safari haziwezekani.',
        });
    }
    lines.push(
        r.pin
            ? { key: 'pin', mark: 'done', time: null, text: 'PIN imewekwa' }
            : { key: 'pin', mark: 'failed', time: null, text: 'PIN haijawekwa', detail: 'Iweke kwenye mipangilio.' }
    );
    if (r.finished) {
        lines.push({
            key: 'finished',
            mark: 'done',
            time: r.finished.endedAt,
            text: r.finished.kind === 'trip' ? 'Safari ya mwisho iliisha salama' : 'SOS ya mwisho ilizimwa',
            detail: `${day(r.finished.startedAt)}, saa ${clock(r.finished.startedAt)} hadi ${clock(r.finished.endedAt)}`,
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
export function duration(minutes: number): string {
    if (minutes < 60) return `dakika ${minutes}`;
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    if (m === 0) return `saa ${h}`;
    if (m === 30) return `saa ${h} na nusu`;
    return `saa ${h} na dakika ${m}`;
}
