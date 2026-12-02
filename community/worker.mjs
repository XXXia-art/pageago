import '../prototypes/trace-next/theme-package.js';

const packages = globalThis.PageAgoThemePackage;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const publicHeaders = {'Access-Control-Allow-Origin': '*'};
const maxPending = 100;
const pageSize = 100;

class Problem extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function reply(data, status = 200, headers = {}) {
  return Response.json(data, {status, headers: {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  }});
}

async function readTheme(request) {
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new Problem(415, '请使用 JSON 格式的主题文件。');
  }
  if (Number(request.headers.get('Content-Length')) > packages.MAX_BYTES) {
    throw new Problem(413, '主题文件过大。');
  }
  if (!request.body) throw new Problem(400, '请选择主题文件。');
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > packages.MAX_BYTES) {
        await reader.cancel();
        throw new Problem(413, '主题文件过大。');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try {
    return packages.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes));
  } catch {
    throw new Problem(422, '主题格式或素材不符合 PageAgo 主题规范。');
  }
}

async function digest(value) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
}

async function authorize(request, token) {
  if (typeof token !== 'string' || token.length < 32) throw new Problem(503, '审核服务尚未配置。');
  const bearer = request.headers.get('Authorization') || '';
  if (!bearer.startsWith('Bearer ') || bearer.length > 1024) throw new Problem(401, '需要审核凭据。');
  const [actual, expected] = await Promise.all([digest(bearer.slice(7)), digest(token)]);
  let difference = 0;
  for (let i = 0; i < actual.length; i++) difference |= actual[i] ^ expected[i];
  if (difference) throw new Problem(401, '需要审核凭据。');
}

async function submit(request, env) {
  const key = request.headers.get('CF-Connecting-IP') || 'unknown';
  const {success} = await env.SUBMIT_LIMIT.limit({key});
  if (!success) throw new Problem(429, '提交频繁，请稍后再试。');
  const theme = await readTheme(request);
  const body = JSON.stringify(theme);
  const hash = Array.from(await digest(body), n => n.toString(16).padStart(2, '0')).join('');
  const id = crypto.randomUUID();
  const result = await env.DB.prepare(`
    INSERT INTO theme_submissions (id, content_hash, name, author, version, paper, ink, accent, package_json, created_at)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
    WHERE (SELECT COUNT(*) FROM theme_submissions WHERE status = 'pending') < ?
    ON CONFLICT(content_hash) DO NOTHING
  `).bind(id, hash, theme.name, theme.author, theme.version, theme.palette.paper,
    theme.palette.ink, theme.palette.accent, body, Date.now(), maxPending).run();
  if (!result.meta.changes) {
    const existing = await env.DB.prepare('SELECT 1 FROM theme_submissions WHERE content_hash = ?').bind(hash).first();
    if (existing) throw new Problem(409, '此主题版本的内容已经提交。');
    throw new Problem(503, '审核队列已满，请稍后再试。');
  }
  return reply({id, status: 'pending'}, 201, publicHeaders);
}

async function catalog(db, cursor, maxSchema) {
  if (!['1', '2'].includes(maxSchema)) throw new Problem(400, '目录格式版本无效。');
  // Old clients omit the version and cannot render a route package.
  const visible = maxSchema === '1'
    ? "status = 'approved' AND json_extract(package_json, '$.schemaVersion') = 1"
    : "status = 'approved'";
  let statement;
  if (cursor !== null) {
    if (!uuid.test(cursor)) throw new Problem(400, '目录页码无效。');
    const after = await db.prepare(`SELECT published_at FROM theme_submissions WHERE id = ? AND ${visible}`).bind(cursor).first();
    if (!after) throw new Problem(400, '目录已更新，请刷新。');
    statement = db.prepare(`SELECT id, name, author, version, paper, ink, accent FROM theme_submissions
      WHERE ${visible} AND (published_at, id) < (?, ?)
      ORDER BY published_at DESC, id DESC LIMIT ?`).bind(after.published_at, cursor, pageSize + 1);
  } else {
    statement = db.prepare(`SELECT id, name, author, version, paper, ink, accent FROM theme_submissions
      WHERE ${visible} ORDER BY published_at DESC, id DESC LIMIT ?`).bind(pageSize + 1);
  }
  const {results} = await statement.all();
  const themes = results.slice(0, pageSize).map(({paper, ink, accent, ...metadata}) => ({
    ...metadata, palette: {paper, ink, accent},
  }));
  return reply({themes, nextCursor: results.length > pageSize ? themes.at(-1).id : null}, 200, publicHeaders);
}

async function packageResponse(db, id, status, headers = {}) {
  const row = await db.prepare('SELECT package_json FROM theme_submissions WHERE id = ? AND status = ?')
    .bind(id, status).first();
  if (!row) throw new Problem(404, '找不到该主题。');
  return new Response(row.package_json, {headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    ...headers,
  }});
}

async function review(request, env, parts) {
  await authorize(request, env.REVIEW_TOKEN);
  if (parts.length === 2 && request.method === 'GET') {
    const {results} = await env.DB.prepare(`SELECT id, name, author, version, created_at
      FROM theme_submissions WHERE status = 'pending' ORDER BY created_at, id LIMIT ?`).bind(maxPending).all();
    return reply({submissions: results});
  }
  const id = parts[2];
  if (uuid.test(id) && parts.length === 3 && request.method === 'GET') {
    return packageResponse(env.DB, id, 'pending');
  }
  if (uuid.test(id) && parts.length === 4 && request.method === 'POST') {
    const action = parts[3];
    let statement;
    if (action === 'approve') {
      statement = env.DB.prepare("UPDATE theme_submissions SET status = 'approved', published_at = ? WHERE id = ? AND status = 'pending'").bind(Date.now(), id);
    } else if (action === 'reject') {
      statement = env.DB.prepare("DELETE FROM theme_submissions WHERE id = ? AND status = 'pending'").bind(id);
    } else {
      throw new Problem(404, '找不到此操作。');
    }
    const result = await statement.run();
    if (!result.meta.changes) throw new Problem(404, '找不到待审核的主题。');
    return reply({id, status: action === 'approve' ? 'approved' : 'rejected'});
  }
  throw new Problem(404, '找不到此操作。');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const parts = url.pathname.split('/').slice(1);
    const isReview = parts[0] === 'v1' && parts[1] === 'review';
    try {
      if (isReview) return await review(request, env, parts);
      if (request.method === 'OPTIONS' && ['/v1/submissions', '/v1/themes'].includes(url.pathname)) {
        return new Response(null, {status: 204, headers: {
          ...publicHeaders, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600',
        }});
      }
      if (request.method === 'POST' && url.pathname === '/v1/submissions') return await submit(request, env);
      if (request.method === 'GET' && url.pathname === '/v1/themes') {
        return await catalog(env.DB, url.searchParams.get('cursor'), url.searchParams.get('schemaVersion') ?? '1');
      }
      if (request.method === 'GET' && parts.length === 3 && parts[0] === 'v1' && parts[1] === 'themes' && uuid.test(parts[2])) {
        return await packageResponse(env.DB, parts[2], 'approved', publicHeaders);
      }
      throw new Problem(404, '找不到此操作。');
    } catch (e) {
      if (e instanceof Problem) return reply({error: e.message}, e.status, isReview ? {} : publicHeaders);
      return reply({error: '主题服务暂时不可用。'}, 503, isReview ? {} : publicHeaders);
    }
  },
};
