import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../src/dial-audio.js', import.meta.url), 'utf8');

function openDial(preferences = new Map()) {
  const window = new EventTarget();
  const document = new EventTarget();
  document.hidden = false;
  document.documentElement = {dataset: {}};
  let focused = true;
  document.hasFocus = () => focused;
  let stoppedSources = 0;
  let disconnectedSources = 0;
  let time = 1;
  const started = [];
  let activePackage = null;
  window.PageAgoThemePackage = {current: () => activePackage};
  const noop = () => {};
  const node = () => ({ connect: noop, disconnect: noop });
  window.AudioContext = class {
    sampleRate = 48000;
    state = 'suspended';
    destination = {};

    get currentTime() { return time; }
    async resume() { this.state = 'running'; }
    createBuffer(channels, length, rate) {
      const samples = new Float32Array(length);
      return {duration: length / rate, getChannelData: () => samples};
    }
    createBufferSource() {
      return {
        ...node(),
        playbackRate: {value: 1},
        start() { started.push({buffer: this.buffer, at: time}); },
        stop: at => { if (at === undefined) stoppedSources++; },
        disconnect: () => { disconnectedSources++; },
      };
    }
    createBiquadFilter() { return { ...node(), frequency: {}, Q: {} }; }
    createGain() {
      return {
        ...node(),
        gain: { setValueAtTime: noop, linearRampToValueAtTime: noop, exponentialRampToValueAtTime: noop },
      };
    }
  };
  const localStorage = {
    getItem: key => preferences.get(key) ?? null,
    setItem: (key, value) => preferences.set(key, value),
  };
  runInNewContext(source, { window, document, localStorage, atob });
  return {
    audio: window.TraceDialAudio,
    started,
    setTheme(id) { document.documentElement.dataset.appearanceTheme = id; },
    setCommunity(value) {
      activePackage = value;
      document.documentElement.dataset.appearanceTheme = value ? 'community' : 'paper';
      document.dispatchEvent(new Event('pageago:theme-package-change'));
    },
    muteFromOtherTab() {
      preferences.set('trace.dialSound','off');
      window.dispatchEvent(Object.assign(new Event('storage'), {key:'trace.dialSound'}));
    },
    get stoppedSources() { return stoppedSources; },
    get disconnectedSources() { return disconnectedSources; },
    setFocus(value) {
      focused = value;
      window.dispatchEvent(new Event(value ? 'focus' : 'blur'));
    },
    setHidden(value) {
      document.hidden = value;
      document.dispatchEvent(new Event('visibilitychange'));
    },
    advanceClock: (seconds = 1) => { time += seconds; },
    leave: () => window.dispatchEvent(new Event('pagehide')),
  };
}

test('dial audio stops on visible window blur and keeps mute across reopen', async () => {
  const preferences = new Map();
  const page = openDial(preferences);
  const { audio } = page;
  assert.equal(await audio.unlock(), true);
  assert.equal(audio.tick(), true);
  assert.equal(audio.debug.activeSources, 1);

  page.setFocus(false);
  assert.equal(page.stoppedSources, 1, 'blur immediately stops the scheduled source');
  assert.equal(page.disconnectedSources, 1);
  assert.equal(audio.debug.activeSources, 0);
  page.advanceClock();
  assert.equal(await audio.unlock(), false);
  assert.equal(audio.tick(), false);
  assert.equal(audio.debug.played, 1);

  page.setFocus(true);
  assert.equal(audio.debug.played, 1, 'refocus itself does not play a tick');
  assert.equal(audio.tick(), true);
  page.setHidden(true);
  assert.equal(audio.debug.activeSources, 0);
  assert.equal(audio.tick(), false);
  page.setHidden(false);
  assert.equal(audio.tick(), true);
  assert.equal(audio.setEnabled(false), false);
  assert.equal(audio.debug.activeSources, 0);
  const reopened = openDial(preferences).audio;
  assert.equal(reopened.enabled, false);
  assert.equal(await reopened.unlock(), false);
  assert.equal(reopened.tick(), false);
  assert.equal(reopened.setEnabled(true), true);

  const restored = openDial(preferences);
  assert.equal(restored.audio.enabled, true);
  const unlocking = restored.audio.unlock();
  restored.setFocus(false);
  assert.equal(await unlocking, false, 'unlock completion rechecks focus');
  restored.setFocus(true);
  assert.equal(await restored.audio.unlock(), true);
  assert.equal(restored.audio.tick(), true);
  restored.leave();
  assert.equal(restored.audio.debug.activeSources, 0);
});

