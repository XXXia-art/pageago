import assert from 'node:assert/strict';

export const recorderKey = 'trace.recorder.v1';
const epochKey = 'trace.browser.epoch';
export const epoch = 'synthetic-browser';
let workerInstance = 0;

export function storageArea(records = {}) {
  const saved = structuredClone(records);
  return {
    async get(keys) {
      return Object.fromEntries([keys].flat().map(key => [key, structuredClone(saved[key])]));
    },
    async set(values) { Object.assign(saved, structuredClone(values)); },
    async remove(key) { delete saved[key]; },
    async setAccessLevel() {},
  };
}

function browserEvent() {
  let listener;
  return {
    addListener(callback) { listener = callback; },
    dispatch(...args) {
      assert.equal(typeof listener, 'function');
      return listener(...args);
    },
  };
}

export async function openWorker(t, local, browser, session = storageArea({ [epochKey]: epoch })) {
  const event = { addListener() {} };
  const id = 'fixture';
  const origin = `chrome-extension://${id}`;
  const getURL = path => new URL(path, `${origin}/`).href;
  const tabs = { onActivated: browserEvent(), onUpdated: browserEvent(), onRemoved: browserEvent(),
    onReplaced: browserEvent(), onAttached: browserEvent(), onDetached: browserEvent(), ...browser.tabs };
  const windows = { WINDOW_ID_NONE: -1, onFocusChanged: browserEvent(), onRemoved: browserEvent(), ...browser.windows };
  const idle = { onStateChanged: browserEvent(), setDetectionInterval() {}, queryState: async () => 'active', ...browser.idle };
  const alarms = { onAlarm: browserEvent(), get: async () => ({ name: 'trace.checkpoint' }) };
  const onMessage = browserEvent();
  globalThis.chrome = {
    storage: { local, session }, alarms, tabs, windows, idle,
    action: { onClicked: event, setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
    runtime: { id, getURL, onInstalled: browserEvent(), onStartup: browserEvent(), onMessage },
  };
  t.after(() => { delete globalThis.chrome; });
  await import(new URL(`../extension/worker.js?test=${++workerInstance}`, import.meta.url).href);
  const dashboardSender = { id, origin, url: getURL('dashboard.html'), frameId: 0, tab: { id: 1, incognito: false } };
  const dispatchMessage = (message, sender, reply) => onMessage.dispatch(message, sender, reply);
  const send = (message, tabId = dashboardSender.tab.id) => new Promise(resolve => {
    const sender = { ...dashboardSender, tab: { ...dashboardSender.tab, id: tabId } };
    assert.equal(dispatchMessage(message, sender, resolve), true);
  });
  return { send, dashboardSender, dispatchMessage, tabs, windows, idle, alarms };
}
