import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as flushBrowserReplies } from 'node:timers/promises';
import { openWorker, storageArea } from './worker-fixture.mjs';

const start = Date.UTC(2026, 10, 11, 12);
const iso = offset => new Date(start + offset).toISOString();
const readRecords = { type: 'trace:get' };
const timeout = { timeout: 5000 };

const page = (id, name, windowId = 1) => ({ id, windowId, url: `https://example.test/${name}`, title: name });
const [a, b, c, d, e] = [page(1, 'a'), page(2, 'b'), page(3, 'c'), page(4, 'd', 2), page(5, 'e', 2)];

async function startRecorder(t, { recording = true } = {}) {
  let now = start;
  let focusedWindowId = 1;
  let lastFocusedWindowId = focusedWindowId;
  let idleState = 'active';
  const windowStates = new Map();
  const activeTabIds = new Map([[1, a.id], [2, d.id]]);
  const tabsById = new Map([a, b, c, d, e].map(tab => [tab.id, tab]));
  const windowAt = id => ({ id, focused: id === focusedWindowId, type: 'normal', state: windowStates.get(id) ?? 'normal' });
  const tabAt = id => {
    const tab = tabsById.get(id);
    return { ...tab, active: activeTabIds.get(tab.windowId) === id };
  };
  t.mock.method(Date, 'now', () => now);
  const local = storageArea();
  const worker = await openWorker(t, local, {
    tabs: {
      get: async id => tabAt(id),
      query: async ({ windowId }) => [tabAt(activeTabIds.get(windowId ?? focusedWindowId))],
    },
    windows: { getLastFocused: async () => windowAt(lastFocusedWindowId), get: async id => windowAt(id) },
    idle: { queryState: async () => idleState },
  });
  if (recording) {
    assert.equal((await worker.send({ type: 'trace:set-recording', enabled: true })).status, 'recording');
  }
  return {
    ...worker,
    clock(offset) { now = start + offset; },
    activate(tab) {
      activeTabIds.set(tab.windowId, tab.id);
      worker.tabs.onActivated.dispatch({ tabId: tab.id, windowId: tab.windowId });
    },
    update(tab, change) {
      tabsById.set(tab.id, { ...tabsById.get(tab.id), ...change });
      worker.tabs.onUpdated.dispatch(tab.id, change, tabAt(tab.id));
    },
    focus(id, { notify = true } = {}) {
      focusedWindowId = id;
      if (id !== worker.windows.WINDOW_ID_NONE) lastFocusedWindowId = id;
      if (notify) worker.windows.onFocusChanged.dispatch(id);
    },
    setWindowState(id, state) { windowStates.set(id, state); },
    setIdle(status, { notify = true } = {}) {
      idleState = status;
      if (notify) worker.idle.onStateChanged.dispatch(status);
    },
    async blockWrite() {
      const { promise: releasePromise, resolve: release } = Promise.withResolvers();
      const { promise: entered, resolve: signal } = Promise.withResolvers();
      const set = local.set;
      const blockedWrite = t.mock.method(local, 'set', async values => {
        blockedWrite.mock.restore();
        signal();
        await releasePromise;
        return set(values);
      });
      const reply = worker.send(readRecords);
      await entered;
      return { release, reply };
    },
  };
}

function assertVisits(snapshot, spans, status = 'recording') {
  assert.equal(snapshot.status, status);
  assert.deepEqual(snapshot.sessions.map(({ url, start, end }) => [url, start, end]),
    spans.map(([tab, from, to]) => [tab.url, iso(from), iso(to)]));
}

test('a busy write and queued dashboard read preserve A→B→C event boundaries', timeout, async t => {
  const recorder = await startRecorder(t);
  const tabLookup = recorder.tabs.get;
  const { promise: lookup, resolve: finishLookup } = Promise.withResolvers();
  const get = t.mock.method(recorder.tabs, 'get', async id => {
    if (id === b.id) await lookup;
    return tabLookup(id);
  });

  recorder.clock(500);
  const write = await recorder.blockWrite();
  recorder.clock(900);
  const earlierRead = recorder.send(readRecords);
  recorder.clock(1000);
  recorder.activate(b);
  recorder.clock(1400);
  recorder.activate(c);
  finishLookup(); // B still exists but has become inactive by the time its lookup resolves.
  write.release();

  assertVisits(await write.reply, [[a, 0, 500]]);
  const earlySnapshot = await earlierRead;
  assert.ok(earlySnapshot.sessions.every(session => session.url === a.url && session.end <= iso(900)));
  recorder.clock(2000);
  assertVisits(await recorder.send(readRecords), [[a, 0, 1000], [b, 1000, 1400], [c, 1400, 2000]]);
  assert.ok(get.mock.calls.some(call => call.arguments[0] === b.id));
});

