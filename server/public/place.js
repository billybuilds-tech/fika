// Small pure helpers for the contacts' page, kept out of viewer.js so the server's tests can run
// them.

// Her own number, put in the sealed profile by her phone when she gave one. Only a Tanzanian
// mobile number in the form the app stores is used for the call button.
const PHONE = /^\+255[67]\d{8}$/;
export const validPhone = (value) => typeof value === 'string' && PHONE.test(value);

// +255712345678 → 0712 345 678, the way people write it.
export const showPhone = (phone) => `0${phone.slice(4, 7)} ${phone.slice(7, 10)} ${phone.slice(10)}`;

// Directions in Google Maps from wherever the contact is to her last location. Five decimals is
// about a metre, as precise as the phone sends.
const fixed = (degrees) => Number(degrees.toFixed(5));
export const directionsUrl = (point) => `https://www.google.com/maps/dir/?api=1&destination=${fixed(point.lat)},${fixed(point.lng)}`;

function kmBetween(a, b) {
    const rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad;
    const dLng = (b.lng - a.lng) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// How far the trail goes, in km. A phone that stands still reports a position that wanders by
// about its accuracy, so a step counts only once it is longer than the two points' accuracy
// together, and points less sure than 100 m are left out.
export function trailKm(points) {
    let total = 0;
    let from = null;
    for (const p of points) {
        if (p.acc !== null && p.acc > 100) continue;
        if (from) {
            const step = kmBetween(from, p);
            if (step * 1000 <= (from.acc ?? 20) + (p.acc ?? 20)) continue;
            total += step;
        }
        from = p;
    }
    return total;
}
