// DOM integration for the bundled dashboard. All records and recorder messages are synthetic.
// Run with jsdom available to Node, via NODE_PATH if installed outside the checkout.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { setImmediate, setTimeout } from 'node:timers/promises';
import { deleteRecords, deletionScope, restoreDeletedRecords } from '../src/recorder-core.mjs';

const { JSDOM } = createRequire(import.meta.url)('jsdom');
// 源码在 src/，第三方在仓库根的 vendor/，按顺序解析。
const source = name => {
  for (const root of ['../src/', '../']) {
    try { return readFileSync(new URL(root + name, import.meta.url), 'utf8'); } catch {}
  }
  throw new Error(`missing source: ${name}`);
};
const html = source('index.template.html');
const scripts = [
  'vendor/tldts.umd.min.js', 'dial-audio.js', 'site-colors.js',
  'date-control.js', 'page-highlight.js', 'date-timeline-motion.js',
  'hour-dial.js', 'day-search.js', 'circular-stats-core.js', 'circular-stats.js',
  'activity-heatmap-core.js', 'activity-heatmap.js', 'dashboard.js',
].map(source);
const pageUrl = 'https://example.test/document?q=example#top';
const fixtureNow = () => +new Date(2026, 5, 15, 18);

function visits(date = new Date(fixtureNow())) {
  return [
    ['other-day', pageUrl, -1, 14],
    ['first', pageUrl, 0, 9],
    ['second', pageUrl, 0, 10],
    ['other-page', 'https://example.test/other', 0, 11],
  ].map(([id, url, day, hour]) => {
    const start = new Date(date.getFullYear(), date.getMonth(), date.getDate() + day, hour);
    const end = new Date(+start + 16_000);
    return { id, url, title: 'Synthetic document', start: start.toISOString(), end: end.toISOString() };
  });
}

function controlAnimationFrames(window) {
  let time = 0;
  let id = 0;
  const frames = new Map();
  window.performance.now = () => time;
  window.requestAnimationFrame = callback => {
    frames.set(++id, callback);
    return id;
  };
  window.cancelAnimationFrame = key => frames.delete(key);
  return (count, { timestampLag = 0 } = {}) => {
    for (let i = 0; i < count; i++) {
      time += 16;
      for (const [key, callback] of [...frames]) {
        if (frames.delete(key)) callback(time - timestampLag);
      }
    }
  };
}

function controlLongTimeouts(window, now) {
  const schedule = window.setTimeout.bind(window);
  const cancel = window.clearTimeout.bind(window);
  const pending = new Map();
  let nextId = 0;
  window.setTimeout = (callback, delay, ...args) => {
    if (delay < 10_000 || delay === undefined) return schedule(callback, delay, ...args);
    const id = --nextId;
    pending.set(id, { due: now() + delay, callback, args });
    return id;
  };
  window.clearTimeout = id => {
    if (!pending.delete(id)) cancel(id);
  };
  return () => {
    for (const [id, { due, callback, args }] of pending) {
      if (due > now()) continue;
      pending.delete(id);
      callback(...args);
    }
  };
}

async function dashboard(t, {
  extension = true, read, setRecording, remove, restore,
  now = fixtureNow, local = visits(new Date(now())),
  undoState = { nextId: 0, latest: null },
  observeRequests, initialImport, motion = false, calendarClock = false,
} = {}) {
  let recording = false;
  const response = extras => ({
    schema: 'trace.v1', recording, status: recording ? 'recording' : 'paused', sessions: local, ...extras,
  });
  const dom = new JSDOM(html, {
    url: extension ? 'chrome-extension://pageago-fixture/dashboard.html' : 'https://preview.example.test/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const { window } = dom;
  t.after(() => window.close());
  // Simulated browser and recorder share one clock, independent of the test machine's time.
  window.Date = class extends window.Date {
    constructor(...args) {
      super(...(args.length ? args : [now()]));
    }
    static now() {
      return now();
    }
  };
  const advanceFrames = motion ? controlAnimationFrames(window) : null;
  const runCalendarTimeouts = calendarClock ? controlLongTimeouts(window, now) : null;
  const reducedMotion = Object.assign(new window.EventTarget(), { matches: !motion });
  window.matchMedia = () => reducedMotion;
  window.Element.prototype.getAnimations = () => [];
  if (motion) window.Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {} });
  window.HTMLCanvasElement.prototype.getContext = () => ({ measureText: value => ({ width: value.length * 8 }) });
  // jsdom has no layout, modal focus trap, or canvas painting.
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () {
    if (!this.open) return;
    this.open = false;
    window.setTimeout(() => this.dispatchEvent(new window.Event('close')), 0);
  };
  let roomMinute;
  window.TraceDaylightRoom = { create: () => ({ setMinute(value) { roomMinute = value; } }) };
  window.TRACE_ICONS = {};
  window.TRACE_DEMO = response({ source: 'synthetic-demo' });
  if (initialImport) window.TRACE_LOCAL_DATA = initialImport;
  if (observeRequests) {
    window.Image = class {
      set src(url) {
        observeRequests('image', url);
        queueMicrotask(() => this.onerror?.());
      }
    };
    window.fetch = async url => {
      observeRequests('fetch', url);
      throw Error('Unexpected request in the offline dashboard');
    };
    window.XMLHttpRequest.prototype.open = function (method, url) {
      observeRequests(method, url);
      throw Error('Unexpected request in the offline dashboard');
    };
  }
  const messages = [];
  if (extension) {
    window.chrome = {
      runtime: {
        id: 'pageago-fixture',
        getURL: value => new URL(value, window.location.href).href,
        async sendMessage(message) {
          messages.push(structuredClone(message));
          if (message.type === 'trace:get') return read ? read(response()) : response();
          if (message.type === 'trace:set-recording') {
            recording = message.enabled;
            const result = setRecording?.(message, response) ?? response();
            recording = result.recording;
            return result;
          }
          if (message.type === 'trace:clear-data') {
            recording = false;
            local.length = 0;
            undoState.latest = null;
            return response();
          }
          if (message.type === 'trace:undo-delete') {
            const overridden = restore?.(message, response);
            if (overridden) return overridden;
            const latest = undoState.latest;
            if (!latest || message.undoToken !== latest.token || now() >= latest.expiresAt) {
              return response({ undoUnavailable: true });
            }
            const { state, restoredCount } = restoreDeletedRecords({ sessions: local }, latest.removed);
            local.splice(0, local.length, ...state.sessions);
            undoState.latest = null;
            return response({ restoredCount });
          }
          assert.equal(message.type, 'trace:delete-records');
          if (remove) return remove(message, response);
          const { state, deletedCount, deletionConflict, removed } = deleteRecords({ sessions: local }, deletionScope(message));
          if (deletionConflict) return response({ deletionConflict: true });
          if (!deletedCount) return response({ deletedCount });
          local.splice(0, local.length, ...state.sessions);
          const token = 'test-undo-' + ++undoState.nextId;
          const expiresAt = now() + 10_000;
          undoState.latest = { token, expiresAt, removed };
          return response({ deletedCount, undoToken: token, undoExpiresAt: expiresAt });
        },
      },
    };
  }
  for (const script of scripts) window.eval(script);
  await setImmediate();
  const find = selector => window.document.querySelector(selector);
  const click = selector => {
    const element = find(selector);
    assert.ok(element, `Expected ${selector}`);
    element.click();
  };
  const openPage = () => click(`#constellation .event-tag[data-url="${pageUrl}"]`);
  const action = id => `.detail-delete[data-session="${id}"]`;
  const visible = selector => {
    const element = find(selector);
    return Boolean(element && !element.closest('[hidden]'));
  };
  const writes = () => messages.filter(message => message.type !== 'trace:get');
  async function importFile(payload, { beforeRead, size, onRead } = {}) {
    const input = find('#import-input');
    const contents = JSON.stringify(payload);
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [{ size: size ?? Buffer.byteLength(contents), async text() { onRead?.(); await beforeRead; return contents; } }],
    });
    input.dispatchEvent(new window.Event('change'));
    await setImmediate();
  }
  async function importVisits({ prefix = 'import', beforeRead, source, host } = {}) {
    const sessions = visits(new Date(now())).map(record => {
      const url = new URL(record.url);
      if (host) url.host = host;
      return { ...record, id: `${prefix}-${record.id}`, url: url.href };
    });
    await importFile({ schema: 'trace.v1', source, sessions }, { beforeRead });
  }
  return {
    window, local, find, click, openPage, action, visible, writes, importFile, importVisits,
    snapshot: () => window.traceSnapshot(), advanceFrames, runCalendarTimeouts, roomMinute: () => roomMinute,
    setReducedMotion(matches) {
      reducedMotion.matches = matches;
      reducedMotion.dispatchEvent(new window.Event('change'));
    },
  };
}

const pageDayAction = '#detail-delete-day';
const confirmButton = '#dialog-content button.danger';
const undoAction = '#delete-undo-action';

function captureExports({ window }) {
  const downloads = [];
  let blob;
  window.URL.createObjectURL = value => { blob = value; return 'blob:synthetic-export'; };
  window.URL.revokeObjectURL = () => {};
  window.HTMLAnchorElement.prototype.click = function () { downloads.push({ blob, name: this.download }); };
  return downloads;
}

async function readExport({ window }, download) {
  assert.ok(download, 'expected an exported file');
  const reader = new window.FileReader();
  const text = await new Promise((resolve, reject) => {
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsText(download.blob);
  });
  return JSON.parse(text);
}

function enterExportDate({ find, window }, selector, date) {
  const input = find(selector);
  input.value = date;
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  input.dispatchEvent(new window.Event('change', { bubbles: true }));
}

test('single-day export uses the viewed date and only the current source, including after a deletion', async t => {
  const app = await dashboard(t);
  const { click, local, importVisits, writes } = app;
  const original = structuredClone(local);
  async function exported(view, downloads, source, expected, demo = false) {
    view.click('#settings-button');
    const before = downloads.length;
    view.click('#export-button');
    assert.equal(view.find('#export-start').value, view.snapshot().date);
    assert.equal(downloads.length, before, 'opening the date picker does not download anything');
    const scope = view.find('#export-scope').textContent;
    const sourceLabel = { live: '本机记录', import: '导入文件', demo: '离线预览' }[view.snapshot().mode];
    assert.ok(scope.includes(sourceLabel));
    assert.match(scope, /完整网址/);
    assert.match(scope, /标题/);
    assert.equal(view.find('#export-day').getAttribute('aria-pressed'), 'true');
    view.click('#export-confirm');
    assert.equal(downloads.length, before + 1);
    assert.equal(view.find('#settings-dialog').open, false);
    const download = downloads.at(-1);
    const payload = await readExport(view, download);
    assert.equal(payload.schema, 'trace.v1');
    assert.equal(payload.source, source);
    assert.ok(Number.isFinite(Date.parse(payload.exportedAt)));
    assert.deepEqual(payload.sessions.map(({ host, ...record }) => record), expected);
    assert.equal(download.name, `pageago-${view.snapshot().date}${demo ? '-demo' : ''}.json`);
  }
  const downloads = captureExports(app);
  const todayRecords = original.slice(1);
  await exported(app, downloads, 'trace-recorder', todayRecords);
  app.openPage();
  click(app.action('first'));
  click(confirmButton);
  await setImmediate();
  const remaining = todayRecords.filter(record => record.id !== 'first');
  await exported(app, downloads, 'trace-recorder', remaining);
  await importVisits({ prefix: 'imported', source: 'custom-import', host: 'imported.example.test' });
  const imported = todayRecords.map(record => ({ ...record, id: 'imported-' + record.id,
    url: record.url.replace('example.test', 'imported.example.test') }));
  await exported(app, downloads, 'custom-import', imported);
  await importVisits({ prefix: 'demo', source: 'synthetic-demo' });
  await exported(app, downloads, 'synthetic-demo', todayRecords.map(record => ({ ...record, id: 'demo-' + record.id })), true);
  click('#settings-button');
  click('#return-live');
  await setImmediate();
  click('#close-dialog');
  await exported(app, downloads, 'trace-recorder', remaining);
  assert.deepEqual(writes().map(message => message.type), ['trace:delete-records']);

  const demo = await dashboard(t, { extension: false });
  await exported(demo, captureExports(demo), 'synthetic-demo', todayRecords, true);
  assert.deepEqual(demo.writes(), []);
});

