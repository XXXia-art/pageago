import assert from 'node:assert/strict';
import test from 'node:test';
import worker from './worker.mjs';
import '../prototypes/trace-next/theme-archive.js';
import {readFileSync} from 'node:fs';
import { openLocalDb } from './local-db.mjs';

const theme = {
  schemaVersion: 1, id: 'river-ink', name: '江岸', author: 'Example', version: '1.0.0',
  palette: {paper: '#eeeedd', ink: '#112222', accent: '#237777'}, shape: 'soft', font: 'serif',
};

function setup(t) {
  const db = openLocalDb();
  t.after(() => db.close());
  const env = {DB: db, REVIEW_TOKEN: crypto.randomUUID(), SUBMIT_LIMIT: {limit: () => ({success: true})}};
  function send(path, {method = 'GET', body, admin = false, headers = {}} = {}) {
    const request = new Request('https://example.invalid' + path, {
      method, headers: {
        ...(body !== undefined && {'Content-Type': 'application/json'}),
        ...(admin && {Authorization: 'Bearer ' + env.REVIEW_TOKEN}), ...headers,
      }, ...(body !== undefined && {body}),
    });
    return worker.fetch(request, env);
  }
  const post = value => send('/v1/submissions', {method: 'POST', body: JSON.stringify(value)});
  return {env, send, post};
}

test('reviewed full packages round trip through the catalog and stay out of older clients', async t => {
  const {send, post} = setup(t);
  const bytes = readFileSync(new URL('./examples/riverline/riverline.pageago-theme', import.meta.url));
  const example = await globalThis.PageAgoThemeArchive.parse(bytes);
  const reply = await post(example);
  assert.equal(reply.status, 201);
  const {id} = await reply.json();
  assert.deepEqual((await (await send('/v1/themes?schemaVersion=2')).json()).themes, []);
  assert.equal((await send('/v1/review/' + id + '/approve', {method: 'POST', admin: true})).status, 200);
  assert.deepEqual((await (await send('/v1/themes')).json()).themes, []);
  const directory = await (await send('/v1/themes?schemaVersion=2')).json();
  assert.equal(directory.themes[0].id, id);
  assert.equal((await send('/v1/themes?cursor=' + id)).status, 400);
  assert.deepEqual(await (await send('/v1/themes/' + id)).json(), example);
});

test('submitted packages stay private until approved; downloaded data exactly matches the shared validator', async t => {
  const {send, post} = setup(t);
  const posted = await post(theme);
  assert.equal(posted.status, 201);
  assert.equal(posted.headers.get('Access-Control-Allow-Origin'), '*');
  const {id, status} = await posted.json();
  assert.equal(status, 'pending');
  assert.notEqual(id, theme.id);
  assert.deepEqual((await (await send('/v1/themes')).json()).themes, []);
  assert.equal((await send('/v1/themes/' + id)).status, 404);
  assert.equal((await post(theme)).status, 409);
  assert.equal((await post({...theme, palette: {
    accent: theme.palette.accent, ink: theme.palette.ink, paper: theme.palette.paper,
  }})).status, 409);
  assert.equal((await send('/v1/review')).status, 401);
  assert.equal((await send('/v1/review/' + id + '/approve', {method: 'POST'})).status, 401);
  assert.equal((await send('/v1/review', {admin: true})).headers.has('Access-Control-Allow-Origin'), false);
  assert.equal((await (await send('/v1/review', {admin: true})).json()).submissions[0].id, id);
  assert.deepEqual(await (await send('/v1/review/' + id, {admin: true})).json(), theme);
  assert.equal((await send('/v1/review/' + id + '/approve', {admin: true, method: 'POST'})).status, 200);
  const list = await (await send('/v1/themes')).json();
  assert.deepEqual(list, {themes: [{id, name: theme.name, author: theme.author, version: theme.version, palette: theme.palette}], nextCursor: null});
  assert.deepEqual(await (await send('/v1/themes/' + id)).json(), globalThis.PageAgoThemePackage.validate(theme));
  assert.deepEqual((await (await send('/v1/review', {admin: true})).json()).submissions, []);
  assert.equal((await send('/v1/review/' + id + '/reject', {admin: true, method: 'POST'})).status, 404);
});

test('rejected package and its contents remain unavailable; submitting author cannot set approval status', async t => {
  const {env, send, post} = setup(t);
  assert.equal((await post({...theme, status: 'approved'})).status, 422);
  const {id} = await (await post(theme)).json();
  assert.equal((await send('/v1/review/' + id + '/reject', {admin: true, method: 'POST'})).status, 200);
  assert.equal((await send('/v1/themes/' + id)).status, 404);
  assert.equal((await send('/v1/review/' + id, {admin: true})).status, 404);
  env.REVIEW_TOKEN = '';
  assert.equal((await send('/v1/review')).status, 503);
});

test('body, schema, stream limit and per-client rate checks enforce the submission boundary', async t => {
  const {env, send, post} = setup(t);
  assert.equal((await send('/v1/submissions', {method: 'POST', body: '{}', headers: {'Content-Type': 'text/plain'}})).status, 415);
  assert.equal((await send('/v1/submissions', {method: 'POST', body: '0'.repeat(globalThis.PageAgoThemePackage.MAX_BYTES + 1)})).status, 413);
  assert.equal((await send('/v1/submissions', {method: 'POST', body: 'broken'})).status, 422);
  assert.equal((await post({...theme, scene: 'https://example.invalid/image.png'})).status, 422);
  assert.equal((await post({...theme, script: 'unsupported'})).status, 422);
  const preflight = await send('/v1/submissions', {method: 'OPTIONS'});
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Headers'), 'Content-Type');
  env.SUBMIT_LIMIT.limit = () => ({success: false});
  assert.equal((await post(theme)).status, 429);
});

test('bounded queue releases slots after review, and approved pagination omits pending and duplicate items', async t => {
  const {send, post} = setup(t);
  const ids = [];
  for (let i = 0; i < 100; i++) ids.push((await (await post({...theme, name: 'Theme ' + i})).json()).id);
  assert.equal((await post({...theme, name: 'More'})).status, 503);
  for (const id of ids) assert.equal((await send('/v1/review/' + id + '/approve', {method: 'POST', admin: true})).status, 200);
  const {id} = await (await post({...theme, name: 'More'})).json();
  await send('/v1/review/' + id + '/approve', {method: 'POST', admin: true});
  await post({...theme, name: 'Still pending'});
  const first = await (await send('/v1/themes')).json();
  const rest = await (await send('/v1/themes?cursor=' + first.nextCursor)).json();
  assert.equal(first.themes.length, 100);
  assert.equal(rest.themes.length, 1);
  assert.equal(rest.nextCursor, null);
  assert.equal(new Set([...first.themes, ...rest.themes].map(row => row.id)).size, 101);
  assert.equal((await send('/v1/themes?cursor=bad')).status, 400);
});
