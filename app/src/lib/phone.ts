import { t } from './i18n';

// Tanzanian mobile numbers only, because the server only texts those. Accepts the ways people
// write them (0712 345 678, +255 712 345 678, 255712345678, 712345678) and returns +255712345678.
export function normalizePhone(input: string): string | null {
    const digits = input.replace(/[\s\-().]/g, '');
    const match = /^(?:\+?255|0)?([67]\d{8})$/.exec(digits);
    return match ? `+255${match[1]}` : null;
}

// +255712345678 → 0712 345 678
export function showPhone(phone: string): string {
    const local = phone.slice(4);
    return `0${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
}

// Her own number is optional. Returns '' for none, the number as +255..., or null when what she
// typed is not a Tanzanian mobile number.
export function ownPhone(input: string): string | null {
    return input.trim() === '' ? '' : normalizePhone(input);
}

export const ownPhoneError = () =>
    t('Andika namba ya simu ya Tanzania, kama 0712 345 678, au iache wazi.', 'Enter a Tanzanian phone number, like 0712 345 678, or leave it empty.');

export const ownPhoneHelp = () =>
    t('Si lazima. Watu wako wataona kitufe cha kukupigia kwenye ukurasa wa ramani.', 'Optional. Your contacts get a button to call you on the map page.');
