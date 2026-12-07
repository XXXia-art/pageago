// What the pull-request check accepts and refuses for unified sandboxed stage submissions.
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkEntries, checkRegistry } from '../community/check-registry.mjs';

const EXAMPLES_DIR = fileURLToPath(new URL('../community/examples', import.meta.url));
const STARTER_DIR = path.join(EXAMPLES_DIR, 'stage-starter');
const entry = (over = {}) => ({id: 'stage-starter', name: '星轨天球仪 3D', author: 'PageAgo', ...over});
const messages = problems => problems.map(problem => problem.message).join(' | ');

async function withTempStages(fn) {
  const dir = mkdtempSync(path.join(tmpdir(), 'pageago-stages-'));
  try {
    cpSync(STARTER_DIR, path.join(dir, 'stage-starter'), {recursive: true});
    return await fn(dir);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
}

test('a complete, licensed, offline-CSP stage passes checkRegistry', async () => {
  assert.deepEqual(await checkRegistry([], {}), []);
  assert.deepEqual(await checkRegistry([entry()], {stagesDir: EXAMPLES_DIR}), []);
});

test('any accepted license file name passes, and a stage without a license is refused', async () => {
  for (const name of ['LICENSE.md', 'LICENSE.txt', 'COPYING']) {
    await withTempStages(async stagesDir => {
      unlinkSync(path.join(stagesDir, 'stage-starter', 'LICENSE'));
      writeFileSync(path.join(stagesDir, 'stage-starter', name), 'MIT');
      assert.deepEqual(await checkRegistry([entry()], {stagesDir}), [], name);
    });
  }
  await withTempStages(async stagesDir => {
    unlinkSync(path.join(stagesDir, 'stage-starter', 'LICENSE'));
    assert.match(messages(await checkRegistry([entry()], {stagesDir})), /许可证文件/);
  });
});

test('missing stage folders, missing stage.html or mismatched manifest metadata are refused', async () => {
  await withTempStages(async stagesDir => {
    assert.match(messages(await checkRegistry([entry({id: 'nobody'})], {stagesDir})), /找不到舞台目录/);
    assert.match(messages(await checkRegistry([entry({name: '别的名字'})], {stagesDir})), /name 是 "星轨天球仪 3D"/);
    assert.match(messages(await checkRegistry([entry({author: '别人'})], {stagesDir})), /author 是 "PageAgo"/);
    unlinkSync(path.join(stagesDir, 'stage-starter', 'stage.html'));
    assert.match(messages(await checkRegistry([entry()], {stagesDir})), /缺少 stage\.html/);
  });
});

test('stage.html must declare default-src none and connect-src none and reference no external URLs', async () => {
  await withTempStages(async stagesDir => {
    const htmlPath = path.join(stagesDir, 'stage-starter', 'stage.html');
    writeFileSync(htmlPath, '<!doctype html><title>No CSP</title><script src="./stage.js"></script>');
    assert.match(messages(await checkRegistry([entry()], {stagesDir})), /Content-Security-Policy/);

    writeFileSync(htmlPath,
      '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; connect-src https://evil.test">');
    const badCsp = messages(await checkRegistry([entry()], {stagesDir}));
    assert.match(badCsp, /connect-src 'none'/);
    assert.match(badCsp, /外部网络域名/);

    writeFileSync(htmlPath,
      '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; connect-src \'none\'"><script src="https://cdn.evil.test/three.js"></script>');
    assert.match(messages(await checkRegistry([entry()], {stagesDir})), /外部网络链接/);
  });
});

test('disallowed files, hidden files and external CSS imports in a stage folder are refused', async () => {
  await withTempStages(async stagesDir => {
    const folder = path.join(stagesDir, 'stage-starter');
    writeFileSync(path.join(folder, '.DS_Store'), 'x');
    writeFileSync(path.join(folder, 'payload.exe'), 'x');
    writeFileSync(path.join(folder, 'bad.css'), '@import "https://evil.test/a.css";');
    const issues = messages(await checkRegistry([entry()], {stagesDir}));
    assert.match(issues, /隐藏文件/);
    assert.match(issues, /不支持的文件类型/);
    assert.match(issues, /@import 或外部网络链接/);
  });
});

test('entry shape problems are reported immediately', () => {
  const cases = [
    [[entry({id: 'Bad Id'})], /id 请使用小写/],
    [[entry({id: 'x'.repeat(49)})], /最多 48/],
    [[entry({name: ''})], /name 须为/],
    [[entry({name: ' padded '})], /name 须为/],
    [[entry({author: 'x'.repeat(61)})], /author 须为/],
    [[entry({name: 'rtl\u202eoverride'})], /name 须为/],
    [[{id: 'a', name: 'A'}], /缺少字段 "author"/],
    [[{...entry(), repo: 'old/repo'}], /不支持的字段 "repo"/],
    [[{...entry(), screenshot: 'x.png'}], /不支持的字段 "screenshot"/],
    [[null], /必须是一个对象/],
    [['text'], /必须是一个对象/],
    [{themes: []}, /JSON 数组/],
    [[entry(), entry({name: '第二个'})], /id "stage-starter" 与第 1 条重复/],
  ];
  for (const [list, pattern] of cases) {
    assert.match(messages(checkEntries(list)), pattern, JSON.stringify(list).slice(0, 80));
  }
});

test('one bad entry does not stop the others from being checked', async () => {
  await withTempStages(async stagesDir => {
    mkdirSync(path.join(stagesDir, 'broken'));
    const problems = await checkRegistry([entry({id: 'broken'}), entry()], {stagesDir});
    assert.ok(problems.length > 0);
    assert.deepEqual([...new Set(problems.map(p => p.id))], ['broken']);
  });
});
