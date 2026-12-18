import assert from 'node:assert/strict';
import { request } from 'node:http';
import { after, before, test } from 'node:test';
import { start } from './helpers.js';

let s;
before(async () => {
    s = await start();
});
after(() => s.close());

// fetch() tidies paths such as /static/../src, so a raw request is used to send them as written.
function raw(path) {
    return new Promise((resolve, reject) => {
        const req = request(`${s.base}${path}`, { method: 'GET' }, (res) => {
            res.resume();
            res.on('end', () => resolve(res.statusCode));
        });
        req.on('error', reject);
        req.end();
    });
}

test('the viewer page is served with a strict content security policy', async () => {
    const res = await s.call('/v');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /^text\/html/);
    const csp = res.headers.get('content-security-policy');
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /script-src 'self'(;|$)/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow');
    assert.equal(res.headers.get('strict-transport-security'), 'max-age=31536000');
    assert.equal(res.headers.get('x-powered-by'), null);
    const html = await res.text();
    assert.ok(!/<script>|\son\w+=/i.test(html), 'no inline scripts or event handlers');
});

test('every script and stylesheet the viewer loads is served from this server', async () => {
    const html = await (await s.call('/v')).text();
    const assets = [...html.matchAll(/(?:src|href)="(\/static\/[^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(assets.sort(), ['/static/leaflet.css', '/static/leaflet.js', '/static/viewer.css', '/static/viewer.js']);
    // The modules viewer.js imports are fetched by the browser from the same folder.
    const script = await (await s.call('/static/viewer.js')).text();
    const modules = [...script.matchAll(/from '\.\/([\w-]+\.js)'/g)].map((m) => `/static/${m[1]}`);
    assert.deepEqual(modules.sort(), ['/static/place.js', '/static/seal.js']);
    for (const path of [...assets, ...modules]) {
        const res = await s.call(path);
        assert.equal(res.status, 200, path);
        assert.ok(res.headers.get('etag'), path);
    }
});

test('a page that has not changed answers 304', async () => {
    const first = await s.call('/v');
    const again = await s.call('/v', { headers: { 'If-None-Match': first.headers.get('etag') } });
    assert.equal(again.status, 304);
});

test('no path reaches a file outside the list', async () => {
    for (const path of [
        '/static/../src/app.js',
        '/static/..%2fsrc%2fapp.js',
        '/static/%2e%2e/package.json',
        '/../package.json',
        '/src/app.js',
        '/static/',
        '/node_modules/leaflet/package.json',
        '/v/',
    ]) {
        assert.equal(await raw(path), 404, path);
    }
});

test('pages answer only GET and HEAD', async () => {
    const res = await s.call('/v', { method: 'POST', body: {} });
    assert.equal(res.status, 405);
    assert.equal((await s.call('/v', { method: 'HEAD' })).status, 200);
});

test('the API is never cached and never framed', async () => {
    const res = await s.call('/healthz');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.match(res.headers.get('content-security-policy'), /frame-ancestors 'none'/);
});

test('an unknown API path answers 404 and a wrong method answers 405', async () => {
    assert.equal((await s.call('/api/nothing')).status, 404);
    assert.equal((await s.call('/api/view', { method: 'POST', body: {} })).status, 405);
});

test('robots are asked to stay away', async () => {
    const text = await (await s.call('/robots.txt')).text();
    assert.match(text, /Disallow: \//);
});
