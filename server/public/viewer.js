import { importKey, openSealed, parseFragment, validPoint } from './seal.js';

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

// "dakika 7" or "saa 2": how long ago, without the "ago".
function since(ms) {
    const minutes = Math.max(1, Math.floor((Date.now() - ms) / 60000));
    if (minutes < 60) return { amount: `dakika ${minutes}`, one: minutes === 1 };
    const hours = Math.floor(minutes / 60);
    return { amount: `saa ${hours}`, one: hours === 1 };
}

function ago(ms) {
    if (Date.now() - ms < 60000) return 'sasa hivi';
    const { amount, one } = since(ms);
    return `${amount} ${one ? 'iliyopita' : 'zilizopita'}`;
}

function show(state, headline, detail = '') {
    $('status').dataset.state = state;
    $('headline').textContent = headline;
    $('detail').textContent = detail;
}

const link = parseFragment(location.hash);
let key = null;
let name = null;
let after = 0;
let timer = null;
let map = null;
let trail = null;
let ring = null;
let dot = null;
let latest = null;
let lastData = null;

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
    for (const p of points) trail.addLatLng([p.lat, p.lng]);
    ring.setLatLng(here).setRadius(latest.acc ?? 0);
    dot.setLatLng(here);
    if (!map.getBounds().pad(-0.2).contains(here)) map.panTo(here);
}

function render(data) {
    const who = name || 'Mtu wako';
    const deadline = data.deadline ? clock.format(data.deadline) : '';

    if (data.status === 'ended') {
        show('ended', `${who} yuko salama`, `Alimaliza kushiriki mahali alipo saa ${clock.format(data.endedAt)}. Mahali alipopita pamefutwa.`);
        $('map').hidden = true;
        $('facts').hidden = true;
        $('actions').hidden = true;
        $('stale').hidden = true;
        return;
    }
    if (data.status === 'alert' && data.duress) {
        show(
            'alert',
            `${who} anahitaji msaada`,
            'Alizima tahadhari kwa PIN ya hatari, kwa hiyo huenda amelazimishwa. Simu yake inaonyesha kwamba imezimwa, lakini mahali alipo panaendelea kuonekana hapa. Piga 112.'
        );
    } else if (data.status === 'alert') {
        show('alert', `${who} anahitaji msaada`, 'Amebonyeza SOS. Mahali alipo panaonekana hapa chini. Kama yuko hatarini, piga 112.');
    } else if (data.status === 'overdue') {
        show('overdue', `${who} hajathibitisha kufika salama`, `Alitakiwa kuthibitisha kabla ya saa ${deadline}. Jaribu kumpigia simu. Usipompata, piga 112.`);
    } else {
        show('watching', `${who} yuko safarini`, `Anatarajia kufika kabla ya saa ${deadline}. Asipothibitisha kuwa amefika, utapata SMS.`);
    }

    $('actions').hidden = false;
    if (!latest) {
        $('stale').hidden = false;
        $('stale').textContent = 'Bado hatujapokea mahali alipo. Kama SMS uliyopokea ina link ya ramani, itumie kwa sasa.';
        return;
    }

    $('facts').hidden = false;
    $('updated').textContent = `${clock.format(latest.at)}, ${ago(latest.at)}`;
    $('accuracy').textContent = latest.acc === null ? '-' : `takriban mita ${Math.round(latest.acc)}`;
    $('battery').textContent = latest.bat === null ? '-' : `${Math.round(latest.bat * 100)}%`;
    $('maps').href = `https://www.google.com/maps/search/?api=1&query=${latest.lat},${latest.lng}`;

    const quiet = Date.now() - latest.at > STALE_MS;
    $('place-line').dataset.mark = quiet ? 'failed' : 'live';
    $('stale').hidden = !quiet;
    if (quiet) {
        $('stale').textContent = `Hatujapokea mahali pake kwa ${since(latest.at).amount}. Huenda simu yake haina mtandao, imezimwa au chaji imeisha.`;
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
        show('missing', 'Link hii haifanyi kazi tena', 'Huenda imeisha muda wake, au haikunakiliwa yote.');
        return null;
    }
    if (!response.ok) return SLOW_MS;

    const data = await response.json();
    if (!Array.isArray(data?.points)) throw new Error('Not an answer from this server');
    if (name === null) {
        try {
            const profile = await openSealed(key, data.profile, 'profile');
            name = typeof profile?.name === 'string' ? profile.name.slice(0, 40) : '';
        } catch {
            show('missing', 'Link hii haifunguki', 'Sehemu ya link iliyo baada ya alama # haijakamilika au imebadilika.');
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
    show('missing', 'Link hii haijakamilika', 'Fungua link yote kama ulivyoipokea kwenye SMS, pamoja na sehemu iliyo baada ya alama #.');
} else if (!window.crypto?.subtle) {
    show('missing', 'Browser hii haiwezi kufungua link hii', 'Jaribu kuifungua kwa Chrome au Firefox iliyo mpya.');
} else {
    importKey(link.key).then(
        (imported) => {
            key = imported;
            poll();
        },
        () => show('missing', 'Link hii haifunguki', 'Sehemu ya link iliyo baada ya alama # haijakamilika au imebadilika.')
    );
}
