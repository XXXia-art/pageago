/* Community themes are listed in a registry file kept in the project repository. Each entry points at a theme
   package in the author's own repository. Requests go only to the one origin chosen when the extension is built. */
(() => {
  'use strict';
  const configuredUrl = document.querySelector('meta[name="pageago-theme-registry"]')?.content || '';
  const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const owner = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
  const repoName = /^[A-Za-z0-9._-]{1,100}$/;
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
  const safeRepo = value => {
    if (typeof value !== 'string') return false;
    const [user, name, ...rest] = value.split('/');
    return !rest.length && owner.test(user || '') && repoName.test(name || '') && name !== '.' && name !== '..';
  };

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
      if (!item || typeof item.id !== 'string' || item.id.length > 48 || !slug.test(item.id) ||
          !safeLabel(item.name) || !safeLabel(item.author) || !safeRepo(item.repo) || next.has(item.id)) continue;
      next.set(item.id, {id: item.id, name: item.name, author: item.author, repo: item.repo});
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
      // The package sits at a fixed place in the author's repository, as in Obsidian's community themes.
      const url = registry.origin + '/' + entry.repo + '/HEAD/theme.pageago-theme';
      const bytes = await fetchBytes(url, window.PageAgoThemeArchive.MAX_BYTES, signal);
      let theme;
      try {
        theme = window.PageAgoThemePackage.validate(await window.PageAgoThemeArchive.parse(
          bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)));
      } catch (error) {
        throw new Error('这个主题的作品包未通过校验：' + (error.message || '格式错误。'));
      }
      if (theme.id !== entry.id) throw new Error('主题包的 ID 与社区清单不一致。');
      return theme;
    }
  });
})();
