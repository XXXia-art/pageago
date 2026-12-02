/* Theme previews affect this dashboard. Only an explicit application is shared between tabs. */
(() => {
  'use strict';

  const trigger = document.getElementById('theme-library-open');
  const panel = document.getElementById('theme-library-panel');
  const apply = document.getElementById('theme-library-apply');
  const status = document.getElementById('theme-library-status');
  const choices = Array.from(panel.querySelectorAll('input[name="appearance-theme"]'));
  const storageKey = 'pageago.appearance.theme.v1';
  const defaultTheme = 'paper';
  const byId = id => document.getElementById(id);
  const packages = window.PageAgoThemePackage;
  const service = window.PageAgoCommunity;
  const fileHint = byId('theme-file-note').textContent;
  const room = byId('daylight-room');
  const originalRoomSibling = room?.nextElementSibling;
  const connected = () => Boolean(service?.configured());
  let saved = defaultTheme;
  let preview = saved;
  let installed = new Map();
  let previewPackage = null;
  let paintedKey, paintedPackage, lastStored;
  let view = 'mine';
  let download, listing, listCursor = null, fileSequence = 0;
  let draft = null, sending = false;
  const catalog = new Map();

  function message(node, value = '') {
    node.textContent = value;
    node.hidden = !value;
  }

  function builtin(key) { return choices.some(choice => choice.value === key); }
  const localKey = theme => 'local:' + theme.id;
  const galleryKey = id => 'community:' + id;

  function sameTheme(a, b) {
    return a === b || (a && b && JSON.stringify(a) === JSON.stringify(b));
  }

  function render() {
    const root = document.documentElement;
    const appearance = previewPackage ? 'community' : preview;
    if (paintedKey !== preview || paintedPackage !== previewPackage) {
      const changed = paintedKey !== undefined || (root.dataset.appearanceTheme || defaultTheme) !== appearance;
      if (appearance === defaultTheme) delete root.dataset.appearanceTheme;
      else root.dataset.appearanceTheme = appearance;
      if (paintedPackage || previewPackage) packages.apply(document, previewPackage);
      if (previewPackage?.schemaVersion === 2) {
        root.dataset.packageLayout = previewPackage.layout?.sceneWidth || 'compact';
      } else {
        delete root.dataset.packageLayout;
      }
      if (room && originalRoomSibling?.parentElement === room.parentElement) {
        const before = previewPackage?.layout?.scenePosition === 'before' ? byId('scene') : originalRoomSibling;
        if (before && room.nextElementSibling !== before) before.before(room);
      }
      paintedKey = preview;
      paintedPackage = previewPackage;
      if (changed) document.dispatchEvent(new CustomEvent('pageago:appearance-change', {detail: {theme: appearance}}));
    }
    for (const choice of choices) {
      choice.checked = choice.value === preview;
      choice.closest('label').toggleAttribute('data-saved', choice.value === saved);
      if (choice.value === saved) choice.setAttribute('aria-current', 'true');
      else choice.removeAttribute('aria-current');
    }
    for (const card of panel.querySelectorAll('[data-package-key]')) {
      card.setAttribute('aria-pressed', String(card.dataset.packageKey === preview));
      card.lastElementChild.textContent = card.dataset.packageKey === saved ? '使用中' :
        installed.has(card.dataset.packageKey) ? '已安装' : '';
    }
    const known = installed.has(preview);
    apply.textContent = previewPackage && !known ? '安装并使用' : '使用主题';
    apply.disabled = Boolean(download) || (preview === saved && sameTheme(previewPackage, installed.get(saved) || null));
    byId('theme-remove').hidden = view !== 'mine' || !known;
    byId('theme-export').hidden = view !== 'mine' || !known || previewPackage?.schemaVersion !== 2;
  }

  // One atomic preference keeps an installed package and its active selection together.
  // Older installations contain just the built-in theme name.
  function readStorage() {
    const raw = localStorage.getItem(storageKey);
    if (raw === lastStored) return;
    const next = new Map();
    let selected = raw;
    try {
      if (raw?.startsWith('{')) {
        const data = JSON.parse(raw);
        selected = data.active;
        for (const [key, value] of data.installed) {
          try {
            const theme = packages.validate(value);
            if (key === localKey(theme) || /^community:[0-9a-f-]{36}$/i.test(key)) next.set(key, theme);
          } catch { /* Ignore damaged individual installations. */ }
        }
      }
    } catch { selected = defaultTheme; }
    lastStored = raw;
    installed = next;
    saved = builtin(selected) || installed.has(selected) ? selected : defaultTheme;
    drawInstalled();
  }

  function saveSelection(key, theme, remove) {
    readStorage();
    const next = new Map(installed);
    if (remove) next.delete(remove);
    if (theme) next.set(key, theme);
    const raw = next.size ? JSON.stringify({active: key, installed: [...next]}) : key;
    localStorage.setItem(storageKey, raw);
    lastStored = raw;
    saved = key;
    installed = next;
    drawInstalled();
  }

  function restore() {
    preview = saved;
    previewPackage = installed.get(saved) || null;
  }

  function syncSaved() {
    const follow = panel.hidden || (preview === saved && sameTheme(previewPackage, installed.get(saved) || null));
    try { readStorage(); } catch { /* File previews may lack local storage. */ }
    if (follow) restore();
    render();
  }

  function cancelDownload() {
    download?.abort();
    download = null;
    fileSequence++;
  }

  function select(key, theme) {
    cancelDownload();
    preview = key;
    previewPackage = theme;
    message(status);
    render();
    window.TraceDialAudio?.feedback?.('preview');
  }

  function appendCard(list, key, theme, onClick) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'theme-community-item';
    card.dataset.packageKey = key;
    const chip = document.createElement('span');
    chip.className = 'theme-community-chip';
    chip.setAttribute('aria-hidden', 'true');
    for (const token of ['paper', 'ink', 'accent']) {
      const color = theme.palette?.[token];
      if (/^#[0-9a-f]{6}$/i.test(color)) chip.style.setProperty('--chip-' + token, color);
    }
    const copy = document.createElement('span');
    const title = document.createElement('strong');
    const author = document.createElement('small');
    title.textContent = theme.name;
    author.textContent = theme.author + ' · ' + theme.version;
    copy.append(title, author);
    card.append(chip, copy, document.createElement('span'));
    card.addEventListener('click', onClick);
    list.append(card);
  }

  function drawInstalled() {
    const list = byId('theme-installed-list');
    list.replaceChildren();
    list.hidden = !installed.size;
    for (const [key, theme] of installed) appendCard(list, key, theme, () => select(key, theme));
  }

  async function previewFromCatalog(item) {
    const key = galleryKey(item.id);
    // Approved releases have immutable server IDs.
    const cached = installed.get(key);
    if (cached) return select(key, cached);
    cancelDownload();
    const request = new AbortController();
    download = request;
    message(status, '正在载入「' + item.name + '」…');
    render();
    try {
      const theme = await service.get(item.id, {signal: request.signal});
      if (download === request) select(key, theme);
    } catch (err) {
      if (download === request) message(status, err.message || '无法载入，请重试。');
    } finally {
      if (download === request) { download = null; render(); }
    }
  }

  async function loadCatalog(append = false) {
    const note = byId('theme-catalog-message'), list = byId('theme-catalog-list');
    listing?.abort();
    const request = new AbortController();
    listing = request;
    byId('theme-catalog-retry').hidden = true;
    byId('theme-catalog-more').hidden = true;
    if (!append) { listCursor = null; catalog.clear(); list.replaceChildren(); }
    if (!connected()) {
      message(note, '此版本尚未连接社区，可在「投稿」页选择本地主题。');
      return;
    }
    message(note, '正在读取已审核主题…');
    try {
      const page = await service.list({cursor: listCursor, signal: request.signal});
      if (listing !== request) return;
      for (const item of page.themes) {
        if (catalog.has(item.id)) continue;
        catalog.set(item.id, item);
        appendCard(list, galleryKey(item.id), item, () => previewFromCatalog(item));
      }
      listCursor = page.nextCursor;
      byId('theme-catalog-more').hidden = !listCursor;
      message(note, catalog.size ? '' : '还没有通过审核的主题。');
      render();
    } catch (err) {
      if (listing !== request) return;
      message(note, err.message || '暂时无法读取社区主题。');
      byId('theme-catalog-retry').hidden = false;
    }
  }

  function studioControls() {
    byId('theme-service-note').hidden = connected();
    byId('theme-submission').hidden = !draft || !connected();
    byId('theme-submit').disabled = sending || !draft || !byId('theme-consent').checked || !connected();
    byId('theme-file-open').disabled = sending;
  }

  function showView(next) {
    cancelDownload();
    listing?.abort();
    listing = null;
    view = next;
    for (const button of panel.querySelectorAll('[data-view]')) {
      const active = button.dataset.view === view;
      button.setAttribute('aria-pressed', String(active));
      byId('theme-' + button.dataset.view).hidden = !active;
    }
    restore();
    message(status);
    if (view === 'community') loadCatalog();
    if (view === 'studio') {
      studioControls();
      if (draft) select(localKey(draft), draft);
    }
    render();
  }

  function close(restoreFocus) {
    cancelDownload();
    listing?.abort();
    listing = null;
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    status.hidden = true;
    syncSaved();
    if (restoreFocus) trigger.focus({preventScroll: true});
  }

  function paintThumbnails() {
    const rooftop = panel.querySelector('.theme-library-rooftop');
    if (rooftop && !rooftop.shadowRoot) {
      const frame = document.getElementById('cyberpunk-rooftop-template')?.content.firstElementChild;
      if (frame) {
        const still = frame.cloneNode(true);
        still.setAttribute('preserveAspectRatio', 'xMidYMid slice');
        rooftop.attachShadow({mode: 'open'}).append(still);
      }
    }
    const remaining = panel.querySelectorAll('.theme-library-landscape canvas:not([data-painted])');
    if (!remaining.length || !window.TraceThemeScenes) return;
    const scenes = window.TraceThemeScenes.create(document);
    for (const canvas of remaining) {
      const context = canvas.getContext('2d');
      if (!context) continue;
      scenes.draw(context, canvas.closest('[data-theme]').dataset.theme, 18 * 60 + 30, 0);
      canvas.dataset.painted = 'true';
    }
  }

  trigger.addEventListener('click', () => {
    if (!panel.hidden) {
      close(true);
      return;
    }
    syncSaved();
    trigger.setAttribute('aria-expanded', 'true');
    panel.hidden = false;
    showView('mine');
    paintThumbnails();
    const focus = choices.find(choice => choice.checked) || byId('theme-installed-list').querySelector('[aria-pressed="true"]');
    (focus || byId('theme-library-close')).focus({preventScroll: true});
  });
  document.getElementById('theme-library-close').addEventListener('click', () => close(true));
  for (const choice of choices) {
    choice.addEventListener('change', () => select(choice.value, null));
  }
  apply.addEventListener('click', () => {
    try {
      saveSelection(preview, previewPackage);
    } catch {
      message(status, '无法保存，请检查本地存储空间和浏览器权限。');
      return;
    }
    window.TraceDialAudio?.feedback?.('apply');
    close(true);
  });

  byId('theme-remove').addEventListener('click', () => {
    const key = preview;
    try {
      readStorage();
      saveSelection(saved === key ? defaultTheme : saved, null, key);
      restore();
      render();
      message(status, '已从本机移除。');
      panel.querySelector('[data-view="mine"]').focus({preventScroll: true});
    } catch { message(status, '无法修改本地存储。'); }
  });
  for (const button of panel.querySelectorAll('[data-view]')) {
    button.addEventListener('click', () => showView(button.dataset.view));
  }
  byId('theme-catalog-retry').addEventListener('click', () => loadCatalog(Boolean(listCursor)));
  byId('theme-catalog-more').addEventListener('click', () => loadCatalog(true));
  byId('theme-consent').addEventListener('change', studioControls);
  byId('theme-file-open').addEventListener('click', () => byId('theme-file').click());
  byId('theme-file').addEventListener('change', async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || sending) return;
    cancelDownload();
    const sequence = fileSequence;
    draft = null;
    restore();
    render();
    byId('theme-consent').checked = false;
    studioControls();
    message(status);
    message(byId('theme-submission-result'));
    try {
      const archive = /\.(?:pageago-theme|zip)$/i.test(file.name || '');
      const limit = archive ? window.PageAgoThemeArchive.MAX_BYTES : packages.MAX_BYTES;
      if (file.size > limit) throw new Error('主题文件超过大小限制。');
      const candidate = archive
        ? await window.PageAgoThemeArchive.parse(await file.arrayBuffer())
        : packages.parse(await file.text());
      if (fileSequence !== sequence) return;
      draft = candidate;
      select(localKey(draft), draft);
      message(byId('theme-file-note'), draft.name + ' · ' + draft.author + ' · ' + draft.version);
      studioControls();
    } catch (err) {
      if (fileSequence === sequence) message(byId('theme-file-note'), err.message || '文件格式错误。');
    }
  });
  byId('theme-submit').addEventListener('click', async () => {
    if (sending || !draft || !byId('theme-consent').checked || !connected()) return;
    sending = true;
    const theme = draft;
    studioControls();
    const result = byId('theme-submission-result');
    message(result, '正在提交…');
    try {
      await service.submit(theme);
      draft = null;
      byId('theme-consent').checked = false;
      message(byId('theme-file-note'), fileHint);
      message(result, '「' + theme.name + '」已提交，审核通过后会出现在社区。');
    } catch (err) {
      message(result, err.message || '提交失败，请重试。');
    } finally {
      sending = false;
      studioControls();
    }
  });
  byId('theme-export').addEventListener('click', () => {
    if (previewPackage?.schemaVersion !== 2) return;
    try {
      const bytes = window.PageAgoThemeArchive.pack(previewPackage);
      const url = URL.createObjectURL(new Blob([bytes], {type: 'application/zip'}));
      const link = document.createElement('a');
      link.href = url;
      link.download = previewPackage.id + '.pageago-theme';
      panel.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      message(status, error.message || '导出主题包失败。');
    }
  });

  // Keep interacting with a card from dismissing an open timeline detail.
  panel.addEventListener('click', event => event.stopPropagation());
  function dismissOutside(event) {
    if (!panel.hidden && !panel.contains(event.target) && !trigger.contains(event.target)) close(false);
  }
  document.addEventListener('pointerdown', dismissOutside);
  document.addEventListener('focusin', dismissOutside);
  document.addEventListener('keydown', event => {
    if (panel.hidden || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close(true);
  }, true);
  // The search shortcut normally ignores native inputs, including our radio cards.
  panel.addEventListener('keydown', event => {
    if (event.key !== '/' || event.isComposing || event.repeat || event.defaultPrevented ||
        event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    close(false);
    document.getElementById('day-search-open').click();
  });
  window.addEventListener('storage', event => {
    if (event.key === storageKey || event.key === null) syncSaved();
  });
  window.addEventListener('pagehide', () => { if (!panel.hidden) close(false); });
  window.addEventListener('pageshow', syncSaved);
  syncSaved();
})();
