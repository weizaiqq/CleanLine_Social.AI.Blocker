'use strict';
// Read the recommendations rendered in the desktop YouTube page only.
const QingYT = (() => {
  const CARD = 'ytd-rich-item-renderer,ytd-rich-grid-media,ytd-grid-video-renderer,ytd-video-renderer,ytd-compact-video-renderer,yt-lockup-view-model,ytd-reel-item-renderer,ytm-shorts-lockup-view-model,ytm-shorts-lockup-view-model-v2,yt-shorts-lockup-view-model,.yt-lockup-view-model,.yt-lockup-view-model-wiz';
  const HOME = 'ytd-browse[page-subtype="home"],ytd-rich-grid-renderer';
  const PLAY = '#related,ytd-watch-next-secondary-results-renderer,ytd-watch-flexy #secondary-inner';
  const OMIT = 'ytd-browse[hidden],ytd-watch-flexy[hidden],#related[hidden],#secondary[hidden],ytd-search,ytd-comments,ytd-playlist-panel-renderer,ytd-watch-metadata,ytd-engagement-panel-section-list-renderer,ytd-live-chat-frame,ytd-miniplayer,#movie_player,ytd-ad-slot-renderer,ytd-display-ad-renderer,ytd-in-feed-ad-layout-renderer,ytd-promoted-video-renderer,ytd-popup-container,dialog';
  const TITLE = 'a#video-title,a#video-title-link,a.ytLockupMetadataViewModelTitle,a.yt-lockup-metadata-view-model__title,a.yt-lockup-metadata-view-model-wiz__title,a.shortsLockupViewModelHostOutsideMetadataEndpoint,a.ytShortsVideoTitleViewModelShortsVideoTitle,h3 a[href],h4 a[href],#video-title a[href],a[href*="/shorts/"][title]';
  const BADGE = 'ytd-badge-supported-renderer,yt-badge-shape,yt-badge-view-model,.badge-shape-wiz,.yt-badge-shape,.yt-content-metadata-view-model__badge,.yt-content-metadata-view-model-wiz__badge,.ytContentMetadataViewModelBadge';
  const LABEL = /^(?:ai[- ]generated(?: (?:content|music|video))?|(?:made|created|generated) (?:with|by|using) ai|altered or synthetic content|(?:經|经过|經過)?(?:變造|變更|修改|改造|更改|篡改)或合成的?(?:內容|内容)|(?:由|使用|以)?\s*ai\s*(?:生成|製作|制作|創作|创作)(?:的?(?:內容|内容|音樂|音乐|影片|视频))?|ai で生成|改変または合成されたコンテンツ)$/i;
  const MENU = 'ytd-menu-popup-renderer,yt-sheet-view-model,[role="menu"],yt-list-view-model[role="listbox"]';
  const ITEM = 'ytd-menu-service-item-renderer,yt-list-item-view-model,[role="menuitem"],[role="option"]';
  const DISMISS = /^(?:不感興趣|不感兴趣|我不感興趣|我不感兴趣|not interested|興味なし|관심 없음)$/i;
  const MENU_BTN_CONTAINER = 'ytd-menu-renderer #button,.ytLockupMetadataViewModelMenuButton,.yt-lockup-metadata-view-model__menu-button,.yt-lockup-metadata-view-model-wiz__menu-button,.shortsLockupViewModelHostOutsideMetadataMenu,.shortsLockupViewModelHostMetadataMenu';
  const MENU_BTN_LABEL = /^(?:其他動作|其他操作|其他選項|操作選單|動作選單|「?動作」?選單|更多(?:動作|選項|操作)?|操作菜单|更多操作|更多选项|more(?: actions| options)?|action menu|その他の操作|操作メニュー|その他|추가 작업|작업 메뉴)$/i;
  const GUIDE_CHANNEL = /^(?:你的頻道|您的频道|your channel|あなたのチャンネル|내 채널)$/i;
  const HANDLE_RE = /^@[\p{L}\p{M}\p{N}_.·-]{1,64}$/u;
  const clean = s => (s||'').normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g,'').trim().replace(/\s+/g,' ');
  const visible = el => Boolean(el && el.getClientRects().length && getComputedStyle(el).visibility==='visible');
  const avatarKey = src => (src||'').replace(/=s\d+[^/?#]*/i,'');
  const route = () => location.pathname+location.search;
  const page = () => location.pathname==='/' ? 'home' : location.pathname==='/watch' && new URLSearchParams(location.search).has('v') ? 'play':'';
  const actions = new WeakMap();
  let stats, identity='', avatar='', changed=false;
  // Bind feedback to the channel handle shown in YouTube's own account header.
  // Do not read cookies, account e-mail, API tokens or private page state.
  function readHandle(root) {
    if (!root) return '';
    return [...root.querySelectorAll('#channel-handle,#handle,yt-formatted-string,span,a')]
      .map(el=>clean(el.textContent)).find(s=>HANDLE_RE.test(s)) || '';
  }
  function login() {
    const img=document.querySelector('button#avatar-btn img,#avatar-btn img,ytd-topbar-menu-button-renderer #avatar img');
    const src=avatarKey(img?.getAttribute('src')||'');
    if(!src) return '';
    // Only flag an account switch when a non-empty avatar URL genuinely changes.
    if(identity && avatar && src!==avatar) changed=true;
    if(changed) return '';
    avatar=src;
    const header=document.querySelector('ytd-active-account-header-renderer,yt-active-account-header-view-model');
    if(header) {
      const handle=readHandle(header);
      if(handle) identity=handle;
    }
    if(!identity) {
      const own=[...document.querySelectorAll('ytd-guide-entry-renderer a[href^="/@"],ytd-guide-renderer a[href^="/@"]')]
        .find(a=>[a.getAttribute('title'),a.getAttribute('aria-label'),a.textContent].some(t=>GUIDE_CHANNEL.test(clean(t))));
      if(own) try {
        const handle=decodeURIComponent(own.pathname.split('/')[1]);
        if(HANDLE_RE.test(handle)) identity=handle;
      } catch {}
    }
    return identity;
  }
  function begin(){
    stats={cards:0,read:0,marks:0,shorts:0};
    login();
  }
  function video(a) {
    const raw=a?.getAttribute('href')?.trim();
    if(!raw || raw.startsWith('#') || a.origin!==location.origin) return '';
    const id=a.pathname==='/watch' ? new URL(a.href).searchParams.get('v') :
      a.pathname.match(/^\/(?:shorts|live)\/([\w-]{11})\/?$/)?.[1];
    return /^[\w-]{11}$/.test(id||'') ? id : '';
  }
  function metadata(el) {
    const links=[...el.querySelectorAll('a[href]')].filter(video);
    const primary=links.find(a=>a.matches(TITLE)) || links[0];
    if(!primary) return;
    const id=video(primary);
    if(links.some(a=>video(a)!==id)) return;
    const heading=el.querySelector('#video-title,#video-title-link,.ytLockupMetadataViewModelTitle,.yt-lockup-metadata-view-model__title,.yt-lockup-metadata-view-model-wiz__title,.shortsLockupViewModelHostMetadataTitle,.shortsLockupViewModelHostOutsideMetadataTitle,h3,h4');
    const title=clean(heading?.getAttribute('title') || heading?.textContent ||
      primary.getAttribute('title') || primary.textContent || (primary.pathname.startsWith('/shorts/') ? primary.getAttribute('aria-label'):''));
    if(!title) return;
    const declared=[...el.querySelectorAll(BADGE)].some(n=>!n.closest('[hidden],h3,h4,#video-title') &&
      [n.textContent,n.getAttribute('aria-label'),n.getAttribute('title')].some(t=>LABEL.test(clean(t))));
    return {id,title,declared,short:primary.pathname.startsWith('/shorts/')};
  }
  function more(el) {
    const buttons=[...el.querySelectorAll('ytd-menu-renderer button,yt-lockup-metadata-view-model button,.ytLockupMetadataViewModelMenuButton button,.yt-lockup-metadata-view-model__menu-button button,.yt-lockup-metadata-view-model-wiz__menu-button button,.shortsLockupViewModelHostOutsideMetadataMenu button,.shortsLockupViewModelHostMetadataMenu button,button[aria-haspopup="menu"],button[aria-label]')]
      .filter((b,i,a)=>a.indexOf(b)===i && !b.disabled && (b.closest(MENU_BTN_CONTAINER) ||
        MENU_BTN_LABEL.test(clean(b.getAttribute('aria-label')||b.title))));
    return buttons.length===1 ? buttons[0]:null;
  }
  const BRIDGE_REQ = 'qingliu-yt-req';
  const BRIDGE_RES = 'qingliu-yt-res';
  const pendingBridge = new Map();
  let bridgeSeq = 0;
  window.addEventListener('message', ev => {
    if (ev.source !== window || ev.origin !== location.origin) return;
    const msg = ev.data;
    if (!msg || msg.channel !== BRIDGE_RES || typeof msg.reqId !== 'string') return;
    const resolver = pendingBridge.get(msg.reqId);
    if (resolver) {
      pendingBridge.delete(msg.reqId);
      resolver(msg.payload);
    }
  });
  function bridge(action, ids, timeoutMs = 13000) {
    return new Promise(resolve => {
      const reqId = 'q' + (++bridgeSeq) + '_' + Math.random().toString(36).slice(2, 8);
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
  async function hasTokens(ids) {
    if (!ids.length) return [];
    const res = await bridge('hasTokens', ids, 1500);
    return Array.isArray(res?.available) ? res.available : [];
  }
  async function postBatch(rows, account) {
    if (document.hidden || login() !== account) return { results: rows.map(r => ({ id: r.id, skip: true })) };
    const res = await bridge('sendBatch', rows.map(r => r.id), 14000);
    if (!res) return { error: 'YouTube 靜默批次橋接未回應，請重新整理頁面。' };
    return res;
  }
  function cardId(el) {
    return metadata(el)?.id || '';
  }
  function parse(el,area,match,cfg,activeFeedback,labelStore) {
    if(!el.closest(area==='home'?HOME:PLAY) || el.closest(OMIT) || el.parentElement?.closest(CARD) ||
      el.querySelector('ytd-ad-slot-renderer,ytd-display-ad-renderer,ytd-in-feed-ad-layout-renderer,ytd-promoted-video-renderer,ytd-promoted-sparkles-web-renderer,ad-slot-renderer')) return;
    stats.cards++;
    const item=metadata(el);
    if(!item) return;
    let {id,title,declared,short}=item;
    if(area==='play' && new URLSearchParams(location.search).get('v')===id) return;
    stats.read++;
    if(short) stats.shorts++;
    if(cfg.allow.includes(id)) return;
    const base=match(title,area,false);
    if(!base) return;
    const withLabel=match(title,area,true);
    const needsLabel=(!base.reason && withLabel.reason) ||
      (activeFeedback && !base.feedback && withLabel.feedback);
    if(declared) {
      labelStore?.set(id,true);
    } else if(needsLabel && cfg.ytInspect && labelStore) {
      labelStore.queue(el,id);
      if(labelStore.get(id)===true) declared=true;
    }
    if(declared) stats.marks++;
    const decision=declared ? withLabel : base;
    if(!decision || !(decision.reason || (activeFeedback && decision.feedback))) return;
    const button=more(el);
    actions.set(el,{id,button});
    return {id,title,declared,page:area,...decision,canSend:Boolean(button || cfg.ytBatch)};
  }
  const menus=()=>[...document.querySelectorAll(MENU)].filter(visible).filter((n,i,a)=>!a.some(o=>o!==n && o.contains(n)));
  // Keep the innermost matching menu item (e.g. button[role="menuitem"] inside yt-list-item-view-model).
  const choices=menu=>[...menu.querySelectorAll(ITEM)].filter(n=>visible(n) && DISMISS.test(clean(n.textContent)))
    .filter((n,i,a)=>!a.some(o=>o!==n && n.contains(o)));
  const wait=async(test,ms)=>{
    const end=Date.now()+ms;
    do {const v=test();if(v) return v;await new Promise(r=>setTimeout(r,40));}while(Date.now()<end);
  };
  async function post(el,row,account,check) {
    const action=actions.get(el), button=action?.button, path=route();
    let interrupted=false, clicked=false, acting=false, quietMenu=false, menu;
    const stop=ev=>{if(ev.isTrusted) interrupted=true;};
    const events=['pointerdown','keydown','wheel'];
    const ready=()=>!interrupted && document.hasFocus() && !document.hidden && path===route() && login()===account &&
      el.isConnected && el.contains(button) && actions.get(el)?.button===button && metadata(el)?.id===row.id;
    if(!button) return {unavailable:true};
    if(action.id!==row.id || !ready() || menus().length ||
      document.activeElement?.closest('input,textarea,[contenteditable="true"]') ||
      [...document.querySelectorAll('dialog[open],[role="dialog"],ytd-multi-page-menu-renderer')].some(visible)) return {skip:true};
    events.forEach(e=>window.addEventListener(e,stop,true));
    const alerts=()=>[...document.querySelectorAll('tp-yt-paper-toast,[role="status"],[role="alert"],yt-notification-action-renderer')].filter(visible);
    const initial=new Map(alerts().map(n=>[n,clean(n.textContent)]));
    try {
      // Temporarily give a display:none hidden card a fixed off-flow box so YouTube's popup menu can anchor and open cleanly.
      if(el.hasAttribute('data-qingliu-hidden')) {
        acting=true;
        el.setAttribute('data-qingliu-acting','');
        await new Promise(r=>requestAnimationFrame(r));
        if(!ready()) return {skip:true};
      }
      quietMenu=true;
      document.documentElement.setAttribute('data-qingliu-quiet-menu','');
      button.click();
      menu=await wait(()=>{const all=menus();return all.length===1 && all[0].querySelector(ITEM) && all[0];},1800);
      if(!ready()) return {skip:true};
      if(!menu) return {error:'YouTube 未顯示影片選單，已暫停。'};
      const options=choices(menu);
      if(options.length!==1) return {unavailable:true};
      const control=button.getAttribute('aria-controls');
      if(control && document.getElementById(control) && !document.getElementById(control).contains(menu) &&
          !menu.contains(document.getElementById(control))) return {unavailable:true};
      if(!await check() || !ready() || menus().length!==1 || menus()[0]!==menu ||
        choices(menu).length!==1 || choices(menu)[0]!==options[0]) return {skip:true};
      clicked=true;
      const beforeText=clean(el.textContent);
      const target=options[0].querySelector('button,a,tp-yt-paper-item') || options[0];
      target.click();
      const ack=/(?:已移除影片|已移除這部影片|已移除此影片|影片已移除|已移除\s*short|已移除视频|视频已移除|video removed|short removed|we.ll show you fewer (?:videos|shorts) like this|系統會調整你的推薦|will tune your recommendations|動画を削除しました|동영상이 삭제됨)/i;
      const ok=await wait(()=>login()===account && route()===path && (
        alerts().some(n=>initial.get(n)!==clean(n.textContent) && ack.test(clean(n.textContent))) ||
        (el.isConnected && (
          el.hasAttribute('is-dismissed') || Boolean(el.querySelector('[is-dismissed]')) ||
          [...el.querySelectorAll('ytd-notification-multi-action-renderer,ytd-notification-action-renderer,yt-notification-action-renderer')].some(n=>ack.test(clean(n.textContent))) ||
          (clean(el.textContent)!==beforeText && ack.test(clean(el.textContent)))
        ))
      ),4200);
      return ok?{ok:true}:{error:'YouTube 未顯示明確確認，已暫停。'};
    } finally {
      events.forEach(e=>window.removeEventListener(e,stop,true));
      if(acting) el.removeAttribute('data-qingliu-acting');
      if(quietMenu) document.documentElement.removeAttribute('data-qingliu-quiet-menu');
      if(!clicked && !interrupted && menu && visible(menu) && menus()[0]===menu) {
        const esc=new KeyboardEvent('keydown',{key:'Escape',code:'Escape',keyCode:27,bubbles:true,composed:true});
        menu.dispatchEvent(esc);
        if(visible(menu)) document.dispatchEvent(esc);
      }
    }
  }
  return {CARD,login,page,parse,post,postBatch,hasTokens,cardId,begin,route,diagnostics:()=>({...stats,changed})};
})();
