import {
  candidateFrom, deleteRecords, deletionScope, emptyState, IDLE_SECONDS, isRecordableWindow,
  publicState, restoreDeletedRecords, restoreState, transition,
} from './recorder-core.mjs';

const KEY = 'trace.recorder.v1';
const EPOCH_KEY = 'trace.browser.epoch';
const SAVE_FAILURE_KEY = 'trace.recorder.save-failure';
const ALARM = 'trace.checkpoint';
const STORAGE_BUDGET = 8 * 1024 * 1024;
const UNDO_WINDOW_MS = 10_000;
const SAVE_ERROR = '本地保存失败，记录已暂停。请导出已有数据并检查浏览器存储。';
const UNSAVED_PAUSE_ERROR = '本地保存失败，记录已暂停。暂停状态未能保存，浏览器重启后可能恢复此前的记录设置。';
const COMMANDS = new Set(['trace:get', 'trace:set-recording', 'trace:clear-data', 'trace:delete-records', 'trace:undo-delete']);
let state;
let queue = Promise.resolve();
let lastError = '';
let saveFailureInSession = false;
let pendingUndo = null;
let undoTimer;
let browserRevision = 0;
let focusedWindowId;
let idleState;
const tabMetadataVersions = new Map();

function discardUndo() {
  clearTimeout(undoTimer);
  pendingUndo = null;
}

function rememberUndo(removed) {
  discardUndo();
  const undoToken = crypto.randomUUID();
  const undoExpiresAt = Date.now() + UNDO_WINDOW_MS;
  pendingUndo = { undoToken, undoExpiresAt, removed };
  undoTimer = setTimeout(discardUndo, UNDO_WINDOW_MS);
  return { undoToken, undoExpiresAt };
}

// All reads/transitions/writes share one queue, including dashboard commands.
function enqueue(task) {
  const result = queue.then(async () => { await initialize(); return task(); });
  queue = result.catch(() => {});
  return result;
}

async function initialize() {
  if (state) return;
  await chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  const [stored, session] = await Promise.all([
    chrome.storage.local.get(KEY), chrome.storage.session.get([EPOCH_KEY, SAVE_FAILURE_KEY]),
  ]);
  // session survives service-worker suspension, but is cleared on browser restart.
  // A different epoch invalidates the old cursor without extending its duration.
  const epoch = session[EPOCH_KEY] || crypto.randomUUID();
  await chrome.storage.session.set({ [EPOCH_KEY]: epoch });
  chrome.idle.setDetectionInterval(IDLE_SECONDS);
  if (!(await chrome.alarms.get(ALARM))) await chrome.alarms.create(ALARM, { periodInMinutes: 0.5 });
  state = restoreState(stored[KEY], epoch);
  saveFailureInSession = session[SAVE_FAILURE_KEY] === true;
  if (saveFailureInSession) await savePausedState();
  if (!state.recording && state.status === 'error') {
    lastError ||= SAVE_ERROR;
    await updateBadge();
  }
}

async function observe() {
  const idle = await chrome.idle.queryState(IDLE_SECONDS);
  if (idle !== 'active') return candidateFrom(null, null, idle);
  // getLastFocused can return an unfocused browser while another application is active.
  const window = await chrome.windows.getLastFocused({ populate: false });
  if (!isRecordableWindow(window)) return candidateFrom(window, null, idle);
  const [tab] = await chrome.tabs.query({ active: true, windowId: window.id });
  return candidateFrom(window, tab, idle);
}

// Read the named window and tab before the write queue can delay the lookup.
async function observeEventTab(windowId, context, readTab) {
  const { focus, idle: observedIdle } = context;
  const [window, idle] = await Promise.all([
    focus === windowId
      ? chrome.windows.get(windowId, { populate: false })
      : chrome.windows.getLastFocused({ populate: false }),
    observedIdle === 'idle' || observedIdle === 'locked' ? observedIdle : chrome.idle.queryState(IDLE_SECONDS),
  ]);
  // If initial focus or idle could only be read after that state changed, leave a gap.
  if ((focus === undefined && focusedWindowId !== undefined) ||
      (observedIdle === undefined && idleState !== undefined)) {
    return { candidate: null, status: 'unsupported' };
  }
  if (window?.focused && window.id !== windowId) return null;
  // A cached focus event identifies the window to read. Eligibility uses the queried state.
  if (idle !== 'active' || !isRecordableWindow(window)) {
    return candidateFrom(window, null, idle);
  }
  return candidateFrom(window, await readTab(), idle);
}

async function updateBadge() {
  await chrome.action.setBadgeText({ text: state.recording ? 'ON' : '' }).catch(() => {});
  await chrome.action.setBadgeBackgroundColor({ color: '#276750' }).catch(() => {});
}

