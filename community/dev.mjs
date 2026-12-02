import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import worker from './worker.mjs';
import { localDbPath, openLocalDb } from './local-db.mjs';

const {values} = parseArgs({options: {preview: {type: 'string'}}});
const preview = values.preview ? readFileSync(resolve(values.preview)) : null;
const port = Number(process.env.PORT || 8787);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('PORT must be between 1 and 65535');
const address = '127.0.0.1';
const origin = `http://${address}:${port}`;
const filename = localDbPath();
if (filename !== ':memory:') mkdirSync(dirname(resolve(filename)), {recursive: true});
const db = openLocalDb(filename);
let submittedAt = [];
const env = {
  DB: db, REVIEW_TOKEN: process.env.PAGEAGO_REVIEW_TOKEN,
  SUBMIT_LIMIT: {limit() {
    const now = Date.now();
    submittedAt = submittedAt.filter(time => time > now - 60_000);
    if (submittedAt.length >= 6) return {success: false};
    submittedAt.push(now);
    return {success: true};
  }},
};

const server = createServer(async (req, res) => {
  try {
    // Loopback is for local clients and the developer's explicit preview file only.
    const host = req.headers.host;
    if (host !== `${address}:${port}` && host !== `localhost:${port}`) { res.writeHead(403).end(); return; }
    const caller = req.headers.origin;
    if (caller && caller !== 'null' && caller !== `http://${host}` &&
        !/^chrome-extension:\/\/[a-p]{32}$/.test(caller)) { res.writeHead(403).end(); return; }
    if (preview && req.method === 'GET' && req.url?.split('?')[0] === '/') {
      res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'}).end(preview);
      return;
    }
    if (!req.url?.startsWith('/v1/')) { res.writeHead(404).end(); return; }
    const headers = new Headers(req.headers);
    headers.set('CF-Connecting-IP', address);
    const init = {method: req.method, headers};
    if (req.method !== 'HEAD' && req.method !== 'GET') Object.assign(init, {body: req, duplex: 'half'});
    const response = await worker.fetch(new Request(origin + req.url, init), env);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    if (!res.headersSent) res.writeHead(500, {'Content-Type': 'text/plain'});
    res.end('Local catalog unavailable.');
  }
});
server.listen(port, address, () => console.log(`PageAgo community preview: ${origin}`));
function stop() {
  server.close(() => db.close());
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