test('range exports use inclusive local dates, clip both boundaries across DST and can be imported again', async t => {
  const previousTimeZone = process.env.TZ;
  process.env.TZ = 'America/New_York';
  t.after(() => {
    if (previousTimeZone === undefined) delete process.env.TZ;
    else process.env.TZ = previousTimeZone;
  });
  // March 8 starts at 05:00 UTC. March 10 starts at 04:00 UTC after the spring transition.
  const records = [
    ['ending-at-start', '2026-03-08T04:50:00Z', '2026-03-08T05:00:00Z'],
    ['cross-start', '2026-03-08T04:59:50Z', '2026-03-08T05:00:15Z'],
    ['cross-inner-midnight', '2026-03-09T03:59:58Z', '2026-03-09T04:00:06Z'],
    ['cross-end', '2026-03-10T03:59:45Z', '2026-03-10T04:00:11Z'],
    ['starting-at-end', '2026-03-10T04:00:00Z', '2026-03-10T04:01:00Z'],
  ].map(([id, start, end]) => ({
    id, url: pageUrl, title: id, start: new Date(start).toISOString(), end: new Date(end).toISOString(),
  }));
  const app = await dashboard(t, { local: structuredClone(records) });
  const { click, find, importFile, snapshot } = app;
  const downloads = captureExports(app);
  const original = snapshot();
  click('#settings-button');
  click('#export-button');
  click('#export-range');
  assert.equal(find('#export-range').getAttribute('aria-pressed'), 'true');
  enterExportDate(app, '#export-start', '2026-03-08');
  enterExportDate(app, '#export-end', '2026-03-09');
  click('#export-confirm');
  assert.equal(downloads.length, 1);
  assert.match(downloads[0].name, /2026-03-08.*2026-03-09.*\.json$/);
  const payload = await readExport(app, downloads[0]);
  assert.deepEqual(payload.sessions.map(({ host, ...row }) => row), [
    { ...records[1], start: '2026-03-08T05:00:00.000Z' },
    records[2],
    { ...records[3], end: '2026-03-10T04:00:00.000Z' },
  ]);
  assert.equal(snapshot().date, original.date);
  assert.deepEqual(snapshot().viewport, original.viewport);
  assert.deepEqual(app.local, records);

  if (find('#settings-dialog').open) click('#close-dialog');
  await importFile(payload);
  assert.equal(snapshot().mode, 'import');
  assert.equal(snapshot().allSessions, 3);
  assert.equal(snapshot().date, '2026-03-09');
  assert.deepEqual(app.writes(), []);
});

test('empty and reversed ranges cannot download, and leaving export keeps the main date', async t => {
  const app = await dashboard(t);
  const { click, find, snapshot } = app;
  const downloads = captureExports(app);
  const date = snapshot().date;
  click('#settings-button');
  assert.equal(find('#settings-dialog input[type=date]'), null);
  assert.equal(find('#measurement-info'), null);
  assert.equal(find('#restore-demo'), null);
  click('#export-button');
  enterExportDate(app, '#export-start', '');
  assert.equal(find('#export-confirm').disabled, true);
  enterExportDate(app, '#export-start', '2026-06-13');
  assert.equal(find('#export-confirm').disabled, true);
  click('#export-confirm');
  click('#export-range');
  enterExportDate(app, '#export-start', '2026-06-15');
  enterExportDate(app, '#export-end', '2026-06-14');
  assert.equal(find('#export-confirm').disabled, true);
  click('#export-confirm');
  assert.deepEqual(downloads, []);
  click('#export-back');
  assert.ok(find('#export-button'));
  assert.equal(find('#export-start'), null);
  assert.equal(snapshot().date, date);

  click('#export-button');
  click('#export-range');
  click('#export-day');
  enterExportDate(app, '#export-start', '2026-06-14');
  click('#export-confirm');
  assert.equal(downloads.length, 1);
  const exported = await readExport(app, downloads[0]);
  assert.deepEqual(exported.sessions.map(row => row.id), ['other-day']);
  assert.equal(downloads[0].name, 'pageago-2026-06-14.json');
  assert.equal(snapshot().date, date);
});

test('cancels or confirms a single live visit without altering other visits', async t => {
  const { window, click, find, openPage, action, snapshot, writes, local } = await dashboard(t);
  const { date, viewport, segments } = snapshot();
  openPage();
  assert.match(find(action('first')).getAttribute('aria-label'), /删除.+记录/);
  click(action('first'));
  assert.equal(find('#settings-dialog').open, true);
  assert.equal(find('#dialog-title').textContent, '删除这段记录？');
  assert.ok(find('#dialog-content .dialog-copy').textContent.includes(date));
  assert.equal(window.document.activeElement.textContent, '取消');
  click('#dialog-content button:not(.danger)');
  await setTimeout(0);
  assert.deepEqual(writes(), []);
  assert.equal(find('#settings-dialog').open, false);
  assert.equal(snapshot().segments, segments);
  assert.equal(window.document.activeElement, find(action('first')));

  click(action('first'));
  click('#dialog-content button.danger');
  await setImmediate();
  assert.deepEqual(writes(), [{ type: 'trace:delete-records', url: pageUrl, date, sessionId: 'first' }]);
  assert.equal(find('#settings-dialog').open, false);
  assert.equal(find('.block[data-session="first"]'), null);
  assert.equal(find(action('first')), null);
  assert.ok(find(action('second')));
  assert.equal(find('.detail-metric').textContent, '16s');
  assert.deepEqual(snapshot().viewport, viewport);
  assert.equal(snapshot().segments, segments - 1);

  click(action('second'));
  click('#dialog-content button.danger');
  await setImmediate();
  assert.equal(find('#inspector').inert, true);
  assert.equal(find('#inspector-content').children.length, 0);
  assert.equal(find(`#constellation .event-tag[data-url="${pageUrl}"]`), null);
  assert.deepEqual(local.map(record => record.id), ['other-day', 'other-page']);
  assert.equal(snapshot().allSessions, 2);
});

test('keeps the current record and confirmation available when saving fails', async t => {
  const { click, find, openPage, action, snapshot, writes } = await dashboard(t, {
    remove: (_message, response) => response({ status: 'error', error: '测试保存失败' }),
  });
  const { segments } = snapshot();
  openPage();
  click(action('first'));
  click('#dialog-content button.danger');
  await setImmediate();
  assert.equal(find('#settings-dialog').open, true);
  assert.equal(find('.detail-delete-error').textContent, '测试保存失败');
  assert.equal(find('.detail-delete-error').hidden, false);
  assert.equal(find('#dialog-content button.danger').disabled, false);
  assert.ok(find(action('first')));
  assert.equal(snapshot().segments, segments);
  assert.equal(snapshot().status, 'error');
  assert.equal(writes().length, 1);
});

test('deletes only the confirmed URL and day, updating the timeline and statistics', async t => {
  const today = new Date(fixtureNow());
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const local = visits(yesterday);
  const sibling = local.at(-1);
  local.push({
    ...sibling,
    id: 'query-variant',
    url: pageUrl.replace('?q=example', '?q=other'),
    start: new Date(Date.parse(sibling.start) + 60_000).toISOString(),
    end: new Date(Date.parse(sibling.end) + 60_000).toISOString(),
  }, { ...visits(today)[1], id: 'following-day' });
  const { window, visible, click, find, openPage, snapshot, writes } = await dashboard(t, { local });
  click('#date-previous');
  const { date, viewport, segments, circularStats, heatmap } = snapshot();
  const opener = find(`#constellation .event-tag[data-url="${pageUrl}"]`);
  opener.focus();
  openPage();
  assert.equal(visible(pageDayAction), true);
  click(pageDayAction);
  assert.equal(find('#settings-dialog').open, true);
  assert.equal(find('#dialog-title').textContent, '删除该网页当天的记录？');
  assert.ok(find('#dialog-content .dialog-copy').textContent.includes(date));
  assert.match(find('#dialog-content .dialog-copy').textContent, /2\s*段/);
  assert.equal(window.document.activeElement.textContent, '取消');
  click('#dialog-content button:not(.danger)');
  await setTimeout(0);
  assert.deepEqual(writes(), []);
  assert.equal(window.document.activeElement, find(pageDayAction));
  assert.equal(snapshot().segments, segments);
  assert.deepEqual(snapshot().viewport, viewport);

  click(pageDayAction);
  assert.equal(find(confirmButton).textContent, '删除');
  click(confirmButton);
  await setTimeout(0);
  assert.deepEqual(writes(), [{
    type: 'trace:delete-records', date, url: pageUrl, expectedSessionIds: ['first', 'second'],
  }]);
  assert.equal(find('#settings-dialog').open, false);
  assert.equal(find('#inspector').inert, true);
  assert.equal(window.document.activeElement, find(undoAction));
  assert.equal(opener.isConnected, false);
  assert.equal(snapshot().segments, segments - 2);
  assert.equal(snapshot().circularStats.unionMs, circularStats.unionMs - 32_000);
  assert.equal(snapshot().heatmap.totalMs, heatmap.totalMs - 32_000);
  assert.equal(snapshot().date, date);
  assert.deepEqual(snapshot().viewport, viewport);
  assert.deepEqual(local.map(record => record.id), ['other-day', 'other-page', 'query-variant', 'following-day']);
});

test('whole-day deletion confirms records later than the current clock before removing them', async t => {
  const [otherDay, first, , otherPage] = visits();
  const future = {
    ...first,
    id: 'future',
    start: new Date(fixtureNow() + 60_000).toISOString(),
    end: new Date(fixtureNow() + 76_000).toISOString(),
  };
  const local = [otherDay, first, future, otherPage];
  const { click, find, openPage, snapshot, writes } = await dashboard(t, { local });
  const { date } = snapshot();
  assert.equal(find('.block[data-session="future"]'), null);
  openPage();
  assert.equal(find('.detail-session[data-session="future"]'), null);

  click(pageDayAction);
  assert.equal(find('#settings-dialog').open, true);
  assert.match(find('#detail-delete-summary').textContent, /2 段活动（含 1 段时间晚于当前时刻）/);
  assert.deepEqual(writes(), []);
  assert.deepEqual(local.map(record => record.id), ['other-day', 'first', 'future', 'other-page']);

  click(confirmButton);
  await setImmediate();
  assert.deepEqual(writes(), [{
    type: 'trace:delete-records', date, url: pageUrl, expectedSessionIds: ['first', 'future'],
  }]);
  assert.deepEqual(local.map(record => record.id), ['other-day', 'other-page']);
  assert.equal(find('#settings-dialog').open, false);
  assert.equal(snapshot().segments, 1);
});

test('requires another confirmation when the set of visits changes without changing the count', async t => {
  const local = visits();
  const { window, click, find, openPage, snapshot, writes } = await dashboard(t, { local });
  const { date, segments } = snapshot();
  openPage();
  click(pageDayAction);
  local[2] = { ...local[2], id: 'replacement' };
  click(confirmButton);
  await setImmediate();
  assert.deepEqual(writes(), [{
    type: 'trace:delete-records', date, url: pageUrl, expectedSessionIds: ['first', 'second'],
  }]);
  assert.equal(find('#settings-dialog').open, true);
  assert.equal(find('.detail-delete-error').hidden, false);
  assert.match(find('#dialog-content .dialog-copy').textContent, /2\s*段/);
  assert.equal(window.document.activeElement.textContent, '取消');
  assert.equal(snapshot().segments, segments);
  assert.deepEqual(local.map(record => record.id), ['other-day', 'first', 'replacement', 'other-page']);

  click(confirmButton);
  await setImmediate();
  assert.deepEqual(writes().at(-1), {
    type: 'trace:delete-records', date, url: pageUrl, expectedSessionIds: ['first', 'replacement'],
  });
  assert.equal(find('#settings-dialog').open, false);
  assert.equal(snapshot().segments, segments - 2);
  assert.deepEqual(local.map(record => record.id), ['other-day', 'other-page']);
});

test('undo restores the last deleted rows and keeps activity recorded in the meantime', async t => {
  const yesterday = new Date(fixtureNow());
  yesterday.setDate(yesterday.getDate() - 1);
  const local = visits(yesterday);
  const { window, visible, click, find, openPage, snapshot, writes } = await dashboard(t, { local });
  click('#date-previous');
  const before = snapshot();
  openPage();
  click(pageDayAction);
  click(confirmButton);
  await setImmediate();
  assert.equal(find('#inspector').inert, true);
  assert.equal(visible(undoAction), true);
  assert.equal(window.document.activeElement, find(undoAction));
  assert.equal(find(undoAction).textContent, '撤销');
  assert.equal(snapshot().segments, before.segments - 2);

  const last = local.at(-1);
  const recent = {
    ...last,
    id: 'newly-recorded',
    url: pageUrl,
    start: new Date(Date.parse(last.start) + 60_000).toISOString(),
    end: new Date(Date.parse(last.end) + 60_000).toISOString(),
  };
  local.push(recent);
  window.document.dispatchEvent(new window.Event('visibilitychange'));
  await setImmediate();
  assert.equal(visible(undoAction), true);
  click(undoAction);
  await setImmediate();
  assert.deepEqual(writes().at(-1), { type: 'trace:undo-delete', undoToken: 'test-undo-1' });
  assert.equal(visible(undoAction), false);
  assert.deepEqual(local.map(record => record.id), ['other-day', 'first', 'second', 'other-page', 'newly-recorded']);
  assert.deepEqual(local.at(-1), recent);
  assert.equal(snapshot().date, before.date);
  assert.deepEqual(snapshot().viewport, before.viewport);
  assert.equal(snapshot().segments, before.segments + 1);
  assert.equal(snapshot().circularStats.unionMs, before.circularStats.unionMs + 16_000);
  assert.equal(snapshot().heatmap.totalMs, before.heatmap.totalMs + 16_000);
  openPage();
  assert.equal(find('.detail-metric').textContent, '48s');
});

