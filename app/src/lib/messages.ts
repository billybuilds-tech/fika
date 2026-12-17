// Text messages the phone fills in for the person to send. They go out from their own number,
// so they speak in the first person. Only GSM characters, so each part holds 153 of them.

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
    const where = place ? ` Nilikuwa hapa saa ${clock(place.at)}: ${mapLink(place)}` : '';
    const live = link ? ` Ona nilipo sasa hivi: ${link}` : '';
    return `SOS kutoka kwa ${name}: nahitaji msaada sasa.${where}${live} Usiponipata, piga 112.`;
}

export function safeMessage(name: string): string {
    return `${name} hapa: niko salama sasa. Asante kwa kunifuatilia.`;
}

export function tripMessage(name: string, link: string, deadline: number): string {
    return (
        `${name} hapa: nimeanza safari na nitathibitisha kufika kabla ya saa ${clock(deadline)}. ` +
        `Nisipothibitisha, utapata SMS. Unaweza kuona nilipo hapa: ${link}`
    );
}
