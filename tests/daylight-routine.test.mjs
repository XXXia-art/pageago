import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const scripts = ['daylight-cat.js', 'daylight-sun.js', 'daylight-curtains.js', 'daylight-typing.js', 'daylight-room.js'].map(name =>
  readFileSync(new URL('../src/' + name, import.meta.url), 'utf8'));

// Record Canvas commands and image identities so the ordinary CI suite can
// exercise the production render path without a browser or native rasterizer.
function recordingCanvas(doc, id) {
  const canvas = {ownerDocument: doc, id, dataset: {}, getBoundingClientRect: () => ({width: 48, height: 20})};
  const stack = [];
  const imageData = (w, h) => ({width:w, height:h, data: new Uint8ClampedArray(w*h*4)});
  const ctx = {
    canvas, calls: [], globalAlpha: 1, fillStyle: '#000',
    getImageData(x, y, w, h) { return imageData(w, h); },
    createImageData: imageData,
    createLinearGradient() { return {addColorStop() {}}; },
    putImageData(pixels) { this.lastPixels = pixels; },
    save() { stack.push([this.globalAlpha, this.fillStyle]); },
    restore() { [this.globalAlpha, this.fillStyle] = stack.pop(); },
    drawImage(image, ...args) {
      this.calls.push(['image', image.src ?? image.id, this.globalAlpha, ...args]);
    }
  };
  for (const op of ['resetTransform','setTransform','transform','translate','scale','beginPath','ellipse','fill','fillRect',
    'clearRect','rect','moveTo','lineTo','quadraticCurveTo','bezierCurveTo','closePath','clip']) {
    ctx[op] = (...args) => ctx.calls.push([op, ctx.globalAlpha, ctx.fillStyle, ...args]);
  }
  canvas.getContext = () => ctx;
  return canvas;
}

async function openRoom(t, {reduced = true} = {}) {
  const document = new EventTarget(), preference = new EventTarget();
  preference.matches = reduced;
  document.documentElement = {dataset: {}};
  document.getElementById = () => null;
  const buffers = new Map();
  document.createElement = () => {
    const id = buffers.size;
    const canvas = recordingCanvas(document, id);
    buffers.set(id, canvas);
    return canvas;
  };
  const screen = recordingCanvas(document, 'screen');
  screen.getBoundingClientRect = () => ({width:389, height:162});
  const frames = new Map(), timers = new Map(), deadlines = new Map(), themed = [];
  let reportIntersection;
  let serial = 0, now = 0;
  const performance = {now: () => now};
  const window = {
    TRACE_DAYLIGHT_IMAGES: {day: 'apartment-day.webp', floor: 'neutral-floor.webp',
      window: 'bare-window.webp', linen: 'linen.webp', badges: 'apartment-badges.webp', cat: 'shanghai-cat.webp'},
    TraceThemeScenes: {create: () => ({
      has: id => id === 'cyberpunk',
      draw: (ctx, id, minute, frame) => themed.push({id, minute, frame})
    })},
    matchMedia: () => preference, performance,
    requestAnimationFrame(fn) { frames.set(++serial, fn); return serial; },
    cancelAnimationFrame(id) { frames.delete(id); },
    setTimeout(fn, delay) {
      timers.set(++serial, fn);
      deadlines.set(serial, now + delay);
      return serial;
    },
    clearTimeout(id) { timers.delete(id); deadlines.delete(id); }
  };
  document.defaultView = window;
  const realm = vm.createContext({
    window, performance,
    Image: class { naturalWidth = 1944; async decode() {} },
    ResizeObserver: class { observe() {} disconnect() {} },
    IntersectionObserver: class {
      constructor(callback) { reportIntersection = visible => callback([{isIntersecting: visible}]); }
      observe() { reportIntersection(true); }
      disconnect() {}
    }
  });
  for (const source of scripts) vm.runInContext(source, realm);
  const room = window.TraceDaylightRoom.create({canvas: screen});
  t.after(() => room.dispose());
  await new Promise(resolve => setImmediate(resolve));
  function paint(time = 0) {
    now = time;
    assert.equal(frames.size, 1, 'a requested change is coalesced into one display frame');
    const [[id, fn]] = frames;
    frames.delete(id);
    const ctx = screen.getContext('2d');
    ctx.calls.length = 0;
    fn(time);
    assert.equal(screen.dataset.daylightReady, 'true');
    return ctx.calls.slice();
  }
  function setTheme(id) {
    document.documentElement.dataset.appearanceTheme = id;
    document.dispatchEvent(new Event('pageago:appearance-change'));
  }
  function idle() {
    assert.equal(frames.size, 0, 'no new frame while the scene is stationary');
    assert.equal(timers.size, 0, 'no timer wakes the stationary scene');
  }
  function setHidden(value) {
    document.hidden = value;
    document.dispatchEvent(new Event('visibilitychange'));
  }
  function setReduced(value) {
    preference.matches = value;
    preference.dispatchEvent(new Event('change'));
  }
  function displayRefresh(time) {
    now = time;
    for (const [id, callback] of [...timers]) {
      if (deadlines.get(id) <= time) {
        timers.delete(id);
        deadlines.delete(id);
        callback();
      }
    }
    return frames.size ? paint(time) : [];
  }
  return {room, screen, buffers, timers, themed, paint, displayRefresh, setTheme,
    setHidden, setReduced, setIntersecting: reportIntersection, idle};
}

