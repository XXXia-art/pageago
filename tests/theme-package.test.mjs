import assert from 'node:assert/strict';
import test from 'node:test';
import '../src/theme-package.js';
import '../src/theme-archive.js';

const {parse, validate, apply, MAX_BYTES} = globalThis.PageAgoThemePackage;
const example = {
  schemaVersion: 1, id: 'river-ink', name: '江岸', author: 'PageAgo', version: '1.0.2',
  palette: {paper: '#fbfbef', ink: '#112233', accent: '#305155'}, shape: 'soft', font: 'serif',
};
const rasters = {
  png: 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR42mNksBFjYGBgYmBgYGBgAAAD7ABWyeIZBAAAAABJRU5ErkJggg==',
  jpeg: '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAACAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCSgDo7/9k=',
  webp: 'UklGRjIAAABXRUJQVlA4ICYAAABwAQCdASoCAAIAAUAmJZgCdAFAAAD++nleMWHhtf/gP4l/YFiAAA==',
};
const image = (type, base64 = rasters[type]) => 'data:image/' + type + ';base64,' + base64;

test('valid themes round trip after normalization and required fields are validated', () => {
  const source = {...example, name: ' 江岸 ', palette: {...example.palette, ink: '#ABCDEF'}};
  const output = parse(JSON.stringify(source));
  assert.equal(output.name, '江岸');
  assert.equal(output.palette.ink, '#abcdef');
  assert.notEqual(output.palette, source.palette);
  assert.throws(() => validate({...example, shape: 'unknown'}));
  assert.throws(() => validate({...example, version: '2.3'}));
  assert.throws(() => validate({...example, id: '../theme'}));
  assert.throws(() => validate({...example, schemaVersion: 2}));
  assert.throws(() => validate({...example, font: 'url(https://example.test)'}));
  assert.throws(() => validate({...example, author: '\u202e注释'}));
  assert.throws(() => validate({...example, palette: {...example.palette, ink: 'unset'}}));
  assert.throws(() => validate({...example, loader: 'external.js'}));
  assert.throws(() => parse(JSON.stringify(example).replace('"shape":', '"__proto__":{},"shape":')));
  assert.throws(() => parse(' '.repeat(MAX_BYTES + 1)));
  assert.throws(() => parse('"'+ '中'.repeat(Math.ceil(MAX_BYTES/3)) + '"'), /1536/);
  assert.throws(() => parse(JSON.stringify(example).padEnd(512 * 1024 + 1)), /512/);
});

test('static raster images are self-contained with finite dimensions', () => {
  for (const type of Object.keys(rasters)) {
    assert.equal(parse(JSON.stringify({...example, scene: image(type)})).scene, image(type));
  }
  for (const scene of ['https://example.test/scene.png', 'data:image/svg+xml;base64,PHN2Zz4=',
    image('png', rasters.jpeg), image('webp', 'a'.repeat(360000)), image('png', ''), null]) {
    assert.throws(() => validate({...example, scene}));
  }
  const huge = Buffer.from(rasters.png, 'base64');
  huge.writeUInt32BE(2049, 16);
  assert.throws(() => validate({...example, scene: image('png', huge.toString('base64'))}));
  const animated = Buffer.from(rasters.webp, 'base64');
  animated.write('ANMF', 12);
  assert.throws(() => validate({...example, scene: image('webp', animated.toString('base64'))}));
});

test('applying, previewing and clearing change only theme tokens and the optional scene', () => {
  const vars = new Map([['--gutter', '24px']]);
  const children = new Map(), room = {append(el) { children.set(el.id, el); }};
  const root = {
    dataset: {existing: 'preserve'},
    style: {setProperty: (key, value) => vars.set(key, value), removeProperty: key => vars.delete(key)},
  };
  const doc = {
    documentElement: root,
    getElementById: id => id === 'daylight-room' ? room : children.get(id),
    createElement: name => ({
      tagName: name, dataset: {}, handlers: {},
      addEventListener(event, handler) { this.handlers[event] = handler; },
      getAttribute(k) { return this[k]; }, remove() { children.delete(this.id); },
    }),
  };
  apply(doc, {...example, scene: image('png')});
  const picture = children.get('community-theme-scene');
  assert.equal(picture.tagName, 'img');
  assert.equal(picture.src, image('png'));
  assert.equal(picture.dataset.ready, undefined);
  picture.handlers.load();
  assert.equal(picture.dataset.ready, 'true');
  picture.handlers.error();
  assert.equal(picture.dataset.ready, undefined);
  assert.equal(root.dataset.communityShape, 'soft');
  assert.equal(root.dataset.communityFont, 'serif');
  assert.equal(vars.get('--community-paper'), '#fbfbef');
  assert.throws(() => apply(doc, {...example, scene: 'broken'}));
  assert.equal(children.get('community-theme-scene'), picture);
  apply(doc, {...example, shape: 'square'});
  assert.equal(root.dataset.communityShape, 'square');
  assert.equal(children.size, 0);
  apply(doc, null);
  assert.deepEqual(root.dataset, {existing: 'preserve'});
  assert.deepEqual([...vars], [['--gutter', '24px']]);
});

