// Capture PageAgo's actual offline UI using only the bundled synthetic demo.
// Prerequisites: Node 22+, Microsoft Edge, and a completed trace-next/build.py.
// Optional GIF encoding: python scripts/encode_readme_gif.py <capture-folder>
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {fileURLToPath, pathToFileURL} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'output');
const work = path.join(output, 'readme-media-' + randomUUID());
const profile = path.join(work, 'isolated-edge-profile');
const frames = path.join(work, 'frames');
const media = path.join(root, 'docs', 'media');
for (const folder of [profile, frames, media]) fs.mkdirSync(folder, {recursive: true});
const browser = process.env.PAGEAGO_EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const child = spawn(browser, [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
  '--disable-component-update', '--disable-sync', '--disable-extensions',
  'about:blank',
], {windowsHide: true, stdio: ['ignore', 'ignore', 'pipe']});
let browserLog = '', socket, command, evaluate;
child.stderr.on('data', data => browserLog += data);
child.on('error', error => browserLog += error.message);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(test, label, timeout = 20000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await test()) return;
    await pause(30);
  }
  throw new Error('Timed out: ' + label);
}
const errors = [], requests = [], captures = [];

try {
  await until(() => fs.existsSync(path.join(profile, 'DevToolsActivePort')), 'isolated browser');
  const port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, {once: true});
    socket.addEventListener('error', reject, {once: true});
  });
  const pending = new Map(); let sequence = 0;
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const task = pending.get(message.id);
      clearTimeout(task.timer); pending.delete(message.id);
      message.error ? task.reject(new Error(JSON.stringify(message.error))) : task.resolve(message.result);
    }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    if (message.method === 'Network.requestWillBeSent' && /^https?:/i.test(message.params.request.url)) requests.push(message.params.request.url);
  });
  command = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => {pending.delete(id); reject(new Error('CDP: ' + method));}, 20000);
    pending.set(id, {resolve, reject, timer});
    socket.send(JSON.stringify({id, method, params}));
  });
  evaluate = async expression => {
    const result = await command('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true});
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  const viewport = {width: 1100, height: 900};
  const pointer = (type, x, y, state = {}) =>
    command('Input.dispatchMouseEvent', {type, x, y, ...state});
  const center = selector => evaluate(`(() => {
    const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return {x:r.left+r.width/2,y:r.top+r.height/2};
  })()`);
  async function clickControl(selector) {
    const {x, y} = await center(selector);
    await pointer('mouseMoved', x, y);
    await pointer('mousePressed', x, y, {button:'left', buttons:1, clickCount:1});
    await pointer('mouseReleased', x, y, {button:'left', clickCount:1});
  }
  const screenshot = async (file, clip) => {
    const image = await command('Page.captureScreenshot', {format: 'png', captureBeyondViewport: false, clip});
    fs.writeFileSync(file, Buffer.from(image.data, 'base64'));
  };
  let crop;
  const frame = async (duration = 90) => {
    const file = `${String(captures.length).padStart(4, '0')}.png`;
    await screenshot(path.join(frames, file), crop);
    captures.push({file, duration});
  };

  await command('Page.enable'); await command('Runtime.enable'); await command('Network.enable');
  await command('Network.setBlockedURLs', {urls: ['http://*', 'https://*']});
  await command('Emulation.setTimezoneOverride', {timezoneId: 'Asia/Shanghai'});
  await command('Emulation.setDeviceMetricsOverride', {...viewport, deviceScaleFactor: 1, mobile: false});
  await command('Page.navigate', {url: pathToFileURL(path.join(root, 'prototypes', 'trace-next', 'dist', 'index.html')).href});
  await until(() => evaluate('typeof traceSnapshot === "function" && traceSnapshot().ready'), 'synthetic demo ready');
  assert.equal(await evaluate('TRACE_DEMO.source'), 'synthetic-demo', 'README may only show the bundled synthetic fixture');
  assert.equal((await evaluate('traceSnapshot()')).mode, 'demo', 'never capture an imported or live record');
  const afternoon = 16 * 60 + 48, evening = 21 * 60 + 44;
  // Fixed-date builds generate UTC visits. In Shanghai their newest calendar
  // date can be a partial morning. Pick a populated evening via the date dock.
  const date = await evaluate(`(() => {
    const visits = TRACE_DEMO.sessions.map(s => [Date.parse(s.start), Date.parse(s.end)]);
    const day = new Date(traceSnapshot().date + 'T12:00:00');
    for (let i = 0; i < 8; i++, day.setDate(day.getDate() - 1)) {
      const t = new Date(day).setHours(0, ${evening}, 0, 0);
      if (visits.some(([start,end]) => start <= t && t < end)) {
        return [day.getFullYear(),String(day.getMonth()+1).padStart(2,'0'),String(day.getDate()).padStart(2,'0')].join('-');
      }
    }
  })()`);
  assert.ok(date, 'synthetic demo has a visit at the featured hour');
  while ((await evaluate('traceSnapshot().date')) > date) {
    const before = await evaluate('traceSnapshot().date');
    await clickControl('#date-previous');
    await until(() => evaluate(`traceSnapshot().date < ${JSON.stringify(before)}`), 'previous fixture date');
    await pause(400);
  }
  await until(() => evaluate('document.querySelector("#daylight-canvas").dataset.daylightReady === "true"'), 'study artwork');
  await pause(400);
  await pointer('mouseMoved', 12, 12);
  if (!process.argv.includes('--animation-only')) await screenshot(path.join(media, 'pageago-overview.png'));

  // Frame the real controls and room together, trimming only the blank space
  // above the first row of visits. Keep exactly the same camera for the loop.
  crop = await evaluate(`(() => {
    const tops = [...document.querySelectorAll('.event-tag:not([hidden])')].map(n => n.getBoundingClientRect().top);
    const y = Math.max(0, Math.floor(Math.min(...tops) - 28));
    return {x:0, y, width:document.documentElement.clientWidth, height:innerHeight-y, scale:1};
  })()`);
  await frame(1100);
  const dial = await evaluate('document.querySelector(".hour-dial-track").getBoundingClientRect().toJSON()');
  const xAt = minute => dial.left + dial.width * minute / 1440;
  const y = dial.top + dial.height / 2;
  await pointer('mouseMoved', xAt(afternoon), y);
  await pointer('mousePressed', xAt(afternoon), y, {button:'left', buttons:1, clickCount:1});
  await pause(100);
  await frame(420);
  for (let i = 1; i <= 60; i++) {
    const p = i / 60;
    const minute = afternoon + (evening - afternoon) * p * p * (3 - 2 * p);
    await pointer('mouseMoved', xAt(minute), y, {button:'left', buttons:1});
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    await frame(80);
  }
  await pointer('mouseReleased', xAt(evening), y, {button:'left', clickCount:1});
  await pause(300);
  assert.ok((await evaluate('traceSnapshot()')).zoom >= 23, 'dial is showing an hour');
  const minute = Number(await evaluate('document.querySelector(".hour-dial-track").getAttribute("aria-valuenow")'));
  assert.ok(Math.abs(minute - evening) < 6, 'night-time frame was reached');
  // Hover an actual visible visit to show its short title above the ruler.
  const block = await evaluate(`(() => {
    const r = [...document.querySelectorAll('.block')].map(n => n.getBoundingClientRect())
      .filter(r => r.width > 16 && r.left >= 0 && r.right <= innerWidth).sort((a,b) => b.width - a.width)[0];
    return {x:r.x+r.width/2, y:r.y+r.height/2};
  })()`);
  await pointer('mouseMoved', block.x, block.y);
  await until(() => evaluate('!document.querySelector("#time-probe").hidden && !document.querySelector("#probe-page").hidden'), 'visit title on timeline');
  await frame(1300);
  await clickControl('#hour-dial-reset');
  await pointer('mouseMoved', 12, 12);
  await until(() => evaluate('traceSnapshot().zoom === 1'), 'full day restored');
  await pause(400);
  await frame(700);
  assert.deepEqual(errors, [], 'no browser exceptions during capture');
  assert.deepEqual(requests, [], 'README capture must remain offline');
  const manifest = {source:'synthetic-demo', width:crop.width, height:crop.height, frames:captures};
  fs.writeFileSync(path.join(work, 'capture.json'), JSON.stringify(manifest, null, 2));
  console.log(JSON.stringify({work, width:crop.width, height:crop.height, frames:captures.length, source:manifest.source}));
} catch (error) {
  console.error(error.stack || error.message);
  if (browserLog) fs.writeFileSync(path.join(work, 'browser.log'), browserLog);
  process.exitCode = 1;
} finally {
  if (command) try {await command('Browser.close');} catch {}
  socket?.close(); child.kill();
}
