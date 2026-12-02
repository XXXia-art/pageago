import test from 'node:test';
import assert from 'node:assert/strict';
import { candidateFrom, deleteRecords, deletionScope, emptyState, restoreDeletedRecords, transition } from '../extension/recorder-core.mjs';
import { epoch, openWorker, recorderKey, storageArea } from './worker-fixture.mjs';

const date = '2026-11-01';
const dayStart = new Date(2026, 10, 1).getTime();
const nextDay = new Date(2026, 10, 2).getTime();
const hour = 3_600_000;
const iso = time => new Date(time).toISOString();
const url = 'https://example.test/path?q=1#section';
const otherUrl = 'https://example.test/other';
const scope = { date, url };
const deleteMessage = { type: 'trace:delete-records', ...scope };

function record(id, page, start, end) {
  return { id, url: page, title: id, host: 'example.test', start: iso(start), end: iso(end) };
}

test('page-day deletion uses the full URL and half-open local day boundaries', () => {
  const before = record('before', url, dayStart - hour, dayStart);
  const first = record('first', url, dayStart, dayStart + hour);
  const other = record('path', otherUrl, dayStart + hour, dayStart + 2 * hour);
  const query = record('query', url.replace('q=1', 'q=2'), dayStart + 2 * hour, dayStart + 3 * hour);
  const fragment = record('fragment', url.replace('#section', '#different'), dayStart + 3 * hour, dayStart + 4 * hour);
  const last = record('last', url, dayStart + 4 * hour, nextDay);
  const after = record('after', url, nextDay, nextDay + hour);
  const state = { ...emptyState(), sessions: [before, first, other, query, fragment, last, after] };
  const snapshot = structuredClone(state);

  const result = deleteRecords(state, deletionScope(scope));

  assert.equal(result.deletedCount, 2);
  assert.deepEqual(result.state.sessions, [before, other, query, fragment, after]);
  assert.deepEqual(state, snapshot);
});

test('single-record deletion trims only the selected date and keeps other visits', () => {
  const selected = record('selected', url, dayStart - hour, dayStart + hour);
  const otherVisit = record('other-visit', url, dayStart + hour, dayStart + 2 * hour);
  const state = { ...emptyState(), sessions: [selected, otherVisit] };
  const target = deletionScope({ ...scope, sessionId: selected.id });

  const result = deleteRecords(state, target);
  assert.equal(result.deletedCount, 1);
  assert.deepEqual(result.state.sessions, [{ ...selected, end: iso(dayStart) }, otherVisit]);
  assert.equal(deleteRecords(result.state, target).deletedCount, 0);
});

const window = { id: 1, focused: true, type: 'normal' };
const tab = { id: 2, windowId: 1, active: true, url, title: 'Synthetic page' };
const active = candidateFrom(window, tab);

test('deleting a middle day keeps both fragments and extends only the current fragment', () => {
  const lastCheckpoint = nextDay + hour;
  const spanning = record('spanning', url, dayStart - hour, lastCheckpoint);
  const state = { ...emptyState(), recording: true, status: 'recording', sessions: [spanning],
    cursor: { id: spanning.id, at: lastCheckpoint, candidate: active.candidate } };

  const result = deleteRecords(state, deletionScope(scope));
  const [left, right] = result.state.sessions;
  assert.equal(result.deletedCount, 1);
  assert.equal(result.state.sessions.length, 2);
  assert.deepEqual(left, { ...spanning, end: iso(dayStart) });
  assert.deepEqual(right, { ...spanning, id: right.id, start: iso(nextDay) });
  assert.notEqual(left.id, right.id);
  assert.equal(result.state.cursor.id, right.id);

  const later = lastCheckpoint + 10_000;
  const checkpoint = transition(result.state, active, later);
  assert.deepEqual(checkpoint.sessions, [left, { ...right, end: iso(later), title: tab.title }]);
});

