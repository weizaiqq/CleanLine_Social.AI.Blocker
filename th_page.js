'use strict';
// Runs in Threads' MAIN world at document_start (www.threads.com & www.threads.net).
// Passively parses /api/graphql responses to pre-capture full captions, self-quoted posts,
// accessibility_caption, and Meta AI labels, and observes negative-feedback HTTP 200 acks.
(() => {
  if (window.__qingliuThPageLoaded) return;
  window.__qingliuThPageLoaded = true;

  const BRIDGE_REQ = 'qingliu-th-req';
  const BRIDGE_RES = 'qingliu-th-res';
  const BRIDGE_META = 'qingliu-th-meta';
  const BRIDGE_ACK = 'qingliu-th-ack';
  const GQL_RE = /\/(?:api\/graphql|graphql\/query)\b/i;
  const FEEDBACK_MUTATION_RE = /(?:NotInterested|not_interested|HidePost|HideAd|NegativeFeedback|Dismiss|SeeLess|see_less)/i;
  const AI_LABEL_RE = /(?:made with ai|imagined with ai|ai[- ]generated|created with ai|ai info|altered or synthetic|gen_ai|meta_ai|(?:使用|由|透過|通过)?\s*ai\s*(?:製作|制作|生成|創作|创作|想像|想象)|ai\s*資訊|ai\s*信息|人工智[能慧]生成|(?:變造|变造)或合成)/i;
  const CODE_RE = /^[A-Za-z0-9_-]{6,20}$/;
  const seenMeta = new Map();
  let apiHits = 0;

  function clean(s) {
    return (s || '').normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().replace(/\s+/g, ' ');
  }

  function detectMetaAi(post) {
    if (!post || typeof post !== 'object') return false;
    if (post.gen_ai_detection_method?.detection_method && post.gen_ai_detection_method.detection_method !== 'NONE') return true;
    if (post.is_ai_generated === true || post.made_with_ai === true || post.has_ai_info === true) return true;
    for (const k of ['ai_info', 'gen_ai_info', 'media_label', 'transparency_label', 'meta_ai_info']) {
      const v = post[k];
      if (!v) continue;
      if (typeof v === 'string' && AI_LABEL_RE.test(clean(v))) return true;
      if (typeof v === 'object') {
        const txt = clean(v.text || v.label || v.title || v.description || '');
        if (txt && AI_LABEL_RE.test(txt)) return true;
      }
    }
    return false;
  }

  function extractSingle(node) {
    if (!node || typeof node !== 'object') return null;
    const code = typeof node.code === 'string' && CODE_RE.test(node.code) ? node.code :
      (typeof node.shortcode === 'string' && CODE_RE.test(node.shortcode) ? node.shortcode : '');
    if (!code) return null;
    const username = clean(node.user?.username || node.owner?.username || '').toLowerCase();
    const caption = clean(node.caption?.text || '');
    const topic = clean(node.text_post_app_info?.tag_header?.display_name || node.text_post_app_info?.special_effects_enabled_str || '');
    const alt = clean(node.accessibility_caption || '');
    const cleanAlt = alt && !/^photo by .{1,80}$/i.test(alt) ? alt : '';
    const declared = detectMetaAi(node) || (cleanAlt ? AI_LABEL_RE.test(cleanAlt) : false);
    const isAd = Boolean(node.ad_id || node.is_sponsored === true || node.injected?.ad_id);
    const title = clean([topic, caption, cleanAlt].filter(Boolean).join(' '));
    return { node, id: code, username, title, declared, isAd };
  }

  function extractPost(node) {
    const own = extractSingle(node);
    if (!own) return null;
    let { id, username, title, declared, isAd } = own;
    // Include self-quoted post text/AI label when author quotes their own earlier post.
    const quoted = node.text_post_app_info?.share_info?.quoted_post || node.quoted_post;
    if (quoted && username) {
      const q = extractSingle(quoted);
      if (q && q.username && q.username === username) {
        if (q.title) title = clean([title, q.title].filter(Boolean).join(' '));
        if (q.declared) declared = true;
      }
    }
    if (!title && !declared && !username) return null;
    return { id, username, title: title.slice(0, 1200), declared, isAd };
  }

  function harvestObject(root, batch, seenInBatch) {
    if (!root || typeof root !== 'object') return;
    const stack = [root];
    const visited = new WeakSet();
    let steps = 0;
    while (stack.length && steps < 40000) {
      steps++;
      const cur = stack.pop();
      if (!cur || typeof cur !== 'object' || visited.has(cur)) continue;
      visited.add(cur);
      if (Array.isArray(cur)) {
        for (let i = cur.length - 1; i >= 0; i--) {
          if (cur[i] && typeof cur[i] === 'object') stack.push(cur[i]);
        }
        continue;
      }
      if ((typeof cur.code === 'string' || typeof cur.shortcode === 'string') &&
          (cur.caption !== undefined || cur.text_post_app_info || cur.user)) {
        const meta = extractPost(cur);
        if (meta && !seenInBatch.has(meta.id)) {
          seenInBatch.add(meta.id);
          const prev = seenMeta.get(meta.id);
          const merged = prev ? {
            id: meta.id,
            username: meta.username || prev.username,
            title: meta.title.length >= prev.title.length ? meta.title : prev.title,
            declared: Boolean(meta.declared || prev.declared),
            isAd: Boolean(meta.isAd || prev.isAd)
          } : meta;
          seenMeta.set(meta.id, merged);
          if (seenMeta.size > 2500) seenMeta.delete(seenMeta.keys().next().value);
          batch.push(merged);
        }
        continue;
      }
      for (const k in cur) {
        if (k === 'quoted_post' || k === 'reposted_post' || k === 'likers' || k === 'facepile_top_likers') continue;
        const v = cur[k];
        if (v && typeof v === 'object') stack.push(v);
      }
    }
  }

  function harvestText(text) {
    if (typeof text !== 'string' || !text.includes('{')) return;
    apiHits++;
    const batch = [];
    const seenInBatch = new Set();
    for (const line of text.split('\n')) {
      const trimmed = line.trim().replace(/^for\s*\(\s*;\s*;\s*\)\s*;\s*/, '');
      if (!trimmed || trimmed[0] !== '{') continue;
      try { harvestObject(JSON.parse(trimmed), batch, seenInBatch); } catch {}
    }
    if (batch.length || apiHits <= 3) {
      window.postMessage({
        channel: BRIDGE_META,
        items: batch,
        stats: { apiHits, preloaded: seenMeta.size }
      }, location.origin);
    }
  }

  function bodyText(body) {
    if (typeof body === 'string') return body;
    if (body instanceof URLSearchParams) return body.toString();
    if (body instanceof FormData) {
      const parts = [];
      try {
        for (const [k, v] of body.entries()) {
          if (k === 'fb_api_req_friendly_name' || k === 'variables') parts.push(k + '=' + String(v).slice(0, 300));
        }
      } catch {}
      return parts.join('&');
    }
    return '';
  }

  const origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = function(...args) {
      const promise = origFetch.apply(this, args);
      try {
        const req = args[0], init = args[1];
        const url = typeof req === 'string' ? req : req?.url || String(req || '');
        if (GQL_RE.test(url) || FEEDBACK_MUTATION_RE.test(url)) {
          const bStr = bodyText(init?.body);
          if (FEEDBACK_MUTATION_RE.test(url) || FEEDBACK_MUTATION_RE.test(bStr)) {
            promise.then(res => {
              if (res?.ok) window.postMessage({ channel: BRIDGE_ACK, ok: true, time: Date.now() }, location.origin);
            }).catch(() => {});
          } else {
            promise.then(res => {
              if (!res || !res.ok || res.bodyUsed) return;
              res.clone().text().then(harvestText).catch(() => {});
            }).catch(() => {});
          }
        }
      } catch {}
      return promise;
    };
  }

  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function(...args) {
    try {
      const url = args[1];
      this.__qlThUrl = typeof url === 'string' ? url : String(url || '');
    } catch {}
    return origOpen.apply(this, args);
  };
  XMLHttpRequest.prototype.send = function(...args) {
    try {
      if (this.__qlThUrl && (GQL_RE.test(this.__qlThUrl) || FEEDBACK_MUTATION_RE.test(this.__qlThUrl))) {
        const bStr = bodyText(args[0]);
        const isNeg = FEEDBACK_MUTATION_RE.test(this.__qlThUrl) || FEEDBACK_MUTATION_RE.test(bStr);
        this.addEventListener('load', () => {
          try {
            if (this.status < 200 || this.status >= 300) return;
            if (isNeg) {
              window.postMessage({ channel: BRIDGE_ACK, ok: true, time: Date.now() }, location.origin);
              return;
            }
            if ((!this.responseType || this.responseType === 'text') && typeof this.responseText === 'string') {
              harvestText(this.responseText);
            }
          } catch {}
        }, { once: true });
      }
    } catch {}
    return origSend.apply(this, args);
  };

  window.addEventListener('message', ev => {
    if (ev.source !== window || ev.origin !== location.origin) return;
    const msg = ev.data;
    if (!msg || msg.channel !== BRIDGE_REQ || typeof msg.reqId !== 'string') return;
    if (msg.action === 'dumpMeta') {
      window.postMessage({
        channel: BRIDGE_RES,
        reqId: msg.reqId,
        payload: { items: [...seenMeta.values()], stats: { apiHits, preloaded: seenMeta.size } }
      }, location.origin);
    }
  });
})();
