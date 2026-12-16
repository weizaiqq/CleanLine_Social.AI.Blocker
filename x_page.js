'use strict';
// Runs in X's MAIN world at document_start.
// Passively inspects X's HomeTimeline / TweetDetail responses (api.x.com & /i/api/) to:
// 1. Pre-identify post text, note_tweet, media alt text, and AI labels before React paints.
// 2. Harvest per-tweet "DontLike" feedbackUrl for optional silent batch feedback.
// 3. Observe HTTP 200 responses from X's own feedback.json calls as network-level ack.
(() => {
  if (window.__qingliuXPageLoaded) return;
  window.__qingliuXPageLoaded = true;

  const BRIDGE_REQ = 'qingliu-x-req';
  const BRIDGE_RES = 'qingliu-x-res';
  const BRIDGE_META = 'qingliu-x-meta';
  const BRIDGE_ACK = 'qingliu-x-ack';
  const ID_RE = /^[1-9]\d{0,19}$/;
  const MARK_RE = /(?:made with (?:ai|grok)|created (?:with|using) (?:ai|grok)|generated (?:by|with) (?:ai|grok)|ai[- ]generated|altered or synthetic|(?:使用|透過|通过|由|利用|借助|以)?\s*(?:ai|grok|人工智能|人工智慧)\s*(?:製作|制作|創作|创作|生成|建立|创建)|(?:變造|变造|改造|改変)或合成|ai で作成|aiで作成|ai生成コンテンツ)/i;
  const DISMISS_RE = /^(?:not interested(?: in this (?:post|tweet))?|i['’]m not interested in this (?:post|tweet)|(?:我)?[對对](?:此|这条|這則|這篇|這條|这篇|該|该)(?:推文|貼文|帖子|贴文|推帖)不感[興兴]趣|不感[興兴]趣|この(?:ポスト|ツイート)に興味がない|興味がない)$/i;
  const GENERIC_ALT = /^(?:image|photo|video|圖片|图片|圖像|图像|照片|影片|视频|画像)$/i;
  const API_URL_RE = /(?:https:\/\/(?:api\.x\.com|(?:www\.)?x\.com\/i\/api)|^\/i\/api)\/(?:graphql\/[^/]+\/(?:HomeTimeline|HomeLatestTimeline(?:Query)?|TweetDetail)|2\/timeline\/home)/i;
  const FEEDBACK_URL_RE = /\/2\/timeline\/feedback\.json\b/i;
  const API_HOST_RE = /^https:\/\/api\.x\.com\b/i;

  const feedbackUrls = new Map();
  const seenMeta = new Map();
  let capturedAuth = '';
  let capturedLang = '';
  let capturedCsrf = '';
  let capturedApiBase = 'https://api.x.com';
  let apiHits = 0;

  function rememberFeedback(id, url) {
    if (!ID_RE.test(id || '') || typeof url !== 'string' || !url.includes('feedback.json')) return;
    feedbackUrls.set(id, url);
    if (feedbackUrls.size > 2500) feedbackUrls.delete(feedbackUrls.keys().next().value);
  }

  function clean(s) {
    return (s || '').normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().replace(/\s+/g, ' ');
  }

  function unwrapTweet(result) {
    let cur = result;
    for (let i = 0; i < 4 && cur && typeof cur === 'object'; i++) {
      if (cur.tweet && typeof cur.tweet === 'object') cur = cur.tweet;
      else if (cur.result && typeof cur.result === 'object') cur = cur.result;
      else break;
    }
    return cur && typeof cur === 'object' ? cur : null;
  }

  function detectAiLabel(tweet) {
    if (!tweet || typeof tweet !== 'object') return false;
    if (typeof tweet.source === 'string' && /(?:grok\.com|>grok<)/i.test(tweet.source)) return true;
    const noteText = clean(
      tweet.birdwatch_pivot?.subtitle?.text ||
      tweet.birdwatch_pivot?.title ||
      tweet.note_results?.result?.text || ''
    );
    if (noteText && MARK_RE.test(noteText)) return true;
    const stack = [tweet];
    const visited = new WeakSet();
    let steps = 0;
    while (stack.length && steps < 400) {
      steps++;
      const cur = stack.pop();
      if (!cur || typeof cur !== 'object' || visited.has(cur)) continue;
      visited.add(cur);
      if (Array.isArray(cur)) {
        for (const item of cur) if (item && typeof item === 'object') stack.push(item);
        continue;
      }
      for (const k in cur) {
        if (k === 'quoted_status_result' || k === 'retweeted_status_result' || k === 'core' || k === 'legacy') continue;
        const v = cur[k];
        if (/ai_?generated|made_?with_?ai|is_?synthetic|synthetic_?media/i.test(k)) {
          if (v === true || (typeof v === 'string' && v && v !== 'false' && v !== '0')) return true;
        }
        if (/ai_?label|media_?label|disclosure|callout|facet/i.test(k)) {
          if (typeof v === 'string' && MARK_RE.test(clean(v))) return true;
          if (v && typeof v === 'object') {
            const s = clean(v.text || v.label || v.title || v.description || '');
            if (s && MARK_RE.test(s)) return true;
          }
        }
        if (v && typeof v === 'object') stack.push(v);
      }
    }
    return false;
  }

  function extractSingleTweet(rawResult) {
    const t = unwrapTweet(rawResult);
    if (!t) return null;
    const legacy = t.legacy || {};
    const id = String(t.rest_id || legacy.id_str || '');
    if (!ID_RE.test(id)) return null;
    const userRes = unwrapTweet(t.core?.user_results?.result || t.core?.userResults?.result);
    const screenName = userRes?.legacy?.screen_name || userRes?.core?.screen_name || userRes?.screen_name || '';
    const mid = screenName ? '@' + screenName.toLowerCase() : '';
    const noteText = t.note_tweet?.note_tweet_results?.result?.text || t.noteTweet?.noteTweetResults?.result?.text || '';
    const baseText = noteText || legacy.full_text || t.full_text || '';
    const media = legacy.extended_entities?.media || legacy.entities?.media || [];
    const alts = [];
    for (const m of media) {
      const alt = clean(m?.ext_alt_text || '');
      if (alt && !GENERIC_ALT.test(alt)) alts.push(alt);
    }
    const declared = detectAiLabel(t) || alts.some(a => MARK_RE.test(a));
    const title = clean([baseText, ...alts].filter(Boolean).join(' '));
    return { t, id, mid, title, declared };
  }

  function extractTweetMeta(rawResult) {
    const own = extractSingleTweet(rawResult);
    if (!own) return null;
    let { id, mid, title, declared } = own;
    // Include self-quoted post content when an author quotes their own earlier AI post.
    const quotedRaw = own.t.quoted_status_result?.result || own.t.quotedStatusResult?.result;
    if (quotedRaw && mid) {
      const quoted = extractSingleTweet(quotedRaw);
      if (quoted && quoted.mid && quoted.mid === mid) {
        if (quoted.title) title = clean([title, quoted.title].filter(Boolean).join(' '));
        if (quoted.declared) declared = true;
      }
    }
    return { id, mid, title: title.slice(0, 1200), declared };
  }

  function buildFeedbackMap(root) {
    const map = new Map();
    const stack = [root];
    const visited = new WeakSet();
    let steps = 0;
    while (stack.length && steps < 30000) {
      steps++;
      const cur = stack.pop();
      if (!cur || typeof cur !== 'object' || visited.has(cur)) continue;
      visited.add(cur);
      if (Array.isArray(cur)) {
        for (const item of cur) if (item && typeof item === 'object') stack.push(item);
        continue;
      }
      const actions = cur.feedbackActions || cur.feedback_actions;
      if (Array.isArray(actions)) {
        for (const a of actions) {
          const key = a?.key;
          const val = a?.value;
          if (!key || !val || typeof val !== 'object') continue;
          const url = val.feedbackUrl || val.feedback_url || '';
          const isDontLike =
            val.feedbackType === 'DontLike' ||
            val.feedback_type === 'DontLike' ||
            DISMISS_RE.test(clean(val.prompt || '')) ||
            (typeof url === 'string' && /feedback_type=DontLike/i.test(url));
          if (isDontLike && typeof url === 'string' && url.includes('feedback.json')) {
            map.set(String(key), url);
          }
        }
      }
      for (const k in cur) {
        if (k === 'user_results' || k === 'media') continue;
        const v = cur[k];
        if (v && typeof v === 'object') stack.push(v);
      }
    }
    return map;
  }

  function findInlineDontLike(node, depth = 0) {
    if (!node || typeof node !== 'object' || depth > 8) return '';
    if (Array.isArray(node)) {
      for (const item of node) {
        const u = findInlineDontLike(item, depth + 1);
        if (u) return u;
      }
      return '';
    }
    const url = node.feedbackUrl || node.feedback_url || '';
    const isDontLike =
      node.feedbackType === 'DontLike' ||
      node.feedback_type === 'DontLike' ||
      DISMISS_RE.test(clean(node.prompt || '')) ||
      (typeof url === 'string' && /feedback_type=DontLike/i.test(url));
    if (isDontLike && typeof url === 'string' && url.includes('feedback.json')) return url;
    for (const k in node) {
      const v = node[k];
      if (v && typeof v === 'object') {
        const u = findInlineDontLike(v, depth + 1);
        if (u) return u;
      }
    }
    return '';
  }

  function resolveFeedbackFromNode(node, actionMap) {
    const fbInfo = node?.feedbackInfo || node?.feedback_info;
    if (!fbInfo || typeof fbInfo !== 'object') return '';
    const keys = fbInfo.feedbackKeys || fbInfo.feedback_keys || [];
    for (const k of keys) {
      const u = actionMap.get(String(k));
      if (u) return u;
    }
    return findInlineDontLike(fbInfo);
  }

  function isTweetNode(obj) {
    if (!obj || typeof obj !== 'object') return false;
    const type = obj.__typename;
    if (type === 'Tweet' || type === 'TweetWithVisibilityResults') return true;
    const id = String(obj.rest_id || '');
    return ID_RE.test(id) && Boolean(obj.legacy?.full_text !== undefined || obj.note_tweet || obj.full_text !== undefined);
  }

  function harvestTimeline(root) {
    if (!root || typeof root !== 'object') return;
    apiHits++;
    const actionMap = buildFeedbackMap(root);
    const batch = [];
    const seenInBatch = new Set();
    const stack = [[root, '']];
    const visited = new WeakSet();
    let steps = 0;
    while (stack.length && steps < 45000) {
      steps++;
      const [cur, inheritedFb] = stack.pop();
      if (!cur || typeof cur !== 'object' || visited.has(cur)) continue;
      visited.add(cur);
      if (Array.isArray(cur)) {
        for (let i = cur.length - 1; i >= 0; i--) {
          if (cur[i] && typeof cur[i] === 'object') stack.push([cur[i], inheritedFb]);
        }
        continue;
      }
      // Skip promoted / sponsored entries
      if (cur.promotedMetadata || cur.promoted_metadata || cur.promotion) continue;
      const ownFb = resolveFeedbackFromNode(cur, actionMap) || inheritedFb;
      if (isTweetNode(cur)) {
        const meta = extractTweetMeta(cur);
        if (meta && !seenInBatch.has(meta.id)) {
          seenInBatch.add(meta.id);
          if (ownFb) rememberFeedback(meta.id, ownFb);
          meta.hasFeedback = Boolean(ownFb || feedbackUrls.has(meta.id));
          seenMeta.set(meta.id, meta);
          if (seenMeta.size > 2500) seenMeta.delete(seenMeta.keys().next().value);
          batch.push(meta);
        }
        continue;
      }
      for (const k in cur) {
        if (k === 'quoted_status_result' || k === 'retweeted_status_result' || k === 'user_results' || k === 'userResults' || k === 'feedbackActions' || k === 'feedback_actions') continue;
        const v = cur[k];
        if (v && typeof v === 'object') stack.push([v, ownFb]);
      }
    }
    window.postMessage({
      channel: BRIDGE_META,
      items: batch,
      stats: { apiHits, preloaded: seenMeta.size, tokens: feedbackUrls.size }
    }, location.origin);
  }

  function captureHeader(name, value) {
    const k = String(name || '').toLowerCase();
    if (k === 'authorization' && typeof value === 'string' && /^bearer\s+/i.test(value)) {
      capturedAuth = value;
    } else if (k === 'x-twitter-client-language' && typeof value === 'string') {
      capturedLang = value;
    } else if (k === 'x-csrf-token' && typeof value === 'string' && value) {
      capturedCsrf = value;
    }
  }

  function noteApiBase(url) {
    if (API_HOST_RE.test(url)) capturedApiBase = 'https://api.x.com';
    else if (/\/i\/api\//i.test(url)) capturedApiBase = location.origin + '/i/api';
  }

  function captureHeaders(headers) {
    if (!headers) return;
    try {
      if (headers instanceof Headers) {
        headers.forEach((v, k) => captureHeader(k, v));
      } else if (Array.isArray(headers)) {
        for (const [k, v] of headers) captureHeader(k, v);
      } else if (typeof headers === 'object') {
        for (const [k, v] of Object.entries(headers)) captureHeader(k, v);
      }
    } catch {}
  }

  function notifyDontLikeAck(url) {
    if (FEEDBACK_URL_RE.test(url) && /feedback_type=DontLike/i.test(url)) {
      window.postMessage({ channel: BRIDGE_ACK, ok: true, time: Date.now() }, location.origin);
    }
  }

  // Hook window.fetch (X 2026 uses fetch to https://api.x.com/graphql/.../HomeTimeline & feedback.json)
  const origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = function(...args) {
      let url = '';
      try {
        const req = args[0], init = args[1];
        if (req instanceof Request) captureHeaders(req.headers);
        if (init?.headers) captureHeaders(init.headers);
        url = typeof req === 'string' ? req : req?.url || String(req || '');
        if (API_HOST_RE.test(url) || /\/i\/api\//i.test(url)) noteApiBase(url);
      } catch {}
      const promise = origFetch.apply(this, args);
      try {
        if (API_URL_RE.test(url)) {
          promise.then(res => {
            if (!res || !res.ok || res.bodyUsed) return;
            res.clone().json().then(harvestTimeline).catch(() => {});
          }).catch(() => {});
        } else if (FEEDBACK_URL_RE.test(url)) {
          promise.then(res => { if (res?.ok) notifyDontLikeAck(url); }).catch(() => {});
        }
      } catch {}
      return promise;
    };
  }

  // Hook XMLHttpRequest as fallback (supporting both text and json responseType)
  const origOpen = XMLHttpRequest.prototype.open;
  const origSetHeader = XMLHttpRequest.prototype.setRequestHeader;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function(...args) {
    try {
      const url = args[1];
      this.__qlUrl = typeof url === 'string' ? url : String(url || '');
      if (API_HOST_RE.test(this.__qlUrl) || /\/i\/api\//i.test(this.__qlUrl)) noteApiBase(this.__qlUrl);
    } catch {}
    return origOpen.apply(this, args);
  };
  XMLHttpRequest.prototype.setRequestHeader = function(name, value) {
    try { captureHeader(name, value); } catch {}
    return origSetHeader.call(this, name, value);
  };
  XMLHttpRequest.prototype.send = function(...args) {
    try {
      if (this.__qlUrl && (API_URL_RE.test(this.__qlUrl) || FEEDBACK_URL_RE.test(this.__qlUrl))) {
        this.addEventListener('load', () => {
          try {
            if (this.status < 200 || this.status >= 300) return;
            if (FEEDBACK_URL_RE.test(this.__qlUrl)) {
              notifyDontLikeAck(this.__qlUrl);
              return;
            }
            if (this.responseType === 'json' && this.response && typeof this.response === 'object') {
              harvestTimeline(this.response);
            } else if ((!this.responseType || this.responseType === 'text') && typeof this.responseText === 'string' && this.responseText[0] === '{') {
              harvestTimeline(JSON.parse(this.responseText));
            }
          } catch {}
        }, { once: true });
      }
    } catch {}
    return origSend.apply(this, args);
  };

  function readCookie(name) {
    const match = document.cookie.split(/;\s*/).find(s => s.startsWith(name + '='));
    return match ? match.slice(name.length + 1) : '';
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));

  function resolveFeedbackEndpoint(url) {
    if (/^https?:\/\//i.test(url)) return url;
    if (url.startsWith('/i/api/')) return location.origin + url;
    const path = url.startsWith('/') ? url : '/' + url;
    return capturedApiBase + path;
  }

  async function sendBatch(ids) {
    const ready = [], missing = [];
    for (const id of ids) {
      const url = feedbackUrls.get(id);
      if (url) ready.push({ id, url });
      else missing.push(id);
    }
    if (!ready.length) return { results: missing.map(id => ({ id, unavailable: true })) };
    const ct0 = capturedCsrf || readCookie('ct0');
    if (!ct0 || !capturedAuth) {
      return { results: ids.map(id => ({ id, unavailable: true })) };
    }
    const headers = {
      'authorization': capturedAuth,
      'x-csrf-token': ct0,
      'x-twitter-auth-type': 'OAuth2Session',
      'x-twitter-active-user': 'yes',
      'x-twitter-client-language': capturedLang || document.documentElement.lang || 'en'
    };
    const results = [];
    for (let i = 0; i < ready.length; i++) {
      const { id, url } = ready[i];
      if (i > 0) await sleep(260);
      const endpoint = resolveFeedbackEndpoint(url);
      try {
        const res = await origFetch.call(window, endpoint, {
          method: 'POST',
          credentials: 'include',
          mode: 'cors',
          headers,
          signal: AbortSignal.timeout(10000)
        });
        if (res.ok) {
          feedbackUrls.delete(id);
          results.push({ id, ok: true });
        } else if (res.status === 400 || res.status === 403 || res.status === 404) {
          // Endpoint rejected token or requires dynamic transaction signature: fall back to DOM menu cleanly.
          feedbackUrls.delete(id);
          results.push({ id, unavailable: true });
        } else {
          results.push({ id, error: 'X 回饋端點 HTTP ' + res.status });
          for (let j = i + 1; j < ready.length; j++) results.push({ id: ready[j].id, skip: true });
          break;
        }
      } catch {
        results.push({ id, error: 'X 靜默回饋連線異常，已暫停。' });
        for (let j = i + 1; j < ready.length; j++) results.push({ id: ready[j].id, skip: true });
        break;
      }
    }
    for (const id of missing) results.push({ id, unavailable: true });
    return { results };
  }

  window.addEventListener('message', async ev => {
    if (ev.source !== window || ev.origin !== location.origin) return;
    const msg = ev.data;
    if (!msg || msg.channel !== BRIDGE_REQ || typeof msg.reqId !== 'string') return;
    const ids = Array.isArray(msg.ids) ? msg.ids.filter(id => ID_RE.test(id)).slice(0, 20) : [];
    let payload;
    try {
      if (msg.action === 'hasTokens') {
        payload = { available: ids.filter(id => feedbackUrls.has(id)) };
      } else if (msg.action === 'sendBatch') {
        payload = await sendBatch(ids);
      } else if (msg.action === 'dumpMeta') {
        payload = { items: [...seenMeta.values()], stats: { apiHits, preloaded: seenMeta.size, tokens: feedbackUrls.size } };
      } else {
        return;
      }
    } catch {
      payload = { error: 'X 頁面橋接執行失敗' };
    }
    window.postMessage({ channel: BRIDGE_RES, reqId: msg.reqId, payload }, location.origin);
  });
})();
