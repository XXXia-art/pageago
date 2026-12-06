import assert from 'node:assert/strict';
import '../src/activity-heatmap-core.js';

const {summarize} = globalThis.TraceActivityHeatmapCore;
const HOUR = 3600000, MINUTE = 60000;
const at = (date, time = '00:00:00') => +new Date(`${date}T${time}`);
const event = (id, start, end, url = 'https://example.com/page') => ({id, url, title: id, start, end});
const now = at('2027-01-02');
const empty = summarize([], 2026, {now});
assert.equal(empty.days.length, 365);
assert.equal(empty.weeks.length, 53);
assert.equal(empty.days[0].key, '2026-01-01');
assert.equal(empty.days.at(-1).key, '2026-12-31');
assert.equal(empty.weeks[0].startKey, '2025-12-29');
assert.equal(empty.weeks[0].endKey, '2026-01-05');
assert.deepEqual(empty.weeks[0].days, ['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04']);
assert.equal(empty.weeks.at(-1).endKey, '2027-01-04');
assert.ok(empty.weeks.every(week => new Date(week.start).getDay() === 1));
assert.ok(empty.days.every(day => !day.hasRecords && day.unionMs === 0 && day.level === 0));
assert.equal(empty.availableDays, 0);
assert.equal(empty.elapsedDays, 365);
assert.equal(empty.records, 0);
assert.equal(summarize([], 2024, {now}).days.length, 366);
assert.ok(summarize([], '2024', {now}).days.some(day => day.key === '2024-02-29'));
assert.equal(summarize([], 2025, {now}).days.some(day => day.key === '2025-02-29'), false);
for (const year of [0, -1, 10000, 2026.5, NaN, '2026-01', {}, null]) assert.throws(() => summarize([], year), RangeError);
assert.throws(() => summarize([], 2026, {now: NaN}), RangeError);

const sessions = [
  event('cross-year-start', at('2025-12-31', '23:50:00'), at('2026-01-01', '00:10:00')),
  event('one', at('2026-11-02', '09:00:00'), at('2026-11-02', '10:00:00')),
  event('overlap', at('2026-11-02', '09:30:00'), at('2026-11-02', '10:30:00'), 'https://example.com/other'),
  event('midnight', at('2026-11-02', '23:50:00'), at('2026-11-03', '00:10:00')),
  event('week-boundary', at('2026-11-08', '23:50:00'), at('2026-11-09', '00:10:00')),
  event('cross-year-end', at('2026-12-31', '23:50:00'), at('2027-01-01', '00:10:00')),
  event('outside', at('2027-01-01', '01:00:00'), at('2027-01-01', '03:00:00'))
];
const original = structuredClone(sessions), stats = summarize(sessions, 2026, {now});
assert.deepEqual(sessions, original, 'aggregation does not mutate imported records');
assert.equal(stats.unionMs, 150 * MINUTE);
assert.equal(stats.records, 6, 'year counts intervals once, including intervals crossing boundaries');
assert.equal(stats.pages, 2, 'repeat visits do not add unique URLs');
assert.equal(stats.availableDays, 6);
const day = key => stats.days.find(day => day.key === key);
assert.equal(day('2026-01-01').unionMs, 10 * MINUTE);
assert.equal(day('2026-12-31').unionMs, 10 * MINUTE);
assert.equal(day('2026-11-02').unionMs, 100 * MINUTE);
assert.equal(day('2026-11-02').records, 3);
assert.equal(day('2026-11-03').unionMs, 10 * MINUTE);
assert.equal(day('2026-11-03').records, 1);
const week = stats.weeks.find(week => week.startKey === '2026-11-02');
assert.equal(week.unionMs, 120 * MINUTE);
assert.equal(week.records, 4, 'one interval spanning midnight is counted once per week');
assert.equal(week.pages, 2);
assert.equal(week.availableDays, 3);
assert.equal(stats.weeks.find(week => week.startKey === '2026-11-09').records, 1);
assert.equal(stats.days.reduce((sum, day) => sum + day.unionMs, 0), stats.unionMs);
assert.equal(stats.weeks.reduce((sum, week) => sum + week.unionMs, 0), stats.unionMs);

