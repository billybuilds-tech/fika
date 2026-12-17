import { ApiError } from './api';

export interface Problem {
    title: string;
    body: string;
}

// Turns a failed call into words: what went wrong and what to do about it.
export function explain(error: unknown): Problem {
    if (error instanceof ApiError) {
        if (error.code === 'no_server') {
            return { title: 'Hakuna huduma ya kufuatilia', body: 'Toleo hili la app halina huduma hiyo. SOS kwa SMS bado inafanya kazi.' };
        }
        if (error.status === 0) {
            return { title: 'Hakuna mtandao', body: 'Hakikisha data au Wi-Fi imewashwa, kisha jaribu tena.' };
        }
        if (error.status === 429) {
            return { title: 'Subiri kidogo', body: 'Kumekuwa na maombi mengi kwa muda mfupi. Jaribu tena baada ya dakika moja.' };
        }
        if (error.status === 409) {
            return { title: 'Hali imebadilika', body: 'Rudi kwenye skrini kuu uone hali ya sasa.' };
        }
        if (error.status >= 500) {
            return { title: 'Huduma ina tatizo kwa sasa', body: 'Jaribu tena baada ya muda mfupi.' };
        }
        return { title: 'Imeshindikana', body: `Huduma imekataa ombi hili (${error.code}). Jaribu tena.` };
    }
    return { title: 'Imeshindikana', body: 'Kuna kitu hakikwenda sawa. Jaribu tena.' };
}