test('invalid dates, URLs and IDs cannot form a deletion scope', () => {
  const malformed = [
    { date: '2026-02-29' }, { date: '2026-11-31' }, { date: '2026-11-1' }, { date: date + 'T00:00:00Z' },
    { url: undefined }, { url: '/path' }, { url: 'chrome://newtab/' }, { url: 'https://user:pass@example.test/path' },
    { sessionId: '' }, { sessionId: ' ' }, { sessionId: null }, { sessionId: 123 },
    { expectedSessionIds: 'visit' }, { expectedSessionIds: [] }, { expectedSessionIds: [null] },
    { expectedSessionIds: ['visit', 'visit'] }, { sessionId: 'visit', expectedSessionIds: ['visit'] },
  ];
  for (const change of malformed) {
    assert.throws(() => deletionScope({ ...scope, ...change }), TypeError);
  }
});

const workerTestContexts = new WeakSet();

async function connectWorker(t, local, session) {
  if (!workerTestContexts.has(t)) {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    workerTestContexts.add(t);
  }
  const worker = await openWorker(t, local, {
    tabs: { query: async () => [tab], get: async () => tab },
    windows: { getLastFocused: async () => window, get: async () => window },
  }, session);
  return worker.send;
}

test('a queued read and a browser restart both preserve deletion while recording can continue', async t => {
  const startedAt = dayStart + hour;
  const committedAt = startedAt + 5_000;
  const deletedAt = committedAt + 5_000;
  const oldVisit = record('active', url, startedAt, committedAt);
  const other = record('other', otherUrl, startedAt - hour, startedAt);
  const local = storageArea({ [recorderKey]: { ...emptyState(), epoch, recording: true, status: 'recording',
    sessions: [other, oldVisit], cursor: { id: oldVisit.id, at: committedAt, candidate: active.candidate } } });
  let now = deletedAt;
  t.mock.method(Date, 'now', () => now);
  const send = await connectWorker(t, local);

  const [deletion, read] = await Promise.all([send({ ...deleteMessage, sessionId: oldVisit.id }), send({ type: 'trace:get' })]);
  assert.equal(deletion.deletedCount, 1);
  assert.equal(deletion.schema, 'trace.v1');
  assert.equal(deletion.recording, true);
  assert.deepEqual(deletion.sessions, [other]);
  assert.deepEqual(read.sessions, [other]);

  now += 10_000;
  const checkpoint = await send({ type: 'trace:get' });
  const fresh = checkpoint.sessions.at(-1);
  assert.equal(checkpoint.sessions.length, 2);
  assert.equal(fresh.url, url);
  assert.notEqual(fresh.id, oldVisit.id);
  assert.equal(fresh.start, iso(deletedAt));
  assert.equal(fresh.end, iso(now));

  now += 10_000;
  const restart = await connectWorker(t, local, storageArea());
  const restored = await restart({ type: 'trace:get' });
  assert.deepEqual(restored.sessions, [other, fresh]);
});

test('worker rejects invalid requests and preserves the last saved records on write failure', async t => {
  const committedAt = dayStart + hour;
  const recordToDelete = record('target', url, dayStart, committedAt);
  const stored = { ...emptyState(), epoch, recording: true, status: 'recording', sessions: [recordToDelete],
    cursor: { id: recordToDelete.id, at: committedAt, candidate: active.candidate } };
  t.mock.method(Date, 'now', () => committedAt + 5_000);
  const local = storageArea({ [recorderKey]: stored });
  const send = await connectWorker(t, local);
  const save = local.set;
  const write = t.mock.method(local, 'set', async values => {
    if (values[recorderKey].sessions.length === 0) throw Error('Synthetic storage failure');
    await save(values);
  });

  const invalid = await send({ ...deleteMessage, date: '2026-02-29' });
  assert.equal(typeof invalid.error, 'string');
  assert.equal(write.mock.callCount(), 0);

  const unmatched = await send({ ...deleteMessage, sessionId: 'missing' });
  assert.equal(unmatched.deletedCount, 0);
  assert.deepEqual(unmatched.sessions, [recordToDelete]);
  assert.equal(write.mock.callCount(), 0);

  const failed = await send(deleteMessage);
  assert.equal(typeof failed.error, 'string');
  assert.equal(failed.deletedCount, undefined);
  assert.equal(failed.recording, false);
  assert.deepEqual(failed.sessions, [recordToDelete]);
  const saved = (await local.get(recorderKey))[recorderKey];
  assert.equal(saved.recording, false);
  assert.equal(saved.status, 'error');
  assert.equal(saved.cursor, null);
  assert.deepEqual(saved.sessions, [recordToDelete]);

  const restart = await connectWorker(t, local, storageArea());
  const restored = await restart({ type: 'trace:get' });
  assert.equal(restored.recording, false);
  assert.equal(restored.status, 'error');
  assert.deepEqual(restored.sessions, [recordToDelete]);
});

