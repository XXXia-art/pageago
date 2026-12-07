// Contract for the community client: which URLs it may contact, and how it validates reviewed stage manifests.
// Every reply is fabricated; no network access.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = name => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');
const scripts = ['theme-package.js', 'theme-archive.js', 'theme-community.js'].map(source);
const starterManifest = readFileSync(
  new URL('../community/examples/stage-starter/manifest.json', import.meta.url),
  'utf8',
);

const RAW = 'https://raw.githubusercontent.com';
const REGISTRY = RAW + '/XXXia-art/pageago/main/community/themes.json';
const entry = (over = {}) => ({id: 'stage-starter', name: '星轨天球仪 3D', author: 'PageAgo', ...over});

function load({registry = REGISTRY, fetch: fetchImpl} = {}) {
  const win = {};
  win.window = win;
  win.document = {querySelector: () => (registry == null ? null : {content: registry})};
  win.fetch = fetchImpl || (async () => new Response('[]'));
  Object.assign(win, {
    AbortSignal, Array, Blob, Boolean, DecompressionStream, Error, Headers, JSON, Number, Object, Promise,
    Response, String, TextDecoder, TextEncoder, URL, Uint8Array, atob, btoa, console, crypto,
  });
  vm.createContext(win);
  for (const code of scripts) vm.runInContext(code, win);
  return {win, community: win.PageAgoCommunity};
}

function service({list = [entry()], manifest = starterManifest, registryUrl = REGISTRY, status = {}} = {}) {
  const requests = [];
  const fetchImpl = async (url, init) => {
    requests.push({url: String(url), init});
    const code = status[String(url)];
    if (code) return new Response('nope', {status: code});
    if (String(url) === registryUrl) return new Response(JSON.stringify(list), {headers: {'Content-Type': 'text/plain'}});
    if (String(url).endsWith('/stages/stage-starter/manifest.json')) return new Response(manifest);
    return new Response('missing', {status: 404});
  };
  return {requests, fetch: fetchImpl};
}

test('a build with no registry, or one off the allowed hosts, exposes nothing and never calls fetch', async () => {
  for (const registry of ['', null, 'https://themes.example.com/themes.json', 'https://raw.githubusercontent.com.evil.example/a.json',
    'http://example.com/themes.json', 'https://user:pw@raw.githubusercontent.com/a.json', REGISTRY + '?x=1', REGISTRY + '#x', 'not a url']) {
    let called = false;
    const {community} = load({registry, fetch: async () => { called = true; return new Response('[]'); }});
    assert.equal(community.configured(), false, String(registry));
    await assert.rejects(community.list(), /尚未连接社区主题库/);
    await assert.rejects(community.get('stage-starter'), /尚未连接社区主题库/);
    assert.equal(called, false, String(registry));
  }
});

test('listing reads only the registry and keeps the fields the library shows', async () => {
  const s = service({list: [entry(), entry({id: 'second', name: '第二个', author: 'B'})]});
  const {community} = load({fetch: s.fetch});
  assert.equal(community.configured(), true);
  const page = await community.list();
  assert.equal(JSON.stringify(page), JSON.stringify({
    themes: [{id: 'stage-starter', name: '星轨天球仪 3D', author: 'PageAgo'}, {id: 'second', name: '第二个', author: 'B'}],
    nextCursor: null,
  }));
  assert.equal(s.requests.length, 1);
  assert.equal(s.requests[0].url, REGISTRY);
  const init = s.requests[0].init;
  assert.equal(init.credentials, 'omit');
  assert.equal(init.redirect, 'error');
  assert.equal(init.referrerPolicy, 'no-referrer');
  assert.equal(init.cache, 'no-store');
});

test('one broken registry entry is skipped without hiding the others', async () => {
  const good = entry();
  const bad = [
    entry({id: 'Bad Id'}), entry({id: 'x'.repeat(49)}), entry({name: ''}), entry({author: 'x'.repeat(121)}),
    {...entry({id: 'legacy-repo'}), repo: 'someone/repo'},
    {...entry({id: 'extra-field'}), url: 'https://evil.example/x'},
    null, 'text', 7, {},
  ];
  const s = service({list: [...bad, good, entry({name: '重复 ID 被忽略'})]});
  const {community} = load({fetch: s.fetch});
  const page = await community.list();
  assert.equal(page.themes.length, 1);
  assert.equal(page.themes[0].id, 'stage-starter');
});

