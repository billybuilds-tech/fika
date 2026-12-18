// Text messages the server sends to her contacts, in the language she uses the app in: 'sw' or
// 'en'. Only characters from the GSM 03.38 alphabet are used, so a message costs 153 characters
// per part instead of 67. The English ones say "they" because the server does not know more.

const clock = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Africa/Dar_es_Salaam',
});

const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Dar_es_Salaam' });

export const LANGS = ['sw', 'en'];

export const formatClock = (ms) => clock.format(ms);

// The calendar day in Tanzania, used for the daily text message limit.
export const tanzaniaDay = (ms) => day.format(ms);

export function overdueMessage(name, deadline, link, lang = 'sw') {
    const time = formatClock(deadline);
    if (lang === 'en') {
        return `Fika: ${name} was due to confirm arriving safely by ${time}, but has not. See where they are: ${link} If you cannot reach them, call 112.`;
    }
    return (
        `Fika: ${name} alitakiwa kuthibitisha kuwa amefika salama kabla ya saa ${time}, ` +
        `lakini hajafanya hivyo. Angalia alipo: ${link} Usipompata, piga 112.`
    );
}

export function alertMessage(name, link, lang = 'sw') {
    if (lang === 'en') {
        return `Fika: ${name} pressed SOS and needs help now. See where they are: ${link} If they are in danger, call 112.`;
    }
    return `Fika: ${name} amebonyeza SOS na anahitaji msaada sasa. Angalia alipo: ${link} Kama yuko hatarini, piga 112.`;
}

// She stopped the alert with her duress PIN. Her phone shows it as over; it is not, and anything
// she says now may be said under pressure.
export function duressMessage(name, link, lang = 'sw') {
    if (lang === 'en') {
        return (
            `Fika: ${name} turned off the alert with a duress PIN and may have been forced to. ` +
            `You can still see where they are: ${link} Do not trust a message that they are safe until you talk to them. Call 112.`
        );
    }
    return (
        `Fika: ${name} amezima tahadhari kwa PIN ya hatari, kwa hiyo huenda amelazimishwa. ` +
        `Bado unaweza kuona alipo: ${link} Usiamini ujumbe kwamba yuko salama kabla ya kuongea naye. Piga 112.`
    );
}

// Her phone is about to die. On a trip still running (deadline given) they learn that the
// server will text them at the deadline even if the phone is dead; during an alert, that the map
// keeps the last place it got.
// On a trip the text names no clock time: she can still add time to the trip after it goes out,
// and nobody would tell her contacts the new one.
export function batteryMessage(name, link, trip, lang = 'sw') {
    if (trip) {
        if (lang === 'en') {
            return (
                `Fika: ${name}'s phone battery is low and may die during their trip. ` +
                `If their trip time runs out before they confirm arriving safely, Fika will text you. See where they are: ${link}`
            );
        }
        return (
            `Fika: Chaji ya simu ya ${name} iko chini na huenda ikazima akiwa safarini. ` +
            `Muda wa safari ukiisha kabla hajathibitisha kuwa amefika salama, Fika itawatumia SMS. Angalia alipo: ${link}`
        );
    }
    if (lang === 'en') {
        return `Fika: ${name}'s phone battery is low and may die soon. The map will show the last place the phone sent: ${link} If they are in danger, call 112.`;
    }
    return `Fika: Chaji ya simu ya ${name} iko chini na huenda ikazima. Ramani itaonyesha mahali pa mwisho simu ilipotuma: ${link} Kama yuko hatarini, piga 112.`;
}

export function safeMessage(name, lang = 'sw') {
    if (lang === 'en') return `Fika: ${name} has confirmed they are safe. Thank you for looking out for them.`;
    return `Fika: ${name} amethibitisha kuwa yuko salama. Asante kwa kumfuatilia.`;
}

// Numbers in logs keep the country code and the last two digits only.
export const maskNumber = (number) => `${number.slice(0, 4)}******${number.slice(-2)}`;
