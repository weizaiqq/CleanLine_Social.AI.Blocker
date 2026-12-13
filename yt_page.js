'use strict';
// Runs in YouTube's MAIN world at document_start.
// Passively harvests "Not interested" feedbackTokens from YouTube's own feed JSON
// and executes same-origin /youtubei/v1/feedback batch calls when authorized by the extension.
(() => {
  if (window.__qingliuYtPageLoaded) return;
  window.__qingliuYtPageLoaded = true;

  const BRIDGE_REQ = 'qingliu-yt-req';
  const BRIDGE_RES = 'qingliu-yt-res';
  const ID_RE = /^[\w-]{11}$/;
  const DISMISS_RE = /^(?:不感興趣|不感兴趣|我不感興趣|我不感兴趣|not interested|興味なし|관심 없음)$/i;
  const tokens = new Map();

  function remember(id, token) {
    if (!ID_RE.test(id || '') || typeof token !== 'string' || token.length < 8) return;
    tokens.set(id, token);
    if (tokens.size > 2500) tokens.delete(tokens.keys().next().value);
  }

  function textOf(node) {
    if (!node) return '';
    if (typeof node === 'string') return node.trim();
    if (typeof node.content === 'string') return node.content.trim();
    if (typeof node.simpleText === 'string') return node.simpleText.trim();
    if (Array.isArray(node.runs)) return node.runs.map(r => r?.text || '').join('').trim();
    return '';
  }

  function findNotInterestedToken(node, depth = 0) {
    if (!node || typeof node !== 'object' || depth > 14) return '';
    if (Array.isArray(node)) {
      for (const item of node) {
        const found = findNotInterestedToken(item, depth + 1);
        if (found) return found;
      }
      return '';
    }
    // Modern lockup menu item: listItemViewModel
    if (node.listItemViewModel && typeof node.listItemViewModel === 'object') {
      const m = node.listItemViewModel;
      const imgName = m.leadingImage?.sources?.[0]?.clientResource?.imageName || '';
      const title = textOf(m.title);
      if (imgName === 'NOT_INTERESTED' || DISMISS_RE.test(title)) {
        const tok =
          m.rendererContext?.commandContext?.onTap?.innertubeCommand?.feedbackEndpoint?.feedbackToken ||
          m.rendererContext?.commandContext?.onTap?.innertubeCommand?.commandExecutorCommand?.commands
            ?.find(c => c?.feedbackEndpoint?.feedbackToken)?.feedbackEndpoint?.feedbackToken ||
          '';
        if (tok) return tok;
      }
    }
    // Legacy Polymer menu item: menuServiceItemRenderer
    if (node.menuServiceItemRenderer && typeof node.menuServiceItemRenderer === 'object') {
      const m = node.menuServiceItemRenderer;
      const icon = m.icon?.iconType || '';
      const title = textOf(m.text);
      if (icon === 'NOT_INTERESTED' || DISMISS_RE.test(title)) {
        const tok = m.serviceEndpoint?.feedbackEndpoint?.feedbackToken || '';
        if (tok) return tok;
      }
    }
    for (const k in node) {
      if (k === 'thumbnail' || k === 'trackingParams' || k === 'loggingDirectives') continue;
      const v = node[k];
      if (v && typeof v === 'object') {
        const found = findNotInterestedToken(v, depth + 1);
        if (found) return found;
      }
    }
    return '';
  }

  function extractCardId(obj) {
    if (!obj || typeof obj !== 'object') return '';
    const direct =
      obj.contentId ||
      obj.videoId ||
      obj.rendererContext?.commandContext?.onTap?.innertubeCommand?.watchEndpoint?.videoId ||
      obj.rendererContext?.commandContext?.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId ||
      obj.onTap?.innertubeCommand?.watchEndpoint?.videoId ||
      obj.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId ||
      obj.navigationEndpoint?.watchEndpoint?.videoId ||
      obj.navigationEndpoint?.reelWatchEndpoint?.videoId ||
      '';
    return ID_RE.test(direct) ? direct : '';
  }

  function harvest(root) {
    if (!root || typeof root !== 'object') return;
    const stack = [root];
    const seen = new WeakSet();
    let steps = 0;
    while (stack.length && steps < 40000) {
      steps++;
      const cur = stack.pop();
      if (!cur || typeof cur !== 'object' || seen.has(cur)) continue;
      seen.add(cur);
      if (Array.isArray(cur)) {
        for (let i = cur.length - 1; i >= 0; i--) {
          if (cur[i] && typeof cur[i] === 'object') stack.push(cur[i]);
        }
        continue;
      }
      const card =
        cur.lockupViewModel ||
        cur.shortsLockupViewModel ||
        cur.videoRenderer ||
        cur.compactVideoRenderer ||
        cur.gridVideoRenderer ||
        cur.reelItemRenderer;
      if (card && typeof card === 'object') {
        const id = extractCardId(card);
        if (id) {
          const tok = findNotInterestedToken(card);
          if (tok) remember(id, tok);
        }
      }
      for (const k in cur) {
        if (k === 'thumbnails' || k === 'trackingParams' || k === 'loggingDirectives' || k === 'responseContext') continue;
        const v = cur[k];
        if (v && typeof v === 'object') stack.push(v);
      }
    }
  }

  function harvestFromDom(ids) {
    const missing = ids.filter(id => !tokens.has(id));
    if (!missing.length) return;
    const want = new Set(missing);
    const cards = document.querySelectorAll(
      'ytd-rich-item-renderer,yt-lockup-view-model,ytd-compact-video-renderer,ytd-video-renderer,ytm-shorts-lockup-view-model-v2,ytm-shorts-lockup-view-model'
    );
    for (const el of cards) {
      const data = el.data || el.__data?.data || el.polymerController?.data || el.componentProps?.data;
      if (!data) continue;
      const id = extractCardId(data.content?.lockupViewModel || data.content?.videoRenderer || data.content?.shortsLockupViewModel || data);
      if (!id || !want.has(id)) continue;
      const tok = findNotInterestedToken(data);
      if (tok) remember(id, tok);
    }
  }

  function readCookie(name) {
    const match = document.cookie.split(/;\s*/).find(s => s.startsWith(name + '='));
    return match ? match.slice(name.length + 1) : '';
  }

  async function sha1Hex(str) {
    const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(str));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }

  async function buildAuthHeader() {
    const origin = location.origin;
    const sapisid = readCookie('SAPISID') || readCookie('__Secure-3PAPISID') || readCookie('__Secure-1PAPISID');
    if (!sapisid) return '';
    const ts = Math.floor(Date.now() / 1000);
    const hash = await sha1Hex(`${ts} ${sapisid} ${origin}`);
    const parts = [`SAPISIDHASH ${ts}_${hash}`];
    const p1 = readCookie('__Secure-1PAPISID');
    if (p1) parts.push(`SAPISID1PHASH ${ts}_${await sha1Hex(`${ts} ${p1} ${origin}`)}`);
    const p3 = readCookie('__Secure-3PAPISID');
    if (p3) parts.push(`SAPISID3PHASH ${ts}_${await sha1Hex(`${ts} ${p3} ${origin}`)}`);
    return parts.join(' ');
  }

  const origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = function(...args) {
      const promise = origFetch.apply(this, args);
      try {
        const req = args[0];
        const url = typeof req === 'string' ? req : req?.url || '';
        if (/\/youtubei\/v1\/(?:browse|next)\b/.test(url)) {
          promise.then(res => {
            if (!res || !res.ok) return;
            res.clone().json().then(harvest).catch(() => {});
          }).catch(() => {});
        }
      } catch {}
      return promise;
    };
  }

  function scanInitial() {
    try { if (window.ytInitialData) harvest(window.ytInitialData); } catch {}
  }
  document.addEventListener('DOMContentLoaded', scanInitial);
  document.addEventListener('yt-navigate-finish', () => setTimeout(scanInitial, 150));
  document.addEventListener('yt-page-data-updated', () => setTimeout(scanInitial, 150));
  scanInitial();

  async function sendBatch(ids) {
    scanInitial();
    harvestFromDom(ids);
    const ready = [];
    const missing = [];
    for (const id of ids) {
      const tok = tokens.get(id);
      if (tok) ready.push({ id, token: tok });
      else missing.push(id);
    }
    if (!ready.length) return { results: missing.map(id => ({ id, unavailable: true })) };
    const ytcfg = window.ytcfg;
    const apiKey = ytcfg?.get?.('INNERTUBE_API_KEY');
    const context = ytcfg?.get?.('INNERTUBE_CONTEXT');
    const auth = await buildAuthHeader();
    if (!apiKey || !context || !auth) {
      return { error: '無法取得 YouTube 頁面驗證資訊，已切換或暫停。' };
    }
    const headers = {
      'Content-Type': 'application/json',
      'Authorization': auth,
      'X-Origin': location.origin,
      'X-Youtube-Client-Name': String(ytcfg.get('INNERTUBE_CONTEXT_CLIENT_NAME') || 1),
      'X-Youtube-Client-Version': String(ytcfg.get('INNERTUBE_CONTEXT_CLIENT_VERSION') || context.client?.clientVersion || ''),
      'X-Goog-AuthUser': String(ytcfg.get('SESSION_INDEX') ?? '0')
    };
    const pageId = ytcfg.get('DELEGATED_SESSION_ID');
    if (pageId) headers['X-Goog-PageId'] = String(pageId);
    const visitor = ytcfg.get('VISITOR_DATA') || context.client?.visitorData;
    if (visitor) headers['X-Goog-Visitor-Id'] = String(visitor);

    try {
      const res = await origFetch.call(window, `/youtubei/v1/feedback?key=${encodeURIComponent(apiKey)}&prettyPrint=false`, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          context,
          feedbackTokens: ready.map(x => x.token),
          isFeedbackTokenUnencrypted: false,
          shouldMerge: false
        }),
        signal: AbortSignal.timeout(12000)
      });
      if (!res.ok) return { error: 'YouTube 回饋端點 HTTP ' + res.status };
      const data = await res.json();
      const responses = Array.isArray(data?.feedbackResponses) ? data.feedbackResponses : [];
      const results = ready.map((item, i) => {
        const processed = responses[i]?.isProcessed === true;
        if (processed) tokens.delete(item.id);
        return processed ? { id: item.id, ok: true } : { id: item.id, error: 'YouTube 未確認該筆回饋' };
      });
      for (const id of missing) results.push({ id, unavailable: true });
      return { results };
    } catch {
      return { error: 'YouTube 批次回饋連線中斷或回應異常，結果未知。' };
    }
  }

  window.addEventListener('message', async ev => {
    if (ev.source !== window || ev.origin !== location.origin) return;
    const msg = ev.data;
    if (!msg || msg.channel !== BRIDGE_REQ || typeof msg.reqId !== 'string') return;
    const ids = Array.isArray(msg.ids) ? msg.ids.filter(id => ID_RE.test(id)).slice(0, 20) : [];
    let payload;
    try {
      if (msg.action === 'hasTokens') {
        scanInitial();
        harvestFromDom(ids);
        payload = { available: ids.filter(id => tokens.has(id)) };
      } else if (msg.action === 'sendBatch') {
        payload = await sendBatch(ids);
      } else {
        return;
      }
    } catch {
      payload = { error: 'YouTube 頁面橋接執行失敗' };
    }
    window.postMessage({ channel: BRIDGE_RES, reqId: msg.reqId, payload }, location.origin);
  });
})();
