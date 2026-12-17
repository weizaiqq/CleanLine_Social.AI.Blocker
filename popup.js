'use strict';
const $ = id => document.getElementById(id);
const local = chrome.storage.local;
const toggles = ['enabled','home','play','feedbackHome','feedbackPlay','onlyHidden','biliInspect','ytInspect','fbAutoGroup','fbHideSurvey','fbAds','igHideSurvey','igAds','thHideSurvey','thAds'];
const numbers = ['limit','interval','labelInterval'];
const hideFlags = ['hideTitle','hideLabel','hideTag'];
const fbFlags = ['fbTitle','fbLabel','fbTag','fbCustom','fbSame','fbAnd'];
const terms = ['extra','except','feedbackKeywords','feedbackExcept'];
let tab, cfg, ledger, status, view = 'panel', refreshTimer, toastTimer;
let site, revision=0, pendingAccount='';
const drafts = {};
const REPO_API = 'https://api.github.com/repos/weizaiqq/CleanLine_Social.AI.Blocker/releases/latest';
const REPO_TAGS_API = 'https://api.github.com/repos/weizaiqq/CleanLine_Social.AI.Blocker/tags?per_page=1';
const REPO_RELEASES = 'https://github.com/weizaiqq/CleanLine_Social.AI.Blocker/releases';
const UPDATE_KEY = 'updateCheck';
const UPDATE_TTL = 12 * 3600 * 1000;
const FAST_CACHE_KEY = 'ql_fast_v1';
function readFastCache() {
  try { return JSON.parse(localStorage.getItem(FAST_CACHE_KEY) || 'null'); } catch { return null; }
}
function writeFastCache(patch) {
  try {
    const prev = readFastCache() || {};
    localStorage.setItem(FAST_CACHE_KEY, JSON.stringify({ ...prev, ...patch }));
  } catch {}
}
const currentVersion = () => chrome.runtime.getManifest?.().version || '1.0.4';
function safeReleaseUrl(url) {
  try {
    const u = new URL(url);
    if (u.origin === 'https://github.com' && u.pathname.startsWith('/weizaiqq/CleanLine_Social.AI.Blocker')) return u.href;
  } catch {}
  return REPO_RELEASES;
}
function renderUpdate(info) {
  const cur = currentVersion();
  $('verText').textContent = 'v' + cur;
  if (info?.latest && Qing.compareVersions(info.latest, cur) > 0) {
    $('updateText').textContent = '發現新版本 v' + info.latest + '（目前 v' + cur + '）';
    $('updateLink').href = safeReleaseUrl(info.url);
    $('updateBar').hidden = false;
  } else {
    $('updateBar').hidden = true;
  }
}
async function checkUpdates(manual = false) {
  const cur = currentVersion();
  $('verText').textContent = 'v' + cur;
  const cached = (await local.get(UPDATE_KEY))[UPDATE_KEY];
  if (!manual && cached?.checkedAt && Date.now() - cached.checkedAt < UPDATE_TTL) {
    renderUpdate(cached);
    return;
  }
  if (cached) renderUpdate(cached);
  const btn = $('checkUpdate');
  if (manual) { btn.disabled = true; btn.textContent = '檢查中…'; }
  try {
    let latest = '', url = REPO_RELEASES;
    const res = await fetch(REPO_API, {
      credentials:'omit', cache:'no-store',
      headers:{Accept:'application/vnd.github+json'},
      signal:AbortSignal.timeout(8000)
    });
    if (res.ok) {
      const data = await res.json();
      latest = String(data?.tag_name || '').replace(/^v/i, '').trim();
      url = safeReleaseUrl(data?.html_url);
    } else if (res.status === 404) {
      const tRes = await fetch(REPO_TAGS_API, { credentials:'omit', cache:'no-store', signal:AbortSignal.timeout(8000) });
      if (tRes.ok) {
        const tags = await tRes.json();
        latest = String(tags?.[0]?.name || '').replace(/^v/i, '').trim();
      }
    }
    if (!latest) throw new Error('empty');
    const info = { latest, url, checkedAt: Date.now() };
    await local.set({ [UPDATE_KEY]: info });
    renderUpdate(info);
    if (manual) {
      if (Qing.compareVersions(latest, cur) > 0) notice('發現新版本 v' + latest + '，請點上方「前往下載」更新。');
      else notice('目前已是最新版本 (v' + cur + ')。');
    }
  } catch {
    if (manual) notice('無法連線至 GitHub 檢查更新，請稍後再試。');
    else Promise.resolve(local.set({ [UPDATE_KEY]: { ...(cached || {}), checkedAt: Date.now() - UPDATE_TTL + 3600000 } })).catch(() => {});
  } finally {
    if (manual) { btn.disabled = false; btn.textContent = '檢查更新'; }
  }
}
const xWords = s=>s.replaceAll('B 站','X').replaceAll('播放頁推薦','貼文下方推薦')
  .replaceAll('首頁推薦','為你推薦').replaceAll('標題','貼文文字').replaceAll('影片','貼文')
  .replaceAll('UP 主','作者').replaceAll('內容不感興趣','不感興趣')
  .replace('只送出貼文文字命中的貼文。單靠 AI 標註命中時不送出。','只回饋文字命中的貼文。只有 AI 標註時不送出。');
