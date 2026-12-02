// Annual activity heatmap QA. All records and browser state are synthetic.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const output=path.resolve('output'),profile=path.join(output,'.trace-heatmap-'+randomUUID());
fs.mkdirSync(profile,{recursive:true});
const child=spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',[
  '--headless=new','--remote-debugging-port=0',`--user-data-dir=${profile}`,'--no-first-run','--no-default-browser-check',
  '--disable-background-networking','--disable-component-update','--disable-sync','--disable-extensions','about:blank'
],{windowsHide:true,stdio:['ignore','ignore','pipe']});
let socket,cmd,ev,diagnostics='';const errors=[],network=[],checks=[];
child.stderr.on('data',chunk=>diagnostics+=chunk);child.on('error',error=>diagnostics+=error.message);
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check,label,timeout=15000){const end=Date.now()+timeout;while(Date.now()<end){if(await check())return;await pause(25);}throw Error('Timed out: '+label);}
const session=(id,url,start,end,title=id)=>({id,url,title,start:start+'+08:00',end:end+'+08:00'});
const fixture={schema:'trace.v1',source:'qa-synthetic',sessions:[
  session('old-year','https://example.com/old','2025-04-07T09:00:00','2025-04-07T10:00:00','A prior-year page'),
  session('december','https://example.com/december','2025-12-31T09:00:00','2025-12-31T10:00:00','A December page'),
  session('year-boundary','https://github.com/shared','2025-12-31T23:50:00','2026-01-01T00:10:00','A shared repository'),
  session('shared','https://github.com/shared','2026-11-02T09:00:00','2026-11-02T10:00:00','A shared repository'),
  session('overlap','https://docs.github.com/guide','2026-11-02T09:30:00','2026-11-02T10:30:00','Documentation'),
  session('paper','https://arxiv.org/abs/example','2026-11-02T11:00:00','2026-11-02T11:30:00','A synthetic paper'),
  session('night-boundary','https://notion.so/qa','2026-11-04T23:40:00','2026-11-05T00:20:00','A midnight note'),
  session('paper-again','https://arxiv.org/abs/example','2026-11-05T14:00:00','2026-11-05T14:20:00','A synthetic paper'),
  session('video','https://www.bilibili.com/video/example','2026-11-08T16:00:00','2026-11-08T20:15:00','A synthetic video'),
  session('design','https://figma.com/design/example','2026-11-11T10:00:00','2026-11-11T10:10:00','A synthetic design')
]};

