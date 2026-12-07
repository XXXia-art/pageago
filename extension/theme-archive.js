/* A .pageago-theme is a standard single-volume ZIP with a root manifest.json. */
(() => {
  'use strict';
  const MAX_BYTES = 1200 * 1024;
  const MAX_ENTRIES = 32;
  const MAX_MANIFEST = 32 * 1024;
  const signatures = {local: 0x04034b50, central: 0x02014b50, end: 0x06054b50, descriptor: 0x08074b50};
  const mimes = {png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', wav: 'audio/wav'};
  const crcTable = Uint32Array.from({length: 256}, (_, n) => {
    for (let bit = 0; bit < 8; bit++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
    return n >>> 0;
  });
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8', {fatal: true});
  const viewOf = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  function fail(message = 'ZIP 结构不受支持或文件不完整。') { throw new Error(message); }
  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
    return (crc ^ 0xffffffff) >>> 0;
  }
  function extension(path) { return path.slice(path.lastIndexOf('.') + 1).toLowerCase(); }
  function safePath(path) {
    if (path === 'manifest.json') return true;
    // Only relative assets, with ordinary named segments (including Unicode).
    if (!path.startsWith('assets/') || path.length > 180 || path.includes('\\') ||
        /[\u0000-\u001f\u007f:*?"<>|]/u.test(path)) return false;
    const pieces = path.replace(/\/$/, '').split('/');
    if (pieces.some(p => !p || p === '.' || p === '..' || /^[. ]|[. ]$/u.test(p))) return false;
    return path.endsWith('/') || Object.hasOwn(mimes, extension(path));
  }

  function readEntries(bytes) {
    const view = viewOf(bytes);
    const u16 = p => view.getUint16(p, true), u32 = p => view.getUint32(p, true);
    let end = bytes.length - 22;
    // ZIPs made by native file managers can have an archive comment.
    const minimum = Math.max(0, end - 65535);
    for (; end >= minimum; end--) {
      if (u32(end) === signatures.end && end + 22 + u16(end + 20) === bytes.length) break;
    }
    if (end < minimum || u16(end + 4) || u16(end + 6)) fail();
    const count = u16(end + 10), directory = u32(end + 16);
    if (count !== u16(end + 8) || count < 1 || count > MAX_ENTRIES ||
        directory + u32(end + 12) !== end) fail();
    const entries = new Map(), spans = [];
    let p = directory, expanded = 0;
    for (let i = 0; i < count; i++) {
      if (p + 46 > end || u32(p) !== signatures.central || u16(p + 34)) fail();
      const flags = u16(p + 8), method = u16(p + 10), crc = u32(p + 16);
      const packed = u32(p + 20), size = u32(p + 24), nameLength = u16(p + 28);
      const next = p + 46 + nameLength + u16(p + 30) + u16(p + 32);
      if (next > end || (flags & ~0x080e) || ![0, 8].includes(method) || (method === 0 && packed !== size)) fail();
      const path = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLength));
      const mode = (u32(p + 38) >>> 16) & 0xf000;
      if (!safePath(path) || entries.has(path) || (mode && ![0x4000, 0x8000].includes(mode))) {
        fail('主题包包含重复路径或不支持的文件。');
      }
      const limit = path.endsWith('/') ? 0 : path === 'manifest.json' ? MAX_MANIFEST :
        extension(path) === 'wav' ? 128 * 1024 : 256 * 1024;
      expanded += size;
      if (size > limit || expanded > MAX_BYTES) fail('主题包展开后超出素材大小限制。');
      const local = u32(p + 42);
      if (local + 30 > directory || u32(local) !== signatures.local || u16(local + 6) !== flags ||
          u16(local + 8) !== method || u16(local + 26) !== nameLength) fail();
      const start = local + 30 + nameLength + u16(local + 28);
      let recordEnd = start + packed;
      if (recordEnd > directory || decoder.decode(bytes.subarray(local + 30, local + 30 + nameLength)) !== path) fail();
      let counters = local + 14;
      if (flags & 8) {
        if (recordEnd + 12 > directory) fail();
        counters = recordEnd + (u32(recordEnd) === signatures.descriptor ? 4 : 0);
        recordEnd = counters + 12;
      }
      if (recordEnd > directory || u32(counters) !== crc || u32(counters + 4) !== packed || u32(counters + 8) !== size) fail();
      entries.set(path, {method, crc, size, data: bytes.subarray(start, start + packed)});
      spans.push([local, recordEnd]);
      p = next;
    }
    // All local records must be accounted for. Reject overlapping or hidden records.
    let offset = 0;
    for (const [start, finish] of spans.sort((a, b) => a[0] - b[0])) {
      if (start !== offset) fail();
      offset = finish;
    }
    if (p !== end || offset !== directory || !entries.has('manifest.json')) fail('请把 manifest.json 放在主题包的根目录。');
    return entries;
  }

  async function unpack(entry) {
    let bytes = entry.data;
    if (entry.method === 8) {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      const reader = stream.getReader();
      bytes = new Uint8Array(entry.size);
      let offset = 0;
      try {
        while (true) {
          const {done, value} = await reader.read();
          if (done) break;
          if (offset + value.length > bytes.length) {
            await reader.cancel();
            fail();
          }
          bytes.set(value, offset);
          offset += value.length;
        }
      } finally { reader.releaseLock(); }
      if (offset !== bytes.length) fail();
    }
    if (crc32(bytes) !== entry.crc) fail('主题包校验失败，请重新选择完整文件。');
    return bytes;
  }

  function base64(bytes) {
    const chunks = [];
    for (let i = 0; i < bytes.length; i += 8192) chunks.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
    return btoa(chunks.join(''));
  }

  async function parse(buffer) {
    const isView = ArrayBuffer.isView(buffer);
    if (!isView && Object.prototype.toString.call(buffer) !== '[object ArrayBuffer]') fail();
    const bytes = isView ? new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength) : new Uint8Array(buffer);
    if (bytes.length < 22 || bytes.length > MAX_BYTES) fail('作品包须为不超过 1200 KiB 的 ZIP 文件。');
    const entries = readEntries(bytes);
    const manifest = JSON.parse(decoder.decode(await unpack(entries.get('manifest.json'))));
    if (manifest?.schemaVersion !== 2) fail('作品包需要版本 2 的 manifest.json。');
    if (manifest && typeof manifest === 'object' && Object.hasOwn(manifest, 'stage')) {
      fail('交互舞台主题由官方舞台托管，不支持从 .pageago-theme 压缩包载入。');
    }
    const resolved = new Map();
    async function asset(path, type) {
      if (typeof path !== 'string' || !entries.has(path) || !path.startsWith('assets/') ||
          !mimes[extension(path)]?.startsWith(type + '/')) fail('清单引用的素材不存在或格式不匹配。');
      if (!resolved.has(path)) {
        resolved.set(path, 'data:' + mimes[extension(path)] + ';base64,' + base64(await unpack(entries.get(path))));
      }
      return resolved.get(path);
    }
    if ('scenes' in manifest) {
      if (!Array.isArray(manifest.scenes) || manifest.scenes.length > 12) fail('最多可使用 12 个场景。');
      for (const scene of manifest.scenes) {
        if (!scene || typeof scene !== 'object') fail();
        scene.image = await asset(scene.image, 'image');
      }
    }
    if ('sounds' in manifest) {
      if (!manifest.sounds || Array.isArray(manifest.sounds) || typeof manifest.sounds !== 'object') fail();
      for (const key of ['dial', 'select']) {
        if (Object.hasOwn(manifest.sounds, key)) manifest.sounds[key] = await asset(manifest.sounds[key], 'audio');
      }
    }
    for (const [name, entry] of entries) {
      if (name.endsWith('/')) await unpack(entry);
      else if (name !== 'manifest.json' && !resolved.has(name)) fail('请移除清单未使用的素材文件。');
    }
    return globalThis.PageAgoThemePackage.validate(manifest);
  }

  // Stored entries make export synchronous, portable and deterministic. Import also accepts regular deflate.
  function zip(files) {
    const local = [], central = [];
    let offset = 0, centralSize = 0;
    for (const [name, data] of files) {
      const filename = encoder.encode(name);
      const localHeader = new Uint8Array(30 + filename.length), l = viewOf(localHeader);
      const directoryHeader = new Uint8Array(46 + filename.length), d = viewOf(directoryHeader);
      const crc = crc32(data);
      l.setUint32(0, signatures.local, true); d.setUint32(0, signatures.central, true);
      d.setUint16(4, 20, true); d.setUint32(42, offset, true);
      for (const [head, shift] of [[l, 0], [d, 2]]) {
        head.setUint16(4 + shift, 20, true); head.setUint16(6 + shift, 0x800, true);
        head.setUint16(12 + shift, 0x21, true); // 1980-01-01
        head.setUint32(14 + shift, crc, true); head.setUint32(18 + shift, data.length, true);
        head.setUint32(22 + shift, data.length, true); head.setUint16(26 + shift, filename.length, true);
      }
      localHeader.set(filename, 30); directoryHeader.set(filename, 46);
      local.push(localHeader, data); central.push(directoryHeader);
      offset += localHeader.length + data.length; centralSize += directoryHeader.length;
    }
    const end = new Uint8Array(22), e = viewOf(end);
    e.setUint32(0, signatures.end, true); e.setUint16(8, files.size, true); e.setUint16(10, files.size, true);
    e.setUint32(12, centralSize, true); e.setUint32(16, offset, true);
    const result = new Uint8Array(offset + centralSize + end.length);
    if (result.length > MAX_BYTES) fail('导出的作品包超过大小限制。');
    let pos = 0;
    for (const part of [...local, ...central, end]) { result.set(part, pos); pos += part.length; }
    return result;
  }

  function pack(value) {
    const theme = globalThis.PageAgoThemePackage.validate(value);
    if (theme.schemaVersion !== 2) fail('作品包导出需要版本 2 的主题。');
    const files = new Map(), paths = new Map();
    function store(url, basename) {
      if (paths.has(url)) return paths.get(url);
      const comma = url.indexOf(','), mime = url.slice(5, url.indexOf(';'));
      const ext = Object.keys(mimes).find(k => mimes[k] === mime);
      const path = 'assets/' + basename + '.' + ext;
      files.set(path, Uint8Array.from(atob(url.slice(comma + 1)), c => c.charCodeAt(0)));
      paths.set(url, path);
      return path;
    }
    for (const frame of theme.scenes || []) {
      const hh = String(Math.floor(frame.minute / 60)).padStart(2, '0'), mm = String(frame.minute % 60).padStart(2, '0');
      frame.image = store(frame.image, 'scene-' + hh + mm);
    }
    for (const name of Object.keys(theme.sounds || {})) theme.sounds[name] = store(theme.sounds[name], name);
    files.set('manifest.json', encoder.encode(JSON.stringify(theme, null, 2) + '\n'));
    return zip(files);
  }

  globalThis.PageAgoThemeArchive = Object.freeze({MAX_BYTES, parse, pack});
})();
