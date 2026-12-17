// The same rule the server uses for the name in its text messages: letters, spaces, apostrophes
// and hyphens, at most 40. No digits, dots or slashes, so a name can never hold a link.

let letters: RegExp;
try {
    letters = new RegExp("^\\p{L}[\\p{L}\\p{M}' -]{0,39}$", 'u');
} catch {
    // An engine without Unicode property escapes gets a stricter rule rather than none.
    letters = /^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ' -]{0,39}$/;
}

export function cleanName(input: string): string {
    return input.normalize('NFC').trim().replace(/\s+/g, ' ');
}

export function validName(input: string): boolean {
    return letters.test(cleanName(input));
}
