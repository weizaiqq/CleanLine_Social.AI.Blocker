'use strict';
// Only read visible timeline markup. No tokens, cookies, or private endpoints.
const QingX = (() => {
  const CARD = 'article,[role="article"],[data-testid="tweet"]';
  const MAIN = '[data-testid="primaryColumn"]';
  const TEXT = '[data-testid="tweetText"]';
  const TABS = '[role="tab"],[role="tablist"] button,[role="tablist"] a';
  const MENU = '[role="menu"],[data-testid="Dropdown"]';
  const MORE = '[data-testid="caret"]';
  const CELL = '[data-testid="cellInnerDiv"],li,[role="listitem"]';
  const FOR_YOU = /^(for you|為你推薦|為您推薦|推薦內容|推薦|为你推荐|为你精选|推荐|おすすめ|おすすめポスト|para ti|pour vous|für dich|추천)$/i;
  const DISCOVER = /^(discover more|more posts|more posts to discover|more for you|related posts|探索更多|發掘更多|發現更多|更多貼文|更多推文|更多推薦|相關貼文|发现更多|更多帖子|更多推荐|相关帖子|さらに表示|もっと見つける|もっと探す)$/i;
  const MARK = /^(?:made with (?:ai|grok)|created (?:with|using) (?:ai|grok)|generated (?:by|with) (?:ai|grok)|ai[- ]generated(?: (?:content|media|image|video))?|altered or synthetic(?: content)?|(?:使用|透過|通过|由|利用|借助|以)?\s*(?:ai|grok|人工智能|人工智慧)\s*(?:製作|制作|創作|创作|生成|建立|创建)(?:的?(?:內容|内容|媒體|媒体|圖片|图片|影片|视频))?|(?:經|经过|經過)?(?:變造|变造|改造|改変)或合成的?(?:內容|内容)?|ai で作成|aiで作成|ai生成コンテンツ)$/i;
  const DISMISS = /^(?:not interested(?: in this (?:post|tweet))?|i['’]m not interested in this (?:post|tweet)|(?:我)?[對对](?:此|这条|這則|這篇|這條|这篇|該|该)(?:推文|貼文|帖子|贴文|推帖)不感[興兴]趣|不感[興兴]趣|この(?:ポスト|ツイート)に興味がない|興味がない)$/i;
  const ACK = /(?:we['’]ll (?:try to )?show (?:you )?fewer (?:posts|tweets) like this|you['’]ll see fewer (?:posts|tweets) like this|thanks\.?\s*(?:x|twitter)\s*will\s*use\s*this\s*to\s*make\s*your\s*timeline\s*better|(?:謝謝|谢谢|感謝|感谢).{0,16}(?:改善|讓|让).{0,14}(?:時間軸|时间轴)|(?:減少|减少|較少|更少|少看到).{0,32}(?:貼文|帖子|推文|贴文)|(?:貼文|帖子|推文|贴文).{0,16}(?:減少|减少)|このような(?:ポスト|ツイート)の表示を減ら|タイムラインの改善|타임라인.*개선)/i;
  const GENERIC_ALT = /^(?:image|photo|video|圖片|图片|圖像|图像|照片|影片|视频|画像)$/i;
  const BRIDGE_REQ = 'qingliu-x-req';
  const BRIDGE_RES = 'qingliu-x-res';
  const BRIDGE_META = 'qingliu-x-meta';
  const BRIDGE_ACK = 'qingliu-x-ack';
  const graphMeta = new Map();
  const pendingBridge = new Map();
  let bridgeSeq = 0, lastFeed = '', lastHomePath = '', lastNetworkAck = 0;
  let pageStats = { apiHits: 0, preloaded: 0, tokens: 0 };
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
      if (resolver) {
        pendingBridge.delete(msg.reqId);
        resolver(msg.payload);
      }
    }
  });
  function bridge(action, ids, timeoutMs = 15000) {
    return new Promise(resolve => {
      const reqId = 'qx' + (++bridgeSeq) + '_' + Math.random().toString(36).slice(2, 8);
      const timer = setTimeout(() => {
        pendingBridge.delete(reqId);
        resolve(null);
      }, timeoutMs);
      pendingBridge.set(reqId, payload => {
        clearTimeout(timer);
        resolve(payload);
      });
      window.postMessage({ channel: BRIDGE_REQ, reqId, action, ids }, location.origin);
    });
  }
  bridge('dumpMeta', [], 1200).then(res => {
    if (res?.stats) pageStats = res.stats;
    if (!Array.isArray(res?.items)) return;
    for (const item of res.items) {
      if (item?.id) graphMeta.set(item.id, item);
    }
  });
  async function hasTokens(ids) {
    if (!ids.length) return [];
    const res = await bridge('hasTokens', ids, 1500);
    return Array.isArray(res?.available) ? res.available : [];
  }
  async function postBatch(rows, account) {
    if (document.hidden || login() !== account) return { results: rows.map(r => ({ id: r.id, skip: true })) };
    const res = await bridge('sendBatch', rows.map(r => r.id), 20000);
    if (!res) return { error: 'X 靜默批次橋接未回應，請重新整理頁面。' };
    return res;
  }
  const clean = s => (s || '').normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g,'').trim().replace(/\s+/g,' ');
  const main = () => document.querySelector(MAIN) || document.querySelector('main,[role="main"]') || document.body;
  const active = '[aria-selected="true"],[aria-current="page"],[aria-current="true"],[data-active]:not([data-active="false"]),[data-selected]:not([data-selected="false"]),[data-state="active"]';
  function emphasis(el) {
    const walker = document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
    for(let n=walker.nextNode();n;n=walker.nextNode()) {
      if(clean(n.data) && n.parentElement.getClientRects().length) return Number(getComputedStyle(n.parentElement).fontWeight);
    }
    return 0;
  }
  const isFor = tab => [tab.innerText,tab.textContent,tab.getAttribute('aria-label')].some(t=>FOR_YOU.test(clean(t))) ||
    [...tab.querySelectorAll('span,div')].some(n=>FOR_YOU.test(clean(n.textContent)));
  function timeline() {
    let tabs=[...document.querySelectorAll(TABS)].filter(tab=>!tab.closest(CARD) && !tab.closest('[role="dialog"],aside'));
    if(!tabs.some(isFor)) tabs=[...document.querySelectorAll('button,a[href],[role="button"]')].filter(t=>
      !t.closest(CARD) && (isFor(t) || /^(正在跟隨|跟隨中|已關注|正在关注|Following|フォロー中)$/i.test(clean(t.textContent))));
    const forYou = tabs.find(isFor);
    if(stats) stats.tabs=tabs.length;
    if (!forYou) return lastHomePath === location.pathname && lastFeed ? lastFeed : 'missing';
    const group = forYou.closest('[role="tablist"]');
    const peers = group ? tabs.filter(t=>group.contains(t)) : tabs;
    const selected = peers.find(t=>t.matches('[aria-selected=true]')) || peers.find(t=>t.matches(active));
    if (selected) {
      lastHomePath = location.pathname;
      return lastFeed = selected===forYou ? 'home':'other';
    }
    // Some X tabs expose the active state only as a bold label.
    const weights = peers.map(emphasis);
    if(stats) stats.weights=weights.slice(0,4);
    const heaviest=Math.max(...weights);
    if (peers.length>1 && Math.min(...weights)>0 && weights.filter(w=>w===heaviest).length===1) {
      lastHomePath = location.pathname;
      return lastFeed = weights[peers.indexOf(forYou)]===heaviest ? 'home':'other';
    }
    const focusable = peers.filter(t=>t.getAttribute('tabindex')==='0');
    if (focusable.length===1 && peers.some(t=>t.getAttribute('tabindex')==='-1')) {
      lastHomePath = location.pathname;
      return lastFeed = focusable[0]===forYou ? 'home':'other';
    }
    return lastHomePath === location.pathname && lastFeed ? lastFeed : 'unknown';
  }
  const login = () => {
    const profile = document.querySelector('a[data-testid="AppTabBar_Profile_Link"]') ||
      [...document.querySelectorAll('nav a[href],[role="navigation"] a[href]')].find(a=>
        [a.getAttribute('aria-label'),a.textContent].some(s=>/^(?:個人資料|个人资料|个人主页|Profile|プロフィール)$/i.test(clean(s))));
    const handle = profile?.pathname.match(/^\/([a-z0-9_]{1,15})\/?$/i)?.[1];
    return handle ? '@'+handle.toLowerCase() : '';
  };
  function page() {
    const path = location.pathname;
    if (/^\/(?:home)?\/?$/.test(path)) {
      return timeline()==='home' ? 'home' : '';
    }
    return /^\/(?:[a-z0-9_]+|i\/web)\/status\/\d+\/?$/i.test(path) ? 'play' : '';
  }
  function related(el) {
    // Replies and the original post stay visible unless the separate suggested
    // posts section has explicitly started.
    const lead = el.closest(CELL);
    if (!lead) return false;
    for (let prev=lead.previousElementSibling;prev;prev=prev.previousElementSibling) {
      if (prev.querySelector(CARD)) continue;
      const h = prev.querySelector('h2,h3,[role="heading"]');
      if (h) return DISCOVER.test(clean(h.textContent));
      if (DISCOVER.test(clean(prev.textContent))) return true;
    }
    return false;
  }
  function owned(el,node) {
    if (node.closest(CARD)!==el) return false;
    const quote = node.closest('[data-testid="quoteTweet"],div[role="link"]');
    return !quote || quote===el || !el.contains(quote);
  }
  function statusLink(el) {
    for (const a of el.querySelectorAll('a[href*="/status/"]')) {
      if (a.origin!==location.origin || !owned(el,a) || a.closest(TEXT)) continue;
      const parts = a.pathname.match(/^\/([a-z0-9_]{1,15})\/status\/([1-9]\d{0,19})\/?$/i);
      if (parts) return {id:parts[2],mid:'@'+parts[1].toLowerCase(),link:a};
    }
  }
  const isMark = s => MARK.test(clean(s).replace(/(人工智慧|人工智能)\s*\(\s*AI\s*\)/ig,'$1'));
  const OMIT = 'button,[role="button"],[role="menu"],[role="toolbar"],[role="slider"],time,svg,video,script,style,[data-testid="User-Name"],[data-testid="socialContext"]';
  function inside(el,node,selector) {
    const closest = node.closest(selector);
    return closest && closest!==el && el.contains(closest);
  }
  function quoteAuthor(q) {
    for (const a of q.querySelectorAll('a[href]')) {
      if (a.origin !== location.origin) continue;
      const m = a.pathname.match(/^\/([a-z0-9_]{1,15})(?:\/status\/[1-9]\d{0,19})?\/?$/i);
      if (m && !/^(?:home|explore|notifications|messages|i|search|settings|compose|hashtag)$/i.test(m[1]))
        return '@' + m[1].toLowerCase();
    }
    // 2026 X quote cards often render the quoted author's @handle as plain text inside div[role="link"].
    const walker = document.createTreeWalker(q, NodeFilter.SHOW_TEXT);
    let inspected = 0;
    for (let n = walker.nextNode(); n && inspected < 18; n = walker.nextNode()) {
      const s = clean(n.data);
      if (!s) continue;
      inspected++;
      const handle = s.match(/(?:^|\s)(@[a-z0-9_]{1,15})(?:\b|$)/i);
      if (handle) return handle[1].toLowerCase();
    }
    return '';
  }
  const isQuoteBox = (el, link, q) => Boolean(q && q !== el && el.contains(q) && !q.contains(link) &&
    (q.matches('[data-testid="quoteTweet"],article,[role="article"]') ||
     q.querySelector('a[href*="/status/"],article,[role="article"],[data-testid="tweetText"],time') ||
     Boolean(quoteAuthor(q))));
  function selfQuoteContent(el, link, mid) {
    if (!mid) return { title: '', declared: false };
    const rawQuotes = [...el.querySelectorAll('[data-testid="quoteTweet"],div[role="link"],article,[role="article"]')]
      .filter(q => isQuoteBox(el, link, q));
    const quotes = rawQuotes.filter((q, i, arr) => !arr.some(o => o !== q && o.contains(q)));
    const parts = [];
    let declared = false;
    for (const q of quotes) {
      if (quoteAuthor(q) !== mid) continue;
      const texts = [...q.querySelectorAll(TEXT)].map(t => clean(t.textContent)).filter(Boolean);
      const qAlts = [...q.querySelectorAll('img[alt]')]
        .map(img => clean(img.getAttribute('alt'))).filter(a => a && a.length >= 4 && !GENERIC_ALT.test(a));
      if (qAlts.some(isMark)) declared = true;
      if (!declared) {
        declared = [...q.querySelectorAll('[aria-label],[data-testid="aiLabel"],[data-testid="birdwatch-pivot"]')]
          .some(n => !n.closest(TEXT) && (isMark(n.getAttribute('aria-label')) || isMark(n.textContent)));
      }
      if (texts.length) {
        parts.push(...texts, ...qAlts);
        continue;
      }
      const walker = document.createTreeWalker(q, NodeFilter.SHOW_TEXT);
      const chunks = [];
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const parent = n.parentElement, s = clean(n.data);
        if (!s || inside(q, parent, 'button,script,style,svg,video,time,[role="menu"],[role="toolbar"],[role="slider"],[data-testid="User-Name"]')) continue;
        if (isMark(s) && !inside(q, parent, TEXT + ',[lang]')) { declared = true; continue; }
        if (/^(?:翻[譯译]自.{1,16}|顯示原文|显示原文|自動發送|自动发送|由|translated from .{1,20}|show original|automated by|@[\w_]+|[\d.,:萬万億亿KMB]+|[·•/])$/i.test(s)) continue;
        chunks.push(s);
      }
      parts.push(...chunks, ...qAlts);
    }
    return { title: clean(parts.join(' ')), declared };
  }
  function content(el,link,mid) {
    const texts = [...el.querySelectorAll(TEXT)].filter(n=>owned(el,n));
    const chunks=[], fallback=[];
    const explicit=clean(texts.map(t=>t.textContent).join(' '));
    let declared=false;
    const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
    for(let n=walker.nextNode();n;n=walker.nextNode()) {
      const parent=n.parentElement, s=clean(n.data);
      if(!s || parent.closest(CARD)!==el || inside(el,parent,'script,style,svg,video,[role="menu"],[data-testid="quoteTweet"]')) continue;
      if(link.contains(n) || (el.contains(link) && !(link.compareDocumentPosition(n)&Node.DOCUMENT_POSITION_FOLLOWING))) continue;
      const quote=parent.closest('[data-testid="quoteTweet"],div[role="link"]');
      if(isQuoteBox(el,link,quote)) continue;
      if(isMark(s) && !inside(el,parent,TEXT+',[lang]')) { declared=true; continue; }
      if(explicit || inside(el,parent,'button,time,[role="slider"],[role="toolbar"]')) continue;
      if(/^(?:翻[譯译]自.{1,16}|顯示原文|显示原文|自動發送|自动发送|由|translated from .{1,20}|show original|automated by|@[\w_]+|[\d.,:萬万億亿KMB]+|[·•/])$/i.test(s)) continue;
      const a=parent.closest('a[href]');
      if(a && el.contains(a) && a.origin===location.origin && !a.pathname.startsWith('/hashtag/') && !s.startsWith('#')) continue;
      fallback.push(s);
      if(inside(el,parent,OMIT)) continue;
      chunks.push(s);
    }
    if(!declared) declared=[...el.querySelectorAll('[aria-label],[data-testid="aiLabel"],[data-testid="birdwatch-pivot"]')].some(n=>
      owned(el,n) && !n.closest(TEXT) && (isMark(n.getAttribute('aria-label')) ||
        (n.matches('[data-testid="aiLabel"],[data-testid="birdwatch-pivot"]') && isMark(n.textContent))));
    const alts=[...el.querySelectorAll('[data-testid="tweetPhoto"] img[alt],a[href*="/photo/"] img[alt],img[alt]')]
      .filter((n,i,a)=>a.indexOf(n)===i && owned(el,n) && (!n.closest('a[href]') || n.closest('a[href*="/photo/"]')))
      .map(img=>clean(img.getAttribute('alt'))).filter(a=>a && a.length>=4 && !GENERIC_ALT.test(a));
    if(!declared && alts.some(isMark)) declared=true;
    let title=clean([explicit || clean(chunks.join(' ')) || clean(fallback.join(' ')), ...alts].filter(Boolean).join(' '));
    // New timeline variants supply readable post content via the article's
    // accessible label, with the author and relative timestamp at the start.
    if (!title && !declared) {
      const summary=clean(el.getAttribute('aria-label'));
      const timestamp=clean(link.innerText || link.textContent);
      const start=timestamp ? summary.indexOf(timestamp) : -1;
      if(start>=0) title=summary.slice(start+timestamp.length).split(/(?: 圖片| 影片| Image| Video| \d+ 則回覆| \d+ repl)/i)[0].trim();
    }
    if (!title && !declared) {
      const copy=el.cloneNode(true);
      copy.querySelectorAll('button,svg,script,style,video,time,[role="group"],[role="menu"],article,[role="article"],[data-testid="tweet"],[data-testid="quoteTweet"],[data-testid="User-Name"],[role="link"]:has(article),[role="link"]:has([data-testid="tweetText"])').forEach(n=>n.remove());
      copy.querySelectorAll('a[href]').forEach(a=>{ if(!a.textContent.trim().startsWith('#')) a.remove(); });
      title=clean(copy.textContent);
      if(isMark(title)){declared=true;title='';}
    }
    const sq = selfQuoteContent(el, link, mid);
    if (sq.declared) declared = true;
    if (sq.title) title = clean([title, sq.title].filter(Boolean).join(' '));
    return {title,declared};
  }
  let stats;
  function begin() {
    stats={cards:0,links:0,read:0,marks:0,preloaded:graphMeta.size,apiHits:pageStats.apiHits,tokens:pageStats.tokens};
    stats.feed=/^\/(?:home)?\/?$/.test(location.pathname)?timeline():'detail';
  }
  const diagnostics = () => stats;
  const MORE_LABEL = /^(更多|更多選項|更多选项|More|もっと見る|더 보기)$/i;
  function moreButton(root) {
    const buttons=[...root.querySelectorAll(MORE+',button[aria-haspopup="menu"],[role="button"][aria-haspopup="menu"],button[aria-label]')]
      .filter((b,i,a)=>a.indexOf(b)===i && owned(root,b) && (b.matches(MORE) ||
        Boolean(b.querySelector('use[href*="more-dots"]')) ||
        MORE_LABEL.test(clean(b.getAttribute('aria-label') || b.textContent))));
    return buttons.length===1 ? buttons[0] : null;
  }
  const actions=new WeakMap();
  function parse(el,area,match,cfg,activeFeedback) {
    if (!main()?.contains(el) || el.parentElement?.closest(CARD) ||
        el.closest('[data-testid="placementTracking"],[data-testid="promotedIndicator"],[role="dialog"]') ||
        el.querySelector('[data-testid="promotedIndicator"],[data-testid="promotedTweet"]') ||
        (area === 'play' && !related(el))) return;
    stats.cards++;
    const ref = statusLink(el);
    if (!ref) return;
    stats.links++;
    const {mid,id,link}=ref;
    if (mid === login() || cfg.allow.includes(id) ||
        location.pathname.split('/status/')[1]?.split('/')[0] === id) return;
    // X may place an empty permalink next to a nested article containing
    // the entire post. A quote has its own status ID or separate outer text.
    let root=el, anchor=link;
    const inner=el.querySelector(CARD);
    if (inner && !clean(link.textContent) && !inner.closest('[data-testid="quoteTweet"]')) {
      const innerRef=statusLink(inner);
      if (innerRef?.id===id || (!innerRef && clean(inner.textContent)===clean(el.textContent))) {
        root=inner;
        anchor=innerRef?.link || link;
      }
    }
    const meta = graphMeta.get(id);
    const dom = content(root,anchor,mid||meta?.mid||'');
    const declared = Boolean(meta?.declared || dom.declared);
    const title = dom.title && meta?.title && meta.title.length > dom.title.length ? meta.title : (dom.title || meta?.title || '');
    if(title) stats.read++;
    if(declared) stats.marks++;
    if (!declared && !title) return;
    const decision = match(title,area,declared);
    if (!decision || (!decision.reason && !(activeFeedback && decision.feedback))) return;
    const caret = moreButton(root);
    actions.set(el,{id,caret});
    return {id,mid:mid||meta?.mid||'',title,declared,page:area,...decision,hasToken:Boolean(meta?.hasFeedback),canSend:Boolean(caret || meta?.hasFeedback)};
  }
  const sleep = ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function until(test,ms) {
    const end = Date.now()+ms;
    do {
      const hit = test();
      if (hit) return hit;
      await sleep(40);
    } while(Date.now()<end);
    return null;
  }
  async function post(el,row,account,check) {
    const clear = ()=>!document.hidden && document.hasFocus() && login()===account && page()===row.page;
    const open = ()=>document.querySelector(MENU+',[role="dialog"],[data-testid="sheetDialog"]');
    const action=actions.get(el);
    const button=action?.caret;
    if (!button) return {unavailable:true};
    if (!el?.isConnected || action.id!==row.id || !el.contains(button) || !clear() || open() ||
        document.activeElement?.closest('textarea,input,[contenteditable="true"]')) return {skip:true};
    let disturbed=false;
    const stop=e=>{ if(e.isTrusted) disturbed=true; };
    const events=['pointerdown','keydown','wheel'];
    events.forEach(k=>window.addEventListener(k,stop,true));
    let menu,clicked=false,quietMenu=false;
    const alerts = () => [...document.querySelectorAll('[role="alert"],[role="status"],[data-testid="toast"]')];
    let cell = el.closest(CELL) || el;
    if (cell === el) {
      const col = main();
      for (let p = el.parentElement, d = 0; p && p !== col && d < 6; p = p.parentElement, d++) {
        if (p.querySelectorAll(CARD).length > 1) break;
        cell = p;
      }
    }
    const initial = new Map(alerts().map(n=>[n,clean(n.textContent)]));
    try {
      quietMenu = true;
      document.documentElement.setAttribute('data-qingliu-quiet-menu', '');
      button.click();
      menu = await until(()=>document.querySelector('[role="menu"]') || document.querySelector('[data-testid="Dropdown"]'),1600);
      if (disturbed || !clear() || !el.isConnected) return {skip:true};
      if (!menu) return {error:'X 未顯示貼文選單，已暫停。'};
      const isMoreBtn = button.matches(MORE) || Boolean(button.querySelector('use[href*="more-dots"]')) ||
        MORE_LABEL.test(clean(button.getAttribute('aria-label')));
      if (!isMoreBtn && !el.contains(menu) &&
          !(menu.id && button.getAttribute('aria-controls')===menu.id)) return {unavailable:true};
      const choices = [...menu.querySelectorAll('[role="menuitem"]')].filter(n=>DISMISS.test(clean(n.textContent)));
      if (choices.length !== 1) return {unavailable:true};
      if (!await check() || disturbed || !clear() || !menu.isConnected || !choices[0].isConnected ||
          actions.get(el)?.caret!==button || !el.contains(button) || !DISMISS.test(clean(choices[0].textContent))) return {skip:true};
      clicked=true;
      const clickTime = Date.now();
      choices[0].click();
      const acknowledged = await until(()=>{
        if (login()!==account) return false;
        if (lastNetworkAck >= clickTime) return true;
        if (alerts().some(n=>!n.closest(CARD) && initial.get(n)!==clean(n.textContent) && ACK.test(clean(n.textContent)))) return true;
        if (!cell.isConnected) return false;
        if (el.isConnected && cell.querySelector(TEXT)) return false;
        if (el.isConnected && statusLink(el)?.id === row.id && !ACK.test(clean(cell.textContent))) return false;
        return ACK.test(clean(cell.textContent));
      },3800);
      return acknowledged ? {ok:true} : {error:'X 未顯示明確的回饋確認，結果不明。'};
    } finally {
      events.forEach(k=>window.removeEventListener(k,stop,true));
      if (quietMenu) document.documentElement.removeAttribute('data-qingliu-quiet-menu');
      if (!clicked && !disturbed && menu?.isConnected && el.contains(button) &&
          (document.querySelector('[role="menu"]') || document.querySelector('[data-testid="Dropdown"]'))===menu) {
        if (button.getAttribute('aria-expanded')==='true') button.click();
        else menu.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true}));
      }
    }
  }
  return {CARD,login,page,parse,post,postBatch,hasTokens,begin,diagnostics};
})();
