import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

const script = readFileSync(new URL('../src/theme-timeline.js', import.meta.url), 'utf8');
const shape = {points:[[0,1],[0,0],[1,0]], stroke:'#9e372d', width:5, marker:'diamond', labelSide:'below'};
function fixture(t) {
  const dom = new JSDOM('<div id="nav" aria-label="原时间轴"></div>', {runScripts:'outside-only'});
  t.after(() => dom.window.close());
  const {window} = dom, {document} = window, nav = document.getElementById('nav');
  nav.getBoundingClientRect = () => ({width:900, height:360, left:15, top:40});
  window.eval(script);
  const route = window.PageAgoThemeTimeline.create({nav, onChange(){}});
  const apply = theme => document.dispatchEvent(new window.CustomEvent('pageago:theme-package-change', {detail:theme}));
  apply({timeline:shape});
  const pages = [], tagMap = new Map();
  const add = (i, a, b) => {
    const page = {domain:'test.example',title:'Page '+i,url:'https://test.example/'+i,color:'#317982',items:[{id:i,a,b}]};
    const button = document.createElement('button'), name = document.createElement('span');
    button.append(name); pages.push(page); tagMap.set(page.url, {button,name});
    return page;
  };
  function paint(start=0,end=10000,selectedId) {
    const tickNodes = [0,50,100].map(p => {
      const n = document.createElement('span'); n.textContent = p === 100 ? '24:00' : p === 50 ? '12:00' : '00:00';
      n.style.left = p+'%'; return n;
    });
    return route.layout({camera:{start,end},pages,tagMap,tickNodes,zoom:10000/(end-start),measure:()=>92,selectedId});
  }
  return {route,nav,apply,add,paint,tagMap,pages,document};
}

test('route length, pointer projection, time labels and camera share the same visible interval', t => {
  const f=fixture(t);
  const earlier=f.add(1,1000,5000), later=f.add(2,9200,9400);
  f.paint();
  assert.equal(f.nav.querySelector('.route-track').getAttribute('d'),'M38.0 305.0L38.0 55.0L862.0 55.0');
  for(const ratio of [0,.12,.4,.62,1]){
    const p=f.route.clientPoint(ratio), nearest=f.route.projection(p.x,p.y);
    assert.ok(nearest.distance<1e-6); assert.ok(Math.abs(nearest.ratio-ratio)<1e-6);
  }
  assert.deepEqual([...f.nav.querySelectorAll('.route-tick')].map(n=>n.textContent),['00:00','12:00','24:00']);
  f.paint(9000,10000,2);
  assert.equal(f.tagMap.get(earlier.url).button.hidden,true);
  assert.equal(f.tagMap.get(later.url).button.hidden,false);
  assert.ok(f.nav.querySelector('.route-selected').hasAttribute('d'));
  f.route.marker(9300); assert.notEqual(f.nav.querySelector('.route-current').style.display,'none');
  f.route.marker(8000); assert.equal(f.nav.querySelector('.route-current').style.display,'none');
  f.apply(null);
  assert.equal(f.route.active,false); assert.equal(f.nav.querySelector('svg'),null);
  assert.equal(f.nav.getAttribute('aria-label'),'原时间轴');
});

test('dense clusters retain each original page in a visible button or the overflow list', t=>{
  const f=fixture(t);
  for(let i=0;i<120;i++) f.add(i,4800+i,5100+i);
  const hidden=f.paint();
  const visible=f.pages.filter(page=>!f.tagMap.get(page.url).button.hidden);
  assert.ok(hidden.length && visible.length);
  assert.equal(new Set([...visible,...hidden]).size,120);
  assert.equal(f.nav.querySelectorAll('.route-band').length,1);
  const rects=visible.map(page=>{
    const {style}=f.tagMap.get(page.url).button;
    return {x:parseFloat(style.left),y:parseFloat(style.top),w:parseFloat(style.getPropertyValue('--tag-width'))};
  });
  for(const [i,a] of rects.entries())for(const b of rects.slice(i+1)){
    assert.ok(a.x+a.w<=b.x || b.x+b.w<=a.x || a.y+32<=b.y || b.y+32<=a.y);
  }
  f.apply({timeline:{...shape,points:[[0,0],[1,0],[0,0]]}});
  f.paint();
  assert.ok([...f.nav.querySelectorAll('.route-tick')].some(n=>n.textContent==='00:00 / 24:00'));
});
