import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { JSDOM } from 'jsdom';

const source = readFileSync(new URL('../src/theme-media.js', import.meta.url), 'utf8');

test('daily scenes follow scrubbing, retain the last decoded picture, respect motion preference and restore', t => {
  const dom = new JSDOM('<div id="daylight-room"><canvas id="daylight-canvas"></canvas></div>',
    {runScripts: 'outside-only'});
  t.after(() => dom.window.close());
  const {window} = dom, {document} = window;
  const preference = new window.EventTarget();
  preference.matches = false;
  window.matchMedia = () => preference;
  let theme = null;
  window.PageAgoThemePackage = {current: () => theme};
  window.eval(source);
  function choose(value) {
    theme = value;
    document.dispatchEvent(new window.Event('pageago:theme-package-change'));
  }
  const set = window.PageAgoThemeMedia.setMinute;
  const stage = () => document.querySelector('#community-theme-daily-scene');
  const layer = image => stage().querySelector('img[src="' + image + '"]');
  choose({schemaVersion: 2, scenes: [{minute: 0, image: 'night'}, {minute: 480, image: 'day'}]});
  assert.equal(stage().hasAttribute('data-ready'), false);
  Object.defineProperties(layer('day'), {naturalWidth: {value: 864}, naturalHeight: {value: 360}});
  layer('day').dispatchEvent(new window.Event('load'));
  assert.equal(stage().hasAttribute('data-ready'), true);
  const room = document.getElementById('daylight-room');
  assert.equal(room.style.getPropertyValue('--theme-scene-ratio'), '2.4');
  set(468);
  layer('night').dispatchEvent(new window.Event('load'));
  assert.equal(layer('day').style.opacity, '0.5');
  preference.matches = true;
  preference.dispatchEvent(new window.Event('change'));
  assert.equal(layer('day'), null);
  assert.equal(layer('night').style.opacity, '1');
  set(900);
  assert.equal(layer('night').style.opacity, '1', 'wait for the new frame to decode');
  layer('day').dispatchEvent(new window.Event('load'));
  assert.equal(layer('night'), null);
  set(1440);
  assert.ok(layer('night'), 'midnight wraps to the first keyframe');
  choose(null);
  assert.equal(stage(), null);
  assert.equal(room.style.getPropertyValue('--theme-scene-ratio'), '');
  assert.ok(document.querySelector('#daylight-canvas'));
});
