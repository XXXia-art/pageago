// What the pull-request check accepts and refuses. A local server stands in for raw.githubusercontent.com.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import test from 'node:test';
import { checkEntries, checkRegistry } from '../community/check-registry.mjs';

const starter = readFileSync(new URL('../community/examples/starter/starter.pageago-theme', import.meta.url));
const entry = (over = {}) => ({id: 'starter', name: '起步主题', author: 'PageAgo', repo: 'good/theme', ...over});
const messages = problems => problems.map(problem => problem.message).join(' | ');

// Each repository is a map of file name -> bytes; anything not listed is a 404.
async function withHost(repos, run) {
  const server = createServer((req, res) => {
    const [, user, repo, ref, ...file] = req.url.split('/');
    const bytes = repos[`${user}/${repo}`]?.[file.join('/')];
    if (ref !== 'HEAD' || !bytes) { res.writeHead(404).end('missing'); return; }
    res.writeHead(200).end(bytes);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    await run('http://127.0.0.1:' + server.address().port);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

test('a complete, licensed theme in a public repository passes', async () => {
  await withHost({'good/theme': {'theme.pageago-theme': starter, LICENSE: 'MIT'}}, async base => {
    assert.deepEqual(await checkRegistry([entry()], {base}), []);
  });
});

test('an empty registry and any accepted license file name are fine', async () => {
  assert.deepEqual(await checkRegistry([], {offline: true}), []);
  for (const name of ['LICENSE.md', 'LICENSE.txt', 'COPYING']) {
    await withHost({'good/theme': {'theme.pageago-theme': starter, [name]: 'x'}}, async base => {
      assert.deepEqual(await checkRegistry([entry()], {base}), [], name);
    });
  }
});

test('a repository without a license is refused', async () => {
  await withHost({'good/theme': {'theme.pageago-theme': starter}}, async base => {
    assert.match(messages(await checkRegistry([entry()], {base})), /许可证文件/);
  });
});

test('a missing, private or misplaced package is refused with where to put it', async () => {
  await withHost({'good/theme': {LICENSE: 'MIT'}}, async base => {
    assert.match(messages(await checkRegistry([entry()], {base})), /默认分支根目录里没有 theme\.pageago-theme/);
    assert.match(messages(await checkRegistry([entry({repo: 'nobody/nothing'})], {base})), /没有 theme\.pageago-theme/);
  });
});

test('a package that does not validate, or is not a package, is refused', async () => {
  for (const bytes of [Buffer.from('plain text'), starter.subarray(0, 300), Buffer.alloc(1300 * 1024, 7)]) {
    await withHost({'good/theme': {'theme.pageago-theme': bytes, LICENSE: 'MIT'}}, async base => {
      assert.match(messages(await checkRegistry([entry()], {base})), /未通过校验|上限/);
    });
  }
});

test('the registry entry must match the package it points at', async () => {
  await withHost({'good/theme': {'theme.pageago-theme': starter, LICENSE: 'MIT'}}, async base => {
    const wrongId = messages(await checkRegistry([entry({id: 'other'})], {base}));
    assert.match(wrongId, /id 是 "starter"/);
    assert.match(messages(await checkRegistry([entry({name: '别的名字'})], {base})), /name 是 "起步主题"/);
    assert.match(messages(await checkRegistry([entry({author: 'someone'})], {base})), /author 是 "PageAgo"/);
  });
});

test('entry shape problems are reported without touching the network', async () => {
  const cases = [
    [[entry({id: 'Bad Id'})], /id 请使用小写/],
    [[entry({id: 'x'.repeat(49)})], /最多 48/],
    [[entry({name: ''})], /name 须为/],
    [[entry({name: ' padded '})], /name 须为/],
    [[entry({author: 'x'.repeat(61)})], /author 须为/],
    [[entry({name: 'rtl‮override'})], /name 须为/],
    [[entry({repo: '../evil'})], /用户名\/仓库名/],
    [[entry({repo: 'https://evil.example/x'})], /用户名\/仓库名/],
    [[entry({repo: 'a/b/c'})], /用户名\/仓库名/],
    [[{id: 'a', name: 'A', author: 'B'}], /缺少字段 "repo"/],
    [[{...entry(), screenshot: 'x.png'}], /不支持的字段 "screenshot"/],
    [[null], /必须是一个对象/],
    [['text'], /必须是一个对象/],
    [{themes: []}, /JSON 数组/],
    [[entry(), entry({repo: 'other/theme'})], /id "starter" 与第 1 条重复/],
    [[entry(), entry({id: 'second'})], /仓库 "good\/theme" 与第 1 条重复/],
    [[entry(), entry({id: 'second', repo: 'GOOD/Theme'})], /重复/],
  ];
  for (const [list, pattern] of cases) {
    assert.match(messages(checkEntries(list)), pattern, JSON.stringify(list).slice(0, 80));
    // An unreachable host proves nothing is fetched when the entry itself is wrong.
    assert.ok((await checkRegistry(list, {base: 'http://127.0.0.1:9'})).length > 0);
  }
});

test('one bad entry does not stop the others from being checked', async () => {
  await withHost({'good/theme': {'theme.pageago-theme': starter, LICENSE: 'MIT'}}, async base => {
    const problems = await checkRegistry([entry({id: 'broken', repo: 'nobody/nothing'}), entry()], {base});
    assert.deepEqual(problems.map(problem => problem.id), ['broken']);
  });
});
