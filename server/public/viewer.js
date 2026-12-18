import { directionsUrl, showPhone, trailKm, validPhone } from './place.js';
import { cleanName, importKey, openSealed, parseFragment, seal, toBase64url, validName, validPoint } from './seal.js';

const FAST_MS = 5000;
const SLOW_MS = 30000;
const STALE_MS = 5 * 60 * 1000;
const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

const $ = (id) => document.getElementById(id);
const clock = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Africa/Dar_es_Salaam',
});

// The page speaks the language she uses the app in, which comes sealed with her name. Until
// that opens, it is not known, and anything said before then is said in both.
let lang = 'sw';
const t = (sw, en) => (lang === 'en' ? en : sw);

function useLang(next) {
    lang = next === 'en' ? 'en' : 'sw';
    if (lang === 'sw') return;
    document.documentElement.lang = 'en';
    for (const el of document.querySelectorAll('[data-en]')) el.textContent = el.dataset.en;
    for (const el of document.querySelectorAll('[data-en-label]')) el.setAttribute('aria-label', el.dataset.enLabel);
}

// "dakika 7" or "saa 2": how long ago, without the "ago".
function since(ms) {
    const minutes = Math.max(1, Math.floor((Date.now() - ms) / 60000));
    if (minutes < 60) return { amount: t(`dakika ${minutes}`, minutes === 1 ? '1 minute' : `${minutes} minutes`), one: minutes === 1 };
    const hours = Math.floor(minutes / 60);
    return { amount: t(`saa ${hours}`, hours === 1 ? '1 hour' : `${hours} hours`), one: hours === 1 };
}

function ago(ms) {
    if (Date.now() - ms < 60000) return t('sasa hivi', 'just now');
    const { amount, one } = since(ms);
    return t(`${amount} ${one ? 'iliyopita' : 'zilizopita'}`, `${amount} ago`);
}

function show(state, headline, detail = '') {
    $('status').dataset.state = state;
    $('headline').textContent = headline;
    $('detail').textContent = detail;
}

// For what goes wrong before the link has opened.
function showBoth(sw, en) {
    show('missing', `${sw[0]} · ${en[0]}`, `${sw[1]}\n\n${en[1]}`);
}

const BROKEN = {
    sw: ['Link hii haifunguki', 'Sehemu ya link iliyo baada ya alama # haijakamilika au imebadilika.'],
    en: ['This link does not open', 'The part of the link after the # sign is incomplete or has changed.'],
};

const link = parseFragment(location.hash);
let key = null;
let name = null;
// Her own number, when her phone put one in the profile.
let phone = null;
let after = 0;
let timer = null;
let map = null;
let trail = null;
let ring = null;
let dot = null;
let start = null;
let latest = null;
// Every location this page has opened, oldest first: the trail.
const path = [];
let lastData = null;
// "Nimeona" from the contacts, opened: [{ name, at }]. Each sealed body is opened once.
let acks = [];
const opened = new Map();
// What this tab last said "Nimeona" to, and when: { phase, at }. Kept in sessionStorage so a
// reload does not offer the button again. A new situation (an SOS after a trip ran out, or the
// duress PIN) has a new phase, and the button comes back.
let acked = null;
let ackSlot = null;
const phaseOf = (data) => `${data.status}${data.duress ? '+duress' : ''}`;

async function loadAcked() {
    try {
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(link.viewToken));
        ackSlot = `fika.ack.${toBase64url(new Uint8Array(digest)).slice(0, 16)}`;
        const saved = JSON.parse(sessionStorage.getItem(ackSlot) ?? 'null');
        if (typeof saved?.phase === 'string' && Number.isSafeInteger(saved.at)) acked = saved;
    } catch {
        // No storage: the button shows again after a reload.
    }
}

function rememberAck(phase, at) {
    acked = { phase, at };
    try {
        if (ackSlot) sessionStorage.setItem(ackSlot, JSON.stringify(acked));
    } catch {
        // Kept for this page only.
    }
}

function schedule(ms) {
    clearTimeout(timer);
    timer = setTimeout(poll, ms);
}