test('a registry that is not a list, not JSON, or too large is rejected', async () => {
  for (const body of ['{"themes":[]}', 'nope', '[', 'x'.repeat(300 * 1024)]) {
    const {community} = load({fetch: async () => new Response(body)});
    await assert.rejects(community.list(), /无效的数据/, body.slice(0, 20));
  }
});

test('installing fetches stages/<id>/manifest.json from the registry directory and validates its stage path', async () => {
  const s = service();
  const {community} = load({fetch: s.fetch});
  const theme = await community.get('stage-starter');
  assert.equal(theme.id, 'stage-starter');
  assert.equal(theme.name, '星轨天球仪 3D');
  assert.equal(theme.stage.path, 'stage-starter/stage.html');
  const expectedManifestUrl = RAW + '/XXXia-art/pageago/main/community/stages/stage-starter/manifest.json';
  assert.deepEqual(s.requests.map(r => r.url), [REGISTRY, expectedManifestUrl]);
  assert.equal(s.requests[1].init.credentials, 'omit');
  assert.equal(s.requests[1].init.redirect, 'error');

  // The registry is reused once it has been read.
  await community.get('stage-starter');
  assert.equal(s.requests.filter(r => r.url === REGISTRY).length, 1);
});

test('a loopback registry serves stage manifests from the same loopback origin', async () => {
  const local = 'http://127.0.0.1:8787/themes.json';
  const s = service({registryUrl: local});
  const {community} = load({registry: local, fetch: s.fetch});
  await community.get('stage-starter');
  assert.equal(s.requests[1].url, 'http://127.0.0.1:8787/stages/stage-starter/manifest.json');
});

test('an id that is not a slug, or not in the registry, is refused without fetching any manifest', async () => {
  let called = false;
  const {community} = load({fetch: async () => { called = true; return new Response('[]'); }});
  for (const id of ['../etc/passwd', '', 'A', 'a b', 'a--', null, 7, undefined]) {
    await assert.rejects(community.get(id), /无效的数据/, String(id));
  }
  assert.equal(called, false);
  const s = service({list: [entry({id: 'other'})]});
  const second = load({fetch: s.fetch}).community;
  await assert.rejects(second.get('stage-starter'), /找不到这个主题/);
  assert.equal(s.requests.length, 1);
});

test('a stage manifest whose id or stage.path differs from the registry entry is refused', async () => {
  const parsed = JSON.parse(starterManifest);
  const wrongId = service({list: [entry({id: 'someone-else'})], manifest: starterManifest});
  wrongId.fetch = async url => new Response(String(url) === REGISTRY ? JSON.stringify([entry({id: 'someone-else'})]) : starterManifest);
  await assert.rejects(load({fetch: wrongId.fetch}).community.get('someone-else'), /ID 与社区清单不一致/);

  const wrongPath = JSON.stringify({...parsed, stage: {path: 'other/stage.html'}});
  const s = service({manifest: wrongPath});
  await assert.rejects(load({fetch: s.fetch}).community.get('stage-starter'), /入口路径与社区清单不一致/);

  const missingStage = JSON.stringify({...parsed, stage: undefined});
  const s2 = service({manifest: missingStage});
  await assert.rejects(load({fetch: s2.fetch}).community.get('stage-starter'), /入口路径与社区清单不一致/);
});

test('invalid manifests, oversized payloads and HTTP errors map to readable messages', async () => {
  for (const manifest of ['not json', 'x'.repeat(1600 * 1024), '{"schemaVersion":2}']) {
    const s = service({manifest});
    await assert.rejects(load({fetch: s.fetch}).community.get('stage-starter'), /未通过校验|无效的数据/);
  }
  const manifestUrl = RAW + '/XXXia-art/pageago/main/community/stages/stage-starter/manifest.json';
  for (const [code, pattern] of [[404, /找不到这个主题/], [429, /请求较多/], [403, /请求较多/], [500, /暂时无法访问/]]) {
    const s = service({status: {[manifestUrl]: code}});
    await assert.rejects(load({fetch: s.fetch}).community.get('stage-starter'), pattern, String(code));
  }
  const {community} = load({fetch: service({status: {[REGISTRY]: 503}}).fetch});
  await assert.rejects(community.list(), /暂时无法访问/);
});
