const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const LOOKUP = new Map([...ALPHABET].map((char, index) => [char, index]));

export function toBase64url(bytes: Uint8Array): string {
    let out = '';
    for (let i = 0; i < bytes.length; i += 3) {
        const a = bytes[i];
        const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
        const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
        const bits = (a << 16) | (b << 8) | c;
        out += ALPHABET[(bits >> 18) & 63] + ALPHABET[(bits >> 12) & 63];
        if (i + 1 < bytes.length) out += ALPHABET[(bits >> 6) & 63];
        if (i + 2 < bytes.length) out += ALPHABET[bits & 63];
    }
    return out;
}

export function fromBase64url(text: string): Uint8Array {
    if (text.length % 4 === 1) throw new Error('Not base64url');
    const out = new Uint8Array(Math.floor((text.length * 3) / 4));
    let bits = 0;
    let count = 0;
    let index = 0;
    for (const char of text) {
        const value = LOOKUP.get(char);
        if (value === undefined) throw new Error('Not base64url');
        bits = (bits << 6) | value;
        count += 6;
        if (count >= 8) {
            count -= 8;
            out[index] = (bits >> count) & 255;
            index += 1;
        }
    }
    return out;
}