function drawMap(points) {
    const L = window.L;
    if (!L || points.length === 0) return;
    const here = [latest.lat, latest.lng];
    if (!map) {
        $('map').hidden = false;
        map = L.map('map', { zoomControl: true }).setView(here, 16);
        L.tileLayer(TILES, {
            maxZoom: 19,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        }).addTo(map);
        // Live blue, the one colour that means "her location, coming in now".
        const live = getComputedStyle(document.documentElement).getPropertyValue('--live').trim() || '#1f5eff';
        trail = L.polyline([], { color: live, weight: 4, opacity: 0.5 }).addTo(map);
        ring = L.circle(here, { radius: 0, color: live, weight: 1, fillOpacity: 0.12 }).addTo(map);
        dot = L.circleMarker(here, { radius: 9, color: '#ffffff', weight: 3, fillColor: live, fillOpacity: 1 }).addTo(map);
    }
    if (!start) {
        // A hollow ring where the trail begins, the start mark of Fika's logo.
        const css = getComputedStyle(document.documentElement);
        const ink = css.getPropertyValue('--ink').trim() || '#141821';
        const ground = css.getPropertyValue('--ground').trim() || '#fbfbf9';
        start = L.circleMarker([path[0].lat, path[0].lng], { radius: 6, color: ink, weight: 3, fillColor: ground, fillOpacity: 1 }).addTo(map);
        dot.bringToFront();
    }
    for (const p of points) trail.addLatLng([p.lat, p.lng]);
    $('map-tools').hidden = path.length < 2;
    ring.setLatLng(here).setRadius(latest.acc ?? 0);
    dot.setLatLng(here);
    if (!map.getBounds().pad(-0.2).contains(here)) map.panTo(here);
}

// The same rule as on her phone: each name once, at most five, and one line for all those
// without a name.
async function openAcks(list) {
    const out = [];
    const named = new Set();
    let unnamed = false;
    for (const a of Array.isArray(list) ? list.slice(0, 50) : []) {
        if (typeof a?.body !== 'string' || !Number.isSafeInteger(a.at)) continue;
        if (!opened.has(a.body)) {
            let value = null;
            try {
                const name = cleanName((await openSealed(key, a.body, 'ack'))?.name);
                value = validName(name) ? name : '';
            } catch {
                // Does not open with this key: not shown.
            }
            opened.set(a.body, value);
        }
        const value = opened.get(a.body);
        if (value === null) continue;
        if (value) {
            if (named.has(value.toLowerCase()) || named.size >= 5) continue;
            named.add(value.toLowerCase());
        } else {
            if (unnamed) continue;
            unnamed = true;
        }
        out.push({ name: value, at: a.at });
    }
    return out;
}

function renderAcks(data) {
    const open = data.status === 'alert' || data.status === 'overdue';
    $('ack').hidden = !open;
    if (!open) return;
    $('ack-list').replaceChildren(
        ...acks.map((a) => {
            const line = document.createElement('div');
            line.className = 'line';
            line.dataset.mark = 'done';
            const dt = document.createElement('dt');
            dt.textContent = a.name ? t(`${a.name} ameona`, `${a.name} has seen it`) : t('Mtu mwenye link ameona', 'Someone with the link has seen it');
            const dd = document.createElement('dd');
            dd.textContent = clock.format(a.at);
            line.append(dt, dd);
            return line;
        })
    );
    $('ack-list').hidden = acks.length === 0;
    const done = acked?.phase === phaseOf(data);
    $('ack-form').hidden = done;
    $('ack-thanks').hidden = !done;
    const thanks = done
        ? t(`Asante. Ulibonyeza "Nimeona" saa ${clock.format(acked.at)}.`, `Thank you. You pressed "I have seen it" at ${clock.format(acked.at)}.`)
        : '';
    // A status line: changed only when the words change, so it is not read out on every poll.
    if ($('ack-thanks').textContent !== thanks) $('ack-thanks').textContent = thanks;
}

function ackProblem(text) {
    $('ack-problem').hidden = !text;
    $('ack-problem').textContent = text ?? '';
}

