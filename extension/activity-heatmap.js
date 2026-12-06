/* A local calendar of measured foreground time. Empty cells are missing records. */
(() => {
  'use strict';
  const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  const parse=key=>new Date(key+'T12:00:00');
  const key=d=>`${String(d.getFullYear()).padStart(4,'0')}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const shift=(value,n)=>{const d=parse(value);d.setDate(d.getDate()+n);return key(d);};
  const dateLabel=value=>parse(value).toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'});
  function duration(ms){const mins=Math.floor(ms/60000);return mins>=60?`${Math.floor(mins/60)} 小时${mins%60?' '+mins%60+' 分':''}`:mins?`${mins} 分`:ms>0?`${Math.max(1,Math.floor(ms/1000))} 秒`:'无记录';}
  function create({root,onSelectDay,onSelectWeek}){
    if(!root)return {update(){},snapshot(){return null;}};
    let data=null,date='',year=null,summary=null,focusDate='',weekFocus='',lastData=null,lastDay='',lastYear=null,lastToday='';
    let activityCutoff,lastActivityCutoff;
    const heading=node('header','heatmap-heading'),title=node('h2','','浏览强度'),select=node('select','heatmap-year-select');select.setAttribute('aria-label','热力图年份');
    heading.append(title,select);
    const intro=node('p','heatmap-summary'),scroll=node('div','heatmap-scroll'),calendar=node('div','heatmap-calendar');
    const months=node('div','heatmap-months'),monthRow=node('div','heatmap-row');monthRow.setAttribute('aria-hidden','true');monthRow.append(node('span'),months);
    const mainRow=node('div','heatmap-row'),weekdays=node('div','heatmap-weekdays'),grid=node('div','heatmap-grid');
    weekdays.setAttribute('aria-hidden','true');for(const text of ['一','二','三','四','五','六','日'])weekdays.append(node('span','',text));
    grid.setAttribute('role','grid');grid.setAttribute('aria-label','每天的浏览器前台活动；左右方向键按周移动，上下方向键按天移动，Enter 查看当天');
    mainRow.append(weekdays,grid);
    const weekRow=node('div','heatmap-row heatmap-week-row'),weeks=node('div','heatmap-weeks');weeks.setAttribute('role','group');weeks.setAttribute('aria-label','每周浏览强度');weekRow.append(node('span','heatmap-week-label','每周'),weeks);
    calendar.append(monthRow,mainRow,weekRow);scroll.append(calendar);
    const footer=node('footer','heatmap-footer'),legend=node('div','heatmap-legend');legend.setAttribute('aria-label','每日时长分级：浅色不足30分钟、30分钟到2小时、2到4小时、深色4小时及以上。空格表示无记录。');
    legend.append(node('span','heatmap-legend-label','少'));
    for(let level=1;level<=4;level++){const cell=node('span','heatmap-cell');cell.dataset.level=level;cell.title=['无记录','不足 30 分','30 分 — 2 小时','2 — 4 小时','4 小时及以上'][level];cell.setAttribute('aria-hidden','true');legend.append(cell);}
    legend.append(node('span','heatmap-legend-label','多'));footer.append(legend);
    const tooltip=node('div','heatmap-tooltip');tooltip.id='heatmap-tooltip';tooltip.setAttribute('role','tooltip');tooltip.hidden=true;
    root.append(heading,intro,scroll,footer,tooltip);
    function hide(){tooltip.hidden=true;for(const n of grid.querySelectorAll('[aria-describedby]'))n.removeAttribute('aria-describedby');for(const n of weeks.querySelectorAll('[aria-describedby]'))n.removeAttribute('aria-describedby');}
    function show(button,entry,weekRange){
      hide();
      tooltip.replaceChildren();
      tooltip.append(node('strong','',weekRange?.label??dateLabel(entry.key)));
      tooltip.append(node('span','',entry.hasRecords?`${duration(entry.unionMs)} · ${entry.pages} 个网页 · ${entry.records} 段区间`:'没有采集到记录'));
      if(weekRange&&entry.hasRecords)tooltip.append(node('span','',`${entry.availableDays} / ${entry.elapsedDays} 天有记录`));
      if(weekRange?.full)tooltip.append(node('span','',`查看完整周 ${weekRange.full}`));
      tooltip.hidden=false;button.setAttribute('aria-describedby',tooltip.id);
      const box=button.getBoundingClientRect(),width=tooltip.offsetWidth,height=tooltip.offsetHeight;
      tooltip.style.left=Math.max(10,Math.min(innerWidth-width-10,box.left+box.width/2-width/2))+'px';
      tooltip.style.top=(box.top-height-9>=10?box.top-height-9:box.bottom+9)+'px';
    }
    function availableYears(){
      const result=new Set([parse(date).getFullYear(),new Date().getFullYear()]);
      for(const s of data.sessions){for(const t of [s.start,s.end]){const y=new Date(t).getFullYear();if(Number.isFinite(y)&&y<=new Date().getFullYear())result.add(y);}}
      return [...result].sort((a,b)=>b-a);
    }
    function markSelection(){
      const week=summary?.weeks.find(w=>w.startKey<=date&&w.endKey>date);
      for(const b of grid.querySelectorAll('button')){const selected=b.dataset.date===date;b.toggleAttribute('data-selected',selected);b.setAttribute('aria-selected',String(selected));}
      for(const b of weeks.children){const selected=b.dataset.week===week?.startKey;b.toggleAttribute('data-selected',selected);b.setAttribute('aria-pressed',String(selected));}
    }
    function draw(){
      const activeDay=document.activeElement.closest('.heatmap-day')?.dataset.date,activeWeek=document.activeElement.closest('.heatmap-week')?.dataset.week;
      hide();summary=TraceActivityHeatmapCore.summarize(data.sessions,year,{activityCutoff});
      const dayMap=new Map(summary.days.map(d=>[d.key,d])),weekCount=summary.weeks.length;
      calendar.style.setProperty('--heat-columns',String(weekCount));grid.setAttribute('aria-rowcount',String(weekCount));grid.setAttribute('aria-colcount','7');
      grid.replaceChildren();months.replaceChildren();weeks.replaceChildren();
      const years=availableYears();select.replaceChildren();for(const y of years){const option=node('option','',`${y} 年`);option.value=y;select.append(option);}select.value=year;
      intro.replaceChildren();
      if(summary.availableDays)intro.append(node('strong','',duration(summary.unionMs)),document.createTextNode(` · ${summary.availableDays} 天有记录`));else intro.textContent='这一年没有采集到记录';
      root.dataset.year=year;root.dataset.totalMs=String(summary.unionMs);
      root.setAttribute('aria-label',`${data.source==='synthetic-demo'?'示例数据，':''}${year} 年浏览器活动热力图`);
      const today=key(new Date());
      focusDate=dayMap.has(focusDate)&&!dayMap.get(focusDate).future?focusDate:dayMap.has(date)&&!dayMap.get(date).future?date:summary.days.find(d=>d.hasRecords)?.key||summary.days.find(d=>!d.future)?.key||'';
      const focusWeek=summary.weeks.find(w=>w.startKey===weekFocus&&!w.future)||summary.weeks.find(w=>w.startKey<=date&&w.endKey>date&&!w.future)||summary.weeks.find(w=>!w.future);
      let lastMonth=-1;
      summary.weeks.forEach((week,index)=>{
        const column=node('div','heatmap-column');column.setAttribute('role','row');column.setAttribute('aria-rowindex',String(index+1));
        for(let row=0;row<7;row++){
          const value=shift(week.startKey,row),day=dayMap.get(value);
          if(!day){const blank=node('span','heatmap-cell heatmap-blank');blank.setAttribute('aria-hidden','true');column.append(blank);continue;}
          const month=parse(value).getMonth();if(month!==lastMonth){const label=node('span','',`${month+1}月`);label.style.gridColumn=String(index+1);months.append(label);lastMonth=month;}
          const button=node('button','heatmap-cell heatmap-day');button.type='button';button.dataset.date=day.key;button.dataset.level=day.level;button.toggleAttribute('data-future',day.future);button.disabled=day.future;button.tabIndex=day.key===focusDate?0:-1;
          button.setAttribute('role','gridcell');button.setAttribute('aria-colindex',String(row+1));button.setAttribute('aria-controls','scene circular-stats');
          button.setAttribute('aria-label',`${day.key} ${dateLabel(day.key)}，${day.future?'未来日期':day.hasRecords?`前台活动 ${duration(day.unionMs)}，${day.pages} 个网页`:'无记录'}${day.key===today?'，今天':''}`);
          if(day.key===today)button.setAttribute('aria-current','date');
          button.onpointerenter=()=>show(button,day);button.onpointerleave=hide;button.onfocus=()=>{focusDate=day.key;for(const b of grid.querySelectorAll('button'))b.tabIndex=b===button?0:-1;show(button,day);};button.onblur=hide;
          button.onclick=()=>{hide();onSelectDay(day.key);};column.append(button);
        }
        grid.append(column);
        // The annual totals only describe the dates in this column; opening it shows the whole week.
        const firstDay=week.days[0],lastDay=week.days.at(-1),partial=week.days.length<7;
        const weekRange={
          label:partial?`${firstDay} — ${lastDay}`:`${dateLabel(firstDay)} — ${dateLabel(lastDay)}`,
          full:partial?`${week.startKey} — ${shift(week.endKey,-1)}`:'',
        };
        const button=node('button','heatmap-cell heatmap-week');button.type='button';button.dataset.week=week.startKey;button.dataset.level=week.level;button.disabled=week.future;button.toggleAttribute('data-future',week.future);
        button.tabIndex=week.startKey===focusWeek?.startKey?0:-1;
        button.setAttribute('aria-controls','circular-stats scene');button.setAttribute('aria-label',`${firstDay} 至 ${lastDay}，${week.hasRecords?'前台活动 '+duration(week.unionMs):'无记录'}，${partial?'查看完整周统计':'查看周统计'}`);
        const showWeek=()=>show(button,week,weekRange);
        button.onpointerenter=showWeek;button.onpointerleave=hide;button.onfocus=()=>{weekFocus=week.startKey;for(const b of weeks.querySelectorAll('button'))b.tabIndex=b===button?0:-1;showWeek();};button.onblur=hide;
        button.onclick=()=>{
          hide();const chosen=week.days.map(k=>dayMap.get(k)).filter(d=>d&&!d.future);
          const target=chosen.find(d=>d.hasRecords)?.key||chosen[0]?.key;
          if(target)onSelectWeek(target);
        };
        weeks.append(button);
      });
      markSelection();lastData=data;lastDay=date;lastYear=year;lastToday=today;lastActivityCutoff=activityCutoff;
      if(activeDay)grid.querySelector(`[data-date="${activeDay}"]:not(:disabled)`)?.focus({preventScroll:true});
      else if(activeWeek)weeks.querySelector(`[data-week="${activeWeek}"]:not(:disabled)`)?.focus({preventScroll:true});
    }
    select.onchange=()=>{year=Number(select.value);focusDate='';draw();};
    root.addEventListener('keydown',event=>{if(event.key==='Escape'&&!tooltip.hidden){hide();event.preventDefault();event.stopPropagation();}});
    grid.addEventListener('keydown',event=>{
      const button=event.target.closest('.heatmap-day');if(!button||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
      event.preventDefault();event.stopPropagation();
      const value=button.dataset.date,weekday=(parse(value).getDay()+6)%7;
      const amount={ArrowLeft:-7,ArrowRight:7,ArrowUp:-1,ArrowDown:1,Home:-weekday,End:6-weekday}[event.key];
      const wanted=shift(value,amount),column=[...button.closest('.heatmap-column').querySelectorAll('button:not(:disabled)')];
      const target=event.key==='Home'?column[0]:event.key==='End'?column.at(-1):grid.querySelector(`[data-date="${wanted}"]:not(:disabled)`);if(target)target.focus({preventScroll:true});
    });
    weeks.addEventListener('keydown',event=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();event.stopPropagation();
      const buttons=[...weeks.querySelectorAll('button:not(:disabled)')],at=buttons.indexOf(document.activeElement),index=event.key==='Home'?0:event.key==='End'?buttons.length-1:Math.max(0,Math.min(buttons.length-1,at+(event.key==='ArrowRight'?1:-1)));buttons[index]?.focus({preventScroll:true});
    });
    addEventListener('scroll',hide,{passive:true});addEventListener('resize',hide);addEventListener('blur',hide);document.addEventListener('visibilitychange',hide);
    function refreshDay(){if(data&&lastToday!==key(new Date()))draw();}
    function midnight(){const next=new Date();next.setHours(24,0,0,50);setTimeout(()=>{refreshDay();midnight();},Math.max(1,+next-Date.now()));}
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshDay();});midnight();
    function update(value){
      const previousDate=date;data=value.data;date=value.date;activityCutoff=value.activityCutoff;
      if(year===null||previousDate&&parse(previousDate).getFullYear()!==parse(date).getFullYear()||!availableYears().includes(year)){year=parse(date).getFullYear();focusDate='';}
      if(lastData===data&&lastActivityCutoff===activityCutoff&&lastYear===year&&lastToday===key(new Date())){if(lastDay!==date){markSelection();lastDay=date;}return;}
      draw();
    }
    return {update,snapshot:()=>summary?{year,days:summary.days.length,weeks:summary.weeks.length,totalMs:summary.unionMs,records:summary.records,pages:summary.pages,availableDays:summary.availableDays,selectedDate:date,selectedWeek:summary.weeks.find(w=>w.startKey<=date&&w.endKey>date)?.startKey||null}:null};
  }
  window.TraceActivityHeatmap={create};
})();