const fbWords = s=>s.replaceAll('B 站','Facebook').replaceAll('播放頁推薦','已追蹤與社團貼文')
  .replaceAll('首頁推薦','推薦貼文（未追蹤）').replaceAll('標題','貼文文字').replaceAll('影片','貼文')
  .replaceAll('UP 主','作者').replaceAll('內容不感興趣','沒興趣／隱藏貼文')
  .replace('只送出貼文文字命中的貼文。單靠 AI 標註命中時不送出。','只回饋文字命中的貼文。只有 AI 標註時不送出。');
const igWords = s=>s.replaceAll('B 站','Instagram').replaceAll('播放頁推薦','已追蹤貼文')
  .replaceAll('首頁推薦','推薦貼文／探索').replaceAll('標題','貼文文字').replaceAll('影片','貼文')
  .replaceAll('UP 主','帳號').replaceAll('內容不感興趣','沒興趣')
  .replace('只送出貼文文字命中的貼文。單靠 AI 標註命中時不送出。','只回饋文字命中的貼文。只有 AI 標註時不送出。');
const thWords = s=>s.replaceAll('B 站','Threads').replaceAll('播放頁推薦','追蹤中')
  .replaceAll('首頁推薦','為你推薦').replaceAll('標題','貼文文字').replaceAll('影片','貼文')
  .replaceAll('UP 主','帳號').replaceAll('內容不感興趣','不感興趣')
  .replace('只送出貼文文字命中的貼文。單靠 AI 標註命中時不送出。','只回饋文字命中的貼文。只有 AI 標註時不送出。');
