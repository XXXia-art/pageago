import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

const { JSDOM } = createRequire(import.meta.url)('jsdom');
// 源码在 src/，第三方在仓库根的 vendor/，按顺序解析。
const source = name => {
  for (const root of ['../src/', '../']) {
    try { return readFileSync(new URL(root + name, import.meta.url), 'utf8'); } catch {}
  }
  throw new Error(`missing source: ${name}`);
};
const template = source('index.template.html');
const script = source('theme-library.js');

function fixture(t, saved = {}, community = null) {
  const dom = new JSDOM(template, { url: 'https://pageago.test/', runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  const { document, localStorage } = dom.window;
  for (const [key, value] of Object.entries(saved)) localStorage.setItem(key, value);
  dom.window.eval(source('theme-package.js'));
  dom.window.PageAgoCommunity = community;
  dom.window.eval(script);
  const click = selector => document.querySelector(selector).click();
  return {
    document, localStorage, window: dom.window,
    click,
    theme: () => document.documentElement.dataset.appearanceTheme ?? 'paper',
    open: () => click('#theme-library-open'),
    preview: id => click(`input[name="appearance-theme"][value="${id}"]`),
    apply: () => click('#theme-library-apply'),
    close: () => click('#theme-library-close'),
  };
}

const example = {schemaVersion: 1, id: 'tidal-paper', author: 'Test artist', name: '潮汐',
  version: '1.0.0', palette: {paper: '#eaf1ec', ink: '#203934', accent: '#41695c'}, shape: 'soft', font: 'serif'};
const releaseId = 'tidal-paper-community';
const gallery = theme => ({configured: () => true,
  list: async () => ({themes: [{id: releaseId, name: theme.name, author: theme.author}], nextCursor: null}),
  get: async () => structuredClone({...theme, id: releaseId})});
const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const view = (page, key) => page.click('[data-view="' + key + '"]');
async function chooseFile(page, theme) {
  const input = page.document.getElementById('theme-file');
  const content = JSON.stringify(theme);
  Object.defineProperty(input, 'files', {configurable: true, value: [{size: content.length, text: async () => content}]});
  input.dispatchEvent(new page.window.Event('change'));
  await settle();
}

test('catalog preview cancels, installs offline, and remains selectable after switching to a built-in', async t => {
  const calls = [];
  const service = gallery(example);
  const list = service.list;
  service.list = (...args) => { calls.push('list'); return list(...args); };
  const page = fixture(t, {}, service);
  page.open();
  assert.deepEqual(calls, []);
  view(page, 'community');
  await settle();
  const card = '#theme-catalog-list [data-package-key]';
  assert.equal(page.document.querySelector(`${card} small`).textContent, example.author);
  page.click(card);
  await settle();
  assert.equal(page.document.querySelector(`${card} small`).textContent, `${example.author} · ${example.version}`);
  assert.equal(page.theme(), 'community');
  assert.equal(page.document.documentElement.style.getPropertyValue('--community-paper'), example.palette.paper);
  assert.equal(page.localStorage.length, 0);
  page.close();
  assert.equal(page.theme(), 'paper');
  page.open();
  view(page, 'community');
  await settle();
  page.click(card);
  await settle();
  page.apply();
  const restored = fixture(t, {...page.localStorage});
  assert.equal(restored.theme(), 'community');
  restored.open();
  restored.preview('dusk');
  restored.apply();
  restored.open();
  restored.click('#theme-installed-list button');
  restored.apply();
  assert.equal(restored.theme(), 'community');
  restored.open();
  restored.click('#theme-remove');
  assert.equal(restored.theme(), 'paper');
  assert.equal(restored.document.querySelectorAll('#theme-installed-list button').length, 0);
});

test('clicking an installed theme in Community fetches the latest repo version and allows updating in place', async t => {
  let remote = {...example, id: releaseId, version: '1.0.0'};
  const service = {
    configured: () => true,
    list: async () => ({themes: [{id: releaseId, name: remote.name, author: remote.author}], nextCursor: null}),
    get: async () => structuredClone(remote),
  };
  const page = fixture(t, {}, service);
  page.open();
  view(page, 'community');
  await settle();
  const card = '#theme-catalog-list [data-package-key]';
  page.click(card);
  await settle();
  page.apply();
  assert.equal(page.document.documentElement.style.getPropertyValue('--community-paper'), '#eaf1ec');

  // When the remote package has not changed, previewing it again keeps Apply disabled.
  page.open();
  view(page, 'community');
  await settle();
  page.click(card);
  await settle();
  const applyButton = page.document.getElementById('theme-library-apply');
  assert.equal(applyButton.disabled, true);
  page.close();

  // Author pushes an update to their repository without changing the registry entry.
  remote = {...remote, version: '1.1.0', palette: {...remote.palette, paper: '#dce9e2'}};
  page.open();
  view(page, 'community');
  await settle();
  page.click(card);
  await settle();
  assert.equal(page.document.querySelector(`${card} small`).textContent, `${remote.author} · 1.1.0`);
  assert.equal(page.document.documentElement.style.getPropertyValue('--community-paper'), '#dce9e2');
  assert.equal(applyButton.disabled, false);
  assert.equal(applyButton.textContent, '更新并使用');
  page.apply();

  const restored = fixture(t, {...page.localStorage});
  assert.equal(restored.document.documentElement.style.getPropertyValue('--community-paper'), '#dce9e2');
  restored.open();
  assert.equal(restored.document.querySelector('#theme-installed-list button small').textContent, `${remote.author} · 1.1.0`);
});

test('an interrupted fetch cannot replace a later choice or save anything', async t => {
  let done;
  const service = {...gallery(example), get: () => new Promise(resolve => { done = resolve; })};
  const page = fixture(t, {}, service);
  page.open();
  view(page, 'community');
  await settle();
  page.click('#theme-catalog-list button');
  assert.equal(page.document.querySelector('#theme-library-apply').disabled, true);
  view(page, 'mine');
  page.preview('mist');
  done(example);
  await settle();
  assert.equal(page.theme(), 'mist');
  assert.equal(page.localStorage.length, 0);
});

test('choosing a file only previews it: nothing is sent and nothing is saved until the user installs', async t => {
  const calls = [];
  const service = {...gallery(example), submit: async theme => { calls.push(theme); }};
  const page = fixture(t, {}, service);
  page.open();
  view(page, 'studio');
  await chooseFile(page, example);
  assert.equal(page.theme(), 'community');
  assert.equal(page.localStorage.length, 0);
  assert.equal(page.document.getElementById('theme-submit'), null, 'the extension no longer submits themes');
  assert.deepEqual(calls, []);
  page.close();
  assert.equal(page.theme(), 'paper');
  assert.equal(page.localStorage.length, 0);
});

test('local-file preview and install work without a service, unknown fields fail before install', async t => {
  const page = fixture(t);
  page.open();
  view(page, 'studio');
  await chooseFile(page, {...example, extraField: 'unused'});
  assert.equal(page.theme(), 'paper');
  await chooseFile(page, example);
  assert.equal(page.theme(), 'community');
  page.apply();
  assert.equal(fixture(t, {...page.localStorage}).theme(), 'community');
});

test('damaged stored packages are ignored; a failing installation preserves the prior choice', async t => {
  const savedKey = 'pageago.appearance.theme.v1';
  const broken = JSON.stringify({active: 'local:tidal-paper', installed: [['local:tidal-paper', {id: 'tidal-paper'}]]});
  const page = fixture(t, {[savedKey]: broken});
  assert.equal(page.theme(), 'paper');
  page.open();
  page.preview('mist');
  page.apply();
  page.open();
  view(page, 'studio');
  await chooseFile(page, example);
  page.window.Storage.prototype.setItem = () => { throw new Error('quota'); };
  page.apply();
  assert.equal(page.document.getElementById('theme-library-status').hidden, false);
  assert.equal(page.localStorage.getItem(savedKey), 'mist');
  page.close();
  assert.equal(page.theme(), 'mist');
});

test('preview changes only the appearance until the user applies it', t => {
  const page = fixture(t, { 'unrelated-key': 'untouched' });
  const scene = page.document.querySelector('#scene');
  page.open();
  page.preview('dusk');
  assert.equal(page.theme(), 'dusk');
  assert.deepEqual({ ...page.localStorage }, { 'unrelated-key': 'untouched' });
  page.close();
  assert.equal(page.theme(), 'paper');
  assert.equal(page.document.querySelector('#scene'), scene);
  assert.deepEqual({ ...page.localStorage }, { 'unrelated-key': 'untouched' });
});

test('reopening restores the saved choice, even after dismissing a different preview', t => {
  const page = fixture(t);
  page.open();
  page.preview('mist');
  page.apply();
  const saved = { ...page.localStorage };
  const reopened = fixture(t, saved);
  assert.equal(reopened.theme(), 'mist');
  reopened.open();
  reopened.preview('dusk');
  reopened.document.activeElement.dispatchEvent(new reopened.window.KeyboardEvent('keydown', {
    key: 'Escape', bubbles: true, cancelable: true,
  }));
  assert.equal(reopened.theme(), 'mist');
  assert.deepEqual({ ...reopened.localStorage }, saved);
  reopened.open();
  reopened.preview('paper');
  reopened.apply();
  assert.equal(fixture(t, { ...reopened.localStorage }).theme(), 'paper');
});

for (const theme of ['cyberpunk', 'jianghu', 'pokedex']) {
  test(`${theme} previews, cancels and persists independently`, t => {
    const page = fixture(t);
    const changes = [];
    page.document.addEventListener('pageago:appearance-change', event => changes.push(event.detail.theme));
    page.open();
    page.preview(theme);
    page.close();
    assert.deepEqual(changes, [theme, 'paper']);
    assert.equal(page.localStorage.length, 0);
    page.open();
    page.preview(theme);
    page.apply();
    assert.equal(fixture(t, { ...page.localStorage }).theme(), theme);
    assert.deepEqual(changes, [theme, 'paper', theme]);
  });
}
