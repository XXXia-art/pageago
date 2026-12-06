/* Community requests use only the catalog origin chosen by the extension distributor. */
(() => {
  'use strict';
  const origin = document.querySelector('meta[name="pageago-theme-service"]')?.content || '';
  const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const safeLabel = value => typeof value === 'string' && value.length > 0 && value.length <= 120;
  const invalid = () => new Error('主题服务返回了无效的数据。');

  async function readJson(response, limit) {
    if (!response.body || !/^application\/json\b/i.test(response.headers.get('Content-Type') || '') ||
        Number(response.headers.get('Content-Length')) > limit) throw invalid();
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8', {fatal: true});
    let bytes = 0;
    let json = '';
    try {
      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > limit) {
          await reader.cancel();
          throw invalid();
        }
        json += decoder.decode(value, {stream: true});
      }
    } finally {
      reader.releaseLock();
    }
    try {
      return JSON.parse(json + decoder.decode());
    } catch {
      // A truncated or non-JSON body must not surface a raw SyntaxError to the author.
      throw invalid();
    }
  }

  async function request(path, limit, options = {}) {
    if (!origin) throw new Error('此版本尚未连接社区主题服务。');
    const timeout = AbortSignal.timeout(15000);
    const response = await fetch(origin + path, {
      ...options, signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
      credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store'
    });
    if (!response.ok) {
      const messages = {
        400: '主题包未通过校验，请检查文件格式。',
        404: '这个主题已下架，请刷新社区列表。',
        409: '相同的主题包已经投稿过了。',
        413: '主题包超过大小限制。',
        415: '请选择 JSON 主题文件。',
        422: '主题包未通过校验，请检查文件格式或使用示例。',
        429: '请求较多，请稍后再试。'
      };
      throw new Error(messages[response.status] || '主题服务暂时无法处理请求，请稍后再试。');
    }
    return readJson(response, limit);
  }

  window.PageAgoCommunity = Object.freeze({
    configured: () => Boolean(origin),
    async list({cursor, signal} = {}) {
      if (cursor != null && !uuid.test(cursor)) throw invalid();
      const page = await request('/v1/themes?schemaVersion=2' + (cursor ? '&cursor=' + cursor : ''), 128 * 1024, {signal});
      if (!page || !Array.isArray(page.themes) || page.themes.length > 100 ||
          (page.nextCursor != null && !uuid.test(page.nextCursor))) throw invalid();
      const themes = page.themes.map(item => {
        if (!item || !uuid.test(item.id) || !safeLabel(item.name) || !safeLabel(item.author) ||
            typeof item.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(item.version)) throw invalid();
        const {id, name, author, version} = item;
        const entry = {id, name, author, version};
        const p = item.palette;
        if (p && [p.paper, p.ink, p.accent].every(color => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color))) {
          entry.palette = {paper: p.paper, ink: p.ink, accent: p.accent};
        }
        return entry;
      });
      return {themes, nextCursor: page.nextCursor || null};
    },
    async get(id, {signal} = {}) {
      if (!uuid.test(id)) throw invalid();
      return window.PageAgoThemePackage.validate(await request('/v1/themes/' + id, window.PageAgoThemePackage.MAX_BYTES, {signal}));
    },
    async submit(theme, {signal} = {}) {
      const payload = window.PageAgoThemePackage.validate(theme);
      const result = await request('/v1/submissions', 2048, {
        method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload), signal
      });
      if (!result || result.status !== 'pending' || !uuid.test(result.id)) throw invalid();
      return {id: result.id, status: 'pending'};
    }
  });
})();
