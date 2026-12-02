import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { emptyState } from '../extension/recorder-core.mjs';
import { epoch, openWorker, recorderKey, storageArea } from './worker-fixture.mjs';

const sampleVisit = {
  id: 'synthetic-visit',
  url: 'https://example.test/fixture',
  host: 'example.test',
  title: 'Synthetic visit',
  start: '2026-11-18T10:00:00.000Z',
  end: '2026-11-18T10:00:01.000Z',
};
const readCommand = { type: 'trace:get' };
const clearCommand = { type: 'trace:clear-data' };

test('the top-level dashboard can read saved records with or without a query and fragment', async t => {
  const local = storageArea({
    [recorderKey]: { ...emptyState(), epoch, sessions: [sampleVisit] },
  });
  const restrictAccess = t.mock.method(local, 'setAccessLevel');
  const get = local.get;
  t.mock.method(local, 'get', async key => {
    assert.deepEqual(restrictAccess.mock.calls[0]?.arguments, [{ accessLevel: 'TRUSTED_CONTEXTS' }]);
    return get(key);
  });
  const { send, dashboardSender, dispatchMessage } = await openWorker(t, local, {});
  const expected = { schema: 'trace.v1', recording: false, status: 'paused', sessions: [sampleVisit] };

  assert.deepEqual(await send(readCommand), expected);
  const withViewState = { ...dashboardSender, url: `${dashboardSender.url}?view=day#timeline` };
  const response = await new Promise(resolve => {
    assert.equal(dispatchMessage(readCommand, withViewState, resolve), true);
  });
  assert.deepEqual(response, expected);
});

test('sender checks reject commands without opening storage or querying browser metadata', async t => {
  const local = storageArea({
    [recorderKey]: { ...emptyState(), epoch, sessions: [sampleVisit] },
  });
  const worker = await openWorker(t, local, { tabs: { async query() { return []; } } });
  const { dashboardSender, dispatchMessage, idle, tabs } = worker;
  const checkActivity = [
    t.mock.method(local, 'get'),
    t.mock.method(local, 'set'),
    t.mock.method(local, 'setAccessLevel'),
    t.mock.method(tabs, 'query'),
    t.mock.method(idle, 'queryState'),
  ];
  const reply = t.mock.fn();
  const rejectedSenders = [
    ['website', { id: undefined, origin: 'https://example.test', url: 'https://example.test/fixture' }],
    ['different extension', { id: 'another-extension' }],
    ['opaque origin', { origin: 'null' }],
    ['unspecified origin', { origin: undefined }],
    ['other extension page', { url: `${dashboardSender.origin}/other.html` }],
    ['child frame', { frameId: 1 }],
    ['non-tab context', { tab: undefined, frameId: undefined }],
    ['invalid tab', { tab: { id: -1 } }],
    ['incognito tab', { tab: { id: 1, incognito: true } }],
  ];
  for (const [label, fields] of rejectedSenders) {
    const sender = { ...dashboardSender, ...fields };
    assert.equal(dispatchMessage(readCommand, sender, reply), false, `${label} cannot read`);
    assert.equal(dispatchMessage(clearCommand, sender, reply), false, `${label} cannot clear`);
  }
  assert.equal(dispatchMessage({ type: 'trace:unknown' }, dashboardSender, reply), false);
  assert.equal(dispatchMessage(null, dashboardSender, reply), false);
  await setImmediate();

  assert.equal(reply.mock.callCount(), 0);
  for (const method of checkActivity) assert.equal(method.mock.callCount(), 0);
});

test('the extension manifest grants the recorder capabilities and restricts resource loading', () => {
  const manifest = JSON.parse(readFileSync(new URL('../extension/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual([...manifest.permissions].sort(), ['alarms', 'favicon', 'idle', 'storage', 'tabs']);
  assert.equal(manifest.incognito, 'not_allowed');
  for (const key of ['host_permissions', 'optional_host_permissions', 'optional_permissions', 'content_scripts',
    'externally_connectable', 'web_accessible_resources']) {
    assert.equal(Object.hasOwn(manifest, key), false, key);
  }

  const policy = new Map(manifest.content_security_policy.extension_pages.split(';')
    .map(directive => directive.trim()).filter(Boolean)
    .map(directive => {
      const [name, ...sources] = directive.split(/\s+/);
      return [name, sources.sort()];
    }));
  for (const directive of ['default-src', 'connect-src', 'object-src', 'base-uri', 'form-action', 'frame-ancestors']) {
    assert.deepEqual(policy.get(directive), ["'none'"], directive);
  }
  assert.deepEqual(policy.get('script-src'), ["'self'"]);
  assert.deepEqual(policy.get('img-src'), ["'self'", 'data:']);
  assert.deepEqual(policy.get('style-src'), ["'self'", "'unsafe-inline'"]);
});
