// Checks the community registry (community/themes.json) and the theme package each entry points at.
// Run by CI on pull requests that touch the registry; run it locally before opening one.
//
//   node community/check-registry.mjs [--file community/themes.json] [--base https://raw.githubusercontent.com] [--offline]
//
// A package is checked with the same validator the extension runs when someone installs it.
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import '../src/theme-package.js';
import '../src/theme-archive.js';

const packages = globalThis.PageAgoThemePackage;
const archives = globalThis.PageAgoThemeArchive;
const DEFAULT_BASE = 'https://raw.githubusercontent.com';
const FIELDS = ['id', 'name', 'author', 'repo'];
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const owner = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const repoName = /^[A-Za-z0-9._-]{1,100}$/;
const LICENSES = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'COPYING'];

function validRepo(value) {
  if (typeof value !== 'string') return false;
  const [user, name, ...rest] = value.split('/');
  return !rest.length && owner.test(user || '') && repoName.test(name || '') && name !== '.' && name !== '..';
}

function label(value) {
  return typeof value === 'string' && value.trim() === value && value.length > 0 && value.length <= 60 &&
    !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value);
}

// Problems with the entry itself, found without any network access.
export function checkEntries(list) {
  const problems = [];
  if (!Array.isArray(list)) return [{id: '(file)', message: '清单必须是一个 JSON 数组。'}];
  const ids = new Map(), repos = new Map();
  list.forEach((item, index) => {
    const id = item && typeof item === 'object' && typeof item.id === 'string' ? item.id : `#${index + 1}`;
    const bad = message => problems.push({id, message});
    if (!item || typeof item !== 'object' || Array.isArray(item)) return bad('每条记录必须是一个对象。');
    for (const key of Object.keys(item)) if (!FIELDS.includes(key)) bad(`不支持的字段 "${key}"，只允许 ${FIELDS.join('、')}。`);
    for (const key of FIELDS) if (!(key in item)) bad(`缺少字段 "${key}"。`);
    if (typeof item.id === 'string' && (item.id.length > 48 || !slug.test(item.id))) bad('id 请使用小写字母、数字和连字符，最多 48 个字符。');
    if ('name' in item && !label(item.name)) bad('name 须为 1–60 个可显示字符，首尾不能有空格。');
    if ('author' in item && !label(item.author)) bad('author 须为 1–60 个可显示字符，首尾不能有空格。');
    if ('repo' in item && !validRepo(item.repo)) bad('repo 须写成 "用户名/仓库名"。');
    if (typeof item.id === 'string') {
      if (ids.has(item.id)) bad(`id "${item.id}" 与第 ${ids.get(item.id)} 条重复。`);
      else ids.set(item.id, index + 1);
    }
    if (typeof item.repo === 'string') {
      const key = item.repo.toLowerCase();
      if (repos.has(key)) bad(`仓库 "${item.repo}" 与第 ${repos.get(key)} 条重复。一个仓库只放一个主题。`);
      else repos.set(key, index + 1);
    }
  });
  return problems;
}

async function readLimited(response, limit) {
  if (Number(response.headers.get('Content-Length')) > limit) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  return bytes.length > limit ? null : bytes;
}

// Fetches and validates the theme an entry points at.
export async function checkPackage(entry, {base = DEFAULT_BASE, fetchImpl = fetch} = {}) {
  const problems = [];
  const root = `${base}/${entry.repo}/HEAD/`;
  const get = async name => fetchImpl(root + name, {redirect: 'error', signal: AbortSignal.timeout(20000)});
  let response;
  try {
    response = await get('theme.pageago-theme');
  } catch (error) {
    return [`无法读取 ${entry.repo}：${error.cause?.message || error.message}`];
  }
  if (!response.ok) {
    return [`仓库 ${entry.repo} 的默认分支根目录里没有 theme.pageago-theme（HTTP ${response.status}）。请确认仓库是公开的。`];
  }
  const bytes = await readLimited(response, archives.MAX_BYTES);
  if (!bytes) return [`theme.pageago-theme 超过 ${archives.MAX_BYTES / 1024} KiB 的上限。`];
  let theme;
  try {
    theme = packages.validate(await archives.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)));
  } catch (error) {
    return [`主题包未通过校验：${error.message || '格式错误。'}`];
  }
  if (theme.id !== entry.id) problems.push(`主题包里的 id 是 "${theme.id}"，与清单里的 "${entry.id}" 不一致。`);
  if (theme.name !== entry.name) problems.push(`主题包里的 name 是 "${theme.name}"，与清单里的 "${entry.name}" 不一致。`);
  if (theme.author !== entry.author) problems.push(`主题包里的 author 是 "${theme.author}"，与清单里的 "${entry.author}" 不一致。`);
  let licensed = false;
  for (const name of LICENSES) {
    try {
      const reply = await get(name);
      await reply.arrayBuffer();
      if (reply.ok) { licensed = true; break; }
    } catch { /* try the next name */ }
  }
  if (!licensed) problems.push(`仓库根目录需要一个许可证文件（${LICENSES.join(' / ')}），说明他人可以如何使用你的素材。`);
  return problems;
}

export async function checkRegistry(list, options = {}) {
  const problems = checkEntries(list);
  if (options.offline || !Array.isArray(list)) return problems;
  const broken = new Set(problems.map(problem => problem.id));
  for (const entry of list) {
    if (!entry || broken.has(entry.id)) continue;
    for (const message of await checkPackage(entry, options)) problems.push({id: entry.id, message});
  }
  return problems;
}

async function main(argv) {
  const option = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const file = option('--file') || fileURLToPath(new URL('./themes.json', import.meta.url));
  const base = (option('--base') || DEFAULT_BASE).replace(/\/+$/, '');
  let list;
  try {
    list = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    console.error(`无法读取 ${file}：${error.message}`);
    return 1;
  }
  const problems = await checkRegistry(list, {base, offline: argv.includes('--offline')});
  const ids = Array.isArray(list) ? list.map(item => item?.id) : [];
  for (const id of ids) {
    if (!problems.some(problem => problem.id === id)) console.log(`✓ ${id}`);
  }
  for (const {id, message} of problems) {
    console.error(`✗ ${id}：${message}`);
    if (process.env.GITHUB_ACTIONS) console.error(`::error file=community/themes.json,title=${id}::${message}`);
  }
  console.log(problems.length ? `\n${problems.length} 个问题，请修改后再提交。` : `\n清单共 ${ids.length} 条，全部通过。`);
  return problems.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2));
}
