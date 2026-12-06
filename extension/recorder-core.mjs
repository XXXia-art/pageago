// Pure timing logic. Every stored interval has a confirmed, bounded end.
export const MAX_SEGMENT_MS = 30_000;
export const MAX_GAP_MS = 45_000;
export const IDLE_SECONDS = 60;

export function emptyState() {
  return { version: 1, recording: false, status: 'paused', sessions: [], cursor: null };
}

export function restoreState(saved, epoch) {
  const loaded = saved?.version === 1 && Array.isArray(saved.sessions) ? saved : emptyState();
  return { ...loaded, cursor: loaded.epoch === epoch ? loaded.cursor : null, epoch };
}

export function isRecordableWindow(window) {
  return window?.focused === true && window.type === 'normal' && !window.incognito && window.state !== 'minimized';
}

export function candidateFrom(window, tab, idleState = 'active') {
  if (idleState !== 'active') return { candidate: null, status: idleState === 'locked' ? 'locked' : 'idle' };
  if (!isRecordableWindow(window)) return { candidate: null, status: 'unfocused' };
  if (!tab || !tab.active || tab.incognito || tab.windowId !== window.id || tab.discarded) {
    return { candidate: null, status: 'unsupported' };
  }
  let parsed;
  try { parsed = new URL(tab.url); } catch { return { candidate: null, status: 'unsupported' }; }
  if (!['http:', 'https:'].includes(parsed.protocol)) return { candidate: null, status: 'unsupported' };
  // URLs can contain credentials; never persist those.
  parsed.username = '';
  parsed.password = '';
  const url = parsed.href;
  return {
    candidate: { key: `${window.id}:${tab.id}:${url}`, url, title: String(tab.title || parsed.hostname).slice(0, 1024), host: parsed.hostname },
    status: 'recording',
  };
}

export function transition(state, observation, now, options = {}) {
  const recording = options.recording ?? state.recording;
  const sessions = state.sessions.slice();
  const previous = state.cursor;
  const lastEnd = sessions.length ? Date.parse(sessions.at(-1).end) : 0;
  // A backwards system clock must never create overlapping or negative intervals.
  const time = Math.max(now, lastEnd || 0, previous?.at || 0);
  let contiguous = false;
  if (state.recording && previous && !options.reset) {
    const elapsed = time - previous.at;
    // After sleep or a long scheduling gap we cannot establish activity. Drop it.
    if (elapsed > 0 && elapsed <= MAX_GAP_MS) {
      const end = Math.min(time, previous.at + MAX_SEGMENT_MS);
      const start = Math.max(previous.at, lastEnd || 0);
      if (end > start) {
        const last = sessions.at(-1);
        const endISO = new Date(end).toISOString();
        if (last?.id === previous.id && Date.parse(last.end) === start) {
          sessions[sessions.length - 1] = { ...last, end: endISO, title: previous.candidate.title };
        } else {
          sessions.push({ id: previous.id, url: previous.candidate.url, title: previous.candidate.title,
            host: previous.candidate.host, start: new Date(start).toISOString(), end: endISO });
        }
      }
      contiguous = end === time;
    } else if (elapsed === 0) {
      contiguous = true;
    }
  }
  const candidate = recording ? observation.candidate : null;
  const sameVisit = !options.reset && contiguous && previous?.candidate.key === candidate?.key;
  const cursor = candidate ? { candidate, at: time, id: sameVisit ? previous.id : (options.makeId || (() => crypto.randomUUID()))() } : null;
  return { version: 1, recording, status: recording ? observation.status : 'paused', sessions, cursor };
}

