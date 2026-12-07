// Local zero-dependency preview server for interactive web stages (Three.js / WebGL / Canvas).
//
//   1. Start this server:
//        node community/dev-stage.mjs
//   2. Build a local preview connected to it:
//        python build.py --output-dir output/stage-dev --theme-registry http://127.0.0.1:8787/themes.json
//   3. Open output/stage-dev/output/pageago.html (or load output/stage-dev/extension/ unpacked),
//      then choose "主题库 -> 社区" to preview and interact with your stage live.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const COMMUNITY = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(COMMUNITY, '..');
const STAGES = path.join(COMMUNITY, 'stages');
const STARTER = path.join(COMMUNITY, 'examples', 'stage-starter');

const MIMES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav',
  '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2',
  '.glsl': 'text/plain; charset=utf-8',
};

const portArg = process.argv.indexOf('--port');
const PORT = portArg >= 0 ? Number(process.argv[portArg + 1]) : 8787;

function discoverRegistry() {
  const base = JSON.parse(readFileSync(path.join(COMMUNITY, 'themes.json'), 'utf8'));
  const seen = new Set(base.map(item => item.id));
  const dirs = [];
  if (existsSync(STAGES)) {
    for (const name of readdirSync(STAGES)) {
      dirs.push([name, path.join(STAGES, name)]);
    }
  }
  if (existsSync(STARTER)) dirs.push(['stage-starter', STARTER]);
  for (const [id, dir] of dirs) {
    if (seen.has(id) || !existsSync(path.join(dir, 'manifest.json'))) continue;
    try {
      const m = JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
      base.push({id: m.id, name: m.name, author: m.author});
      seen.add(id);
    } catch { /* Ignore broken draft while editing. */ }
  }
  return base;
}

function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, {
    'Content-Type': type,
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

const server = createServer((req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  if (url.pathname === '/themes.json') {
    return send(res, 200, JSON.stringify(discoverRegistry(), null, 2), MIMES['.json']);
  }
  if (url.pathname === '/stages/vendor/three.min.js') {
    return send(res, 200, readFileSync(path.join(ROOT, 'vendor', 'three-0.180.0.min.js')), MIMES['.js']);
  }
  const stageMatch = /^\/stages\/([a-z0-9-]+)\/(.+)$/.exec(url.pathname);
  if (stageMatch) {
    const [, id, rel] = stageMatch;
    const baseDir = existsSync(path.join(STAGES, id)) ? path.join(STAGES, id) :
      id === 'stage-starter' ? STARTER : null;
    if (!baseDir) return send(res, 404, 'Stage not found');
    const resolved = path.resolve(baseDir, rel);
    if (!resolved.startsWith(baseDir + path.sep) || !existsSync(resolved) || statSync(resolved).isDirectory()) {
      return send(res, 404, 'Asset not found');
    }
    const ext = path.extname(resolved).toLowerCase();
    return send(res, 200, readFileSync(resolved), MIMES[ext] || 'application/octet-stream');
  }
  send(res, 404, 'Not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`PageAgo Stage Dev Server listening at http://127.0.0.1:${PORT}`);
  console.log(`Build local preview: python build.py --output-dir output/stage-dev --theme-registry http://127.0.0.1:${PORT}/themes.json`);
});
