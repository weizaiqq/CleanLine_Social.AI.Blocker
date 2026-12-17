'use strict';
(() => {
  const x = typeof QingX !== 'undefined';
  const yt = typeof QingYT !== 'undefined';
  const fb = typeof QingFB !== 'undefined';
  const ig = typeof QingIG !== 'undefined';
  const th = typeof QingTH !== 'undefined';
  const adapter = yt ? QingYT : x ? QingX : fb ? QingFB : ig ? QingIG : th ? QingTH : null;
  const site = yt ? 'yt' : x ? 'x' : fb ? 'fb' : ig ? 'ig' : th ? 'th' : 'bili';
  const routeKey = () => (yt || fb || ig || th) ? adapter.route() : location.pathname;
  const [configKey,ledgerKey] = Qing.keys(site);
  const unavailable = new Set();
  let elements = new Map();
  const CARD = adapter ? adapter.CARD : '.bili-video-card,.video-page-card-small,.video-page-card,.video-card-reco,.video-card';
  const HOME = '.feed-card,.bili-feed-card,.recommended-container_floor-aside,.recommended-container_overseas,.recommended-swipe,.feed2,.bili-grid';
  const PLAY = '.rec-list,.recommend-list,.recommend-list-v1,.recommend-list-pr,#reco_list,#reco_list_v1,.rcmd-tab,.video-recommend,.video-recommend-list,.recommend-video-container,.recommend-video-list,.related-list,.related-video,.next-play';
  const TITLE = '.bili-video-card__info--tit,.info .title,.title,.video-title,h3';
  const ATTR = 'data-qingliu-hidden';
  const API = 'https://api.bilibili.com/x/web-interface/feedback/dislike';
  const local = chrome.storage.local;
  let cfg, match, ledger = {}, cards = new Map(), hidden = new Set(), batchPool = new Map();
  let timer, scanTimer, scanDirty = false, sending = false, route = '', observer, lastScroll = 0, lastBadge = -1, lastScan = 0;
  let lastBiliDislikeAck = 0, lastBiliCancelAck = 0;
  const biliDisliked = new WeakSet(), biliDislikedById = new Map();
  if (!adapter) {
    window.addEventListener('message', ev => {
      if (ev.source !== window || ev.origin !== location.origin) return;
      const msg = ev.data;
      if (msg?.channel === 'qingliu-bili-ack' && msg.ok) {
        if (msg.kind === 'cancel') lastBiliCancelAck = msg.time || Date.now();
        else lastBiliDislikeAck = msg.time || Date.now();
      }
    });
  }
  const labels = new Map();
  const biliTags = new Map();
  const CACHE_KEY = 'qingliu_labels_v1_' + site;
  const TAG_CACHE_KEY = 'qingliu_tags_v1_bili';
  if (!adapter || yt) {
    try {
      const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || '{}');
      for (const [k, v] of Object.entries(cached)) if (typeof v === 'boolean') labels.set(k, v);
    } catch {}
  }
  if (!adapter) {
    try {
      const cachedTags = JSON.parse(sessionStorage.getItem(TAG_CACHE_KEY) || '{}');
      for (const [k, v] of Object.entries(cachedTags)) if (typeof v === 'string') biliTags.set(k, v);
    } catch {}
  }
  let candidates = [], reading = false, nextRead = 0, blockedUntil = 0, apiBypassUntil = 0, misses = 0, cacheTimer = 0, tagCacheTimer = 0;
  function saveLabel(id, val) {
    labels.set(id, val);
    if (labels.size > 2500) labels.delete(labels.keys().next().value);
    if (typeof val !== 'boolean' || (adapter && !yt)) return;
    if (cacheTimer) return;
    cacheTimer = setTimeout(() => {
      cacheTimer = 0;
      try {
        const obj = {};
        let n = 0;
        for (const [k, v] of [...labels.entries()].reverse()) {
          if (typeof v !== 'boolean') continue;
          obj[k] = v;
          if (++n >= 1500) break;
        }
        sessionStorage.setItem(CACHE_KEY, JSON.stringify(obj));
      } catch {}
    }, 600);
  }
  function saveTags(id, val) {
    biliTags.set(id, val);
    if (biliTags.size > 2000) biliTags.delete(biliTags.keys().next().value);
    if (typeof val !== 'string' || adapter) return;
    if (tagCacheTimer) return;
    tagCacheTimer = setTimeout(() => {
      tagCacheTimer = 0;
      try {
        const obj = {};
        let n = 0;
        for (const [k, v] of [...biliTags.entries()].reverse()) {
          if (typeof v !== 'string') continue;
          obj[k] = v;
          if (++n >= 800) break;
        }
        sessionStorage.setItem(TAG_CACHE_KEY, JSON.stringify(obj));
      } catch {}
    }, 600);
  }
  const labelStore = yt ? {
    get: id => labels.get(id),
    set: (id, val) => { saveLabel(id, val); },
    queue: (el, id) => { candidates.push({el, id, wantLabel:true, wantTag:false}); }
  } : null;
  function inspectStatus() {
    const byId = new Map();
    for (const item of candidates) {
      const prev = byId.get(item.id) || { wantLabel:false, wantTag:false };
      byId.set(item.id, { wantLabel: prev.wantLabel || item.wantLabel !== false, wantTag: prev.wantTag || Boolean(item.wantTag) });
    }
    let checked = 0, unknown = 0, hits = 0, tagHits = 0;
    for (const [id, need] of byId) {
      const lblDone = !need.wantLabel || labels.has(id);
      const tagDone = !need.wantTag || biliTags.has(id);
      if (!lblDone || !tagDone) continue;
      const lblVal = labels.get(id);
      const tagVal = biliTags.get(id);
      const lblHit = lblVal === true;
      const tagHit = Boolean(cards.get(id)?.reason?.startsWith('標籤「'));
      if (!lblHit && !tagHit && ((need.wantLabel && lblVal === null) || (need.wantTag && tagVal === null))) {
        unknown++;
      } else {
        checked++;
        if (lblHit) hits++;
        if (tagHit) tagHits++;
      }
    }
    return {checked, unknown, hits, tagHits, total:byId.size, blocked:Date.now() < blockedUntil};
  }
  async function inspectNext() {
    if (!chrome.runtime.id || reading || !cfg.enabled || !candidates.length ||
        (yt && !cfg.ytInspect) || (!adapter && !cfg.biliInspect) || !page() || document.hidden || route !== routeKey() ||
        Date.now() < Math.max(nextRead,blockedUntil)) return;
    let chosen, nearest = Infinity;
    for (const item of candidates) {
      const needLbl = item.wantLabel !== false && !labels.has(item.id);
      const needTag = !adapter && Boolean(item.wantTag) && !biliTags.has(item.id);
      if ((!needLbl && !needTag) || !item.el.isConnected) continue;
      if (yt ? QingYT.cardId(item.el) !== item.id : Qing.video(item.link) !== item.id) continue;
      // Title matches can already be hidden when a feedback rule needs the badge.
      if (item.el.closest('[' + ATTR + ']')) {
        if (nearest > 0) { chosen = item; nearest = 0; }
        continue;
      }
      const box = item.el.getBoundingClientRect();
      if (!box.width || !box.height || box.bottom < -300 || box.top > innerHeight + 700) continue;
      const distance = box.bottom < 0 ? -box.bottom + innerHeight : Math.max(0,box.top);
      if (distance < nearest) { chosen = item; nearest = distance; }
    }
    if (!chosen) return;
    const {id, link} = chosen;
    const fetchLabel = chosen.wantLabel !== false && !labels.has(id);
    const fetchTag = !adapter && Boolean(chosen.wantTag) && !biliTags.has(id);
    let url = '', token = '';
    if (yt) {
      url = 'https://www.youtube.com/watch?v=' + id;
    } else {
      token = Qing.path(link.pathname).split('/')[2];
      if (Qing.aid(token) !== id) return;
      url = 'https://www.bilibili.com/video/' + token + '/';
    }
    reading = true;
    let lblResult = null, tagResult = null;
    try {
      if (!yt && Date.now() >= apiBypassUntil) {
        const q = /^BV1/i.test(token) ? 'bvid=' + encodeURIComponent(token) : 'aid=' + encodeURIComponent(id);
        // Pick the lightest read-only Bilibili endpoint:
        // both label+tags -> view/detail (1 single request), label-only -> view, tags-only -> view/detail/tag (<1KB).
        const ep = (fetchLabel && fetchTag) ? 'view/detail' : fetchTag ? 'view/detail/tag' : 'view';
        const apiUrl = 'https://api.bilibili.com/x/web-interface/' + ep + '?' + q;
        try {
          const apiRes = await fetch(apiUrl, {
            credentials:'include', referrerPolicy:'strict-origin-when-cross-origin', mode:'cors',
            signal:AbortSignal.timeout(8000)
          });
          if ([403,412,429].includes(apiRes.status)) blockedUntil = Date.now() + 300000;
          else if (apiRes.ok) {
            const json = await apiRes.json();
            if (json?.code === -412 || json?.code === -799) blockedUntil = Date.now() + 300000;
            else if (ep === 'view/detail') {
              const det = Qing.readBiliDetail(json, id);
              if (det) { lblResult = det.declared; tagResult = det.tags; }
            } else if (ep === 'view/detail/tag') {
              tagResult = Qing.readBiliTags(json);
            } else {
              lblResult = Qing.readBiliView(json, id);
            }
          }
        } catch {
          apiBypassUntil = Date.now() + 300000;
        }
      }
      const stillMissing = (fetchLabel && lblResult === null) || (fetchTag && tagResult === null);
      if (stillMissing && Date.now() >= blockedUntil) {
        // Anonymous public HTML fallback. No player, scripts or watch report.
        const res = await fetch(url, {
          credentials:'omit', referrerPolicy:'no-referrer', mode:'same-origin',
          signal:AbortSignal.timeout(10000)
        });
        if ([403,412,429].includes(res.status)) blockedUntil = Date.now() + 300000;
        if (res.ok) {
          const html = await res.text();
          if (yt) {
            lblResult = Qing.readYtDeclaration(html, id);
          } else {
            const meta = Qing.readBiliHtmlMeta(html, id);
            if (meta) {
              if (lblResult === null) lblResult = meta.declared;
              if (tagResult === null && typeof meta.tags === 'string') tagResult = meta.tags;
            }
          }
        }
      }
    } catch {}
    finally {
      if (fetchLabel || typeof lblResult === 'boolean') saveLabel(id, lblResult);
      if (fetchTag || typeof tagResult === 'string') saveTags(id, tagResult);
      const anyMiss = (fetchLabel && lblResult === null) && (!fetchTag || tagResult === null) ||
        (!fetchLabel && fetchTag && tagResult === null);
      misses = anyMiss ? misses+1 : 0;
      if (misses >= 3) { blockedUntil = Date.now()+300000; misses = 0; }
      nextRead = Date.now()+cfg.labelInterval*1000;
      reading = false;
      if (chrome.runtime.id) rescan();
    }
  }
  const cookie = name => document.cookie.split(/;\s*/).find(s => s.startsWith(name + '='))?.slice(name.length+1) || '';
  const login = () => {
    if (adapter) return adapter.login();
    const id = cookie('DedeUserID');
    return /^[1-9]\d{0,19}$/.test(id) && cookie('bili_jct') ? id : '';
  };
  function page() {
    if (adapter) return adapter.page();
    const path = Qing.path(location.pathname);
    if (/^\/(?:index\.html)?$/.test(path)) return 'home';
    return /^\/video\/(?:BV\w+|av\d+)\/?$/.test(path) ? 'play' : '';
  }
  function parse(el, area, activeFeedback) {
    if (area === 'home' ? !(el.matches('.bili-video-card.is-rcmd') || el.closest(HOME))
                        : !(el.matches('.video-page-card-small') || el.closest(PLAY))) return;
    if (el.closest('.ad-report,.bili-ad,.ad-card,.video-page-operator-card-small,.video-pod,.video-sections,.video-episodes,.multi-page,.playlist,.video-playlist,.bili-comments,#comment') ||
        el.querySelector('.bili-video-card__info--ad,.bili-video-card__info--ad-text,.bili-video-card__info--ad-icon,.ad-icon,[data-ad-id]')) return;
    const t = el.querySelector(TITLE);
    const title = (t?.getAttribute('title') || t?.textContent || '').trim();
    if (!title) return;
    const base = match(title,area,false,'');
    if (!base) return;
    const withLabel = match(title,area,true,'');
    const wantLabel = Boolean((!base.reason && withLabel?.reason) ||
      (activeFeedback && !base.feedback && withLabel?.feedback));
    const fbWantsTag = cfg.fbSame ? cfg.hideTag : Boolean(cfg.fbTag || (cfg.fbCustom && cfg.feedbackKeywords.trim()));
    const wantTag = Boolean(
      (cfg.hideTag && cfg[area] && !base.reason) ||
      (activeFeedback && !base.feedback && fbWantsTag)
    );
    if (!base.reason && !(activeFeedback && base.feedback) && !wantLabel && !wantTag) return;
    const link = t.closest('a[href]') || t.querySelector('a[href]') || el.querySelector('a[href*="/video/"]');
    const id = Qing.video(link);
    if (!id || cfg.allow.includes(id) || (area === 'play' && id === Qing.video(location))) return;
    let declared = false;
    if (wantLabel) {
      for (const badge of el.querySelectorAll('.video-argue .argue-text,.argue-text,.bili-video-card__info--argue,.bili-video-card__info--icon-text')) {
        if (Qing.isDeclaration(badge.textContent)) { saveLabel(id,true); break; }
      }
      declared = labels.get(id) === true;
    }
    const tags = wantTag && typeof biliTags.get(id) === 'string' ? biliTags.get(id) : '';
    if (wantLabel || wantTag) candidates.push({el,link,id,wantLabel,wantTag});
    const resolved = (declared || tags) ? match(title,area,declared,tags) : base;
    if (!resolved) return;
    const {reason,feedback} = resolved;
    if (!reason && !(activeFeedback && feedback)) return;
    const user = el.querySelector('a[href*="space.bilibili.com/"]');
    const mid = user?.origin === 'https://space.bilibili.com' ?
      Qing.path(user.pathname).match(/^\/([1-9]\d*)\/?$/)?.[1] || '' : '';
    const params = new URLSearchParams(link.search);
    const track = params.get('trackid') || params.get('track_id') || '';
    const overseas = !!el.closest('.recommended-container_overseas') || /^\/(?:zh-|en\/)/i.test(link.pathname);
    return {id, mid, title, tags, reason, feedback, declared, page:area, overseas, track:track.slice(0,180)};
  }
  function scan() {
    lastScan = Date.now();
    candidates = [];
    if(adapter) adapter.begin();
    const nextRoute = routeKey();
    if (nextRoute !== route) {
      route = nextRoute;
      batchPool = new Map();
    }
    const area = page(), next = new Set(), found = new Map();
    const activeFeedback = Boolean(cfg.account && cfg.account === login() && (!adapter || (yt ? cfg.ytConsent : fb ? cfg.fbConsent : ig ? cfg.igConsent : th ? cfg.thConsent : cfg.xConsent)));
    elements = new Map();
    const scopeActive = (fb || ig) ? (cfg.home || cfg.play) : cfg[area];
    if (cfg.enabled && area && (scopeActive || (activeFeedback && !cfg.onlyHidden))) {
      for (const el of document.querySelectorAll(CARD)) {
        if (!adapter && biliDisliked.has(el) && el.querySelector('.bili-video-card__no-interest')) {
          const wrapper = area === 'home' && (el.closest('.feed-card') || el.closest('.bili-feed-card'));
          const box = wrapper && wrapper.querySelectorAll(CARD).length === 1 ? wrapper : el;
          if (!box.hasAttribute(ATTR)) box.setAttribute(ATTR,'');
          next.add(box);
          continue;
        }
        const data = adapter ? adapter.parse(el,area,match,cfg,activeFeedback,labelStore) : parse(el,area,activeFeedback);
        if (!data) continue;
        if (adapter && unavailable.has(data.id)) data.canSend = false;
        if (data.reason) {
          const wrapper = !adapter && area === 'home' && (el.closest('.feed-card') || el.closest('.bili-feed-card'));
          const box = wrapper && wrapper.querySelectorAll(CARD).length === 1 ? wrapper : el;
          if (!box.hasAttribute(ATTR)) box.setAttribute(ATTR,'');
          next.add(box);
        }
        if (data.isSurvey) continue;
        if (!found.has(data.id) || (!yt && !fb && !ig && !th && !found.get(data.id)?.mid)) {
          found.set(data.id,data);
          elements.set(data.id,el);
        }
        // Preserve scrolled-past X tweets ONLY when a harvested DontLike feedbackUrl exists for silent batching.
        if (x && cfg.xBatch && data.hasToken && data.feedback && data.mid && data.canSend !== false && !unavailable.has(data.id)) {
          batchPool.set(data.id, data);
          if (batchPool.size > 60) batchPool.delete(batchPool.keys().next().value);
        }
      }
    }
    for (const el of hidden) if (!next.has(el)) el.removeAttribute(ATTR);
    hidden = next;
    cards = found;
    const hiddenCount = cfg.enabled && area ? [...cards.values()].filter(r => r.reason).length : 0;
    if (hiddenCount !== lastBadge && chrome.runtime?.id) {
      lastBadge = hiddenCount;
      try { chrome.runtime.sendMessage?.({ type: 'badge', count: hiddenCount })?.catch?.(() => {}); } catch {}
    }
    if (!timer && !sending && cfg.account && (cards.size || batchPool.size)) {
      const fastBatch = (yt && cfg.ytBatch) || (x && cfg.xBatch);
      schedule(fastBatch ? 350 : 500);
    }
    if ((!adapter || yt) && candidates.length && !reading && Date.now() >= Math.max(nextRead, blockedUntil)) {
      inspectNext();
    }
  }
  // Leading-edge scan hides newly inserted X/YouTube cards before first paint to avoid flicker.
  function rescan(immediate = false) {
    if (immediate && !scanTimer) {
      scan();
      scanTimer = setTimeout(() => {
        scanTimer = 0;
        if (scanDirty) { scanDirty = false; scan(); }
      }, 50);
      return;
    }
    if (scanTimer) { scanDirty = true; return; }
    scanTimer = setTimeout(() => {
      scanTimer = 0;
      scan();
    }, 40);
  }
  const sent = (id, account) => ledger.seen?.[account + '/' + id] > Date.now() - 30*86400000;
  function waiting(account) {
    const out = [], seenIds = new Set();
    const accept = row => row.feedback && (yt || fb || ig || th || row.mid) && row.canSend !== false &&
      !unavailable.has(row.id) && !cfg.allow.includes(row.id) && !sent(row.id, account);
    for (const row of cards.values()) {
      if (accept(row)) { out.push(row); seenIds.add(row.id); }
    }
    if (x && cfg.xBatch) {
      for (const [id, row] of batchPool) {
        if (seenIds.has(id)) continue;
        if (sent(id, account) || cfg.allow.includes(id) || unavailable.has(id)) { batchPool.delete(id); continue; }
        if (accept(row)) { out.push(row); seenIds.add(id); }
      }
    }
    return out;
  }
  function schedule(ms) {
    clearTimeout(timer);
    timer = setTimeout(pump,ms);
  }
  async function pump(force = false) {
    timer = 0;
    if (!chrome.runtime.id || sending || !cfg.enabled || !cfg.account ||
        document.hidden || (!force && !document.hasFocus()) || ledger.pause || (!cards.size && !batchPool.size)) return;
    if (ledger.day === Qing.day() && ledger.count >= cfg.limit) return;
    const account = login();
    if (!account || account !== cfg.account) return;
    const queue = waiting(account);
    if (!queue.length) return;
    // Track 2: Silent batch feedback via harvested tokens (YouTube / X, works mid-scroll and past virtualized unmount).
    const silentBatch = (yt && cfg.ytBatch && cfg.ytConsent) || (x && cfg.xBatch && cfg.xConsent);
    if (silentBatch && adapter?.hasTokens) {
      const candidatesBatch = queue.slice(0, yt ? 10 : 5);
      const readyIds = await adapter.hasTokens(candidatesBatch.map(r => r.id));
      if (readyIds.length) {
        const readySet = new Set(readyIds);
        const batchItems = candidatesBatch.filter(r => readySet.has(r.id));
        sending = true;
        let response;
        try {
          response = await chrome.runtime.sendMessage({type:'sendBatch', account, items:batchItems, force});
        } catch {} finally {
          sending = false;
        }
        if (response?.unavailableIds?.length) {
          for (const id of response.unavailableIds) {
            batchPool.delete(id);
            if (!elements.has(id)) unavailable.add(id);
          }
        }
        if (response && !response.stop && !response.error) {
          schedule(Math.max(450, response.wait || (response.skip ? 1200 : cfg.interval*1000+100)));
        }
        return;
      }
      // Drop unmounted batchPool items that have no harvested token so we don't spin on them.
      if (x) {
        for (const row of candidatesBatch) {
          if (!elements.has(row.id)) batchPool.delete(row.id);
        }
      }
    }
    // Track 1: Single-item DOM feedback (only for cards currently mounted in DOM, with scroll-idle guard).
    const domItem = queue.find(row => !adapter || elements.has(row.id));
    if (!domItem) return;
    if ((adapter || domItem.page === 'home') && !force) {
      const sinceScroll = Date.now() - lastScroll;
      if (sinceScroll < 450) return schedule(480 - sinceScroll);
    }
    sending = true;
    let response;
    try {
      response = await chrome.runtime.sendMessage({type:'send',account,item:domItem,id:domItem.id,force});
    } catch {} finally {
      sending = false;
    }
    if (response && !response.stop && !response.error) {
      schedule(Math.max(450, response.wait || (response.skip ? 900 : cfg.interval*1000+100)));
    }
  }
  const biliWait = async (test, ms) => {
    const end = Date.now() + ms;
    do { const v = test(); if (v) return v; await new Promise(r => setTimeout(r, 35)); } while (Date.now() < end);
  };
  const BILI_DISLIKE_ITEM = /^(?:内容不感兴趣|內容不感興趣|不感兴趣|不感興趣)$/;
  const BILI_BAD_ITEM = /UP主|屏蔽|封鎖|封禁|檢舉|举报/i;
  const cleanBiliText = s => (s || '').normalize('NFKC').replace(/\s+/g, '').trim();
  function fireHover(node, leave = false) {
    if (!node) return;
    const types = leave ? ['pointerout', 'mouseout', 'pointerleave', 'mouseleave'] : ['pointerover', 'mouseover', 'pointerenter', 'mouseenter'];
    for (const type of types) {
      const Ctor = type.startsWith('pointer') && typeof PointerEvent === 'function' ? PointerEvent : MouseEvent;
      node.dispatchEvent(new Ctor(type, { bubbles: type.endsWith('over') || type.endsWith('out'), cancelable: true, view: window }));
    }
  }
  const openBiliPanels = () => [...document.querySelectorAll('.bili-video-card__info--no-interest-panel')].filter(p => p.getClientRects().length);
  async function biliNativeDislike(target, row, account) {
    if (!target?.isConnected || target.querySelector('.bili-video-card__no-interest')) {
      if (target?.querySelector('.bili-video-card__no-interest')) { biliDisliked.add(target); return {ok:true, method:'native'}; }
      return null;
    }
    if (openBiliPanels().length ||
        document.activeElement?.closest('input,textarea,[contenteditable="true"]')) return {skip:true};
    const path = routeKey();
    const wrap = target.querySelector('.bili-video-card__wrap') || target;
    const hiddenHost = target.closest('[' + ATTR + ']');
    let interrupted = false, clicked = false, acting = false, quiet = false, btn = null, panel = null;
    const stop = ev => { if (ev.isTrusted) interrupted = true; };
    const evs = ['pointerdown', 'keydown', 'wheel'];
    const ready = () => !interrupted && !document.hidden && document.hasFocus() &&
      routeKey() === path && login() === account && target.isConnected;
    evs.forEach(e => window.addEventListener(e, stop, true));
    try {
      if (hiddenHost) {
        acting = true;
        hiddenHost.setAttribute('data-qingliu-acting', '');
        void hiddenHost.offsetHeight;
        await new Promise(r => setTimeout(r, 16));
        if (!ready()) return {skip:true};
      }
      quiet = true;
      document.documentElement.setAttribute('data-qingliu-quiet-menu', '');
      // 2026 Bilibili Vue binds @mouseenter directly on .bili-video-card__wrap to mount the three-dot button,
      // and binds @mouseenter on .bili-video-card__info--no-interest (hover popover, not click!) to open the panel.
      fireHover(wrap, false);
      if (wrap !== target) fireHover(target, false);
      btn = await biliWait(() => {
        const b = target.querySelector('.bili-video-card__info--no-interest');
        return b && b.getClientRects().length ? b : null;
      }, 700);
      if (!ready()) return {skip:true};
      if (!btn) return null; // Legacy/overseas card without hover menu -> fall back to API
      fireHover(btn, false);
      panel = await biliWait(() => {
        const panels = openBiliPanels();
        return panels.length === 1 && panels[0].querySelector('.bili-video-card__info--no-interest-panel--item') ? panels[0] : null;
      }, 1200);
      if (!ready()) return {skip:true};
      if (!panel) return null;
      const items = [...panel.querySelectorAll('.bili-video-card__info--no-interest-panel--item')].filter(n => {
        const txt = cleanBiliText(n.textContent);
        return BILI_DISLIKE_ITEM.test(txt) && !BILI_BAD_ITEM.test(txt);
      });
      if (items.length !== 1) return null;
      const clickTime = Date.now();
      clicked = true;
      items[0].click();
      const ok = await biliWait(() => (
        lastBiliDislikeAck >= clickTime ||
        Boolean(target.querySelector('.bili-video-card__no-interest'))
      ), 3200);
      if (ok) {
        if (hiddenHost) biliDisliked.add(target);
        biliDislikedById.set(row.id, target);
        if (biliDislikedById.size > 100) biliDislikedById.delete(biliDislikedById.keys().next().value);
        return {ok:true, method:'native'};
      }
      return {error:'B 站原生不感興趣未回傳確認，已暫停。'};
    } finally {
      evs.forEach(e => window.removeEventListener(e, stop, true));
      if (btn?.isConnected) fireHover(btn, true);
      fireHover(wrap, true);
      if (wrap !== target) fireHover(target, true);
      if (acting && hiddenHost) hiddenHost.removeAttribute('data-qingliu-acting');
      if (quiet) document.documentElement.removeAttribute('data-qingliu-quiet-menu');
    }
  }
  async function biliNativeUndo(target) {
    if (!target?.isConnected) return null;
    const revert = target.querySelector('.bili-video-card__no-interest .revert-btn');
    if (!revert) return null;
    const hiddenHost = target.closest('[' + ATTR + ']');
    let acting = false;
    try {
      if (hiddenHost) {
        acting = true;
        hiddenHost.setAttribute('data-qingliu-acting', '');
        void hiddenHost.offsetHeight;
        await new Promise(r => setTimeout(r, 16));
      }
      const clickTime = Date.now();
      biliDisliked.delete(target);
      for (const [k, v] of biliDislikedById) if (v === target) biliDislikedById.delete(k);
      revert.click();
      const ok = await biliWait(() => (
        lastBiliCancelAck >= clickTime || !target.querySelector('.bili-video-card__no-interest')
      ), 2500);
      return ok ? {ok:true} : null;
    } finally {
      if (acting && hiddenHost) hiddenHost.removeAttribute('data-qingliu-acting');
    }
  }
  async function post({account,row,undo}) {
    if (login() !== account) return undo ? {error:'請先登入原帳號'} : {skip:true};
    const config = (await local.get(configKey))[configKey];
    if (adapter) {
      if (undo) return {skip:true};
      const check = async () => {
        configure((await local.get(configKey))[configKey]);
        scan();
        const current = cards.get(row.id);
        return !!((yt ? cfg.ytConsent : fb ? cfg.fbConsent : ig ? cfg.igConsent : th ? cfg.thConsent : cfg.xConsent) && cfg.account === account && current?.canSend && current.feedback &&
          current.mid===row.mid && current.title===row.title && current.feedback===row.feedback &&
          current.page===row.page && current.declared===row.declared && elements.get(row.id)===target);
      };
      const target = elements.get(row.id);
      if (!target || !await check()) return {skip:true};
      const outcome = await adapter.post(target,row,account,check);
      if (outcome?.unavailable) { unavailable.add(row.id); rescan(); }
      return outcome;
    }
    if (!undo) {
      configure(config);
      scan();
      const current = cards.get(row.id);
      if (document.hidden || !document.hasFocus() || cfg.account !== account ||
          !current?.feedback || current.feedback !== row.feedback || current.mid !== row.mid || current.title !== row.title ||
          (current.tags || '') !== (row.tags || '') ||
          current.page !== row.page || current.declared !== row.declared) return {skip:true};
      const target = elements.get(row.id);
      // Prefer 2026 Bilibili's native home card menu so Bilibili sends WBI (w_rid/wts), x-bili-device-req-json, and Tianma telemetry!
      if (row.page === 'home' && target) {
        const nativeRes = await biliNativeDislike(target, row, account);
        if (nativeRes) return nativeRes;
      }
    } else {
      const target = biliDislikedById.get(row.id) || elements.get(row.id);
      if (target) {
        const nativeUndo = await biliNativeUndo(target);
        if (nativeUndo) return nativeUndo;
      }
    }
    const csrf = cookie('bili_jct');
    if (!csrf || login() !== account) return {error:'請重新登入 B 站'};
    const home = row.page === 'home';
    const body = new URLSearchParams({
      app_id:row.overseas ? '182' : '100', platform:'5', goto:'av',
      id:row.id, mid:row.mid, track_id:row.track, reason_id:'1',
      feedback_page:home ? '1' : '2', spmid:home ? '333.1007.0.0' : '333.788.0.0',
      from_spmid:'', csrf
    });
    try {
      const res = await fetch(API + (undo ? '/cancel' : ''), {
        method:'POST', credentials:'include', redirect:'error',
        body, signal:AbortSignal.timeout(12000)
      });
      if (!res.ok) return {error:'HTTP ' + res.status};
      const data = await res.json();
      if (data.code === 0 || data.code === '0') return {ok:true, method:'api'};
      return {error:'B 站回應 ' + String(data.code ?? '格式不符').slice(0,12) + ' ' + String(data.message || '').slice(0,50)};
    } catch { return {error:'連線中斷或回應異常，結果未知'}; }
  }
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (sender.id !== chrome.runtime.id || !cfg) return;
    if (msg.type === 'post') {
      post(msg).then(reply, () => reply({error:'頁面操作失敗'}));
      return true;
    }
    if (msg.type === 'postBatch' && adapter?.postBatch) {
      adapter.postBatch(msg.rows, msg.account).then(reply, () => reply({error:'批次回饋操作失敗'}));
      return true;
    }
    if (msg.type === 'flush') {
      scan();
      const account = login();
      const count = waiting(account).length;
      const isBatch = Boolean((yt && cfg.ytBatch) || (x && cfg.xBatch));
      if (count && account && account === cfg.account && !ledger.pause) {
        clearTimeout(timer);
        if (isBatch) pump(true);
        else schedule(220);
        reply({ok:true, count, batch:isBatch});
      } else {
        reply({ok:false, count});
      }
      return;
    }
    if (msg.type === 'status') {
      if (!lastScan || route !== routeKey() || msg.rescan) scan();
      else if (Date.now() - lastScan > 1500) rescan();
      const account = login();
      reply({site,page:page(), account, count:[...cards.values()].filter(x=>x.reason).length, waiting:waiting(account).length, labels:inspectStatus(),
        diagnostics:adapter?adapter.diagnostics():undefined,items:[...cards.values()].slice(0,100)});
    }
    if (msg.type === 'cancel') {
      chrome.runtime.sendMessage({type:'undo',account:login(),id:msg.id})
        .then(reply,() => reply({error:'無法聯絡擴充功能'}));
      return true;
    }
  });
  function configure(config) {
    cfg = Qing.configFor(site,config);
    match = Qing.policy(cfg);
  }
  async function init() {
    const saved = await local.get([configKey,ledgerKey]);
    configure(saved[configKey]);
    ledger = saved[ledgerKey] || {};
    chrome.storage.onChanged.addListener((updates,area) => {
      if (area !== 'local') return;
      if (updates[configKey]) {
        configure(updates[configKey].newValue);
        clearTimeout(timer); timer = 0;
        rescan();
      }
      if (updates[ledgerKey]) {
        ledger = updates[ledgerKey].newValue || {};
        if (!sending && !timer && cfg.account && !ledger.pause) schedule(1200);
      }
    });
    observer = new MutationObserver(records => {
      if (scanTimer) { scanDirty = true; return; }
      for (const r of records) {
        const el = r.target.nodeType === 1 ? r.target : r.target.parentElement;
        if (yt && (route !== routeKey() || el?.closest('ytd-active-account-header-renderer,yt-active-account-header-view-model,#avatar-btn,tp-yt-iron-dropdown,ytd-guide-renderer'))) return rescan(true);
        if (x && (route !== routeKey() || el?.closest('[role="tab"],[role="tablist"],[data-testid="AppTabBar_Profile_Link"],[role="heading"]'))) return rescan(true);
        if (fb && route !== routeKey()) return rescan(true);
        if (ig && route !== routeKey()) return rescan(true);
        if (th && route !== routeKey()) return rescan(true);
        if (el?.closest(CARD) || el?.closest('['+ATTR+']')) return rescan(true);
        if (r.type !== 'childList') continue;
        for (const n of [...r.addedNodes,...r.removedNodes]) {
          if (n.nodeType === 1 && (n.matches(CARD) || n.querySelector(CARD))) return rescan(true);
        }
      }
    });
    observer.observe(document,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:yt ? ['href','title','aria-label','src','page-subtype','hidden','aria-hidden'] : x ? ['href','aria-selected','aria-label','data-active','data-selected','aria-current','data-state','tabindex'] : fb ? ['href','aria-label','aria-posinset','data-virtualized'] : ig ? ['href','aria-label','alt'] : th ? ['href','aria-label','title','alt'] : ['href','title']});
    scan();
    const wake = () => { if (!document.hidden) { rescan(true); schedule(450); } };
    const onWheel = () => {
      lastScroll = Date.now();
      const fastBatch = (yt && cfg.ytBatch) || (x && cfg.xBatch);
      if (!fastBatch && !document.hidden && !sending && cfg.account && (cards.size || batchPool.size) && !ledger.pause) schedule(500);
    };
    window.addEventListener('focus',wake);
    window.addEventListener('pageshow',wake);
    window.addEventListener('wheel',onWheel,{passive:true,capture:true});
    document.addEventListener('visibilitychange',wake);
    // Zero-idle-cost pre-warm: wakes the MV3 extension host only when the pointer moves toward the top toolbar or tab activates.
    let lastWarm = 0;
    const warm = () => {
      if (!chrome.runtime?.id || document.hidden) return;
      const now = Date.now();
      if (now - lastWarm < 20000) return;
      lastWarm = now;
      try { chrome.runtime.sendMessage?.({ type: 'ping' })?.catch?.(() => {}); } catch {}
    };
    document.documentElement.addEventListener('mouseleave', ev => {
      if (ev.clientY <= 80) warm();
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) warm(); });
    if (yt) {
      document.addEventListener('yt-navigate-finish',() => rescan(true));
      document.addEventListener('yt-page-data-updated',() => rescan(true));
    }
    const checkTimer = (x || fb || ig || th) ? null : setInterval(inspectNext,300);
    const monitor = setInterval(() => {
      if (!chrome.runtime.id) {
        observer.disconnect(); clearInterval(monitor); clearInterval(checkTimer); clearTimeout(timer);
        for (const el of hidden) el.removeAttribute(ATTR);
        return;
      }
      if (document.hidden) return;
      if (route !== routeKey() || adapter) rescan();
      if (!timer && !sending && cfg.account && (cards.size || batchPool.size) && !ledger.pause) schedule(1000);
    },5000);
  }
  init();
})();



