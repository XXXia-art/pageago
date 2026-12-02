/* Local calendar heatmap statistics. Pure data; no storage, DOM or network. */
(() => {
  'use strict';
  const HOUR = 3600000;
  const key = date => `${String(date.getUTCFullYear()).padStart(4, '0')}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
  const calendar = (year, month = 0, day = 1) => {
    const date = new Date(0);
    date.setUTCFullYear(year, month, day); date.setUTCHours(12, 0, 0, 0);
    return date;
  };
  const localStart = date => {
    const local = new Date(0);
    local.setFullYear(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    local.setHours(0, 0, 0, 0);
    return +local;
  };
  const add = (date, days) => { const next = new Date(date); next.setUTCDate(next.getUTCDate() + days); return next; };
  const timestamp = value => typeof value === 'number' ? value : typeof value === 'string' ? Date.parse(value) : NaN;
  const level = (ms, weekly = false) => !ms ? 0 : ms >= (weekly ? 28 : 4) * HOUR ? 4 : ms >= (weekly ? 14 : 2) * HOUR ? 3 : ms >= (weekly ? 3.5 : .5) * HOUR ? 2 : 1;

  function unionMs(intervals) {
    if (!intervals.length) return 0;
    intervals.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let [start, end] = intervals[0], total = 0;
    for (let i = 1; i < intervals.length; i++) {
      const [a, b] = intervals[i];
      if (a > end) { total += end - start; start = a; end = b; }
      else end = Math.max(end, b);
    }
    return total + end - start;
  }

  function summarize(sessions, year, {now = Date.now(), activityCutoff = now} = {}) {
    const value = typeof year === 'number' ? year : typeof year === 'string' && /^\d{1,4}$/.test(year) ? Number(year) : NaN;
    if (!Number.isInteger(value) || value < 1 || value > 9999) throw new RangeError('Expected a calendar year between 1 and 9999.');
    const clock = +now, cap = Math.min(clock, activityCutoff);
    if (!Number.isFinite(clock) || !Number.isFinite(cap)) throw new RangeError('Expected finite current and activity timestamps.');
    year = value;
    const first = calendar(year), last = calendar(year + 1), start = localStart(first), end = localStart(last);
    const days = [], weeks = [], weekByKey = new Map(), yearPages = new Set();
    let firstMonday = add(first, -((first.getUTCDay() + 6) % 7));
    for (let date = firstMonday; localStart(date) < end; date = add(date, 7)) {
      const finish = add(date, 7), week = {startKey: key(date), endKey: key(finish), start: localStart(date), end: localStart(finish), days: [], records: new Set(), pages: new Set(), unionMs: 0, availableDays: 0, elapsedDays: 0};
      weeks.push(week);
      for (let i = 0; i < 7; i++) weekByKey.set(key(add(date, i)), week);
    }
    // UTC is only the Gregorian calendar counter. Every activity boundary is local.
    // This also retains 365/366 cells when a time zone skips a calendar date.
    for (let date = first; date.getUTCFullYear() === year; date = add(date, 1)) {
      const day = {key: key(date), start: localStart(date), end: localStart(add(date, 1)), intervals: [], pages: new Set(), records: new Set()};
      days.push(day); weekByKey.get(day.key).days.push(day.key);
    }
    let recordCount = 0;
    for (let index = 0; index < (Array.isArray(sessions) ? sessions.length : 0); index++) {
      const session = sessions[index];
      if (!session || typeof session !== 'object') continue;
      const from = timestamp(session.start), to = timestamp(session.end);
      if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) continue;
      const a = Math.max(start, from), b = Math.min(end, to, cap);
      if (b <= a) continue;
      let url;
      try { url = new URL(session.url); } catch { continue; }
      if (!['http:', 'https:'].includes(url.protocol)) continue;
      url.username = ''; url.password = '';
      const page = url.href;
      recordCount++; yearPages.add(page);
      // Find the first intersecting day, then visit only this interval's days.
      let lo = 0, hi = days.length;
      while (lo < hi) { const mid = (lo + hi) >>> 1; if (days[mid].end <= a) lo = mid + 1; else hi = mid; }
      for (let i = lo; i < days.length && days[i].start < b; i++) {
        const day = days[i], x = Math.max(day.start, a), y = Math.min(day.end, b);
        if (y <= x) continue;
        day.intervals.push([x, y]); day.pages.add(page); day.records.add(index);
        const week = weekByKey.get(day.key);
        week.pages.add(page); week.records.add(index);
      }
    }
    let total = 0, availableDays = 0, elapsedDays = 0;
    const resultDays = days.map(day => {
      const ms = unionMs(day.intervals), hasRecords = day.records.size > 0, future = day.start > clock;
      const week = weekByKey.get(day.key);
      total += ms; availableDays += hasRecords ? 1 : 0; elapsedDays += future ? 0 : 1;
      week.unionMs += ms; week.availableDays += hasRecords ? 1 : 0; week.elapsedDays += future ? 0 : 1;
      return {key: day.key, start: day.start, end: day.end, unionMs: ms, records: day.records.size, pages: day.pages.size, hasRecords, future, level: level(ms)};
    });
    return {year, start, end, days: resultDays, weeks: weeks.map(week => ({
      startKey: week.startKey, endKey: week.endKey, start: week.start, end: week.end,
      unionMs: week.unionMs, records: week.records.size, pages: week.pages.size,
      hasRecords: week.records.size > 0, future: week.start > clock, level: level(week.unionMs, true),
      availableDays: week.availableDays, elapsedDays: week.elapsedDays, days: week.days
    })), unionMs: total, records: recordCount, pages: yearPages.size, availableDays, elapsedDays};
  }
  globalThis.TraceActivityHeatmapCore = Object.freeze({summarize});
})();