test('a package owns its two cues, reuses decoded samples and stops on mute or cancellation', async () => {
  const file = name => readFileSync(new URL(`../community/examples/starter/assets/${name}`, import.meta.url));
  const cue = name => 'data:audio/wav;base64,' + file(name).toString('base64');
  // Expected length comes from the WAV header, so the test does not depend on a particular example's art.
  const seconds = name => { const wav = file(name); return wav.readUInt32LE(40) / wav.readUInt32LE(28); };
  const page = openDial(), sounds = {dial: cue('dial.wav'), select: cue('select.wav')};
  page.setCommunity({sounds});
  assert.equal(await page.audio.feedback('preview'), true);
  const dial = page.started.at(-1).buffer;
  assert.ok(Math.abs(dial.duration - seconds('dial.wav')) < .001);
  assert.ok(dial.getChannelData(0).some(x => x > .1));
  page.advanceClock(.05);
  assert.equal(page.audio.tick(), true);
  assert.equal(page.started.at(-1).buffer, dial);
  page.advanceClock();
  assert.equal(await page.audio.feedback('page'), true);
  assert.ok(Math.abs(page.started.at(-1).buffer.duration - seconds('select.wav')) < .001);
  page.setCommunity(null);
  assert.equal(page.audio.debug.activeSources, 0);
  page.setCommunity({sounds});
  page.audio.setEnabled(false);
  assert.equal(await page.audio.feedback('page'), false);
});

test('themed ticks have distinct original waveforms, a fast variant and bounded tails', async () => {
  const firstGrains = [];
  for (const theme of ['cyberpunk','jianghu','pokedex']) {
    const page = openDial();
    page.setTheme(theme);
    assert.equal(page.audio.tick(), false, 'no background unlock');
    assert.equal(await page.audio.feedback('tick'), true);
    const slow = page.started.at(-1).buffer;
    page.advanceClock(.016);
    assert.equal(page.audio.tick(), false, 'same rate limit as the paper dial');
    page.advanceClock(.05);
    assert.equal(page.audio.tick(), true);
    const fast = page.started.at(-1).buffer;
    assert.notEqual(fast, slow);
    page.advanceClock(.35);
    assert.equal(page.audio.tick(), true);
    assert.equal(page.started.at(-1).buffer, slow, 'settled gestures return to the slow cached grain');
    for (const buffer of [slow,fast]) {
      const samples = buffer.getChannelData(0);
      const peak = Math.max(...samples.map(Math.abs));
      assert.ok(peak > .04 && peak < .24, 'audible with headroom');
      assert.ok(buffer.duration <= .034 && Math.abs(samples[0]) < .001 && Math.abs(samples.at(-1)) < .001);
    }
    firstGrains.push(Array.from(slow.getChannelData(0).subarray(0, 160)).join(','));
  }
  assert.equal(new Set(firstGrains).size, 3);
});

test('contextual cues are gesture-bound, theme-specific, and respect the same mute', async () => {
  const page = openDial();
  assert.equal(await page.audio.feedback('preview'), false);
  assert.equal(page.audio.debug.contextState, 'uninitialized');
  page.setTheme('jianghu');
  assert.equal(await page.audio.feedback('date'), true);
  assert.ok(page.started.at(-1).buffer.duration <= .117);
  page.advanceClock();
  assert.equal(await page.audio.feedback('page'), false);
  page.setTheme('pokedex');
  assert.equal(await page.audio.feedback('page'), true);
  page.advanceClock();
  assert.equal(await page.audio.feedback('apply'), true);
  assert.ok(page.started.at(-1).buffer.duration <= .109);
  page.muteFromOtherTab();
  assert.equal(page.audio.enabled, false);
  assert.equal(page.audio.debug.activeSources, 0);
  page.advanceClock();
  assert.equal(await page.audio.feedback('apply'), false);
  assert.equal(page.started.length, 3);
});
