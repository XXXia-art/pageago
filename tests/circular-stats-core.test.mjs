import assert from 'node:assert/strict';
import '../src/circular-stats-core.js';

const {period, summarize} = globalThis.TraceCircularStatsCore;
const at = (date, time = '00:00:00') => +new Date(`${date}T${time}`);
const event = (id, start, end, url = 'https://example.com/page', title = id) => ({id, url, title, start, end});
const day = '2026-11-11', now = at('2026-12-01');

assert.equal(period(day, 'day').label, '2026年11月11日');
assert.deepEqual(period(day, 'day').days, [{key: day, start: at(day), end: at('2026-11-12')}]);
assert.equal(period('2026-01-01', 'week').startKey, '2025-12-29');
assert.equal(period('2026-01-01', 'week').endKey, '2026-01-05');
assert.equal(period('2026-01-04', 'week').days.length, 7);
assert.equal(period('2024-02-16', 'month').days.length, 29);
assert.equal(period('2025-02-16', 'month').days.length, 28);
assert.equal(period('2026-12-31', 'month').endKey, '2027-01-01');
assert.equal(period('2026-04-30', 'month').days.length, 30);
assert.equal(period('2026-07-01', 'month').days.length, 31);
for (const bad of ['2026-02-29', '2026-11-31', '2026-1-01', 'not-a-date']) assert.throws(() => period(bad, 'day'), RangeError);
assert.throws(() => period(day, 'year'), RangeError);

const empty = summarize([], day, 'day', {now});
assert.equal(empty.unionMs, 0);
assert.equal(empty.availableDays, 0);
assert.equal(empty.elapsedDays, 1);
assert.equal(empty.days[0].hasRecords, false);
assert.equal(empty.days[0].future, false);
assert.equal(summarize([], '2026-12-02', 'day', {now}).elapsedDays, 0);
assert.equal(summarize([], '2026-12-02', 'day', {now}).days[0].future, true);

const sessions = [
  event('one', at(day, '09:00:00'), at(day, '09:30:00')),
  event('overlap', at(day, '09:15:00'), at(day, '09:45:00'), 'https://example.com/other'),
  event('return', at(day, '10:00:00'), at(day, '10:15:00')),
  event('other-site', at(day, '09:20:00'), at(day, '09:40:00'), 'https://different.test/a'),
  event('cross-midnight', at('2026-11-10', '23:50:00'), at(day, '00:10:00')),
  event('cross-end', at(day, '23:55:00'), at('2026-11-12', '00:05:00')),
  event('outside', at('2026-11-12'), at('2026-11-12', '01:00:00'))
];
const original = structuredClone(sessions), stats = summarize(sessions, day, 'day', {now});
assert.equal(stats.records, 6);
assert.equal(stats.pages, 3);
assert.equal(stats.unionMs, 75 * 60000);
assert.equal(stats.sites[0].domain, 'example.com');
assert.equal(stats.sites[0].records, 5);
assert.equal(stats.sites[0].pages, 2);
assert.equal(stats.sites[0].unionMs, 75 * 60000);
assert.equal(stats.sites[1].unionMs, 20 * 60000);
assert.equal(stats.items[0].id, 'cross-midnight');
assert.equal(stats.items[0].a, at(day));
assert.equal(stats.items.at(-1).b, at('2026-11-12'));
assert.deepEqual(sessions, original, 'summarize never mutates imported records');
assert.equal(stats.days[0].unionMs, stats.unionMs);
assert.equal(stats.availableDays, 1);

const week = summarize(sessions, day, 'week', {now});
assert.equal(week.unionMs, 145 * 60000);
assert.equal(week.availableDays, 3);
assert.equal(week.elapsedDays, 7);
assert.equal(week.days.find(value => value.key === '2026-11-10').unionMs, 10 * 60000);
assert.equal(week.days.find(value => value.key === '2026-11-12').unionMs, 60 * 60000);
assert.equal(week.days.find(value => value.key === '2026-11-09').hasRecords, false);
assert.equal(week.days.reduce((total, value) => total + value.unionMs, 0), week.unionMs);

