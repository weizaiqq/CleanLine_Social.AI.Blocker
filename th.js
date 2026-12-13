'use strict';
// Read desktop Threads feed posts on www.threads.com / www.threads.net. No cookies or private tokens.
const QingTH = (() => {
  const FEED = '[role="region"][aria-label="直欄內文"],[role="region"][aria-label*="Column" i],main';
  const CARD = 'div[data-pressable-container="true"]';
  const MENU = '[role="menu"]';
  const ITEM = '[role="menuitem"]';
  const MORE_TITLE = /^(?:更多|more|その他|더 보기)$/i;
  const PROFILE_TITLE = /^(?:個人檔案|个人主页|profile|プロフィール|프로필)$/i;
  const SPONSORED_TEXT = /^(?:贊助|赞助|sponsored|広告|광고)$/i;
  const DISMISS = /^(?:不感興趣|不感兴趣|沒興趣|没兴趣|not interested|興味がない|관심 없음)(?:\s|$)/i;
  const AI_LABEL = /^(?:ai\s*資訊|ai\s*信息|ai\s*info|made with ai|imagined with ai|ai[- ]generated(?: (?:content|image|video))?|created (?:with|using) ai|altered or synthetic(?: content)?|(?:使用|透過|通过|由|以)?\s*ai\s*(?:製作|制作|生成|創作|创作|想像|想象)(?:的?(?:內容|内容|圖片|图片|影片|视频))?|(?:經|经过|經過)?(?:變造|变造|改造|改変)或合成的?(?:內容|内容)?|ai で作成|ai生成)$/i;
  const SURVEY_RE = /(?:已隱藏串文|已隱藏貼文|已隐藏帖子|已隐藏贴文|已隱藏廣告|你為什麼不感興趣|我們會減少顯示|post hidden|thread hidden|we['’]ll show fewer|why aren['’]t you interested|復原|撤销|undo)/i;
  const ACK = /(?:已隱藏串文|已隱藏貼文|已隐藏帖子|已隐藏贴文|已隱藏廣告|已隱藏|你為什麼不感興趣|我們會減少顯示|我們將減少顯示|感謝你的意見回饋|post hidden|thread hidden|we['’]ll show fewer|thanks for your feedback|投稿を非表示にしました|게시물을 숨겼습니다)/i;
  const BRIDGE_REQ = 'qingliu-th-req';
  const BRIDGE_RES = 'qingliu-th-res';
  const BRIDGE_META = 'qingliu-th-meta';
  const BRIDGE_ACK = 'qingliu-th-ack';

  const clean = s => (s || '').normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().replace(/\s+/g, ' ');
  const visible = el => Boolean(el && el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
  const route = () => location.pathname;
  const actions = new WeakMap();
  const graphMeta = new Map();
  const pendingBridge = new Map();
  let bridgeSeq = 0, stats, lastNetworkAck = 0;
  let pageStats = { apiHits: 0, preloaded: 0 };

  window.addEventListener('message', ev => {
    if (ev.source !== window || ev.origin !== location.origin) return;
    const msg = ev.data;
    if (!msg) return;
    if (msg.channel === BRIDGE_ACK && msg.ok) {
      lastNetworkAck = msg.time || Date.now();
      return;
    }
    if (msg.channel === BRIDGE_META) {
      if (msg.stats) pageStats = msg.stats;
      if (Array.isArray(msg.items)) {
        for (const item of msg.items) {
          if (!item?.id) continue;
          graphMeta.set(item.id, item);
          if (graphMeta.size > 2500) graphMeta.delete(graphMeta.keys().next().value);
        }
      }
      return;
    }
    if (msg.channel === BRIDGE_RES && typeof msg.reqId === 'string') {
      const resolver = pendingBridge.get(msg.reqId);
      if (resolver) { pendingBridge.delete(msg.reqId); resolver(msg.payload); }
    }
  });

  function bridge(action, timeoutMs = 1500) {
    return new Promise(resolve => {
      const reqId = 'qth' + (++bridgeSeq) + '_' + Math.random().toString(36).slice(2, 8);
      const timer = setTimeout(() => { pendingBridge.delete(reqId); resolve(null); }, timeoutMs);
      pendingBridge.set(reqId, payload => { clearTimeout(timer); resolve(payload); });
      window.postMessage({ channel: BRIDGE_REQ, reqId, action }, location.origin);
    });
  }
  bridge('dumpMeta', 1200).then(res => {
    if (res?.stats) pageStats = res.stats;
    if (!Array.isArray(res?.items)) return;
    for (const item of res.items) if (item?.id) graphMeta.set(item.id, item);
  });

  function hashId(str) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 'th_' + ((h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')).slice(0, 12);
  }

  function handleFromAt(href) {
    const m = (href || '').match(/^\/@([a-zA-Z0-9._]{1,30})(?:\/|$)/);
    return m ? m[1].toLowerCase() : '';
  }

  function login() {
    const navs = [...document.querySelectorAll('[role="navigation"]')];
    // Prefer visible left rail; also support icon svg[title="個人檔案"]
    for (const nav of navs) {
      if (!visible(nav)) continue;
      for (const a of nav.querySelectorAll('a[href^="/@"]')) {
        const h = handleFromAt(a.getAttribute('href'));
        if (h) return 'th:' + h;
      }
    }
    for (const a of document.querySelectorAll('[role="navigation"] a[href^="/@"]')) {
      const svg = a.querySelector('svg[title]');
      if (svg && PROFILE_TITLE.test(clean(svg.getAttribute('title')))) {
        const h = handleFromAt(a.getAttribute('href'));
        if (h) return 'th:' + h;
      }
    }
    return '';
  }

  function page() {
    const p = location.pathname;
    if (/^\/(?:for_you)?\/?$/i.test(p)) return 'home';
    if (/^\/following\/?$/i.test(p)) return 'play';
    return '';
  }

  function begin() {
    stats = { cards: 0, read: 0, marks: 0, preloaded: graphMeta.size, apiHits: pageStats.apiHits };
  }

  function extractShortcode(el) {
    for (const a of el.querySelectorAll('a[href*="/post/"]')) {
      if (a.parentElement?.closest(CARD) !== el && a.closest(CARD) !== el) continue;
      const m = (a.getAttribute('href') || '').match(/\/post\/([A-Za-z0-9_-]{6,20})(?:\/|$|\?)/);
      if (m) return m[1];
    }
    return '';
  }

  function extractAuthor(el) {
    for (const a of el.querySelectorAll('a[href^="/@"]')) {
      if (a.closest(CARD) !== el) continue;
      const h = handleFromAt(a.getAttribute('href'));
      if (h) return h;
    }
    return '';
  }

  function isSponsored(el) {
    for (const n of el.querySelectorAll('span,div,a')) {
      if (n.closest(CARD) !== el || n.children.length > 0) continue;
      if (SPONSORED_TEXT.test(clean(n.textContent))) return true;
    }
    return false;
  }

  function isSurveyCard(el) {
    if (el.querySelector('a[href*="/post/"]')) return false;
    const text = clean(el.textContent);
    return Boolean(text && text.length < 300 && SURVEY_RE.test(text));
  }

  function cleanThAlt(raw) {
    const s = clean(raw);
    if (!s || /(?:的大頭貼照|的头像|'s profile picture|profile picture|のプロフィール写真|프로필 사진)$/i.test(s)) return '';
    const stripped = s
      .replace(/^Photo (?:shared )?by .{1,80}? on [A-Z][a-z]+ \d{1,2}, \d{4}\.?\s*/i, '')
      .replace(/^(?:May be an image of|可能是.{1,20}的(?:圖像|塗鴉|插圖|照片))[.。]?\s*/i, '')
      .trim();
    return stripped.length >= 3 ? stripped : '';
  }

  function extractContent(el, author) {
    const parts = [];
    let declared = false;
    // Topic tag next to author (e.g. a[href*="serp_type=tags"])
    for (const tag of el.querySelectorAll('a[href*="serp_type=tags"]')) {
      if (tag.closest(CARD) !== el) continue;
      const t = clean(tag.textContent);
      if (t) parts.push(t);
    }
    // Primary body text inside div[lang] span[dir="auto"] (exclude author links/nicknames)
    const langSpans = [...el.querySelectorAll('div[lang] span[dir="auto"]')].filter(s => s.closest(CARD) === el && !s.closest('a[href^="/@"]'));
    const spans = langSpans.length ? langSpans : [...el.querySelectorAll('span[dir="auto"]')].filter(s =>
      s.closest(CARD) === el && !s.closest('a[href^="/@"],time,[role="button"],button'));
    for (const sp of spans) {
      const t = clean(sp.textContent);
      const low = t.toLowerCase();
      if (!t || (author && (low === author || low === '@' + author)) || SPONSORED_TEXT.test(t) || /^(?:翻譯|显示原文|顯示原文|還剩\d+小時|\d+[天小時分鐘週秒dhms]?|[\d.,萬万KMB]+)$/i.test(t)) continue;
      if (AI_LABEL.test(t)) { declared = true; continue; }
      parts.push(t);
    }
    // Self-quoted nested pressable card (only if quoted author === outer author!)
    for (const nested of el.querySelectorAll(CARD)) {
      if (nested === el) continue;
      const qAuthor = extractAuthor(nested);
      if (author && qAuthor && qAuthor === author) {
        const q = extractContent(nested, qAuthor);
        if (q.declared) declared = true;
        if (q.title) parts.push(q.title);
      }
    }
    const alts = [...el.querySelectorAll('img[alt]')]
      .filter(img => img.closest(CARD) === el)
      .map(img => cleanThAlt(img.getAttribute('alt')))
      .filter(Boolean);
    if (!declared && alts.some(a => AI_LABEL.test(a))) declared = true;
    if (!declared) {
      for (const n of el.querySelectorAll('[aria-label]')) {
        if (n.closest(CARD) !== el) continue;
        const l = clean(n.getAttribute('aria-label'));
        if (l && AI_LABEL.test(l)) { declared = true; break; }
      }
    }
    const unique = parts.filter((s, i, arr) => !arr.some((o, j) => j !== i && o.length > s.length && o.includes(s)));
    return { title: clean([...unique, ...alts].filter(Boolean).join(' ')), declared };
  }

  function moreButton(el) {
    for (const svg of el.querySelectorAll('svg[title],svg[aria-label]')) {
      if (svg.closest(CARD) !== el) continue;
      const t = clean(svg.getAttribute('title') || svg.getAttribute('aria-label'));
      if (MORE_TITLE.test(t)) {
        const btn = svg.closest('[role="button"][aria-haspopup="menu"],[role="button"],button');
        if (btn && btn.closest(CARD) === el) return btn;
      }
    }
    return null;
  }

  function parse(el, area, match, cfg, activeFeedback) {
    if (!el.closest(FEED) || el.parentElement?.closest(CARD)) return;
    if (cfg.thHideSurvey && isSurveyCard(el)) {
      return { id: 'th_survey_' + hashId(el.textContent), title: '', reason: '靜默隱藏回饋卡片', feedback: '', isSurvey: true, canSend: false };
    }
    const author = extractAuthor(el);
    let id = extractShortcode(el);
    if (!author && !id) return;
    stats.cards++;
    const meta = id ? graphMeta.get(id) : null;
    const isAd = Boolean(isSponsored(el) || meta?.isAd);
    if (isAd && !cfg.thAds) return;
    const dom = extractContent(el, author);
    const declared = Boolean(meta?.declared || dom.declared);
    const bodyText = dom.title && meta?.title && meta.title.length > dom.title.length ? meta.title : (dom.title || meta?.title || '');
    const handle = author || meta?.username || '';
    const displayTitle = clean([handle ? '@' + handle : '', bodyText].filter(Boolean).join(' · '));
    // Never feed author @handle/nickname into keyword matching (avoids false positives on AI-like usernames such as wEeizAi / wEeiz_Ai).
    const evalText = bodyText;
    if (!displayTitle && !declared) return;
    if (!id) id = hashId((isAd ? 'ad|' : '') + handle + '|' + bodyText.slice(0, 120));
    stats.read++;
    if (declared) stats.marks++;
    if (cfg.allow.includes(id)) return;
    const myAccount = login();
    if (myAccount && handle && 'th:' + handle === myAccount) return;
    const sourceKey = handle ? 'th:' + handle : '';
    const sourceBlocked = Boolean(!isAd && sourceKey && (cfg.blockedSources || []).includes(sourceKey));
    let decision = match(evalText, area, declared);
    // Respect general advertisers: NEVER hide or touch non-AI ads!
    if (isAd && (!decision || (!decision.reason && !(activeFeedback && decision.feedback)))) return;
    if (sourceBlocked && cfg[area]) {
      decision = { reason: '已屏蔽帳號：@' + handle, feedback: decision?.feedback || '' };
    }
    if (!decision || !(decision.reason || (activeFeedback && decision.feedback))) return;
    const button = moreButton(el);
    actions.set(el, { id, button, isAd });
    return {
      id, author: handle, sourceKey, isAd, title: evalText, displayTitle, declared, page: area,
      ...decision, canSend: Boolean(button)
    };
  }

  const menus = () => [...document.querySelectorAll(MENU)].filter(visible)
    .filter((n, i, a) => !a.some(o => o !== n && o.contains(n)));
  const wait = async (test, ms) => {
    const end = Date.now() + ms;
    do { const v = test(); if (v) return v; await new Promise(r => setTimeout(r, 40)); } while (Date.now() < end);
  };

  async function post(el, row, account, check) {
    const action = actions.get(el), button = action?.button, path = route();
    let interrupted = false, clicked = false, acting = false, quiet = false, menu;
    const stop = ev => { if (ev.isTrusted) interrupted = true; };
    const events = ['pointerdown', 'keydown', 'wheel'];
    const ready = () => !interrupted && document.hasFocus() && !document.hidden && path === route() &&
      login() === account && el.isConnected && el.contains(button) && actions.get(el)?.button === button;
    if (!button) return { unavailable: true };
    if (action.id !== row.id || !ready() || menus().length ||
      document.activeElement?.closest('input,textarea,[contenteditable="true"]')) return { skip: true };
    events.forEach(e => window.addEventListener(e, stop, true));
    const alerts = () => [...document.querySelectorAll('[role="alert"],[role="status"]')].filter(visible);
    const initialAlerts = new Map(alerts().map(n => [n, clean(n.textContent)]));
    try {
      if (el.hasAttribute('data-qingliu-hidden')) {
        acting = true;
        el.setAttribute('data-qingliu-acting', '');
        await new Promise(r => requestAnimationFrame(r));
        if (!ready()) return { skip: true };
      }
      quiet = true;
      document.documentElement.setAttribute('data-qingliu-quiet-menu', '');
      button.click();
      menu = await wait(() => { const all = menus(); return all.length === 1 && all[0].querySelector(ITEM) && all[0]; }, 1800);
      if (!ready()) return { skip: true };
      if (!menu) return { error: 'Threads 未顯示貼文選單，已暫停。' };
      // STRICT: Only click "不感興趣" — NEVER "萬事問 Meta AI", "噤聲", "限制", "取消追蹤", "封鎖", "檢舉"!
      const opts = [...menu.querySelectorAll(ITEM)].filter(n =>
        visible(n) && DISMISS.test(clean(n.textContent)) && !/Meta AI|噤聲|靜音|限制|取消追蹤|封鎖|檢舉|mute|restrict|unfollow|block|report/i.test(clean(n.textContent)));
      if (opts.length !== 1) return { unavailable: true };
      if (!await check() || !ready() || menus().length !== 1 || menus()[0] !== menu || !opts[0].isConnected) return { skip: true };
      clicked = true;
      const beforeText = clean(el.textContent);
      const clickTime = Date.now();
      opts[0].click();
      const ok = await wait(() => login() === account && route() === path && (
        lastNetworkAck >= clickTime ||
        alerts().some(n => !n.closest(CARD) && initialAlerts.get(n) !== clean(n.textContent) && ACK.test(clean(n.textContent))) ||
        (el.isConnected && clean(el.textContent) !== beforeText && ACK.test(clean(el.textContent))) ||
        (!menus().includes(menu) && !el.isConnected)
      ), 3600);
      return ok ? { ok: true } : { error: 'Threads 未顯示明確回饋確認，已暫停。' };
    } finally {
      events.forEach(e => window.removeEventListener(e, stop, true));
      if (acting) el.removeAttribute('data-qingliu-acting');
      if (quiet) document.documentElement.removeAttribute('data-qingliu-quiet-menu');
      if (!clicked && !interrupted && menu && visible(menu) && menus()[0] === menu) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, composed: true }));
      }
    }
  }

  return { CARD, login, page, parse, post, begin, route, diagnostics: () => stats };
})();
