import { maskNumber } from './messages.js';

// "log" prints a masked line instead of sending, for development and for a demo server.
// "africastalking" sends through Africa's Talking. The username "sandbox" uses their sandbox,
// where messages only reach the simulator in their dashboard, never a real phone.
export function createSmsSender(sms, log = console) {
    if (sms.provider === 'log') {
        return {
            async send(to, message) {
                log.info(`SMS (not sent, log only) to ${to.map(maskNumber).join(', ')}: ${message.length} characters`);
                return to.length;
            },
        };
    }

    const sandbox = sms.username === 'sandbox';
    const endpoint = sandbox
        ? 'https://api.sandbox.africastalking.com/version1/messaging'
        : 'https://api.africastalking.com/version1/messaging';

    return {
        async send(to, message) {
            const form = new URLSearchParams({ username: sms.username, to: to.join(','), message });
            if (sms.senderId) form.set('from', sms.senderId);
            const response = await fetch(endpoint, {
                method: 'POST',
                headers: {
                    apiKey: sms.apiKey,
                    Accept: 'application/json',
                    'Content-Type': 'application/x-www-form-urlencoded',
                },
                body: form,
                signal: AbortSignal.timeout(15000),
            });
            if (!response.ok) throw new Error(`Africa's Talking answered ${response.status}`);
            const answer = await response.json();
            const recipients = answer?.SMSMessageData?.Recipients ?? [];
            // 100 Processed, 101 Sent, 102 Queued. Anything else did not go out.
            const accepted = recipients.filter((r) => [100, 101, 102].includes(r.statusCode)).length;
            if (accepted === 0) throw new Error("Africa's Talking accepted none of the numbers");
            return accepted;
        },
    };
}
