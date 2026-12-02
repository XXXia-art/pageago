import { existsSync, writeFileSync } from 'node:fs';
import worker from './worker.mjs';
import { localDbPath, openLocalDb } from './local-db.mjs';

const [action = 'list', id, output, ...extra] = process.argv.slice(2);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const valid = action === 'list' ? id === undefined :
  uuid.test(id) && (action === 'inspect' ? !!output : ['approve', 'reject'].includes(action) && output === undefined);
if (!valid || extra.length) {
  console.error('Usage: node community/review-local.mjs list | inspect <id> <new.json> | approve <id> | reject <id>');
  process.exit(2);
}
if (!existsSync(localDbPath())) {
  console.error('找不到本机预览数据库。请先启动 community/dev.mjs 并使用持久化数据库。');
  process.exit(1);
}
const db = openLocalDb(localDbPath());
try {
  const token = crypto.randomUUID();
  let route = '/v1/review';
  if (id) route += '/' + id;
  const decision = action === 'approve' || action === 'reject';
  if (decision) route += '/' + action;
  // Invoke the same moderation code directly against the local SQLite file.
  // This command makes no network requests and has no production credentials.
  const response = await worker.fetch(new Request('http://localhost' + route, {
    method: decision ? 'POST' : 'GET', headers: {Authorization: 'Bearer ' + token},
  }), {DB: db, REVIEW_TOKEN: token});
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  if (action === 'list') console.table(data.submissions);
  else if (action === 'inspect') {
    writeFileSync(output, JSON.stringify(data, null, 2), {flag: 'wx'});
    console.log(output);
  } else console.log(data.id, data.status);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  db.close();
}
