/* A quiet, local dial tick. No recordings, downloads, or background playback. */
(() => {
  'use strict';

  const PREFERENCE_KEY = 'trace.dialSound';
  const MIN_INTERVAL = 0.042;
  const themes = new Set(['cyberpunk', 'jianghu', 'pokedex']);
  const samples = new Map();
  const communityBuffers = new Map();
  const TAU = 2 * Math.PI;
  let enabled = true;
  let context = null;
  let unlocking = null;
  let noise = null;
  let lastTick = -Infinity;
  let played = 0;
  let gesture = 0;
  let lastTickTheme = null;
  const voices = new Set();

  try { enabled = localStorage.getItem(PREFERENCE_KEY) !== 'off'; } catch {}

  function canPlay() {
    return enabled && !document.hidden && document.hasFocus();
  }

  function currentTheme() {
    const id = document.documentElement?.dataset.appearanceTheme;
    if (id === 'community') return window.PageAgoThemePackage?.current?.(document)?.sounds || null;
    return themes.has(id) ? id : null;
  }

  // The shared package validator has already limited the RIFF chunks, number
  // of channels, sample rate, bit depth and duration. Decode once on first use
  // so a dial tick is never queued behind an asynchronous audio decoder.
  function communityBuffer(uri) {
    if (communityBuffers.has(uri)) return communityBuffers.get(uri);
    const bytes = atob(uri.slice(uri.indexOf(',') + 1));
    const view = new DataView(Uint8Array.from(bytes, char => char.charCodeAt(0)).buffer);
    let fmt = 0, pcm = 0, size = 0;
    for (let i = 12; i + 8 <= bytes.length;) {
      const type = bytes.slice(i, i + 4), length = view.getUint32(i + 4, true);
      if (type === 'fmt ') fmt = i + 8;
      if (type === 'data') { pcm = i + 8; size = length; }
      i += 8 + length + length % 2;
    }
    const count = view.getUint16(fmt + 2, true), rate = view.getUint32(fmt + 4, true);
    const stride = view.getUint16(fmt + 12, true), bits = view.getUint16(fmt + 14, true);
    const output = context.createBuffer(count, size / stride, rate);
    for (let c = 0; c < count; c++) {
      const channel = output.getChannelData(c);
      for (let i = 0, p = pcm + c * bits / 8; i < channel.length; i++, p += stride) {
        channel[i] = bits === 8 ? (view.getUint8(p) - 128) / 128 : view.getInt16(p, true) / 32768;
      }
    }
    communityBuffers.set(uri, output);
    return output;
  }

  function removeVoice(voice) {
    voices.delete(voice);
    for (const node of voice.nodes) {
      try { node.disconnect(); } catch {}
    }
  }

  function silence() {
    gesture++;
    for (const voice of [...voices]) {
      try { voice.source.stop(); } catch {}
      removeVoice(voice);
    }
    lastTick = -Infinity;
    lastTickTheme = null;
  }

  function makeNoise(audio) {
    const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * 0.024), audio.sampleRate);
    const samples = buffer.getChannelData(0);
    // A fixed noise grain gives the dial a consistent mechanical character.
    let seed = 0x51f15e;
    for (let i = 0; i < samples.length; i++) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      samples[i] = (seed >>> 0) / 0x80000000 - 1;
    }
    return buffer;
  }

  // Short mono samples are built once at the device's sample rate. The circuit,
  // wood and handheld voices use original waveforms, with no external assets.
  function themedSample(theme, sound) {
    const key = theme + '/' + sound;
    if (samples.has(key)) return samples.get(key);
    const scan = sound === 'scan';
    const length = sound === 'date' ? .116 : sound === 'apply' ? .108 : sound === 'page' ? .052 : scan ? .032 : .024;
    const rate = context.sampleRate;
    const buffer = context.createBuffer(1, Math.ceil(rate * length), rate);
    const data = buffer.getChannelData(0);
    const upperPole = 1 - Math.exp(-TAU * 3400 / rate);
    const lowerPole = 1 - Math.exp(-TAU * 750 / rate);
    let seed = 0x17d348f1, low = 0, lastNoise = 0;
    function pulse(t, hz) {
      // A band-limited pulse, softer than switching a square oscillator.
      const phase = TAU * t * hz;
      return Math.sin(phase) + .27 * Math.sin(3 * phase) + .1 * Math.sin(5 * phase);
    }
    for (let i = 0; i < data.length; i++) {
      const t = i / rate, u = t / length;
      const edge = Math.min(1, t / .001, (length - t) / .003);
      if (theme === 'cyberpunk') {
        // A dry contact opens into a descending frequency sweep when spun.
        const hz = scan ? 1960 : 1120;
        const phase = TAU * hz * t * (1 - (scan ? .39 : .04) * u);
        const signal = Math.sin(phase) + .24 * Math.sin(phase * 2.01);
        data[i] = edge * .103 * Math.exp(-(scan ? 2.6 : 4.6) * u) * signal;
      } else if (theme === 'jianghu') {
        seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
        const white = (seed >>> 0) / 0x80000000 - 1;
        low += upperPole * (white - low);
        const friction = low - lastNoise;
        lastNoise += lowerPole * (low - lastNoise);
        if (sound === 'date') {
          // Two soft strokes, like the hand releasing and flattening a scroll.
          const strokes = Math.exp(-(((u - .24) / .19) ** 2)) + .6 * Math.exp(-(((u - .67) / .15) ** 2));
          data[i] = edge * .19 * strokes * friction;
        } else {
          const body = Math.sin(TAU * (scan ? 660 : 550) * t) + .47 * Math.sin(TAU * 1321 * t);
          data[i] = edge * (.10 * body * Math.exp(-4.3*u) + .15 * friction * Math.exp(-13*u));
        }
      } else {
        // Short original register tones. Confirmation has a distinct second tap.
        const second = sound === 'apply' && t >= .05;
        const elapsed = second ? t - .05 : t;
        let hz = scan ? 1175 : 880;
        if (sound === 'page') hz = 740;
        if (sound === 'apply') hz = second ? 1046 : 698;
        const attack = Math.min(1, elapsed / .0015);
        data[i] = edge * attack * .076 * pulse(elapsed, hz) * Math.exp(-elapsed / (sound === 'apply' ? .012 : .008));
      }
    }
    samples.set(key, buffer);
    return buffer;
  }

  // Call from pointer/key input. Never called by tick(), a timer, or page load.
  function unlock() {
    if (!canPlay()) return Promise.resolve(false);
    if (unlocking) return unlocking;
    try {
      if (!context) {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return Promise.resolve(false);
        context = new Audio({ latencyHint: 'interactive' });
      }
      if (context.state === 'closed') return Promise.resolve(false);
      if (!noise) noise = makeNoise(context);
      if (context.state === 'running') return Promise.resolve(true);
      unlocking = Promise.resolve(context.resume())
        .then(() => canPlay() && context.state === 'running')
        .catch(() => false)
        .finally(() => { unlocking = null; });
      return unlocking;
    } catch {
      return Promise.resolve(false);
    }
  }

  function play(sound, theme, major = false) {
    if (!canPlay() || !context || !noise || context.state !== 'running') return false;
    const now = context.currentTime;
    if (now - lastTick < MIN_INTERVAL) return false;

    let voice;
    try {
      const source = context.createBufferSource();
      voice = { source, nodes: [source] };
      source.loop = false;
      let length;
      const dialSound = sound === 'tick' || sound === 'scan';
      const uri = typeof theme === 'object' && theme ? theme[dialSound ? 'dial' : 'select'] : null;
      if (uri) {
        source.buffer = communityBuffer(uri);
        const gain = context.createGain();
        voice.nodes.push(gain);
        source.playbackRate.value = sound === 'scan' ? 1.07 : major ? .94 : 1;
        length = Math.min(dialSound ? .11 : .75, source.buffer.duration / source.playbackRate.value);
        const edge = Math.min(.004, length / 3);
        // A bounded envelope keeps even a full-scale recording comfortable.
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(.28, now + edge);
        gain.gain.setValueAtTime(.28, now + length - edge);
        gain.gain.linearRampToValueAtTime(0, now + length);
        source.connect(gain);
        gain.connect(context.destination);
      } else if (typeof theme === 'string') {
        const buffer = themedSample(theme, sound);
        source.buffer = buffer;
        source.playbackRate.value = major ? .91 : 1;
        length = buffer.duration / source.playbackRate.value;
        source.connect(context.destination);
      } else {
        const filter = context.createBiquadFilter(), gain = context.createGain();
        voice.nodes.push(filter, gain);
        source.buffer = noise;
        filter.type = 'bandpass';
        filter.frequency.value = major ? 1250 : 1550;
        filter.Q.value = .65;
        length = major ? .020 : .016;
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(major ? .13 : .10, now + .0008);
        gain.gain.exponentialRampToValueAtTime(.0001, now + length - .002);
        gain.gain.linearRampToValueAtTime(0, now + length);
        source.connect(filter);
        filter.connect(gain);
        gain.connect(context.destination);
      }
      source.onended = () => removeVoice(voice);
      voices.add(voice);
      source.start(now);
      source.stop(now + length);
      lastTick = now;
      lastTickTheme = sound === 'tick' || sound === 'scan' ? theme : null;
      played++;
      return true;
    } catch {
      if (voice) {
        try { voice.source.stop(); } catch {}
        removeVoice(voice);
      }
      return false;
    }
  }

  function tick({ major = false } = {}) {
    const theme = currentTheme();
    const fast = theme && lastTickTheme === theme && context && context.currentTime - lastTick < .115;
    return play(fast ? 'scan' : 'tick', theme, major);
  }

  // Only called by explicit UI actions. Discard late resumes and superseded cues;
  // rapid input is sampled at its current position rather than queued for replay.
  function feedback(action, major = false) {
    const theme = currentTheme();
    if (!theme || !canPlay()) return false;
    const sound = action === 'preview' ? 'tick' : action;
    if (sound === 'date' && theme !== 'jianghu') return false;
    if ((sound === 'page' || sound === 'apply') && theme !== 'pokedex' && !theme.select) return false;
    if (!['tick','page','apply','date'].includes(sound)) return false;
    const perform = () => sound === 'tick' ? tick({major}) : play(sound, theme);
    const ticket = ++gesture;
    if (context?.state === 'running') return perform();
    const started = Date.now();
    return unlock().then(ready => ready && ticket === gesture && currentTheme() === theme &&
      Date.now() - started < 180 && perform());
  }

  function setEnabled(value) {
    enabled = !!value;
    if (!enabled) silence();
    try { localStorage.setItem(PREFERENCE_KEY, enabled ? 'on' : 'off'); } catch {}
    return enabled;
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) silence();
  });
  document.addEventListener('pageago:theme-package-change', () => {
    silence();
    communityBuffers.clear();
  });
  window.addEventListener('blur', silence);
  window.addEventListener('pagehide', silence);
  window.addEventListener('storage', event => {
    if (event.key !== PREFERENCE_KEY && event.key !== null) return;
    try { enabled = localStorage.getItem(PREFERENCE_KEY) !== 'off'; } catch { return; }
    if (!enabled) silence();
  });

  window.TraceDialAudio = Object.freeze({
    unlock,
    tick,
    feedback,
    setEnabled,
    get themed() { return currentTheme() !== null; },
    get enabled() { return enabled; },
    get debug() {
      return { enabled, contextState: context?.state || 'uninitialized', played, activeSources: voices.size };
    },
  });
})();
