import { setLang } from '../i18n';
import { sosMessage, safeMessage, tripMessage } from '../messages';
import { cleanName, validName } from '../names';
import { normalizePhone, ownPhone, showPhone } from '../phone';
import { lockoutMs, makePinRecord, pinMatches, pinProblem } from '../pin';

jest.mock('expo-crypto', () => ({
    getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)),
}));

describe('phone numbers', () => {
    it.each([
        ['0712345678', '+255712345678'],
        ['0712 345 678', '+255712345678'],
        ['+255 712 345 678', '+255712345678'],
        ['255712345678', '+255712345678'],
        ['712345678', '+255712345678'],
        ['0655-000-111', '+255655000111'],
    ])('reads %s as %s', (input, expected) => {
        expect(normalizePhone(input)).toBe(expected);
    });

    it.each(['0222123456', '+254712345678', '071234567', '07123456789', 'abc', '', '+255 812 345 678'])('refuses %s', (input) => {
        expect(normalizePhone(input)).toBeNull();
    });

    it('shows a number the way people write it', () => {
        expect(showPhone('+255712345678')).toBe('0712 345 678');
    });

    it('takes her own number as optional', () => {
        expect(ownPhone('')).toBe('');
        expect(ownPhone('   ')).toBe('');
        expect(ownPhone('0754 000 111')).toBe('+255754000111');
        expect(ownPhone('0222 123 456')).toBeNull();
    });
});

describe('names', () => {
    it.each(['Asha', "Mwanaid'i", 'Al-Amin Juma', 'Zoë'])('accepts %s', (name) => {
        expect(validName(name)).toBe(true);
    });

    it.each(['', '   ', 'Asha2', 'asha.com', 'Asha/Juma', 'A'.repeat(41), 'Asha <b>'])('refuses %s', (name) => {
        expect(validName(name)).toBe(false);
    });

    it('tidies spaces', () => {
        expect(cleanName('  Asha   Mussa ')).toBe('Asha Mussa');
    });
});

describe('PIN', () => {
    it.each(['1234', '4321', '0000', '777777', '123', '1234567', '12a4'])('refuses %s', (pin) => {
        expect(pinProblem(pin)).not.toBeNull();
    });

    it.each(['2580', '1397', '904512'])('accepts %s', (pin) => {
        expect(pinProblem(pin)).toBeNull();
    });

    it('matches the right PIN only', async () => {
        const record = await makePinRecord('2580');
        expect(record.hash).not.toContain('2580');
        await expect(pinMatches('2580', record)).resolves.toBe(true);
        await expect(pinMatches('2581', record)).resolves.toBe(false);
    });

    it('waits longer after each wrong try past five, up to 15 minutes', () => {
        expect([0, 4, 5, 6, 7, 20].map(lockoutMs)).toEqual([0, 0, 30_000, 60_000, 120_000, 900_000]);
    });
});

describe('text messages', () => {
    const link = 'https://fika.example/v#AAAAAAAAAAAAAAAAAAAAAA.' + 'B'.repeat(43);

    it('puts the place, the live link and the police number in an SOS', () => {
        const at = new Date(2026, 11, 18, 14, 5).getTime();
        const text = sosMessage('Asha', link, { lat: -6.812345678, lng: 39.287654321, at });
        expect(text).toContain('SOS kutoka kwa Asha');
        expect(text).toContain('saa 14:05');
        expect(text).toContain('https://maps.google.com/?q=-6.81235,39.28765');
        expect(text).toContain(link);
        expect(text).toContain('112');
    });

    it('still sends the live link when there is no place yet', () => {
        const text = sosMessage('Asha', link, null);
        expect(text).not.toContain('maps.google');
        expect(text).toContain(link);
    });

    it('sends the map without a live link when the app has no server', () => {
        const text = sosMessage('Asha', null, { lat: -6.8, lng: 39.2, at: Date.now() });
        expect(text).toContain('maps.google');
        expect(text).not.toContain('Ona nilipo');
        expect(text).toContain('112');
    });

    it('uses only characters from the GSM alphabet, in both languages', () => {
        const gsm = /^[A-Za-z0-9 @£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà]*$/;
        const at = Date.now();
        for (const lang of ['sw', 'en'] as const) {
            setLang(lang);
            for (const text of [sosMessage('Asha', link, { lat: 1, lng: 2, at }), safeMessage('Asha'), tripMessage('Asha', link, at)]) {
                expect(text).toMatch(gsm);
            }
        }
        setLang('sw');
    });

    describe('in English', () => {
        beforeAll(() => setLang('en'));
        afterAll(() => setLang('sw'));

        it('says the same things', () => {
            const at = new Date(2026, 11, 18, 14, 5).getTime();
            const text = sosMessage('Asha', link, { lat: -6.812345678, lng: 39.287654321, at });
            expect(text).toContain('SOS from Asha');
            expect(text).toContain('at 14:05');
            expect(text).toContain('https://maps.google.com/?q=-6.81235,39.28765');
            expect(text).toContain(link);
            expect(text).toContain('call 112');
            expect(text).not.toMatch(/nahitaji|piga/);
            expect(sosMessage('Asha', null, null)).not.toContain('See where I am');
            expect(tripMessage('Asha', link, at)).toContain('before 14:05');
            expect(safeMessage('Asha')).toBe('Asha here: I am safe now. Thank you for looking out for me.');
        });

        it('explains a weak PIN', () => {
            expect(pinProblem('12')).toBe('The PIN needs 4 to 6 digits.');
            expect(pinProblem('1234')).toBe('Do not use digits in a row like 1234.');
        });
    });
});
