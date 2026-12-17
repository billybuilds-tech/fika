import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clientAddress, createRateLimiter } from '../src/limits.js';

const req = (forwarded, remote = '10.0.0.1') => ({
    headers: forwarded === undefined ? {} : { 'x-forwarded-for': forwarded },
    socket: { remoteAddress: remote },
});

test('without a trusted proxy, X-Forwarded-For is ignored', () => {
    assert.equal(clientAddress(req('1.2.3.4'), 0), '10.0.0.1');
});

test('behind one proxy, the address the proxy added is used, not one the caller made up', () => {
    assert.equal(clientAddress(req('6.6.6.6, 41.59.0.7'), 1), '41.59.0.7');
    assert.equal(clientAddress(req('41.59.0.7'), 1), '41.59.0.7');
    assert.equal(clientAddress(req(undefined), 1), '10.0.0.1');
});

test('the limiter counts per key and opens again after the window', () => {
    const clock = { now: 0 };
    const limiter = createRateLimiter({ max: 2, windowMs: 1000, now: () => clock.now });
    assert.equal(limiter.take('a'), true);
    assert.equal(limiter.take('a'), true);
    assert.equal(limiter.take('a'), false);
    assert.equal(limiter.take('b'), true);
    assert.equal(limiter.retryAfter('a'), 1);
    clock.now = 1000;
    assert.equal(limiter.take('a'), true);
});

test('the limiter does not grow without end', () => {
    const limiter = createRateLimiter({ max: 1, windowMs: 60_000, now: () => 0 });
    for (let i = 0; i < 10_050; i += 1) limiter.take(`k${i}`);
    assert.equal(limiter.take('k10049'), false);
    assert.equal(limiter.take('k0'), true, 'the oldest keys were forgotten');
});
