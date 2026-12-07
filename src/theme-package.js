/* The submission service and the extension both validate the same declarative format. */
(() => {
  'use strict';

  const MAX_BYTES = 1536 * 1024;
  const V1_MAX_BYTES = 512 * 1024;
  const MAX_IMAGE_BYTES = 256 * 1024;
  const MAX_AUDIO_BYTES = 128 * 1024;
  const MAX_SIDE = 2048;
  const FIELDS = ['schemaVersion', 'id', 'name', 'author', 'version', 'palette', 'shape', 'font'];
  const active = new WeakMap();

  function requireFields(value, required, optional = []) {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        required.some(key => !Object.hasOwn(value, key)) ||
        Object.keys(value).some(key => !required.includes(key) && !optional.includes(key))) {
      throw new Error('主题包字段不完整或不受支持。');
    }
  }

  function label(value) {
    if (typeof value !== 'string' || !value.trim() || value.length > 60 ||
        /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value)) {
      throw new Error('主题名称和作者名须为 1–60 个可显示字符。');
    }
    return value.trim();
  }

  function invalidScene() { throw new Error('场景须为有效的静态 PNG、JPEG 或 WebP 图片，边长最多 2048 像素。'); }

  function checkSize(width, height) {
    if (!width || !height || width > MAX_SIDE || height > MAX_SIDE) invalidScene();
  }

  function checkPng(bytes, view) {
    if (!bytes.startsWith('\x89PNG\r\n\x1a\n') || bytes.slice(12, 16) !== 'IHDR' ||
        bytes.length < 33 || view.getUint32(8) !== 13) invalidScene();
    checkSize(view.getUint32(16), view.getUint32(20));
    let pixels = false;
    for (let start = 8; start + 12 <= bytes.length;) {
      const size = view.getUint32(start), end = start + 12 + size;
      const type = bytes.slice(start + 4, start + 8);
      if (end > bytes.length || (start !== 8 && type === 'IHDR') ||
          ['acTL', 'fcTL', 'fdAT'].includes(type)) invalidScene();
      if (type === 'IDAT' && size) pixels = true;
      if (type === 'IEND' && size === 0 && end === bytes.length && pixels) return;
      start = end;
    }
    invalidScene();
  }

  function checkJpeg(bytes, view) {
    if (!bytes.startsWith('\xff\xd8') || !bytes.endsWith('\xff\xd9')) invalidScene();
    let hasFrame = false;
    for (let start = 2; start + 4 < bytes.length;) {
      if (bytes.charCodeAt(start++) !== 255) invalidScene();
      while (bytes.charCodeAt(start) === 255) start++;
      const marker = bytes.charCodeAt(start++);
      if (!marker || start + 2 > bytes.length) invalidScene();
      const size = view.getUint16(start);
      if (size < 2 || start + size > bytes.length) invalidScene();
      if ([0xc0, 0xc1, 0xc2].includes(marker)) {
        if (hasFrame || size < 8) invalidScene();
        checkSize(view.getUint16(start + 5), view.getUint16(start + 3));
        hasFrame = true;
      }
      if (marker === 0xda && hasFrame && start + size < bytes.length - 2) return;
      start += size;
    }
    invalidScene();
  }

  function checkWebp(bytes, view) {
    if (bytes.length < 30 || !bytes.startsWith('RIFF') || bytes.slice(8, 12) !== 'WEBP' ||
        view.getUint32(4, true) + 8 !== bytes.length) invalidScene();
    let pixels = false, start = 12;
    while (start + 8 <= bytes.length) {
      const type = bytes.slice(start, start + 4), size = view.getUint32(start + 4, true);
      const offset = start + 8;
      start = offset + size + size % 2;
      if (start > bytes.length || type === 'ANIM' || type === 'ANMF') invalidScene();
      if (type === 'VP8X') {
        if (offset !== 20 || size !== 10 || (view.getUint8(offset) & 2)) invalidScene();
        const uint24 = pos => view.getUint16(pos, true) + view.getUint8(pos + 2) * 65536;
        checkSize(uint24(offset + 4) + 1, uint24(offset + 7) + 1);
      } else if (type === 'VP8L') {
        if (pixels || size < 5 || bytes.charCodeAt(offset) !== 0x2f) invalidScene();
        const bits = view.getUint32(offset + 1, true);
        checkSize((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
        pixels = true;
      } else if (type === 'VP8 ') {
        if (pixels || size < 10 || bytes.slice(offset + 3, offset + 6) !== '\x9d\x01\x2a') invalidScene();
        checkSize(view.getUint16(offset + 6, true) & 0x3fff, view.getUint16(offset + 8, true) & 0x3fff);
        pixels = true;
      }
    }
    if (start !== bytes.length || !pixels) invalidScene();
  }

  function checkScene(value) {
    if (typeof value !== 'string' || value.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 32) {
      throw new Error('内嵌场景图片最多 256 KiB。');
    }
    const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
    if (!match || match[2].length % 4 !== 0) invalidScene();
    const bytes = atob(match[2]);
    if (bytes.length > MAX_IMAGE_BYTES) throw new Error('内嵌场景图片最多 256 KiB。');
    const view = new DataView(Uint8Array.from(bytes, c => c.charCodeAt(0)).buffer);
    const check = {png: checkPng, jpeg: checkJpeg, webp: checkWebp}[match[1]];
    check(bytes, view);
    return value;
  }

  function checkSound(value) {
    function invalid() { throw new Error('音效请使用最长 1.5 秒且不超过 128 KiB 的 PCM WAV。'); }
    if (typeof value !== 'string' || value.length > 4 * Math.ceil(MAX_AUDIO_BYTES / 3) + 32) invalid();
    const match = /^data:audio\/wav;base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
    if (!match || match[1].length % 4 !== 0) invalid();
    const bytes = atob(match[1]);
    if (bytes.length > MAX_AUDIO_BYTES || bytes.length < 44 || !bytes.startsWith('RIFF') ||
        bytes.slice(8, 12) !== 'WAVE') invalid();
    const view = new DataView(Uint8Array.from(bytes, c => c.charCodeAt(0)).buffer);
    if (view.getUint32(4, true) + 8 !== bytes.length) invalid();
    let block = 0, rate = 0, found = false;
    let offset = 12;
    while (offset + 8 <= bytes.length) {
      const type = bytes.slice(offset, offset + 4), length = view.getUint32(offset + 4, true);
      const start = offset + 8;
      offset = start + length + length % 2;
      if (offset > bytes.length) invalid();
      if (type === 'fmt ') {
        if (rate || length < 16 || view.getUint16(start, true) !== 1) invalid();
        const channels = view.getUint16(start + 2, true), depth = view.getUint16(start + 14, true);
        rate = view.getUint32(start + 4, true);
        block = channels * depth / 8;
        if (![1, 2].includes(channels) || ![8, 16].includes(depth) || rate < 8000 || rate > 48000 ||
            view.getUint32(start + 8, true) !== block * rate || view.getUint16(start + 12, true) !== block) invalid();
      } else if (type === 'data') {
        if (found || !rate || length === 0 || length % block || length > 1.5 * rate * block) invalid();
        found = true;
      }
    }
    if (!found || offset !== bytes.length) invalid();
    return value;
  }

  function checkColor(color) {
    if (typeof color !== 'string' || !/^#[a-f0-9]{6}$/i.test(color)) {
      throw new Error('主题颜色请使用六位十六进制色值。');
    }
    return color.toLowerCase();
  }

  function checkTimeline(timeline, accent) {
    requireFields(timeline, ['points'], ['stroke', 'width', 'marker', 'labelSide']);
    const {points, stroke = accent, width = 4, marker = 'circle', labelSide = 'alternate'} = timeline;
    if (!Array.isArray(points) || points.length < 2 || points.length > 64) throw new Error('路径需要 2–64 个坐标点。');
    const knots = points.map((point, index) => {
      if (!Array.isArray(point) || point.length !== 2 || point.some(n => !Number.isFinite(n) || n < 0 || n > 1)) {
        throw new Error('路径坐标须为 0 到 1 之间的两个数值。');
      }
      if (index && point[0] === points[index - 1][0] && point[1] === points[index - 1][1]) {
        throw new Error('相邻的路径坐标不能重合。');
      }
      return [point[0], point[1]];
    });
    if (!Number.isFinite(width) || width < 1 || width > 12 || !['circle', 'square', 'diamond'].includes(marker) ||
        !['above', 'below', 'alternate'].includes(labelSide)) throw new Error('路径线宽、标记或标签位置无效。');
    return {points: knots, stroke: checkColor(stroke), width, marker, labelSide};
  }

  function checkStage(stage) {
    requireFields(stage, ['path'], ['placement', 'aspectRatio']);
    if (typeof stage.path !== 'string' || stage.path.length > 64 ||
        !/^[a-z0-9]+(?:-[a-z0-9]+)*\/stage\.html$/.test(stage.path)) {
      throw new Error('舞台入口须为 "<主题ID>/stage.html" 格式的相对路径。');
    }
    const placement = stage.placement ?? 'room';
    if (!['room', 'backdrop'].includes(placement)) {
      throw new Error('舞台位置只能是 room 或 backdrop。');
    }
    const aspectRatio = stage.aspectRatio ?? 2.4;
    if (!Number.isFinite(aspectRatio) || aspectRatio < 0.5 || aspectRatio > 5) {
      throw new Error('舞台宽高比须为 0.5 到 5 之间的数值。');
    }
    return {path: stage.path, placement, aspectRatio};
  }

  function validate(value) {
    const schemaVersion = value?.schemaVersion;
    if (schemaVersion === 1) requireFields(value, FIELDS, ['scene']);
    else if (schemaVersion === 2) requireFields(value, [...FIELDS, 'timeline'], ['scenes', 'sounds', 'layout', 'stage']);
    else throw new Error('支持版本 1 和版本 2 的主题格式。');
    if (typeof value.id !== 'string' || value.id.length > 48 ||
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value.id)) throw new Error('主题 ID 请使用小写字母、数字和连字符，最多 48 个字符。');
    if (typeof value.version !== 'string' || !/^(?:0|[1-9][0-9]{0,5})(?:\.(?:0|[1-9][0-9]{0,5})){2}$/.test(value.version)) {
      throw new Error('请使用类似 1.0.0 的主题版本号。');
    }
    requireFields(value.palette, ['paper', 'ink', 'accent']);
    const palette = {};
    for (const key of ['paper', 'ink', 'accent']) {
      palette[key] = checkColor(value.palette[key]);
    }
    if (!['square', 'soft', 'pill'].includes(value.shape) || !['system', 'serif', 'mono'].includes(value.font)) {
      throw new Error('主题的标签形状或字体不受支持。');
    }
    const theme = {schemaVersion, id: value.id, name: label(value.name), author: label(value.author),
      version: value.version, palette, shape: value.shape, font: value.font};
    if (Object.hasOwn(value, 'scene')) theme.scene = checkScene(value.scene);
    if (schemaVersion === 2) {
      theme.timeline = checkTimeline(value.timeline, palette.accent);
      if (Object.hasOwn(value, 'layout')) {
        requireFields(value.layout, ['scenePosition', 'sceneWidth']);
        const {scenePosition, sceneWidth} = value.layout;
        if (!['before', 'after'].includes(scenePosition) || !['compact', 'wide', 'full'].includes(sceneWidth)) {
          throw new Error('场景只能位于时间轴前方或后方，并使用紧凑、宽幅或全宽布局。');
        }
        theme.layout = {scenePosition, sceneWidth};
      }
      if (Object.hasOwn(value, 'stage')) {
        theme.stage = checkStage(value.stage);
      }
      if (Object.hasOwn(value, 'scenes')) {
        if (!Array.isArray(value.scenes) || !value.scenes.length || value.scenes.length > 12) {
          throw new Error('场景序列需要 1–12 个关键帧。');
        }
        theme.scenes = value.scenes.map((item, index) => {
          requireFields(item, ['minute', 'image']);
          if (!Number.isInteger(item.minute) || item.minute < 0 || item.minute >= 1440 ||
              (index === 0 ? item.minute !== 0 : item.minute <= value.scenes[index - 1].minute)) {
            throw new Error('场景应从第 0 分钟开始，按分钟递增排列。');
          }
          return {minute: item.minute, image: checkScene(item.image)};
        });
      }
      if (Object.hasOwn(value, 'sounds')) {
        requireFields(value.sounds, [], ['dial', 'select']);
        theme.sounds = {};
        for (const name of ['dial', 'select']) {
          if (Object.hasOwn(value.sounds, name)) theme.sounds[name] = checkSound(value.sounds[name]);
        }
      }
      if (new Blob([JSON.stringify(theme)]).size > MAX_BYTES) throw new Error('完整主题展开后最多 1536 KiB。');
    }
    return theme;
  }

  function parse(json) {
    if (typeof json !== 'string' || json.length > MAX_BYTES) throw new Error('完整主题最多 1536 KiB。');
    const size = new Blob([json]).size;
    if (size > MAX_BYTES) throw new Error('完整主题最多 1536 KiB。');
    const parsed = JSON.parse(json);
    if (parsed?.schemaVersion === 1 && size > V1_MAX_BYTES) throw new Error('版本 1 主题最多 512 KiB。');
    return validate(parsed);
  }

  function luminance(color) {
    const channels = [1, 3, 5].map(start => {
      const v = parseInt(color.slice(start, start + 2), 16) / 255;
      return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
    });
    return .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2];
  }

  function notify(doc, theme) {
    if (theme) active.set(doc, theme);
    else active.delete(doc);
    if (doc.defaultView?.CustomEvent) doc.dispatchEvent(new doc.defaultView.CustomEvent(
      'pageago:theme-package-change', {detail: theme}
    ));
  }

  function apply(doc, value) {
    const theme = value == null ? null : validate(value);
    const root = doc.documentElement, room = doc.getElementById('daylight-room');
    let image = doc.getElementById('community-theme-scene');
    if (!theme) {
      for (const key of ['paper', 'ink', 'accent', 'on-accent', 'scheme']) root.style.removeProperty('--community-' + key);
      delete root.dataset.communityShape;
      delete root.dataset.communityFont;
      image?.remove();
      notify(doc, null);
      return;
    }
    for (const [key, color] of Object.entries(theme.palette)) root.style.setProperty('--community-' + key, color);
    root.style.setProperty('--community-scheme', luminance(theme.palette.paper) < .179 ? 'dark' : 'light');
    root.style.setProperty('--community-on-accent', luminance(theme.palette.accent) < .179 ? '#ffffff' : '#000000');
    root.dataset.communityShape = theme.shape;
    root.dataset.communityFont = theme.font;
    if (theme.scene && room) {
      if (!image) {
        image = doc.createElement('img');
        image.id = 'community-theme-scene';
        image.alt = '';
        image.addEventListener('load', () => { image.dataset.ready = 'true'; });
        image.addEventListener('error', () => { delete image.dataset.ready; });
        room.append(image);
      }
      if (image.getAttribute('src') !== theme.scene) {
        delete image.dataset.ready;
        image.src = theme.scene;
      }
    } else image?.remove();
    notify(doc, theme);
  }

  globalThis.PageAgoThemePackage = Object.freeze({MAX_BYTES, V1_MAX_BYTES, validate, parse, apply, current: doc => active.get(doc) || null});
})();
