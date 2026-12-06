// Review theme submissions on the deployed catalog worker.
// Reads PAGEAGO_THEME_ORIGIN and PAGEAGO_REVIEW_TOKEN; never stores or logs the token.
import { writeFileSync } from 'node:fs';

const [action = 'list', id, output, ...extra] = process.argv.slice(2);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const valid = action === 'list' ? id === undefined :
  uuid.test(id) && (action === 'inspect' ? !!output : ['approve', 'reject'].includes(action) && output === undefined);
if (!valid || extra.length) {
  console.error('Usage: node community/review-remote.mjs list | inspect <id> <new.json> | approve <id> | reject <id>');
  process.exit(2);
}

const origin = (process.env.PAGEAGO_THEME_ORIGIN || '').replace(/\/+$/, '');
const token = process.env.PAGEAGO_REVIEW_TOKEN || '';
if (!origin) {
  console.error('请先设置 PAGEAGO_THEME_ORIGIN（社区服务的 HTTPS origin）。');
  process.exit(1);
}
if (token.length < 32) {
  console.error('请先设置 PAGEAGO_REVIEW_TOKEN（与 Worker 中配置的密钥相同，至少 32 个字符）。');
  process.exit(1);
}
if (!/^https:\/\//.test(origin) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) {
  console.error('PAGEAGO_THEME_ORIGIN 必须是 HTTPS origin；本机调试可以用 http://127.0.0.1:端口。');
  process.exit(1);
}

let route = '/v1/review';
if (id) route += '/' + id;
const decision = action === 'approve' || action === 'reject';
if (decision) route += '/' + action;

let response;
try {
  response = await fetch(origin + route, {
    method: decision ? 'POST' : 'GET',
    headers: {Authorization: 'Bearer ' + token},
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    signal: AbortSignal.timeout(30000),
  });
} catch (error) {
  console.error('无法连接审核服务：' + (error.cause?.message || error.message));
  process.exit(1);
}

if (response.status === 401) {
  console.error('审核凭据无效，请核对 PAGEAGO_REVIEW_TOKEN。');
  process.exit(1);
}
if (!response.ok) {
  const detail = await response.json().catch(() => ({}));
  console.error(detail.error || `审核服务返回 ${response.status}。`);
  process.exit(1);
}

if (action === 'list') {
  const {submissions} = await response.json();
  if (!submissions?.length) console.log('没有待审核的投稿。');
  else console.table(submissions);
} else if (action === 'inspect') {
  const theme = await response.json();
  try {
    writeFileSync(output, JSON.stringify(theme, null, 2), {flag: 'wx'});
  } catch (error) {
    if (error.code === 'EEXIST') {
      console.error(`${output} 已存在，请换一个文件名，避免覆盖上次取出的投稿。`);
      process.exit(1);
    }
    throw error;
  }
  console.log(`${output} · ${theme.name} ${theme.version} by ${theme.author}`);
  console.log('在主题库的「投稿」中选这个文件即可预览实际效果。');
} else {
  const data = await response.json();
  console.log(data.id, data.status);
}