const current = summarize([
  event('open', at(day, '08:00:00'), at(day, '10:00:00')),
  event('future', at(day, '12:00:00'), at(day, '13:00:00'))
], day, 'week', {now: at(day, '09:00:00')});
assert.equal(current.records, 1);
assert.equal(current.unionMs, 60 * 60000);
assert.equal(current.elapsedDays, 3);
assert.equal(current.days.filter(value => value.future).length, 4);
assert.equal(current.items[0].b, at(day, '09:00:00'));
assert.equal(current.end, period(day, 'week').end, 'the period stays complete even when future data is clipped');

const merged = summarize([
  event('main', at(day, '10:00:00'), at(day, '10:20:00'), 'https://www.example.com/'),
  event('sub', at(day, '10:10:00'), at(day, '10:30:00'), 'https://docs.example.com/'),
  event('text', at(day, '11:00:00'), at(day, '11:01:00'), 'https://www.example.com/', '<img src=x onerror=alert(1)>')
], day, 'day', {now, siteIdentity: () => ({domain: 'example.com', name: 'Example'})});
assert.equal(merged.sites.length, 1);
assert.equal(merged.sites[0].unionMs, 31 * 60000);
assert.equal(merged.sites[0].name, 'Example');
assert.equal(merged.pages, 2);
assert.equal(merged.items.at(-1).title, '<img src=x onerror=alert(1)>', 'titles remain inert data');
assert.ok(merged.items.every(value => value.domain === 'example.com'));

const valid = event('valid', at(day, '12:00:00'), at(day, '12:15:00'), 'https://www.example.com/');
const resilient = summarize([
  null, {}, event('bad-time', 'invalid', at(day)), event('reverse', at(day, '01:00:00'), at(day)),
  event('bad-url', at(day), at(day, '01:00:00'), 'javascript:alert(1)'),
  event('credentials', at(day), at(day, '01:00:00'), 'https://secret:password@example.com/'), valid
], day, 'day', {now, siteIdentity: () => {throw Error('bad helper');}});
assert.equal(resilient.records, 1);
assert.equal(resilient.sites[0].domain, 'example.com');
assert.throws(() => summarize([], day, 'day', {now: NaN}), RangeError);

// Node supports changing TZ at runtime, including on Windows. Keep the
// original environment intact and run the same assertions without a subprocess.
const originalTZ = process.env.TZ;
try {
  process.env.TZ = 'America/New_York';
  const spring = period('2026-03-08', 'day');
  const fall = period('2026-11-01', 'day');
  assert.equal(spring.end - spring.start, 23 * 3600000);
  assert.equal(fall.end - fall.start, 25 * 3600000);
  assert.equal(period('2026-03-08', 'week').end - period('2026-03-08', 'week').start, 167 * 3600000);
  assert.equal(period('2026-11-01', 'week').end - period('2026-11-01', 'week').start, 169 * 3600000);
  const stats = summarize([{id:'dst',url:'https://example.com/',title:'DST',start:'2026-03-07T23:00:00-05:00',end:'2026-03-09T01:00:00-04:00'}], '2026-03-08', 'week', {now:Date.parse('2026-03-10T00:00:00-04:00')});
  assert.equal(stats.unionMs, 24 * 3600000);
  assert.equal(stats.days.find(d => d.key === '2026-03-08').unionMs, 23 * 3600000);
  assert.equal(stats.days.reduce((sum,d) => sum+d.unionMs,0), stats.unionMs);
} finally {
  if (originalTZ === undefined) delete process.env.TZ;
  else process.env.TZ = originalTZ;
}
console.log('PASS circular statistics: local day/week/month, union durations, clipping, grouping and DST.');