test('the latest deletion in another dashboard replaces the earlier undo token', async t => {
  const local = visits();
  const undoState = { nextId: 0, latest: null };
  const first = await dashboard(t, { local, undoState });
  const second = await dashboard(t, { local, undoState });

  first.openPage();
  first.click(first.action('first'));
  first.click(confirmButton);
  await setImmediate();
  assert.equal(first.visible(undoAction), true);

  second.openPage();
  second.click(second.action('second'));
  second.click(confirmButton);
  await setImmediate();
  assert.equal(second.visible(undoAction), true);

  first.click(undoAction);
  await setImmediate();
  assert.deepEqual(first.writes().at(-1), { type: 'trace:undo-delete', undoToken: 'test-undo-1' });
  assert.equal(first.visible(undoAction), false);
  assert.deepEqual(local.map(record => record.id), ['other-day', 'other-page']);
  assert.equal(first.snapshot().allSessions, 2);

  second.click(undoAction);
  await setImmediate();
  assert.deepEqual(second.writes().at(-1), { type: 'trace:undo-delete', undoToken: 'test-undo-2' });
  assert.equal(second.visible(undoAction), false);
  assert.deepEqual(local.map(record => record.id), ['other-day', 'second', 'other-page']);
});

test('undo can be retried when writing the restored record fails', async t => {
  let shouldFail = true;
  const { visible, click, find, openPage, action, snapshot, writes } = await dashboard(t, {
    restore: (_message, response) => shouldFail ? response({ status: 'error', error: '测试无法恢复记录' }) : null,
  });
  openPage();
  click(action('first'));
  click(confirmButton);
  await setImmediate();
  click(undoAction);
  await setImmediate();
  assert.equal(visible(undoAction), true);
  assert.equal(find(undoAction).disabled, false);
  assert.match(find('#delete-undo-message').textContent, /测试无法恢复记录/);
  assert.equal(find(action('first')), null);
  assert.equal(snapshot().status, 'error');

  shouldFail = false;
  click(undoAction);
  await setImmediate();
  assert.equal(visible(undoAction), false);
  assert.ok(find(action('first')));
  assert.equal(writes().filter(message => message.type === 'trace:undo-delete').length, 2);
});

test('ignores an older background refresh that resolves after deletion', async t => {
  const staleRead = Promise.withResolvers();
  let deferRead = false;
  const { window, click, find, openPage, action, snapshot } = await dashboard(t, {
    read(result) {
      if (!deferRead) return result;
      const original = structuredClone(result);
      return staleRead.promise.then(() => original);
    },
  });
  openPage();
  const { segments } = snapshot();
  deferRead = true;
  window.document.dispatchEvent(new window.Event('visibilitychange'));
  click(action('first'));
  click('#dialog-content button.danger');
  await setImmediate();
  assert.equal(snapshot().segments, segments - 1);

  staleRead.resolve();
  await setImmediate();
  assert.equal(snapshot().segments, segments - 1);
  assert.equal(find(action('first')), null);
});

test('hides local deletion on demo and imported data', async t => {
  const demo = await dashboard(t, { extension: false });
  assert.equal(demo.snapshot().mode, 'demo');
  demo.openPage();
  assert.ok(demo.find('.detail-session'));
  assert.equal(demo.find('.detail-delete'), null);
  assert.equal(demo.visible(pageDayAction), false);
  demo.click('#settings-button');
  assert.equal(demo.visible('#clear-data'), false);

  const extension = await dashboard(t);
  await extension.importVisits({ source: 'trace-recorder' });
  assert.equal(extension.snapshot().mode, 'import');
  extension.openPage();
  assert.ok(extension.find('.detail-session'));
  assert.equal(extension.find('.detail-delete'), null);
  assert.equal(extension.visible(pageDayAction), false);
  extension.click('#settings-button');
  assert.equal(extension.visible('#clear-data'), false);
  assert.deepEqual(extension.writes(), []);

  const reopened = await dashboard(t, { local: extension.local });
  assert.equal(reopened.snapshot().mode, 'live');
  reopened.openPage();
  assert.ok(reopened.find(reopened.action('first')));
});

test('returning to local records only enables deletion after loading live data', async t => {
  const pendingRead = Promise.withResolvers();
  let deferRead = false;
  const { click, find, openPage, action, importVisits, visible, writes, snapshot } = await dashboard(t, {
    read: response => deferRead ? pendingRead.promise.then(() => response) : response,
  });
  await importVisits();
  click('#settings-button');
  deferRead = true;
  click('#return-live');
  click('#close-dialog');
  click('#date-previous');
  openPage();
  assert.equal(snapshot().mode, 'import');
  assert.ok(find('.detail-session[data-session="import-other-day"]'));
  assert.equal(find('.detail-delete'), null);
  assert.equal(visible(pageDayAction), false);
  assert.deepEqual(writes(), []);

  pendingRead.resolve();
  await setImmediate();
  openPage();
  assert.equal(snapshot().mode, 'live');
  assert.ok(find(action('first')));
  assert.equal(find(action('import-first')), null);
  assert.equal(visible(pageDayAction), true);
});

test('a pending local refresh cannot overwrite a newly imported file', async t => {
  const pending = Promise.withResolvers();
  let deferRead = false;
  const { window, importVisits, openPage, find, snapshot, writes } = await dashboard(t, {
    read: response => deferRead ? pending.promise.then(() => ({ ...response, sessions: [] })) : response,
  });
  deferRead = true;
  window.document.dispatchEvent(new window.Event('visibilitychange'));
  await importVisits();
  pending.resolve();
  await setImmediate();

  assert.equal(snapshot().mode, 'import');
  openPage();
  assert.ok(find('.detail-session[data-session="import-first"]'));
  assert.deepEqual(writes(), []);
});

test('a failed return to local records leaves the imported dataset available', async t => {
  let shouldFail = false;
  const { click, find, importVisits, openPage, snapshot, writes } = await dashboard(t, {
    async read(response) {
      if (shouldFail) throw Error('测试无法连接记录器');
      return response;
    },
  });
  await importVisits();
  shouldFail = true;
  click('#settings-button');
  click('#return-live');
  await setImmediate();

  assert.equal(snapshot().mode, 'import');
  assert.equal(find('#clear-data'), null);
  if (find('#settings-dialog').open) click('#close-dialog');
  openPage();
  assert.ok(find('.detail-session[data-session="import-first"]'));
  assert.deepEqual(writes(), []);

  shouldFail = false;
  click('#settings-button');
  click('#return-live');
  await setImmediate();
  assert.equal(snapshot().mode, 'live');
});

test('return can load saved local records even when recording has paused with an error', async t => {
  const { click, find, importVisits, openPage, snapshot, writes } = await dashboard(t, {
    read: response => ({ ...response, status: 'error', error: '测试已暂停采集' }),
  });
  await importVisits();
  click('#settings-button');
  click('#return-live');
  await setImmediate();

  assert.equal(snapshot().mode, 'live');
  assert.equal(snapshot().status, 'error');
  openPage();
  assert.ok(find('.detail-session[data-session="first"]'));
  assert.deepEqual(writes(), []);
});

test('a newer import supersedes an unfinished return to local records', async t => {
  const pending = Promise.withResolvers();
  let deferRead = false;
  const { click, find, importVisits, openPage, snapshot, writes } = await dashboard(t, {
    read: response => deferRead ? pending.promise.then(() => response) : response,
  });
  await importVisits();
  deferRead = true;
  click('#settings-button');
  click('#return-live');
  await importVisits({ prefix: 'new-file' });
  pending.resolve();
  await setImmediate();

  assert.equal(snapshot().mode, 'import');
  openPage();
  assert.ok(find('.detail-session[data-session="new-file-first"]'));
  assert.deepEqual(writes(), []);
});

test('out-of-order file reads keep the latest file the user selected', async t => {
  const pending = Promise.withResolvers();
  const { find, importVisits, openPage, snapshot, writes } = await dashboard(t);
  await importVisits({ prefix: 'older-file', beforeRead: pending.promise });
  await importVisits({ prefix: 'newer-file' });
  pending.resolve();
  await setImmediate();

  assert.equal(snapshot().mode, 'import');
  openPage();
  assert.ok(find('.detail-session[data-session="newer-file-first"]'));
  assert.deepEqual(writes(), []);
});

test('rejects invalid imports as a whole and keeps the previous view available', async t => {
  const { find, openPage, importFile, importVisits, snapshot, writes } = await dashboard(t);
  await importVisits({ prefix: 'retained' });
  openPage();
  const originalRow = find('.detail-session[data-session="retained-first"]');
  assert.ok(originalRow);
  const currentView = () => {
    const { mode, date, viewport, allSessions, activeMs } = snapshot();
    return { mode, date, viewport: [...viewport], allSessions, activeMs };
  };
  const before = currentView();
  assert.equal(before.mode, 'import');

  const [, first, second] = visits();
  const invalidRows = [
    ['missing row', null, /第 2 段记录无效/],
    ['non-HTTP(S) URL', { ...second, url: 'ftp://example.test/document' }, /第 2 段网址不受支持/],
    ['URL with the wrong type', { ...second, url: [second.url] }, /第 2 段网址无效/],
    ['duplicate ID', { ...second, id: first.id }, /重复记录 ID/],
    ['ID with the wrong type', { ...second, id: [second.id] }, /第 2 段记录 ID 无效/],
    ['reversed interval', { ...second, start: second.end, end: second.start }, /第 2 段时间无效/],
    ['missing time zone', { ...second, start: second.start.slice(0, -1) }, /第 2 段时间无效/],
    ['impossible calendar date', { ...second, start: '2025-02-29T01:00:00Z', end: '2025-02-29T01:01:00Z' }, /第 2 段时间无效/],
  ];
  for (const [description, row, feedback] of invalidRows) {
    await importFile({ schema: 'trace.v1', sessions: [first, row] });
    assert.match(find('#toast').textContent, feedback, description);
    assert.deepEqual(currentView(), before, description);
    assert.equal(find('.detail-session[data-session="retained-first"]'), originalRow, description);
  }

  let fileRead = false;
  await importFile({ schema: 'trace.v1', sessions: [first] }, {
    size: 20 * 1024 * 1024 + 1,
    onRead: () => { fileRead = true; },
  });
  assert.match(find('#toast').textContent, /20 MB/);
  assert.equal(fileRead, false, 'rejects large files before reading them');
  assert.deepEqual(currentView(), before);
  assert.equal(find('.detail-session[data-session="retained-first"]'), originalRow);

  await importFile({ schema: 'trace.v1', sessions: [first, ...Array(100_000).fill(null)] });
  assert.match(find('#toast').textContent, /100,000/);
  assert.deepEqual(currentView(), before);
  assert.equal(find('.detail-session[data-session="retained-first"]'), originalRow);
  assert.deepEqual(writes(), []);
});

test('renders compatible import records literally and isolates external links', async t => {
  const { window, find, click, openPage, importFile, snapshot, writes } = await dashboard(t, { extension: false });
  const title = '研讨会 <em>第 2 讲</em> & 笔记';
  const [, first, second, third] = visits();
  const { id: _unusedId, ...withoutId } = first;
  const offsetISO = (at, milliseconds) => new Date(Date.parse(at) + 8 * 3600_000 + milliseconds)
    .toISOString().replace('Z', '456+08:00');
  const singleLabelUrl = 'https://constructor/document';
  await importFile({ schema: 'trace.v1', sessions: [
    { ...withoutId, title, start: offsetISO(first.start, 123), end: offsetISO(first.end, 456) },
    { ...second, id: 42, title },
    { ...third, url: singleLabelUrl, title: 'Synthetic intranet', host: 'ignored.example' },
  ] });
  assert.equal(snapshot().mode, 'import');
  assert.equal(snapshot().segments, 3);
  assert.equal(snapshot().activeMs, 48_333);

  const assertExternalLink = link => {
    assert.ok(link);
    assert.equal(link.href, pageUrl);
    assert.equal(link.target, '_blank');
    assert.equal(link.relList.contains('noopener'), true);
    assert.equal(link.relList.contains('noreferrer'), true);
  };
  openPage();
  const originalClock = at => new Date(at).toLocaleTimeString('en-GB', { hourCycle: 'h23' });
  assert.equal(find('.detail-session[data-session="0"] .visit-time')?.textContent,
    `${originalClock(first.start)} — ${originalClock(first.end)}`);
  assert.ok(find('.detail-session[data-session="42"]'));
  assert.equal(find('.detail-title').textContent, title);
  assert.equal(find('.detail-title').children.length, 0);
  assertExternalLink(find('.detail-url'));

  click(`#constellation .event-tag[data-url="${singleLabelUrl}"]`);
  assert.equal(find('#detail-site').textContent, 'constructor');

  click('#day-search-open');
  const query = find('#day-search-query');
  query.value = '研讨会';
  query.dispatchEvent(new window.Event('input', { bubbles: true }));
  const resultTitle = find('.search-title-text');
  assert.ok(resultTitle);
  assert.equal(resultTitle.textContent, title);
  assert.equal(resultTitle.children.length, 0);
  assertExternalLink(find('.search-title'));
  assert.deepEqual(writes(), []);
});