export function deletionScope({ date, url, sessionId, expectedSessionIds }) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new TypeError('Expected a local calendar date');
  }
  const start = new Date(`${date}T00:00:00`);
  const [year, month, day] = date.split('-').map(Number);
  if (start.getFullYear() !== year || start.getMonth() + 1 !== month || start.getDate() !== day) {
    throw new TypeError('Expected a valid local calendar date');
  }
  const end = new Date(start);
  // Advance to the next local midnight, including 23- and 25-hour days.
  end.setHours(24, 0, 0, 0);

  if (typeof url !== 'string') throw new TypeError('Expected a page URL');
  const page = new URL(url);
  if (!['http:', 'https:'].includes(page.protocol) || page.username || page.password) {
    throw new TypeError('Expected an HTTP(S) page URL without credentials');
  }
  if (sessionId !== undefined && (typeof sessionId !== 'string' || !sessionId.trim())) {
    throw new TypeError('Expected a record ID');
  }
  let expectedIds;
  if (expectedSessionIds !== undefined) {
    if (sessionId !== undefined || !Array.isArray(expectedSessionIds) || !expectedSessionIds.length ||
        expectedSessionIds.some(id => typeof id !== 'string' || !id.trim())) {
      throw new TypeError('Expected a nonempty list of record IDs for page-day deletion');
    }
    expectedIds = new Set(expectedSessionIds);
    if (expectedIds.size !== expectedSessionIds.length) throw new TypeError('Duplicate record IDs');
  }
  return { start: start.getTime(), end: end.getTime(), url: page.href, sessionId, expectedIds };
}

export function deleteRecords(state, { start, end, url, sessionId, expectedIds }) {
  const sessions = [];
  const removed = [];
  let cursor = state.cursor;
  for (const session of state.sessions) {
    if (session.url !== url || (sessionId !== undefined && session.id !== sessionId)) {
      sessions.push(session);
      continue;
    }
    const sessionStart = Date.parse(session.start);
    const sessionEnd = Date.parse(session.end);
    if (sessionEnd <= start || sessionStart >= end) {
      sessions.push(session);
      continue;
    }
    if (expectedIds && !expectedIds.has(session.id)) {
      return { state, deletedCount: 0, deletionConflict: true };
    }
    removed.push({
      ...session, start: new Date(Math.max(start, sessionStart)).toISOString(),
      end: new Date(Math.min(end, sessionEnd)).toISOString(),
    });
    if (sessionStart < start) {
      sessions.push({ ...session, end: new Date(start).toISOString() });
    }
    let tailId;
    if (sessionEnd > end) {
      tailId = sessionStart < start ? crypto.randomUUID() : session.id;
      sessions.push({
        ...session,
        id: tailId,
        start: new Date(end).toISOString(),
      });
    }
    if (cursor?.id === session.id) {
      // Only a surviving tail that meets the cursor can continue the old visit.
      const id = tailId && sessionEnd === cursor.at ? tailId : crypto.randomUUID();
      cursor = { ...cursor, id };
    }
  }
  if (expectedIds && removed.length !== expectedIds.size) {
    return { state, deletedCount: 0, deletionConflict: true };
  }
  if (!removed.length) return { state, deletedCount: 0 };
  return { state: { ...state, sessions, cursor }, deletedCount: removed.length, removed };
}

export function restoreDeletedRecords(state, removed) {
  const usedIds = new Set(state.sessions.map(session => session.id));
  if (state.cursor) usedIds.add(state.cursor.id);
  const restored = removed.map(session => {
    // A portion outside the selected day may still own the original ID.
    const id = usedIds.has(session.id) ? crypto.randomUUID() : session.id;
    usedIds.add(id);
    return { ...session, id };
  });
  const sessions = [...state.sessions, ...restored]
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  for (let i = 1; i < sessions.length; i++) {
    if (Date.parse(sessions[i].start) < Date.parse(sessions[i - 1].end)) {
      // A backwards clock may let later activity occupy a deleted interval.
      return { state, restoredCount: 0, undoConflict: true };
    }
  }
  return { state: { ...state, sessions }, restoredCount: restored.length };
}

export function publicState(state) {
  return { schema: 'trace.v1', sessions: state.sessions, recording: state.recording, status: state.status };
}