async function clearSessionSaveFailure() {
  if (!saveFailureInSession) return;
  try {
    await chrome.storage.session.remove(SAVE_FAILURE_KEY);
    saveFailureInSession = false;
  } catch { /* Keep the pause on worker wake if the marker cannot be cleared. */ }
}

async function savePausedState() {
  // Reuse only the last committed sessions. Discard any uncommitted interval or mutation.
  state = { ...state, cursor: null, recording: false, status: 'error' };
  lastError = SAVE_ERROR;
  try {
    await chrome.storage.local.set({ [KEY]: state });
  } catch {
    lastError = UNSAVED_PAUSE_ERROR;
    if (!saveFailureInSession) {
      try {
        await chrome.storage.session.set({ [SAVE_FAILURE_KEY]: true });
        saveFailureInSession = true;
      } catch { /* The in-memory pause still applies. */ }
    }
    return;
  }
  await clearSessionSaveFailure();
}

async function commit(next) {
  next.epoch = state.epoch;
  if (new TextEncoder().encode(JSON.stringify(next)).length > STORAGE_BUDGET) {
    // Never silently delete history to make room. Pause and expose the reason.
    next = { ...state, cursor: null, recording: false, status: 'storage-full' };
  }
  try {
    await chrome.storage.local.set({ [KEY]: next });
  } catch (error) {
    await savePausedState();
    await updateBadge();
    throw error;
  }
  state = next;
  lastError = !state.recording && state.status === 'error' ? SAVE_ERROR : '';
  await clearSessionSaveFailure();
  await updateBadge();
  return publicState(state);
}

async function checkpoint(options) {
  if (!state.recording && options.recording === undefined) return state;
  const at = options.at ?? Date.now();
  let observation;
  try {
    if (!(options.recording ?? state.recording)) observation = { candidate: null, status: 'paused' };
    else if (options.observeBoundary) observation = await options.observeBoundary();
    else {
      const revision = options.revision ?? browserRevision;
      if (revision === browserRevision) observation = await observe();
      if (revision !== browserRevision) {
        // A live query can see a later tab before its queued boundary is applied.
        const current = state.cursor?.candidate;
        if (current && options.closesVisit?.(current)) observation = { candidate: null, status: 'unsupported' };
        else if (options.command) {
          observation = { candidate: current ?? null, status: state.recording ? state.status : 'unsupported' };
        } else return state;
      }
    }
  } catch {
    // A failed browser query breaks continuity instead of keeping a stale tab alive.
    observation = { candidate: null, status: 'error' };
  }
  return observation ? transition(state, observation, at, options) : state;
}

async function reconcile(options = {}) {
  const next = await checkpoint(options);
  return next === state ? publicState(state) : commit(next);
}

function schedule(readObservation, closesVisit) {
  const at = Date.now();
  const revision = browserRevision;
  const context = { revision, focus: focusedWindowId, idle: idleState };
  let observeBoundary;
  if (readObservation) {
    observeBoundary = () => readObservation(context);
    // Only prefetch browser metadata when recording is already known to be enabled.
    if (state?.recording) {
      const pending = observeBoundary().catch(() => ({ candidate: null, status: 'error' }));
      observeBoundary = () => pending;
    }
  }
  return enqueue(() => reconcile({ at, revision, observeBoundary, closesVisit }))
    .catch(() => { lastError ||= '无法读取浏览器状态，等待重试。'; });
}

function scheduleChange(closesVisit) {
  browserRevision += 1;
  return schedule(undefined, closesVisit);
}

function scheduleTab(windowId, readTab) {
  if (focusedWindowId !== undefined && focusedWindowId !== windowId) return;
  browserRevision += 1;
  schedule(context => observeEventTab(windowId, context, readTab));
}

function tabLeaves(tabId) {
  // Keep invalidating pending lookups for this ID until the removal reaches the queue.
  const changed = Symbol();
  tabMetadataVersions.set(tabId, changed);
  scheduleChange(candidate => candidate.key.split(':', 2)[1] === String(tabId)).then(() => {
    if (tabMetadataVersions.get(tabId) === changed) tabMetadataVersions.delete(tabId);
  });
}

