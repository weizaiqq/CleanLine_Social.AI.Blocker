'use strict';
// Runs in Facebook's MAIN world at document_start.
// Passively parses /api/graphql/ NDJSON feed responses to pre-capture full post text
// and Meta AI disclosure labels before paint, and observes negative-feedback HTTP 200 acks.
(() => {
  if (window.__qingliuFbPageLoaded) return;
  window.__qingliuFbPageLoaded = true;

  const BRIDGE_REQ = 'qingliu-fb-req';
  const BRIDGE_RES = 'qingliu-fb-res';
  const BRIDGE_META = 'qingliu-fb-meta';
  const BRIDGE_ACK = 'qingliu-fb-ack';
  const GQL_RE = /\/api\/graphql\/?(?:\?|$)/i;
  const FEEDBACK_MUTATION_RE = /(?:NotInterested|ShowLess|SeeLess|HideStory|NegativeFeedback|FeedStoryHide|NFX|Chevron.*Hide|CometFeedStory.*Hide|FeedUnit.*Hide)/i;
  const AI_LABEL_RE = /(?:made with ai|imagined with ai|ai[- ]generated|created with ai|ai info|altered or synthetic|(?:使用|由|透過|通过)?\s*ai\s*(?:製作|制作|生成|創作|创作|想像|想象)|ai\s*資訊|ai\s*信息|人工智[能慧]生成|(?:變造|变造)或合成)/i;
  const seenMeta = new Map();
  let apiHits = 0;

  function clean(s) {
    return (s || '').normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().replace(/\s+/g, ' ');
  }

  function validId(v) {
    const s = String(v || '').trim();
    return /^(?:[1-9]\d{4,24}|pfbid[a-zA-Z0-9]{10,120})$/.test(s) ? s : '';
  }

  function detectMetaAi(story) {
    if (!story || typeof story !== 'object') return false;
    const stack = [story];
    const visited = new WeakSet();
    let steps = 0;
    while (stack.length && steps < 500) {
      steps++;
      const cur = stack.pop();
      if (!cur || typeof cur !== 'object' || visited.has(cur)) continue;
      visited.add(cur);
      if (Array.isArray(cur)) {
        for (const item of cur) if (item && typeof item === 'object') stack.push(item);
        continue;
      }
      for (const k in cur) {
        if (k === 'comments' || k === 'feedback' || k === 'actors' || k === 'image' || k === 'thumbnailImage') continue;
        const v = cur[k];
        if (/^(?:is_?ai_?generated|made_?with_?ai|has_?ai_?info|is_?gen_?ai)$/i.test(k) && v === true) return true;
        if (/ai_?info|ai_?label|gen_?ai|provenance|transparency|c2pa/i.test(k)) {
          if (typeof v === 'string' && AI_LABEL_RE.test(clean(v))) return true;
          if (v && typeof v === 'object') {
            const txt = clean(v.text || v.label || v.title || v.body?.text || '');
            if (txt && AI_LABEL_RE.test(txt)) return true;
          }
        }
        if (v && typeof v === 'object') stack.push(v);
      }
    }
    return false;
  }

  function extractStory(node) {
    if (!node || typeof node !== 'object') return null;
    const id = validId(node.post_id) || validId(node.story_fbid) || validId(node.legacy_fbid) ||
      (typeof node.wwwURL === 'string' ? validId(node.wwwURL.match(/\/(?:posts|permalink|reel|videos)\/(pfbid[a-zA-Z0-9]+|[1-9]\d{4,24})/)?.[1]) : '');
    if (!id) return null;
    const msg =
      node.comet_sections?.content?.story?.message?.text ||
      node.comet_sections?.content?.story?.comet_sections?.message?.story?.message?.text ||
      node.message?.text || '';
    const attached =
      node.attached_story?.message?.text ||
      node.comet_sections?.content?.story?.attached_story?.message?.text || '';
    const linkParts = [];
    const attachments = node.attachments || node.comet_sections?.content?.story?.attachments || [];
    if (Array.isArray(attachments)) {
      for (const att of attachments) {
        const st = att?.styles?.attachment;
        if (!st) continue;
        for (const t of [st.title_with_entities?.text, st.description?.text, st.source?.text]) {
          if (typeof t === 'string' && t.trim()) linkParts.push(t.trim());
        }
      }
    }
    const author = clean(node.actors?.[0]?.name || node.comet_sections?.context_layout?.story?.comet_sections?.actor_photo?.story?.actors?.[0]?.name || '');
    const attachedAuthor = clean(node.attached_story?.actors?.[0]?.name || '');
    // Include attached story text only when it is a self-share by the same author.
    const selfAttached = author && attachedAuthor && author === attachedAuthor ? attached : '';
    const title = clean([msg, selfAttached, ...linkParts].filter(Boolean).join(' '));
    const declared = detectMetaAi(node);
    const isAd = Boolean(node.sponsored_data || node.is_sponsored === true);
    if (!title && !declared) return null;
    return { id, author, title: title.slice(0, 1200), declared, isAd };
  }

  function harvestObject(root, batch, seenInBatch) {
    if (!root || typeof root !== 'object') return;
    const stack = [root];
    const visited = new WeakSet();
    let steps = 0;
    while (stack.length && steps < 35000) {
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
      if (cur.__typename === 'Story' || cur.post_id || (cur.comet_sections && cur.actors)) {
        const meta = extractStory(cur);
        if (meta && !seenInBatch.has(meta.id)) {
          seenInBatch.add(meta.id);
          seenMeta.set(meta.id, meta);
          if (seenMeta.size > 2000) seenMeta.delete(seenMeta.keys().next().value);
          batch.push(meta);
        }
      }
      for (const k in cur) {
        if (k === 'comments' || k === 'top_reactions' || k === 'attached_story') continue;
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
      try {
        harvestObject(JSON.parse(trimmed), batch, seenInBatch);
      } catch {}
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

  function isNegativeFeedbackBody(bodyStr) {
    return Boolean(bodyStr && FEEDBACK_MUTATION_RE.test(bodyStr));
  }

  const origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = function(...args) {
      const promise = origFetch.apply(this, args);
      try {
        const req = args[0], init = args[1];
        const url = typeof req === 'string' ? req : req?.url || String(req || '');
        if (GQL_RE.test(url)) {
          const bStr = bodyText(init?.body);
          if (isNegativeFeedbackBody(bStr)) {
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
      this.__qlFbUrl = typeof url === 'string' ? url : String(url || '');
    } catch {}
    return origOpen.apply(this, args);
  };
  XMLHttpRequest.prototype.send = function(...args) {
    try {
      if (this.__qlFbUrl && GQL_RE.test(this.__qlFbUrl)) {
        const bStr = bodyText(args[0]);
        const isNeg = isNegativeFeedbackBody(bStr);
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