test('keeps imported activity in sync across the timeline, details and statistics at the current time', async t => {
  const app = await dashboard(t, { extension: false });
  const { click, find, importFile, openPage, snapshot } = app;
  const date = '2026-06-15';
  const timestamp = (offset, day = 0) => new Date(2026, 5, 15 + day, 18, 0, offset).toISOString();
  const sessions = [
    ['earlier', pageUrl, -130, -10],
    ['spanning-now', pageUrl, -100, 20],
    ['overlapping-page', 'https://example.test/other', -60, -30],
    ['future-today', 'https://example.test/future', 0, 30],
    ['future-day', 'https://example.test/tomorrow', 0, 30, 1],
  ].map(([id, url, start, end, day]) => ({
    id, url, title: id, start: timestamp(start, day), end: timestamp(end, day),
  }));

  await importFile({ schema: 'trace.v1', sessions });
  const view = snapshot();
  assert.equal(view.date, date);
  assert.deepEqual([...view.bounds], [
    +new Date(2026, 5, 15),
    +new Date(2026, 5, 16),
  ]);
  assert.equal(view.activeMs, 130_000);
  assert.equal(view.segments, 3);
  assert.equal(view.pages, 2);
  assert.equal(view.allSessions, sessions.length);
  assert.equal(find('.block[data-session="future-today"]'), null);
  assert.equal(view.circularStats.unionMs, view.activeMs);
  assert.equal(view.circularStats.records, view.segments);
  assert.equal(view.circularStats.pages, view.pages);
  assert.equal(view.heatmap.totalMs, view.activeMs);
  assert.equal(view.heatmap.pages, view.pages);
  assert.equal(view.heatmap.availableDays, 1);
  assert.match(find(`.heatmap-day[data-date="${date}"]`).getAttribute('aria-label'), /前台活动 2 分，2 个网页/);

  openPage();
  assert.equal(find('.detail-metric').textContent, '2min 10s');
  assert.equal(find('.detail-session[data-session="spanning-now"] .visit-time').textContent, '17:58:20 — 18:00:00');
  assert.equal(find('.detail-session[data-session="spanning-now"] time').textContent, '1min 40s');

  const downloads = captureExports(app);
  click('#settings-button');
  click('#export-button');
  click('#export-confirm');
  const exported = await readExport(app, downloads[0]);
  assert.deepEqual(exported.sessions.map(({ host, ...record }) => record), sessions.slice(0, -1));

  await importFile({ schema: 'trace.v1', sessions: sessions.slice(-2) });
  const futureOnly = snapshot();
  assert.equal(futureOnly.date, date);
  assert.equal(futureOnly.segments, 0);
  assert.equal(futureOnly.circularStats.unionMs, 0);
  assert.equal(futureOnly.heatmap.totalMs, 0);
  assert.equal(futureOnly.allSessions, 2);
});

test('keeps duration consistent for imports with timestamps before 1970', async t => {
  const { find, importFile, openPage, snapshot } = await dashboard(t, { extension: false });
  const sessions = visits(new Date(1969, 5, 15)).slice(1, 3);
  await importFile({ schema: 'trace.v1', sessions });
  const view = snapshot();
  assert.equal(view.date, '1969-06-15');
  assert.equal(view.activeMs, 32_000);
  assert.equal(view.circularStats.unionMs, 32_000);
  assert.equal(view.heatmap.totalMs, 32_000);
  openPage();
  assert.equal(find('.detail-metric').textContent, '32s');
});

test('opens the last local date with elapsed activity when importing across midnight', async t => {
  // In São Paulo this date began at 01:00 due to a clock change.
  const dayStart = +new Date(2018, 10, 4);
  const previousDate = '2018-11-03';
  const latestDate = '2018-11-04';
  const session = (id, start, end) => ({
    id, url: pageUrl, title: id,
    start: new Date(dayStart + start).toISOString(),
    end: new Date(dayStart + end).toISOString(),
  });
  const crossing = session('crossing', -120_000, 90_000);
  const endingAtMidnight = session('ending-at-midnight', -30_000, 0);
  const initialImport = {
    schema: 'trace.v1',
    sessions: [
      session('overlap', -10_000, 60_000),
      crossing,
      endingAtMidnight,
    ],
  };
  let clock = dayStart + 120_000;
  const { click, importFile, snapshot } = await dashboard(t, {
    extension: false,
    initialImport,
    now: () => clock,
  });
  const assertDay = (date, activeMs) => {
    const view = snapshot();
    assert.equal(view.mode, 'import');
    assert.equal(view.date, date);
    assert.equal(view.activeMs, activeMs);
    assert.equal(view.circularStats.mode, 'day');
    assert.equal(view.circularStats.anchor, date);
    assert.equal(view.circularStats.unionMs, activeMs);
  };

  assertDay(latestDate, 90_000);
  click('#date-previous');
  assertDay(previousDate, 120_000);
  await importFile(initialImport);
  assertDay(latestDate, 90_000);

  await importFile({ schema: 'trace.v1', sessions: [endingAtMidnight] });
  assertDay(previousDate, 30_000);

  const crossingFile = { schema: 'trace.v1', sessions: [crossing] };
  clock = dayStart;
  await importFile(crossingFile);
  assertDay(previousDate, 120_000);
  clock += 1;
  await importFile(crossingFile);
  assertDay(latestDate, 1);
});

test('distinguishes a cross-year heatmap cell from the full week it opens', async t => {
  const { window, find, click, importFile, snapshot } = await dashboard(t, { extension: false });
  window.Element.prototype.scrollIntoView = () => {};
  const record = (id, start, end) => ({
    id, url: `https://example.test/${id}`, title: id,
    start: new Date(...start).toISOString(), end: new Date(...end).toISOString(),
  });
  const lateDecember = record('late-december', [2025, 11, 31, 23, 45], [2025, 11, 31, 23, 55]);
  const sessions = [
    lateDecember,
    record('across-midnight', [2025, 11, 31, 23, 50], [2026, 0, 1, 0, 10]),
    record('early-january', [2026, 0, 1, 0, 5], [2026, 0, 1, 0, 20]),
  ];
  const weekStart = '2025-12-29';
  const weekLast = '2026-01-04';
  const week = `.heatmap-week[data-week="${weekStart}"]`;
  const tooltip = '#heatmap-tooltip';
  const selectYear = year => {
    const select = find('.heatmap-year-select');
    select.value = String(year);
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
    assert.equal(snapshot().heatmap.year, year);
  };
  const checkRange = (first, last, time) => {
    const cell = find(week);
    const name = cell.getAttribute('aria-label');
    assert.ok(name.startsWith(`${first} 至 ${last}，`), name);
    assert.ok(name.includes(time), name);
    assert.ok(name.endsWith('查看完整周统计'), name);
    cell.dispatchEvent(new window.Event('pointerenter'));
    assert.equal(cell.getAttribute('aria-describedby'), 'heatmap-tooltip');
    assert.equal(find(tooltip).hidden, false);
    assert.equal(find(tooltip + ' strong').textContent, `${first} — ${last}`);
    assert.equal(find(tooltip).lastElementChild.textContent, `查看完整周 ${weekStart} — ${weekLast}`);
  };

  await importFile({ schema: 'trace.v1', sessions });
  for (const [year, first, last, target, minutes] of [
    [2026, '2026-01-01', weekLast, '2026-01-01', 20],
    [2025, weekStart, '2025-12-31', '2025-12-31', 15],
  ]) {
    selectYear(year);
    assert.equal(snapshot().heatmap.totalMs, minutes * 60_000);
    checkRange(first, last, minutes + ' 分');
    click(week);
    await setImmediate();
    const view = snapshot();
    assert.equal(view.heatmap.year, year);
    assert.equal(view.heatmap.selectedWeek, weekStart);
    assert.equal(view.date, target);
    assert.equal(view.activeMs, minutes * 60_000);
    assert.equal(view.circularStats.mode, 'week');
    assert.equal(view.circularStats.start, +new Date(2025, 11, 29));
    assert.equal(view.circularStats.end, +new Date(2026, 0, 5));
    assert.equal(view.circularStats.unionMs, 35 * 60_000);
    assert.equal(view.circularStats.records, 3);
    assert.equal(view.circularStats.pages, 3);
  }

  await importFile({ schema: 'trace.v1', sessions: [lateDecember] });
  selectYear(2026);
  checkRange('2026-01-01', weekLast, '无记录');
  click(week);
  await setImmediate();
  const emptySide = snapshot();
  assert.equal(emptySide.date, '2026-01-01');
  assert.equal(emptySide.activeMs, 0);
  assert.equal(emptySide.heatmap.totalMs, 0);
  assert.equal(emptySide.circularStats.unionMs, 10 * 60_000);

  const regular = find('.heatmap-week[data-week="2026-01-05"]');
  regular.focus();
  assert.ok(regular.getAttribute('aria-label').endsWith('查看周统计'));
  assert.doesNotMatch(find(tooltip).textContent, /查看完整周/);
});

test('standalone settings omit the demo controls and the demo palette stays separate from an import', async t => {
  const { window, click, find, importVisits, snapshot } = await dashboard(t, { extension: false });
  const demoKey = 'trace.site-colors.v1.demo';
  const importKey = 'trace.site-colors.v1.import';
  const originalDemoPalette = window.localStorage.getItem(demoKey);
  assert.ok(originalDemoPalette);
  click('#settings-button');
  assert.equal(find('#restore-demo'), null);
  assert.equal(find('#measurement-info'), null);
  assert.equal(find('#settings-dialog input[type=date]'), null);
  click('#close-dialog');

  await importVisits({ source: 'synthetic-demo', host: 'import.example' });
  assert.equal(snapshot().mode, 'import');
  assert.equal(window.localStorage.getItem(demoKey), originalDemoPalette);
  assert.ok(JSON.parse(window.localStorage.getItem(importKey)).entries.some(([host]) => host === 'import.example'));

  click('#settings-button');
  assert.equal(find('#restore-demo'), null);
  assert.equal(snapshot().mode, 'import');
});

test('a clear confirmation from the local view cannot act after an import', async t => {
  const pending = Promise.withResolvers();
  const { click, find, importVisits, snapshot, writes, local } = await dashboard(t);
  await importVisits({ beforeRead: pending.promise });
  click('#settings-button');
  click('#clear-data');
  const staleConfirmation = find(confirmButton);
  pending.resolve();
  await setImmediate();
  assert.equal(snapshot().mode, 'import');
  staleConfirmation.click();
  await setImmediate();

  assert.deepEqual(writes(), []);
  assert.equal(local.length, 4);
  click('#settings-button');
  assert.equal(find('#clear-data'), null);
});

test('an older local refresh cannot bring cleared records back into view', async t => {
  const pending = Promise.withResolvers();
  let deferRead = false;
  const { window, click, snapshot, writes, local } = await dashboard(t, {
    read(result) {
      if (!deferRead) return result;
      const older = structuredClone(result);
      return pending.promise.then(() => older);
    },
  });
  deferRead = true;
  window.document.dispatchEvent(new window.Event('visibilitychange'));
  click('#settings-button');
  click('#clear-data');
  click(confirmButton);
  await setImmediate();
  assert.deepEqual(writes(), [{ type: 'trace:clear-data' }]);
  assert.equal(local.length, 0);
  assert.equal(snapshot().allSessions, 0);

  pending.resolve();
  await setImmediate();
  assert.equal(snapshot().mode, 'live');
  assert.equal(snapshot().allSessions, 0);
});

test('controlling the recorder from settings keeps the imported file open', async t => {
  const { click, find, importVisits, openPage, snapshot, writes, local } = await dashboard(t);
  await importVisits();
  click('#settings-button');
  click('#record-button');
  await setImmediate();
  assert.deepEqual(writes(), [{ type: 'trace:set-recording', enabled: true }]);
  assert.equal(snapshot().recording, true);
  assert.equal(snapshot().mode, 'import');
  if (find('#settings-dialog').open) click('#close-dialog');
  openPage();
  assert.ok(find('.detail-session[data-session="import-first"]'));
  assert.deepEqual(local.map(record => record.id), ['other-day', 'first', 'second', 'other-page']);
});

