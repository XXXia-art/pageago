/* The selected time decides the picture; there is no independent playback clock. */
(() => {
  'use strict';
  let minute = 720, scenes = [], stage = null, front = null;
  let aspectKnown = false;
  const layers = new Map();
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function sceneAt(frames, value, reduced) {
    const time = Math.max(0, Math.min(1440, value)) % 1440;
    let index = 0;
    while (index + 1 < frames.length && frames[index + 1].minute <= time) index++;
    const current = frames[index];
    const next = frames[(index + 1) % frames.length];
    const boundary = index + 1 < frames.length ? next.minute : 1440;
    const transition = Math.min(24, (boundary - current.minute) / 4);
    const progress = reduced || current.image === next.image ? 0 :
      Math.max(0, 1 - (boundary - time) / transition);
    return {current: current.image, next: next.image, mix: progress * progress * (3 - 2 * progress)};
  }

  function imageFor(url) {
    let image = layers.get(url);
    if (image) return image;
    image = document.createElement('img');
    image.alt = '';
    image.decoding = 'async';
    image.onload = () => {
      image.dataset.ready = 'true';
      if (!aspectKnown && image.naturalWidth && image.naturalHeight) {
        stage.parentElement.style.setProperty('--theme-scene-ratio', String(image.naturalWidth / image.naturalHeight));
        aspectKnown = true;
      }
      render();
    };
    image.onerror = () => { image.dataset.failed = 'true'; render(); };
    layers.set(url, image);
    stage.append(image);
    image.src = url;
    return image;
  }

  function removeImage(url, image) {
    image.onload = image.onerror = null;
    image.remove();
    layers.delete(url);
  }

  function render() {
    if (!stage || !scenes.length) return;
    const {current, next, mix} = sceneAt(scenes, minute, motion.matches);
    const primary = imageFor(current);
    const overlay = mix > 0 ? imageFor(next) : null;
    // Keep the previous decoded frame beneath a pending image during rapid scrubs.
    if (primary.dataset.ready) front = primary;
    if (primary.dataset.failed) front = null;
    for (const [url, image] of layers) {
      if (image !== primary && image !== overlay && image !== front) removeImage(url, image);
    }
    if (front) {
      front.style.zIndex = '0';
      front.style.opacity = '1';
    }
    if (overlay && overlay !== front) {
      overlay.style.zIndex = '1';
      overlay.style.opacity = overlay.dataset.ready && front ? String(mix) : '0';
    }
    stage.toggleAttribute('data-ready', Boolean(front));
  }

  function changeTheme() {
    for (const [url, image] of layers) removeImage(url, image);
    front = null;
    aspectKnown = false;
    stage?.parentElement?.style.removeProperty('--theme-scene-ratio');
    stage?.remove();
    stage = null;
    const theme = window.PageAgoThemePackage?.current?.(document);
    scenes = theme?.schemaVersion === 2 ? (theme.scenes || []) : [];
    const room = document.getElementById('daylight-room');
    if (!scenes.length || !room || document.documentElement.hasAttribute('data-embed')) return;
    stage = document.createElement('div');
    stage.id = 'community-theme-daily-scene';
    room.append(stage);
    render();
  }

  document.addEventListener('pageago:theme-package-change', changeTheme);
  motion.addEventListener('change', render);
  window.PageAgoThemeMedia = Object.freeze({
    setMinute(value) {
      if (!Number.isFinite(value) || value === minute) return;
      minute = value;
      render();
    }
  });
  changeTheme();
})();
