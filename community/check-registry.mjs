// Checks the community registry (community/themes.json) and every stage folder under community/stages/<id>/.
// Run by CI on pull requests that touch the registry or community/stages/; run it locally before opening one.
//
//   node community/check-registry.mjs [--file community/themes.json] [--stages-dir community/stages]
//
// Every stage manifest is checked with the same validator the extension runs when someone installs it,
// and stage.html is scanned to enforce strict offline sandboxing (default-src 'none'; connect-src 'none').
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import '../src/theme-package.js';

const packages = globalThis.PageAgoThemePackage;
const DEFAULT_STAGES_DIR = fileURLToPath(new URL('./stages', import.meta.url));
const FIELDS = ['id', 'name', 'author'];
const MAX_STAGE_BYTES = 5 * 1024 * 1024;
const STAGE_EXTENSIONS = new Set([
  '.json', '.html', '.js', '.mjs', '.css', '.png', '.jpg', '.jpeg', '.webp', '.svg',
  '.glb', '.gltf', '.bin', '.obj', '.wav', '.glsl', '.vert', '.frag', '.woff2', '.md', '.txt',
]);
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LICENSES = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'COPYING'];

function label(value) {
  return typeof value === 'string' && value.trim() === value && value.length > 0 && value.length <= 60 &&
    !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value);
}

export function checkEntries(list) {
  const problems = [];
  if (!Array.isArray(list)) return [{id: '(file)', message: '清单必须是一个 JSON 数组。'}];
  const ids = new Map();
  list.forEach((item, index) => {
    const id = item && typeof item === 'object' && typeof item.id === 'string' ? item.id : `#${index + 1}`;
    const bad = message => problems.push({id, message});
    if (!item || typeof item !== 'object' || Array.isArray(item)) return bad('每条记录必须是一个对象。');
    for (const key of Object.keys(item)) {
      if (!FIELDS.includes(key)) bad(`不支持的字段 "${key}"，只允许 ${FIELDS.join('、')}。`);
    }
    for (const key of FIELDS) if (!(key in item)) bad(`缺少字段 "${key}"。`);
    if (typeof item.id === 'string' && (item.id.length > 48 || !slug.test(item.id))) {
      bad('id 请使用小写字母、数字和连字符，最多 48 个字符。');
    }
    if ('name' in item && !label(item.name)) bad('name 须为 1–60 个可显示字符，首尾不能有空格。');
    if ('author' in item && !label(item.author)) bad('author 须为 1–60 个可显示字符，首尾不能有空格。');
    if (typeof item.id === 'string') {
      if (ids.has(item.id)) bad(`id "${item.id}" 与第 ${ids.get(item.id)} 条重复。`);
      else ids.set(item.id, index + 1);
    }
  });
  return problems;
}

