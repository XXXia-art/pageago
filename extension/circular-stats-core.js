/* Local calendar periods and interval statistics. No storage, DOM or network. */
(() => {
  'use strict';

  const key = date => `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const noon = value => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new RangeError('Expected a local date in YYYY-MM-DD format.');
    const date = new Date(value + 'T12:00:00');
    if (!Number.isFinite(+date) || key(date) !== value) throw new RangeError('Invalid local date.');
    return date;
  };
  const startOfDay = value => +new Date(value + 'T00:00:00');
  const shift = (value, amount) => { const date = noon(value); date.setDate(date.getDate() + amount); return key(date); };
  const shortDate = value => { const date = noon(value); return `${date.getMonth() + 1}月${date.getDate()}日`; };

  function period(anchor, mode = 'day') {
    const selected = noon(anchor);
    let startKey = anchor, endKey, label;
    if (mode === 'day') {
      endKey = shift(startKey, 1);
      label = `${selected.getFullYear()}年${shortDate(anchor)}`;
    } else if (mode === 'week') {
      startKey = shift(anchor, -((selected.getDay() + 6) % 7));
      endKey = shift(startKey, 7);
      const lastKey = shift(endKey, -1), year = noon(startKey).getFullYear(), lastYear = noon(lastKey).getFullYear();
      label = `${year}年${shortDate(startKey)} — ${year === lastYear ? '' : lastYear + '年'}${shortDate(lastKey)}`;
    } else if (mode === 'month') {
      startKey = anchor.slice(0, 7) + '-01';
      const end = noon(startKey); end.setMonth(end.getMonth() + 1); endKey = key(end);
      label = `${selected.getFullYear()}年${selected.getMonth() + 1}月`;
    } else throw new RangeError('Expected day, week or month.');
    const days = [];
    for (let value = startKey; value < endKey; value = shift(value, 1)) {
      days.push({key: value, start: startOfDay(value), end: startOfDay(shift(value, 1))});
    }
    return {start: startOfDay(startKey), end: startOfDay(endKey), startKey, endKey, days, label};
  }

  function unionMs(items) {
    if (!items.length) return 0;
    const sorted = [...items].sort((a, b) => a.a - b.a || a.b - b.b);
    let total = 0, start = sorted[0].a, end = sorted[0].b;
    for (let i = 1; i < sorted.length; i++) {
      const item = sorted[i];
      if (item.a > end) { total += end - start; start = item.a; end = item.b; }
      else end = Math.max(end, item.b);
    }
    return total + end - start;
  }

  const timestamp = value => typeof value === 'number' ? value : Date.parse(value);
  function summarize(sessions, anchor, mode = 'day', {now = Date.now(), activityCutoff = now, siteIdentity} = {}) {
    const bounds = period(anchor, mode), clock = +now, cap = Math.min(clock, activityCutoff);
    if (!Number.isFinite(clock) || !Number.isFinite(cap)) throw new RangeError('Expected finite current and activity timestamps.');
    const items = [], groups = new Map();
    for (const session of Array.isArray(sessions) ? sessions : []) {
      if (!session || typeof session !== 'object') continue;
      const start = timestamp(session.start), end = timestamp(session.end);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
      const a = Math.max(bounds.start, start), b = Math.min(bounds.end, end, cap);
      if (b <= a) continue;
      let url;
      try { url = new URL(session.url); } catch { continue; }
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) continue;
      const host = url.hostname.toLowerCase().replace(/\.$/, '');
      const fallback = host.replace(/^www\./, '');
      let identity;
      try { identity = siteIdentity?.(host); } catch {}
      const domain = typeof identity?.domain === 'string' && identity.domain ? identity.domain : fallback;
      const name = typeof identity?.name === 'string' && identity.name ? identity.name : domain;
      items.push({...session, url: url.href, host, a, b, domain});
      if (!groups.has(domain)) groups.set(domain, {domain, name, host, url: url.href, items: []});
    }
    items.sort((a, b) => a.a - b.a || a.b - b.b || String(a.id ?? '').localeCompare(String(b.id ?? '')));
    for (const item of items) groups.get(item.domain).items.push(item);
    const sites = [...groups.values()].map(site => ({
      ...site,
      unionMs: unionMs(site.items), records: site.items.length, pages: new Set(site.items.map(item => item.url)).size
    })).sort((a, b) => b.unionMs - a.unionMs || a.domain.localeCompare(b.domain));
    const days = bounds.days.map(day => {
      const clipped = items.filter(item => item.b > day.start && item.a < day.end)
        .map(item => ({...item, a: Math.max(item.a, day.start), b: Math.min(item.b, day.end)}));
      return {...day, unionMs: unionMs(clipped), records: clipped.length,
        pages: new Set(clipped.map(item => item.url)).size, hasRecords: clipped.length > 0, future: day.start > clock};
    });
    return {...bounds, period: bounds, mode, anchor, items, sites, days, unionMs: unionMs(items), records: items.length,
      pages: new Set(items.map(item => item.url)).size,
      availableDays: days.filter(day => day.hasRecords).length,
      elapsedDays: days.filter(day => !day.future).length};
  }

  globalThis.TraceCircularStatsCore = Object.freeze({period, summarize});
})();