test('a dashboard query already in flight cannot move the later active tab backwards in time', timeout, async t => {
  const recorder = await startRecorder(t);
  const query = recorder.tabs.query;
  const { promise: awaitingReply, resolve: notify } = Promise.withResolvers();
  const { promise: releasePromise, resolve: release } = Promise.withResolvers();
  const delayedQuery = t.mock.method(recorder.tabs, 'query', async options => {
    delayedQuery.mock.restore();
    notify();
    await releasePromise;
    return query(options);
  });
  recorder.clock(500);
  const pendingRead = recorder.send(readRecords);
  await awaitingReply;
  recorder.clock(1000);
  recorder.activate(b);
  recorder.clock(1500);
  recorder.activate(c);
  release();

  assertVisits(await pendingRead, [[a, 0, 500]]);
  recorder.clock(2000);
  assertVisits(await recorder.send(readRecords), [[a, 0, 1000], [b, 1000, 1500], [c, 1500, 2000]]);
});

test('inactive tab updates and activations in a different window do not affect the foreground', timeout, async t => {
  const recorder = await startRecorder(t);
  recorder.clock(250);
  const write = await recorder.blockWrite();

  recorder.clock(500);
  recorder.update(b, { url: 'https://example.test/background-update' });
  recorder.clock(750);
  recorder.activate(e);
  recorder.clock(1000);
  recorder.update(e, { title: 'Background window' });
  recorder.clock(1500);
  recorder.activate(c);
  write.release();

  recorder.clock(2500);
  assertVisits(await recorder.send(readRecords), [[a, 0, 1500], [c, 1500, 2500]]);
});

test('switching windows then tabs preserves the page active at the focus event', timeout, async t => {
  const recorder = await startRecorder(t);
  recorder.clock(250);
  const write = await recorder.blockWrite();
  recorder.clock(1000);
  recorder.focus(2);
  await flushBrowserReplies();
  recorder.clock(1500);
  recorder.activate(e);
  write.release();

  recorder.clock(2000);
  assertVisits(await recorder.send(readRecords), [[a, 0, 1000], [d, 1000, 1500], [e, 1500, 2000]]);
});

test('a late focus query cannot assign the next activated page to an earlier time', timeout, async t => {
  const recorder = await startRecorder(t);
  const query = recorder.tabs.query;
  const { promise: awaitingReply, resolve: notify } = Promise.withResolvers();
  const { promise: releasePromise, resolve: release } = Promise.withResolvers();
  t.mock.method(recorder.tabs, 'query', async options => {
    if (options.windowId === 2) {
      notify();
      await releasePromise;
    }
    return query(options);
  });

  recorder.clock(1000);
  recorder.focus(2);
  await awaitingReply;
  recorder.clock(1500);
  recorder.activate(e);
  release();

  recorder.clock(2000);
  assertVisits(await recorder.send(readRecords), [[a, 0, 1000], [e, 1500, 2000]]);
});

test('a minimized window cannot accrue time even while its focus flag remains set', timeout, async t => {
  const recorder = await startRecorder(t);
  recorder.focus(1);
  await flushBrowserReplies();
  const tabQuery = t.mock.method(recorder.tabs, 'query');
  const tabLookup = t.mock.method(recorder.tabs, 'get');

  recorder.clock(1000);
  recorder.setWindowState(1, 'minimized');
  assertVisits(await recorder.send(readRecords), [[a, 0, 1000]], 'unfocused');
  assert.equal(tabQuery.mock.callCount(), 0);

  recorder.clock(1500);
  recorder.activate(b);
  recorder.clock(2000);
  assertVisits(await recorder.send(readRecords), [[a, 0, 1000]], 'unfocused');
  assert.equal(tabLookup.mock.callCount(), 0);

  recorder.clock(2500);
  recorder.focus(2);
  await flushBrowserReplies();
  recorder.clock(3500);
  recorder.setWindowState(1, 'normal');
  recorder.focus(1);
  recorder.clock(4000);
  assertVisits(await recorder.send(readRecords), [[a, 0, 1000], [d, 2500, 3500], [b, 3500, 4000]]);
});

test('leaving and returning to the browser does not fill the gap behind a queued write', timeout, async t => {
  const recorder = await startRecorder(t);
  recorder.clock(250);
  const write = await recorder.blockWrite();

  recorder.clock(1000);
  recorder.focus(recorder.windows.WINDOW_ID_NONE);
  recorder.clock(1500);
  recorder.activate(b);
  const whileUnfocused = recorder.send(readRecords);
  recorder.clock(2500);
  recorder.focus(2);
  await flushBrowserReplies();
  write.release();

  assertVisits(await whileUnfocused, [[a, 0, 1000]], 'unfocused');
  recorder.clock(3500);
  assertVisits(await recorder.send(readRecords), [[a, 0, 1000], [d, 2500, 3500]]);
});