test('the reduced-motion study displays the original seated figure and rests between timeline changes', async t => {
  const {room, screen, buffers, paint, idle} = await openRoom(t);
  room.setMinute(720);
  const noon = paint();
  const base = noon.find(([op]) => op === 'image');
  const dayLayer = buffers.get(base[1]).getContext('2d').calls.find(([op]) => op === 'image');
  const neutral = buffers.get(dayLayer[1]).getContext('2d').calls;
  const artwork = neutral.filter(([op]) => op === 'image').map(call => call[1]);
  assert.equal(artwork[0], 'apartment-day.webp', 'the original seated figure supplies the base');
  assert.ok(artwork.includes('neutral-floor.webp'), 'the floor has no fixed sunlight');
  assert.ok(artwork.includes('bare-window.webp'), 'the window beneath the new curtains is in the base');
  assert.ok(artwork.includes('apartment-badges.webp'), 'the badge wall receives the same light as the desk');
  assert.deepEqual(base.slice(2), [1, 0, 0]);
  assert.equal(screen.dataset.minute, '720');
  idle();
  room.setMinute(720.4);
  room.setMinute(720.8);
  assert.notDeepEqual(paint(16), noon, 'intermediate positions paint during the same displayed minute');
  assert.equal(screen.dataset.minute, '720');
  room.setMinute(720.8);
  idle();
  room.setMinute(721);
  paint();
  assert.equal(screen.dataset.minute, '721');
  idle();
});

test('scrubbing across the day reconstructs the same light and composition at the same minute', async t => {
  const {room, paint, idle} = await openRoom(t);
  const at = (minute, elapsed) => { room.setMinute(minute); return paint(elapsed); };
  const morning = at(480, 0), night = at(1330, 500);
  assert.notDeepEqual(night, morning);
  assert.deepEqual(at(480, 45000), morning);
  assert.deepEqual(at(1330, 50000), night);
  idle();
});

test('the moving sun has a shorter projection at noon and casts no patch after sunset', async t => {
  const {room, buffers, paint} = await openRoom(t);
  const trace = minute => {
    room.setMinute(minute);
    const calls = paint();
    const maskDraw = calls.find(([op,id,, x, y]) => op === 'image' && x === 0 && y > 0 &&
      buffers.get(id)?.getContext('2d').calls.some(op => op[0] === 'transform'));
    if (!maskDraw) return null;
    const transform = buffers.get(maskDraw[1]).getContext('2d').calls.findLast(op => op[0] === 'transform');
    // Canvas transform(a, b, c, d, e, f): the pane's vertical axis maps
    // to the lateral cast and depth on the floor, respectively.
    return {side:transform[5], depth:transform[6]};
  };
  const morning = trace(390), noon = trace(720), sunset = trace(1050);
  assert.ok(morning.side * sunset.side < 0, JSON.stringify({morning,noon,sunset}));
  assert.ok(noon.depth < morning.depth && noon.depth < sunset.depth);
  assert.equal(trace(1140), null, '19:00 only has indirect and local light');
  assert.equal(trace(1380), null);
  assert.deepEqual(trace(390), morning);
});

