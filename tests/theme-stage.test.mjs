import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

const { JSDOM } = createRequire(import.meta.url)('jsdom');
const source = name => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');

const stageTheme = {
  schemaVersion: 2,
  id: 'starlight-orbit',
  name: '星轨天球仪',
  author: 'PageAgo',
  version: '1.0.0',
  palette: {paper: '#0f1523', ink: '#e6edf7', accent: '#f4a261'},
  shape: 'pill',
  font: 'mono',
  timeline: {points: [[0, 0.7], [0.5, 0.3], [1, 0.7]]},
  layout: {scenePosition: 'before', sceneWidth: 'full'},
  stage: {path: 'starlight-orbit/stage.html', placement: 'room', aspectRatio: 2.5},
};

function createFixture(t, stageBase = 'https://xxxia-art.github.io/pageago/stages/') {
  const html = source('index.template.html')
    .replace('<!-- THEME REGISTRY -->', '<meta name="pageago-theme-registry" content="">')
    .replace('<!-- THEME STAGE BASE -->', `<meta name="pageago-theme-stage-base" content="${stageBase}">`);
  const dom = new JSDOM(html, {url: 'https://pageago.test/', runScripts: 'outside-only'});
  t.after(() => dom.window.close());
  dom.window.Blob = Blob;
  dom.window.DecompressionStream = DecompressionStream;
  dom.window.matchMedia = () => ({matches: false, addEventListener() {}, removeEventListener() {}});
  const sounds = [];
  dom.window.TraceDialAudio = {feedback: cue => sounds.push(cue)};
  dom.window.eval(source('theme-package.js'));
  dom.window.eval(source('theme-archive.js'));
  dom.window.eval(source('theme-stage.js'));
  return {dom, window: dom.window, document: dom.window.document, sounds};
}

test('stage metadata validates strict relative paths, placements and full width, and is rejected inside .pageago-theme ZIPs', async t => {
  const {window} = createFixture(t);
  const {validate} = window.PageAgoThemePackage;
  const normalized = validate({...stageTheme, stage: {path: 'starlight-orbit/stage.html'}});
  assert.equal(JSON.stringify(normalized.stage), JSON.stringify({path: 'starlight-orbit/stage.html', placement: 'room', aspectRatio: 2.4}));

  for (const bad of [
    {path: 'https://evil.example/stage.html'},
    {path: '../starlight-orbit/stage.html'},
    {path: 'starlight-orbit/index.html'},
    {path: 'Starlight/stage.html'},
    {path: 'starlight-orbit/stage.html', placement: 'popup'},
    {path: 'starlight-orbit/stage.html', aspectRatio: 0.2},
    {path: 'starlight-orbit/stage.html', extra: true},
  ]) {
    assert.throws(() => validate({...stageTheme, stage: bad}), JSON.stringify(bad));
  }

  // A .pageago-theme ZIP archive must never smuggle a stage definition.
  const packedWithStage = window.PageAgoThemeArchive.pack(stageTheme);
  await assert.rejects(window.PageAgoThemeArchive.parse(packedWithStage), /不支持从 \.pageago-theme 压缩包载入/);
});

test('sandboxed room and backdrop stages isolate permissions and receive only anonymized clock and activity buckets', t => {
  const {window, document, sounds} = createFixture(t);
  assert.equal(window.PageAgoThemeStage.configured(), true);

  window.PageAgoThemePackage.apply(document, stageTheme);
  const iframe = document.getElementById('community-theme-stage');
  assert.ok(iframe, 'room stage iframe is mounted');
  assert.equal(iframe.parentElement.id, 'daylight-room');
  assert.equal(iframe.getAttribute('sandbox'), 'allow-scripts', 'allow-same-origin must never be granted');
  assert.equal(iframe.getAttribute('referrerpolicy'), 'no-referrer');
  assert.equal(iframe.src, 'https://xxxia-art.github.io/pageago/stages/starlight-orbit/stage.html');
  assert.equal(document.getElementById('daylight-room').hasAttribute('aria-hidden'), false);

  const posted = [];
  const fakeWindow = {postMessage: (msg, origin) => posted.push({msg, origin})};
  Object.defineProperty(iframe, 'contentWindow', {configurable: true, value: fakeWindow});

  // Messages from unrelated windows are ignored.
  window.dispatchEvent(new window.MessageEvent('message', {
    data: {type: 'pageago:stage-ready'},
    source: null,
  }));
  assert.equal(iframe.dataset.ready, undefined);

  // Ready handshake from the stage's own contentWindow reveals the stage and sends anonymized state.
  window.dispatchEvent(new window.MessageEvent('message', {
    data: {type: 'pageago:stage-ready'},
    source: fakeWindow,
  }));
  assert.equal(iframe.dataset.ready, 'true');
  assert.equal(posted[0].msg.type, 'pageago:init');

  window.PageAgoThemeStage.setMinute(1380);
  window.PageAgoThemeStage.setActivityMs(3 * 60 * 60 * 1000); // 3h -> bucket 3
  const latest = posted.at(-1).msg;
  assert.equal(latest.type, 'pageago:state');
  assert.equal(latest.minute, 1380);
  assert.equal(latest.period, 'night');
  assert.equal(latest.activityLevel, 3);
  assert.equal(latest.dark, true);
  assert.equal('sessions' in latest, false);
  assert.equal('url' in latest, false);

  // Sound cue requests from the stage trigger feedback cleanly.
  window.dispatchEvent(new window.MessageEvent('message', {
    data: {type: 'pageago:stage-sound', cue: 'select'},
    source: fakeWindow,
  }));
  assert.deepEqual(sounds, ['preview']);

  // Switching to a full-viewport backdrop stage forwards normalized pointer events without trapping UI.
  window.PageAgoThemePackage.apply(document, {
    ...stageTheme,
    stage: {path: 'starlight-orbit/stage.html', placement: 'backdrop', aspectRatio: 2.4},
  });
  const backdropFrame = document.getElementById('community-theme-stage');
  assert.equal(backdropFrame.parentElement.id, 'community-theme-backdrop');
  assert.equal(document.documentElement.dataset.stagePlacement, 'backdrop');

  // Clearing the theme removes the stage and restores #daylight-room attributes.
  window.PageAgoThemePackage.apply(document, null);
  assert.equal(document.getElementById('community-theme-stage'), null);
  assert.equal(document.getElementById('community-theme-backdrop'), null);
  assert.equal(document.documentElement.dataset.stagePlacement, undefined);
  assert.equal(document.getElementById('daylight-room').getAttribute('aria-hidden'), 'true');
});

test('offline or disallowed stage bases never mount an iframe', t => {
  for (const base of ['', 'https://evil.example/stages/', 'http://example.com/stages/', 'https://user:pw@xxxia-art.github.io/stages/']) {
    const {window, document} = createFixture(t, base);
    assert.equal(window.PageAgoThemeStage.configured(), false, base);
    window.PageAgoThemePackage.apply(document, stageTheme);
    assert.equal(document.getElementById('community-theme-stage'), null, base);
  }
});
