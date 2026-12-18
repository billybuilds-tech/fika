import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { directionsUrl, showPhone, trailKm, validPhone } from '../public/place.js';

// About 111 m per 0.001 degree of latitude.
const at = (lat, acc = 10) => ({ lat, lng: 39.28, acc });

describe('her number on the page', () => {
    test('is used only in the form the app stores', () => {
        assert.equal(validPhone('+255712345678'), true);
        assert.equal(validPhone('+255612345678'), true);
        for (const bad of ['0712345678', '+254712345678', '+25571234567', '+2557123456789', 'tel:+255712345678', '+255712345678\n', 7, null]) {
            assert.equal(validPhone(bad), false, String(bad));
        }
    });

    test('is shown the way people write it', () => {
        assert.equal(showPhone('+255712345678'), '0712 345 678');
    });
});

describe('the trail', () => {
    test('adds up real steps', () => {
        const km = trailKm([at(-6.8), at(-6.801), at(-6.802), at(-6.803)]);
        assert.ok(Math.abs(km - 0.333) < 0.005, String(km));
    });

    test('ignores a phone wandering in place', () => {
        const still = [at(-6.8, 15), at(-6.80005, 15), at(-6.79998, 15), at(-6.80008, 15), at(-6.8, 15)];
        assert.equal(trailKm(still), 0);
    });

    test('counts slow walking once it adds up past the noise', () => {
        // Steps of about 11 m, each under the 20 m of noise, add up to about 111 m.
        const slow = Array.from({ length: 11 }, (_, i) => at(-6.8 - i * 0.0001));
        assert.ok(Math.abs(trailKm(slow) - 0.111) < 0.03, String(trailKm(slow)));
    });

    test('leaves out points less sure than 100 m', () => {
        assert.equal(trailKm([at(-6.8), at(-6.9, 500), at(-6.8)]), 0);
    });

    test('is zero for one point or none', () => {
        assert.equal(trailKm([]), 0);
        assert.equal(trailKm([at(-6.8)]), 0);
    });
});

test('directions go to her last location', () => {
    assert.equal(directionsUrl({ lat: -6.81234, lng: 39.28765 }), 'https://www.google.com/maps/dir/?api=1&destination=-6.81234,39.28765');
    assert.equal(directionsUrl({ lat: -6.8064, lng: 39.267599999999995 }), 'https://www.google.com/maps/dir/?api=1&destination=-6.8064,39.2676');
});
