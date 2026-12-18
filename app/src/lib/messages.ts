import { t } from './i18n';

// Text messages the phone fills in for the person to send. They go out from their own number,
// so they speak in the first person, in the language she picked. Only GSM characters, so each
// part holds 153 of them.

export interface Place {
    lat: number;
    lng: number;
    at: number;
}

const two = (n: number) => String(n).padStart(2, '0');

export function clock(ms: number): string {
    const d = new Date(ms);
    return `${two(d.getHours())}:${two(d.getMinutes())}`;
}

export const mapLink = (place: Place) => `https://maps.google.com/?q=${place.lat.toFixed(5)},${place.lng.toFixed(5)}`;

// The link is missing when the app was built without a server; the map from the first fix
// still goes out.
export function sosMessage(name: string, link: string | null, place: Place | null): string {
    const where = place ? t(` Nilikuwa hapa saa ${clock(place.at)}: `, ` I was here at ${clock(place.at)}: `) + mapLink(place) : '';
    const live = link ? t(' Ona nilipo sasa hivi: ', ' See where I am right now: ') + link : '';
    return t(
        `SOS kutoka kwa ${name}: nahitaji msaada sasa.${where}${live} Usiponipata, piga 112.`,
        `SOS from ${name}: I need help now.${where}${live} If you cannot reach me, call 112.`
    );
}

export function safeMessage(name: string): string {
    return t(`${name} hapa: niko salama sasa. Asante kwa kunifuatilia.`, `${name} here: I am safe now. Thank you for looking out for me.`);
}

export function tripMessage(name: string, link: string, deadline: number): string {
    return t(
        `${name} hapa: nimeanza safari na nitathibitisha kufika kabla ya saa ${clock(deadline)}. ` +
            `Nisipothibitisha, utapata SMS. Unaweza kuona nilipo hapa: ${link}`,
        `${name} here: I have started a trip and will confirm I arrived before ${clock(deadline)}. ` +
            `If I do not, you will get a text. You can see where I am here: ${link}`
    );
}
