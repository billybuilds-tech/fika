import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { alertMessage, batteryMessage, duressMessage, LANGS, overdueMessage, safeMessage } from '../src/messages.js';

// GSM 03.38, the basic set. One character outside it and the whole message is sent as UCS-2,
// at 67 characters a part instead of 153.
const GSM = /^[A-Za-z0-9 @£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà]*$/;
const link = 'https://fika.example/v#AAAAAAAAAAAAAAAAAAAAAA.' + 'B'.repeat(43);
const deadline = Date.UTC(2026, 11, 18, 11, 5);

describe('text messages', () => {
    for (const lang of LANGS) {
        test(`use only GSM characters and fit in two parts (${lang})`, () => {
            const texts = [
                overdueMessage('Asha Mussa', deadline, link, lang),
                alertMessage('Asha Mussa', link, lang),
                duressMessage('Asha Mussa', link, lang),
                batteryMessage('Asha Mussa', link, true, lang),
                batteryMessage('Asha Mussa', link, false, lang),
                safeMessage('Asha Mussa', lang),
            ];
            for (const text of texts) {
                assert.match(text, GSM);
                assert.ok(text.length <= 2 * 153, `${text.length} characters: ${text}`);
            }
        });
    }

    test('give the deadline in Tanzanian time', () => {
        assert.match(overdueMessage('Asha', deadline, link, 'sw'), /saa 14:05/);
        assert.match(overdueMessage('Asha', deadline, link, 'en'), /by 14:05/);
    });

    test('name no time in the low-battery text, since she can still add time to the trip', () => {
        for (const lang of LANGS) {
            for (const trip of [true, false]) assert.doesNotMatch(batteryMessage('Asha', link, trip, lang), /\d:\d\d/);
        }
        assert.match(batteryMessage('Asha', link, true, 'sw'), /Muda wa safari ukiisha/);
        assert.match(batteryMessage('Asha', link, true, 'en'), /trip time runs out/);
    });

    test('fall back to Swahili', () => {
        assert.equal(safeMessage('Asha'), safeMessage('Asha', 'sw'));
        assert.match(alertMessage('Asha', link, undefined), /amebonyeza SOS/);
    });
});