test('a save failure while pausing never turns recording back on', async t => {
  const failure = { recording: false, status: 'error', error: '本地保存失败，记录已暂停。' };
  let saveFailed = false;
  const { click, find, snapshot, writes } = await dashboard(t, {
    read: result => saveFailed ? { ...result, ...failure } : result,
    setRecording: (_message, response) => saveFailed ? response(failure) : response(),
  });
  click('#settings-button');
  click('#record-button');
  await setImmediate();
  assert.equal(find('#record-button').textContent, '暂停记录');
  assert.equal(snapshot().recording, true);
  const { allSessions } = snapshot();

  saveFailed = true;
  click('#record-button');
  await setImmediate();
  assert.deepEqual(writes(), [
    { type: 'trace:set-recording', enabled: true },
    { type: 'trace:set-recording', enabled: false },
  ]);
  assert.equal(snapshot().recording, false);
  assert.equal(snapshot().status, 'error');
  assert.equal(snapshot().allSessions, allSessions);
  assert.equal(find('#record-button').textContent, '开始记录');
  assert.equal(find('#record-button').getAttribute('aria-describedby'), 'record-status');
  assert.equal(find('#record-status').textContent, failure.error);
  assert.equal(find('#toast').textContent, failure.error);
});

test('settings reports recorder state separately from the recording action', async t => {
  let recorder = { recording: false, status: 'paused' };
  const { window, click, find, snapshot, writes } = await dashboard(t, {
    read: result => {
      if (recorder instanceof Error) throw recorder;
      return { ...result, ...recorder };
    },
  });
  click('#settings-button');
  const button = find('#record-button');
  const status = find('#record-status');
  assert.ok(status);
  assert.equal(status.getAttribute('role'), 'status');
  assert.equal(button.getAttribute('aria-describedby'), status.id);
  button.focus();
  const { allSessions } = snapshot();
  const assertState = (message, recording) => {
    const action = recording ? '暂停记录' : '开始记录';
    assert.equal(status.textContent, message);
    assert.equal(button.textContent, action);
    assert.equal(button.getAttribute('aria-label') ?? button.textContent, action);
    assert.equal(window.document.activeElement, button);
    assert.equal(snapshot().recording, recording);
    assert.equal(snapshot().allSessions, allSessions);
  };
  const refresh = async () => {
    window.document.dispatchEvent(new window.Event('visibilitychange'));
    await setImmediate();
  };

  assertState('记录已暂停', false);
  for (const [state, message, recording] of [
    ['unsupported', '等待网页活动', true],
    ['recording', '正在记录', true],
    ['idle', '空闲 · 暂停计时', true],
    ['unfocused', '浏览器未聚焦 · 暂停计时', true],
    ['locked', '电脑已锁定 · 暂停计时', true],
    ['storage-full', '存储空间已满 · 已暂停记录', false],
    ['error', '记录器异常', true],
  ]) {
    recorder = { status: state, recording };
    await refresh();
    assertState(message, recording);
  }

  recorder = { ...recorder, error: '测试记录器异常详情' };
  await refresh();
  assertState(recorder.error, true);
  recorder = new Error('测试无法连接记录器');
  await refresh();
  assertState('无法读取本机记录', true);
  recorder = { recording: true, status: 'recording' };
  await refresh();
  assertState('正在记录', true);

  const mutations = [];
  const observer = new window.MutationObserver(records => mutations.push(...records));
  observer.observe(status, { childList: true, subtree: true, characterData: true });
  await refresh();
  observer.disconnect();
  assert.equal(mutations.length, 0);
  assert.deepEqual(writes(), []);
  button.click();
  await setImmediate();
  assert.deepEqual(writes(), [{ type: 'trace:set-recording', enabled: false }]);
  assertState('记录已暂停', false);
});

test('replacing settings content moves focus to its heading and resets the dialog scroll', async t => {
  const { window, click, find, importVisits, writes } = await dashboard(t);
  const modal = find('#settings-dialog');
  const heading = find('#dialog-title');
  const openSettings = () => {
    find('#settings-button').focus();
    click('#settings-button');
    assert.equal(modal.open, true);
  };
  const switchContent = selector => {
    const button = find(selector);
    button.focus();
    modal.scrollTop = 96;
    button.click();
    assert.equal(modal.open, true);
    assert.equal(window.document.activeElement, heading);
    assert.equal(heading.tabIndex, -1);
    assert.equal(modal.scrollTop, 0);
  };

  openSettings();
  switchContent('#export-button');
  assert.match(heading.textContent, /导出/);
  assert.ok(find('#export-start'));

  click('#close-dialog');
  openSettings();
  switchContent('#clear-data');
  assert.equal(heading.textContent, '清空全部本机记录？');
  switchContent('#dialog-content .dialog-actions button:first-child');
  assert.ok(find('#clear-data'));
  assert.deepEqual(writes(), []);

  click('#close-dialog');
  await importVisits({ source: 'activitywatch-foreground' });
  openSettings();
  switchContent('#export-button');
  assert.ok(find('#export-start'));
  click('#export-back');
  assert.ok(find('#import-button'));
});

test('live polling preserves focused details until records or their elapsed activity change', async t => {
  let now = fixtureNow();
  let recorder = { recording: false, status: 'paused' };
  const records = visits().slice(1);
  const { window, find, click, openPage, snapshot } = await dashboard(t, {
    now: () => now, local: records, read: result => ({ ...result, ...recorder }),
  });
  const refresh = async () => {
    window.document.dispatchEvent(new window.Event('visibilitychange'));
    await setImmediate();
  };
  click('#zoom-in');
  openPage();
  const visit = find('.detail-session[data-session="second"]');
  visit.focus();
  assert.equal(window.document.activeElement, visit);
  const { date, viewport } = snapshot();
  const assertActivity = (segments, activeMs, pageDuration) => {
    const view = snapshot();
    assert.equal(view.date, date);
    assert.deepEqual(view.viewport, viewport);
    assert.equal(view.segments, segments);
    assert.equal(view.activeMs, activeMs);
    assert.equal(view.circularStats.records, segments);
    assert.equal(view.circularStats.unionMs, activeMs);
    assert.equal(view.heatmap.records, segments);
    assert.equal(view.heatmap.totalMs, activeMs);
    assert.equal(find('.detail-metric').textContent, pageDuration);
  };
  assertActivity(3, 48_000, '32s');

  recorder = { recording: true, status: 'idle' };
  await refresh();
  assert.equal(snapshot().status, 'idle');
  assert.equal(find('.detail-session[data-session="second"]'), visit);
  assert.equal(window.document.activeElement, visit);
  assertActivity(3, 48_000, '32s');

  const start = +new Date(2026, 5, 15, 12);
  records.push({
    ...records[0], id: 'live-addition', start: new Date(start).toISOString(), end: new Date(start + 16_000).toISOString(),
  });
  await refresh();
  assertActivity(4, 64_000, '48s');
  const addedTime = '.detail-session[data-session="live-addition"] .visit-time';
  assert.equal(find(addedTime).textContent, '12:00:00 — 12:00:16');

  now = start + 5000;
  await refresh();
  assertActivity(4, 53_000, '37s');
  assert.equal(find(addedTime).textContent, '12:00:00 — 12:00:05');

  now = start + 11_000;
  await refresh();
  assertActivity(4, 59_000, '43s');

  now = fixtureNow();
  await refresh();
  assertActivity(4, 64_000, '48s');
  assert.equal(find(addedTime).textContent, '12:00:00 — 12:00:16');
});

test('local time, search and statistics use only the local favicon endpoint for site icons', async t => {
  const requests = [];
  const { window, click, find, snapshot } = await dashboard(t, {
    observeRequests: (kind, url) => requests.push([kind, url]),
  });
  assert.equal(snapshot().mode, 'live');
  assert.ok(snapshot().circularStats);
  assert.ok(snapshot().heatmap);
  click('#day-search-open');
  const query = find('#day-search-query');
  query.value = 'Synthetic document';
  query.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.ok(find('#day-search-results .search-result'));
  await setImmediate();

  assert.ok(requests.length > 0);
  for (const [kind, url] of requests) {
    assert.equal(kind, 'image');
    const endpoint = new URL(url);
    assert.equal(endpoint.protocol, 'chrome-extension:');
    assert.equal(endpoint.host, 'pageago-fixture');
    assert.equal(endpoint.pathname, '/_favicon/');
    assert.ok(endpoint.searchParams.has('pageUrl'));
  }
});

test('live search refresh preserves the focused visit time when the same page gains a newer visit', async t => {
  const { window, local, find, click, snapshot } = await dashboard(t);
  const dial = find('.hour-dial-track');
  dial.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
  const { viewport } = snapshot();
  const earlierVisit = local.find(visit => visit.id === 'second');
  assert.ok(viewport[1] < Date.parse(earlierVisit.start));

  const dialog = find('#day-search-dialog');
  const query = find('#day-search-query');
  const showResults = () => {
    click('#day-search-open');
    query.value = 'Synthetic document';
    query.dispatchEvent(new window.Event('input', { bubbles: true }));
  };
  let externalClicks = 0;
  dialog.addEventListener('click', event => {
    if (!event.target.closest('.search-title')) return;
    event.preventDefault();
    externalClicks++;
  });
  showResults();
  const title = find(`.search-title[href="${pageUrl}"]`);
  assert.equal(title.target, '_blank');
  title.click();
  assert.equal(externalClicks, 1);
  assert.deepEqual(snapshot().viewport, viewport);

  const timeFor = id => find(`.search-time[data-session="${id}"]`);
  timeFor('second').focus();
  assert.equal(window.document.activeElement, timeFor('second'));
  assert.equal(timeFor('second').textContent, '10:00');
  local.push({
    ...earlierVisit,
    id: 'newer-search-visit',
    start: new Date(2026, 5, 15, 12).toISOString(),
    end: new Date(2026, 5, 15, 12, 0, 16).toISOString(),
  });
  window.document.dispatchEvent(new window.Event('visibilitychange'));
  await setImmediate();
  assert.equal(snapshot().segments, 4);
  assert.equal(window.document.activeElement.dataset.session, 'second');
  assert.equal(window.document.activeElement.textContent, '10:00');
  window.document.activeElement.click();
  assert.equal(dialog.open, false);
  assert.equal(externalClicks, 1);
  assert.equal(find('.block.visit-selected').dataset.session, 'second');
  assert.ok(snapshot().viewport[1] > Date.parse(earlierVisit.start));

  click('#close-inspector');
  assert.equal(window.document.activeElement, find('#day-search-open'));
  showResults();
  assert.equal(timeFor('newer-search-visit').textContent, '12:00');
  assert.equal(timeFor('second'), null);
});

test('search distinguishes same-title URL variants by visit time without showing private URL suffixes', async t => {
  const sharedUrl = 'https://example.test/document';
  const sharedTitle = 'Fixture document';
  const local = [
    ['query', `${sharedUrl}?private_query=hidden_value`, 0, 11, 300],
    ['fragment', `${sharedUrl}#private_fragment`, 0, 11, 100],
    ['plain', sharedUrl, 0, 45, 0],
    ['later', `${sharedUrl}?another_private_key`, 1, 50, 0],
    ['different-path', 'https://example.test/other', 0, 58, 0],
    ['ordinary', 'https://example.test/ordinary', 0, 11, 0, 'Fixture ordinary'],
  ].map(([id, url, minute, second, millis, title = sharedTitle]) => {
    const start = +new Date(2026, 5, 15, 10, minute, second, millis);
    return { id, url, title, start: new Date(start).toISOString(), end: new Date(start + 2000).toISOString() };
  });
  const { window, find, click } = await dashboard(t, { local });
  const dialog = find('#day-search-dialog');
  const label = element => element.getAttribute('aria-label') ?? element.textContent;
  const assertResults = host => {
    const times = new Map([
      ['query', '10:00:11 · 1'], ['fragment', '10:00:11 · 2'], ['plain', '10:00:45'],
      ['later', '10:01'], ['different-path', '10:00'], ['ordinary', '10:00'],
    ]);
    const linkNames = new Set();
    const timeNames = new Set();
    assert.equal(dialog.querySelectorAll('.search-result').length, local.length);
    for (const { id, url } of local) {
      const time = find(`.search-time[data-session="${id}"]`);
      assert.equal(time.textContent, times.get(id), id);
      const row = time.closest('.search-result');
      const title = row.querySelector('.search-title');
      assert.equal(title.href, url);
      const address = row.querySelector('.search-domain');
      assert.equal(address?.textContent ?? '', id === 'ordinary' ? host : host + new URL(url).pathname);
      if (['query', 'fragment', 'plain'].includes(id)) {
        const [clock, index] = times.get(id).split(' · ');
        for (const name of [label(title), label(time)]) {
          assert.ok(name.includes(clock), id);
          if (index) assert.ok(name.includes(`第 ${index} 条`), id);
        }
        linkNames.add(label(title));
        timeNames.add(label(time));
      }
    }
    assert.equal(linkNames.size, 3);
    assert.equal(timeNames.size, 3);
    const presented = [dialog.textContent];
    for (const node of dialog.querySelectorAll('[title], [aria-label]')) {
      presented.push(node.title, node.getAttribute('aria-label') ?? '');
    }
    assert.doesNotMatch(presented.join('\n'), /private_query|hidden_value|private_fragment|another_private_key/);
  };

  click('#day-search-open');
  const query = find('#day-search-query');
  query.value = 'Fixture';
  query.dispatchEvent(new window.Event('input', { bubbles: true }));
  assertResults('example.test');
  click('#day-search-browse');
  click('.search-site[data-domain="example.test"]');
  assertResults('');
  click('.search-time[data-session="fragment"]');
  assert.equal(find('.block.visit-selected').dataset.session, 'fragment');
});

