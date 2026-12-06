// Contract for the community client: what the extension sends, and how it reads replies.
// Every reply here is fabricated; no network access.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = name => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');
const themeSource = source('theme-package.js');
const communitySource = source('theme-community.js');

// A minimal package that passes theme-package validation.
const sample = {
  schemaVersion: 2,
  id: 'review-sample',
  name: '审核样例',
  author: 'Tester',
  version: '1.0.0',
  palette: {paper: '#f5efe0', ink: '#173643', accent: '#b64330'},
  shape: 'soft',
  font: 'serif',
  timeline: {points: [[0.1, 0.8], [0.9, 0.2]]},
};

function load({origin = 'https://themes.example.com', fetch: fetchImpl} = {}) {
  const calls = [];
  const win = {};
  win.window = win;
  win.document = {querySelector: () => (origin == null ? null : {content: origin})};
  win.fetch = fetchImpl || (async () => new Response('{}', {headers: {'Content-Type': 'application/json'}}));
  Object.assign(win, {
    AbortSignal, Array, Boolean, Blob, Error, Headers, JSON, Number, Object,
    Response, String, TextDecoder, TextEncoder, atob, btoa, console, crypto,
  });
  vm.createContext(win);
  vm.runInContext(themeSource, win);
  vm.runInContext(communitySource, win);
  const community = win.PageAgoCommunity;
  return {win, community, calls, sample};
}

const json = (value, status = 200, headers = {}) =>
  new Response(JSON.stringify(value), {status, headers: {'Content-Type': 'application/json', ...headers}});

test('an unconfigured build exposes no catalog and refuses to submit', async () => {
  const {community} = load({origin: ''});
  assert.equal(community.configured(), false);
  await assert.rejects(community.list(), /尚未连接社区主题服务/);
  await assert.rejects(community.submit(sample), /尚未连接社区主题服务/);
});

test('submission posts the validated package as JSON to the catalog origin', async () => {
  const requests = [];
  const origin = 'https://themes.example.com';
  const {community, win} = load({
    origin,
    fetch: async (url, init) => {
      requests.push({url, init});
      return json({id: '0f8fad5b-d9cb-469f-a165-70867728950e', status: 'pending'}, 201);
    },
  });
  assert.equal(community.configured(), true);
  const result = await community.submit(sample);
  // Objects built inside the vm realm have their own prototypes, so compare serialised values.
  assert.equal(JSON.stringify(result), JSON.stringify({id: '0f8fad5b-d9cb-469f-a165-70867728950e', status: 'pending'}));

  assert.equal(requests.length, 1);
  const {url, init} = requests[0];
  assert.equal(url, origin + '/v1/submissions');
  assert.equal(init.method, 'POST');
  assert.equal(init.headers['Content-Type'], 'application/json');
  // The payload is re-validated, so it is sent in normalised form (defaults filled in),
  // never as the raw object callers passed in.
  assert.equal(init.body, JSON.stringify(win.PageAgoThemePackage.validate(sample)));
  assert.equal(JSON.parse(init.body).id, 'review-sample');
  assert.equal(init.credentials, 'omit');
  assert.equal(init.redirect, 'error');
  assert.equal(init.referrerPolicy, 'no-referrer');
});

test('an invalid package never reaches the network', async () => {
  let called = false;
  const {community} = load({fetch: async () => { called = true; return json({}); }});
  await assert.rejects(community.submit({...sample, palette: {paper: 'red'}}), /字段不完整或不受支持/);
  await assert.rejects(community.submit({...sample, id: 'Not A Slug'}), /主题 ID/);
  assert.equal(called, false);
});

test('server failures map to messages a theme author can act on', async () => {
  const cases = [
    [400, /未通过校验/],
    [409, /已经投稿过/],
    [413, /超过大小限制/],
    [415, /请选择 JSON/],
    [422, /未通过校验/],
    [429, /请求较多/],
    [500, /暂时无法处理/],
  ];
  for (const [status, pattern] of cases) {
    const {community} = load({fetch: async () => json({error: 'x'}, status)});
    await assert.rejects(community.submit(sample), pattern, `status ${status}`);
  }
});