// Register synchronously so a dormant worker can receive each event.
chrome.alarms.onAlarm.addListener(alarm => { if (alarm.name === ALARM) schedule(); });
chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
  const metadataVersion = tabMetadataVersions.get(tabId);
  scheduleTab(windowId, async () => {
    // onActivated identifies the active tab at receipt, not when tabs.get finishes.
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    return tab?.id === tabId && metadataVersion === tabMetadataVersions.get(tabId)
      ? { ...tab, active: true } : null;
  });
});
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  // A navigation or discard can change eligibility before an activation lookup returns.
  if ('url' in change || 'discarded' in change) {
    tabMetadataVersions.set(tabId, Symbol());
  }
  if (tab.active && ('url' in change || 'title' in change || 'discarded' in change || change.status === 'complete')) {
    scheduleTab(tab.windowId, () => tab);
  }
});
chrome.tabs.onRemoved.addListener(tabLeaves);
chrome.tabs.onReplaced.addListener((_addedId, removedId) => tabLeaves(removedId));
chrome.tabs.onAttached.addListener(() => scheduleChange());
chrome.tabs.onDetached.addListener(tabLeaves);
chrome.windows.onFocusChanged.addListener(windowId => {
  focusedWindowId = windowId;
  browserRevision += 1;
  schedule(async context => {
    if (windowId === chrome.windows.WINDOW_ID_NONE) return { candidate: null, status: 'unfocused' };
    const observation = await observeEventTab(windowId, context, async () => {
      const [tab] = await chrome.tabs.query({ active: true, windowId });
      return tab;
    });
    // The focus event did not name a tab, so a superseded lookup cannot be backdated.
    return context.revision === browserRevision ? observation : { candidate: null, status: 'unsupported' };
  });
});
chrome.windows.onRemoved.addListener(windowId => {
  if (focusedWindowId === windowId) focusedWindowId = undefined;
  scheduleChange(candidate => candidate.key.startsWith(`${windowId}:`));
});
chrome.idle.onStateChanged.addListener(status => {
  idleState = status;
  if (status === 'active') scheduleChange();
  else {
    browserRevision += 1;
    schedule(async () => ({ candidate: null, status }));
  }
});
chrome.runtime.onInstalled.addListener(() => schedule());
chrome.runtime.onStartup.addListener(() => {
  const options = { at: Date.now(), revision: browserRevision, reset: true };
  enqueue(() => reconcile(options)).catch(() => {});
});

chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') });
});

function isDashboardSender(sender) {
  const extensionOrigin = chrome.runtime.getURL('').replace(/\/$/, '');
  return sender.id === chrome.runtime.id &&
    sender.origin === extensionOrigin &&
    sender.frameId === 0 &&
    Number.isInteger(sender.tab?.id) && sender.tab.id >= 0 &&
    sender.tab.incognito !== true &&
    sender.url?.split(/[?#]/, 1)[0] === chrome.runtime.getURL('dashboard.html');
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!isDashboardSender(sender) || !COMMANDS.has(message?.type)) return false;
  const options = { at: Date.now(), revision: browserRevision, command: true };
  enqueue(async () => {
    if (message.type === 'trace:clear-data') {
      const result = await commit(emptyState());
      discardUndo();
      return result;
    }
    if (message.type === 'trace:set-recording') {
      if (typeof message.enabled !== 'boolean') throw new TypeError('enabled must be boolean');
      return reconcile({ ...options, recording: message.enabled });
    }
    if (message.type === 'trace:delete-records') {
      const scope = deletionScope(message);
      const current = await checkpoint(options);
      const deletion = deleteRecords(current, scope);
      if (deletion.deletionConflict) {
        // Return the latest recorded scope for a new confirmation.
        const result = current === state ? publicState(state) : await commit(current);
        return { ...result, deletionConflict: true };
      }
      if (!deletion.deletedCount) return { ...publicState(state), deletedCount: 0 };
      const result = await commit(deletion.state);
      // At the storage limit commit can retain the old sessions and pause.
      if (result.sessions !== deletion.state.sessions) {
        return { ...result, error: '本地存储空间不足，未能删除所选记录。' };
      }
      return { ...result, deletedCount: deletion.deletedCount, ...rememberUndo(deletion.removed) };
    }
    if (message.type === 'trace:undo-delete') {
      if (typeof message.undoToken !== 'string' || !message.undoToken.trim()) {
        throw new TypeError('Expected an undo token');
      }
      if (pendingUndo && Date.now() >= pendingUndo.undoExpiresAt) discardUndo();
      const undo = pendingUndo;
      if (undo?.undoToken !== message.undoToken) return { ...publicState(state), undoUnavailable: true };

      const current = await checkpoint(options);
      const restoration = restoreDeletedRecords(current, undo.removed);
      if (restoration.undoConflict) {
        const result = current === state ? publicState(state) : await commit(current);
        discardUndo();
        return { ...result, undoUnavailable: true, undoConflict: true };
      }
      const result = await commit(restoration.state);
      if (result.sessions !== restoration.state.sessions) {
        return { ...result, error: '本地存储空间不足，未能撤销删除。' };
      }
      discardUndo();
      return { ...result, restoredCount: restoration.restoredCount };
    }
    if (lastError) return { ...publicState(state), status: 'error', error: lastError };
    return reconcile(options);
  }).then(sendResponse).catch(() => {
    sendResponse({ ...publicState(state || emptyState()), status: 'error', error: lastError || '本地操作失败，请重试。' });
  });
  return true;
});
