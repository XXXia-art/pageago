/* Mounts an isolated <iframe sandbox="allow-scripts"> stage hosted on the build's approved static origin.
   Only anonymized clock, motion, pointer and 5-tier activity buckets are ever posted to the stage. */
(() => {
  'use strict';

  const configuredBase = document.querySelector('meta[name="pageago-theme-stage-base"]')?.content || '';
  const slugPath = /^[a-z0-9]+(?:-[a-z0-9]+)*\/stage\.html$/;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const HALF_HOUR = 30 * 60 * 1000;
  const TWO_HOURS = 2 * 60 * 60 * 1000;
  const FOUR_HOURS = 4 * 60 * 60 * 1000;

  const stageBase = (() => {
    try {
      const url = new URL(configuredBase);
      const ghPages = url.protocol === 'https:' && /^[a-z0-9](?:[a-z0-9-]{0,38})\.github\.io$/i.test(url.hostname) && !url.port;
      const local = url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname);
      if ((!ghPages && !local) || url.username || url.password || url.search || url.hash) return null;
      if (!url.pathname.endsWith('/')) url.pathname += '/';
      return url;
    } catch {
      return null;
    }
  })();

  let minute = 720, activityLevel = 0, scrubbing = false;
  let activeTheme = null, frame = null, backdrop = null, revealTimer = 0;
  let lastSoundAt = -Infinity, pointerDown = false;

  function periodOf(m) {
    const t = ((m % 1440) + 1440) % 1440;
    if (t < 300 || t >= 1260) return 'night';
    if (t < 450) return 'dawn';
    if (t < 690) return 'morning';
    if (t < 840) return 'noon';
    if (t < 1050) return 'afternoon';
    return 'sunset';
  }

  function isDarkPaper(hex) {
    if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) return false;
    const channels = [1, 3, 5].map(start => {
      const v = parseInt(hex.slice(start, start + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return (0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]) < 0.179;
  }

  function bucketForMs(ms) {
    if (!Number.isFinite(ms) || ms <= 0) return 0;
    if (ms < HALF_HOUR) return 1;
    if (ms < TWO_HOURS) return 2;
    if (ms < FOUR_HOURS) return 3;
    return 4;
  }

  function resolveStageUrl(stage) {
    if (!stageBase || !stage || typeof stage.path !== 'string' || !slugPath.test(stage.path)) return null;
    try {
      const url = new URL(stage.path, stageBase);
      if (url.origin !== stageBase.origin || !url.pathname.startsWith(stageBase.pathname) ||
          url.search || url.hash) return null;
      return url.href;
    } catch {
      return null;
    }
  }

  function snapshot() {
    const clamped = Math.max(0, Math.min(1440, minute));
    return {
      minute: clamped,
      dayProgress: Number((clamped / 1440).toFixed(5)),
      period: periodOf(clamped),
      scrubbing,
      activityLevel,
      dark: isDarkPaper(activeTheme?.palette?.paper),
      reducedMotion: Boolean(motion.matches),
      palette: activeTheme?.palette ? {...activeTheme.palette} : null,
      placement: activeTheme?.stage?.placement || 'room',
    };
  }

  function post(payload) {
    try {
      frame?.contentWindow?.postMessage(payload, '*');
    } catch { /* Detached or unloading frame. */ }
  }

  function broadcastState() {
    if (!frame) return;
    post({type: 'pageago:state', ...snapshot()});
  }

  function markReady() {
    window.clearTimeout(revealTimer);
    revealTimer = 0;
    if (!frame) return;
    frame.dataset.ready = 'true';
    if (backdrop) backdrop.dataset.ready = 'true';
  }

  function teardown() {
    window.clearTimeout(revealTimer);
    revealTimer = 0;
    if (frame) {
      frame.onload = null;
      frame.remove();
      frame = null;
    }
    if (backdrop) {
      backdrop.remove();
      backdrop = null;
    }
    delete document.documentElement.dataset.stagePlacement;
    const room = document.getElementById('daylight-room');
    if (room) {
      room.setAttribute('aria-hidden', 'true');
      room.style.removeProperty('--theme-scene-ratio');
    }
  }

  function mount() {
    teardown();
    const theme = window.PageAgoThemePackage?.current?.(document);
    activeTheme = theme;
    if (!theme || theme.schemaVersion !== 2 || !theme.stage || document.documentElement.hasAttribute('data-embed')) {
      return;
    }
    const url = resolveStageUrl(theme.stage);
    if (!url) return;

    const placement = theme.stage.placement || 'room';
    const room = document.getElementById('daylight-room');
    if (placement === 'room' && !room) return;

    const iframe = document.createElement('iframe');
    iframe.id = 'community-theme-stage';
    iframe.setAttribute('sandbox', 'allow-scripts');
    iframe.setAttribute('referrerpolicy', 'no-referrer');
    iframe.setAttribute('title', theme.name + ' · 交互舞台');
    iframe.addEventListener('load', () => {
      if (frame !== iframe) return;
      post({type: 'pageago:init', version: 1, state: snapshot()});
      broadcastState();
      window.clearTimeout(revealTimer);
      revealTimer = window.setTimeout(markReady, 350);
    });

    frame = iframe;
    if (placement === 'backdrop') {
      backdrop = document.createElement('div');
      backdrop.id = 'community-theme-backdrop';
      backdrop.append(iframe);
      document.documentElement.dataset.stagePlacement = 'backdrop';
      document.body.prepend(backdrop);
    } else {
      room.style.setProperty('--theme-scene-ratio', String(theme.stage.aspectRatio || 2.4));
      room.removeAttribute('aria-hidden');
      room.append(iframe);
    }
    iframe.src = url;
  }

  window.addEventListener('message', event => {
    if (!frame || event.source !== frame.contentWindow) return;
    const data = event.data;
    if (!data || typeof data !== 'object' || typeof data.type !== 'string') return;
    if (data.type === 'pageago:stage-ready') {
      markReady();
      post({type: 'pageago:init', version: 1, state: snapshot()});
      broadcastState();
    } else if (data.type === 'pageago:stage-sound') {
      const now = performance.now();
      if (now - lastSoundAt < 50) return;
      if (data.cue === 'select' || data.cue === 'dial') {
        lastSoundAt = now;
        window.TraceDialAudio?.feedback?.(data.cue === 'dial' ? 'tick' : 'preview');
      }
    }
  });

  // Forward normalized viewport pointer coordinates to full-screen backdrop stages
  // while keeping pointer-events: none on the backdrop so native scrolling and UI never break.
  function forwardPointer(event, clicked = false) {
    if (!frame || !backdrop) return;
    const w = window.innerWidth || 1, h = window.innerHeight || 1;
    post({
      type: 'pageago:pointer',
      x: Number(Math.max(0, Math.min(1, event.clientX / w)).toFixed(4)),
      y: Number(Math.max(0, Math.min(1, event.clientY / h)).toFixed(4)),
      down: pointerDown,
      clicked,
    });
  }

  window.addEventListener('pointermove', event => forwardPointer(event, false), {passive: true});
  window.addEventListener('pointerdown', event => {
    pointerDown = true;
    forwardPointer(event, false);
  }, {passive: true});
  window.addEventListener('pointerup', event => {
    pointerDown = false;
    forwardPointer(event, false);
  }, {passive: true});
  document.addEventListener('click', event => {
    if (!frame || !backdrop) return;
    if (event.target?.closest?.('button, a, input, label, dialog, aside, [role="slider"], [role="group"], .event-tag, #theme-library-panel')) {
      return;
    }
    forwardPointer(event, true);
  }, {passive: true});

  const dialNode = document.getElementById('hour-dial');
  if (dialNode && typeof MutationObserver === 'function') {
    new MutationObserver(() => {
      const next = dialNode.hasAttribute('data-dragging');
      if (next !== scrubbing) {
        scrubbing = next;
        broadcastState();
      }
    }).observe(dialNode, {attributes: true, attributeFilter: ['data-dragging']});
  }

  document.addEventListener('pageago:theme-package-change', mount);
  motion.addEventListener('change', broadcastState);

  window.PageAgoThemeStage = Object.freeze({
    configured: () => Boolean(stageBase),
    resolveUrl: resolveStageUrl,
    setMinute(value) {
      if (!Number.isFinite(value) || value === minute) return;
      minute = value;
      broadcastState();
    },
    setActivityMs(ms) {
      const next = bucketForMs(ms);
      if (next === activityLevel) return;
      activityLevel = next;
      broadcastState();
    },
  });
  mount();
})();
