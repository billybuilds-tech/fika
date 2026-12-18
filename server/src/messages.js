// Text messages the server sends to her contacts. Only characters from the GSM 03.38 alphabet are
// used, so a message costs 153 characters per part instead of 67.

const clock = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Africa/Dar_es_Salaam',
});

const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Dar_es_Salaam' });

export const formatClock = (ms) => clock.format(ms);

// The calendar day in Tanzania, used for the daily text message limit.
export const tanzaniaDay = (ms) => day.format(ms);

export function overdueMessage(name, deadline, link) {
    return (
        `Fika: ${name} alitakiwa kuthibitisha kuwa amefika salama kabla ya saa ${formatClock(deadline)}, ` +
        `lakini hajafanya hivyo. Angalia alipo: ${link} Usipompata, piga 112.`
    );
}

export function alertMessage(name, link) {
    return `Fika: ${name} amebonyeza SOS na anahitaji msaada sasa. Angalia alipo: ${link} Kama yuko hatarini, piga 112.`;
}

// She stopped the alert with her duress PIN. Her phone shows it as over; it is not, and anything
// she says now may be said under pressure.
export function duressMessage(name, link) {
    return (
        `Fika: ${name} amezima tahadhari kwa PIN ya hatari, kwa hiyo huenda amelazimishwa. ` +
        `Bado unaweza kuona alipo: ${link} Usiamini ujumbe kwamba yuko salama kabla ya kuongea naye. Piga 112.`
    );
}

export function safeMessage(name) {
    return `Fika: ${name} amethibitisha kuwa yuko salama. Asante kwa kumfuatilia.`;
}

// Numbers in logs keep the country code and the last two digits only.
export const maskNumber = (number) => `${number.slice(0, 4)}******${number.slice(-2)}`;
