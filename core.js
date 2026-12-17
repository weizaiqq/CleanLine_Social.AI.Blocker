'use strict';
const Qing = (() => {
  const defaults = {
    enabled: true, home: true, play: true, builtIn: true, extra: '', except: '',
    account: '', limit: 100, allow: [], mode: 'title',
    hideTitle: true, hideLabel: false, hideTag: false,
    feedbackMode: 'title', fbTitle: true, fbLabel: false, fbTag: false, fbCustom: true, fbSame: false, fbAnd: false,
    onlyHidden: true, feedbackHome: true, feedbackPlay: true,
    feedbackExcept: '', feedbackKeywords: '', interval: 8, labelInterval: 2,
    ytInspect: true, biliInspect: true, ytBatch: false, xBatch: false, fbAutoGroup: true, fbHideSurvey: true, fbAds: true,
    igHideSurvey: true, igAds: true, thHideSurvey: true, thAds: true, blockedSources: []
  };
  function settings(value) {
    const cfg = {...defaults,...value};
    for (const [name,values] of Object.entries({
      interval:[1,2,3,5,8,15,30,60,120], labelInterval:[0.5,1,2,5,10,20]
    })) if (!values.includes(cfg[name])) cfg[name] = defaults[name];
    cfg.limit = Number.isInteger(cfg.limit) ? Math.max(1,Math.min(500,cfg.limit)) : 1;
    const hasHideFlags = Boolean(value && (typeof value.hideTitle === 'boolean' || typeof value.hideLabel === 'boolean'));
    if (hasHideFlags) {
      cfg.hideTitle = typeof value.hideTitle === 'boolean' ? value.hideTitle : (cfg.mode !== 'label' && cfg.mode !== 'none');
      cfg.hideLabel = typeof value.hideLabel === 'boolean' ? value.hideLabel : (cfg.mode !== 'title' && cfg.mode !== 'none');
      cfg.mode = cfg.hideTitle && cfg.hideLabel ? 'both' : cfg.hideTitle ? 'title' : cfg.hideLabel ? 'label' : 'none';
    } else {
      cfg.hideTitle = cfg.mode !== 'label' && cfg.mode !== 'none';
      cfg.hideLabel = cfg.mode !== 'title' && cfg.mode !== 'none';
    }
    cfg.hideTag = cfg.site === 'bili' ? (typeof value?.hideTag === 'boolean' ? value.hideTag : true) : false;
    const hasFbFlags = Boolean(value && ['fbTitle','fbLabel','fbTag','fbCustom','fbSame','fbAnd'].some(k => typeof value[k] === 'boolean'));
    if (hasFbFlags) {
      cfg.fbSame = value.fbSame === true;
      cfg.fbAnd = !cfg.fbSame && value.fbAnd === true;
      cfg.fbTitle = cfg.fbSame ? cfg.hideTitle : (typeof value.fbTitle === 'boolean' ? value.fbTitle : !['label','custom'].includes(cfg.feedbackMode));
      cfg.fbLabel = cfg.fbSame ? cfg.hideLabel : (typeof value.fbLabel === 'boolean' ? value.fbLabel : ['label','both','and'].includes(cfg.feedbackMode));
      cfg.fbTag = cfg.site === 'bili' && (cfg.fbSame ? cfg.hideTag : (typeof value.fbTag === 'boolean' ? value.fbTag : ['both','and'].includes(cfg.feedbackMode)));
      cfg.fbCustom = !cfg.fbSame && (typeof value.fbCustom === 'boolean' ? value.fbCustom : true);
      if (cfg.fbAnd && !cfg.fbLabel) cfg.fbAnd = false;
      if (cfg.fbSame) cfg.feedbackMode = 'same';
      else if (cfg.fbAnd) cfg.feedbackMode = 'and';
      else if (cfg.fbCustom && !cfg.fbTitle && !cfg.fbLabel && !cfg.fbTag) cfg.feedbackMode = 'custom';
      else if (cfg.fbTitle && cfg.fbLabel && (cfg.site !== 'bili' || cfg.fbTag)) cfg.feedbackMode = 'both';
      else if (cfg.fbLabel && !cfg.fbTitle && !cfg.fbTag) cfg.feedbackMode = 'label';
      else if (cfg.fbTitle && !cfg.fbLabel && !cfg.fbTag) cfg.feedbackMode = 'title';
      else cfg.feedbackMode = 'flags';
    } else {
      const fm = cfg.feedbackMode;
      cfg.fbSame = fm === 'same';
      cfg.fbAnd = fm === 'and';
      cfg.fbCustom = fm !== 'same';
      cfg.fbTitle = ['title','titleMode','both','and'].includes(fm) || (fm === 'same' && cfg.hideTitle);
      cfg.fbLabel = ['label','both','and'].includes(fm) || (fm === 'same' && cfg.hideLabel);
      cfg.fbTag = cfg.site === 'bili' && (['both','and'].includes(fm) || (fm === 'same' && cfg.hideTag));
    }
    cfg.ytInspect = cfg.ytInspect !== false;
    cfg.biliInspect = cfg.biliInspect !== false;
    cfg.ytBatch = cfg.ytBatch === true;
    cfg.xBatch = cfg.xBatch === true;
    cfg.fbAutoGroup = cfg.fbAutoGroup !== false;
    cfg.fbHideSurvey = cfg.fbHideSurvey !== false;
    cfg.fbAds = cfg.fbAds !== false;
    cfg.igHideSurvey = cfg.igHideSurvey !== false;
    cfg.igAds = cfg.igAds !== false;
    cfg.thHideSurvey = cfg.thHideSurvey !== false;
    cfg.thAds = cfg.thAds !== false;
    cfg.blockedSources = Array.isArray(cfg.blockedSources) ? cfg.blockedSources.filter(s => typeof s === 'string' && s) : [];
    return cfg;
  }
  const keys = site => site === 'th' ? ['thConfig','thLedger'] : site === 'ig' ? ['igConfig','igLedger'] : site === 'fb' ? ['fbConfig','fbLedger'] : site === 'yt' ? ['ytConfig','ytLedger'] : site === 'x' ? ['xConfig','xLedger'] : ['config','ledger'];
  function configFor(site,value) {
    const preset = (site === 'fb' || site === 'ig' || site === 'th') ? {mode:'both',interval:8,limit:15,feedbackPlay:false} :
      (site === 'x' || site === 'yt') ? {mode:'both',interval:30,limit:10} : {mode:'both',feedbackMode:'both',labelInterval:0.5,feedbackPlay:false,hideTag:true};
    return settings({...preset,...value,site});
  }
  const day = () => new Date().toLocaleDateString('sv-SE');
  const cleanCase = text => (text || '').normalize('NFKC')
    .replace(/[\u200b-\u200f\ufeff]/g, '').replace(/\s+/g, ' ').trim();
  const normalize = text => cleanCase(text).toLowerCase();
  const split = str => str.split(/[\n,，、]+/).map(normalize).filter(Boolean);
  // Latin boundaries keep words like "rain", "Minecraft" and "Thailand" out.
  const builtIn = [
    /(?<![a-z])(?:ai(?:gc|[- ]?(?:art|cover|tools?|agents?|song|video|music|generated|powered|driven|assisted|based|made|created))|genai|openai|chat[ -]?gpt|gpt(?:[- ]?\d+(?:\.\d+)?[a-z]?)?|claude(?:[ -]?(?:code|\d+))?|deep[ -]?seek|mid[ -]?journey|stable[ -]?diffusion|comfy[ -]?ui|dall[ -]?e|llms?|suno|qwen\d*|veo[ -]?\d+|seedance|dreamina|nano[ -]?banana|copilot|grok|chatbot|gemini|chatglm|notebooklm|openclaw|codex|muse(?:[ .-]?ai|talk|pose|v|work)|(?:meta|microsoft)[ -]?muse)(?![a-z])/i,
    /人工智[能慧]|人[工造]知能|生成[式型]智[能慧]|大(?:型)?(?:語言|语言|多模[態态])?模型|[機机]器[學学][習习]|深度[學学][習习]|神[經经][網网][絡路络]|文生[圖图]|[圖图文]生(?:[視视][頻频]|影片)|[擴扩]散模型|智[能慧][體体]|提示[詞词]工程|通[義义]千[問问]|豆包[大模生绘繪]|即[夢梦]ai|可[靈灵]ai|[騰腾][訊讯]混元|文心一言|[矽硅]基流[動动]/,
    /(?<![a-z0-9])(?:sora|kling|runway|wan|llama|kimi|cursor)[ -]?(?:\d+|ai|模型|生成|出[圖图]|教[學学程])/i,
    /artificial intelligence|machine learning|deep learning|generative ai|large language model|智能生成|豆包(?:助手|聊天|[對对][話话])|即[夢梦](?:生成|生[圖图])|可[靈灵](?:生成|生[圖图])|(?:數位|数字|數字)人(?:主播|直播)|[語语]音克隆|[聲声]音[複复]刻/i
  ];
  // Guard bare "AI" / "A.I." against usernames/handles (wEeizAi, @ai_chan), French contractions (J'ai),
  // non-English diacritic phrases (e.g. Vietnamese song "Ai đưa em về"), romaji/pinyin/character names,
  // and Latin-script song/work titles inside 《...》 / 「...」 / 『...』 when written as Title-case "Ai".
  const HANDLE_MENTION = /(?<![\p{Script=Latin}0-9_])@[\p{Script=Latin}0-9][\p{Script=Latin}0-9_.-]{0,63}/giu;
  const BARE_AI_G = /(?<![\p{Script=Latin}0-9_@.-])a(?:[.·]i\.?| ?i)(?![\p{Script=Latin}0-9_])(?![.-][\p{Script=Latin}0-9_])/giu;
  const LATIN_DIACRITIC = /[\u00C0-\u024F\u1E00-\u1EFF]/;
  const CJK_CHAR = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
  const AI_LATIN_TECH = /(?<![a-z])(?:art|artwork|artist|cover|tools?|agents?|songs?|videos?|music|gen|generated|generator|models?|prompts?|bots?|chat|code|coding|slop|voice|images?|photos?|draw(?:ing)?|paint(?:ing)?|anime|illust(?:ration)?|filter|workflow|assistant|powered|driven|assisted|based|made|created|girl|girls|character|studio|labs?|tech|app|news|software|vs)(?![a-z])/i;
  const CJK_AI_CUE = /生成|繪圖|绘画|繪畫|作畫|作画|翻唱|作曲|編曲|编曲|配音|換臉|换脸|工具|模型|教程|教學|教学|實測|实测|寫真|写真|漫畫|漫画|動畫|动画|影片|視頻|视频|軟件|軟體|软件|創作|创作|驅動|驱动|輔助|辅助|智能|智慧|製作|制作|寫|写|做|畫|画|幫|帮|取代|時代|时代|入門|入门|革命|風口|风口/;
  const NON_AI_PHRASE = /(?<![\p{Script=Latin}])(?:(?:kizuna|hoshino|otsuka|kayano|fairouz|hayasaka|haibara|enma|takahashi|furihata|nonaka|kakuma)\s+ai|ai\s+(?:hoshino|otsuka|kayano|fairouz|hayasaka|haibara|enma|takahashi|furihata|nonaka|kakuma|kotoba|no\s+uta|wo\s+komete|o\s+komete|se\s+eu|meu\s+deus|de\s+mim|piedi|confini|tempi|miei|suoi|loro|ragazzi)|ai[\s♡♥]+scream|(?:wo|zhen|ke|qin|xiang|bu)\s+ai(?:\s+ni)?|(?:koi|kimi|boku|ore|watashi)\s+(?:to|no)\s+ai|(?:grazie|fino|sino)\s+ai)(?![\p{Script=Latin}])/iu;
  function isNonAiTitleQuote(src, start, end) {
    if ((start > 0 && CJK_CHAR.test(src[start - 1])) || (end < src.length && CJK_CHAR.test(src[end]))) return false;
    for (const [open, close] of [['《', '》'], ['「', '」'], ['『', '』']]) {
      const o = src.lastIndexOf(open, start);
      if (o < 0 || src.lastIndexOf(close, start) > o) continue;
      const c = src.indexOf(close, end);
      const inner = src.slice(o + 1, c >= 0 ? c : src.length);
      if (inner.length > 80 || CJK_AI_CUE.test(inner) || AI_LATIN_TECH.test(inner)) continue;
      const rest = src.slice(o + 1, start) + ' ' + src.slice(end, c >= 0 ? c : src.length);
      if (/\p{Script=Latin}{2,}/u.test(rest)) return true;
    }
    return false;
  }
  function matchBareAi(rawTitle) {
    const src = cleanCase(rawTitle).replace(HANDLE_MENTION, ' ');
    BARE_AI_G.lastIndex = 0;
    let m;
    while ((m = BARE_AI_G.exec(src)) !== null) {
      const tok = m[0], start = m.index, end = start + tok.length;
      if (/\p{Script=Latin}['’]$/u.test(src.slice(Math.max(0, start - 4), start))) continue;
      const explicitAi = tok === 'AI' || tok === 'A I' || /^a[.·]i\.?$/i.test(tok);
      if (!explicitAi) {
        const left = src.slice(0, start).match(/[\p{Script=Latin}0-9'’♡♥ -]{0,40}$/u)?.[0] || '';
        const right = src.slice(end).match(/^[\p{Script=Latin}0-9'’♡♥ -]{0,40}/u)?.[0] || '';
        const phrase = (left + tok + right).trim();
        const hasAiCue = AI_LATIN_TECH.test(phrase);
        if (!hasAiCue && LATIN_DIACRITIC.test(phrase)) continue;
        if (!hasAiCue && NON_AI_PHRASE.test(phrase)) continue;
        if (tok === 'Ai' && isNonAiTitleQuote(src, start, end)) continue;
      }
      return tok.toLowerCase();
    }
    return '';
  }
  // Context-aware disambiguation for ambiguous AI brand names (e.g. Meta's "Muse" vs Muse木棉花 / Muse band / MuseScore).
  const MUSE_WORD = /(?<![a-z])muse(?![a-z])/i;
  const MUSE_GUARD = /木棉花|musescore|新番|動[畫画漫]|动[画漫]|番[劇剧]|[劇剧][場场]版|[樂乐][團团]|主唱|[專专][輯辑]|演唱[會会]|歌[詞词]|配[樂乐]|love\s*live|μ's/i;
  const MUSE_CONTEXT = /(?<![a-z])(?:meta|zuckerberg|secure\s*vm|workflow|agent|prompt|token|llm)(?![a-z])|祖克柏|扎克伯格|虛擬[機机]|虚拟[机機]|[權权]限|知[識识][庫库]|工作流|代理|助理|提示[詞词]|生[圖图]|出[圖图]|[對对]口型|唇形|模型|生成/i;
  function matcher(cfg) {
    const extra = split(cfg.extra), exclude = split(cfg.except);
    const useTitle = typeof cfg.hideTitle === 'boolean' ? cfg.hideTitle : (cfg.mode !== 'label' && cfg.mode !== 'none');
    const useLabel = typeof cfg.hideLabel === 'boolean' ? cfg.hideLabel : (cfg.mode !== 'title' && cfg.mode !== 'none');
    return (title, declared = false) => {
      const s = normalize(title);
      if (!s || exclude.some(x => s.includes(x))) return null;
      if (useLabel && declared === true) return cfg.site === 'x' ? 'X AI 標註' : cfg.site === 'yt' ? 'YouTube AI 標註' : cfg.site === 'fb' ? 'Facebook AI 標註' : cfg.site === 'ig' ? 'Instagram AI 標註' : cfg.site === 'th' ? 'Threads AI 標註' : 'B 站標註：含 AI 生成內容';
      if (!useTitle) return '';
      const custom = extra.find(x => s.includes(x));
      if (custom) return custom;
      if (['x','yt','fb','ig','th'].includes(cfg.site) && cfg.builtIn) {
        const hash = s.match(/#(?:ai(?:art(?:work|ist)?s?|generated(?:art|image|video)?s?|images?|videos?|photos?|girls?|illustrations?|イラスト|グラビア|绘画|繪圖)|grokimagine|stablediffusion|midjourney)(?![a-z])/);
        if (hash) return hash[0];
        const astra = s.match(/(?<![a-z0-9])(?:astra[ -]?\d{1,2}\.\d{1,2}|\d{1,2}\.\d{1,2}[ -]?astra)(?![a-z0-9])/);
        if (astra) return astra[0];
      }
      if (cfg.builtIn) {
        const bareHit = matchBareAi(title);
        if (bareHit) return bareHit;
        for (const re of builtIn) {
          const hit = s.match(re);
          if (hit) return hit[0];
        }
        if (MUSE_WORD.test(s) && !MUSE_GUARD.test(s) && MUSE_CONTEXT.test(s)) return 'muse (ai語境)';
      }
      return '';
    };
  }

  // The content script and the service worker both evaluate the same rules.
  function policy(cfg) {
    const titleMatch = matcher({...cfg,mode:'title',hideTitle:true,hideLabel:false,hideTag:false});
    const custom = split(cfg.feedbackKeywords);
    const except = split(cfg.feedbackExcept);
    const useTitle = typeof cfg.hideTitle === 'boolean' ? cfg.hideTitle : (cfg.mode !== 'label' && cfg.mode !== 'none');
    const useLabel = typeof cfg.hideLabel === 'boolean' ? cfg.hideLabel : (cfg.mode !== 'title' && cfg.mode !== 'none');
    const useTag = cfg.site === 'bili' && cfg.hideTag !== false;
    return (title,area,declared = false,tags = '') => {
      if (!cfg.enabled || !['home','play'].includes(area)) return null;
      const keyword = ['x','fb','ig','th'].includes(cfg.site) && !title && declared ? '' : titleMatch(title);
      if (keyword === null) return null;
      let tagHit = '';
      if (cfg.site === 'bili' && tags) {
        const tm = titleMatch(tags);
        if (tm === null) return null;
        if (tm) tagHit = '標籤「' + tm + '」';
      }
      const badge = declared === true ? (cfg.site === 'x' ? 'X AI 標註' : cfg.site==='yt' ? 'YouTube AI 標註' : cfg.site==='fb' ? 'Facebook AI 標註' : cfg.site==='ig' ? 'Instagram AI 標註' : cfg.site==='th' ? 'Threads AI 標註' : 'B 站 AI 標註') : '';
      const text = normalize(title + (tags ? ' ' + tags : ''));
      const reason = !cfg[area] ? '' : (
        (useTitle ? keyword : '') ||
        (useTag ? tagHit : '') ||
        (useLabel ? badge : '')
      );
      const scope = area === 'home' ? cfg.feedbackHome : cfg.feedbackPlay;
      let feedback = '';
      if (scope && (reason || !cfg.onlyHidden) && !except.some(s => text.includes(s))) {
        const customHit = custom.find(s => text.includes(s)) || '';
        if (cfg.fbSame) {
          feedback = reason;
        } else if (cfg.feedbackMode === 'titleMode') {
          feedback = (useTitle && !useLabel && !useTag) ? keyword : '';
        } else if (cfg.fbAnd) {
          const srcHit = (cfg.fbTitle ? keyword : '') || (cfg.fbTag ? tagHit : '') || (cfg.fbCustom ? customHit : '');
          feedback = srcHit && badge ? srcHit + ' ＋ ' + badge : '';
        } else {
          feedback =
            (cfg.fbTitle ? keyword : '') ||
            (cfg.fbTag ? tagHit : '') ||
            (cfg.fbLabel ? badge : '') ||
            (cfg.fbCustom ? customHit : '');
        }
      }
      return {reason,feedback};
    };
  }
  // Base58 BV1 → aid.
  const alphabet = 'FcwAPNKTMug3GV5Lj7EJnHpWsx4tb8haYeviqBz6rkCy12mUSDQX9RdoZf';
  function aid(id) {
    if (/^av[1-9]\d{0,15}$/.test(id)) return BigInt(id.slice(2)) < 2n**51n ? id.slice(2) : '';
    if (!/^BV1[a-zA-Z0-9]{9}$/.test(id)) return '';
    let n = 0n;
    for (const i of [9,7,5,6,4,8,3,10,11]) {
      const digit = alphabet.indexOf(id[i]);
      if (digit < 0) return '';
      n = n * 58n + BigInt(digit);
    }
    if (n < 2n**51n || n >= 2n**52n) return '';
    const result = (n & 2251799813685247n) ^ 23442827791579n;
    return result ? String(result) : '';
  }
  function path(s) { return s.replace(/^\/(?:zh-(?:Hans|Hant|TW|CN|HK)|en(?:-US)?|ja|ko)(?=\/|$)/i, '') || '/'; }
  function video(link) {
    if (!link || link.origin !== 'https://www.bilibili.com') return '';
    return aid(path(link.pathname).match(/^\/video\/(BV1\w{9}|av\d+)\/?$/)?.[1] || '');
  }
  function isDeclaration(text) {
    if (typeof text !== 'string') return false;
    const value = normalize(text).replace(/\s+/g,'');
    if (!value || value.length > 80) return false;
    return /(?:(?:含有?|包含|由|使用|采用|採用|涉及|疑似|可能(?:含有?|由)?)(?:ai|aigc|人工智能|人工智慧)(?:辅助|輔助)?(?:生成|合成|制作|製作|创作|創作|技术|技術)|(?:ai|aigc|人工智能|人工智慧)(?:辅助|輔助)?(?:生成|合成)(?:合成)?(?:[内內]容|技[术術]|[视視][频頻]|影片|画面|畫面|音频|音頻|声音|聲音))/.test(value);
  }
  function extractBiliTags(list) {
    if (!Array.isArray(list)) return '';
    const out = [], seen = new Set();
    for (const t of list) {
      if (!t || typeof t !== 'object') continue;
      // Skip BGM/music tags (tag_type:'bgm' or non-empty music_id) so song titles never false-positive.
      if (t.tag_type === 'bgm' || t.music_id) continue;
      const name = cleanCase(t.tag_name || '');
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(name);
    }
    return out.join(' | ').slice(0, 600);
  }
  function readBiliView(json, id) {
    if (!json || json.code !== 0 || !json.data) return null;
    const data = json.data;
    if (String(data.aid) !== id || (data.bvid && aid(data.bvid) !== id)) return null;
    const msg = data.argue_info?.argue_msg;
    return typeof msg === 'string' ? isDeclaration(msg) : false;
  }
  function readBiliDetail(json, id) {
    if (!json || json.code !== 0 || !json.data) return null;
    const view = json.data.View || json.data;
    if (!view || String(view.aid) !== id || (view.bvid && aid(view.bvid) !== id)) return null;
    const msg = view.argue_info?.argue_msg;
    const declared = typeof msg === 'string' ? isDeclaration(msg) : false;
    const tags = Array.isArray(json.data.Tags) ? extractBiliTags(json.data.Tags) : null;
    return { declared, tags };
  }
  function readBiliTags(json) {
    if (!json || json.code !== 0 || !Array.isArray(json.data)) return null;
    return extractBiliTags(json.data);
  }
  // Never execute page scripts or search the whole HTML for the disclosure.
  function readBiliHtmlMeta(html, id) {
    if (typeof html !== 'string' || !id) return null;
    const part = /<script\b[^>]*>\s*window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?)\s*(?:;\s*\(function\s*\(|;?\s*<\/script>)/i.exec(html);
    let raw = part?.[1] || '';
    if (!raw) {
      const marker = /window\.__INITIAL_STATE__\s*=\s*\{/.exec(html);
      if (marker) raw = extractJsonObject(html, marker.index + marker[0].length - 1);
    }
    if (!raw) return null;
    try {
      const state = JSON.parse(raw);
      const data = state.videoData;
      if (!data || String(data.aid) !== id || (data.bvid && aid(data.bvid) !== id)) return null;
      const msg = data.argue_info?.argue_msg;
      const declared = typeof msg === 'string' ? isDeclaration(msg) : false;
      const tags = Array.isArray(state.tags) ? extractBiliTags(state.tags) : null;
      return { declared, tags };
    } catch { return null; }
  }
  function readDeclaration(html, id) {
    const m = readBiliHtmlMeta(html, id);
    return m ? m.declared : null;
  }
  function extractJsonObject(str, start) {
    let depth = 0, inStr = false, esc = false;
    for (let i = start; i < str.length; i++) {
      const ch = str[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
      } else if (ch === '"') {
        inStr = true;
      } else if (ch === '{') {
        depth++;
      } else if (ch === '}') {
        depth--;
        if (depth === 0) return str.slice(start, i + 1);
      }
    }
    return '';
  }
  const YT_DISCLOSURE_RE = /(?:altered or synthetic|synthetic content|made with ai|created with ai|ai[- ]generated|(?:經|经过|經過)?(?:變造|变造|變更|变更|改造|修改|改変)或合成|合成(?:或|與)(?:變造|变造)|(?:人工智慧|人工智能|ai)\s*(?:生成|製作|制作|創作|创作)|변형 또는 합성)/i;
  function collectStrings(node, out, depth = 0) {
    if (!node || depth > 10) return;
    if (typeof node === 'string') { out.push(node); return; }
    if (Array.isArray(node)) { for (const x of node) collectStrings(x, out, depth + 1); return; }
    if (typeof node === 'object') { for (const k in node) collectStrings(node[k], out, depth + 1); }
  }
  function hasYtDisclosure(root) {
    const stack = [root];
    let steps = 0;
    while (stack.length && steps < 50000) {
      steps++;
      const cur = stack.pop();
      if (!cur || typeof cur !== 'object') continue;
      if (Array.isArray(cur)) {
        for (let i = cur.length - 1; i >= 0; i--) stack.push(cur[i]);
        continue;
      }
      for (const k in cur) {
        const v = cur[k];
        if (!v || typeof v !== 'object') continue;
        if (/howThisWasMade|alteredContent/i.test(k)) {
          const texts = [];
          collectStrings(v, texts);
          if (texts.some(t => YT_DISCLOSURE_RE.test(normalize(t)))) return true;
        }
        if (k === 'thumbnails' || k === 'trackingParams' || k === 'loggingDirectives') continue;
        stack.push(v);
      }
    }
    return false;
  }
  // Parse YouTube's public watch HTML without executing scripts or sending login cookies.
  function readYtDeclaration(html, id) {
    if (typeof html !== 'string' || !/^[\w-]{11}$/.test(id)) return null;
    const marker = /(?:var\s+ytInitialData|window\[["']ytInitialData["']\])\s*=\s*\{/.exec(html);
    if (!marker) return null;
    const raw = extractJsonObject(html, marker.index + marker[0].length - 1);
    if (!raw) return null;
    try {
      const data = JSON.parse(raw);
      const vid = data?.currentVideoEndpoint?.watchEndpoint?.videoId;
      if (vid && vid !== id) return null;
      if (!vid && !html.includes('"videoId":"' + id + '"')) return null;
      return hasYtDisclosure(data);
    } catch { return null; }
  }
  function compareVersions(a, b) {
    const pa = String(a || '').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
    const pb = String(b || '').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
      const da = pa[i] || 0, db = pb[i] || 0;
      if (da !== db) return da > db ? 1 : -1;
    }
    return 0;
  }
  return { settings, keys, configFor, day, matcher, policy, aid, path, video, readBiliView, readBiliDetail, readBiliTags, readBiliHtmlMeta, extractBiliTags, readDeclaration, readYtDeclaration, isDeclaration, compareVersions };
})();