test('day-wide deletion requires the confirmed record IDs, even when the count is unchanged', async t => {
  const before = record('before', url, dayStart - hour, dayStart);
  const first = record('first', url, dayStart, dayStart + hour);
  const replacement = record('replacement', url, dayStart + hour, dayStart + 2 * hour);
  const other = record('other', otherUrl, dayStart + 2 * hour, dayStart + 3 * hour);
  const sessions = [before, first, replacement, other];
  const local = storageArea({ [recorderKey]: { ...emptyState(), epoch, sessions } });
  const send = await connectWorker(t, local);

  const conflict = await send({ ...deleteMessage, expectedSessionIds: [first.id, 'removed'] });
  assert.equal(conflict.deletionConflict, true);
  assert.deepEqual(conflict.sessions, sessions);
  assert.deepEqual((await local.get(recorderKey))[recorderKey].sessions, sessions);

  const deletion = await send({ ...deleteMessage, expectedSessionIds: [replacement.id, first.id] });
  assert.equal(deletion.deletedCount, 2);
  assert.deepEqual(deletion.sessions, [before, other]);
  assert.deepEqual((await send({ type: 'trace:get' })).sessions, [before, other]);
});

test('day-wide deletion detects a new visit added by its own checkpoint', async t => {
  const startedAt = dayStart + hour;
  const checkpointAt = startedAt + 10_000;
  const first = record('first', url, startedAt - 20_000, startedAt - 10_000);
  const cursor = { id: 'active', at: startedAt, candidate: active.candidate };
  const stored = { ...emptyState(), epoch, recording: true, status: 'recording', sessions: [first], cursor };
  const local = storageArea({ [recorderKey]: stored });
  t.mock.method(Date, 'now', () => checkpointAt);
  const send = await connectWorker(t, local);

  const conflict = await send({ ...deleteMessage, expectedSessionIds: [first.id] });
  assert.equal(conflict.deletionConflict, true);
  const checkpointed = [
    first,
    { ...record(cursor.id, url, startedAt, checkpointAt), title: tab.title },
  ];
  assert.deepEqual(conflict.sessions, checkpointed);
  assert.deepEqual((await local.get(recorderKey))[recorderKey].sessions, checkpointed);
  assert.deepEqual((await send({ type: 'trace:get' })).sessions, checkpointed);
});

test('splitting a record at the storage budget reports failure and preserves the records', async t => {
  const spanning = record('spanning', url, dayStart - hour, nextDay + hour);
  const sessions = [spanning];
  for (let i = 0; i < 8; i++) {
    const start = nextDay + (i + 1) * hour;
    sessions.push(record(`padding-${i}`, otherUrl + '/' + 'x'.repeat(1024 * 1024 - 512), start, start + hour));
  }
  const stored = { ...emptyState(), epoch, sessions };
  const budget = 8 * 1024 * 1024;
  // Fill the existing state to the limit, leaving no room for a second fragment.
  sessions[1].url += 'x'.repeat(budget - Buffer.byteLength(JSON.stringify(stored)));
  const local = storageArea({ [recorderKey]: stored });
  const send = await connectWorker(t, local);

  const result = await send(deleteMessage);
  assert.equal(result.status, 'storage-full');
  assert.equal(typeof result.error, 'string');
  assert.equal(result.deletedCount, undefined);
  assert.deepEqual(result.sessions, sessions);
  assert.deepEqual((await local.get(recorderKey))[recorderKey].sessions, sessions);
});

