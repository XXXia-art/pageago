/* Local-only circular timeline. No fetches, inferred visits, or missing-day fills. */
(() => {
  'use strict';
  const NS='http://www.w3.org/2000/svg',TAU=Math.PI*2;
  const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  const svg=(tag,attributes={})=>{const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attributes))n.setAttribute(k,v);return n;};
  const dateKey=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const dateAt=s=>new Date(s+'T12:00:00');
  const clock=t=>new Date(t).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});
  const fmtDate=t=>new Date(t).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'});
  const point=(angle,r)=>[240+Math.sin(angle)*r,240-Math.cos(angle)*r];
  const path=(a,b,r)=>{
    if(b-a<1e-9)return '';
    // Near-coincident SVG arc endpoints can lose precision. A tangent chord keeps
    // subpixel records at their actual length, without adding a minimum duration.
    if(b-a<.001)return `M${point(a,r)}L${point(b,r)}`;
    if(b-a>TAU-.00001){const p=point(a,r),m=point(a+Math.PI,r);return `M${p}A${r},${r} 0 0 1 ${m}A${r},${r} 0 0 1 ${p}`;}
    return `M${point(a,r)}A${r},${r} 0 ${b-a>Math.PI?1:0} 1 ${point(b,r)}`;
  };
  function shortDuration(ms){const minutes=Math.floor(ms/60000);if(minutes<1)return ms>0?`${Math.max(1,Math.floor(ms/1000))} 秒`:'0 分';return minutes>=60?`${Math.floor(minutes/60)} 小时${minutes%60?' '+minutes%60+' 分':''}`:`${minutes} 分`;}
  function create({root,siteIdentity,siteMeta,siteIcon,onLocate,reduced}){
    if(!root)return {update(){},setPeriod(){},snapshot(){return null;}};
    let mode='day',anchor='',mainDate='',data=null,summary=null,selectedDomain='',lastSignature='',currentHit=null,ringLanes=1,ringSegments=[];
    let activityCutoff, calendarTimer;
    const heading=node('header','circular-heading'),title=node('h2','','活动概览'),tabs=node('div','circular-tabs');
    tabs.setAttribute('role','group');tabs.setAttribute('aria-label','统计范围');
    const tabButtons=['day','week','month'].map((value,i)=>{const b=node('button','',['日','周','月'][i]);b.type='button';b.dataset.period=value;b.setAttribute('aria-pressed',value===mode);b.onclick=()=>{if(mode===value)return;mode=value;selectedDomain='';draw(true);};tabs.append(b);return b;});
    heading.append(title,tabs);
    const period=node('div','circular-period');
    function arrow(direction,label){const b=node('button');b.type='button';b.setAttribute('aria-label',label);b.append(svg('svg',{viewBox:'0 0 24 24'}));b.firstChild.append(svg('path',{d:direction<0?'m14 6-6 6 6 6':'m10 6 6 6-6 6',fill:'none',stroke:'currentColor','stroke-width':1.7}));return b;}
    const previous=arrow(-1,'上一个统计周期'),next=arrow(1,'下一个统计周期'),periodLabel=node('p','circular-period-label');
    period.append(previous,periodLabel,next);
    const body=node('div','circular-body'),chart=node('div','circular-chart'),ring=svg('svg',{viewBox:'0 0 480 480',role:'group',tabindex:0,'aria-label':'圆形活动时间轴','aria-description':'左右方向键查看已记录区间，Enter 定位到主时间轴，Escape 清除提示。'});
    const center=node('div','circular-center'),metricLabel=node('p','circular-metric-label','前台活动'),total=node('p','circular-total'),count=node('p','circular-count');
    total.setAttribute('aria-live','polite');
    const selection=node('button','circular-selection');selection.type='button';selection.hidden=true;selection.setAttribute('aria-label','清除网站选择');selection.onclick=()=>selectSite('');
    center.append(metricLabel,total,count,selection);
    const context=node('div','circular-context');context.setAttribute('aria-live','off');
    chart.append(ring,center,context);
    const sites=node('div','circular-sites'),sitesHeader=node('div','circular-sites-header'),siteHeading=node('h3','','网站'),siteCount=node('span'),list=node('div','circular-site-list'),coverage=node('p','circular-coverage');
    list.setAttribute('role','group');list.setAttribute('aria-label','网站活动统计');
    sitesHeader.append(siteHeading,siteCount);sites.append(sitesHeader,list,coverage);body.append(chart,sites);root.append(heading,period,body);
    function metric(ms){
      total.replaceChildren();total.classList.toggle('is-empty',!ms);
      if(!ms){total.textContent='—';total.setAttribute('aria-label','没有采集到记录');return;}
      const mins=Math.floor(ms/60000),hours=Math.floor(mins/60);
      for(const [value,unit] of hours?[[hours,'时'],[mins%60,'分']]:mins?[[mins,'分']]:[[Math.max(1,Math.floor(ms/1000)),'秒']])total.append(document.createTextNode(String(value)),node('span','',unit));
      total.setAttribute('aria-label',shortDuration(ms));
    }
    function selectSite(domain){
      selectedDomain=domain;
      const entry=summary.sites.find(s=>s.domain===domain);if(!entry)selectedDomain='';
      if(selectedDomain){chart.dataset.filter=selectedDomain;sites.dataset.filter=selectedDomain;}else{delete chart.dataset.filter;delete sites.dataset.filter;}
      for(const p of ring.querySelectorAll('.circular-arc'))p.toggleAttribute('data-match',p.dataset.domain===selectedDomain);
      for(const b of list.querySelectorAll('.circular-site'))b.setAttribute('aria-pressed',b.dataset.domain===selectedDomain);
      metric(entry?.unionMs??summary.unionMs);
      count.textContent=`${entry?.pages??summary.pages} 个网页 · ${entry?.records??summary.records} 段区间`;
      metricLabel.textContent=entry?.name||'前台活动';
      selection.hidden=!selectedDomain;selection.replaceChildren();
      if(selectedDomain){selection.append(node('span','','全部网站'),svg('svg',{viewBox:'0 0 24 24'}));selection.lastChild.append(svg('path',{d:'m7 7 10 10M17 7 7 17',fill:'none',stroke:'currentColor','stroke-width':1.5}));}
      root.dataset.selectedSite=selectedDomain;
    }
    function showContext(item,at,{keyboard=false}={}){
      currentHit=item?{item,at,keyboard}:null;context.replaceChildren();
      if(item)context.append(siteIcon(item.host,item.url),node('span','circular-context-title',item.title||item.host));
      const label=node('time','',mode==='day'?clock(at):`${fmtDate(at)} ${clock(at)}`);label.dateTime=new Date(at).toISOString();context.append(label);context.toggleAttribute('data-visible',true);
      ring.style.cursor=item?'pointer':'crosshair';
    }
    function clearContext(){currentHit=null;context.removeAttribute('data-visible');}
    function updateCalendar(now) {
      if (!summary) return;
      next.disabled = summary.period.end > now;
      let elapsedDays = 0;
      for (const day of summary.days) {
        day.future = day.start > now;
        if (!day.future) elapsedDays++;
      }
      summary.elapsedDays = elapsedDays;
      const label = mode === 'day' ? '' : `${summary.availableDays} / ${elapsedDays} 天有记录`;
      if (coverage.textContent !== label) coverage.textContent = label;
    }
    function scheduleCalendarUpdate() {
      clearTimeout(calendarTimer);
      const now = Date.now();
      updateCalendar(now);
      // The next local day can start sooner or later than 24 hours away.
      const midnight = new Date(now).setHours(24,0,0,0);
      calendarTimer = setTimeout(scheduleCalendarUpdate, Math.max(1,midnight-now));
    }
    function draw(animate=false,{keepSiteFocus=false}={}){
      if(!data||!anchor)return;
      const now = Date.now();
      summary=TraceCircularStatsCore.summarize(data.sessions,anchor,mode,{siteIdentity,activityCutoff,now});
      const p=summary.period,span=p.end-p.start;
      for(const b of tabButtons)b.setAttribute('aria-pressed',b.dataset.period===mode);
      periodLabel.textContent=p.label;
      root.dataset.period=mode;root.dataset.anchor=anchor;root.dataset.totalMs=String(summary.unionMs);
      root.setAttribute('aria-label',`${data.source==='synthetic-demo'?'示例数据，':''}${p.label}浏览活动统计`);
      ring.setAttribute('aria-label',`${p.label}，前台活动 ${shortDuration(summary.unionMs)}，${summary.pages} 个网页。空白表示没有采集到记录。`);
      ring.replaceChildren(svg('circle',{cx:240,cy:240,r:174,class:'circular-track'}),svg('circle',{cx:240,cy:240,r:145,class:'circular-guide'}));
      const ticks=svg('g'),arcs=svg('g');
      const tickTimes=mode==='day'?Array.from({length:Math.ceil(span/1800000)},(_,i)=>p.start+i*1800000):p.days.map(d=>d.start);
      for(let i=0;i<tickTimes.length;i++){
        const at=tickTimes[i],local=new Date(at),angle=(at-p.start)/span*TAU;
        const major=mode!=='day'||local.getMinutes()===0&&local.getHours()%3===0,a=point(angle,195),b=point(angle,major?205:200);
        ticks.append(svg('path',{d:`M${a}L${b}`,class:'circular-tick'+(major?' major':'')}));
        const visible=mode==='day'?major:mode==='week'||i===0||(i+1)%5===0;
        if(visible){const middle=mode==='day'?at:(at+p.days[i].end)/2,xy=point((middle-p.start)/span*TAU,223),text=svg('text',{x:xy[0],y:xy[1]});text.textContent=mode==='day'?clock(at):mode==='week'?['周日','周一','周二','周三','周四','周五','周六'][local.getDay()]:String(local.getDate()).padStart(2,'0');ticks.append(text);}
      }
      // Imported overlapping intervals occupy separate thin lanes, without inflating time.
      const ends=[],groups=new Map();ringSegments=[];
      for(const item of summary.items){let lane=ends.findIndex(t=>t<=item.a);if(lane<0)lane=ends.length;ends[lane]=item.b;ringSegments.push({item,lane});const id=item.domain+'\n'+lane;if(!groups.has(id))groups.set(id,{domain:item.domain,lane,items:[]});groups.get(id).items.push(item);}
      const lanes=Math.max(1,ends.length),width=23/lanes;
      ringLanes=lanes;
      for(const g of groups.values()){
        const r=174-11.5+width*(g.lane+.5),d=g.items.map(item=>path((item.a-p.start)/span*TAU,(item.b-p.start)/span*TAU,r)).join('');
        const arc=svg('path',{d,class:'circular-arc',stroke:siteMeta(g.items[0].host).color});arc.style.setProperty('--ring-width',String(width));arc.dataset.domain=g.domain;arcs.append(arc);
      }
      ring.append(arcs,ticks);
      siteCount.textContent=`${summary.sites.length} 个`;
      const active = document.activeElement;
      const oldIndex = keepSiteFocus && list.contains(active) ? Array.from(list.children).indexOf(active) : -1;
      const focusedSite = oldIndex >= 0 ? active : null;
      const oldScrollTop = focusedSite ? list.scrollTop : 0;
      const before = document.createDocumentFragment();
      let after = null;
      for(const s of summary.sites){
        const b = s.domain === focusedSite?.dataset.domain ? focusedSite : node('button','circular-site');
        b.type='button';b.dataset.domain=s.domain;b.setAttribute('aria-label',`${s.name}，前台活动 ${shortDuration(s.unionMs)}，${s.pages} 个网页；点击突出此网站`);
        b.style.setProperty('--tone',siteMeta(s.host).color);b.style.setProperty('--share',String(summary.unionMs?s.unionMs/summary.unionMs:0));
        b.replaceChildren(siteIcon(s.host,s.url),node('span','circular-site-name',s.name),node('span','circular-site-value',shortDuration(s.unionMs)));
        b.onclick=()=>selectSite(selectedDomain===s.domain?'':s.domain);
        if (b === focusedSite) after = document.createDocumentFragment();
        else (after ?? before).append(b);
      }
      if (after) {
        // Move the other rows around the focused button so it stays connected.
        for (const child of Array.from(list.children)) if (child !== focusedSite) child.remove();
        focusedSite.before(before);
        focusedSite.after(after);
      } else {
        if(!summary.sites.length)before.append(node('p','circular-empty','没有采集到网页记录'));
        list.replaceChildren(before);
      }
      updateCalendar(now);
      coverage.hidden=mode==='day';coverage.title='仅统计已采集到的前台活动。空白日期没有记录，不能据此判断当天没有使用浏览器。重叠区间按并集计算，不代表阅读或专注时长。';
      clearContext();selectSite(selectedDomain);
      for(const a of body.getAnimations())a.cancel();
      if(animate&&!reduced.matches)body.animate([{opacity:.5,transform:'translateY(5px)'},{opacity:1,transform:'translateY(0)'}],{duration:220,easing:'cubic-bezier(.2,.7,.2,1)'});
      if (focusedSite) {
        const target = after ? focusedSite : list.children[Math.min(oldIndex,summary.sites.length-1)];
        if (!after) (target ?? ring).focus({preventScroll:true});
        if (target) {
          list.scrollTop = oldScrollTop;
          const visibleTop = list.getBoundingClientRect().top + list.clientTop;
          const visibleBottom = visibleTop + list.clientHeight;
          const {top,bottom} = target.getBoundingClientRect();
          if (top < visibleTop) list.scrollTop += top - visibleTop;
          else if (bottom > visibleBottom) list.scrollTop += bottom - visibleBottom;
        }
      }
    }
    function navigate(direction){
      if(!summary)return;
      const p=summary.period,d=new Date(direction<0?p.start-1:p.end),today=dateKey(new Date());
      const value=dateKey(d);if(value>today)return;
      anchor=value;selectedDomain='';lastSignature='';draw(true);
    }
    previous.onclick=()=>navigate(-1);next.onclick=()=>navigate(1);
    ring.addEventListener('pointermove',event=>{
      if(!summary)return;
      const bounds=ring.getBoundingClientRect(),x=(event.clientX-bounds.left)/bounds.width*480-240,y=(event.clientY-bounds.top)/bounds.height*480-240;
      const distance=Math.hypot(x,y);if(distance<153||distance>193){clearContext();return;}
      const angle=(Math.atan2(x,-y)+TAU)%TAU,p=summary.period,at=p.start+angle/TAU*(p.end-p.start);
      const lane=Math.floor((distance-162.5)/23*ringLanes);
      const hit=ringSegments.find(({item,lane:row})=>row===lane&&item.a<=at&&item.b>at&&(!selectedDomain||item.domain===selectedDomain));
      showContext(hit?.item||null,at);
    });
    ring.addEventListener('pointerleave',clearContext);
    ring.addEventListener('click',()=>{if(!currentHit)return;const {item,at}=currentHit;onLocate(item,dateKey(new Date(at)));});
    ring.addEventListener('keydown',event=>{
      if(!['ArrowLeft','ArrowRight','Home','End','Enter','Escape'].includes(event.key)||!summary)return;
      event.preventDefault();event.stopPropagation();
      if(event.key==='Escape'){clearContext();return;}
      if(event.key==='Enter'){if(currentHit){const {item,at}=currentHit;onLocate(item,dateKey(new Date(at)));}return;}
      const items=summary.items.filter(s=>!selectedDomain||s.domain===selectedDomain);if(!items.length)return;
      const at=items.indexOf(currentHit?.item),index=event.key==='Home'?0:event.key==='End'?items.length-1:Math.max(0,Math.min(items.length-1,at+(event.key==='ArrowRight'?1:-1)));
      showContext(items[index],items[index].a,{keyboard:true});
    });
    list.addEventListener('keydown',event=>{
      if(!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
      const buttons=[...list.querySelectorAll('button')];if(!buttons.length)return;event.preventDefault();event.stopPropagation();
      const at=buttons.indexOf(document.activeElement),index=event.key==='Home'?0:event.key==='End'?buttons.length-1:Math.max(0,Math.min(buttons.length-1,at+(event.key==='ArrowDown'?1:-1)));buttons[index].focus();
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) scheduleCalendarUpdate();
    });
    scheduleCalendarUpdate();
    function update(value){
      const same=data===value.data;data=value.data;
      const sameCutoff=activityCutoff===value.activityCutoff;activityCutoff=value.activityCutoff;
      // Period browsing is local. Refreshing data must not pull it back to the
      // main timeline; explicit date selection and record location may do so.
      const followDate=!anchor||mainDate!==value.date||value.followDate;
      if(followDate)anchor=value.date;
      mainDate=value.date;
      const signature=`${anchor}|${data.sessions.length}|${data.sessions.at(-1)?.end||''}`;
      if(same&&sameCutoff&&lastSignature===signature)return;
      const hit=!followDate&&document.activeElement===ring&&currentHit?.keyboard?currentHit:null;
      lastSignature=signature;draw(false,{keepSiteFocus:!followDate});
      if(hit){
        const previous=hit.item;
        const item=summary.items.find(item=>item.id===previous.id&&item.url===previous.url&&item.start===previous.start&&
          item.a<=hit.at&&item.b>hit.at&&(!selectedDomain||item.domain===selectedDomain));
        if(item)showContext(item,hit.at,{keyboard:true});
      }
    }
    return {update,setPeriod(value){if(!['day','week','month'].includes(value)||mode===value)return;mode=value;selectedDomain='';draw(true);},snapshot:()=>summary?{mode,anchor,start:summary.period.start,end:summary.period.end,unionMs:summary.unionMs,pages:summary.pages,records:summary.records,sites:summary.sites.length,availableDays:summary.availableDays,elapsedDays:summary.elapsedDays,selectedDomain}:null};
  }
  window.TraceCircularStats={create};
})();