function inspectStageHtml(html) {
  const problems = [];
  const cspMatch = /<meta\s+[^>]*http-equiv\s*=\s*["']Content-Security-Policy["'][^>]*>/i.exec(html);
  if (!cspMatch) {
    problems.push('stage.html 必须包含 <meta http-equiv="Content-Security-Policy" ...> 安全策略标签。');
  } else {
    const contentMatch = /\bcontent\s*=\s*(["'])([\s\S]*?)\1/i.exec(cspMatch[0]);
    const policy = contentMatch ? contentMatch[2] : '';
    const directives = new Map(policy.split(';').map(s => s.trim()).filter(Boolean).map(d => {
      const [name, ...rest] = d.split(/\s+/);
      return [name.toLowerCase(), rest.map(x => x.toLowerCase())];
    }));
    if (directives.get('default-src')?.join(' ') !== "'none'") {
      problems.push("stage.html 的 CSP 必须设置 default-src 'none'。");
    }
    if (directives.get('connect-src')?.join(' ') !== "'none'") {
      problems.push("stage.html 的 CSP 必须设置 connect-src 'none' 以禁止外部联网。");
    }
    if (/(?:https?:|wss?:|\/\/)/i.test(policy)) {
      problems.push('stage.html 的 CSP 不能放行任何外部网络域名。');
    }
  }
  if (/\b(?:src|href|action|poster)\s*=\s*["']?\s*(?:https?:|\/\/)/i.test(html) ||
      /url\(\s*["']?\s*(?:https?:|\/\/)/i.test(html)) {
    problems.push('stage.html 不能引用外部网络链接，请将所需脚本和素材放在舞台目录内（或引用 ../vendor/three.min.js）。');
  }
  return problems;
}

export function checkStage(entry, {stagesDir = DEFAULT_STAGES_DIR} = {}) {
  const problems = [];
  const root = path.resolve(stagesDir, entry.id);
  if (!existsSync(root)) {
    return [`找不到舞台目录 community/stages/${entry.id}/。`];
  }
  const rootStat = lstatSync(root);
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
    return [`community/stages/${entry.id} 必须是普通文件夹。`];
  }

  let totalBytes = 0;
  function walk(dir) {
    for (const item of readdirSync(dir)) {
      if (item.startsWith('.')) {
        problems.push(`舞台目录不能包含隐藏文件 "${item}"。`);
        continue;
      }
      const full = path.join(dir, item);
      const stat = lstatSync(full);
      if (stat.isSymbolicLink()) {
        problems.push(`舞台目录不能包含符号链接 "${item}"。`);
        continue;
      }
      if (stat.isDirectory()) {
        walk(full);
        continue;
      }
      totalBytes += stat.size;
      const ext = path.extname(item).toLowerCase();
      if (!LICENSES.includes(item) && !STAGE_EXTENSIONS.has(ext)) {
        problems.push(`不支持的文件类型 "${path.relative(root, full)}"。`);
      }
      if (ext === '.css') {
        const css = readFileSync(full, 'utf8');
        if (/url\(\s*["']?\s*(?:https?:|\/\/)/i.test(css) || /@import\b/i.test(css)) {
          problems.push(`样式文件 "${path.relative(root, full)}" 不能包含 @import 或外部网络链接。`);
        }
      }
    }
  }
  walk(root);
  if (totalBytes > MAX_STAGE_BYTES) {
    problems.push(`舞台目录总大小超过 ${MAX_STAGE_BYTES / (1024 * 1024)} MiB 上限。`);
  }

  const manifestPath = path.join(root, 'manifest.json');
  if (!existsSync(manifestPath)) {
    problems.push('舞台目录根目录缺少 manifest.json。');
  } else {
    try {
      const theme = packages.parse(readFileSync(manifestPath, 'utf8'));
      if (theme.id !== entry.id) problems.push(`manifest.json 里的 id 是 "${theme.id}"，与清单里的 "${entry.id}" 不一致。`);
      if (theme.name !== entry.name) problems.push(`manifest.json 里的 name 是 "${theme.name}"，与清单里的 "${entry.name}" 不一致。`);
      if (theme.author !== entry.author) problems.push(`manifest.json 里的 author 是 "${theme.author}"，与清单里的 "${entry.author}" 不一致。`);
      if (!theme.stage || theme.stage.path !== `${entry.id}/stage.html`) {
        problems.push(`manifest.json 必须设置 "stage": { "path": "${entry.id}/stage.html" }。`);
      }
    } catch (error) {
      problems.push(`manifest.json 未通过校验：${error.message || '格式错误。'}`);
    }
  }

  const stageHtmlPath = path.join(root, 'stage.html');
  if (!existsSync(stageHtmlPath)) {
    problems.push('舞台目录根目录缺少 stage.html。');
  } else {
    problems.push(...inspectStageHtml(readFileSync(stageHtmlPath, 'utf8')));
  }

  if (!LICENSES.some(name => existsSync(path.join(root, name)))) {
    problems.push(`舞台目录需要一个许可证文件（${LICENSES.join(' / ')}），说明他人可以如何使用你的代码与素材。`);
  }
  return problems;
}

export async function checkRegistry(list, options = {}) {
  const problems = checkEntries(list);
  if (!Array.isArray(list)) return problems;
  const broken = new Set(problems.map(problem => problem.id));
  for (const entry of list) {
    if (!entry || broken.has(entry.id)) continue;
    for (const message of checkStage(entry, options)) problems.push({id: entry.id, message});
  }
  return problems;
}

async function main(argv) {
  const option = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const file = option('--file') || fileURLToPath(new URL('./themes.json', import.meta.url));
  const stagesDir = option('--stages-dir') || DEFAULT_STAGES_DIR;
  let list;
  try {
    list = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    console.error(`无法读取 ${file}：${error.message}`);
    return 1;
  }
  const problems = await checkRegistry(list, {stagesDir});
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