test('interrupting an animated return to noon keeps the viewport, dial and room aligned', async t => {
  const { window, find, click, snapshot, advanceFrames, roomMinute } = await dashboard(t, { motion: true });
  const { bounds } = snapshot();
  const nav = find('#timeline-nav');
  const track = find('.hour-dial-track');
  track.getBoundingClientRect = () => ({ left: 0, right: 600, width: 600 });
  let capturedPointer;
  track.setPointerCapture = id => { capturedPointer = id; };
  track.hasPointerCapture = id => capturedPointer === id;
  track.releasePointerCapture = () => { capturedPointer = undefined; };
  nav.setPointerCapture = () => {};

  const pointer = (type, x) => {
    const event = new window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, button: 0 });
    Object.defineProperties(event, { pointerId: { value: 1 }, isPrimary: { value: true } });
    track.dispatchEvent(event);
  };
  const assertTime = exactMinute => {
    const minute = Math.floor(exactMinute);
    const label = [Math.floor(minute / 60), minute % 60].map(value => String(value).padStart(2, '0')).join(':');
    assert.equal(track.getAttribute('aria-valuenow'), String(minute));
    assert.equal(track.getAttribute('aria-valuetext'), label);
    assert.equal(find('.hour-dial-time').textContent, label);
    assert.ok(Math.abs(roomMinute() - exactMinute) < 1 / 60000);
    assert.equal(find('#hour-dial').hasAttribute('data-locked'), false);
    assert.equal(find('#hour-marker').hidden, true);
  };
  const centerMinute = ([start, end]) => {
    const center = new Date((start + end) / 2);
    return center.getHours() * 60 + center.getMinutes() + center.getSeconds() / 60 + center.getMilliseconds() / 60000;
  };
  const lockEarlyTime = () => {
    pointer('pointerdown', 65);
    pointer('pointerup', 65);
    assert.equal(track.getAttribute('aria-valuetext'), '02:24');
    assert.equal(find('#hour-marker').hidden, false);
  };
  const startReturn = () => {
    lockEarlyTime();
    const { viewport, zoom } = snapshot();
    assert.ok(zoom > 1);
    click('#hour-dial-reset');
    assertTime(720);
    return viewport;
  };
  const returnInProgress = () => {
    const original = startReturn();
    // The next frame timestamp can predate the input that started the spring.
    advanceFrames(1, { timestampLag: 120 });
    assert.deepEqual(snapshot().viewport, original);
    assertTime(720);
    advanceFrames(3);
    const viewport = snapshot().viewport;
    assert.notDeepEqual(viewport, original);
    assert.notDeepEqual(viewport, bounds);
    assert.notEqual(centerMinute(viewport), 720);
    return viewport;
  };

  advanceFrames(10);
  const grabbed = returnInProgress();
  // jsdom does not dispatch pointer events to onpointerdown properties.
  nav.onpointerdown({ button: 0, pointerId: 2, clientX: 180, clientY: 40 });
  nav.onpointerup();
  advanceFrames(60);
  assert.deepEqual(snapshot().viewport, grabbed);
  assertTime(centerMinute(grabbed));

  const scrubbed = returnInProgress();
  pointer('pointerdown', 515);
  pointer('pointermove', 555);
  assert.notDeepEqual(snapshot().viewport, scrubbed);
  track.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  advanceFrames(60);
  assert.deepEqual(snapshot().viewport, scrubbed);
  assertTime(centerMinute(scrubbed));
  assert.equal(capturedPointer, undefined);
  assert.equal(find('#hour-dial').hasAttribute('data-dragging'), false);

  lockEarlyTime();
  click('#zoom-in');
  advanceFrames(60);
  click('#zoom-in');
  advanceFrames(60);
  assert.equal(find('#zoom-in').disabled, true);
  const minimumSpan = snapshot().viewport;
  assert.notEqual(centerMinute(minimumSpan), 720);
  click('#hour-dial-reset');
  assertTime(720);
  const zoomIn = new window.KeyboardEvent('keydown', { key: '+', bubbles: true, cancelable: true });
  nav.dispatchEvent(zoomIn);
  assert.equal(zoomIn.defaultPrevented, true);
  advanceFrames(60);
  assert.deepEqual(snapshot().viewport, minimumSpan);
  assertTime(centerMinute(minimumSpan));

  startReturn();
  advanceFrames(120);
  assert.deepEqual(snapshot().viewport, bounds);
  assertTime(720);
});

test('rapid zoom buttons and keys accumulate, reverse and respect the timeline limits', async t => {
  const { window, find, click, snapshot, advanceFrames } = await dashboard(t, { motion: true });
  const nav = find('#timeline-nav');
  const zoomIn = find('#zoom-in');
  const zoomOut = find('#zoom-out');
  const { bounds } = snapshot();
  const daySpan = bounds[1] - bounds[0];
  const recordTotals = ({ segments, pages, sites, activeMs, allSessions }) => ({ segments, pages, sites, activeMs, allSessions });
  const initialTotals = recordTotals(snapshot());
  const press = (key, target = nav) => {
    const event = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    assert.equal(event.defaultPrevented, true);
  };
  const assertZoom = (zoom, label) => {
    const view = snapshot();
    const [start, end] = view.viewport;
    assert.ok(Math.abs(end - start - daySpan / zoom) < 1, `Expected ${label}, got ${view.zoom}×`);
    assert.ok(Math.abs((start + end) - (bounds[0] + bounds[1])) < 1);
    assert.equal(find('#zoom-reset').textContent, label);
    assert.deepEqual(recordTotals(view), initialTotals);
  };

  for (let i = 0; i < 3; i++) click('#zoom-in');
  assert.deepEqual(snapshot().viewport, bounds);
  advanceFrames(120);
  assertZoom(1.6 ** 3, '4.1×');

  click('#zoom-reset');
  advanceFrames(120);
  assert.equal(zoomOut.disabled, true);
  click('#zoom-in');
  assert.equal(zoomOut.disabled, false);
  click('#zoom-out');
  advanceFrames(120);
  assertZoom(1, '1×');
  assert.equal(zoomOut.disabled, true);

  click('#zoom-in');
  press('+');
  advanceFrames(3);
  const intermediateZoom = snapshot().zoom;
  assert.ok(intermediateZoom > 1 && intermediateZoom < 1.6 ** 2);
  click('#zoom-in');
  press('-');
  advanceFrames(120);
  assertZoom(1.6 ** 2, '2.6×');

  for (let i = 0; i < 12; i++) press('+');
  assert.equal(zoomIn.disabled, true);
  advanceFrames(120);
  const maximumZoom = daySpan / (30 * 60_000);
  assertZoom(maximumZoom, '48×');
  click('#zoom-out');
  assert.equal(zoomIn.disabled, false);
  click('#zoom-in');
  advanceFrames(120);
  assertZoom(maximumZoom, '48×');

  for (let i = 0; i < 12; i++) click('#zoom-out');
  assert.equal(zoomOut.disabled, true);
  advanceFrames(120);
  assertZoom(1, '1×');
  assert.deepEqual(snapshot().viewport, bounds);

  const minute = 60_000;
  const track = find('.hour-dial-track');
  track.focus();
  press('Home', track);
  assert.deepEqual([...snapshot().viewport], [bounds[0], bounds[0] + 60 * minute]);
  assert.equal(zoomOut.disabled, false);
  click('#zoom-out');
  press('+');
  advanceFrames(120);
  assert.deepEqual([...snapshot().viewport], [bounds[0] + 18 * minute, bounds[0] + 78 * minute]);
  assert.equal(find('#zoom-reset').textContent, '24×');
  assert.deepEqual(recordTotals(snapshot()), initialTotals);
});

test('zooming until the dense overflow trigger disappears moves its focus to the timeline', async t => {
  const denseVisit = visits()[1];
  const records = Array.from({ length: 320 }, (_, index) => ({
    ...denseVisit,
    id: `dense-${index}`,
    url: `https://example.test/dense/${index}`,
  }));
  const sparseStart = new Date(2026, 5, 15, 16);
  records.push({
    ...denseVisit,
    id: 'sparse',
    url: 'https://example.test/sparse',
    start: sparseStart.toISOString(),
    end: new Date(+sparseStart + 16_000).toISOString(),
  });
  const { window, find, click, snapshot, advanceFrames, setReducedMotion } = await dashboard(t, {
    local: records, motion: true,
  });
  setReducedMotion(true);
  const plot = find('#lanes');
  const nav = find('#timeline-nav');
  const trigger = find('#more-pages');
  const list = find('#overflow-list');
  Object.defineProperty(plot, 'clientWidth', { value: 1000 });
  plot.getBoundingClientRect = () => ({ x: 100, width: 1000 });
  window.dispatchEvent(new window.Event('resize'));

  const press = key => window.document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', {
    key, bubbles: true, cancelable: true,
  }));
  const zoomIntoSparsePeriod = () => {
    nav.dispatchEvent(new window.WheelEvent('wheel', { clientX: 1000, deltaY: -325, bubbles: true, cancelable: true }));
    advanceFrames(1);
    assert.equal(trigger.hidden, true);
    assert.equal(snapshot().overflowPages, 0);
    assert.equal(snapshot().pages, records.length);
  };

  assert.ok(snapshot().overflowPages > 300);
  trigger.focus();
  click('#more-pages');
  assert.equal(list.querySelectorAll('button').length, snapshot().overflowPages);
  press('End');
  assert.equal(window.document.activeElement.dataset.url, list.lastElementChild.dataset.url);
  press('Escape');
  assert.equal(list.hidden, true);
  assert.equal(window.document.activeElement.id, trigger.id);
  zoomIntoSparsePeriod();
  assert.equal(window.document.activeElement.id, nav.id);

  press('Home');
  advanceFrames(1);
  assert.equal(trigger.hidden, false);
  const search = find('#day-search-open');
  search.focus();
  zoomIntoSparsePeriod();
  assert.equal(window.document.activeElement.id, search.id);
});

test('a label near the right edge keeps its new row through a steady zoom', async t => {
  const midnight = +new Date(2026, 5, 15);
  // Several neighboring visits compete for space as the target nears the +N button.
  const offsets = [
    14_461_691, 15_160_779, 17_500_824, 18_206_241, 20_473_760,
    21_285_237, 21_606_395, 21_613_114, 21_634_823, 21_720_080,
    21_726_607, 21_730_603, 21_734_369, 21_807_498, 21_855_948,
    22_845_925, 23_024_059, 23_199_415, 23_214_555, 23_291_284,
    23_437_510, 23_499_719, 23_502_187, 23_554_725, 24_415_298,
  ];
  const records = offsets.map(offset => ({
    id: String(offset),
    url: `https://example.test/page/${offset}`,
    title: 'Synthetic web page',
    start: new Date(midnight + offset).toISOString(),
    end: new Date(midnight + offset + 2592).toISOString(),
  }));
  const { window, find, snapshot, advanceFrames, setReducedMotion } = await dashboard(t, {
    local: records, motion: true,
  });
  setReducedMotion(true);

  const width = 1110;
  const plot = find('#lanes');
  const nav = find('#timeline-nav');
  Object.defineProperty(plot, 'clientWidth', { value: width });
  plot.getBoundingClientRect = () => ({ x: 0, width });
  window.dispatchEvent(new window.Event('resize'));

  const target = find('.event-tag[data-url$="/23437510"]');
  assert.equal(target.hidden, false);
  const rowChanges = [];
  let currentRow = target.style.top;
  let zoom = snapshot().zoom;
  let lastStep = 0;
  const deltaPerStep = -Math.log(48) / 300 / .002;
  for (const step of [43, 66, 80, 130, 160, 206, 243, 246]) {
    nav.dispatchEvent(new window.WheelEvent('wheel', {
      clientX: 266, deltaY: (step - lastStep) * deltaPerStep, bubbles: true, cancelable: true,
    }));
    advanceFrames(1);
    const state = snapshot();
    assert.ok(state.zoom > zoom, 'each wheel input zooms in');
    assert.equal(target.hidden, false, 'the target stays visible during the wheel gesture');
    zoom = state.zoom;
    lastStep = step;
    if (target.style.top === currentRow) continue;
    currentRow = target.style.top;
    rowChanges.push({ row: currentRow, overflow: state.overflowPages });
  }

  assert.equal(snapshot().overflowPages, 0);
  assert.equal(rowChanges.length, 1, `the target keeps its new row, observed ${JSON.stringify(rowChanges)}`);
  assert.ok(rowChanges[0].overflow > 0, 'the target still changes rows to make room for +N');
});