const undo = undoToken => ({ type: 'trace:undo-delete', undoToken });

test('undo restores only the removed portion and preserves active recording after a cross-day deletion', async t => {
  const committedAt = nextDay + 10_000;
  const spanning = record('spanning', url, dayStart - hour, committedAt);
  const stored = { ...emptyState(), epoch, recording: true, status: 'recording', sessions: [spanning],
    cursor: { id: spanning.id, at: committedAt, candidate: active.candidate } };
  const local = storageArea({ [recorderKey]: stored });
  let now = committedAt;
  t.mock.method(Date, 'now', () => now);
  const send = await connectWorker(t, local);

  const deletion = await send({ ...deleteMessage, expectedSessionIds: [spanning.id] });
  assert.equal(deletion.deletedCount, 1);
  assert.ok(deletion.undoToken);
  assert.equal(deletion.undoExpiresAt, now + 10_000);
  const [head, originalTail] = deletion.sessions;
  assert.equal(head.end, iso(dayStart));
  assert.equal(originalTail.start, iso(nextDay));

  now += 4_000;
  const checkpoint = await send({ type: 'trace:get' });
  const tail = { ...originalTail, end: iso(now), title: tab.title };
  assert.deepEqual(checkpoint.sessions, [head, tail]);
  const restored = await send(undo(deletion.undoToken));
  assert.equal(restored.restoredCount, 1);
  const [left, restoredDay, right] = restored.sessions;
  assert.deepEqual(left, head);
  assert.deepEqual(right, tail);
  assert.equal(restoredDay.start, iso(dayStart));
  assert.equal(restoredDay.end, iso(nextDay));
  assert.equal(restoredDay.url, url);
  assert.equal(new Set(restored.sessions.map(session => session.id)).size, 3);

  now += 10_000;
  const next = await send({ type: 'trace:get' });
  assert.deepEqual(next.sessions, [head, restoredDay, { ...tail, end: iso(now) }]);
  assert.deepEqual((await local.get(recorderKey))[recorderKey].sessions, next.sessions);
});

test('undo restores the last visit alongside a newly recorded visit on the same page', async t => {
  const start = dayStart + hour;
  const deletedAt = start + 6_000;
  const original = { ...record('original', url, start, deletedAt), title: tab.title };
  const local = storageArea({ [recorderKey]: { ...emptyState(), epoch, recording: true, status: 'recording',
    sessions: [original], cursor: { id: original.id, at: deletedAt, candidate: active.candidate } } });
  let now = deletedAt;
  t.mock.method(Date, 'now', () => now);
  const send = await connectWorker(t, local);

  const deletion = await send({ ...deleteMessage, sessionId: original.id });
  assert.deepEqual(deletion.sessions, []);
  now += 5_000;
  const [fresh] = (await send({ type: 'trace:get' })).sessions;
  assert.notEqual(fresh.id, original.id);
  assert.equal(fresh.start, iso(deletedAt));
  assert.equal(fresh.end, iso(now));

  const restored = await send(undo(deletion.undoToken));
  assert.equal(restored.restoredCount, 1);
  assert.deepEqual(restored.sessions, [original, fresh]);
});

