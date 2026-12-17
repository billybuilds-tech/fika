// Settings come from environment variables. Anything that would make the server unsafe in
// production (plain http links, no vault key) stops it from starting instead of being guessed.

const KEY = /^[A-Za-z0-9_-]{43}$/;

function origin(value, name) {
    let url;
    try {
        url = new URL(value);
    } catch {
        throw new Error(`${name} must be a full URL such as https://salama.example.com`);
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error(`${name} must use http or https`);
    if (url.origin !== value.replace(/\/+$/, '')) throw new Error(`${name} must not have a path, query or fragment`);
    return url.origin;
}

function whole(value, name, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
    const number = Number(value);
    if (!Number.isInteger(number) || number < min || number > max) {
        throw new Error(`${name} must be a whole number from ${min} to ${max}`);
    }
    return number;
}

export function loadConfig(env = process.env) {
    const production = env.NODE_ENV === 'production';
    const port = whole(env.PORT ?? 8080, 'PORT', { max: 65535 });
    const publicUrl = origin(env.PUBLIC_URL ?? `http://localhost:${port}`, 'PUBLIC_URL');
    if (production && !publicUrl.startsWith('https://')) {
        throw new Error('PUBLIC_URL must use https in production, or the links would travel in the clear');
    }

    const vaultKey = env.VAULT_KEY || null;
    if (vaultKey && !KEY.test(vaultKey)) {
        throw new Error('VAULT_KEY must be 32 random bytes written as base64url (43 characters)');
    }
    if (production && !vaultKey) {
        throw new Error('VAULT_KEY is required in production, or trips would be lost on every restart');
    }

    const provider = env.SMS_PROVIDER || 'log';
    if (provider !== 'log' && provider !== 'africastalking') {
        throw new Error('SMS_PROVIDER must be log or africastalking');
    }
    if (provider === 'africastalking' && (!env.AT_USERNAME || !env.AT_API_KEY)) {
        throw new Error("SMS_PROVIDER=africastalking needs AT_USERNAME and AT_API_KEY");
    }

    return {
        production,
        host: env.HOST || '0.0.0.0',
        port,
        publicUrl,
        dbPath: env.DB_PATH || 'data/salama.db',
        vaultKey,
        trustProxy: whole(env.TRUST_PROXY ?? 0, 'TRUST_PROXY', { max: 5 }),
        sms: {
            provider,
            username: env.AT_USERNAME || '',
            apiKey: env.AT_API_KEY || '',
            senderId: env.AT_SENDER_ID || '',
            dailyLimit: whole(env.SMS_DAILY_LIMIT ?? 100, 'SMS_DAILY_LIMIT', { min: 1, max: 100000 }),
        },
    };
}
