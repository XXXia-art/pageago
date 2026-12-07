/* Community themes are listed in community/themes.json and deployed to the project's official GitHub Pages
   sandboxed stage origin. Requests go only to the single registry origin configured when the extension is built. */
(() => {
  'use strict';
  const configuredUrl = document.querySelector('meta[name="pageago-theme-registry"]')?.content || '';
  const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const REGISTRY_LIMIT = 256 * 1024;
  const MAX_ENTRIES = 1000;
  const invalid = () => new Error('主题服务返回了无效的数据。');

  // Only the project's GitHub raw host (or loopback, for local development) is ever contacted.
  const registry = (() => {
    try {
      const url = new URL(configuredUrl);
      const raw = url.protocol === 'https:' && url.hostname === 'raw.githubusercontent.com';
      const local = url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname);
      return (raw || local) && !url.username && !url.password && !url.search && !url.hash ? url : null;
    } catch {
      return null;
    }
  })();

  let entries = new Map();

  const safeLabel = value => typeof value === 'string' && value.length > 0 && value.length <= 120;

  async function readBytes(response, limit) {
    if (!response.body || Number(response.headers.get('Content-Length')) > limit) throw invalid();
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    try {
      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) {
          await reader.cancel();
          throw invalid();
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return bytes;
  }

  async function fetchBytes(url, limit, signal) {
    if (!registry) throw new Error('此版本尚未连接社区主题库。');
    const timeout = AbortSignal.timeout(15000);
    const response = await fetch(url, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store'
    });
    if (!response.ok) {
      const messages = {
        404: '找不到这个主题，可能已下架，请刷新社区列表。',
        403: '请求较多，请稍后再试。',
        429: '请求较多，请稍后再试。'
      };
      throw new Error(messages[response.status] || '社区主题库暂时无法访问，请稍后再试。');
    }
    return readBytes(response, limit);
  }

  function parseRegistry(bytes) {
    let list;
    try {
      list = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes));
    } catch {
      throw invalid();
    }
    if (!Array.isArray(list)) throw invalid();
    const next = new Map();
    // One broken entry must not hide everyone else's theme; review checks the file before it is merged.
    for (const item of list.slice(0, MAX_ENTRIES)) {
      if (!item || typeof item !== 'object' || Array.isArray(item) ||
          typeof item.id !== 'string' || item.id.length > 48 || !slug.test(item.id) ||
          !safeLabel(item.name) || !safeLabel(item.author) || next.has(item.id)) continue;
      if (Object.keys(item).some(key => key !== 'id' && key !== 'name' && key !== 'author')) continue;
      next.set(item.id, {id: item.id, name: item.name, author: item.author});
    }
    return next;
  }

  async function load(signal) {
    entries = parseRegistry(await fetchBytes(registry && registry.href, REGISTRY_LIMIT, signal));
    return entries;
  }

  window.PageAgoCommunity = Object.freeze({
    configured: () => Boolean(registry),
    async list({signal} = {}) {
      const found = await load(signal);
      return {themes: [...found.values()].map(({id, name, author}) => ({id, name, author})), nextCursor: null};
    },
    async get(id, {signal} = {}) {
      if (typeof id !== 'string' || !slug.test(id)) throw invalid();
      const entry = (entries.get(id) || (await load(signal)).get(id));
      if (!entry) throw new Error('找不到这个主题，可能已下架，请刷新社区列表。');
      const manifestUrl = new URL('stages/' + entry.id + '/manifest.json', registry.href);
      if (manifestUrl.origin !== registry.origin) throw invalid();
      const bytes = await fetchBytes(manifestUrl.href, window.PageAgoThemePackage.MAX_BYTES, signal);
      let theme;
      try {
        theme = window.PageAgoThemePackage.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes));
      } catch (error) {
        throw new Error('这个主题的配置未通过校验：' + (error.message || '格式错误。'));
      }
      if (theme.id !== entry.id) throw new Error('主题包的 ID 与社区清单不一致。');
      if (!theme.stage || theme.stage.path !== entry.id + '/stage.html') {
        throw new Error('舞台主题的入口路径与社区清单不一致。');
      }
      return theme;
    }
  });
})();