test('concurrent dashboard deletions leave only the latest token eligible for one undo', async t => {
  const first = record('first', url, dayStart, dayStart + hour);
  const second = record('second', url, dayStart + hour, dayStart + 2 * hour);
  const local = storageArea({ [recorderKey]: { ...emptyState(), epoch, sessions: [first, second] } });
  t.mock.method(Date, 'now', () => dayStart + 3 * hour);
  const send = await connectWorker(t, local);

  const [deleteFirst, deleteSecond] = await Promise.all([
    send({ ...deleteMessage, sessionId: first.id }, 1),
    send({ ...deleteMessage, sessionId: second.id }, 2),
  ]);
  assert.equal(deleteFirst.deletedCount, 1);
  assert.equal(deleteSecond.deletedCount, 1);
  assert.ok(deleteFirst.undoToken);
  assert.ok(deleteSecond.undoToken);
  assert.notEqual(deleteFirst.undoToken, deleteSecond.undoToken);
  assert.deepEqual(deleteSecond.sessions, []);

  const stale = await send(undo(deleteFirst.undoToken), 1);
  assert.equal(stale.undoUnavailable, true);
  assert.deepEqual(stale.sessions, []);
  const noMatch = await send({ ...deleteMessage, sessionId: 'unmatched' }, 1);
  assert.equal(noMatch.deletedCount, 0);
  assert.equal(noMatch.undoToken, undefined);

  const [restored, duplicate] = await Promise.all([
    send(undo(deleteSecond.undoToken), 2),
    send(undo(deleteSecond.undoToken), 2),
  ]);
  assert.equal(restored.restoredCount, 1);
  assert.deepEqual(restored.sessions, [second]);
  assert.equal(duplicate.undoUnavailable, true);
  assert.deepEqual(duplicate.sessions, [second]);
});

test('a failed undo keeps the deletion committed and leaves the token available to retry', async t => {
  const original = record('original', url, dayStart, dayStart + hour);
  const local = storageArea({ [recorderKey]: { ...emptyState(), epoch, sessions: [original] } });
  t.mock.method(Date, 'now', () => dayStart + 2 * hour);
  const send = await connectWorker(t, local);
  const deletion = await send(deleteMessage);
  assert.equal(deletion.deletedCount, 1);
  const persist = local.set;
  const failingWrite = t.mock.method(local, 'set', async values => {
    if (values[recorderKey].sessions.length) throw Error('Synthetic undo failure');
    return persist(values);
  });

  const failure = await send(undo(deletion.undoToken));
  assert.equal(typeof failure.error, 'string');
  assert.equal(failure.restoredCount, undefined);
  assert.deepEqual(failure.sessions, []);
  assert.deepEqual((await local.get(recorderKey))[recorderKey].sessions, []);

  failingWrite.mock.restore();
  const retry = await send(undo(deletion.undoToken));
  assert.equal(retry.restoredCount, 1);
  assert.deepEqual(retry.sessions, [original]);
});

test('undo tokens expire, clear with all records, and do not survive browser restart', async t => {
  const sessions = [0, 1, 2, 3].map(index => record(`visit-${index}`, url, dayStart + index * hour, dayStart + (index + 1) * hour));
  const local = storageArea({ [recorderKey]: { ...emptyState(), epoch, sessions } });
  let now = dayStart + 4 * hour;
  t.mock.method(Date, 'now', () => now);
  const send = await connectWorker(t, local);

  const first = await send({ ...deleteMessage, sessionId: sessions[0].id });
  now = first.undoExpiresAt;
  assert.equal((await send(undo(first.undoToken))).undoUnavailable, true);

  const second = await send({ ...deleteMessage, sessionId: sessions[1].id });
  now -= 2_000;
  t.mock.timers.tick(10_000);
  assert.equal((await send(undo(second.undoToken))).undoUnavailable, true);

  const third = await send({ ...deleteMessage, sessionId: sessions[2].id });
  const restart = await connectWorker(t, local, storageArea());
  const afterRestart = await restart(undo(third.undoToken));
  assert.equal(afterRestart.undoUnavailable, true);
  assert.deepEqual(afterRestart.sessions, [sessions[3]]);

  const fourth = await restart({ ...deleteMessage, sessionId: sessions[3].id });
  await restart({ type: 'trace:clear-data' });
  const afterClear = await restart(undo(fourth.undoToken));
  assert.equal(afterClear.undoUnavailable, true);
  assert.deepEqual(afterClear.sessions, []);
});

test('undo refuses to overlap newly recorded activity after a backward clock change', () => {
  const original = record('original', url, dayStart, dayStart + hour);
  const current = record('later', otherUrl, dayStart + hour / 2, dayStart + 2 * hour);
  const state = { ...emptyState(), sessions: [current] };

  const result = restoreDeletedRecords(state, [original]);
  assert.equal(result.undoConflict, true);
  assert.equal(result.restoredCount, 0);
  assert.deepEqual(result.state, state);
});