const complete = {
  ...example, schemaVersion: 2,
  timeline: {points: [[0,.4],[.3,.4],[.6,.8],[1,.8]], stroke: '#bbccee', width: 5, marker: 'diamond', labelSide: 'below'},
  layout: {scenePosition: 'before', sceneWidth: 'wide'},
};

function beep(samples = 800) {
  // A short mono PCM16 silent sample has exactly the same format as a recorded click.
  const b = Buffer.alloc(44 + samples * 2);
  b.write('RIFF'); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(b.length - 44, 40);
  return 'data:audio/wav;base64,' + b.toString('base64');
}

test('v2 accepts authored geometry, scene sequence, layout and short local sound cues', () => {
  const theme = {...complete, scenes: [{minute: 0, image: image('png')}, {minute: 600, image: image('jpeg')}],
    sounds: {select: beep(800)}};
  assert.deepEqual(validate(theme), theme);
  for (const change of [
    {timeline: {points: [[0,0], [0,0]]}}, {timeline: {points: [[0,0], [2,1]]}},
    {timeline: {...theme.timeline, viewBox: '0 0 1 1'}}, {timeline: {...theme.timeline, width: 0}},
    {layout: {scenePosition: 'before'}}, {layout: {...theme.layout, sceneWidth: 'body'}},
    {scenes: [{minute: 180, image: image('png')}]}, {scenes: [theme.scenes[0], theme.scenes[0]]},
    {scenes: [{minute: 0, image: 'https://example.org/scene.png'}]}, {sounds: {dial: image('png')}},
    {sounds: {dial: beep(12100)}}, {sounds: {select: 'https://example.org/click.wav'}},
  ]) assert.throws(() => validate({...theme, ...change}));
  const minimal = validate({...complete, timeline: {points: [[0,1],[1,0]]}});
  assert.equal(minimal.timeline.stroke, complete.palette.accent);
  assert.equal(minimal.timeline.width, 4);
});

test('editable ZIP export is deterministic and deduplicates reused images and sounds', async () => {
  const archive = globalThis.PageAgoThemeArchive;
  const theme = {...complete, scenes: [{minute: 0, image: image('png')}, {minute: 705, image: image('jpeg')},
    {minute: 1230, image: image('png')}], sounds: {dial: beep(), select: beep()}};
  const bytes = archive.pack(theme);
  assert.deepEqual(await archive.parse(bytes), theme);
  assert.deepEqual(archive.pack(theme), bytes);
  assert.equal(Buffer.from(bytes).readUInt16LE(bytes.length - 12), 4); // manifest, two scenes and one sound.
  assert.match(Buffer.from(bytes).toString('latin1'), /assets\/scene-1145\.jpg/);
  assert.throws(() => archive.pack(example));
  const truncated = bytes.slice(0, -5);
  await assert.rejects(archive.parse(truncated));
  const changed = Buffer.from(bytes);
  const pixelsAt = changed.indexOf(Buffer.from(rasters.png, 'base64'));
  assert.ok(pixelsAt >= 0);
  changed[pixelsAt + 35] ^= 1;
  await assert.rejects(archive.parse(changed));
  await assert.rejects(archive.parse(new Uint8Array(archive.MAX_BYTES + 1)));
});

test('an independently generated streaming deflate ZIP with an explicit assets directory is accepted', async () => {
  // Python zipfile created these deflate members on an unseekable writer (size/CRC data descriptors).
  const fixture = 'UEsDBBQACAAIAAAAISgAAAAAAAAAAAAAAAAHAAAAYXNzZXRzLwMAUEsHCAAAAAACAAAAAAAAAFBLAwQUAAgACAAAACEoAAAAAAAAAAAAAAAADQAAAG1hbmlmZXN0Lmpzb249jbEOgzAMRH8lStcIhW7p1pGtU4cihgiMiEoShN1KFeLfa4eqHiz7nX23aewniP4OK4ac9EWdjdJh4EETIGneko8ge5MGWIBbIvVobiL5F015FfG6UjjO338rXVe2ssIWPwORuGw8L1BeTr6U6CE9C6lLFee+55wCnfPeOb0zxYmfBWIeS9iYjyP8IEEUQiHCHNIvK4dEyGPbWqNsZ1RbG1V33b5/AVBLBwishpQGpwAAAPoAAABQSwECFAAUAAgACAAAACEoAAAAAAIAAAAAAAAABwAAAAAAAAAAAAAAgAEAAAAAYXNzZXRzL1BLAQIUABQACAAIAAAAISishpQGpwAAAPoAAAANAAAAAAAAAAAAAACAATcAAABtYW5pZmVzdC5qc29uUEsFBgAAAAACAAIAcAAAABkBAAAAAA==';
  const fromPython = await globalThis.PageAgoThemeArchive.parse(Buffer.from(fixture, 'base64'));
  assert.equal(fromPython.id, 'test');
  assert.deepEqual(fromPython.timeline.points, [[0,0],[1,1]]);
});
