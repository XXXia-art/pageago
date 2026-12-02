# Local recorder

This is an unpacked Manifest V3 extension for Chrome / Edge 120 or newer. The build
places the local dashboard at `dashboard.html`; the toolbar action opens it.
Recording defaults to **off**. Only the dashboard's explicit Start action enables
it. That preference persists across browser restarts. Clearing data also pauses.

## What is measured

Only the active HTTP(S) tab in the focused, normal, non-incognito browser window
is eligible while the OS idle API reports active. A minimized window is excluded
even when a focus lookup still marks it as focused. Browser-internal pages, the
dashboard, extension pages, popup windows, and discarded tabs are excluded.
The idle threshold is 60 seconds. The preceding threshold window can therefore
be counted; this is estimated foreground browser time, **not attention, reading,
learning, or proof that a person interacted with the page**. A separate window
covering the page, OS focus-event delays, and browser scheduling can affect it.

The extension reads only current tab metadata (URL and title), focus and idle
state. It does not read page bodies, cookies, browser history, or form inputs.
Full URLs include query parameters and fragments, which may themselves contain
sensitive information. URL user/password components are removed. Site icons use
bundled images or the browser's local favicon cache. The extension pages load
packaged scripts and local or embedded images, with network connections disabled.
There are no content scripts, host permissions, external message interfaces,
analytics, or sync storage.

| Permission | Use |
| --- | --- |
| `tabs` | Read the current page URL and title when recording is enabled. |
| `storage` | Save records locally and remember the current browser session. |
| `idle` | Detect system inactivity and lock state. |
| `alarms` | Schedule periodic checkpoints. |
| `favicon` | Read cached site icons through the extension's local endpoint. |

## Checkpoints and recovery

An alarm runs approximately every 30 seconds; tab, window and idle events also
reconcile state. One serial queue commits sessions and the current cursor in a
single `chrome.storage.local` value. Tab activation uses the event's window ID,
tab ID and receipt time, so queued writes do not substitute a later active tab
for a short intermediate visit. Background tab updates do not redirect the
foreground cursor. If Chrome has not reported a committed URL yet, the tab
disappears, or a newer navigation changes its metadata before it can be read,
the uncertain interval is left unrecorded. Focus and idle boundaries follow the
events the browser delivers. Tab updates also verify window and idle state before
starting or continuing an interval. Each accrued interval is capped at 30 seconds.
Intervals with a gap above 45 seconds are discarded completely. Contiguous
intervals from the same visit are merged; gaps remain separate visits. The
conservative policy can undercount when alarms are delayed. It can overcount
within the bounded interval if a focus/idle transition is not delivered promptly.

`chrome.storage.session` identifies the browser session. Normal worker suspension
can continue from its saved cursor. Browser restart, crash, reload or extension
update invalidates that cursor, so downtime is never extended into a visit.
The final uncheckpointed portion can be lost. Backwards clock changes are clamped
to the latest recorded boundary to prevent overlapping intervals. Persisted
timestamps are UTC ISO instants; the dashboard presents them in local time.

The recorder pauses at an 8 MiB serialized data budget and returns `storage-full`;
it does not silently evict old records. The dashboard can export then clear.
When a write fails, the recorder clears the active timer and tries to save a
paused state with the last committed records. If that save succeeds, the pause
survives a browser restart. If it fails too, the recorder keeps the pause in
session storage and tries to save it again when the worker wakes. A browser
restart can restore the earlier recording setting if every attempt to save the
pause failed. A new visit starts at the next confirmed activity after resuming.
Browser extension removal deletes its local storage. There is no remote backup.

## Dashboard messages

The recorder accepts supported commands from `dashboard.html` in a top-level,
regular tab of the same extension origin. It restricts local storage to trusted
extension contexts before reading records. Responses use:

```js
{ schema: 'trace.v1', sessions: [{ id, url, title, host, start, end }],
  recording: true, status: 'recording' }
```

- `{type: 'trace:get'}`: checkpoint and read committed sessions.
- `{type: 'trace:set-recording', enabled: boolean}`: start or pause.
- `{type: 'trace:delete-records', date, url, sessionId?, expectedSessionIds?}`: remove activity for
  the exact recorded URL (including its query and fragment) on the local date
  `YYYY-MM-DD`. Pass a record ID to target one interval. Omit it to target
  every interval for the URL that day. Any portions outside that day are
  retained. A successful response includes `deletedCount`, the number of
  intervals affected. Zero means the scope matched no intervals. If recording
  is active, its checkpoint and the deletion are saved together. Browsing the
  page after deletion can create new activity.
  Bulk confirmations send a nonempty `expectedSessionIds` array. The worker
  compares it with the current set for that exact URL and local date after
  checkpointing. If the IDs differ, the response contains the latest committed
  sessions and `deletionConflict: true`. The user can review the changed
  selection before confirming again.
- `{type: 'trace:undo-delete', undoToken}`: restore the most recent deletion,
  using the `undoToken` and `undoExpiresAt` from its successful response.
  The worker keeps the clipped intervals in memory for 10 seconds. A newer
  deletion, clearing records, or restarting the worker invalidates that token.
  A successful undo includes `restoredCount`. An expired or superseded token
  returns `undoUnavailable: true`. If newer activity occupies the deleted
  time, the worker retains that activity and also returns `undoConflict: true`.
  The undo is serialized with recording, and restores the removed intervals
  without replacing remaining records. A restored portion of a cross-day
  interval may use a different ID from its retained neighboring portions.
- `{type: 'trace:clear-data'}`: clear records and pause; the UI confirms this.

Status is `paused`, `recording`, `idle`, `locked`, `unfocused`, `unsupported`,
`storage-full`, or `error`. A failure may additionally contain an `error` string.
No controls are exposed to arbitrary websites.

Recorder tests: `node --test tests/recorder.test.mjs tests/recorder-events.test.mjs tests/record-deletion.test.mjs tests/recorder-permissions.test.mjs tests/recorder-storage.test.mjs`
from the `trace-next` directory.

API references: [worker lifecycle](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle),
[alarms](https://developer.chrome.com/docs/extensions/reference/api/alarms),
[storage](https://developer.chrome.com/docs/extensions/reference/api/storage),
[message senders](https://developer.chrome.com/docs/extensions/reference/api/runtime#type-MessageSender),
[favicons](https://developer.chrome.com/docs/extensions/how-to/ui/favicons),
[idle](https://developer.chrome.com/docs/extensions/reference/api/idle),
[tabs](https://developer.chrome.com/docs/extensions/reference/api/tabs#event-onActivated),
[windows](https://developer.chrome.com/docs/extensions/reference/api/windows).