async function sendAck() {
    if ($('ack-send').disabled) return;
    const given = cleanName($('ack-name').value);
    if (given && !validName(given)) {
        ackProblem(t('Andika jina kwa herufi tu, bila namba wala alama.', 'Use letters only, with no numbers or symbols.'));
        return;
    }
    $('ack-send').disabled = true;
    ackProblem(null);
    try {
        const response = await fetch('/api/view/ack', {
            method: 'POST',
            headers: { Authorization: `Bearer ${link.viewToken}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ ack: await seal(key, { name: given }, 'ack') }),
            cache: 'no-store',
        });
        if (response.status === 201) {
            if (lastData) rememberAck(phaseOf(lastData), Date.now());
            acks = await openAcks((await response.json()).acks);
            if (lastData) render(lastData);
            return;
        }
        const code = (await response.json().catch(() => null))?.error;
        if (code === 'not_alert') {
            ackProblem(t('Hali imebadilika. Angalia juu.', 'Things have changed. See above.'));
            schedule(0);
        } else if (code === 'too_many') {
            ackProblem(t('Watu wengi wameshabonyeza hapa. Mpigie simu badala yake.', 'Many people have already pressed this. Call them instead.'));
        } else if (response.status === 429) {
            ackProblem(t('Subiri kidogo, kisha jaribu tena.', 'Wait a moment, then try again.'));
        } else {
            ackProblem(t('Haikutumwa. Jaribu tena.', 'It did not go through. Try again.'));
        }
    } catch {
        ackProblem(t('Hakuna mtandao. Jaribu tena.', 'No connection. Try again.'));
    } finally {
        $('ack-send').disabled = false;
    }
}

$('show-here').addEventListener('click', () => {
    if (map && latest) map.setView([latest.lat, latest.lng], Math.max(map.getZoom(), 16));
});
$('show-trail').addEventListener('click', () => {
    if (map && trail) map.fitBounds(trail.getBounds(), { padding: [24, 24], maxZoom: 17 });
});

// A ringing phone can give away someone who is hiding, so during an SOS the button says so. After
// the duress PIN it is not offered: whoever made her use it may be holding the phone, and the page
// asks for 112 instead.
function renderCall(data) {
    const offered = phone !== null && !(data.status === 'alert' && data.duress);
    $('call-them').hidden = !offered;
    $('call-them-hint').hidden = !offered || data.status !== 'alert';
    if (!offered) return;
    $('call-them').href = `tel:${phone}`;
    $('call-them').textContent = `${name ? t(`Mpigie ${name}`, `Call ${name}`) : t('Mpigie simu', 'Call them')}: ${showPhone(phone)}`;
    $('call-them-hint').textContent = t('Simu yake italia. Kama huenda amejificha, mtumie SMS badala yake.', 'Their phone will ring. If they may be hiding, text them instead.');
}

function distance(km) {
    if (km < 0.1) return t('chini ya km 0.1', 'under 0.1 km');
    const amount = km < 10 ? km.toFixed(1) : Math.round(km).toString();
    return t(`km ${amount}`, `${amount} km`);
}

$('ack-send').addEventListener('click', () => {
    sendAck();
});
$('ack-name').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') sendAck();
});

function render(data) {
    renderAcks(data);
    const who = name || t('Mtu wako', 'Your contact');
    const deadline = data.deadline ? clock.format(data.deadline) : '';

    if (data.status === 'ended') {
        const ended = clock.format(data.endedAt);
        show(
            'ended',
            t(`${who} yuko salama`, `${who} is safe`),
            t(
                `Alimaliza kushiriki mahali alipo saa ${ended}. Mahali alipopita pamefutwa.`,
                `They stopped sharing their location at ${ended}. The places they passed have been deleted.`
            )
        );
        $('map').hidden = true;
        $('map-tools').hidden = true;
        $('facts').hidden = true;
        $('actions').hidden = true;
        $('stale').hidden = true;
        return;
    }
    if (data.status === 'alert' && data.duress) {
        show(
            'alert',
            t(`${who} anahitaji msaada`, `${who} needs help`),
            t(
                'Alizima tahadhari kwa PIN ya hatari, kwa hiyo huenda amelazimishwa. Simu yake inaonyesha kwamba imezimwa, lakini mahali alipo panaendelea kuonekana hapa. Piga 112.',
                'They turned off the alert with a duress PIN, so they may have been forced to. Their phone shows it as off, but their location still shows here. Call 112.'
            )
        );
    } else if (data.status === 'alert') {
        show(
            'alert',
            t(`${who} anahitaji msaada`, `${who} needs help`),
            t(
                'Amebonyeza SOS. Mahali alipo panaonekana hapa chini. Kama yuko hatarini, piga 112.',
                'They pressed SOS. Their location shows below. If they are in danger, call 112.'
            )
        );
    } else if (data.status === 'overdue') {
        show(
            'overdue',
            t(`${who} hajathibitisha kufika salama`, `${who} has not confirmed arriving safely`),
            t(
                `Alitakiwa kuthibitisha kabla ya saa ${deadline}. Jaribu kumpigia simu. Usipompata, piga 112.`,
                `They were due to confirm by ${deadline}. Try calling them. If you cannot reach them, call 112.`
            )
        );
    } else {
        show(
            'watching',
            t(`${who} yuko safarini`, `${who} is on a trip`),
            t(
                `Anatarajia kufika kabla ya saa ${deadline}. Asipothibitisha kuwa amefika, utapata SMS.`,
                `They expect to arrive by ${deadline}. If they do not confirm it, you will get a text.`
            )
        );
    }

    $('actions').hidden = false;
    renderCall(data);
    if (!latest) {
        $('stale').hidden = false;
        $('stale').textContent = t(
            'Bado hatujapokea mahali alipo. Kama SMS uliyopokea ina link ya ramani, itumie kwa sasa.',
            'Their location has not come in yet. If the text you got has a map link, use that for now.'
        );
        return;
    }

    $('facts').hidden = false;
    $('updated').textContent = `${clock.format(latest.at)}, ${ago(latest.at)}`;
    $('accuracy').textContent = latest.acc === null ? '-' : t(`takriban mita ${Math.round(latest.acc)}`, `about ${Math.round(latest.acc)} metres`);
    $('battery').textContent = latest.bat === null ? '-' : `${Math.round(latest.bat * 100)}%`;
    $('maps').href = directionsUrl(latest);
    const moved = path.length > 1;
    $('trail-line').hidden = !moved;
    $('map-tools').hidden = !moved || !map;
    if (moved) {
        $('trail').textContent = t(`${distance(trailKm(path))} tangu saa ${clock.format(path[0].at)}`, `${distance(trailKm(path))} since ${clock.format(path[0].at)}`);
    }

    const quiet = Date.now() - latest.at > STALE_MS;
    $('place-line').dataset.mark = quiet ? 'failed' : 'live';
    $('stale').hidden = !quiet;
    if (quiet) {
        const amount = since(latest.at).amount;
        $('stale').textContent = t(
            `Hatujapokea mahali pake kwa ${amount}. Huenda simu yake haina mtandao, imezimwa au chaji imeisha.`,
            `No location from them for ${amount}. Their phone may have no signal, be switched off or have a flat battery.`
        );
    }
}

// Asks for what is new and shows it. Returns when to ask again, or null to stop asking.
async function update() {
    let response;
    try {
        response = await fetch(`/api/view?after=${after}`, {
            headers: { Authorization: `Bearer ${link.viewToken}` },
            cache: 'no-store',
        });
    } catch {
        if (lastData) render(lastData);
        return SLOW_MS;
    }
    if (response.status === 404) {
        showBoth(
            ['Link hii haifanyi kazi tena', 'Huenda imeisha muda wake, au haikunakiliwa yote.'],
            ['This link no longer works', 'It may have expired, or not all of it was copied.']
        );
        return null;
    }
    if (!response.ok) return SLOW_MS;

    const data = await response.json();
    if (!Array.isArray(data?.points)) throw new Error('Not an answer from this server');
    if (name === null) {
        try {
            const profile = await openSealed(key, data.profile, 'profile');
            name = typeof profile?.name === 'string' ? profile.name.slice(0, 40) : '';
            phone = validPhone(profile?.phone) ? profile.phone : null;
            useLang(profile?.lang);
        } catch {
            showBoth(BROKEN.sw, BROKEN.en);
            return null;
        }
    }

    const fresh = [];
    for (const point of data.points) {
        after = Math.max(after, point.id);
        try {
            const value = validPoint(await openSealed(key, point.body, 'point'));
            if (value) fresh.push({ ...value, at: point.at });
        } catch {
            // A point that does not open with this key is skipped, not shown.
        }
    }
    if (fresh.length > 0) latest = fresh[fresh.length - 1];
    path.push(...fresh);
    acks = await openAcks(data.acks);
    lastData = data;
    render(data);
    if (data.status === 'ended') return null;
    drawMap(fresh);
    return document.hidden ? SLOW_MS : FAST_MS;
}

// Whatever goes wrong in one round (a proxy's page instead of the answer, a cut-off body), the
// next round is still booked, so the page never freezes on an old location without saying so.
async function poll() {
    let next = SLOW_MS;
    try {
        next = await update();
    } catch {
        if (lastData) {
            try {
                render(lastData);
            } catch {
                // Shown as it was.
            }
        }
    }
    if (next !== null) schedule(next);
}

// A different link pasted into the same tab starts again from scratch.
window.addEventListener('hashchange', () => location.reload());

document.addEventListener('visibilitychange', () => {
    if (!document.hidden && lastData && lastData.status !== 'ended') schedule(0);
});

if (!link) {
    showBoth(
        ['Link hii haijakamilika', 'Fungua link yote kama ulivyoipokea kwenye SMS, pamoja na sehemu iliyo baada ya alama #.'],
        ['This link is incomplete', 'Open the whole link as it came in the text, including the part after the # sign.']
    );
} else if (!window.crypto?.subtle) {
    showBoth(
        ['Browser hii haiwezi kufungua link hii', 'Jaribu kuifungua kwa Chrome au Firefox iliyo mpya.'],
        ['This browser cannot open this link', 'Try a recent version of Chrome or Firefox.']
    );
} else {
    importKey(link.key).then(
        (imported) => {
            key = imported;
            loadAcked().finally(poll);
        },
        () => showBoth(BROKEN.sw, BROKEN.en)
    );
}
