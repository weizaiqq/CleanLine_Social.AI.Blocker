'use strict';
// Read desktop Facebook Feed posts rendered on www.facebook.com. No cookies or private tokens.
const QingFB = (() => {
  const GROUP_SHELF = ':has([aria-label="更多社團建議選項"],[aria-label*="社團建議"],[aria-label*="group suggestion" i])';
  const CARD = `[role="main"] [aria-posinset]:not(${GROUP_SHELF}),[role="main"] [aria-posinset]${GROUP_SHELF} [role="listitem"]`;
  const MSG = '[data-ad-rendering-role="story_message"],[data-ad-preview="message"],[data-ad-comet-preview="message"]';
  const MENU = '[role="menu"]';
  const ITEM = '[role="menuitem"]';
  const FOLLOW_BTN = /^(?:追蹤|追踪|關注|关注|加入|follow|join|フォローする|팔로우)$/i;
  const JOIN_BTN = /^(?:加入|加入社團|加入小组|join|join group|グループに参加|그룹 가입)$/i;
  const REMOVE_BTN = /^(?:移除|remove|削除|제거)$/i;
  const REMOVE_LABEL = /(?:移除.{0,60}社團建議|移除.{0,60}小组推荐|remove.{0,60}group suggestion)/i;
  const SUGGESTED_TEXT = /^(?:為你推薦|为你推荐|suggested for you|おすすめ|회원님을 위한 추천)$/i;
  const SPONSORED_TEXT = /^(?:贊助|赞助|sponsored|広告|광고)$/i;
  const SKIP_SHELF = /^(?:你可能認識的朋友|限時動態|people you may know|reels and short videos|reel)$/i;
  const AI_LABEL = /^(?:ai\s*資訊|ai\s*信息|ai\s*info|made with ai|imagined with ai|ai[- ]generated(?: (?:content|image|video))?|created (?:with|using) ai|altered or synthetic(?: content)?|(?:使用|透過|通过|由|以)?\s*ai\s*(?:製作|制作|生成|創作|创作|想像|想象)(?:的?(?:內容|内容|圖片|图片|影片|视频))?|(?:經|经过|經過)?(?:變造|变造|改造|改変)或合成的?(?:內容|内容)?|ai で作成|ai生成)$/i;
  const GENERIC_ALT = /^(?:未提供相片說明[。.]?|可能是.{1,20}的圖像|社團相片|你的個人檔案|no photo description available[。.]?|may be an image of.{0,40}|image|photo|video|圖片|图片|圖像|图像|相片)$/i;
  const DISMISS_GROUP = /(?:隱藏來自.{1,60}的所有|隐藏来自.{1,60}的所有|隱藏這個社團|隐藏这个小组|不要顯示來自這個社團|顯示較少來自這個社團|hide all from|hide group|see less from this group|このグループの投稿を非表示|이 그룹의 게시물 숨기기)/i;
  const DISMISS_PRIMARY = /^(?:沒興趣|没兴趣|不感興趣|不感兴趣|顯示較少內容|显示较少内容|減少顯示|减少显示|not interested|show less|see less|興味がない|관심 없음)(?:\s|$)/i;
  const AD_NOT_INTERESTED = /^(?:沒興趣|没兴趣|not interested|興味がない|관심 없음)(?:\s|$)|我們會減少顯示這類廣告|我们会减少显示这类广告|we['’]ll show fewer ads like this/i;
  const AD_CLOSE_LABEL = /^(?:隱藏廣告|隐藏广告|隱藏.{0,40}的貼文|hide ad|hide post|關閉|关闭|close)$/i;
  const DISMISS_SECONDARY = /^(?:隱藏貼文|隐藏帖子|隐藏贴文|hide post|投稿を非表示|게시물 숨기기)(?:\s|$)/i;
  const SURVEY_RE = /(?:你為什麼不感興趣|你为什么不感兴趣|你為什麼隱藏這則廣告|你为什么隐藏这则广告|why aren['’]t you interested|why did you hide this ad|取消隱藏貼文|取消隐藏帖子|取消隐藏贴文|已隱藏貼文|已隐藏帖子|已隱藏廣告|已隐藏广告|廣告已隱藏|广告已隐藏|post hidden|ad hidden|we['’]ll show fewer (?:posts|ads) like this|我們會減少顯示這類廣告|與我的興趣不符)/i;
  const GROUP_WHY_RE = /(?:你為什麼想隱藏這個社團|你为什么想隐藏这个小组|why do you want to hide this group)/i;
  const AD_WHY_RE = /(?:你為什麼隱藏這則廣告|你为什么隐藏这则广告|告訴我們你為什麼隱藏|why did you hide this ad)/i;
  const GROUP_NOT_RELEVANT = /^(?:不相關|不相关|not relevant|irrelevant|関連性がない|관련 없음)(?:\s|$)/i;
  const GROUP_HIDDEN_RE = /(?:已隱藏社團|已隐藏小组|已隱藏廣告|已隐藏广告|廣告已隱藏|group hidden|ad hidden|你不會再看到這項建議|你不会再看到这项建议|you won['’]t see this suggestion again)/i;
  const GROUP_DONE_BTN = /^(?:完成|done|完了|완료)$/i;
  const ACK = /(?:你為什麼不感興趣|你为什么不感兴趣|取消隱藏貼文|取消隐藏帖子|與我的興趣不符|已隱藏貼文|已隐藏帖子|已隐藏贴文|已隱藏廣告|已隐藏广告|廣告已隱藏|已隱藏來自|已隐藏来自|已隱藏社團|已隐藏小组|你不會再看到這項建議|我們會減少顯示|我们会减少显示|顯示較少這類貼文|減少顯示這類|感謝你的意見回饋|感谢你的反馈|why aren['’]t you interested|undo hide|post hidden|ad hidden|group hidden|we['’]ll show fewer (?:posts|ads) like this|we['’]ll show you fewer|you won['’]t see posts from|thanks for your feedback|投稿を非表示にしました|게시물을 숨겼습니다)/i;
  const MORE_LABEL = /(?:這則貼文採取的動作|这则帖子采取的操作|可對此貼文採取的動作|這則廣告採取的動作|actions for this (?:post|ad)|more options|この投稿へのアクション|이 게시물에 대한 작업)/i;
  const BRIDGE_REQ = 'qingliu-fb-req';
  const BRIDGE_RES = 'qingliu-fb-res';
  const BRIDGE_META = 'qingliu-fb-meta';
  const BRIDGE_ACK = 'qingliu-fb-ack';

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
          if (graphMeta.size > 2000) graphMeta.delete(graphMeta.keys().next().value);
        }
      }
      return;
    }
    if (msg.channel === BRIDGE_RES && typeof msg.reqId === 'string') {
      const resolver = pendingBridge.get(msg.reqId);
      if (resolver) {
        pendingBridge.delete(msg.reqId);
        resolver(msg.payload);
      }
    }
  });

  function bridge(action, timeoutMs = 1500) {
    return new Promise(resolve => {
      const reqId = 'qfb' + (++bridgeSeq) + '_' + Math.random().toString(36).slice(2, 8);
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
    return 'fb_' + ((h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')).slice(0, 12);
  }

  function extractProfileId(a) {
    if (!a?.href) return '';
    try {
      const u = new URL(a.href, location.origin);
      if (u.origin !== location.origin) return '';
      if (u.pathname === '/profile.php') {
        const pid = u.searchParams.get('id');
        return /^[1-9]\d{4,24}$/.test(pid || '') ? 'fb:' + pid : '';
      }
      const m = u.pathname.match(/^\/([a-zA-Z0-9._-]{3,50})\/?$/);
      if (m && !/^(?:home|watch|reel|reels|groups|friends|marketplace|gaming|bookmarks|notifications|messages|menu|stories|events|pages|saved)$/i.test(m[1])) {
        return 'fb:' + m[1].toLowerCase();
      }
    } catch {}
    return '';
  }

  function login() {
    const accountBtn = document.querySelector('[role="button"][aria-label*="個人檔案"],[role="button"][aria-label*="Your profile"],[role="button"][aria-label*="Account"],img[aria-label="你的個人檔案"]');
    if (!accountBtn) return '';
    const timelineLink = document.querySelector('[role="main"] a[aria-label$="的動態時報"],[role="main"] a[aria-label$="的个人主页"],[role="main"] a[aria-label$="\'s timeline"],[role="main"] a[aria-label$="Timeline"]');
    const fromTimeline = extractProfileId(timelineLink);
    if (fromTimeline) return fromTimeline;
    const navLinks = document.querySelectorAll('[role="navigation"] a[href*="profile.php?id="],[role="navigation"] a[href]');
    for (const a of navLinks) {
      const pid = extractProfileId(a);
      if (pid) return pid;
    }
    return '';
  }

  function page() {
    const p = location.pathname;
    if (/^\/(?:home\.php)?\/?$/.test(p)) return 'home';
    return '';
  }

  function begin() {
    stats = { cards: 0, read: 0, recommended: 0, marks: 0, preloaded: graphMeta.size, apiHits: pageStats.apiHits };
  }

  function extractPostId(el) {
    for (const a of el.querySelectorAll('a[href]')) {
      if (a.closest('[role="article"]')) continue;
      const raw = a.getAttribute('href') || '';
      if (!raw || raw === '#' || raw.startsWith('?__cft__')) continue;
      try {
        const u = new URL(a.href, location.origin);
        if (u.origin !== location.origin) continue;
        const pfbid = u.pathname.match(/\/(?:posts|permalink)\/(pfbid[a-zA-Z0-9]{10,120})/)?.[1] || u.searchParams.get('story_fbid');
        if (pfbid && /^(?:pfbid[a-zA-Z0-9]{10,120}|[1-9]\d{4,24})$/.test(pfbid)) return pfbid;
        const num = u.pathname.match(/\/(?:posts|permalink|reel|videos)\/([1-9]\d{4,24})/)?.[1] ||
          u.searchParams.get('fbid') || u.searchParams.get('v');
        if (num && /^[1-9]\d{4,24}$/.test(num)) return num;
      } catch {}
    }
    return '';
  }

  function isSurveyCard(el) {
    if (el.matches('[role="listitem"]') || el.querySelector(MSG)) return false;
    const text = clean(el.textContent);
    return Boolean(text && text.length < 400 && SURVEY_RE.test(text));
  }

  function isSponsored(el) {
    for (const n of el.querySelectorAll('a,span,div')) {
      if (n.closest('[role="article"]') || n.closest(MSG) || n.children.length > 1) continue;
      const t = clean(n.getAttribute('aria-label') || n.textContent);
      if (SPONSORED_TEXT.test(t) || /^(?:隱藏廣告|隐藏广告|hide ad)$/i.test(t)) return true;
    }
    // Obfuscated SVG "贊助" header + outbound ad redirect link + CTA button
    const hasObfuscatedHeader = Boolean(el.querySelector('a[href^="?__cft__"] svg use'));
    const hasOutboundAd = Boolean(el.querySelector('a[href^="https://l.facebook.com/l.php?u="]'));
    const hasCta = Boolean(el.querySelector('[data-ad-rendering-role="cta_button"]')) ||
      [...el.querySelectorAll('a[href^="https://l.facebook.com/l.php?u="],[role="button"]')].some(b =>
        /^(?:立即註冊|立即注册|玩遊戲|玩游戏|瞭解詳情|了解详情|立即選購|立即选购|立即下載|立即下载|安裝|安装|sign up|learn more|shop now|play game|install now)$/i.test(clean(b.textContent)));
    return hasObfuscatedHeader && hasOutboundAd && hasCta;
  }

  function isShelf(el) {
    if (el.querySelector('[data-virtualized="true"]')) return true;
    const h = el.querySelector('h2,h3');
    if (h && SKIP_SHELF.test(clean(h.textContent))) return true;
    if (el.querySelector('[aria-label="限時動態匣"]')) return true;
    // Skip Reels horizontal grid shelf as a whole
    if (el.querySelector('[role="grid"] a[href*="/reel/"]')) return true;
    return false;
  }

  function closeAdButton(el) {
    const btns = [...el.querySelectorAll('a[aria-label],[role="button"][aria-label],button[aria-label]')]
      .filter(b => !b.closest('[role="article"]') && !b.closest(MSG) && AD_CLOSE_LABEL.test(clean(b.getAttribute('aria-label'))));
    return btns.length === 1 ? btns[0] : btns.find(b => /隱藏廣告|隐藏广告|hide ad/i.test(clean(b.getAttribute('aria-label')))) || btns[0] || null;
  }

  function removeSuggestionButton(el) {
    const btns = [...el.querySelectorAll('[role="button"],button,a')].filter(b =>
      REMOVE_BTN.test(clean(b.textContent)) || REMOVE_LABEL.test(clean(b.getAttribute('aria-label') || '')));
    return btns.length === 1 ? btns[0] : null;
  }

  function parseSuggestedGroup(el, match, cfg, activeFeedback) {
    if (el.querySelector('[data-virtualized="true"]')) return;
    stats.cards++;
    const link = el.querySelector('a[href*="/groups/"]');
    let gid = '';
    if (link?.href) {
      try { gid = new URL(link.href, location.origin).pathname.match(/^\/groups\/([^/?#]+)/)?.[1] || ''; } catch {}
    }
    const nameEl = link || el.querySelector('span[dir="auto"],h3,h4,strong');
    const groupName = clean(nameEl?.textContent || '').slice(0, 120);
    const allText = clean([...el.querySelectorAll('span[dir="auto"],a,img[alt]')]
      .map(n => n.tagName === 'IMG' ? clean(n.getAttribute('alt')) : clean(n.textContent))
      .filter(s => s && !JOIN_BTN.test(s) && !REMOVE_BTN.test(s) && !GENERIC_ALT.test(s))
      .join(' '));
    const extraText = allText && allText !== groupName ? allText.replace(groupName, '').trim() : '';
    const title = clean([groupName ? '推薦社團 ' + groupName : '', extraText].filter(Boolean).join(' · '));
    if (!title) return;
    const id = gid && /^[1-9]\d{4,24}$/.test(gid) ? gid : hashId('grp|' + (gid || groupName));
    const sourceKey = 'group:' + (gid || groupName).toLowerCase();
    stats.read++;
    stats.recommended++;
    if (cfg.allow.includes(id)) return;
    const blocked = (cfg.blockedSources || []).includes(sourceKey);
    let decision = cfg.fbAutoGroup ? match(title, 'home', false) : null;
    if (blocked && cfg.home) decision = { reason: '已屏蔽社團：' + groupName, feedback: decision?.feedback || '' };
    if (!decision || !(decision.reason || (activeFeedback && decision.feedback))) return;
    const button = removeSuggestionButton(el);
    // Auto-click 移除 on suggested group carousel only when fbAutoGroup is ON (with silent 2-layer modal shield).
    const canSend = Boolean(button && cfg.fbAutoGroup);
    actions.set(el, { id, button, isGroupSuggestion: true });
    return {
      id, author: groupName, sourceKey, isGroup: true, unjoinedGroup: true, isGroupSuggestion: true,
      autoGroupBlocked: Boolean(cfg.fbAutoGroup), title, declared: false, page: 'home', ...decision, canSend
    };
  }

  function headerRegion(el) {
    const h = el.querySelector('h4,h3,h2');
    return h?.parentElement || h || el;
  }

  function isRecommended(el) {
    const box = headerRegion(el);
    for (const b of box.querySelectorAll('[role="button"],button,a')) {
      if (b.closest('[role="article"]') || b.closest(MSG)) continue;
      if (FOLLOW_BTN.test(clean(b.textContent))) return true;
    }
    for (const n of el.querySelectorAll('span,div')) {
      if (n.closest('[role="article"]') || n.closest(MSG)) continue;
      if (n.children.length === 0 && SUGGESTED_TEXT.test(clean(n.textContent))) return true;
    }
    return false;
  }

  function extractSource(el) {
    const box = headerRegion(el);
    const h = el.querySelector('h4,h3,h2');
    let name = '', key = '', isGroup = false, unjoinedGroup = false;
    for (const b of box.querySelectorAll('[role="button"],button,a')) {
      if (b.closest('[role="article"]') || b.closest(MSG)) continue;
      if (JOIN_BTN.test(clean(b.textContent))) { isGroup = true; unjoinedGroup = true; break; }
    }
    const groupLink = box.querySelector('a[href*="/groups/"]');
    if (groupLink && !groupLink.closest('[role="article"]')) {
      isGroup = true;
      const gName = clean(groupLink.textContent);
      if (gName) name = gName;
      try {
        const gid = new URL(groupLink.href, location.origin).pathname.match(/^\/groups\/([^/?#]+)/)?.[1];
        if (gid) key = 'group:' + gid.toLowerCase();
      } catch {}
    }
    if (!name && h) {
      const link = h.querySelector('a[href],strong');
      name = clean(link?.textContent || h.textContent);
      if (link?.href && !key) {
        try {
          const u = new URL(link.href, location.origin);
          const slug = u.pathname === '/profile.php' ? u.searchParams.get('id') : u.pathname.match(/^\/([^/?#]+)/)?.[1];
          if (slug) key = (isGroup ? 'group:' : 'page:') + slug.toLowerCase();
        } catch {}
      }
    }
    name = name.replace(/\s*[·•]\s*(?:追蹤|追踪|關注|关注|加入|follow|join).*$/i, '').trim().slice(0, 60);
    if (!key && name) key = (isGroup ? 'group:' : 'page:') + name.toLowerCase();
    return { name, key, isGroup, unjoinedGroup };
  }

  function extractContent(el) {
    const msgs = [...el.querySelectorAll(MSG)].filter(n => !n.closest('[role="article"]'));
    let text = clean(msgs.map(n => n.textContent).join(' '));
    // Also capture link-preview / ad card title & description (e.g. "多元 AI 角色與故事題材，等你探索").
    const cardTexts = [...el.querySelectorAll('[data-ad-rendering-role="title"],[data-ad-rendering-role="description"],[data-ad-rendering-role="meta"],a[href^="https://l.facebook.com/l.php?u="]')]
      .filter(n => !n.closest('[role="article"],h2,h3,h4') && !n.closest(MSG))
      .map(n => clean(n.textContent))
      .filter(s => s && s.length >= 2 && !/^(?:立即註冊|立即注册|瞭解詳情|了解详情|玩遊戲|立即選購|sign up|learn more|shop now|play game)$/i.test(s));
    if (!text) {
      const dirs = [...el.querySelectorAll('div[dir="auto"]')]
        .filter(n => !n.closest('[role="article"],h2,h3,h4,button,[role="button"],[role="menu"],form'))
        .map(n => clean(n.textContent))
        .filter(s => s && !/^(?:查看更多|顯示更多|see more|讚|留言|分享|like|comment|share|\d+)$/i.test(s));
      text = clean(dirs.slice(0, 6).join(' '));
    }
    const extraCard = cardTexts.filter(s => !text.includes(s));
    const alts = [...el.querySelectorAll('img[alt]')]
      .filter(img => !img.closest('[role="article"],h2,h3,h4'))
      .map(img => clean(img.getAttribute('alt')))
      .filter(a => a && a.length >= 4 && !GENERIC_ALT.test(a));
    let declared = alts.some(a => AI_LABEL.test(a));
    if (!declared) {
      for (const n of el.querySelectorAll('a,span,div[role="button"]')) {
        if (n.closest('[role="article"]') || n.closest(MSG)) continue;
        if (n.children.length > 2) continue;
        const label = clean(n.getAttribute('aria-label') || n.textContent);
        if (label && AI_LABEL.test(label)) { declared = true; break; }
      }
    }
    const title = clean([text, ...extraCard, ...alts].filter(Boolean).join(' '));
    return { title, declared };
  }

  function moreButton(el) {
    const btns = [...el.querySelectorAll('[role="button"][aria-haspopup="menu"],button[aria-haspopup="menu"]')]
      .filter(b => !b.closest('[role="article"]') && MORE_LABEL.test(clean(b.getAttribute('aria-label') || '')));
    return btns.length === 1 ? btns[0] : null;
  }

  function parse(el, _area, match, cfg, activeFeedback) {
    if (el.parentElement?.closest(CARD)) return;
    if (el.matches('[role="listitem"]')) return parseSuggestedGroup(el, match, cfg, activeFeedback);
    if (cfg.fbHideSurvey && isSurveyCard(el)) {
      return { id: 'survey_' + (el.getAttribute('aria-posinset') || '0'), title: '', reason: '靜默隱藏回饋問卷', feedback: '', isSurvey: true, canSend: false };
    }
    if (isShelf(el)) return;
    const sponsored = isSponsored(el);
    if (sponsored && !cfg.fbAds) return;
    stats.cards++;
    const dom = extractContent(el);
    const src = extractSource(el);
    let id = extractPostId(el);
    const meta = id ? graphMeta.get(id) : null;
    const isAd = Boolean(sponsored || meta?.isAd);
    if (isAd && !cfg.fbAds) return;
    const declared = Boolean(meta?.declared || dom.declared);
    const bodyText = dom.title && meta?.title && meta.title.length > dom.title.length ? meta.title : (dom.title || meta?.title || '');
    const sourceLabel = src.name ? (src.isGroup ? '社團 ' + src.name : src.name) : '';
    const displayTitle = clean([sourceLabel, bodyText].filter(Boolean).join(' · '));
    // Only match group names (when fbAutoGroup is ON) or sponsored ad headers; never match personal/regular-page nicknames!
    const evalText = ((src.isGroup && cfg.fbAutoGroup) || isAd) ? displayTitle : bodyText;
    if (!displayTitle && !declared) return;
    if (!id) id = hashId((isAd ? 'ad|' : '') + (src.key || src.name || 'fb') + '|' + bodyText.slice(0, 120));
    stats.read++;
    const rec = isAd || isRecommended(el);
    if (rec) stats.recommended++;
    if (declared) stats.marks++;
    if (cfg.allow.includes(id)) return;
    // Map recommended / AI-matched ads to 'home' scope, followed/group posts to 'play' scope.
    const scopeArea = rec ? 'home' : 'play';
    const blockedList = cfg.blockedSources || [];
    const sourceBlocked = Boolean(!isAd && src.key && blockedList.includes(src.key));
    const groupHitReason = (!isAd && src.isGroup && src.name && cfg.fbAutoGroup) ? (match(src.name, scopeArea, false)?.reason || '') : '';
    let decision = match(evalText, scopeArea, declared);
    // Respect general advertisers: NEVER hide or touch non-AI ads!
    if (isAd && (!decision || (!decision.reason && !(activeFeedback && decision.feedback)))) return;
    if (sourceBlocked && cfg[scopeArea]) {
      decision = { reason: (src.isGroup ? '已屏蔽社團：' : '已屏蔽來源：') + src.name, feedback: decision?.feedback || '' };
    } else if (groupHitReason && decision?.reason) {
      decision = { ...decision, reason: '自動隱藏 AI 社團「' + groupHitReason + '」' };
    }
    if (!decision || !(decision.reason || (activeFeedback && decision.feedback))) return;
    const button = moreButton(el);
    const closeBtn = isAd ? closeAdButton(el) : null;
    const preferGroupBlock = Boolean(!isAd && cfg.fbAutoGroup && src.unjoinedGroup && (groupHitReason || sourceBlocked));
    actions.set(el, { id, button, closeBtn, isAd, preferGroupBlock });
    return {
      id, author: src.name, sourceKey: src.key, isGroup: src.isGroup, unjoinedGroup: src.unjoinedGroup,
      autoGroupBlocked: Boolean(groupHitReason), isAd, preferGroupBlock,
      title: evalText || displayTitle, displayTitle, declared, page: scopeArea, ...decision, canSend: Boolean(button)
    };
  }

  const menus = () => [...document.querySelectorAll(MENU)].filter(visible)
    .filter((n, i, a) => !a.some(o => o !== n && o.contains(n)));
  const pickChoice = (menu, preferGroupBlock = false) => {
    const items = [...menu.querySelectorAll(ITEM)].filter(visible);
    if (preferGroupBlock) {
      const grp = items.filter(n => DISMISS_GROUP.test(clean(n.textContent)));
      if (grp.length === 1) return grp[0];
    }
    const primary = items.filter(n => DISMISS_PRIMARY.test(clean(n.textContent)));
    if (primary.length === 1) return primary[0];
    const secondary = items.filter(n => DISMISS_SECONDARY.test(clean(n.textContent)));
    if (secondary.length === 1) return secondary[0];
    return null;
  };
  const wait = async (test, ms) => {
    const end = Date.now() + ms;
    do { const v = test(); if (v) return v; await new Promise(r => setTimeout(r, 40)); } while (Date.now() < end);
  };

  const dialogs = () => [...document.querySelectorAll('[role="dialog"]')].filter(visible);

  async function postGroupSuggestion(el, row, account, check, action) {
    const button = action.button, path = route();
    let interrupted = false, quiet = false, acting = false, completed = false;
    const stop = ev => { if (ev.isTrusted) interrupted = true; };
    const events = ['pointerdown', 'keydown', 'wheel'];
    const ready = () => !interrupted && document.hasFocus() && !document.hidden && path === route() && login() === account;
    if (!button || !el.isConnected || !el.contains(button) || !ready() || dialogs().length || menus().length ||
      document.activeElement?.closest('input,textarea,[contenteditable="true"]')) return { skip: true };
    if (!await check() || !ready()) return { skip: true };
    events.forEach(e => window.addEventListener(e, stop, true));
    try {
      if (el.hasAttribute('data-qingliu-hidden')) {
        acting = true;
        el.setAttribute('data-qingliu-acting', '');
        await new Promise(r => requestAnimationFrame(r));
        if (!ready()) return { skip: true };
      }
      // Shield both 2-layer dialogs & translucent backdrop invisibly so user browsing is never disrupted.
      quiet = true;
      document.documentElement.setAttribute('data-qingliu-fb-quiet', '');
      const clickTime = Date.now();
      button.click();
      // Layer 1: "你為什麼想隱藏這個社團？" -> click "不相關"
      const d1 = await wait(() => dialogs().find(d => GROUP_WHY_RE.test(clean(d.textContent)) || GROUP_HIDDEN_RE.test(clean(d.textContent))), 2200);
      if (!ready()) return { skip: true };
      if (!d1) {
        if (!el.isConnected || lastNetworkAck >= clickTime) return { ok: true };
        return { error: 'Facebook 未顯示社團移除確認，已暫停。' };
      }
      if (GROUP_WHY_RE.test(clean(d1.textContent))) {
        const opt = [...d1.querySelectorAll('[role="button"],[role="listitem"],[role="menuitem"],button,div[tabindex="0"]')]
          .filter(n => visible(n) && GROUP_NOT_RELEVANT.test(clean(n.textContent)))
          .filter((n, i, a) => !a.some(o => o !== n && n.contains(o)));
        if (!opt.length) return { unavailable: true };
        opt[0].click();
      }
      // Layer 2: "已隱藏社團" -> click "完成"
      const d2 = await wait(() => dialogs().find(d => GROUP_HIDDEN_RE.test(clean(d.textContent))), 2800);
      if (d2) {
        const doneBtn = [...d2.querySelectorAll('[role="button"],button')]
          .filter(n => visible(n) && GROUP_DONE_BTN.test(clean(n.textContent)))
          .filter((n, i, a) => !a.some(o => o !== n && n.contains(o)));
        if (doneBtn.length) {
          doneBtn[0].click();
          completed = true;
          await wait(() => !dialogs().some(d => d === d2), 1200);
          return { ok: true };
        }
      }
      if (lastNetworkAck >= clickTime || !el.isConnected) return { ok: true };
      return { error: 'Facebook 社團移除第二層視窗未確認，已暫停。' };
    } finally {
      events.forEach(e => window.removeEventListener(e, stop, true));
      if (!completed && dialogs().length) {
        const esc = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, composed: true });
        document.dispatchEvent(esc);
      }
      if (acting) el.removeAttribute('data-qingliu-acting');
      if (quiet) document.documentElement.removeAttribute('data-qingliu-fb-quiet');
    }
  }

  // Respectful AI-Ad feedback flow:
  // Step 1 (MANDATORY): Open "..." menu and click "沒興趣" (so Facebook improves ad relevance without penalizing the advertiser).
  // Step 2 (ONLY AFTER Step 1 succeeds): Click the top-right "✕" button to dismiss the ad, silently shielding any follow-up white dialog.
  async function postAd(el, row, account, check, action) {
    const button = action.button, closeBtn = action.closeBtn, path = route();
    let interrupted = false, clicked = false, acting = false, quietMenu = false, quietModal = false, menu;
    const stop = ev => { if (ev.isTrusted) interrupted = true; };
    const events = ['pointerdown', 'keydown', 'wheel'];
    const ready = () => !interrupted && document.hasFocus() && !document.hidden && path === route() &&
      login() === account && el.isConnected && el.contains(button) && actions.get(el)?.button === button;
    if (!button) return { unavailable: true };
    if (action.id !== row.id || !ready() || menus().length || dialogs().length ||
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
      quietMenu = true;
      quietModal = true;
      document.documentElement.setAttribute('data-qingliu-quiet-menu', '');
      document.documentElement.setAttribute('data-qingliu-fb-quiet', '');
      button.click();
      menu = await wait(() => { const all = menus(); return all.length === 1 && all[0].querySelector(ITEM) && all[0]; }, 1800);
      if (!ready()) return { skip: true };
      if (!menu) return { error: 'Facebook 未顯示廣告選單，已暫停。' };
      // STRICT: Must find "沒興趣" (NOT "有興趣", "隱藏廣告", or "檢舉廣告"). If absent, abort without clicking ✕!
      const notInterested = [...menu.querySelectorAll(ITEM)].filter(n =>
        visible(n) && AD_NOT_INTERESTED.test(clean(n.textContent)) && !/有興趣|檢舉|隱藏廣告/i.test(clean(n.textContent)));
      if (notInterested.length !== 1) return { unavailable: true };
      if (!await check() || !ready() || menus().length !== 1 || menus()[0] !== menu || !notInterested[0].isConnected) return { skip: true };
      clicked = true;
      const beforeText = clean(el.textContent);
      const clickTime = Date.now();
      notInterested[0].click();
      // Wait for "沒興趣" confirmation (network 200, toast, inline text, or menu closing cleanly)
      const step1Ok = await wait(() => login() === account && route() === path && (
        lastNetworkAck >= clickTime ||
        alerts().some(n => !n.closest(CARD) && initialAlerts.get(n) !== clean(n.textContent) && ACK.test(clean(n.textContent))) ||
        (el.isConnected && clean(el.textContent) !== beforeText && ACK.test(clean(el.textContent))) ||
        !menus().includes(menu)
      ), 3000);
      if (!step1Ok) return { error: 'Facebook 廣告「沒興趣」未確認，已暫停。' };
      // Step 2: Now that "沒興趣" has been recorded, click top-right "✕" to dismiss the ad cleanly.
      const xBtn = (closeBtn && el.contains(closeBtn)) ? closeBtn : closeAdButton(el);
      if (xBtn && el.isConnected && !interrupted) {
        await new Promise(r => setTimeout(r, 120));
        if (!interrupted && el.isConnected && el.contains(xBtn)) {
          xBtn.click();
          // Preemptively handle any follow-up white dialog ("你為什麼隱藏這則廣告？" -> "不相關" / "已隱藏廣告" -> "完成").
          const d1 = await wait(() => dialogs().find(d => AD_WHY_RE.test(clean(d.textContent)) || GROUP_HIDDEN_RE.test(clean(d.textContent))), 1400);
          if (d1 && AD_WHY_RE.test(clean(d1.textContent))) {
            const opt = [...d1.querySelectorAll('[role="button"],[role="listitem"],[role="menuitem"],button,div[tabindex="0"]')]
              .filter(n => visible(n) && GROUP_NOT_RELEVANT.test(clean(n.textContent)))
              .filter((n, i, a) => !a.some(o => o !== n && n.contains(o)));
            if (opt.length) opt[0].click();
          }
          const d2 = await wait(() => dialogs().find(d => GROUP_HIDDEN_RE.test(clean(d.textContent))), 1400);
          if (d2) {
            const doneBtn = [...d2.querySelectorAll('[role="button"],button')]
              .filter(n => visible(n) && GROUP_DONE_BTN.test(clean(n.textContent)))
              .filter((n, i, a) => !a.some(o => o !== n && n.contains(o)));
            if (doneBtn.length) {
              doneBtn[0].click();
              await wait(() => !dialogs().includes(d2), 1000);
            }
          }
          if (dialogs().length) {
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, composed: true }));
          }
        }
      }
      return { ok: true };
    } finally {
      events.forEach(e => window.removeEventListener(e, stop, true));
      if (acting) el.removeAttribute('data-qingliu-acting');
      if (quietMenu) document.documentElement.removeAttribute('data-qingliu-quiet-menu');
      if (quietModal) document.documentElement.removeAttribute('data-qingliu-fb-quiet');
      if (!clicked && !interrupted && menu && visible(menu) && menus()[0] === menu) {
        const esc = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, composed: true });
        menu.dispatchEvent(esc);
        if (visible(menu)) document.dispatchEvent(esc);
      }
    }
  }

  async function post(el, row, account, check) {
    const action = actions.get(el), button = action?.button, path = route();
    if (action?.isGroupSuggestion) return postGroupSuggestion(el, row, account, check, action);
    if (action?.isAd) return postAd(el, row, account, check, action);
    let interrupted = false, clicked = false, acting = false, quietMenu = false, menu;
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
      quietMenu = true;
      document.documentElement.setAttribute('data-qingliu-quiet-menu', '');
      button.click();
      menu = await wait(() => { const all = menus(); return all.length === 1 && all[0].querySelector(ITEM) && all[0]; }, 1800);
      if (!ready()) return { skip: true };
      if (!menu) return { error: 'Facebook 未顯示貼文選單，已暫停。' };
      const choice = pickChoice(menu, Boolean(action?.preferGroupBlock));
      if (!choice) return { unavailable: true };
      if (!await check() || !ready() || menus().length !== 1 || menus()[0] !== menu || !choice.isConnected) return { skip: true };
      clicked = true;
      const beforeText = clean(el.textContent);
      const clickTime = Date.now();
      choice.click();
      const ok = await wait(() => login() === account && route() === path && (
        lastNetworkAck >= clickTime ||
        alerts().some(n => !n.closest(CARD) && initialAlerts.get(n) !== clean(n.textContent) && ACK.test(clean(n.textContent))) ||
        (el.isConnected && clean(el.textContent) !== beforeText && ACK.test(clean(el.textContent)))
      ), 4000);
      return ok ? { ok: true } : { error: 'Facebook 未顯示明確回饋確認，已暫停。' };
    } finally {
      events.forEach(e => window.removeEventListener(e, stop, true));
      if (acting) el.removeAttribute('data-qingliu-acting');
      if (quietMenu) document.documentElement.removeAttribute('data-qingliu-quiet-menu');
      if (!clicked && !interrupted && menu && visible(menu) && menus()[0] === menu) {
        const esc = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, composed: true });
        menu.dispatchEvent(esc);
        if (visible(menu)) document.dispatchEvent(esc);
      }
    }
  }

  return { CARD, login, page, parse, post, begin, route, diagnostics: () => stats };
})();