test('the linen hangs at the window edges by day and transmits city light after closing', async t => {
  const {room, buffers, paint} = await openRoom(t);
  const panelsAt = minute => {
    room.setMinute(minute);
    const calls = paint();
    const panels = [];
    for (let i = 0; i < calls.length-2; i++) {
      const [op,,, hook, top] = calls[i], [transform,,, facing] = calls[i+1];
      const image = calls[i+2];
      if (op === 'translate' && top < 45 && transform === 'scale' && image[0] === 'image') {
        panels.push({hook, facing, span:image[5], canvas:buffers.get(image[1])});
      }
    }
    assert.equal(panels.length, 2);
    assert.deepEqual(panels.map(p => p.facing), [1, -1]);
    const [left, right] = panels;
    return {opening:right.hook - right.span - (left.hook + left.span), panels};
  };
  const open = panelsAt(720), closing = panelsAt(1300), closed = panelsAt(1380);
  assert.ok(open.opening > 300, 'the skyline is visible between the daytime panels');
  assert.ok(closing.opening < open.opening && closing.opening > 0);
  assert.ok(closed.opening <= 0, 'the panels meet at night');
  assert.ok([...buffers.values()].some(buffer => buffer.getContext('2d').calls.some(
    ([op, id]) => op === 'image' && id === 'linen.webp')), 'the panels sample the linen artwork');
  for (const {canvas} of closed.panels) {
    const {data, width, height} = canvas.getContext('2d').lastPixels;
    const alpha = data[(Math.floor(height/2)*width + Math.floor(width/2))*4+3];
    assert.ok(alpha > 0 && alpha < 255, 'the weave lets the evening lights through');
  }
});

test('a theme can animate at the dial time and surrender its timer on return to the reduced-motion study', async t => {
  const {room, timers, themed, setReduced, paint, setTheme, idle} = await openRoom(t, {reduced:false});
  room.setMinute(720);
  paint();
  setTheme('cyberpunk');
  room.setDialMinute(1100);
  paint(1000);
  assert.deepEqual(themed.at(-1), {id:'cyberpunk', minute:1100, frame:0});
  assert.equal(timers.size, 1);
  const [[id, tick]] = timers;
  timers.delete(id);
  tick();
  paint(1310);
  assert.ok(themed.at(-1).frame > 0, 'the alternate scene advances at a parked dial time');
  setReduced(true);
  paint(1600);
  assert.equal(themed.at(-1).frame, 0);
  idle();
  setReduced(false);
  paint(1910);
  assert.equal(timers.size, 1);
  setTheme('paper');
  setReduced(true);
  paint(5000);
  idle();
});

test('typing at a parked minute updates a cropped hand region at most 30 times per second', async t => {
  const {room, screen, buffers, paint, displayRefresh} = await openRoom(t, {reduced:false});
  room.setMinute(720);
  paint();
  let updates = 0;
  for (let tick = 1; tick <= 240; tick++) {
    const calls = displayRefresh(tick * 1000 / 120);
    const images = calls.filter(([op]) => op === 'image');
    if (!images.length) continue;
    updates++;
    for (const [,id,, x,y] of images) {
      const patch = buffers.get(id);
      assert.ok(x >= screen.width*.74 && x+patch.width <= screen.width*.86,
        'the typing redraw is confined horizontally to the hands');
      assert.ok(y >= screen.height*.47 && y+patch.height <= screen.height*.61,
        'the typing redraw is confined vertically to the hands');
    }
  }
  assert.ok(updates >= 5 && updates <= 61, 'observed '+updates+' hand updates in two seconds');
  assert.equal(screen.dataset.minute, '720');
  assert.equal(screen.dataset.activity, 'code');

  room.setMinute(720.8);
  const afterSeek = displayRefresh(2008.5);
  assert.ok(afterSeek.some(([op,id]) => op === 'image' && buffers.get(id)?.width === screen.width),
    'a lighting change can repaint the room on the very next display frame');
});

test('visibility and reduced motion suspend typing and allow it to resume', async t => {
  const {room, timers, screen, buffers, paint, displayRefresh, setReduced, setHidden, setIntersecting, idle} =
    await openRoom(t, {reduced:false});
  room.setMinute(1050);
  paint();
  setHidden(true);
  idle();
  setHidden(false);
  paint(2600);
  assert.equal(timers.size, 1);
  setIntersecting(false);
  idle();
  room.setMinute(1380);
  idle();
  setIntersecting(true);
  paint(4100);
  assert.equal(screen.dataset.minute, '1380');
  for (let tick = 1; tick <= 16; tick++) displayRefresh(4100 + tick * 1000 / 120);
  setReduced(true);
  const restored = paint(4250).find(([op]) => op === 'image');
  assert.ok(restored && buffers.get(restored[1]).getContext('2d').calls.some(
    call => call[0] === 'image' && call[1] === 'screen'),
    'the hand patch returns to the seated illustration as soon as reduced motion is requested');
  idle();
  assert.deepEqual(displayRefresh(7000), []);
  setReduced(false);
  paint(7100);
  assert.equal(timers.size, 1);
  room.dispose();
  idle();
});
