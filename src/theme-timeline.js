/* Draw reviewed, declarative routes using the dashboard's local camera and original page buttons. */
(() => {
  'use strict';
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
  const svg = (tag, attributes = {}) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
  };
  const pair = p => p.x.toFixed(1) + ' ' + p.y.toFixed(1);

  // Time progresses by drawn distance. A short leg must not take as long as a long one.
  function geometry(knots, width, height) {
    const marginX = Math.min(width * .12, 38), marginY = Math.min(height * .20, 55);
    let length = 0;
    const points = [];
    for (const [nx, ny] of knots) {
      const x = marginX + nx * (width - 2 * marginX), y = marginY + ny * (height - 2 * marginY);
      const prev = points.at(-1);
      if (prev) length += Math.hypot(x - prev.x, y - prev.y);
      points.push({x, y, at: length});
    }
    function point(t) {
      const at = clamp(t, 0, 1) * length;
      let i = 1;
      while (i < points.length - 1 && points[i].at < at) i++;
      const a = points[i - 1], b = points[i], ratio = (at - a.at) / (b.at - a.at || 1);
      return {x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio};
    }
    function project(x, y) {
      let nearest = {distance: Infinity, ratio: 0, x: 0, y: 0};
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i], dx = b.x - a.x, dy = b.y - a.y;
        const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
        const px = a.x + t * dx, py = a.y + t * dy, distance = Math.hypot(px - x, py - y);
        if (distance < nearest.distance) nearest = {distance, ratio: (a.at + t * (b.at - a.at)) / length, x: px, y: py};
      }
      return nearest;
    }
    function section(from, to) {
      let path = 'M' + pair(point(from));
      for (const p of points) if (p.at > from * length && p.at < to * length) path += 'L' + pair(p);
      return path + 'L' + pair(point(to));
    }
    return {point, project, section, length, path: 'M' + points.map(pair).join('L')};
  }

  function create({nav, onChange}) {
    const drawing = svg('svg', {class: 'theme-route', 'aria-hidden': 'true'});
    const track = svg('path', {class: 'route-track'}), graduations = svg('g'), activity = svg('g');
    const stations = svg('g'), pointers = svg('path', {class: 'route-leaders'});
    const current = svg('circle', {r: 6, class: 'route-current'});
    const selected = svg('path', {class:'route-selected'});
    drawing.append(track, activity, selected, graduations, pointers, stations, current);
    const defaultLabel = nav.getAttribute('aria-label');
    let theme = null, route = null, width = 0, height = 0, start = 0, end = 1, instant = null;
    let timeObstacles = [], lastTicks = '';
    function setTheme(value) {
      const next = value?.timeline ?? null;
      if (next === theme) return;
      theme = next; route = null; lastTicks = '';
      document.documentElement.toggleAttribute('data-route-timeline', Boolean(theme));
      if (theme) {
        nav.prepend(drawing);
        nav.setAttribute('aria-label','主题时间轴：沿线路滚轮缩放或拖动平移；加减号缩放，左右键平移，Home 恢复全天');
      } else {
        drawing.remove(); nav.setAttribute('aria-label', defaultLabel);
      }
      onChange();
    }
    function marker(t) {
      instant = t;
      const visible = route && t != null && t >= start && t <= end;
      current.style.display = visible ? '' : 'none';
      if (visible) {
        const p = route.point((t - start) / (end - start));
        current.setAttribute('cx', p.x); current.setAttribute('cy', p.y);
      }
    }
    function projection(x, y) {
      if (!theme || !route) return null;
      const rect = nav.getBoundingClientRect();
      return route.project(x - rect.left, y - rect.top);
    }
    function clientPoint(ratio) {
      if (!theme || !route) return null;
      const p = route.point(ratio), rect = nav.getBoundingClientRect();
      return {x:rect.left + p.x, y:rect.top + p.y};
    }
    const overlaps = (a, b) => a.x < b.x + b.w + 4 && a.x + a.w + 4 > b.x && a.y < b.y + b.h + 3 && a.y + a.h + 3 > b.y;
    function ticks(values) {
      const signature = values.map(t => t.textContent + t.style.left).join('|');
      if (signature === lastTicks) return;
      lastTicks = signature;
      graduations.replaceChildren(); timeObstacles = [];
      const marks = values.map(node => ({p: route.point(parseFloat(node.style.left) / 100), text: node.textContent}));
      if (marks.length > 1) {
        const first = marks[0], last = marks.at(-1);
        if (Math.hypot(first.p.x - last.p.x, first.p.y - last.p.y) < 34) {
          first.text += ' / ' + last.text;
          marks.pop();
        }
      }
      for (const {p, text} of marks) {
        graduations.append(svg('circle', {cx:p.x, cy:p.y, r:3, class:'route-tick-dot'}));
        const w = Math.max(42, text.length * 7.3), x = clamp(p.x, w / 2, width - w / 2);
        const y = p.y > height / 2 ? p.y + 23 : p.y - 14;
        const box = {x: x - w / 2, y: y - 12, w, h: 16};
        if (timeObstacles.some(item => overlaps(item, box))) continue;
        const label = svg('text', {class:'route-tick', x, y, 'text-anchor':'middle'});
        label.textContent = text; graduations.append(label); timeObstacles.push(box);
      }
    }
    function station(p) {
      const x = p.x.toFixed(1), y = p.y.toFixed(1);
      if (theme.marker === 'square') return 'M'+x+' '+y+'m-4 -4h8v8h-8z';
      if (theme.marker === 'diamond') return 'M'+x+' '+y+'m0 -5l5 5-5 5-5 -5z';
      return 'M'+x+' '+y+'m-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0z';
    }
    function sitePaths(group, paths, className) {
      // Stable site nodes preserve highlight state and avoid replacing hundreds of visit nodes per frame.
      const existing = new Map([...group.children].map(node => [node.dataset.site, node]));
      for (const [domain, entry] of paths) {
        let node = existing.get(domain);
        if (!node) {
          node = svg('path', {class:className}); node.dataset.site = domain; group.append(node);
        }
        existing.delete(domain);
        node.style.setProperty('--tone', entry.color); node.setAttribute('d', entry.d);
      }
      for (const node of existing.values()) node.remove();
    }
    function layout({pages, tagMap, camera, tickNodes, zoom, measure, selectedId}) {
      const rect = nav.getBoundingClientRect();
      if (!route || rect.width !== width || rect.height !== height) {
        width = Math.max(1, rect.width); height = Math.max(1, rect.height);
        route = geometry(theme.points, width, height); lastTicks = '';
        drawing.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
        drawing.style.setProperty('--route-color', theme.stroke);
        drawing.style.setProperty('--route-width', theme.width + 'px');
        track.setAttribute('d', route.path);
      }
      start = camera.start; end = camera.end;
      const span = end - start, placements = [], bands = new Map(), pins = new Map();
      ticks([...tickNodes]); marker(instant); selected.removeAttribute('d');
      for (const page of pages) {
        const item = tagMap.get(page.url);
        if (!item) continue;
        const button = item.button;
        button.hidden = true; item.pose = null; button.style.removeProperty('translate');
        button.removeAttribute('data-reflow');
        let first;
        for (const s of page.items) {
          if (s.b <= start) continue;
          if (s.a >= end) break;
          const from = clamp((s.a - start) / span, 0, 1), to = clamp((s.b - start) / span, 0, 1);
          first ??= from;
          if (!bands.has(page.domain)) bands.set(page.domain, {color:page.color, d:''});
          const section = route.section(from, to);
          bands.get(page.domain).d += section;
          if (selectedId === s.id) selected.setAttribute('d', section);
        }
        if (first === undefined) continue;
        const p = route.point(first);
        if (!pins.has(page.domain)) pins.set(page.domain, {color:page.color, d:''});
        pins.get(page.domain).d += station(p);
        placements.push({page, item, p, first});
      }
      sitePaths(activity, bands, 'event-link route-band');
      sitePaths(stations, pins, 'event-anchor route-station');
      placements.sort((a,b) => a.first - b.first || a.page.url.localeCompare(b.page.url));
      const occupied = timeObstacles.slice(), hidden = [], leaders = [];
      for (const [index, {page, item, p}] of placements.entries()) {
        const button = item.button;
        item.textWidth ??= measure(item);
        const side = theme.labelSide === 'below' || (theme.labelSide === 'alternate' && index % 2) ? 1 : -1;
        const full = Math.min(width, 38 + Math.min(item.textWidth, 94 + 34 * Math.log2(zoom)));
        let box;
        for (const w of [full, 32]) {
          for (const dir of [side, -side]) {
            for (let level = 0; level < 3; level++) {
              const y = dir < 0 ? p.y - 48 - 37 * level : p.y + 16 + 37 * level;
              const candidate = {x:clamp(p.x - w / 2, 0, width - w), y, w, h:32};
              if (y < 0 || y + 32 > height || occupied.some(b => overlaps(b, candidate))) continue;
              box = candidate; break;
            }
            if (box) break;
          }
          if (box) break;
        }
        if (!box) { hidden.push(page); continue; }
        occupied.push(box);
        const iconOnly = box.w <= 32;
        button.hidden = false; button.style.left = box.x + 'px'; button.style.top = box.y + 'px';
        button.style.setProperty('--tag-width', box.w + 'px');
        button.style.setProperty('--title-width', Math.max(0, box.w - 38) + 'px');
        button.style.setProperty('--title-gap', iconOnly ? '0px' : '6px');
        button.style.setProperty('--title-opacity', iconOnly ? 0 : 1);
        button.classList.toggle('icon-only', iconOnly);
        button.dataset.labelMode = iconOnly ? 'icon' : box.w >= 38 + item.textWidth ? 'full' : 'short';
        const lineEnd = p.y > box.y + 32 ? box.y + 32 : box.y;
        leaders.push('M' + pair(p) + 'V' + lineEnd.toFixed(1));
      }
      pointers.setAttribute('d', leaders.join(''));
      return hidden;
    }
    document.addEventListener('pageago:theme-package-change', event => setTheme(event.detail));
    setTheme(window.PageAgoThemePackage?.current?.(document));
    return {layout, marker, projection, clientPoint, get active() { return Boolean(theme); }};
  }
  window.PageAgoThemeTimeline = Object.freeze({create});
})();
