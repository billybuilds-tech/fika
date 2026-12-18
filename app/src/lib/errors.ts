import { ApiError } from './api';
import { t } from './i18n';

export interface Problem {
    title: string;
    body: string;
}

// Turns a failed call into words: what went wrong and what to do about it.
export function explain(error: unknown): Problem {
    if (error instanceof ApiError) {
        if (error.code === 'no_server') {
            return {
                title: t('Hakuna huduma ya kufuatilia', 'No tracking service'),
                body: t(
                    'Toleo hili la app halina huduma hiyo. SOS kwa SMS bado inafanya kazi.',
                    'This version of the app does not have it. SOS by text still works.'
                ),
            };
        }
        if (error.status === 0) {
            return {
                title: t('Hakuna mtandao', 'No connection'),
                body: t('Hakikisha data au Wi-Fi imewashwa, kisha jaribu tena.', 'Make sure mobile data or Wi-Fi is on, then try again.'),
            };
        }
        if (error.status === 429) {
            return {
                title: t('Subiri kidogo', 'Wait a moment'),
                body: t(
                    'Kumekuwa na maombi mengi kwa muda mfupi. Jaribu tena baada ya dakika moja.',
                    'There were too many requests in a short time. Try again in a minute.'
                ),
            };
        }
        if (error.status === 409) {
            return {
                title: t('Hali imebadilika', 'Something changed'),
                body: t('Rudi kwenye skrini kuu uone hali ya sasa.', 'Go back to the main screen to see where things stand now.'),
            };
        }
        if (error.status >= 500) {
            return {
                title: t('Huduma ina tatizo kwa sasa', 'The service has a problem right now'),
                body: t('Jaribu tena baada ya muda mfupi.', 'Try again in a little while.'),
            };
        }
        return {
            title: t('Imeshindikana', 'That did not work'),
            body: t(`Huduma imekataa ombi hili (${error.code}). Jaribu tena.`, `The service refused this request (${error.code}). Try again.`),
        };
    }
    return { title: t('Imeshindikana', 'That did not work'), body: t('Kuna kitu hakikwenda sawa. Jaribu tena.', 'Something went wrong. Try again.') };
}