try{
  await until(()=>fs.existsSync(path.join(profile,'DevToolsActivePort')),'Edge CDP port');
  const port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];
  const targets=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket=new WebSocket(targets.find(target=>target.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
  let sequence=0;const pending=new Map();
  socket.addEventListener('message',event=>{
    const m=JSON.parse(event.data),request=pending.get(m.id);
    if(request){clearTimeout(request.timer);pending.delete(m.id);m.error?request.reject(Error(JSON.stringify(m.error))):request.resolve(m.result);}
    if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);
    if(m.method==='Network.requestWillBeSent')network.push(m.params.request.url);
  });
  cmd=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP '+method));},method==='Page.navigate'?60000:15000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}));});
  ev=async expression=>{const r=await cmd('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
  const click=selector=>ev(`(()=>{const n=document.querySelector(${JSON.stringify(selector)});if(!n)throw Error('Missing '+${JSON.stringify(selector)});n.click();})()`);
  const snapshot=()=>ev('traceSnapshot()');
  const heatmap=async()=> (await snapshot()).heatmap;
  const settled=()=>until(()=>ev('!traceSnapshot().dateMotion.active&&Math.abs(traceSnapshot().drawer-Math.round(traceSnapshot().drawer))<.0001'),'date and details settled');
  const load=async suffix=>{
    await cmd('Page.navigate',{url:pathToFileURL(path.join(output,'pageago.html')).href+(suffix||'')});
    await until(()=>ev('typeof traceSnapshot==="function"&&traceSnapshot().ready'),'dashboard ready');
  };
  const importData=async(raw,name)=>{
    const file=path.join(profile,name+'.json');fs.writeFileSync(file,JSON.stringify(raw));
    const {root}=await cmd('DOM.getDocument');const {nodeId}=await cmd('DOM.querySelector',{nodeId:root.nodeId,selector:'#import-input'});
    await cmd('DOM.setFileInputFiles',{nodeId,files:[file]});await until(()=>ev('document.querySelector("#import-input").value===""'),'import complete');
  };
  const keyboard=async key=>{const native=key==='Enter'?{code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13,text:'\r',unmodifiedText:'\r'}:{};await cmd('Input.dispatchKeyEvent',{type:'keyDown',key,...native});await cmd('Input.dispatchKeyEvent',{type:'keyUp',key,...native});};
  const chooseYear=year=>ev(`(()=>{const s=document.querySelector('select.heatmap-year-select');s.value=${JSON.stringify(String(year))};s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  const daySelector=value=>`.heatmap-day[data-date="${value}"]`;
  const dayInfo=value=>ev(`(()=>{const n=document.querySelector(${JSON.stringify(daySelector(value))});return n?{level:Number(n.dataset.level),disabled:n.disabled,label:n.getAttribute('aria-label'),row:n.getBoundingClientRect().y,column:n.getBoundingClientRect().x}:null;})()`);
  const hover=async selector=>{
    await ev(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center',behavior:'instant'})`);
    const point=await ev(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',...point});await pause(50);
    return ev('document.querySelector(".heatmap-tooltip").textContent');
  };
  const screenshot=async name=>{
    await ev('document.activeElement?.blur();document.querySelector("#activity-heatmap").scrollIntoView({block:"center",behavior:"instant"})');
    await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',x:5,y:5});await until(()=>ev('document.querySelector("#toast").hidden'),'transient import notice dismissed');await pause(160);
    const clip=await ev('(()=>{const r=document.querySelector("#activity-heatmap").getBoundingClientRect();return {x:Math.max(0,r.x+scrollX-24),y:Math.max(0,r.y+scrollY-24),width:r.width+48,height:r.height+48,scale:1};})()');
    const image=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip});fs.writeFileSync(path.join(output,name+'.png'),Buffer.from(image.data,'base64'));
  };
  const rememberMain=()=>ev('window.__heatmapMain={date:traceSnapshot().date,view:traceSnapshot().viewport,blocks:[...document.querySelectorAll("#scene .block")],tags:[...document.querySelectorAll("#scene .event-tag")]};true');
  const unchangedMain=async label=>{
    assert.equal(await ev('traceSnapshot().date===window.__heatmapMain.date&&JSON.stringify(traceSnapshot().viewport)===JSON.stringify(window.__heatmapMain.view)'),true,label+': main date and camera retained');
    assert.equal(await ev('[...document.querySelectorAll("#scene .block")].every((n,i)=>n===window.__heatmapMain.blocks[i])&&document.querySelectorAll("#scene .block").length===window.__heatmapMain.blocks.length'),true,label+': interval DOM retained');
    assert.equal(await ev('[...document.querySelectorAll("#scene .event-tag")].every((n,i)=>n===window.__heatmapMain.tags[i])&&document.querySelectorAll("#scene .event-tag").length===window.__heatmapMain.tags.length'),true,label+': tag DOM retained');
  };

  await cmd('Page.enable');await cmd('Runtime.enable');await cmd('Network.enable');
  await cmd('Emulation.setTimezoneOverride',{timezoneId:'Asia/Shanghai'});
  await cmd('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});
  await cmd('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await load();
  assert.ok(await ev('document.querySelector("#activity-heatmap").getBoundingClientRect().top>=document.querySelector("#circular-stats").getBoundingClientRect().bottom'),'annual heatmap is beneath the circular overview');
  assert.equal(await ev('document.querySelector(".heatmap-grid").getAttribute("role")'),'grid');
  await importData(fixture,'calendar-fixture');
  let s=await snapshot();assert.equal(s.mode,'import');assert.equal(s.date,'2026-11-11');
  assert.equal(s.heatmap.year,2026);assert.equal(s.heatmap.days,365);assert.equal(s.heatmap.totalMs,455*60000);assert.equal(s.heatmap.records,8);assert.equal(s.heatmap.pages,6);assert.equal(s.heatmap.availableDays,6);
  assert.equal(await ev('document.querySelectorAll(".heatmap-day[data-date]").length'),365,'each calendar date appears once');
  assert.equal(await ev('[...document.querySelectorAll(".heatmap-day[data-date]")].every(n=>n.dataset.date.startsWith("2026-"))'),true,'padding never masquerades as an adjacent-year day');
  for(const [date,level] of [['2026-11-03',0],['2026-11-11',1],['2026-11-05',2],['2026-11-02',3],['2026-11-08',4]])assert.equal((await dayInfo(date)).level,level,'fixed activity threshold for '+date);
  const colors=await ev(`[${['2026-11-03','2026-11-11','2026-11-05','2026-11-02','2026-11-08'].map(d=>`getComputedStyle(document.querySelector(${JSON.stringify(daySelector(d))})).backgroundColor`).join(',')}]`);
  assert.equal(new Set(colors).size,5,'the five intensity levels have visibly distinct solid colors');
  assert.equal((await dayInfo('2026-12-31')).disabled,true,'future days cannot navigate to an unavailable future date');
  const jan1=await dayInfo('2026-01-01'),jan2=await dayInfo('2026-01-02'),jan5=await dayInfo('2026-01-05');
  assert.ok(Math.abs(jan1.column-jan2.column)<.1&&jan2.row>jan1.row,'days descend within the Monday-based week');
  assert.ok(jan5.column>jan1.column&&jan5.row<jan1.row,'the next Monday begins the following column');
  checks.push('local calendar dates, fixed five-level activity colors, future states and year-clipped union statistics');

  await rememberMain();
  const usedTooltip=await hover(daySelector('2026-11-02'));
  assert.ok(/11月2日|11-02/.test(usedTooltip),'hover identifies the selected date');
  assert.ok(/2\s*小时|120\s*分|2\s*时/.test(usedTooltip),'hover shows the union duration rather than the summed overlap');
  assert.ok(/3\s*个网页|3\s*网页/.test(usedTooltip)&&/3\s*段/.test(usedTooltip),'hover includes page and interval counts');
  const emptyTooltip=await hover(daySelector('2026-11-03'));
  assert.ok(/无记录|没有采集/.test(emptyTooltip),'an absent date is reported as missing data');
  assert.equal(/0\s*(小时|分钟|分)\s*(使用|活动)/.test(emptyTooltip),false,'missing data is not claimed to be zero use');
  await unchangedMain('heatmap hovering');
  checks.push('daily hover shows real statistics and explicitly distinguishes absent records');

  await ev(`document.querySelector(${JSON.stringify(daySelector('2026-11-05'))}).focus({preventScroll:true})`);
  await keyboard('ArrowLeft');assert.equal(await ev('document.activeElement.dataset.date'),'2026-10-29');await unchangedMain('keyboard focus movement');
  await keyboard('ArrowRight');await keyboard('ArrowUp');assert.equal(await ev('document.activeElement.dataset.date'),'2026-11-04');
  await keyboard('ArrowDown');await keyboard('Home');assert.equal(await ev('document.activeElement.dataset.date'),'2026-11-02');
  await keyboard('End');assert.equal(await ev('document.activeElement.dataset.date'),'2026-11-08');
  await ev(`document.querySelector(${JSON.stringify(daySelector('2026-01-01'))}).focus({preventScroll:true})`);await keyboard('Home');assert.equal(await ev('document.activeElement.dataset.date'),'2026-01-01','Home clamps to the first in-year day of a partial calendar week');await keyboard('End');assert.equal(await ev('document.activeElement.dataset.date'),'2026-01-04','End reaches the actual in-year end of the partial week');
  await ev(`document.querySelector(${JSON.stringify(daySelector('2026-11-08'))}).focus({preventScroll:true})`);
  assert.equal(await ev(`document.querySelectorAll('.heatmap-day[tabindex="0"]').length`),1,'the daily grid has one roving tab stop');
  assert.equal(await ev(`document.querySelectorAll('.heatmap-week[tabindex="0"]').length`),1,'the weekly strip also has one roving tab stop');
  await keyboard('Enter');await until(()=>ev('traceSnapshot().date==="2026-11-08"'),'Enter opens the focused date');await settled();s=await snapshot();assert.equal(s.date,'2026-11-08');assert.equal(s.circularStats.mode,'day');assert.equal(s.circularStats.unionMs,255*60000);
  assert.equal(s.heatmap.selectedDate,'2026-11-08');
  await click('.event-tag:not([hidden])');assert.equal((await snapshot()).drawer,1,'existing page detail access remains available');await click('#close-inspector');
  checks.push('calendar keyboard navigation keeps focus separate from navigation; Enter links to the daily axis and circle');

  const weekSelector='.heatmap-week[data-week="2026-11-02"]';
  const weekTooltip=await hover(weekSelector);assert.ok(/7\s*小时\s*15\s*分|435\s*分|7\s*时\s*15\s*分/.test(weekTooltip),'the weekly strip shows the actual union duration');
  await rememberMain();await ev(`document.querySelector(${JSON.stringify(weekSelector)}).focus({preventScroll:true})`);await keyboard('ArrowRight');assert.equal(await ev('document.activeElement.dataset.week'),'2026-11-09');await keyboard('ArrowLeft');assert.equal(await ev('document.activeElement.dataset.week'),'2026-11-02');assert.equal(await ev(`document.querySelectorAll('.heatmap-week[tabindex="0"]').length`),1);await unchangedMain('weekly keyboard focus');
  await click(weekSelector);await settled();s=await snapshot();assert.equal(s.circularStats.mode,'week');assert.equal(s.circularStats.unionMs,435*60000);assert.equal(s.circularStats.records,6);assert.equal(s.circularStats.pages,5);assert.equal(s.heatmap.selectedWeek,'2026-11-02');
  assert.ok(s.date>='2026-11-02'&&s.date<='2026-11-08','the week opens an actual day inside that week');
  checks.push('weekly intensity totals count cross-midnight records once and link to the circular week overview');

  await rememberMain();await ev('document.querySelector("select.heatmap-year-select").focus({preventScroll:true})');await keyboard('ArrowLeft');await unchangedMain('focused year selector keyboard');
  await chooseYear(2025);s=await heatmap();assert.equal(s.year,2025);assert.equal(s.totalMs,130*60000);assert.equal(s.records,3);assert.equal(s.availableDays,2);await unchangedMain('year selector');
  await click(daySelector('2025-12-31'));await settled();s=await snapshot();assert.equal(s.date,'2025-12-31');assert.equal(s.circularStats.mode,'day');assert.equal(s.circularStats.unionMs,70*60000);
  await click('#date-next');await settled();assert.equal((await snapshot()).date,'2026-01-01');assert.equal((await heatmap()).year,2026,'main date changes automatically move the heatmap to the new year');
  await importData({schema:'trace.v1',source:'qa-synthetic',sessions:[]},'empty-fixture');s=await heatmap();assert.equal(s.totalMs,0);assert.equal(s.records,0);assert.equal(s.availableDays,0);assert.equal(await ev('[...document.querySelectorAll(".heatmap-day")].every(n=>Number(n.dataset.level)===0)'),true,'an empty import removes every stale intensity');
  await importData(fixture,'fixture-again');assert.equal((await heatmap()).totalMs,455*60000);
  checks.push('year selection, cross-year date linkage and fresh/empty imports retain accurate independent state');

  const dense=[];
  for(let i=0;i<300;i++){
    if(i%3===1)continue;
    const begin=new Date(Date.parse('2026-01-01T08:00:00+08:00')+i*86400000),length=[8,20,45,100,150,270][(i*7)%6]*60000;
    dense.push({id:'overview-'+i,url:`https://example.com/project-${i%12}`,title:'Synthetic research page '+i,start:begin.toISOString(),end:new Date(+begin+length).toISOString()});
  }
  await importData({schema:'trace.v1',source:'synthetic-demo',sessions:dense},'annual-screenshot');
  for(const [width,height] of [[1440,1100],[1920,1080]]){
    await cmd('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    assert.equal(await ev('document.documentElement.scrollWidth<=innerWidth'),true,width+'px page fits without horizontal overflow');
    assert.equal(await ev('[...document.querySelectorAll(".heatmap-day")].every(n=>{const r=n.getBoundingClientRect();return r.width>0&&r.height>0;})'),true,'all daily cells remain visible');
    if(width===1920)await screenshot('pageago-heatmap');
  }
  await load('?embed=timeline');assert.equal((await snapshot()).heatmap,null);assert.equal(await ev('getComputedStyle(document.querySelector("#activity-heatmap")).display'),'none');
  assert.deepEqual(errors,[],'no script exceptions');assert.deepEqual(network.filter(url=>/^https?:/i.test(url)),[],'no external network requests');
  checks.push('1440px/1920px desktop layouts, embedded mode and offline privacy');
  fs.writeFileSync(path.join(output,'pageago-heatmap-qa.json'),JSON.stringify({passed:true,checks,errors,remoteRequests:[]},null,2));
  console.log('PASS',checks.join('; '));
}catch(error){
  console.error(error.stack);
  if(ev){try{console.error('Snapshot:',await ev('typeof traceSnapshot==="function"?traceSnapshot():null'));}catch{}}
  console.error(diagnostics.slice(-1000));process.exitCode=1;
}finally{
  if(cmd){try{await cmd('Browser.close');}catch{child.kill();}}else child.kill();socket?.close();await pause(400);
  const resolved=path.resolve(profile);if(!resolved.startsWith(path.resolve(output)+path.sep)||!path.basename(resolved).startsWith('.trace-heatmap-'))throw Error('Unsafe heatmap QA cleanup path');
  try{fs.rmSync(resolved,{recursive:true,force:true,maxRetries:5,retryDelay:200});}catch(error){console.error('Owned QA profile retained: '+error.message);}
}
