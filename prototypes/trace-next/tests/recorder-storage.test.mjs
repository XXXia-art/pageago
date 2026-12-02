import assert from 'node:assert/strict';
import test from 'node:test';
import { candidateFrom, emptyState } from '../extension/recorder-core.mjs';
import { epoch, openWorker, recorderKey, storageArea } from './worker-fixture.mjs';

const at = Date.UTC(2026, 10, 11, 12);
const iso = offset => new Date(at + offset).toISOString();
const window = { id: 1, focused: true, type: 'normal' };
const tab = { id: 2, windowId: 1, active: true, url: 'https://example.test/article', title: 'Synthetic article' };
const browser = {
  tabs: { query: async () => [tab], get: async () => tab },
  windows: { getLastFocused: async () => window, get: async () => window },
};
const get = { type: 'trace:get' };
const start = { type: 'trace:set-recording', enabled: true };
const saveFailureKey = 'trace.recorder.save-failure';

function clock(t) {
  let now = at;
  t.mock.method(Date, 'now', () => now);
  return offset => { now = at + offset; };
}

function assertPaused(snapshot, sessions, status) {
  assert.equal(snapshot.recording, false);
  assert.equal(snapshot.status, status);
  assert.deepEqual(snapshot.sessions, sessions);
}

async function recordFirstInterval(worker, advance) {
  assert.equal((await worker.send(start)).recording, true);
  advance(1000);
  const { sessions } = await worker.send(get);
  assert.deepEqual(sessions.map(({ start, end }) => [start, end]), [[iso(0), iso(1000)]]);
  return sessions;
}

async function assertFreshInterval(worker, advance, sessions) {
  advance(4000);
  const started = await worker.send(start);
  assert.equal(started.recording, true);
  assert.deepEqual(started.sessions, sessions);
  advance(5000);
  const resumed = await worker.send(get);
  assert.equal(resumed.recording, true);
  assert.deepEqual(resumed.sessions.slice(0, -1), sessions);
  const latest = resumed.sessions.at(-1);
  assert.equal(latest.start, iso(4000));
  assert.equal(latest.end, iso(5000));
  assert.notEqual(latest.id, sessions.at(-1).id);
}

test('a failed checkpoint keeps committed history and persists the pause across browser restart', async t => {
  const advance = clock(t);
  const local = storageArea();
  const worker = await openWorker(t, local, browser);
  const badge = t.mock.method(chrome.action, 'setBadgeText');
  const sessions = await recordFirstInterval(worker, advance);
  assert.equal(badge.mock.calls.at(-1).arguments[0].text, 'ON');

  t.mock.method(local, 'set', async () => { throw Error('Synthetic checkpoint write failed'); }, { times: 1 });
  advance(2000);
  const failed = await worker.send(get);
  assertPaused(failed, sessions, 'error');
  assert.ok(failed.error);
  assert.equal(badge.mock.calls.at(-1).arguments[0].text, '');
  const saved = (await local.get(recorderKey))[recorderKey];
  assertPaused(saved, sessions, 'error');
  assert.equal(saved.cursor, null);

  advance(3000);
  const restarted = await openWorker(t, local, browser, storageArea());
  const paused = await restarted.send(get);
  assertPaused(paused, sessions, 'error');
  assert.ok(paused.error);
  await assertFreshInterval(restarted, advance, sessions);
});

test('a browser session retains the pause when every local write fails before worker suspension', async t => {
  const advance = clock(t);
  const local = storageArea();
  const session = storageArea();
  const worker = await openWorker(t, local, browser, session);
  const sessions = await recordFirstInterval(worker, advance);
  const lastCommit = (await local.get(recorderKey))[recorderKey];

  const write = t.mock.method(local, 'set', async () => { throw Error('Synthetic storage area unavailable'); });
  advance(2000);
  assertPaused(await worker.send(get), sessions, 'error');
  assert.deepEqual((await local.get(recorderKey))[recorderKey], lastCommit);
  assert.equal((await session.get(saveFailureKey))[saveFailureKey], true);

  advance(2500);
  const stillUnavailable = await openWorker(t, local, browser, session);
  assertPaused(await stillUnavailable.send(get), sessions, 'error');
  assert.deepEqual((await local.get(recorderKey))[recorderKey], lastCommit);
  write.mock.restore();

  advance(3000);
  const woken = await openWorker(t, local, browser, session);
  assertPaused(await woken.send(get), sessions, 'error');
  assertPaused((await local.get(recorderKey))[recorderKey], sessions, 'error');
  assert.equal((await session.get(saveFailureKey))[saveFailureKey], undefined);
  const restartedSession = storageArea();
  const coldRestart = await openWorker(t, local, browser, restartedSession);
  assertPaused(await coldRestart.send(get), sessions, 'error');
  await assertFreshInterval(coldRestart, advance, sessions);

  const nextWake = await openWorker(t, local, browser, restartedSession);
  assert.equal((await nextWake.send(get)).recording, true);
});

test('an active checkpoint beyond the 8 MiB budget pauses durably and preserves the previous records', async t => {
  const advance = clock(t);
  const stored = { ...emptyState(), epoch, recording: true, status: 'recording',
    cursor: { id: 'pending', at, candidate: candidateFrom(window, tab).candidate } };
  const budget = 8 * 1024 * 1024;
  const title = '页'.repeat(1024);
  const path = 'x'.repeat(16 * 1024);
  let spare = budget - Buffer.byteLength(JSON.stringify(stored));
  for (let index = 0; ; index++) {
    const end = -1000 * index;
    const record = { id: `previous-${index}`, url: `${tab.url}/${index}/${path}`, title,
      host: 'example.test', start: iso(end - 1000), end: iso(end) };
    const bytes = Buffer.byteLength(JSON.stringify(record)) + (index === 0 ? 0 : 1);
    if (bytes > spare) break;
    stored.sessions.push(record);
    spare -= bytes;
  }
  // Reach the exact byte boundary while keeping URLs short enough for the dashboard.
  stored.sessions.at(-1).url += 'x'.repeat(spare);
  const history = stored.sessions.reverse();
  assert.ok(history.every(record => record.url.length < 40_000));
  assert.equal(Buffer.byteLength(JSON.stringify(stored)), budget);
  const local = storageArea({ [recorderKey]: stored });
  const worker = await openWorker(t, local, browser);

  advance(1000);
  assertPaused(await worker.send(get), history, 'storage-full');
  const saved = (await local.get(recorderKey))[recorderKey];
  assertPaused(saved, history, 'storage-full');
  assert.equal(saved.cursor, null);

  advance(2000);
  const restarted = await openWorker(t, local, browser, storageArea());
  assertPaused(await restarted.send(get), history, 'storage-full');
});
