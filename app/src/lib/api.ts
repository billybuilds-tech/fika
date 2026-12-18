import { API_URL } from './config';
import type { Status } from './storage';

export interface ServerState {
    kind: 'sos' | 'trip';
    status: Status;
    deadline: number | null;
    notified: boolean;
    // The session was ended with the duress PIN, and the server knows.
    duress: boolean;
    endedAt: number | null;
    // Contacts who pressed "Nimeona" on the page, sealed with the session key. Missing from a
    // server older than the feature.
    acks?: { at: number; body: string }[];
    // The server has heard that her battery is low, and has texted her contacts about it. Both
    // missing from a server older than the feature.
    lowBattery?: boolean;
    batteryTold?: boolean;
}

export class ApiError extends Error {
    constructor(
        readonly status: number,
        readonly code: string
    ) {
        super(`${status} ${code}`);
    }
}

async function request<T>(path: string, method: string, token: string, body?: unknown, timeoutMs = 10_000): Promise<T> {
    if (!API_URL) throw new ApiError(0, 'no_server');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
        response = await fetch(`${API_URL}${path}`, {
            method,
            headers: {
                Authorization: `Bearer ${token}`,
                ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
            },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: controller.signal,
        });
    } catch {
        throw new ApiError(0, 'offline');
    } finally {
        clearTimeout(timer);
    }
    let data: unknown = null;
    try {
        data = await response.json();
    } catch {
        // An empty or broken body is handled by the status below.
    }
    if (!response.ok) {
        const code = typeof (data as { error?: unknown })?.error === 'string' ? (data as { error: string }).error : 'error';
        throw new ApiError(response.status, code);
    }
    return data as T;
}

// Who the server texts, and with what: needed for a trip, sent with an SOS too.
export interface Notify {
    name: string;
    contacts: string[];
    link: string;
    // The language of the texts the server sends her contacts.
    lang: 'sw' | 'en';
}

export interface CreateBody {
    kind: 'sos' | 'trip';
    viewHash: string;
    profile: string;
    deadline?: number;
    notify?: Notify;
}

export const createSession = (writeToken: string, body: CreateBody) => request<ServerState>('/api/session', 'PUT', writeToken, body);
export const sendPoints = (writeToken: string, points: string[]) =>
    request<ServerState>('/api/session/points', 'POST', writeToken, { points });
export const readState = (writeToken: string) => request<ServerState>('/api/session', 'GET', writeToken);
export const raiseAlert = (writeToken: string) => request<ServerState>('/api/session', 'PATCH', writeToken, { status: 'alert' });
export const raiseDuress = (writeToken: string) => request<ServerState>('/api/session', 'PATCH', writeToken, { duress: true });
export const reportLowBattery = (writeToken: string) => request<ServerState>('/api/session', 'PATCH', writeToken, { lowBattery: true });
export const moveDeadline = (writeToken: string, deadline: number) =>
    request<ServerState>('/api/session', 'PATCH', writeToken, { deadline });
export const endSession = (writeToken: string) => request<ServerState>('/api/session', 'DELETE', writeToken);