test('locking and unlocking with a queued write keeps the locked time unrecorded', timeout, async t => {
  const recorder = await startRecorder(t);
  recorder.clock(250);
  const write = await recorder.blockWrite();

  recorder.clock(1000);
  recorder.setIdle('locked');
  recorder.clock(1500);
  recorder.activate(b);
  const whileLocked = recorder.send(readRecords);
  recorder.clock(2500);
  recorder.setIdle('active');
  write.release();

  assertVisits(await whileLocked, [[a, 0, 1000]], 'locked');
  recorder.clock(3500);
  assertVisits(await recorder.send(readRecords), [[a, 0, 1000], [b, 2500, 3500]]);
});

for (const [status, leave, resume] of [
  ['unfocused', recorder => recorder.focus(recorder.windows.WINDOW_ID_NONE, { notify: false }), recorder => recorder.focus(1)],
  ['locked', recorder => recorder.setIdle('locked', { notify: false }), recorder => recorder.setIdle('active')],
]) {
  test(`a background tab update cannot reopen a visit while ${status} before the browser event arrives`, timeout, async t => {
    const recorder = await startRecorder(t);
    recorder.focus(1);
    recorder.setIdle('active');
    await recorder.send(readRecords);

    recorder.clock(1000);
    leave(recorder);
    assertVisits(await recorder.send(readRecords), [[a, 0, 1000]], status);
    recorder.clock(1250);
    recorder.update(a, { title: 'Updated in the background' });
    recorder.clock(1500);
    assertVisits(await recorder.send(readRecords), [[a, 0, 1000]], status);

    recorder.clock(2000);
    resume(recorder);
    recorder.clock(2500);
    assertVisits(await recorder.send(readRecords), [[a, 0, 1000], [a, 2000, 2500]]);
  });
}

test('a URL committed during a pending activation lookup starts at its update event', timeout, async t => {
  const recorder = await startRecorder(t);
  const get = recorder.tabs.get;
  const { promise: awaitingReply, resolve: notify } = Promise.withResolvers();
  const { promise: releasePromise, resolve: release } = Promise.withResolvers();
  t.mock.method(recorder.tabs, 'get', async id => {
    if (id === b.id) {
      notify();
      await releasePromise;
    }
    return get(id);
  });

  recorder.clock(1000);
  recorder.activate(b);
  await awaitingReply;
  recorder.clock(1500);
  const destination = { url: 'https://example.test/destination' };
  recorder.update(b, destination);
  release();
  recorder.clock(1800);
  recorder.activate(c);

  recorder.clock(2000);
  assertVisits(await recorder.send(readRecords), [[a, 0, 1000], [destination, 1500, 1800], [c, 1800, 2000]]);
});

test('an activation whose tab has already closed leaves a gap until a confirmed tab', timeout, async t => {
  const recorder = await startRecorder(t);
  const get = recorder.tabs.get;
  t.mock.method(recorder.tabs, 'get', async id => {
    if (id === b.id) throw new Error('Synthetic tab already closed');
    return get(id);
  });

  recorder.clock(1000);
  recorder.activate(b);
  recorder.clock(1500);
  recorder.activate(c);

  recorder.clock(2000);
  assertVisits(await recorder.send(readRecords), [[a, 0, 1000], [c, 1500, 2000]]);
});

test('a foreground tab removal ends its visit before a later activation', timeout, async t => {
  const recorder = await startRecorder(t);
  recorder.clock(250);
  const write = await recorder.blockWrite();

  recorder.clock(500);
  recorder.tabs.onRemoved.dispatch(b.id, { windowId: b.windowId, isWindowClosing: false });
  recorder.clock(1000);
  recorder.tabs.onRemoved.dispatch(a.id, { windowId: a.windowId, isWindowClosing: false });
  recorder.clock(1500);
  recorder.activate(c);
  write.release();

  recorder.clock(2000);
  assertVisits(await recorder.send(readRecords), [[a, 0, 1000], [c, 1500, 2000]]);
});

test('tab and window events do not request browser metadata before recording starts', timeout, async t => {
  const recorder = await startRecorder(t, { recording: false });
  const getTab = t.mock.method(recorder.tabs, 'get');
  const query = t.mock.method(recorder.tabs, 'query');
  const getWindow = t.mock.method(recorder.windows, 'get');
  const getLastFocused = t.mock.method(recorder.windows, 'getLastFocused');

  recorder.clock(500);
  recorder.activate(b);
  recorder.focus(2);
  recorder.update(d, { title: 'Still paused' });
  const snapshot = await recorder.send(readRecords);

  assert.equal(snapshot.status, 'paused');
  assert.deepEqual(snapshot.sessions, []);
  for (const method of [getTab, query, getWindow, getLastFocused]) assert.equal(method.mock.callCount(), 0);
});
