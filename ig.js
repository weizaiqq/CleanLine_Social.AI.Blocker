'use strict';
// Read desktop Instagram Home Feed & Explore cards on www.instagram.com. No cookies or private tokens.
const QingIG = (() => {
  const CARD = 'main article,main a[href*="/p/"],main a[href*="/reel/"]';
  const DIALOG = '[role="dialog"],[role="menu"]';
  const FOLLOW_BTN = /^(?:追蹤|追踪|關注|关注|follow|フォローする|팔로우)$/i;
  const SUGGESTED_TEXT = /^(?:為你推薦|为你推荐|suggested for you|おすすめ|회원님을 위한 추천)$/i;
  const SPONSORED_TEXT = /^(?:贊助|赞助|sponsored|広告|광고)$/i;
  const MORE_LABEL = /^(?:更多選項|更多选项|more options|その他のオプション|옵션 더 보기)$/i;
  const DISMISS = /^(?:沒興趣|没兴趣|不感興趣|不感兴趣|not interested|興味がない|관심 없음)(?:\s|$)/i;
  const AI_LABEL = /^(?:ai\s*資訊|ai\s*信息|ai\s*info|made with ai|imagined with ai|ai[- ]generated(?: (?:content|image|video))?|created (?:with|using) ai|altered or synthetic(?: content)?|(?:使用|透過|通过|由|以)?\s*ai\s*(?:製作|制作|生成|創作|创作|想像|想象)(?:的?(?:內容|内容|圖片|图片|影片|视频))?|(?:經|经过|經過)?(?:變造|变造|改造|改変)或合成的?(?:內容|内容)?|ai で作成|ai生成)$/i;
  const SURVEY_RE = /(?:已隱藏貼文|已隐藏帖子|已隐藏贴文|已隱藏廣告|已隐藏广告|你為什麼不感興趣|你为什么不感兴趣|我們會減少顯示這類|我们会减少显示这类|post hidden|ad hidden|we['’]ll show fewer (?:posts|ads) like this|why aren['’]t you interested|復原|撤销|undo)/i;
  const ACK = /(?:已隱藏貼文|已隐藏帖子|已隐藏贴文|已隱藏廣告|已隐藏广告|你為什麼不感興趣|你为什么不感兴趣|我們會減少顯示|我们会减少显示|感謝你的意見回饋|感謝你的回饋|post hidden|ad hidden|we['’]ll show fewer|thanks for your feedback|投稿を非表示にしました|게시물을 숨겼습니다)/i;
  const RESERVED_PATH = /^(?:explore|reels|direct|accounts|stories|p|reel|tv|legal|about|developer|api|graphql|challenge|auth_platform)$/i;
  const BRIDGE_REQ = 'qingliu-ig-req';
  const BRIDGE_RES = 'qingliu-ig-res';
  const BRIDGE_META = 'qingliu-ig-meta';
  const BRIDGE_ACK = 'qingliu-ig-ack';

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
      const reqId = 'qig' + (++bridgeSeq) + '_' + Math.random().toString(36).slice(2, 8);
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
    return 'ig_' + ((h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')).slice(0, 12);
  }

  function handleFromLink(a) {
    if (!a?.href) return '';
    try {
      const u = new URL(a.href, location.origin);
      if (u.origin !== location.origin) return '';
      const m = u.pathname.match(/^\/([a-zA-Z0-9._]{1,30})\/?$/);
      if (m && !RESERVED_PATH.test(m[1])) return m[1].toLowerCase();
    } catch {}
    return '';
  }

  function login() {
    // 1. Left navigation profile avatar link (works even in icon-only sidebar layout)
    for (const a of document.querySelectorAll('a[href]')) {
      if (a.closest('main article')) continue;
      const img = a.querySelector('img[alt]');
      const alt = clean(img?.getAttribute('alt') || '');
      if (alt && /(?:的大頭貼照|的头像|'s profile picture|profile picture|のプロフィール写真|프로필 사진)$/i.test(alt)) {
        const h = handleFromLink(a);
        if (h) return 'ig:' + h;
      }
    }
    // 2. Left navigation explicit Profile label
    for (const a of document.querySelectorAll('nav a[href],[role="navigation"] a[href]')) {
      if (/^(?:個人檔案|个人主页|profile|プロフィール|프로필)$/i.test(clean(a.textContent || a.getAttribute('aria-label')))) {
        const h = handleFromLink(a);
        if (h) return 'ig:' + h;
      }
    }
    return '';
  }

  function page() {
    const p = location.pathname;
    if (p === '/' || p === '') return 'home';
    if (/^\/explore\/?$/i.test(p)) return 'home';
    return '';
  }

  function begin() {
    stats = { cards: 0, read: 0, recommended: 0, marks: 0, preloaded: graphMeta.size, apiHits: pageStats.apiHits };
  }

  function extractShortcode(el) {
    if (el.tagName === 'A') {
      const m = (el.getAttribute('href') || '').match(/^\/(?:p|reels?)\/([A-Za-z0-9_-]{6,20})(?:\/|$|\?)/);
      return m ? m[1] : '';
    }
    for (const a of el.querySelectorAll('a[href*="/p/"],a[href*="/reel/"],a[href*="/reels/"]')) {
      const m = (a.getAttribute('href') || '').match(/^\/(?:p|reels?)\/([A-Za-z0-9_-]{6,20})(?:\/|$|\?)/);
      if (m) return m[1];
    }
    return '';
  }

  function extractAuthor(el) {
    for (const a of el.querySelectorAll('a[href]')) {
      const h = handleFromLink(a);
      if (h) return h;
    }
    return '';
  }

  function isSponsored(el) {
    if (el.querySelector('a[href^="https://www.facebook.com/ads/ig_redirect/"],a[href*="a_mpk="],a[href*="enable_persistent_cta="]')) return true;
    for (const n of el.querySelectorAll('span[dir="auto"],div,a')) {
      if (n.children.length > 0) continue;
      if (SPONSORED_TEXT.test(clean(n.textContent))) return true;
    }
    return false;
  }

  function isRecommended(el) {
    for (const n of el.querySelectorAll('span[dir="auto"],[role="button"],button')) {
      if (n.children.length > 1) continue;
      const t = clean(n.textContent);
      if (SUGGESTED_TEXT.test(t) || FOLLOW_BTN.test(t)) return true;
    }
    return false;
  }

  function isSurveyArticle(el) {
    if (el.tagName !== 'ARTICLE') return false;
    if (el.querySelector('img:not([alt$="的大頭貼照"]),video')) return false;
    const text = clean(el.textContent);
    return Boolean(text && text.length < 320 && SURVEY_RE.test(text));
  }

  function cleanIgAlt(raw) {
    const s = clean(raw);
    if (!s || /(?:的大頭貼照|的头像|'s profile picture|profile picture|のプロフィール写真|프로필 사진)$/i.test(s)) return '';
    // Strip Instagram's boilerplate "Photo by <name> on <date>." prefix
    const stripped = s
      .replace(/^Photo (?:shared )?by .{1,80}? on [A-Z][a-z]+ \d{1,2}, \d{4}\.?\s*/i, '')
      .replace(/^(?:May be an image of|可能是.{1,20}的(?:圖像|塗鴉|插圖|照片))[.。]?\s*/i, '')
      .trim();
    return stripped.length >= 3 ? stripped : '';
  }

  function extractArticleContent(el, author) {
    const parts = [];
    let declared = false;
    for (const span of el.querySelectorAll('span[dir="auto"],h1')) {
      if (span.closest('[role="button"]') && FOLLOW_BTN.test(clean(span.textContent))) continue;
      if (span.closest('header')) continue;
      const a = span.closest('a[href]');
      if (a && handleFromHref(a.getAttribute('href'))) continue;
      const t = clean(span.textContent);
      const low = t.toLowerCase();
      if (!t || (author && (low === author || low === '@' + author)) || t === '•' || SUGGESTED_TEXT.test(t) || SPONSORED_TEXT.test(t)) continue;
      if (/^(?:更多|more|追蹤|follow|讚|like|查看全部\s*\d+\s*則留言|view all \d+ comments|\d+\s*(?:個讚|likes|天|小時|分鐘|週|d|h|m|w))$/i.test(t)) continue;
      if (AI_LABEL.test(t)) { declared = true; continue; }
      parts.push(t);
    }
    const alts = [...el.querySelectorAll('img[alt]')]
      .map(img => cleanIgAlt(img.getAttribute('alt')))
      .filter(Boolean);
    if (!declared && alts.some(a => AI_LABEL.test(a))) declared = true;
    if (!declared) {
      for (const n of el.querySelectorAll('[aria-label]')) {
        const l = clean(n.getAttribute('aria-label'));
        if (l && AI_LABEL.test(l)) { declared = true; break; }
      }
    }
    // Deduplicate overlapping spans (outer span containing inner spans)
    const unique = parts.filter((s, i, arr) => !arr.some((o, j) => j !== i && o.length > s.length && o.includes(s)));
    const title = clean([...unique, ...alts].filter(Boolean).join(' '));
    return { title, declared };
  }

  function moreButton(el) {
    for (const svg of el.querySelectorAll('svg[aria-label]')) {
      if (MORE_LABEL.test(clean(svg.getAttribute('aria-label')))) {
        const btn = svg.closest('[role="button"],button');
        if (btn && el.contains(btn)) return btn;
      }
    }
    const btns = [...el.querySelectorAll('[role="button"][aria-label],button[aria-label]')]
      .filter(b => MORE_LABEL.test(clean(b.getAttribute('aria-label'))));
    return btns.length === 1 ? btns[0] : null;
  }

  function parseExploreTile(el, match, cfg) {
    if (el.closest('article')) return;
    const id = extractShortcode(el);
    if (!id) return;
    stats.cards++;
    const meta = graphMeta.get(id);
    const alts = [...el.querySelectorAll('img[alt]')].map(img => cleanIgAlt(img.getAttribute('alt'))).filter(Boolean);
    const declared = Boolean(meta?.declared || alts.some(a => AI_LABEL.test(a)));
    const author = meta?.username || '';
    const domText = clean(alts.join(' '));
    const bodyText = meta?.title && meta.title.length >= domText.length ? meta.title : domText;
    const displayTitle = clean([author ? '@' + author : '', bodyText].filter(Boolean).join(' · '));
    if (!displayTitle && !declared) return;
    stats.read++;
    stats.recommended++;
    if (declared) stats.marks++;
    if (cfg.allow.includes(id)) return;
    const sourceKey = author ? 'ig:' + author : '';
    const sourceBlocked = Boolean(sourceKey && (cfg.blockedSources || []).includes(sourceKey));
    let decision = match(bodyText, 'home', declared);
    if (sourceBlocked && cfg.home) decision = { reason: '已屏蔽帳號：@' + author, feedback: '' };
    if (!decision || !decision.reason) return;
    return { id, author, sourceKey, title: bodyText, displayTitle, declared, page: 'home', reason: decision.reason, feedback: '', canSend: false };
  }

  function parse(el, _area, match, cfg, activeFeedback) {
    if (/^\/explore\/?$/i.test(location.pathname)) {
      return el.tagName === 'A' ? parseExploreTile(el, match, cfg) : undefined;
    }
    if (el.tagName !== 'ARTICLE' || el.parentElement?.closest('article')) return;
    if (cfg.igHideSurvey && isSurveyArticle(el)) {
      return { id: 'ig_survey_' + hashId(el.textContent), title: '', reason: '靜默隱藏回饋卡片', feedback: '', isSurvey: true, canSend: false };
    }
    stats.cards++;
    const author = extractAuthor(el);
    let id = extractShortcode(el);
    const meta = id ? graphMeta.get(id) : null;
    const isAd = Boolean(isSponsored(el) || meta?.isAd);
    if (isAd && !cfg.igAds) return;
    const dom = extractArticleContent(el, author);
    const declared = Boolean(meta?.declared || dom.declared);
    const bodyText = dom.title && meta?.title && meta.title.length > dom.title.length ? meta.title : (dom.title || meta?.title || '');
    const handle = author || meta?.username || '';
    const displayTitle = clean([handle ? '@' + handle : '', bodyText].filter(Boolean).join(' · '));
    // Never feed author @handle/nickname into keyword matching (avoids false positives on AI-like usernames).
    const evalText = bodyText;
    if (!displayTitle && !declared) return;
    if (!id) id = hashId((isAd ? 'ad|' : '') + handle + '|' + bodyText.slice(0, 120));
    stats.read++;
    const rec = isAd || isRecommended(el);
    if (rec) stats.recommended++;
    if (declared) stats.marks++;
    if (cfg.allow.includes(id)) return;
    const scopeArea = rec ? 'home' : 'play';
    const sourceKey = handle ? 'ig:' + handle : '';
    const sourceBlocked = Boolean(!isAd && sourceKey && (cfg.blockedSources || []).includes(sourceKey));
    let decision = match(evalText, scopeArea, declared);
    // Respect general advertisers: NEVER hide or touch non-AI ads!
    if (isAd && (!decision || (!decision.reason && !(activeFeedback && decision.feedback)))) return;
    if (sourceBlocked && cfg[scopeArea]) {
      decision = { reason: '已屏蔽帳號：@' + handle, feedback: decision?.feedback || '' };
    }
    if (!decision || !(decision.reason || (activeFeedback && decision.feedback))) return;
    const button = moreButton(el);
    actions.set(el, { id, button, isAd });
    return {
      id, author: handle, sourceKey, isAd, title: evalText, displayTitle, declared, page: scopeArea,
      ...decision, canSend: Boolean(button)
    };
  }

  const dialogs = () => [...document.querySelectorAll(DIALOG)].filter(visible)
    .filter((n, i, a) => !a.some(o => o !== n && o.contains(n)));
  const wait = async (test, ms) => {
    const end = Date.now() + ms;
    do { const v = test(); if (v) return v; await new Promise(r => setTimeout(r, 40)); } while (Date.now() < end);
  };

  async function post(el, row, account, check) {
    const action = actions.get(el), button = action?.button, path = route();
    let interrupted = false, clicked = false, quiet = false, dlg;
    const stop = ev => { if (ev.isTrusted) interrupted = true; };
    const events = ['pointerdown', 'keydown', 'wheel'];
    const ready = () => !interrupted && document.hasFocus() && !document.hidden && path === route() &&
      login() === account && el.isConnected && el.contains(button) && actions.get(el)?.button === button;
    if (!button) return { unavailable: true };
    if (action.id !== row.id || !ready() || dialogs().length ||
      document.activeElement?.closest('input,textarea,[contenteditable="true"]')) return { skip: true };
    events.forEach(e => window.addEventListener(e, stop, true));
    try {
      quiet = true;
      document.documentElement.setAttribute('data-qingliu-quiet-menu', '');
      document.documentElement.setAttribute('data-qingliu-fb-quiet', '');
      button.click();
      dlg = await wait(() => dialogs().find(d => d.querySelector('[role="button"],button,[role="menuitem"]')), 1800);
      if (!ready()) return { skip: true };
      if (!dlg) return { error: 'Instagram 未顯示貼文選單，已暫停。' };
      // STRICT: Only click "沒興趣" / "不感興趣" / "Not interested" — NEVER "檢舉" or "取消追蹤"!
      const opts = [...dlg.querySelectorAll('[role="button"],button,[role="menuitem"]')]
        .filter(n => visible(n) && DISMISS.test(clean(n.textContent)) && !/檢舉|取消追蹤|封鎖|report|unfollow|block/i.test(clean(n.textContent)))
        .filter((n, i, a) => !a.some(o => o !== n && n.contains(o)));
      if (opts.length !== 1) return { unavailable: true };
      if (!await check() || !ready() || !dlg.isConnected || !opts[0].isConnected) return { skip: true };
      clicked = true;
      const beforeText = clean(el.textContent);
      const clickTime = Date.now();
      opts[0].click();
      const ok = await wait(() => login() === account && route() === path && (
        lastNetworkAck >= clickTime ||
        (el.isConnected && clean(el.textContent) !== beforeText && ACK.test(clean(el.textContent))) ||
        (!dialogs().includes(dlg) && !el.isConnected)
      ), 3600);
      return ok ? { ok: true } : { error: 'Instagram 未顯示明確回饋確認，已暫停。' };
    } finally {
      events.forEach(e => window.removeEventListener(e, stop, true));
      if (!clicked && !interrupted && dlg && visible(dlg)) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, composed: true }));
      }
      if (quiet) {
        document.documentElement.removeAttribute('data-qingliu-quiet-menu');
        document.documentElement.removeAttribute('data-qingliu-fb-quiet');
      }
    }
  }

  return { CARD, login, page, parse, post, begin, route, diagnostics: () => stats };
})();