test('a malformed or truncated success reply is rejected rather than trusted', async () => {
  const replies = [
    json({id: 'not-a-uuid', status: 'pending'}, 201),
    json({id: '0f8fad5b-d9cb-469f-a165-70867728950e', status: 'approved'}, 201),
    new Response('{}', {status: 201, headers: {'Content-Type': 'text/html'}}),
    new Response('{"id":', {status: 201, headers: {'Content-Type': 'application/json'}}),
  ];
  for (const reply of replies) {
    const {community} = load({fetch: async () => reply.clone()});
    await assert.rejects(community.submit(sample), /无效的数据/);
  }
});

test('the catalog keeps only complete entries and rejects bad cursors', async () => {
  const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
  const {community} = load({
    fetch: async () => json({themes: [
      {id, name: '完整', author: 'A', version: '1.0.0', palette: {paper: '#ffffff', ink: '#000000', accent: '#ff0000'}},
      {id, name: '缺配色', author: 'B', version: '2.0.0'},
      {id, name: '配色非法', author: 'C', version: '3.0.0', palette: {paper: 'white', ink: '#000000', accent: '#ff0000'}},
    ], nextCursor: null}),
  });
  const page = await community.list();
  assert.equal(page.themes.length, 3);
  assert.equal(JSON.stringify(page.themes[0].palette), JSON.stringify({paper: '#ffffff', ink: '#000000', accent: '#ff0000'}));
  assert.equal(page.themes[1].palette, undefined);
  assert.equal(page.themes[2].palette, undefined);
  assert.equal(page.nextCursor, null);

  let requested = '';
  const withCursor = load({fetch: async url => {
    requested = url;
    return json({themes: [], nextCursor: null});
  }});
  await withCursor.community.list({cursor: id});
  assert.equal(requested, 'https://themes.example.com/v1/themes?schemaVersion=2&cursor=' + id);

  let reached = false;
  const bad = load({fetch: async () => { reached = true; return json({themes: []}); }});
  await assert.rejects(bad.community.list({cursor: 'nope'}), /无效的数据/);
  assert.equal(reached, false);
});

test('catalog entries with a broken id or name abort the whole page', async () => {
  const broken = [
    {themes: [{id: 'x', name: 'A', author: 'B', version: '1.0.0'}]},
    {themes: [{id: '0f8fad5b-d9cb-469f-a165-70867728950e', name: '', author: 'B', version: '1.0.0'}]},
    {themes: [{id: '0f8fad5b-d9cb-469f-a165-70867728950e', name: 'A', author: 'B', version: '1.0'}]},
    {themes: 'not-an-array'},
    {themes: [], nextCursor: 'nope'},
  ];
  for (const body of broken) {
    const {community} = load({fetch: async () => json(body)});
    await assert.rejects(community.list(), /无效的数据/, JSON.stringify(body).slice(0, 60));
  }
});

test('fetching one theme refuses a malformed id without a request', async () => {
  let called = false;
  const {community} = load({fetch: async () => { called = true; return json({}); }});
  await assert.rejects(community.get('../etc/passwd'), /无效的数据/);
  await assert.rejects(community.get(''), /无效的数据/);
  assert.equal(called, false);
});

test('oversized replies are cut off at the declared limit', async () => {
  const big = 'x'.repeat(4096);
  const {community} = load({
    fetch: async () => new Response(JSON.stringify({themes: [{id: '0f8fad5b-d9cb-469f-a165-70867728950e',
      name: big, author: 'A', version: '1.0.0'}]}), {headers: {'Content-Type': 'application/json'}}),
  });
  await assert.rejects(community.list(), /无效的数据/);
});
