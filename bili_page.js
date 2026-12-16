'use strict';
// Runs in Bilibili's MAIN world at document_start.
// Passively observes Bilibili's own WBI-signed /x/web-interface/feedback/dislike responses
// so filter.js gets exact network-level confirmation (HTTP 200 + code:0) after native menu clicks.
(() => {
  if (window.__qingliuBiliPageLoaded) return;
  window.__qingliuBiliPageLoaded = true;

  const BRIDGE_ACK = 'qingliu-bili-ack';
  const DISLIKE_RE = /\/x\/web-interface\/feedback\/dislike(?:\?|$)/i;
  const CANCEL_RE = /\/x\/web-interface\/feedback\/dislike\/cancel(?:\?|$)/i;

  function emitAck(kind, text) {
    try {
      const data = typeof text === 'string' ? JSON.parse(text) : text;
      if (data && (data.code === 0 || data.code === '0')) {
        window.postMessage({ channel: BRIDGE_ACK, kind, ok: true, time: Date.now() }, location.origin);
      }
    } catch {}
  }

  const origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = function(...args) {
      const promise = origFetch.apply(this, args);
      try {
        const req = args[0];
        const url = typeof req === 'string' ? req : req?.url || String(req || '');
        const kind = CANCEL_RE.test(url) ? 'cancel' : DISLIKE_RE.test(url) ? 'dislike' : '';
        if (kind) {
          promise.then(res => {
            if (!res || !res.ok || res.bodyUsed) return;
            res.clone().text().then(t => emitAck(kind, t)).catch(() => {});
          }).catch(() => {});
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
      this.__qlBiliUrl = typeof url === 'string' ? url : String(url || '');
    } catch {}
    return origOpen.apply(this, args);
  };
  XMLHttpRequest.prototype.send = function(...args) {
    try {
      const url = this.__qlBiliUrl || '';
      const kind = CANCEL_RE.test(url) ? 'cancel' : DISLIKE_RE.test(url) ? 'dislike' : '';
      if (kind) {
        this.addEventListener('load', () => {
          try {
            if (this.status < 200 || this.status >= 300) return;
            if ((!this.responseType || this.responseType === 'text') && typeof this.responseText === 'string') {
              emitAck(kind, this.responseText);
            } else if (this.responseType === 'json' && this.response) {
              emitAck(kind, this.response);
            }
          } catch {}
        }, { once: true });
      }
    } catch {}
    return origSend.apply(this, args);
  };
})();
