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
