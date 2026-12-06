// Circular overview integration QA in an isolated Edge profile; synthetic records only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const output=path.resolve('output'),profile=path.join(output,'.trace-circular-'+randomUUID());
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
  session('midnight','https://github.com/shared','2026-10-31T23:50:00','2026-11-01T00:10:00','A shared repository'),
  session('shared','https://github.com/shared','2026-11-02T09:00:00','2026-11-02T10:00:00','A shared repository'),
  session('overlap','https://docs.github.com/guide','2026-11-02T09:30:00','2026-11-02T10:30:00','Documentation'),
  session('paper','https://arxiv.org/abs/example','2026-11-02T11:00:00','2026-11-02T11:30:00','A synthetic paper'),
  session('paper-again','https://arxiv.org/abs/example','2026-11-05T14:00:00','2026-11-05T14:20:00','A synthetic paper'),
  session('video','https://www.bilibili.com/video/example','2026-11-08T16:00:00','2026-11-08T16:40:00','A synthetic video'),
  session('repository-again','https://github.com/shared','2026-11-09T08:00:00','2026-11-09T08:15:00','A shared repository'),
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
  const stats=async()=> (await snapshot()).circularStats;
  const drawer=target=>until(()=>ev(`Math.abs(traceSnapshot().drawer-${target})<.0001`),'inspector '+target);
  const settled=()=>until(()=>ev('Math.abs(traceSnapshot().drawer-Math.round(traceSnapshot().drawer))<.0001&&!traceSnapshot().dateMotion.active'),'detail and date settled');
  const load=async suffix=>{
    await cmd('Page.navigate',{url:pathToFileURL(path.join(output,'pageago.html')).href+(suffix||'')});
    await until(()=>ev('typeof traceSnapshot==="function"&&traceSnapshot().ready'),'dashboard ready');
  };
  const importData=async(raw,name)=>{
    const file=path.join(profile,name+'.json');fs.writeFileSync(file,JSON.stringify(raw));
    const {root}=await cmd('DOM.getDocument');const {nodeId}=await cmd('DOM.querySelector',{nodeId:root.nodeId,selector:'#import-input'});
    await cmd('DOM.setFileInputFiles',{nodeId,files:[file]});await until(()=>ev('document.querySelector("#import-input").value===""'),'import complete');
  };
  const keyboard=async key=>{await cmd('Input.dispatchKeyEvent',{type:'keyDown',key});await cmd('Input.dispatchKeyEvent',{type:'keyUp',key});};
  const selectPeriod=async mode=>{await click(`#circular-stats [data-period="${mode}"]`);assert.equal((await stats()).mode,mode);};
  const screenshot=async name=>{
    await ev('document.activeElement?.blur();document.querySelector("#circular-stats").scrollIntoView({block:"center",behavior:"instant"})');await pause(250);
    const clip=await ev('(()=>{const r=document.querySelector("#circular-stats").getBoundingClientRect();return {x:Math.max(0,r.x+scrollX-28),y:Math.max(0,r.y+scrollY-24),width:r.width+56,height:r.height+48,scale:1};})()');
    const image=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip});fs.writeFileSync(path.join(output,name+'.png'),Buffer.from(image.data,'base64'));
  };
  const stableCamera=async()=>{let previous,count=0;await until(async()=>{const view=(await snapshot()).viewport;count=previous&&view.every((value,index)=>value===previous[index])?count+1:0;previous=view;return count>=4;},'main camera settled');};
  const rememberMain=async()=>{await stableCamera();return ev('(()=>{const s=traceSnapshot();window.__circularMain={date:s.date,view:s.viewport,capsule:s.dateCapsule.values,heatmapDate:s.heatmap.selectedDate,heatmapWeek:s.heatmap.selectedWeek,drawer:s.drawer,detail:document.querySelector("#inspector-content").innerHTML,pages:s.pages,blocks:[...document.querySelectorAll("#scene .block")],tags:[...document.querySelectorAll("#scene .event-tag")]};return true;})()');};
  const unchangedMain=async label=>{
    assert.equal(await ev('traceSnapshot().date===window.__circularMain.date'),true,label+': selected main date unchanged');
    assert.equal(await ev('JSON.stringify(traceSnapshot().viewport)===JSON.stringify(window.__circularMain.view)'),true,label+': main camera unchanged');
    assert.equal(await ev('JSON.stringify(traceSnapshot().dateCapsule.values)===JSON.stringify(window.__circularMain.capsule)'),true,label+': date capsule unchanged');
    assert.equal(await ev('traceSnapshot().heatmap.selectedDate===window.__circularMain.heatmapDate&&traceSnapshot().heatmap.selectedWeek===window.__circularMain.heatmapWeek'),true,label+': heatmap selection unchanged');
    assert.equal(await ev('traceSnapshot().drawer===window.__circularMain.drawer&&document.querySelector("#inspector-content").innerHTML===window.__circularMain.detail'),true,label+': open page details unchanged');
    assert.equal(await ev('traceSnapshot().pages===window.__circularMain.pages'),true,label+': current-day page scope unchanged');
    assert.equal(await ev('[...document.querySelectorAll("#scene .block")].every((n,i)=>n===window.__circularMain.blocks[i])&&document.querySelectorAll("#scene .block").length===window.__circularMain.blocks.length'),true,label+': interval DOM retained');
    assert.equal(await ev('[...document.querySelectorAll("#scene .event-tag")].every((n,i)=>n===window.__circularMain.tags[i])&&document.querySelectorAll("#scene .event-tag").length===window.__circularMain.tags.length'),true,label+': tag DOM retained');
  };
  await cmd('Page.enable');await cmd('Runtime.enable');await cmd('Network.enable');
  await cmd('Emulation.setTimezoneOverride',{timezoneId:'Asia/Shanghai'});
  await cmd('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});
  await cmd('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  await load();
  assert.equal((await stats()).mode,'day');assert.ok(await ev('document.querySelector("#circular-stats").getBoundingClientRect().top>document.querySelector("#daylight-room").getBoundingClientRect().bottom'),'circular overview is below the existing room image');
  await importData(fixture,'calendar-fixture');
  let s=await snapshot();assert.equal(s.mode,'import');assert.equal(s.date,'2026-11-11');assert.equal(s.circularStats.anchor,s.date);assert.equal(s.circularStats.unionMs,10*60000);assert.equal(s.circularStats.unionMs,s.activeMs);assert.equal(s.circularStats.pages,1);assert.equal(s.circularStats.records,1);assert.equal(s.circularStats.sites,1);
  assert.equal(await ev('document.querySelector("#circular-stats").getAttribute("aria-label").includes("示例数据")'),false,'import is not mixed with the demo');
  checks.push('day summary mirrors the imported local day without demo contamination');
  const statsPrevious='.circular-period button:first-child',statsNext='.circular-period button:last-child';
  await rememberMain();
  await click(statsPrevious);assert.equal((await stats()).anchor,'2026-11-10');await unchangedMain('previous overview day');
  await click(statsNext);assert.equal((await stats()).anchor,'2026-11-11');await unchangedMain('next overview day');
  await rememberMain();
  await selectPeriod('week');s=await stats();assert.equal(s.unionMs,25*60000);assert.equal(s.availableDays,2);assert.equal(s.elapsedDays,7);assert.equal(s.pages,2);assert.equal(s.records,2);
  assert.equal(await ev('document.querySelector(".circular-coverage").textContent'),'2 / 7 天有记录');await unchangedMain('week switch');
  await click(statsPrevious);s=await stats();assert.equal(new Date(s.start).toISOString(),'2026-11-01T16:00:00.000Z');assert.equal(s.unionMs,180*60000);await unchangedMain('previous overview week');
  await click(statsNext);s=await stats();assert.equal(new Date(s.start).toISOString(),'2026-11-08T16:00:00.000Z');assert.equal(s.unionMs,25*60000);await unchangedMain('next overview week');
  await selectPeriod('month');s=await stats();assert.equal(s.unionMs,215*60000);assert.equal(s.records,8);assert.equal(s.pages,5);assert.equal(s.sites,4);assert.equal(s.availableDays,6);await unchangedMain('month switch');
  await click(statsPrevious);s=await stats();assert.equal(new Date(s.start).toISOString(),'2026-09-30T16:00:00.000Z');assert.equal(s.unionMs,10*60000);await unchangedMain('previous overview month');
  await click(statsNext);s=await stats();assert.equal(new Date(s.start).toISOString(),'2026-10-31T16:00:00.000Z');assert.equal(s.unionMs,215*60000);await unchangedMain('next overview month');
  checks.push('daily, weekly and monthly arrows change only the overview; main date, camera, capsule, page scope, heatmap and page details stay unchanged');
  assert.equal(await ev(`document.querySelectorAll('.circular-site[data-domain="github.com"]').length`),1,'PSL groups github.com and docs.github.com together');
  assert.equal(await ev(`document.querySelector('.circular-site[data-domain="github.com"] .circular-site-value').textContent`),'1 小时 55 分','site durations use union, including clipped midnight activity');
  assert.equal(await ev('[...document.querySelectorAll(".circular-arc")].every(n=>!!n.getAttribute("d")&&!/NaN|Infinity/.test(n.getAttribute("d")))'),true,'all drawn arcs have finite interval geometry');
  assert.equal(await ev('[...document.querySelectorAll(".circular-arc")].every(n=>getComputedStyle(n).strokeLinecap==="butt")'),true,'tiny month arcs keep flat ends instead of round dots');
  assert.equal(await ev('document.querySelector(".circular-coverage").title.includes("不能据此判断当天没有使用浏览器")'),true,'missing days do not claim zero browser use');
  checks.push('week/month use all dates, local midnight clipping, URL deduplication, PSL grouping and union time');
  await click('.circular-site[data-domain="github.com"]');
  assert.equal((await stats()).selectedDomain,'github.com');
  assert.equal(await ev('[...document.querySelectorAll(".circular-arc")].every(n=>n.hasAttribute("data-match")===(n.dataset.domain==="github.com"))'),true,'every arc for the selected site is highlighted');
  assert.equal(await ev('document.querySelector(".circular-total").getAttribute("aria-label")'),'1 小时 55 分');
  await click('.circular-site[data-domain="github.com"]');assert.equal((await stats()).selectedDomain,'');assert.equal(await ev('document.querySelector(".circular-chart").hasAttribute("data-filter")'),false);await unchangedMain('website highlight');
  checks.push('site selection highlights all matching arcs, updates totals, and toggles off');
  // The source date is already selected globally, but the overview is browsing
  // another anchor in the same month. Explicit drill-down must still resync it.
  await click(statsPrevious);assert.equal(new Date((await stats()).start).toISOString(),'2026-09-30T16:00:00.000Z');
  await click('.heatmap-day[data-date="2026-11-11"]');await settled();s=await stats();
  assert.equal((await snapshot()).date,'2026-11-11');assert.equal(s.anchor,'2026-11-11');assert.equal(s.mode,'day','clicking the already selected heatmap day explicitly returns a locally browsed overview to that day');
  await click(statsNext);
  assert.equal((await stats()).anchor,'2026-11-12');
  await selectPeriod('month');
  const svgSelector='#circular-stats .circular-chart > svg';
  await ev(`document.querySelector(${JSON.stringify(svgSelector)}).focus({preventScroll:true})`);await keyboard('End');await keyboard('Enter');await settled();await drawer(1);
  s=await snapshot();assert.equal(s.date,'2026-11-11');assert.equal(s.circularStats.anchor,'2026-11-11','drill-down to the already selected global day resynchronizes the local overview anchor');
  assert.equal(await ev('document.querySelector(".detail-session[aria-pressed=true]").dataset.session'),'design');
  // A locally browsed month may change while the main page's details and zoom remain.
  await until(()=>ev('Math.abs(traceSnapshot().viewport[0]-traceSnapshot().bounds[0])>1'),'visit camera zoom');
  await rememberMain();await click(statsPrevious);await unchangedMain('overview month while details are open');await click(statsNext);await unchangedMain('return overview month while details are open');
  await click('#return-original-view');await drawer(0);await settled();await until(()=>ev('Math.abs(traceSnapshot().zoom-1)<.0001'),'return after same-day drill-down');
  checks.push('same-day drill-down explicitly resynchronizes the overview; browsing periods retains an open page detail and its zoom');
  await cmd('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});await screenshot('pageago-circular-month');
  assert.equal(await ev('document.documentElement.scrollWidth<=innerWidth'),true,'1920px page has no horizontal overflow');
  await ev(`document.querySelector(${JSON.stringify(svgSelector)}).focus({preventScroll:true})`);
  await keyboard('Home');
  assert.equal(await ev('document.querySelector(".circular-context-title").textContent'),'A shared repository');
  await keyboard('Enter');await settled();await drawer(1);s=await snapshot();assert.equal(s.date,'2026-11-01');assert.equal(s.drawer,1);assert.equal(s.circularStats.anchor,s.date);assert.equal(await ev('document.querySelector(".detail-session[aria-pressed=true]").dataset.session'),'midnight');
  assert.ok(s.zoom>1,'the main timeline zooms to the selected visit');
  assert.equal(await ev('document.querySelector("#return-original-view").hidden'),false);
  await click('#return-original-view');await drawer(0);await settled();assert.equal((await snapshot()).drawer,0);
  await until(()=>ev('Math.abs(traceSnapshot().zoom-1)<.0001'),'return to original overview');
  checks.push('keyboard selection crosses into the correct day and keeps the inspector open; return restores the overview');
  await selectPeriod('week');await rememberMain();await click(statsNext);await settled();assert.equal((await snapshot()).date,'2026-11-01');assert.equal((await stats()).unionMs,180*60000);assert.equal((await stats()).availableDays,3);await unchangedMain('next overview week after cross-day drill-down');
  await selectPeriod('day');assert.equal((await stats()).unionMs,120*60000);
  await ev(`document.querySelector(${JSON.stringify(svgSelector)}).focus({preventScroll:true})`);await keyboard('Home');await keyboard('Enter');await settled();await drawer(1);assert.equal((await snapshot()).date,'2026-11-02');
  await click('#return-original-view');await drawer(0);await settled();await until(()=>ev('Math.abs(traceSnapshot().zoom-1)<.0001'),'return after local-day drill-down');
  assert.equal((await snapshot()).activeMs,(await stats()).unionMs);
  await cmd('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});await screenshot('pageago-circular-overview');
  assert.equal(await ev('document.documentElement.scrollWidth<=innerWidth'),true,'1440px page has no horizontal overflow');
  const hoverRing=async(minutes,radius)=>{
    const p=await ev(`(()=>{const r=document.querySelector(${JSON.stringify(svgSelector)}).getBoundingClientRect(),a=${minutes}/1440*Math.PI*2;return {x:r.left+(240+Math.sin(a)*${radius})/480*r.width,y:r.top+(240-Math.cos(a)*${radius})/480*r.height};})()`);
    await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',...p});return p;
  };
  await hoverRing(585,168.25);assert.equal(await ev('document.querySelector(".circular-context-title").textContent'),'A shared repository','inner overlapping lane resolves its actual page');
  await hoverRing(585,179.75);assert.equal(await ev('document.querySelector(".circular-context-title").textContent'),'Documentation','outer overlapping lane resolves its actual page');
  const emptyLane=await hoverRing(670,179.75);assert.equal(await ev('document.querySelector(".circular-context-title")'),null,'a blank lane does not select a page from another radial lane');
  await cmd('Input.dispatchMouseEvent',{type:'mousePressed',...emptyLane,button:'left',clickCount:1});await cmd('Input.dispatchMouseEvent',{type:'mouseReleased',...emptyLane,button:'left',clickCount:1});assert.equal((await snapshot()).drawer,0,'empty radial lane click does not open a stale visit');
  await hoverRing(670,168.25);assert.equal(await ev('document.querySelector(".circular-context-title").textContent'),'A synthetic paper','the populated lane is still reachable at the same time');
  checks.push('pointer hit testing distinguishes overlapping radial lanes and leaves empty lanes unselected');
  await click('#date-next');await settled();assert.equal((await snapshot()).date,'2026-11-03');s=await stats();assert.equal(s.anchor,'2026-11-03');assert.equal(s.records,0);assert.equal(s.unionMs,0);assert.equal(await ev('document.querySelector(".circular-total").textContent'),'—');assert.equal(await ev('document.querySelectorAll(".circular-arc").length'),0);
  checks.push('an explicit global date change reanchors the overview; absent days show no fabricated use');
  await importData({schema:'trace.v1',source:'qa-synthetic',sessions:[]},'empty-fixture');s=await stats();assert.equal(s.records,0);assert.equal(s.sites,0);assert.equal(s.pages,0);assert.equal(s.unionMs,0);
  await selectPeriod('month');assert.equal((await stats()).availableDays,0);assert.equal(await ev('document.querySelector(".circular-total").textContent'),'—');assert.equal(await ev('document.querySelectorAll(".circular-site").length'),0);
  await importData(fixture,'fixture-again');assert.equal((await stats()).unionMs,215*60000,'a fresh import recomputes the retained month mode');
  checks.push('empty and subsequent imports recompute statistics without retaining stale sites');
  // Exercise independent refreshes without importing data or moving the main page.
  const localState=await ev(`(()=>{
    const root=document.createElement('section'),data=${JSON.stringify(fixture)};
    const overview=TraceCircularStats.create({root,siteIdentity:host=>({domain:host,name:host}),siteMeta:()=>({color:'#63865c'}),siteIcon:()=>document.createElement('span'),onLocate(){throw Error('Local period browsing must not locate a main-axis visit');},reduced:{matches:true}});
    const back=()=>root.querySelector('.circular-period button:first-child').click(),forward=()=>root.querySelector('.circular-period button:last-child').click();
    const periodKey=()=>new Date(overview.snapshot().start).toLocaleDateString('sv-SE');
    overview.update({data,date:'2026-11-11'});overview.setPeriod('month');back();
    const browsed=overview.snapshot().anchor;
    const refreshed=structuredClone(data);refreshed.sessions.push({id:'refresh',url:'https://example.com/refresh',title:'Newly saved synthetic activity',start:'2026-10-20T09:00:00+08:00',end:'2026-10-20T09:30:00+08:00'});
    overview.update({data:refreshed,date:'2026-11-11'});
    const refresh={anchor:overview.snapshot().anchor,expectedAnchor:browsed,month:periodKey(),unionMs:overview.snapshot().unionMs};
    overview.update({data:refreshed,date:'2026-11-11',followDate:true});
    const explicit={anchor:overview.snapshot().anchor,month:periodKey()};
    back();overview.update({data:refreshed,date:'2026-11-12'});
    const external={anchor:overview.snapshot().anchor,month:periodKey()};
    overview.update({data:refreshed,date:'2026-01-15',followDate:true});back();
    const previousYear=periodKey();forward();const returnYear=periodKey();
    overview.update({data:refreshed,date:'2026-01-01',followDate:true});overview.setPeriod('week');
    const boundaryWeek=periodKey();back();const previousWeek=periodKey();forward();const returnWeek=periodKey();
    const now=new Date(),today=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');
    overview.update({data:refreshed,date:today,followDate:true});
    const future=['day','week','month'].map(mode=>{overview.setPeriod(mode);return {mode,disabled:root.querySelector('.circular-period button:last-child').disabled};});
    return {refresh,explicit,external,previousYear,returnYear,boundaryWeek,previousWeek,returnWeek,future};
  })()`);
  assert.equal(localState.refresh.anchor,localState.refresh.expectedAnchor);assert.equal(localState.refresh.month,'2026-10-01');assert.equal(localState.refresh.unionMs,40*60000,'newly saved intervals are recomputed inside the browsed month');
  assert.deepEqual(localState.explicit,{anchor:'2026-11-11',month:'2026-11-01'});assert.deepEqual(localState.external,{anchor:'2026-11-12',month:'2026-11-01'});
  assert.equal(localState.previousYear,'2025-12-01');assert.equal(localState.returnYear,'2026-01-01');
  assert.equal(localState.boundaryWeek,'2025-12-29');assert.equal(localState.previousWeek,'2025-12-22');assert.equal(localState.returnWeek,'2025-12-29');
  assert.ok(localState.future.every(value=>value.disabled),'next is disabled in the current day, week and month');
  checks.push('same-date data refresh retains the browsed period; explicit date actions resynchronize; month/year and week boundaries remain local and future periods stay disabled');
  const tinyStart=Date.parse('2026-11-11T10:00:00+08:00');
  const tinySessions=[1,10,100,500].map((length,i)=>({id:'tiny-'+i,url:`https://example.com/tiny-${i}`,title:`A synthetic ${length}ms interval`,start:new Date(tinyStart+i*1000).toISOString(),end:new Date(tinyStart+i*1000+length).toISOString()}));
  await importData({schema:'trace.v1',source:'qa-synthetic',sessions:tinySessions},'tiny-month-arc');
  assert.equal((await stats()).unionMs,611);
  assert.equal(await ev('[...document.querySelectorAll(".circular-arc")].every(n=>getComputedStyle(n).strokeLinecap==="butt"&&n.getTotalLength()<.5)'),true,'an extremely short recorded interval never becomes a full circle or a round-ended marker');
  checks.push('subsecond month arcs preserve short geometry and flat caps');
  await load('?embed=timeline');assert.equal((await snapshot()).circularStats,null);assert.equal(await ev('getComputedStyle(document.querySelector("#circular-stats")).display'),'none');
  checks.push('embedded main-timeline mode omits the statistics module');
  assert.deepEqual(errors,[],'no script exceptions');assert.deepEqual(network.filter(url=>/^https?:/i.test(url)),[],'no external network requests');
  checks.push('1440px and 1920px layouts fit, with no script errors or external requests');
  fs.writeFileSync(path.join(output,'pageago-circular-qa.json'),JSON.stringify({passed:true,checks,errors,remoteRequests:[]},null,2));
  console.log('PASS',checks.join('; '));
}catch(error){
  console.error(error.stack);
  if(ev){try{console.error('Snapshot:',await ev('typeof traceSnapshot==="function"?traceSnapshot():null'));}catch{}}
  console.error(diagnostics.slice(-1000));process.exitCode=1;
}finally{
  if(cmd){try{await cmd('Browser.close');}catch{child.kill();}}else child.kill();socket?.close();await pause(400);
  const resolved=path.resolve(profile);if(!resolved.startsWith(path.resolve(output)+path.sep)||!path.basename(resolved).startsWith('.trace-circular-'))throw Error('Unsafe circular QA cleanup path');
  try{fs.rmSync(resolved,{recursive:true,force:true,maxRetries:5,retryDelay:200});}catch(error){console.error('Owned QA profile retained: '+error.message);}
}
