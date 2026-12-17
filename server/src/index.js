import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createVault, newVaultKey } from './crypto.js';
import { openDatabase } from './db.js';
import { createSmsSender } from './sms.js';

const config = loadConfig();
if (!config.vaultKey) {
    console.warn('VAULT_KEY is not set. Using a key that only lasts until this process stops (fine for development).');
}
if (config.sms.provider === 'log') {
    console.warn('SMS_PROVIDER is "log": text messages are written to this log, not sent.');
}

const db = openDatabase(config.dbPath);
const { server, tick } = createApp({
    config,
    db,
    sms: createSmsSender(config.sms),
    vault: createVault(config.vaultKey ?? newVaultKey()),
});

const timer = setInterval(() => {
    tick().catch((error) => console.error(`Background work failed: ${error.message}`));
}, 10_000);

server.listen(config.port, config.host, () => {
    console.log(`Salama server on ${config.publicUrl} (listening on ${config.host}:${config.port})`);
});

function stop() {
    clearInterval(timer);
    server.close(() => {
        db.close();
        process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
