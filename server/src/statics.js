import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pub = join(here, '..', 'public');
const leaflet = dirname(createRequire(import.meta.url).resolve('leaflet/dist/leaflet.js'));

// Every file the server can return, read once at start. There is no lookup on the disk by
// request path, so no path can reach a file outside this list.
const FILES = {
    '/': [join(pub, 'index.html'), 'text/html; charset=utf-8'],
    '/v': [join(pub, 'viewer.html'), 'text/html; charset=utf-8'],
    '/robots.txt': [join(pub, 'robots.txt'), 'text/plain; charset=utf-8'],
    '/static/viewer.css': [join(pub, 'viewer.css'), 'text/css; charset=utf-8'],
    '/static/viewer.js': [join(pub, 'viewer.js'), 'text/javascript; charset=utf-8'],
    '/static/seal.js': [join(pub, 'seal.js'), 'text/javascript; charset=utf-8'],
    '/static/place.js': [join(pub, 'place.js'), 'text/javascript; charset=utf-8'],
    '/static/leaflet.css': [join(leaflet, 'leaflet.css'), 'text/css; charset=utf-8'],
    '/static/leaflet.js': [join(leaflet, 'leaflet.js'), 'text/javascript; charset=utf-8'],
};

export function loadStatics() {
    const files = new Map();
    for (const [path, [file, type]] of Object.entries(FILES)) {
        const body = readFileSync(file);
        const etag = `"${createHash('sha256').update(body).digest('base64url').slice(0, 27)}"`;
        files.set(path, { body, type, etag });
    }
    return files;
}