test('a stationary timeline probe follows scrolling, wheel and keys through the sticky axis', async t => {
  const { window, find, snapshot, advanceFrames } = await dashboard(t, { motion: true });
  const nav = find('#timeline-nav');
  const axis = find('#axis');
  const scene = find('#scene');
  const plot = find('#lanes');
  const probe = find('#time-probe');
  const probePage = find('#probe-page');
  const probeTitle = find('#probe-title');
  const plotLeft = 100;
  const plotWidth = 600;
  let sceneTop = 100;
  let axisTop = sceneTop;
  const rect = (left, top, width, height) => ({ x: left, y: top, left, top, width, height, right: left + width, bottom: top + height });
  plot.getBoundingClientRect = () => rect(plotLeft, sceneTop, plotWidth, 32);
  axis.getBoundingClientRect = () => rect(0, axisTop, 800, 34);
  scene.getBoundingClientRect = () => rect(0, sceneTop, 800, 120);
  Object.defineProperty(plot, 'clientWidth', { value: plotWidth });
  const pointer = { clientX: plotLeft + plotWidth * 9 / 24, clientY: 116 };

  const assertProbe = title => {
    assert.equal(probe.hidden, false);
    const [start, end] = snapshot().viewport;
    const instant = Math.round(start + (pointer.clientX - plotLeft) / plotWidth * (end - start));
    assert.equal(Number(probe.dataset.instant), instant);
    assert.equal(find('#probe-time').textContent, new Date(instant).toTimeString().slice(0, 8));
    assert.equal(probePage.hidden, !title);
    assert.equal(probeTitle.textContent, title);
    const anchorTop = probe.closest('#axis') ? axisTop : sceneTop;
    assert.equal(anchorTop + (Number.parseFloat(probe.style.top) || 0), axisTop);
    return instant;
  };
  const wheel = delta => {
    nav.dispatchEvent(new window.WheelEvent('wheel', { ...pointer, ...delta, cancelable: true, bubbles: true }));
    advanceFrames(120);
  };
  const scroll = (sceneY, axisY) => {
    sceneTop = sceneY;
    axisTop = axisY;
    window.dispatchEvent(new window.Event('scroll'));
    advanceFrames(2);
  };

  nav.dispatchEvent(new window.MouseEvent('pointermove', { ...pointer, bubbles: true }));
  const firstInstant = assertProbe('Synthetic document');
  wheel({ deltaY: -120 });
  assert.ok(snapshot().zoom > 1);
  assert.equal(assertProbe('Synthetic document'), firstInstant);

  scroll(36, 42);
  assert.equal(axis.classList.contains('stuck'), true);
  assert.equal(assertProbe(''), firstInstant);

  nav.focus();
  nav.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true, bubbles: true }));
  advanceFrames(120);
  const laterInstant = assertProbe('');
  assert.ok(laterInstant > firstInstant);
  wheel({ deltaX: 36 });
  assert.ok(assertProbe('') > laterInstant);

  scroll(-100, -14);
  assert.equal(probe.hidden, true);
  assert.equal(find('#axis-ticks .probe-covered'), null);
});

test('returning from several visits restores the viewport, scroll, focus and locked midnight', async t => {
  const midnight = new Date(fixtureNow());
  midnight.setHours(0, 20, 0, 0);
  const local = [...visits(), {
    id: 'midnight', url: pageUrl, title: 'Early synthetic visit',
    start: midnight.toISOString(), end: new Date(+midnight + 16_000).toISOString(),
  }];
  const { window, find, click, snapshot, advanceFrames, roomMinute } = await dashboard(t, { local, motion: true });
  const plot = find('#lanes');
  let scrollTop = 80;
  Object.defineProperty(window, 'scrollY', { get: () => scrollTop });
  window.scrollTo = ({ top }) => { scrollTop = top; };
  Object.defineProperty(plot, 'clientWidth', { value: 750 });
  plot.getBoundingClientRect = () => ({ left: 0, width: 750, top: 400 - scrollTop });

  const track = find('.hour-dial-track');
  const marker = find('#hour-marker');
  track.focus();
  track.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
  advanceFrames(2);
  const { viewport, bounds, segments } = snapshot();
  assert.equal(viewport[0], bounds[0]);
  assert.equal(viewport[1] - viewport[0], 60 * 60_000);
  assert.equal(track.getAttribute('aria-valuetext'), '00:00');
  assert.equal(marker.hidden, false);

  const opener = find(`#constellation .event-tag[data-url="${pageUrl}"]:not([hidden])`);
  assert.ok(opener);
  opener.focus({ preventScroll: true });
  opener.click();
  click('.detail-session[data-session="first"]');
  advanceFrames(120);
  assert.equal(find('.block.visit-selected').dataset.session, 'first');
  for (const id of ['second', 'other-page']) {
    const next = find('.visit-neighbor[data-direction="next"]');
    assert.equal(next.dataset.session, id);
    next.click();
    advanceFrames(120);
    assert.equal(find('.block.visit-selected').dataset.session, id);
  }
  assert.notDeepEqual(snapshot().viewport, viewport);
  assert.notEqual(roomMinute(), 0);
  window.scrollTo({ top: 300 });

  find('#return-original-view').focus({ preventScroll: true });
  click('#return-original-view');
  advanceFrames(120);
  assert.deepEqual(snapshot().viewport, viewport);
  assert.equal(window.scrollY, 80);
  assert.equal(window.document.activeElement, opener);
  assert.equal(snapshot().drawer, 0);
  assert.equal(snapshot().segments, segments);
  assert.equal(find('#return-original-view').hidden, true);
  assert.equal(track.getAttribute('aria-valuenow'), '0');
  assert.equal(track.getAttribute('aria-valuetext'), '00:00');
  assert.equal(roomMinute(), 0);
  assert.equal(find('#hour-dial').hasAttribute('data-locked'), true);
  assert.equal(marker.hidden, false);
  assert.equal(marker.style.left, '0%');
});

test('returning from a visit restores the opener only when the user leaves the return uninterrupted', async t => {
  const { window, find, click, snapshot, advanceFrames } = await dashboard(t, { motion: true });
  Object.defineProperty(find('#lanes'), 'clientWidth', { value: 750 });
  window.dispatchEvent(new window.Event('resize'));
  const nav = find('#timeline-nav');
  const opener = find(`#constellation .event-tag[data-url="${pageUrl}"]:not([hidden])`);
  assert.ok(opener);
  const returnButton = find('#return-original-view');
  const { viewport } = snapshot();
  const locate = () => {
    opener.focus({ preventScroll: true });
    opener.click();
    click('.detail-session[data-session="first"]');
    advanceFrames(120);
    assert.notDeepEqual(snapshot().viewport, viewport);
    assert.equal(opener.hidden, false);
  };
  const startReturn = () => {
    returnButton.click();
    assert.equal(window.document.activeElement, nav);
    advanceFrames(3);
    assert.notDeepEqual(snapshot().viewport, viewport);
  };

  locate();
  returnButton.focus();
  startReturn();
  const home = new window.KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true });
  nav.dispatchEvent(home);
  assert.equal(home.defaultPrevented, true);
  advanceFrames(120);
  assert.deepEqual(snapshot().viewport, viewport);
  assert.equal(window.document.activeElement === nav, true, 'using Home keeps focus on the axis even at the original viewport');

  locate();
  returnButton.focus();
  const focusChanges = [];
  const recordFocus = ({ target }) => {
    if (target === nav) focusChanges.push('axis');
    if (target === opener) focusChanges.push('opener');
  };
  window.document.addEventListener('focusin', recordFocus);
  startReturn();
  assert.deepEqual(focusChanges, ['axis']);
  advanceFrames(120);
  assert.deepEqual(snapshot().viewport, viewport);
  assert.deepEqual(focusChanges, ['axis', 'opener']);
  window.document.removeEventListener('focusin', recordFocus);

  const zoomIn = find('#zoom-in');
  for (const returnFocusToAxis of [false, true]) {
    locate();
    returnButton.focus();
    startReturn();
    // jsdom has no native Tab traversal. Move focus as the browser would.
    zoomIn.focus({ preventScroll: true });
    assert.equal(window.document.activeElement, zoomIn);
    const focusTarget = returnFocusToAxis ? nav : zoomIn;
    if (returnFocusToAxis) nav.focus({ preventScroll: true });
    advanceFrames(120);
    assert.deepEqual(snapshot().viewport, viewport);
    assert.equal(window.document.activeElement, focusTarget);
  }
});

test('returning to a full day restores its room time independently of the noon dial', async t => {
  const { find, click, openPage, snapshot, advanceFrames, roomMinute, setReducedMotion } = await dashboard(t, { motion: true });
  const { bounds } = snapshot();
  const track = find('.hour-dial-track');
  const dial = find('#hour-dial');
  const marker = find('#hour-marker');
  const assertFullDay = minute => {
    assert.deepEqual(snapshot().viewport, bounds);
    assert.equal(track.getAttribute('aria-valuenow'), '720');
    assert.equal(track.getAttribute('aria-valuetext'), '12:00');
    assert.equal(dial.hasAttribute('data-locked'), false);
    assert.equal(marker.hidden, true);
    assert.equal(roomMinute(), minute);
  };
  const startReturnFromVisit = () => {
    openPage();
    click('.detail-session[data-session="second"]');
    advanceFrames(120);
    assert.notDeepEqual(snapshot().viewport, bounds);
    assert.equal(find('.block.visit-selected').dataset.session, 'second');
    assert.equal(roomMinute(), 10 * 60 + 8 / 60, 'the light follows the visit at 10:00:08');
    click('#return-original-view');
  };

  assertFullDay(9 * 60);
  startReturnFromVisit();
  advanceFrames(120);
  assertFullDay(9 * 60);

  startReturnFromVisit();
  advanceFrames(3);
  assert.notDeepEqual(snapshot().viewport, bounds);
  setReducedMotion(true);
  assertFullDay(9 * 60);
  advanceFrames(2);
  setReducedMotion(false);

  click('#hour-dial-reset');
  advanceFrames(120);
  assertFullDay(12 * 60);
  startReturnFromVisit();
  advanceFrames(120);
  assertFullDay(12 * 60);
});

test('live refresh preserves a selected overview visit while it remains in the browsed period', async t => {
  const visit = (id, title, month, day, hour) => {
    const start = +new Date(2026, month - 1, day, hour);
    return { id, title, url: `https://example.test/${id}`, start: new Date(start).toISOString(), end: new Date(start + 30_000).toISOString() };
  };
  const chosen = visit('chosen', 'A selected synthetic visit', 6, 14, 15);
  const survivingMonthVisit = visit('surviving-month', 'A retained monthly visit', 5, 28, 10);
  const removed = visit('removed', 'A removed monthly visit', 5, 30, 12);
  const local = [...visits(), chosen, survivingMonthVisit, removed];
  const { window, find, click, snapshot } = await dashboard(t, { local });
  const ring = find('#circular-stats .circular-chart > svg');
  const hit = () => find('.circular-context[data-visible] .circular-context-title')?.textContent ?? null;
  const press = key => {
    ring.focus({ preventScroll: true });
    const event = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    ring.dispatchEvent(event);
    assert.equal(event.defaultPrevented, true);
  };
  const refresh = async () => {
    window.document.dispatchEvent(new window.Event('visibilitychange'));
    await setImmediate();
  };

  click('#circular-stats [data-period="week"]');
  click('.circular-period button:first-child');
  press('End');
  assert.equal(hit(), chosen.title);
  const weekly = snapshot();
  local.push(visit('later', 'A later visit saved by refresh', 6, 14, 16));
  await refresh();
  const refreshed = snapshot();
  assert.equal(refreshed.date, weekly.date);
  assert.deepEqual(refreshed.viewport, weekly.viewport);
  assert.equal(refreshed.circularStats.mode, 'week');
  assert.equal(refreshed.circularStats.anchor, weekly.circularStats.anchor);
  assert.equal(refreshed.circularStats.unionMs, weekly.circularStats.unionMs + 30_000);
  assert.equal(window.document.activeElement, ring);
  assert.equal(hit(), chosen.title);
  press('Enter');
  await setImmediate();
  assert.equal(snapshot().date, '2026-06-14');
  assert.equal(find('.block.visit-selected')?.dataset.session, chosen.id);
  click('#close-inspector');

  click('#circular-stats [data-period="month"]');
  click('.circular-period button:first-child');
  press('End');
  assert.equal(hit(), removed.title);
  const monthly = snapshot();
  local.splice(local.indexOf(removed), 1);
  await refresh();
  assert.equal(snapshot().circularStats.mode, 'month');
  assert.equal(snapshot().circularStats.anchor, monthly.circularStats.anchor);
  assert.equal(snapshot().circularStats.unionMs, monthly.circularStats.unionMs - 30_000);
  assert.equal(hit(), null);
  press('Enter');
  await setImmediate();
  assert.equal(snapshot().date, monthly.date);
  assert.equal(find('.block.visit-selected'), null);

  press('Home');
  assert.equal(hit(), survivingMonthVisit.title);
  click('#circular-stats [data-period="week"]');
  assert.equal(hit(), null);
  press('Enter');
  await setImmediate();
  assert.equal(snapshot().date, monthly.date);
  assert.equal(find('.block.visit-selected'), null);
});