const wording = s=>site==='x' ? xWords(s) : site==='fb' ? fbWords(s) : site==='ig' ? igWords(s) : site==='th' ? thWords(s) : site==='yt' ? s.replaceAll('B 站','YouTube').replaceAll('內容不感興趣','不感興趣').replaceAll('UP 主','頻道') : s;
const labels=[];
let labelsReady=false;
function ensureLabels() {
  if (labelsReady) return;
  labelsReady=true;
  for (const root of [$('panel'),$('advanced')]) {
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    while(walker.nextNode()) {
      const node=walker.currentNode;
      if (xWords(node.data)!==node.data) labels.push([node,node.data]);
    }
  }
}
function setPickerMenu(menuId, btnId, open) {
  $(menuId).hidden = !open;
  $(btnId).setAttribute('aria-expanded', String(open));
}
function closePickers() {
  setPickerMenu('modeMenu', 'modeBtn', false);
  setPickerMenu('fbModeMenu', 'fbModeBtn', false);
}
function setSite(value) {
  site=value;
  document.documentElement.dataset.site=site;
  closePickers();
  for (const btn of document.querySelectorAll('nav button')) btn.setAttribute('aria-pressed',String(btn.dataset.site===site));
  if (site!=='bili' || labelsReady) {
    ensureLabels();
    for (const [node,original] of labels) node.data=wording(original);
  }
  $('optTagRow').hidden=site!=='bili';
  $('fbOptTagRow').hidden=site!=='bili';
  $('labelFrequency').hidden=site==='x' || site==='fb' || site==='ig' || site==='th';
  $('biliInspectRow').hidden=site!=='bili';
  $('ytHint').hidden=site!=='yt';
  $('ytInspectRow').hidden=site!=='yt';
  $('batchRow').hidden=site==='bili' || site==='fb' || site==='ig' || site==='th';
  $('fbSurveyRow').hidden=site!=='fb';
  $('igRow').hidden=site!=='ig';
  $('thRow').hidden=site!=='th';
  $('resetSources').hidden=site!=='fb' && site!=='ig' && site!=='th';
  $('previewHint').textContent='顯示前 100 筆。「保留」會解除隱藏並停止後續回饋。'+(site!=='bili'?'如需復原已送出的回饋，請使用 '+(site==='yt'?'YouTube':site==='fb'?'Facebook':site==='ig'?'Instagram':site==='th'?'Threads':'X')+' 當下顯示的復原按鈕。':'已送出項目可到記錄中撤銷。');
  $('notice').hidden=true;
}
function readTerms() {
  return {builtIn:$('builtIn').checked,...Object.fromEntries(terms.map(name=>[name,$(name).value]))};
}
const ask = (message, timeoutMs = 900) => {
  if (!tab?.id) return Promise.resolve(null);
  return new Promise(resolve => {
    let done = false;
    const finish = val => { if (done) return; done = true; clearTimeout(t); resolve(val); };
    const t = setTimeout(() => finish(null), timeoutMs);
    Promise.resolve(chrome.tabs.sendMessage(tab.id, message, {frameId:0})).then(finish, () => finish(null));
  });
};
function notice(text) {
  clearTimeout(toastTimer);
  $('notice').textContent = text;
  $('notice').hidden = false;
  toastTimer = setTimeout(() => $('notice').hidden = true,4500);
}
function render() {
  const x=site==='x', yt=site==='yt', fb=site==='fb', ig=site==='ig', th=site==='th';
  const today = ledger.day === Qing.day() ? ledger : {};
  const spent = today.count || 0;
  const account = status?.account;
  const running = cfg.account && cfg.account === account;
  for (const name of toggles) $(name).checked = cfg[name];
  $('silentBatch').checked = yt ? Boolean(cfg.ytBatch) : x ? Boolean(cfg.xBatch) : false;
  $('master').textContent = cfg.enabled ? '過濾中' : '已暫停';
  $('auto').checked = Boolean(cfg.account);
  $('hideTitle').checked = Boolean(cfg.hideTitle);
  $('hideLabel').checked = Boolean(cfg.hideLabel);
  $('hideTag').checked = site === 'bili' && Boolean(cfg.hideTag);
  const titleLabel = site === 'bili' || site === 'yt' ? '標題' : '貼文文字';
  const picked = [];
  if (cfg.hideTitle) picked.push(titleLabel);
  if (cfg.hideLabel) picked.push('AI 標註');
  if (site === 'bili' && cfg.hideTag) picked.push('標籤話題');
  $('modeSummary').textContent = !picked.length ? '未選擇' : picked.length === 1 ? '只看' + picked[0] : picked.join('、');

  $('fbTitle').checked = Boolean(cfg.fbSame ? cfg.hideTitle : cfg.fbTitle);
  $('fbLabel').checked = Boolean(cfg.fbSame ? cfg.hideLabel : cfg.fbLabel);
  $('fbTag').checked = site === 'bili' && Boolean(cfg.fbSame ? cfg.hideTag : cfg.fbTag);
  $('fbCustom').checked = !cfg.fbSame && Boolean(cfg.fbCustom);
  $('fbSame').checked = Boolean(cfg.fbSame);
  $('fbAnd').checked = Boolean(cfg.fbAnd);
  const fbPicked = [];
  if (cfg.fbTitle) fbPicked.push(titleLabel);
  if (cfg.fbLabel) fbPicked.push('AI 標註');
  if (site === 'bili' && cfg.fbTag) fbPicked.push('標籤話題');
  if (cfg.fbCustom) fbPicked.push('自訂關鍵字');
  if (cfg.fbSame) {
    $('fbModeSummary').textContent = '跟隨本機隱藏';
  } else if (cfg.fbAnd) {
    const left = fbPicked.filter(x => x !== 'AI 標註');
    $('fbModeSummary').textContent = (left.length ? left.join('／') : titleLabel) + '＋AI 標註';
  } else if (!fbPicked.length) {
    $('fbModeSummary').textContent = '未選擇';
  } else if (fbPicked.length === 1) {
    $('fbModeSummary').textContent = '只回饋' + fbPicked[0];
  } else {
    const short = fbPicked.map(s => fbPicked.length >= 4 ? (s === '標籤話題' ? '標籤' : s === '自訂關鍵字' ? '自訂' : s === 'AI 標註' ? '標註' : s) : s);
    $('fbModeSummary').textContent = short.join('、');
  }

  for (const name of numbers) {
    if (name !== 'limit' || document.activeElement !== $('limit')) $(name).value = String(cfg[name]);
  }
  const restricted = cfg.onlyHidden || cfg.fbSame;
  const available = (cfg.feedbackHome && (!restricted || cfg.home)) || (cfg.feedbackPlay && (!restricted || cfg.play));
  const hasCustomKw = Boolean(cfg.feedbackKeywords.trim());
  let expText = '';
  if (cfg.fbSame) {
    expText = '回饋條件會隨本機隱藏條件變更。';
  } else if (cfg.fbAnd) {
    expText = '須同時命中勾選來源與 B 站 AI 標註才會送出。';
  } else if (!fbPicked.length) {
    expText = '目前停送。請至少勾選一項回饋條件。';
  } else if (fbPicked.length === 1 && cfg.fbCustom) {
    expText = hasCustomKw ? '只送出命中自訂回饋關鍵字的影片。' : '目前停送。請至進階設定填寫自訂回饋關鍵字。';
  } else {
    const desc = fbPicked.filter(x => x !== '自訂關鍵字' || hasCustomKw);
    expText = desc.length ? '符合「' + desc.join('／') + '」任一項即送出回饋。' : '目前停送。請至進階設定填寫自訂回饋關鍵字。';
  }
  $('explain').textContent = !available ? '目前無可回饋的頁面，請檢查進階設定的回饋範圍。' :
    wording(expText + (restricted ? '' : ' 未隱藏的影片也可能送出。'));
  $('scopeNote').textContent = cfg.onlyHidden ? '須同時符合隱藏條件與回饋條件。' :
    cfg.fbSame ? '「跟隨本機隱藏」仍只會回饋已隱藏的影片。' :
    '回饋將獨立運作，畫面上仍顯示的影片也可能送出。全域例外與保留名單仍有效。';
  $('scopeNote').classList.toggle('warn', !restricted);
  $('scopeNote').textContent=wording($('scopeNote').textContent);
  const info = status?.labels;
  const reads = cfg.hideLabel || cfg.hideTag || (running && (cfg.fbLabel || cfg.fbTag || (cfg.fbCustom && hasCustomKw)));
  $('labelStatus').textContent = x ? '只讀取貼文文字及頁面顯示的 AI 標註，略過一般回覆。' :
    !reads ? '勾選 AI 標註或標籤話題時，會自動查驗畫面附近推薦影片。' :
    !cfg.biliInspect ? '已關閉背景查驗（僅檢查卡片文字與既有快取）。' :
    info?.blocked ? '暫停查詢 5 分鐘，查不到資料的影片不會被誤隱藏。' :
    '自動查驗附近推薦影片（唯讀、不寫觀看紀錄）。' +
    (info?.total ? '已查 ' + info.checked + '/' + info.total + ' 部，AI 標註 ' + (info.hits || 0) + ' 部' +
      (cfg.hideTag ? '、標籤話題 ' + (info.tagHits || 0) + ' 部' : '') +
      (info.unknown ? '，無法確認 ' + info.unknown + ' 部。' : '。') : '');
  $('count').textContent = status?.page ? status.count : '—';
  const diag = status?.diagnostics;
  if(yt) {
    const inspectText = !cfg.ytInspect || !cfg.hideLabel ? '' :
      info?.blocked ? ' · 標註查驗暫停 5 分鐘' :
      info?.total ? ' · 已查 ' + info.checked + '/' + info.total + (info.unknown ? '（不明 ' + info.unknown + '）' : '') : '';
    $('labelStatus').textContent=!cfg.enabled?'本機過濾已暫停。': !status?.page?'請開啟 YouTube 首頁或播放頁。':
      !cfg[status.page]?'此頁面未啟用本機隱藏。':
      '掃描 '+(diag?.cards||0)+' 張 · 讀取 '+(diag?.read||0)+' 部 · Shorts '+(diag?.shorts||0)+' 部 · AI 標註 '+(diag?.marks||0)+' 部'+inspectText;
  }
  if(fb) {
    $('labelStatus').textContent=!cfg.enabled?'本機過濾已暫停。': !status?.page?'請開啟 Facebook 動態消息首頁。':
      !(cfg.home || cfg.play)?'此頁面未啟用本機隱藏。':
      '掃描 '+(diag?.cards||0)+' 則 · 讀取 '+(diag?.read||0)+' 則 · 推薦 '+(diag?.recommended||0)+' 則 · AI 標註 '+(diag?.marks||0)+' 則'+(diag?.preloaded?' · 預抓 '+diag.preloaded+' 則':'');
  }
  if(ig) {
    $('labelStatus').textContent=!cfg.enabled?'本機過濾已暫停。': !status?.page?'請開啟 Instagram 首頁或探索頁。':
      !(cfg.home || cfg.play)?'此頁面未啟用本機隱藏。':
      '掃描 '+(diag?.cards||0)+' 則 · 讀取 '+(diag?.read||0)+' 則 · 推薦 '+(diag?.recommended||0)+' 則 · AI 標註 '+(diag?.marks||0)+' 則'+(diag?.preloaded?' · 預抓 '+diag.preloaded+' 則':'');
  }
  if(th) {
    $('labelStatus').textContent=!cfg.enabled?'本機過濾已暫停。': !status?.page?'請開啟 Threads「為你推薦」或「追蹤中」分頁。':
      !cfg[status.page]?'此頁面未啟用本機隱藏。':
      '掃描 '+(diag?.cards||0)+' 則 · 讀取 '+(diag?.read||0)+' 則 · AI 標註 '+(diag?.marks||0)+' 則'+(diag?.preloaded?' · 預抓 '+diag.preloaded+' 則':'');
  }
  if(x && diag) {
    if(diag.feed==='other') $('labelStatus').textContent='目前不是「為你推薦」，已略過此時間軸。';
    else if(['unknown','missing'].includes(diag.feed)) $('labelStatus').textContent='無法辨識「為你推薦」 · 分頁 '+diag.tabs+' · '+(diag.weights?.join('/')||'沒有符合的標籤');
    else if(cfg.enabled && status.page && cfg[status.page]) $('labelStatus').textContent=
      '本頁掃描 '+diag.cards+' 則 · 文字 '+diag.read+' 則 · AI 標註 '+diag.marks+' 則' +
      (diag.apiHits ? ' · API '+diag.apiHits+' / 預抓 '+diag.preloaded+' / Token '+(diag.tokens||0) : '');
  }
  $('waiting').textContent = status?.page && running && cfg.enabled ? status.waiting : '—';
  $('success').textContent = today.success || 0;
  $('resetAllow').textContent = '清空保留名單 (' + cfg.allow.length + ')';
  $('resetAllow').disabled = !cfg.allow.length;
  const blockedCount = (cfg.blockedSources || []).length;
  $('resetSources').textContent = (ig || th ? '清空屏蔽帳號 (' : '清空屏蔽社團 (') + blockedCount + ')';
  $('resetSources').disabled = !blockedCount;
  $('footer').textContent = !status ? wording('可先設定，請在 B 站分頁查看命中與啟用回饋') :
    !status.page ? (x?'請前往 X「為你推薦」或貼文詳情頁':fb?'請前往 Facebook 動態消息首頁':ig?'請前往 Instagram 首頁或探索頁':th?'請前往 Threads「為你推薦」或「追蹤中」':wording('請前往 B 站首頁或一般影片播放頁')) :
    (fb ? '動態消息' : ig ? 'Instagram' : wording(status.page === 'home' ? '首頁推薦' : '播放頁推薦')) + '  ·  ' + (account ? (yt?'已辨識頻道':'已登入') : yt?'未辨識頻道':'未登入') + '  ·  間隔 ' + cfg.interval + ' 秒  ·  今日 ' + spent + ' / ' + cfg.limit;
  $('flush').hidden = true;
  $('resume').hidden = !(ledger.pause && running);
  $('state').classList.toggle('warn', Boolean(cfg.account && (ledger.pause || !running)));
  $('state').textContent = !cfg.account ? (yt?'僅本機隱藏。自動回饋會影響推薦，並受 YouTube 條款限制。':x?'預設僅本機隱藏。自動操作 X 網頁有停權風險。':fb?'預設僅本機隱藏。開啟後預設只對未追蹤的推薦貼文送出「沒興趣」。':ig?'預設僅本機隱藏。開啟後預設只對未追蹤的推薦貼文送出「沒興趣」。':th?'預設僅本機隱藏。開啟後預設只對「為你推薦」串文送出「不感興趣」。':'目前只在本機隱藏。開啟後會影響登入帳號的推薦，不會封鎖 UP 主。') :
    !cfg.enabled ? '已暫停過濾和自動回饋。' :
    !status ? wording('已啟用。請在 B 站分頁查看目前狀態。') :
    !running ? wording('已暫停，請回到啟用時的 B 站帳號，或關閉後用新帳號開啟。') :
    ledger.pause ? '回饋暫停 · ' + ledger.pause + '。確認問題排除後再恢復。' :
    spent >= cfg.limit ? '今日額度已用完，明天自動恢復。本機仍可隱藏。' :
    yt ? (cfg.ytBatch ? '靜默批次模式：快速連滑時背景一次送出最多 10 筆，缺 token 時自動改點選單。' : '停捲後自動連發操作影片選單，沒有明確確認時會暫停。') :
    x ? (cfg.xBatch ? '靜默批次模式：滑過後背景靜默送出（含已捲過的貼文），缺 token 時自動改點選單。X 禁止網頁自動化，仍有停權風險。' : '停捲後自動操作貼文選單。X 禁止網頁自動化，有停權風險。') :
    fb ? '停捲後自動操作貼文選單「沒興趣／隱藏貼文」，預設略過已追蹤與社團貼文。' :
    ig ? '停捲後自動操作貼文選單「沒興趣」，預設略過已追蹤帳號貼文與一般廣告。' :
    th ? '停捲後自動操作串文選單「不感興趣」，預設略過「追蹤中」與一般廣告。' :
    '停捲後透過 B 站首頁原生選單送出「内容不感兴趣」。今日已用 ' + spent + ' / ' + cfg.limit + ' 筆。';
  if(yt && status?.page && !account) $('state').textContent='目前僅本機隱藏。若要啟用回饋，請先登入並開啟右上角的 YouTube 帳戶選單，讓清流辨識頻道。';
  if(yt && diag?.changed) $('state').textContent='頻道資訊已變更，自動回饋已暫停。請重新整理 YouTube，再開啟帳戶選單確認頻道。';
  if (view === 'panel' || view === 'advanced') return;
  const history = view === 'history';
  const container = $(history ? 'logs' : 'matches');
  container.replaceChildren();
  $('usage').textContent = '今日已用 ' + spent + ' / ' + cfg.limit + ' 筆。' + (yt?'依 YouTube 確認訊息判斷。復原請使用網站當下提供的按鈕。':x?'成功依 X 顯示的確認訊息判斷。復原僅限 X 當下提供的按鈕。':fb?'依 Facebook 確認訊息判斷。復原請使用 Facebook 當下提供的按鈕。':ig?'依 Instagram 確認訊息判斷。復原請使用 Instagram 當下提供的按鈕。':th?'依 Threads 確認訊息判斷。復原請使用 Threads 當下提供的按鈕。':'顯示目前帳號最近的記錄。撤銷成功會同時保留該影片。');
  const rows = history ? (ledger.list || []).filter(row => row.key.startsWith(account+'/')) : status?.items || [];
  if (!rows.length) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = history ? account ? '還沒有回饋記錄' : wording('請在已登入的 B 站分頁開啟') : '本頁沒有命中的推薦';
    container.append(p);
  }
  for (const row of rows) {
    const entry = document.createElement('div'), block = document.createElement('div');
    const name = document.createElement('div'), meta = document.createElement('div');
    entry.className = 'entry'; name.className = 'name'; meta.className = 'meta';
    name.textContent = name.title = row.displayTitle || row.title || '媒體貼文（無文字）';
    if (history) {
      const doneLabel = site === 'bili' && row.method === 'native' ? '回饋成功（原生）' :
        site === 'bili' && row.method === 'api' ? '回饋成功（備援）' : '回饋成功';
      const state = {done:doneLabel,undone:'已撤銷',unknown:'失敗或結果不明',pending:Date.now()-row.time>20000?'結果不明':'送出中'};
      meta.textContent = [row.page === 'home' ? (fb||ig?'推薦貼文':th?'為你推薦':'首頁') : x?'貼文頁':fb||ig?'已追蹤貼文':th?'追蹤中':'播放頁',new Date(row.time).toLocaleDateString('zh-TW'),state[row.state],row.feedback || row.reason].filter(Boolean).join(' · ');
    } else {
      const seen = ledger.seen?.[account+'/'+row.id] > Date.now()-30*86400000;
      const action = seen ? '已處理' : row.canSend===false ? '無可用選項' : !row.feedback || (!yt && !fb && !ig && !th && !row.mid) || !running ? '不送出' :
        ledger.pause || spent >= cfg.limit ? '回饋暫停' : '待回饋「' + row.feedback + '」';
      meta.textContent = (row.reason ? '隱藏「' + row.reason + '」' : '保持顯示') + ' · ' + action;
    }
    block.append(name,meta);
    entry.append(block);
    if (!history || (site==='bili' && row.state === 'done')) {
      const btnWrap = document.createElement('div');
      btnWrap.className = 'entry-actions';
      if (!history && (fb || ig || th) && row.sourceKey && !row.autoGroupBlocked && !(cfg.blockedSources || []).includes(row.sourceKey)) {
        const blockBtn = document.createElement('button');
        blockBtn.textContent = (ig || th) ? '屏蔽帳號' : row.isGroup ? '屏蔽社團' : '屏蔽來源';
        blockBtn.onclick = async () => {
          blockBtn.disabled = true;
          await update({blockedSources:[...new Set([...(cfg.blockedSources || []), row.sourceKey])]});
          notice(((ig || th) ? '已屏蔽帳號：@' : row.isGroup ? '已屏蔽整個社團：' : '已屏蔽來源：') + (row.author || row.sourceKey));
        };
        btnWrap.append(blockBtn);
      }
      const btn = document.createElement('button');
      btn.textContent = history ? '撤銷' : '保留';
      btn.onclick = async () => {
        btn.disabled = true;
        if (history) {
          const res = await ask({type:'cancel',id:row.id});
          if (site!=='bili') return;
          if (!res?.ok) {
            notice(res?.error || '請稍後再試');
            btn.disabled = false; return;
          }
        }
        await update({allow:[...new Set([...cfg.allow,row.id])]});
        notice(history ? '已撤銷回饋並保留影片' : '已加入保留名單');
      };
      btnWrap.append(btn);
      entry.append(btnWrap);
    }
    container.append(entry);
  }
}
let userPickedSite = false;
function applyStorage(data, loadFields=false) {
  const [key, log] = Qing.keys(site);
  cfg = Qing.configFor(site, data[key]);
  ledger = data[log] || {};
  if (loadFields) {
    const form = drafts[site] || cfg;
    $('builtIn').checked = form.builtIn;
    for (const name of terms) $(name).value = form[name];
  }
}
async function refresh(loadFields=false, preloadedPage=undefined) {
  const version=++revision;
  const [key,log]=Qing.keys(site);
  const pagePromise = preloadedPage !== undefined ? Promise.resolve(preloadedPage) : ask({type:'status'});
  const [data, page] = await Promise.all([local.get([key,log]), pagePromise]);
  if(version!==revision) return;
  applyStorage(data, loadFields);
  status = page?.site===site?page:null;
  render();
}
async function update(patch) {
  const target=site;
  ++revision;
  cfg = Qing.configFor(site, {...cfg, ...patch});
  const [key] = Qing.keys(site);
  writeFastCache({ lastSite: site, [key]: cfg });
  await local.set({[key]:cfg});
  if(site===target) await refresh();
}
async function init() {
  // Bind all controls immediately so the popup is interactive on frame 1.
  for (const btn of document.querySelectorAll('nav button')) btn.onclick=async()=>{
    if (btn.dataset.site===site) return;
    userPickedSite = true;
    drafts[site]=readTerms();
    clearTimeout(refreshTimer);
    $('rules').open=false;
    setSite(btn.dataset.site);
    await refresh(true);
  };
  for (const name of toggles) $(name).onchange = () => update({[name]:$(name).checked});
  $('silentBatch').onchange = () => update(site==='yt' ? {ytBatch:$('silentBatch').checked} : site==='x' ? {xBatch:$('silentBatch').checked} : {});
  for (const name of numbers) $(name).onchange = () => update({[name]:Number($(name).value)});
  $('limit').onchange = () => {
    if (!$('limit').checkValidity()) {
      $('limit').value = cfg.limit;
      return notice('每日上限請填 1 到 500 的整數，已保留原設定。');
    }
    update({limit:$('limit').valueAsNumber});
  };
  $('limit').onkeydown = event => { if (event.key === 'Enter') $('limit').blur(); };
  $('modeBtn').onclick = () => {
    const next = $('modeMenu').hidden;
    setPickerMenu('fbModeMenu', 'fbModeBtn', false);
    setPickerMenu('modeMenu', 'modeBtn', next);
  };
  $('fbModeBtn').onclick = () => {
    const next = $('fbModeMenu').hidden;
    setPickerMenu('modeMenu', 'modeBtn', false);
    setPickerMenu('fbModeMenu', 'fbModeBtn', next);
  };
  for (const name of hideFlags) {
    $(name).onchange = () => {
      const hideTitle = $('hideTitle').checked;
      const hideLabel = $('hideLabel').checked;
      const hideTag = site === 'bili' ? $('hideTag').checked : false;
      const mode = hideTitle && hideLabel ? 'both' : hideTitle ? 'title' : hideLabel ? 'label' : 'none';
      const patch = { hideTitle, hideLabel, hideTag, mode };
      if (cfg.fbSame) Object.assign(patch, { fbTitle: hideTitle, fbLabel: hideLabel, fbTag: hideTag, fbSame: true });
      update(patch);
    };
  }
  for (const name of fbFlags) {
    $(name).onchange = () => {
      let fbTitle = $('fbTitle').checked;
      let fbLabel = $('fbLabel').checked;
      let fbTag = site === 'bili' ? $('fbTag').checked : false;
      let fbCustom = $('fbCustom').checked;
      let fbSame = $('fbSame').checked;
      let fbAnd = $('fbAnd').checked;
      if (name === 'fbSame' && fbSame) {
        fbTitle = Boolean(cfg.hideTitle);
        fbLabel = Boolean(cfg.hideLabel);
        fbTag = site === 'bili' && Boolean(cfg.hideTag);
        fbCustom = false;
        fbAnd = false;
      } else if (name === 'fbAnd' && fbAnd) {
        fbSame = false;
        fbLabel = true;
        if (!fbTitle && !fbTag && !fbCustom) fbTitle = true;
      } else if (name !== 'fbSame') {
        fbSame = false;
        if (!fbLabel) fbAnd = false;
      }
      update({ fbTitle, fbLabel, fbTag, fbCustom, fbSame, fbAnd });
    };
  }
  document.addEventListener('click', ev => {
    if (!$('modeMenu').hidden && !$('modePicker').contains(ev.target)) setPickerMenu('modeMenu', 'modeBtn', false);
    if (!$('fbModeMenu').hidden && !$('fbModePicker').contains(ev.target)) setPickerMenu('fbModeMenu', 'fbModeBtn', false);
  });
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape') closePickers();
  });
  $('rules').ontoggle = () => {
    if ($('rules').open) $('rules').scrollIntoView({block:'start'});
  };
  $('auto').onchange = async () => {
    if (!$('auto').checked) return update({account:'',xConsent:false,ytConsent:false,fbConsent:false,igConsent:false,thConsent:false});
    const target=site;
    const current = await ask({type:'status', rescan:true}, 1500);
    if (site!==target) return;
    if (!current?.account || !current.page || current.site!==site) {
      $('auto').checked = false;
      return notice(site==='yt'?'請在 YouTube 首頁或播放頁登入，點開帳戶選單以辨識頻道。':site==='x'?'請先登入 X，並在「為你推薦」或貼文頁開啟。':site==='fb'?'請先登入 Facebook，並在動態消息首頁開啟。':site==='ig'?'請先登入 Instagram，並在首頁開啟。':site==='th'?'請先登入 Threads，並在「為你推薦」或「追蹤中」分頁開啟。':'請先登入 B 站，並在首頁或影片播放頁開啟。');
    }
    if(site!=='bili') {
      $('auto').checked=false;
      pendingAccount=current.account;
      return $(site==='yt'?'ytRisk':site==='fb'?'fbRisk':site==='ig'?'igRisk':site==='th'?'thRisk':'risk').showModal();
    }
    await update({account:current.account});
  };
  $('ytRefuse').onclick=()=>$('ytRisk').close();
  $('ytAccept').onclick=async()=>{
    const current=await ask({type:'status', rescan:true}, 1500);
    $('ytRisk').close();
    if(site!=='yt' || current?.site!=='yt' || !current.page || !pendingAccount || current.account!==pendingAccount)
      return notice('頁面或頻道已變更，請重新啟用。');
    await update({account:pendingAccount,ytConsent:true});
  };
  $('fbRefuse').onclick=()=>$('fbRisk').close();
  $('fbAccept').onclick=async()=>{
    const current=await ask({type:'status', rescan:true}, 1500);
    $('fbRisk').close();
    if(site!=='fb' || current?.site!=='fb' || !current.page || !pendingAccount || current.account!==pendingAccount)
      return notice('頁面或帳號已變更，請重新啟用。');
    await update({account:pendingAccount,fbConsent:true});
  };
  $('igRefuse').onclick=()=>$('igRisk').close();
  $('igAccept').onclick=async()=>{
    const current=await ask({type:'status', rescan:true}, 1500);
    $('igRisk').close();
    if(site!=='ig' || current?.site!=='ig' || !current.page || !pendingAccount || current.account!==pendingAccount)
      return notice('頁面或帳號已變更，請重新啟用。');
    await update({account:pendingAccount,igConsent:true});
  };
  $('thRefuse').onclick=()=>$('thRisk').close();
  $('thAccept').onclick=async()=>{
    const current=await ask({type:'status', rescan:true}, 1500);
    $('thRisk').close();
    if(site!=='th' || current?.site!=='th' || !current.page || !pendingAccount || current.account!==pendingAccount)
      return notice('頁面或帳號已變更，請重新啟用。');
    await update({account:pendingAccount,thConsent:true});
  };
  $('refuse').onclick=()=>$('risk').close();
  $('accept').onclick=async()=>{
    const current=await ask({type:'status', rescan:true}, 1500);
    $('risk').close();
    if(site!=='x' || current?.site!=='x' || !current.page || current.account!==pendingAccount)
      return notice('頁面或帳號已變更，請重新啟用。');
    await update({account:pendingAccount,xConsent:true});
  };
  $('flush').onclick = async () => {
    const res = await ask({type:'flush'});
    if (!res?.ok) return notice('目前沒有可立即送出的項目。');
    if (res.batch) {
      notice('已送出靜默批次回饋（待處理 ' + res.count + ' 筆）');
      setTimeout(refresh, 900);
    } else {
      window.close();
    }
  };
  $('resume').onclick = async () => {
    if (!await chrome.runtime.sendMessage({type:'resume',site})) notice('恢復失敗');
    await refresh();
  };
  $('save').onclick = async () => {
    await update(readTerms());
    $('rules').open = false;
    notice('規則已儲存');
  };
  $('resetAllow').onclick = () => update({allow:[]});
  $('resetSources').onclick = () => update({blockedSources:[]});
  $('checkUpdate').onclick = () => checkUpdates(true);
  for (const btn of document.querySelectorAll('[data-view]')) {
    btn.onclick = () => {
      view = btn.dataset.view;
      for (const b of document.querySelectorAll('[data-view]')) {
        b.classList.toggle('selected',b === btn);
        $(b.dataset.view).hidden = b !== btn;
      }
      refresh();
    };
  }
  chrome.storage.onChanged.addListener(changes => {
    if(!Qing.keys(site).some(key=>changes[key])) return;
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refresh,180);
  });
  setInterval(() => {
    if ((site === 'bili' || site === 'yt') && status?.labels && !status.labels.blocked &&
        (status.labels.checked + status.labels.unknown) < status.labels.total) refresh();
  }, 1200);

  // 1. Synchronous 0ms first paint from popup localStorage mirror.
  const fast = readFastCache();
  const initialSite = ['bili','x','yt','fb','ig','th'].includes(fast?.lastSite) ? fast.lastSite : 'bili';
  setSite(initialSite);
  applyStorage(fast || {}, true);
  render();
  renderUpdate(fast?.[UPDATE_KEY]);

  // 2. Run tab status IPC and lean chrome.storage.local read in parallel.
  const tabStatusPromise = Promise.resolve(chrome.tabs.query({active:true,currentWindow:true}))
    .then(async r => {
      tab = r?.[0];
      return ask({type:'status'}, 500);
    }, () => null);

  const [initKey, initLog] = Qing.keys(initialSite);
  const savedPromise = Promise.resolve(local.get(['lastSite', initKey, initLog, UPDATE_KEY]))
    .then(d => d || {}, () => ({}));

  const current = await tabStatusPromise;
  if (current?.site && ['bili','x','yt','fb','ig','th'].includes(current.site)) {
    writeFastCache({ lastSite: current.site });
    if (!userPickedSite) {
      if (current.site !== site) {
        setSite(current.site);
        applyStorage(fast || {}, true);
      }
      status = current;
      render();
    } else if (current.site === site) {
      status = current;
      render();
    }
  }

  const saved = await savedPromise;
  let activeData = saved;
  const [curKey, curLog] = Qing.keys(site);
  if (curKey !== initKey) {
    const extra = await local.get([curKey, curLog]);
    activeData = { ...saved, ...extra };
  }
  applyStorage(activeData, true);
  render();
  renderUpdate(saved[UPDATE_KEY]);
  writeFastCache({ lastSite: current?.site || site, [curKey]: activeData[curKey], [curLog]: activeData[curLog], [UPDATE_KEY]: saved[UPDATE_KEY] });
  if (current?.site && current.site !== saved.lastSite) Promise.resolve(local.set({lastSite: current.site})).catch(() => {});

  // Run passive update check after popup is settled so network never delays popup appearance.
  setTimeout(() => checkUpdates(false), 500);
}
init();