const current = summarize([
  event('open', at('2026-11-11', '08:00:00'), at('2026-11-11', '12:00:00')),
  event('later', at('2026-11-11', '12:00:00'), at('2026-11-11', '13:00:00')),
  event('future-day', at('2026-11-12'), at('2026-11-12', '01:00:00'))
], 2026, {now: at('2026-11-11', '09:00:00')});
assert.equal(current.unionMs, HOUR);
assert.equal(current.records, 1);
assert.equal(current.availableDays, 1);
assert.equal(current.days.find(day => day.key === '2026-11-11').future, false);
assert.equal(current.days.find(day => day.key === '2026-11-12').future, true);
assert.equal(current.days.find(day => day.key === '2026-11-12').hasRecords, false);
assert.equal(current.elapsedDays, 315);
assert.equal(current.weeks.find(week => week.startKey === '2026-11-09').elapsedDays, 3);
assert.equal(current.weeks.find(week => week.startKey === '2026-11-16').future, true);

for (const [minutes, expected] of [[0, 0], [1 / 60000, 1], [29, 1], [30, 2], [119, 2], [120, 3], [239, 3], [240, 4]]) {
  const row = summarize(minutes ? [event('level', at('2026-06-08'), at('2026-06-08') + minutes * MINUTE)] : [], 2026, {now});
  assert.equal(row.days.find(day => day.key === '2026-06-08').level, expected, `daily duration level at ${minutes} minutes`);
}
for (const [hours, expected] of [[0, 0], [.5, 1], [3.49, 1], [3.5, 2], [13.99, 2], [14, 3], [27.99, 3], [28, 4]]) {
  const row = summarize(hours ? [event('weekly-level', at('2026-06-08'), at('2026-06-08') + hours * HOUR)] : [], 2026, {now});
  assert.equal(row.weeks.find(week => week.startKey === '2026-06-08').level, expected, `weekly duration level at ${hours} hours`);
}
const sanitized = summarize([
  null, {}, event('bad-time', 'bad', at('2026-01-01')), event('reverse', at('2026-01-02'), at('2026-01-01')),
  event('javascript', at('2026-01-01'), at('2026-01-02'), 'javascript:alert(1)'),
  event('credentials', at('2026-06-01', '08:00:00'), at('2026-06-01', '08:10:00'), 'https://private:secret@example.com/page'),
  event('clean', at('2026-06-01', '08:20:00'), at('2026-06-01', '08:30:00'))
], 2026, {now});
assert.equal(sanitized.records, 2);
assert.equal(sanitized.pages, 1, 'credentials are removed before URL deduplication');
assert.equal(sanitized.unionMs, 20 * MINUTE);
assert.equal(summarize(null, 2026, {now}).records, 0);

// Run the DST assertions without requiring child-process permissions, then
// restore the environment for any other checks sharing this process.
const originalTZ = process.env.TZ;
try {
  process.env.TZ = 'America/New_York';
  const stats = summarize([
    {id:'spring', url:'https://example.com/', start:'2026-03-08T00:00:00-05:00', end:'2026-03-09T00:00:00-04:00'},
    {id:'fall', url:'https://example.com/', start:'2026-11-01T00:00:00-04:00', end:'2026-11-02T00:00:00-05:00'}
  ], 2026, {now:Date.parse('2027-01-02T00:00:00-05:00')});
  const spring = stats.days.find(day => day.key === '2026-03-08'), fall = stats.days.find(day => day.key === '2026-11-01');
  assert.equal(spring.end-spring.start,23*3600000);
  assert.equal(spring.unionMs,23*3600000);
  assert.equal(fall.end-fall.start,25*3600000);
  assert.equal(fall.unionMs,25*3600000);
  assert.equal(stats.unionMs,48*3600000);
  assert.equal(stats.weeks.find(week => week.startKey==='2026-03-02').end-stats.weeks.find(week => week.startKey==='2026-03-02').start,167*3600000);
  assert.equal(stats.weeks.find(week => week.startKey==='2026-10-26').end-stats.weeks.find(week => week.startKey==='2026-10-26').start,169*3600000);
  assert.equal(stats.records,2);
} finally {
  if (originalTZ === undefined) delete process.env.TZ;
  else process.env.TZ = originalTZ;
}
console.log('PASS activity heatmap: daily/weekly union, local calendar, missing dates, thresholds, boundaries and DST.');