test('live overview reorders sites without losing keyboard focus or changing the highlighted site', async t => {
  const visit = (id, domain, hour, minutes) => {
    const start = +new Date(2026, 5, 14, hour);
    return {
      id, url: `https://${domain}/${id}`, title: 'Synthetic overview visit',
      start: new Date(start).toISOString(), end: new Date(start + minutes * 60_000).toISOString(),
    };
  };
  const [alpha, beta, gamma, delta] = ['alpha.test', 'beta.test', 'gamma.test', 'delta.test'];
  const local = [
    ...visits().filter(record => record.id !== 'other-day'),
    visit('a', alpha, 9, 30), visit('b', beta, 10, 20), visit('c', gamma, 11, 10), visit('d', delta, 13, 5),
  ];
  const { window, find, click, snapshot } = await dashboard(t, { local });
  const ring = find('#circular-stats .circular-chart > svg');
  const sites = () => [...window.document.querySelectorAll('#circular-stats .circular-site')];
  const order = () => sites().map(button => button.dataset.domain);
  const site = domain => find(`#circular-stats .circular-site[data-domain="${domain}"]`);
  const focus = () => window.document.activeElement;
  const assertHighlight = domain => {
    assert.equal(snapshot().circularStats.selectedDomain, domain);
    assert.deepEqual(sites().filter(button => button.getAttribute('aria-pressed') === 'true').map(button => button.dataset.domain), domain ? [domain] : []);
  };
  const press = key => {
    const event = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    focus().dispatchEvent(event);
    assert.equal(event.defaultPrevented, true);
  };
  const refresh = async () => {
    window.document.dispatchEvent(new window.Event('visibilitychange'));
    await setImmediate();
  };
  const remove = async domain => {
    local.splice(0, local.length, ...local.filter(record => new URL(record.url).hostname !== domain));
    await refresh();
  };

  click('#circular-stats [data-period="week"]');
  click('.circular-period button:first-child');
  assert.deepEqual(order(), [alpha, beta, gamma, delta]);
  site(gamma).click();
  const focusedSite = site(beta);
  focusedSite.focus();
  assertHighlight(gamma);
  const original = snapshot();
  local.push(visit('b-new', beta, 12, 25));
  await refresh();
  const refreshed = snapshot();
  assert.equal(refreshed.circularStats.anchor, original.circularStats.anchor);
  assert.equal(refreshed.circularStats.unionMs, original.circularStats.unionMs + 25 * 60_000);
  assert.deepEqual(refreshed.viewport, original.viewport);
  assert.equal(refreshed.date, original.date);
  assert.deepEqual(order(), [beta, alpha, gamma, delta]);
  assert.equal(focus().dataset.domain, beta);
  assert.equal(focus(), focusedSite);
  assertHighlight(gamma);
  press('ArrowDown');
  assert.equal(focus().dataset.domain, alpha);
  press('ArrowUp');
  assert.equal(focus().dataset.domain, beta);

  press('ArrowDown');
  assert.equal(focus().dataset.domain, alpha);
  await remove(alpha);
  assert.deepEqual(order(), [beta, gamma, delta]);
  assert.equal(focus().dataset.domain, gamma);
  assertHighlight(gamma);
  press('ArrowDown');
  assert.equal(focus().dataset.domain, delta);
  await remove(delta);
  assert.deepEqual(order(), [beta, gamma]);
  assert.equal(focus().dataset.domain, gamma);
  assertHighlight(gamma);
  await remove(gamma);
  assert.deepEqual(order(), [beta]);
  assert.equal(focus().dataset.domain, beta);
  assertHighlight('');

  await remove(beta);
  assert.deepEqual(order(), []);
  assert.equal(focus(), ring);
  const outside = find('#day-search-open');
  outside.focus();
  local.push(visit('a-restored', alpha, 9, 30));
  await refresh();
  assert.deepEqual(order(), [alpha]);
  assert.equal(focus(), outside);
});

test('the browsed week advances its local calendar without new records or a redraw', async t => {
  let now = +new Date(2026, 5, 13, 23, 59, 30);
  const { window, find, click, snapshot, runCalendarTimeouts } = await dashboard(t, {
    now: () => now, calendarClock: true,
  });
  click('#circular-stats [data-period="week"]');
  const ring = find('#circular-stats .circular-chart > svg');
  const next = find('.circular-period button:last-child');
  const site = find('.circular-site');
  const arc = find('.circular-arc');
  const coverage = find('.circular-coverage');
  site.click();
  site.focus();
  const initial = snapshot();
  const week = initial.circularStats;
  assert.equal(week.anchor, '2026-06-13');
  assert.match(coverage.textContent, /\/ 6 天有记录/);
  assert.equal(next.disabled, true);

  now = +new Date(2026, 5, 14, 0, 0, 30);
  runCalendarTimeouts();
  assert.equal(snapshot().circularStats.elapsedDays, 7);
  assert.match(coverage.textContent, /\/ 7 天有记录/);
  assert.equal(next.disabled, true);
  assert.equal(find('.circular-site'), site);
  assert.equal(find('.circular-arc'), arc);
  assert.equal(window.document.activeElement, site);
  assert.equal(site.getAttribute('aria-pressed'), 'true');

  ring.focus();
  ring.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
  const selected = find('.circular-context[data-visible] .circular-context-title');
  assert.ok(selected);
  now = +new Date(2026, 5, 15, 0, 0, 30);
  runCalendarTimeouts();
  const settled = snapshot();
  assert.equal(settled.date, initial.date);
  assert.deepEqual(settled.viewport, initial.viewport);
  assert.equal(settled.circularStats.mode, 'week');
  assert.equal(settled.circularStats.anchor, week.anchor);
  assert.equal(settled.circularStats.unionMs, week.unionMs);
  assert.equal(settled.circularStats.selectedDomain, week.selectedDomain);
  assert.equal(next.disabled, false);
  assert.equal(window.document.activeElement, ring);
  assert.equal(find('.circular-context[data-visible] .circular-context-title'), selected);
  assert.equal(find('.circular-arc'), arc);

  next.click();
  assert.equal(snapshot().circularStats.anchor, '2026-06-15');
  assert.equal(snapshot().circularStats.elapsedDays, 1);

  now = +new Date(2026, 5, 16, 0, 0, 30);
  // Simulate waking with the midnight timer still pending.
  window.document.dispatchEvent(new window.Event('visibilitychange'));
  await setImmediate();
  const resumed = snapshot();
  assert.equal(resumed.circularStats.anchor, '2026-06-15');
  assert.equal(resumed.circularStats.elapsedDays, 2);
  assert.equal(resumed.date, initial.date);
  assert.deepEqual(resumed.viewport, initial.viewport);
});

test('main date navigation follows local midnight without changing the selected view or focused calendar day', async t => {
  let now = +new Date(2026, 5, 29, 23, 59, 30);
  const { window, find, click, snapshot, runCalendarTimeouts } = await dashboard(t, {
    now: () => now, calendarClock: true,
  });
  const next = find('#date-next');
  const popup = find('#date-popover');
  const day = date => find(`#date-popover .calendar-day[data-date="${date}"]`);
  click('#zoom-in');
  const initial = snapshot();
  assert.equal(initial.date, '2026-06-29');
  assert.ok(initial.zoom > 1);
  assert.equal(next.disabled, true);
  assert.equal(popup.hidden, true);

  now = +new Date(2026, 5, 30, 0, 0, 30);
  runCalendarTimeouts();
  assert.equal(next.disabled, false);
  assert.equal(popup.hidden, true);
  assert.equal(snapshot().date, initial.date);
  assert.deepEqual(snapshot().dateCapsule.values, initial.dateCapsule.values);
  assert.deepEqual(snapshot().viewport, initial.viewport);
  click('#date-next');
  assert.equal(snapshot().date, '2026-06-30');
  assert.equal(next.disabled, true);

  click('#date-trigger');
  const june30 = day('2026-06-30');
  assert.equal(window.document.activeElement, june30);
  june30.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
  const focused = day('2026-06-29');
  const july1 = day('2026-07-01');
  const beforeJuly = snapshot();
  assert.equal(popup.hidden, false);
  assert.equal(window.document.activeElement, focused);
  assert.equal(day('2026-06-30').getAttribute('aria-current'), 'date');
  assert.equal(july1.disabled, true);
  assert.equal(find('#calendar-next').disabled, true);

  now = +new Date(2026, 6, 1, 0, 0, 30);
  runCalendarTimeouts();
  assert.equal(next.disabled, false);
  assert.equal(popup.hidden, false);
  assert.equal(window.document.activeElement, focused);
  assert.equal(day('2026-06-29'), focused);
  assert.equal(focused.tabIndex, 0);
  assert.equal(day('2026-06-30').hasAttribute('aria-current'), false);
  assert.equal(day('2026-06-30').getAttribute('aria-pressed'), 'true');
  assert.equal(day('2026-07-01').getAttribute('aria-current'), 'date');
  assert.equal(day('2026-07-01').disabled, false);
  assert.equal(find('#calendar-next').disabled, false);
  assert.equal(snapshot().date, beforeJuly.date);
  assert.deepEqual(snapshot().dateCapsule.values, beforeJuly.dateCapsule.values);
  assert.deepEqual(snapshot().viewport, beforeJuly.viewport);
  day('2026-07-01').click();
  assert.equal(snapshot().date, '2026-07-01');
  assert.equal(next.disabled, true);

  // The browser may resume the tab before servicing its overdue midnight timer.
  now = +new Date(2026, 6, 2, 0, 0, 30);
  window.document.dispatchEvent(new window.Event('visibilitychange'));
  await setImmediate();
  assert.equal(next.disabled, false);
  assert.equal(snapshot().date, '2026-07-01');
  assert.equal(snapshot().allSessions, initial.allSessions);
  click('#date-next');
  assert.equal(snapshot().date, '2026-07-02');
});

test('a local day with no midnight excludes the next day from the deletion list', async t => {
  const previousTimeZone = process.env.TZ;
  process.env.TZ = 'America/Sao_Paulo';
  t.after(() => {
    if (previousTimeZone === undefined) delete process.env.TZ;
    else process.env.TZ = previousTimeZone;
  });
  const date = '2018-11-04';
  const start = Date.parse('2018-11-04T03:00:00Z');
  const end = Date.parse('2018-11-05T02:00:00Z');
  const local = [
    ['cross-midnight', '2018-11-05T01:59:50Z', '2018-11-05T02:00:20Z'],
    ['next-day', '2018-11-05T02:15:00Z', '2018-11-05T02:16:00Z'],
  ].map(([id, start, end]) => ({ id, url: pageUrl, title: 'Synthetic document', start, end }));
  const { click, find, openPage, action, snapshot } = await dashboard(t, { local, now: () => end + 3_600_000 });
  click('#date-previous');
  assert.equal(snapshot().date, date);
  assert.deepEqual([...snapshot().bounds], [start, end]);
  assert.equal(find('#axis-ticks .tick:last-child').textContent, '24:00');
  assert.equal(snapshot().segments, 1);
  openPage();
  assert.equal(find('.detail-metric').textContent, '10s');
  assert.ok(find(action('cross-midnight')));
  assert.equal(find(action('next-day')), null);

  const { circularStats, heatmap, allSessions } = snapshot();
  assert.equal(circularStats.unionMs, 10_000);
  click(action('cross-midnight'));
  click('#dialog-content button.danger');
  await setImmediate();
  assert.equal(snapshot().circularStats.unionMs, 0);
  assert.equal(snapshot().heatmap.totalMs, heatmap.totalMs - 10_000);
  assert.equal(snapshot().allSessions, allSessions);
  click('#date-next');
  assert.equal(snapshot().segments, 2);
});
