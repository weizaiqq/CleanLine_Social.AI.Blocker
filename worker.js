'use strict';
if (typeof Qing === 'undefined') {
  try { importScripts('core.js'); } catch { importScripts('./core.js'); }
}

// Serialize writes across all tabs. A reservation survives tab closure and
// worker restarts so an ambiguous result never gets posted a second time.
const local = chrome.storage.local;
const BADGE_COLORS = {
  bili: '#e94883',
  x: '#0c0c0e',
  yt: '#db0927',
  fb: '#1877f2',
  ig: '#d62976',
  th: '#3b3f54'
};
let chain = Promise.resolve();
chrome.runtime.onInstalled?.addListener(() => {
  chain = chain.then(async () => {
    const saved = (await local.get('config')).config;
    if (!saved || saved.biliLabelMigrated === 2) return;
    const next = { ...saved, biliLabelMigrated: 2 };
    if (!saved.biliLabelMigrated) {
      if (next.mode === 'title') next.mode = 'both';
      if (next.feedbackMode === 'title') next.feedbackMode = 'both';
      if (next.biliInspect === undefined) next.biliInspect = true;
    }
    if (next.labelInterval === 2) next.labelInterval = 0.5;
    await local.set({ config: next });
  }).catch(() => {});
});
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type === 'resume' && sender.url === chrome.runtime.getURL('popup.html')) {
    chain = chain.then(async () => {
      const key = Qing.keys(msg.site)[1];
      const ledger = (await local.get(key))[key];
      if (ledger) { delete ledger.pause; await local.set({[key]:ledger}); }
    }).then(() => reply(true), () => reply(false));
    return true;
  }
  const x = ['https://x.com','https://www.x.com'].includes(sender.origin);
  const yt = sender.origin === 'https://www.youtube.com';
  const fb = sender.origin === 'https://www.facebook.com';
  const ig = sender.origin === 'https://www.instagram.com';
  const th = ['https://www.threads.com','https://www.threads.net'].includes(sender.origin);
  if (sender.id !== chrome.runtime.id || sender.frameId !== 0 ||
      (!x && !yt && !fb && !ig && !th && sender.origin !== 'https://www.bilibili.com') || !sender.tab) return;
  if (msg.type === 'ping') return;
  if (msg.type === 'badge') {
    const tabId = sender.tab.id;
    const site = yt ? 'yt' : x ? 'x' : fb ? 'fb' : ig ? 'ig' : th ? 'th' : 'bili';
    const n = Number.isInteger(msg.count) && msg.count > 0 ? msg.count : 0;
    const text = n > 999 ? '999+' : n > 0 ? String(n) : '';
    try {
      chrome.action?.setBadgeBackgroundColor?.({ tabId, color: BADGE_COLORS[site] || '#e94883' });
      chrome.action?.setBadgeTextColor?.({ tabId, color: '#ffffff' });
      chrome.action?.setBadgeText?.({ tabId, text });
    } catch {}
    return;
  }
  if (!['send','undo','sendBatch'].includes(msg.type)) return;
  chain = chain.then(() => msg.type === 'sendBatch' ? processBatch(msg, sender, x, yt) : processRequest(msg, sender, x, yt, fb, ig, th))
    .then(reply, () => reply({error:'無法更新本機記錄，請重新整理。'}));
  return true;
});
async function processBatch(msg, sender, x, yt) {
  if (!yt && !x) return {skip:true};
  const site = yt ? 'yt' : 'x';
  const [configKey, ledgerKey] = Qing.keys(site);
  const saved = await local.get([configKey, ledgerKey]);
  const ledger = saved[ledgerKey] || {};
  const cfg = Qing.configFor(site, saved[configKey]);
  const now = Date.now(), day = Qing.day(), account = msg.account;
  const accountFormat = yt ? /^@[\p{L}\p{M}\p{N}_.·-]{1,64}$/u : /^@[a-z0-9_]{1,15}$/;
  const idFormat = yt ? /^[\w-]{11}$/ : /^[1-9]\d{0,19}$/;
  if (!accountFormat.test(account) || !Array.isArray(msg.items) || !msg.items.length)
    return {skip:true};
  const allowed = yt ? (cfg.ytConsent === true && cfg.ytBatch === true) : (cfg.xConsent === true && cfg.xBatch === true);
  if (!cfg.enabled || cfg.account !== account || !allowed)
    return {skip:true};
  if (ledger.active && now - ledger.active.time < 20000) return {wait:2000};
  const today = ledger.day === day ? ledger : {};
  const count = today.count || 0, success = today.success || 0;
  if (ledger.pause || count >= cfg.limit) return {stop:true};
  const next = ledger.lastAttempt ? ledger.lastAttempt + cfg.interval*1000 : ledger.next;
  if (!msg.force && next > now) return {wait:next - now};
  const tab = await chrome.tabs.get(sender.tab.id);
  if (!tab.active) return {wait:3000};
  const seen = ledger.seen || {};
  const list = ledger.list || [];
  const evalPolicy = Qing.policy(cfg);
  const maxBatch = Math.min(yt ? 10 : 5, cfg.limit - count);
  const batch = [], picked = new Set();
  for (const item of msg.items) {
    if (batch.length >= maxBatch) break;
    if (!item || !idFormat.test(item.id) || picked.has(item.id) || cfg.allow.includes(item.id)) continue;
    if (x && (!accountFormat.test(item.mid) || item.mid === account)) continue;
    const key = account + '/' + item.id;
    if (seen[key] > now - 30 * 86400000) continue;
    const result = evalPolicy(item.title, item.page, item.declared);
    if (!result?.feedback || result.feedback !== item.feedback) continue;
    picked.add(item.id);
    batch.push({...item, key, time:now, state:'pending'});
  }
  if (!batch.length) return {skip:true};
  for (const k in seen) if (seen[k] <= now - 30 * 86400000) delete seen[k];
  for (const row of batch) {
    seen[row.key] = now;
    list.unshift({...row, title:row.title.slice(0,180)});
  }
  list.length = Math.min(30, list.length);
  const prevLastAttempt = ledger.lastAttempt, prevNext = ledger.next;
  ledger.active = {time:now, key:batch[0].key};
  Object.assign(ledger, {day, count:count + batch.length, success, seen, list, lastAttempt:now, next:now + cfg.interval*1000});
  await local.set({[ledgerKey]:ledger});

  let result;
  try {
    result = await chrome.tabs.sendMessage(sender.tab.id, {
      type:'postBatch', rows:batch, account
    }, {documentId:sender.documentId});
  } catch {}

  let sentCount = 0, anyAttempted = false, firstError = '';
  const unavailableIds = [];
  if (Array.isArray(result?.results)) {
    const byId = new Map(result.results.map(r => [r.id, r]));
    for (const row of batch) {
      const r = byId.get(row.id);
      const idx = list.findIndex(e => e.key === row.key && e.time === now);
      if (r?.ok) {
        if (idx >= 0) list[idx].state = 'done';
        ledger.success++;
        sentCount++;
        anyAttempted = true;
      } else if (r?.skip || r?.unavailable) {
        delete seen[row.key];
        if (idx >= 0) list.splice(idx, 1);
        ledger.count = Math.max(0, ledger.count - 1);
        if (r?.unavailable) unavailableIds.push(row.id);
      } else {
        if (idx >= 0) list[idx].state = 'unknown';
        anyAttempted = true;
        if (!firstError) firstError = r?.error || (yt ? 'YouTube 批次回饋結果不明' : 'X 批次回饋結果不明');
      }
    }
    if (!anyAttempted) {
      if (prevLastAttempt === undefined) delete ledger.lastAttempt; else ledger.lastAttempt = prevLastAttempt;
      if (prevNext === undefined) delete ledger.next; else ledger.next = prevNext;
    }
    if (firstError) ledger.pause = firstError;
  } else {
    firstError = result?.error || '頁面已離開，批次回饋結果未知';
    for (const row of batch) {
      const idx = list.findIndex(e => e.key === row.key && e.time === now);
      if (idx >= 0) list[idx].state = 'unknown';
    }
    ledger.pause = firstError;
  }
  delete ledger.active;
  await local.set({[ledgerKey]:ledger});
  if (firstError) return {error:firstError, sent:sentCount, unavailableIds};
  if (!anyAttempted) return {skip:true, unavailableIds};
  return {ok:true, sent:sentCount, unavailableIds};
}
async function processRequest(msg, sender, x, yt, fb, ig, th) {
  const site = yt ? 'yt' : x ? 'x' : fb ? 'fb' : ig ? 'ig' : th ? 'th' : 'bili';
  const [configKey, ledgerKey] = Qing.keys(site);
  const saved = await local.get([configKey, ledgerKey]);
  const ledger = saved[ledgerKey] || {};
  const cfg = Qing.configFor(site,saved[configKey]);
  const now = Date.now(), day = Qing.day();
  const undo = msg.type === 'undo', account = msg.account;
  const accountFormat = yt ? /^@[\p{L}\p{M}\p{N}_.·-]{1,64}$/u : x ? /^@[a-z0-9_]{1,15}$/ : fb ? /^fb:[a-zA-Z0-9._-]{2,64}$/ : ig ? /^ig:[a-z0-9._]{1,30}$/ : th ? /^th:[a-z0-9._]{1,30}$/ : /^[1-9]\d{0,19}$/;
  const idFormat = yt ? /^[\w-]{11}$/ : fb ? /^(?:[1-9]\d{4,24}|pfbid[a-zA-Z0-9]{10,120}|fb_[0-9a-f]{12})$/ : ig ? /^(?:[A-Za-z0-9_-]{6,20}|ig_[0-9a-f]{12})$/ : th ? /^(?:[A-Za-z0-9_-]{6,20}|th_[0-9a-f]{12})$/ : /^[1-9]\d{0,19}$/;
  if (!accountFormat.test(account) || !idFormat.test(msg.id))
    return {error:'登入或內容資料不完整。'};
  if (yt && undo) return {error:'請使用 YouTube 當下提供的復原按鈕。'};
  if (x && undo) return {error:'請使用 X 貼文旁的原生復原按鈕。'};
  if (fb && undo) return {error:'請使用 Facebook 當下提供的復原按鈕。'};
  if (ig && undo) return {error:'請使用 Instagram 當下提供的復原按鈕。'};
  if (th && undo) return {error:'請使用 Threads 當下提供的復原按鈕。'};
  const key = account + '/' + msg.id;
  const seen = ledger.seen || {};
  const list = ledger.list || [];
  const prev = list.find(row => row.key === key);
  const row = undo ? prev : msg.item;
  if (!row || (undo && row.state !== 'done')) return {error:'找不到可撤銷的記錄。'};
  if (ledger.active && now - ledger.active.time < 20000) return {wait:2000};
  const today = ledger.day === day ? ledger : {};
  const count = today.count || 0, success = today.success || 0;
  if (!undo) {
    const result = Qing.policy(cfg)(row.title,row.page,row.declared,row.tags || '');
    if (!cfg.enabled || cfg.account !== account || !result?.feedback ||
        result.feedback !== row.feedback || row.id !== msg.id ||
        (yt ? cfg.ytConsent!==true || row.canSend!==true : fb ? cfg.fbConsent!==true || row.canSend!==true : ig ? cfg.igConsent!==true || row.canSend!==true : th ? cfg.thConsent!==true || row.canSend!==true : !accountFormat.test(row.mid)) ||
        (x && (row.mid === account || cfg.xConsent !== true)) ||
        cfg.allow.includes(row.id)) return {skip:true};
    if (ledger.pause || count >= cfg.limit) return {stop:true};
    if (seen[key] > now - 30 * 86400000) return {skip:true};
    const next = ledger.lastAttempt ? ledger.lastAttempt + cfg.interval*1000 : ledger.next;
    if (!msg.force && next > now) return {wait:next - now};
    const tab = await chrome.tabs.get(sender.tab.id);
    if (!tab.active) return {wait:3000};
    for (const k in seen) if (seen[k] <= now - 30 * 86400000) delete seen[k];
    seen[key] = now;
    row.key = key;
    row.time = now;
    row.state = 'pending';
    list.unshift({...row,title:row.title.slice(0,180)});
    list.length = Math.min(30, list.length);
  }
  const prevLastAttempt = ledger.lastAttempt, prevNext = ledger.next;
  ledger.active = {time:now,key};
  Object.assign(ledger, {day, count:count + (undo ? 0 : 1), success, seen, list, lastAttempt:now, next:now + cfg.interval*1000});
  await local.set({[ledgerKey]:ledger});

  let result;
  try {
    result = await chrome.tabs.sendMessage(sender.tab.id, {
      type:'post', row, account, undo
    },{documentId:sender.documentId});
  } catch {}
  const entry = undo ? row : list[0];
  if (result?.skip || result?.unavailable) {
    if (!undo) {
      delete seen[key];
      list.shift();
      ledger.count = Math.max(0, ledger.count - 1);
      if (prevLastAttempt === undefined) delete ledger.lastAttempt; else ledger.lastAttempt = prevLastAttempt;
      if (prevNext === undefined) delete ledger.next; else ledger.next = prevNext;
    }
  } else if (result?.ok) {
    if (undo) {
      row.state = 'undone';
      if (row.time && new Date(row.time).toLocaleDateString('sv-SE') === day)
        ledger.success = Math.max(0, success - 1);
    } else {
      entry.state = 'done';
      if (result.method) entry.method = result.method;
      ledger.success++;
    }
  } else {
    const error = result?.error || '頁面已離開，結果未知';
    if (!undo) {
      entry.state = 'unknown';
      ledger.pause = error;
    }
    result = {error};
  }
  delete ledger.active;
  await local.set({[ledgerKey]:ledger});
  return result;
}
