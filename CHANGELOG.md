# 清流（Qingliu / Cleanline）v1.0.4 發布與迭代紀錄

目前版本：**`v1.0.4`**（基於 `Qingliu-2.2.0` 重構擴充為六平台版本）

---

## v1.0.4 更新摘要
- **B 站新增標籤／話題 Tag 過濾**：可依影片話題與一般標籤過濾及回饋（自動略過音樂 BGM 標籤避免歌名誤判），並沿用單次背景查驗與快取。
- **六站條件全面改為圓形複選選單**：全部六個網站分頁的「隱藏條件」與「回饋條件」都換成可點開多選的圓形選取框，維持原有預設並相容舊設定。
- **自訂回饋關鍵字預設啟用**：六站回饋條件預設勾選「自訂回饋關鍵字」（留空時自動略過，填寫即生效）。

---

## v1.0.3 更新摘要
- **修復 Threads 首頁載入錯誤**：修正網路監聽導致的頁面向下加載失敗，並避免隱藏貼文影響捲動排版。
- **升級 B 站首頁原生不感興趣**：改以首頁原生選單靜默送出「内容不感兴趣」，回饋記錄可查看來源（原生／備援），預設略過播放頁回饋。
- **減少歌名、外語與人名誤判**：加入大小寫與語境判斷，排除外語歌名（如《Ai đưa em về》）、日文羅馬音、角色名與法語縮寫等誤殺。
- **多站穩定性修正**：一併修復 Instagram 與 B 站請求監聽問題，並修正文件標題版本顯示。

---

## v1.0.2 更新摘要
- **徹底修復閒置後首次開啟 Popup 卡頓數秒問題（零背景耗能）**（[popup.css](file:///c:/Users/YuZhe/Documents/cleanline/popup.css)、[popup.js](file:///c:/Users/YuZhe/Documents/cleanline/popup.js)、[filter.js](file:///c:/Users/YuZhe/Documents/cleanline/filter.js)、[worker.js](file:///c:/Users/YuZhe/Documents/cleanline/worker.js)）：
  - 移除 `popup.css` 具名字型（`"Microsoft JhengHei"`、`system-ui`）改採瀏覽器快取通用 `sans-serif`，根除 Windows DirectWrite 冷啟掃描系統字型導致主執行緒凍結 4–6.9 秒的問題。
  - Popup 改採 `localStorage` 同步快照首幀直繪、精簡併行讀取設定與單次快取 `status` 查詢（不再重複觸發全頁同步重掃），更新檢查延後執行並加入錯誤冷卻。
  - 新增滑鼠移向工具列／切回支援分頁時的單次輕量預熱（零背景定時器），並強化 `worker.js` 重載時 `importScripts` 容錯保護。
- **介面微調與文件補強**（[popup.css](file:///c:/Users/YuZhe/Documents/cleanline/popup.css)、[README.md](file:///c:/Users/YuZhe/Documents/cleanline/README.md)）：
  - 微調 Popup 頂部統計數字尺寸與留白，維持 Chrome 原生主題色分頁數字徽章。
  - `README.md` 新增各平台演算法影響個人實測觀察（X、YouTube、Bilibili 及 Meta 系說明）。
- **自動化發布流水線**（[.github/workflows/release.yml](file:///c:/Users/YuZhe/Documents/cleanline/.github/workflows/release.yml)、[scripts/release.ps1](file:///c:/Users/YuZhe/Documents/cleanline/scripts/release.ps1)）：
  - 支援標籤觸發全自動語法驗證、固定簽章金鑰打包 `.crx`＋`.zip` 與自動上架 GitHub Release。

---

## v1.0.1 更新摘要
- **Bilibili 2026 主動 AI 標示全面支援**（[core.js](file:///c:/Users/YuZhe/Documents/cleanline/core.js)、[filter.js](file:///c:/Users/YuZhe/Documents/cleanline/filter.js)、[worker.js](file:///c:/Users/YuZhe/Documents/cleanline/worker.js)、[popup.html](file:///c:/Users/YuZhe/Documents/cleanline/popup.html)、[popup.js](file:///c:/Users/YuZhe/Documents/cleanline/popup.js)）：
  - 補齊 2026 B 站新版 AI 宣告文案（`含AI生成内容`、`可能含AI生成内容`、`作者声明：该视频使用人工智能合成技术`、`疑似由AI生成` 等），排除非 AI 提醒（如「纯属虚构」「危险动作」「个人观点」）。
  - 修復無 Cookie 呼叫觸發 HTTP 412／風控頁問題，改以唯讀 `api.bilibili.com/x/web-interface/view`（不計播放數、不寫觀看紀錄）＋ `sessionStorage` 快取，預設改為「標題或 B 站 AI 標註」、0.5 秒查詢間隔，並對舊版設定做一次性無痛升級。
- **當前分頁右下角主題色遮擋數字徽章**（[worker.js](file:///c:/Users/YuZhe/Documents/cleanline/worker.js)、[filter.js](file:///c:/Users/YuZhe/Documents/cleanline/filter.js)）：
  - 工具列圖示右下角即時顯示當前網頁已遮擋筆數（超過 999 顯示 `999+`，無遮擋或暫停時自動清空），底色自動套用六大網站主題色（B站 `#e94883`、X `#0c0c0e`、YT `#db0927`、FB `#1877f2`、IG `#d62976`、Th `#3b3f54`）。
- **內建 GitHub 版本檢查更新**（[core.js](file:///c:/Users/YuZhe/Documents/cleanline/core.js)、[popup.html](file:///c:/Users/YuZhe/Documents/cleanline/popup.html)、[popup.js](file:///c:/Users/YuZhe/Documents/cleanline/popup.js)、[popup.css](file:///c:/Users/YuZhe/Documents/cleanline/popup.css)）：
  - 面板底部顯示目前版本號與「檢查更新」按鈕，並支援 12 小時快取自動比對 GitHub Releases 最新版本，偵測到新版時顯示主題色更新橫幅與直達下載連結。
- **文件補齊免責聲明**（[README.md](file:///c:/Users/YuZhe/Documents/cleanline/README.md)）。

---

## v1.0 正式版摘要
- **支援六大平台**：Bilibili、X (`x.com`)、YouTube、Facebook、Instagram、Threads（`threads.com` / `threads.net`）。
- **核心亮點**：繪製前零閃現隱藏、YouTube/X 靜默批次回饋、Muse AI 三層防誤殺、全站 AI 暱稱／`@mention` 防誤殺、Meta 系靜默選單遮罩、尊重一般廣告（僅處理 AI 廣告）、一鍵屏蔽 AI 社團／帳號與純本機隱私架構（無第三方伺服器）。

---

## 階段一驗收紀錄：YouTube 修復與強化（已驗收）

### 1. 核心修復項目
- **播放頁右側推薦漏抓修復**（[youtube.js](file:///c:/Users/YuZhe/Documents/cleanline/youtube.js)）：修正新版 `yt-lockup-view-model` 縮圖 `<a href="">` 在 `/watch?v=...` 被瀏覽器解析為當前播放網址的問題，改檢原始 `href` 屬性。
- **2026 新版駝峰／`-wiz` 選擇器補齊**（[youtube.js](file:///c:/Users/YuZhe/Documents/cleanline/youtube.js)）：支援 `ytLockupMetadataViewModelTitle`、`ytLockupMetadataViewModelMenuButton`、`shortsLockupViewModelHostOutsideMetadataMenu` 與繁中選單標籤。
- **「不感興趣」點擊與隱藏卡片相容**（[youtube.js](file:///c:/Users/YuZhe/Documents/cleanline/youtube.js)、[filter.css](file:///c:/Users/YuZhe/Documents/cleanline/filter.css)）：`choices()` 改選最內層 `<button role="menuitem">`；新增 `[data-qingliu-hidden][data-qingliu-acting]` 離流定位盒與 Wiz 內嵌移除文字比對。
- **頻道 `@handle` 辨識穩定化**（[youtube.js](file:///c:/Users/YuZhe/Documents/cleanline/youtube.js)、[filter.js](file:///c:/Users/YuZhe/Documents/cleanline/filter.js)）：選單收合後仍可讀取 DOM 中留存的 `#channel-handle`，頭像 URL 忽略尺寸後綴且空值不再永久鎖死 `changed`。
- **營銷／農場片「變造或合成的內容」背景查驗**（[core.js](file:///c:/Users/YuZhe/Documents/cleanline/core.js)、[filter.js](file:///c:/Users/YuZhe/Documents/cleanline/filter.js)）：比照 B 站以 `credentials: 'omit'` 匿名讀取公開影片頁 `ytInitialData` 中的 `howThisWasMadeSectionViewModel`，排除 C2PA「由相機拍攝」誤報。
- **快速連滑雙軌批次回饋**（[yt_page.js](file:///c:/Users/YuZhe/Documents/cleanline/yt_page.js)、[worker.js](file:///c:/Users/YuZhe/Documents/cleanline/worker.js)、[popup.html](file:///c:/Users/YuZhe/Documents/cleanline/popup.html)）：修復 `worker.js` 捲動中斷誤吃冷卻的 Bug，新增 1–5 秒間隔與可選「靜默批次回饋」（單次 `/youtubei/v1/feedback` 送出最多 10 筆 `feedbackTokens`，支援品牌頻道 `X-Goog-PageId`）。

### 2. 驗證狀態
- 真實 Chrome 無頭測試 4/4 通過；實機回報本機隱藏正常。

---

## 階段二驗收紀錄：X (`x.com`) 零閃現、AI 強化與靜默批次（已驗收）

### 1. 核心修復與升級項目
- **繪製前即時隱藏（消除 1 秒閃現）**（[x_page.js](file:///c:/Users/YuZhe/Documents/cleanline/x_page.js)、[filter.js](file:///c:/Users/YuZhe/Documents/cleanline/filter.js)、[x.js](file:///c:/Users/YuZhe/Documents/cleanline/x.js)）：
  - 以 MV3 `world: "MAIN"` 攔截 2026 X 的 **`https://api.x.com/graphql/.../HomeTimeline`**（同步相容 `/i/api/`）預先解析貼文。
  - `rescan()` 改為微任務 Leading-Edge 同步隱藏（繪製前即隱藏）＋ 50ms 尾端補掃，並快取 `/home` 分頁狀態防止捲動收合時解除隱藏。
- **2026 無 `data-testid` DOM 適配與雙重回饋確認**（[x.js](file:///c:/Users/YuZhe/Documents/cleanline/x.js)、[x_page.js](file:///c:/Users/YuZhe/Documents/cleanline/x_page.js)）：
  - 支援 `<button aria-label="更多">`、新增繁中／英文確認文案（`謝謝，X 將使用此資料來改善你的時間軸。`）、動態追蹤最外層唯一虛擬化列容器，並直接監聽 `api.x.com/2/timeline/feedback.json` 回傳 **HTTP 200** 作為網路層確認。
- **強化 AI 偵測與自引貼文辨識**（[x_page.js](file:///c:/Users/YuZhe/Documents/cleanline/x_page.js)、[x.js](file:///c:/Users/YuZhe/Documents/cleanline/x.js)）：
  - 涵蓋長文 `note_tweet`、圖片替代文字 `ext_alt_text` / DOM `img[alt]`、Grok 來源、社群筆記 AI 宣告。
  - **同作者自引貼文**（如 `@norio` 引用 `@norio`）合併引用原文進行偵測，跨作者引用維持排除不誤殺。
- **靜默批次回饋與純自動送出體驗**（[x_page.js](file:///c:/Users/YuZhe/Documents/cleanline/x_page.js)、[worker.js](file:///c:/Users/YuZhe/Documents/cleanline/worker.js)、[filter.js](file:///c:/Users/YuZhe/Documents/cleanline/filter.js)、[popup.js](file:///c:/Users/YuZhe/Documents/cleanline/popup.js)）：
  - `batchPool` 保留已捲過且有 `DontLike` token 的離屏貼文背景送出（403/404 自動平滑退回選單）。
  - 移除干擾的手動送出按鈕，只對真實 `wheel` 防抖 `450ms`，恢復純自動送出。

### 2. 驗證狀態
- `manifest.json` + 全部 8 個 JS 檔 V8 語法檢查通過；X 5 項端對端測試（預抓、`api.x.com` 靜默批次、多層 wrapper 確認、快速捲動 HTTP 200 確認、自引與跨作者對照）與 YouTube 4 項回歸測試全數通過。

---

## 階段三驗收紀錄：Facebook (`www.facebook.com`) 支援（已驗收，v2.3.0）

- **2026 Comet 動態貼文辨識**（[fb.js](file:///c:/Users/YuZhe/Documents/cleanline/fb.js)）：鎖定 `[role="main"] [aria-posinset]`，略過 `[data-virtualized="true"]` 離屏佔位與內嵌留言 `[role="article"]`；推薦貼文（含「追蹤／加入」）與已追蹤貼文分流，預設回饋僅對未追蹤推薦送出。
- **Muse AI 三層防誤殺規則（全站通用）**（[core.js](file:///c:/Users/YuZhe/Documents/cleanline/core.js)）：支援複合詞（`muse ai`/`musetalk` 等）＋上下文共現（`muse` + `meta`/`權限`/`代理` 等）＋動漫／音樂反向護欄（排除 `Muse木棉花`、`Muse 樂團`、`MuseScore`）。
- **AI 社團自動屏蔽與推薦社團列靜默移出**（[fb.js](file:///c:/Users/YuZhe/Documents/cleanline/fb.js)、[popup.html](file:///c:/Users/YuZhe/Documents/cleanline/popup.html)、[popup.js](file:///c:/Users/YuZhe/Documents/cleanline/popup.js)）：新增 `fbAutoGroup`（預設開啟；關閉可於「本頁命中」手動按「屏蔽社團」）；首頁「你的社團建議」採逐卡 `:has()` 隱藏，並以 `data-qingliu-fb-quiet` 透明遮罩無感走完「移除 → 不相關 → 完成」兩層對話框。
- **「你為什麼不感興趣？」問卷靜默隱藏**（`fbHideSurvey`，預設開啟）與**全站浮動選單／Comet 轉圈載入氣泡靜默遮罩**（[filter.css](file:///c:/Users/YuZhe/Documents/cleanline/filter.css) `html[data-qingliu-quiet-menu]`）。
- **尊重廣告主的 AI 廣告專屬層**（`fbAds`，預設開啟）：補讀廣告底部連結卡片，絕不遮擋一般非 AI 廣告；命中 AI 的廣告嚴格執行「必先於選單點『沒興趣』確認後，再點右上角 `✕`」，若無「沒興趣」則安全中止，並靜默處理下一層白色視窗。
- **驗證狀態**：全部 10 個 JS 檔＋`manifest.json` 語法通過；Facebook 8/8、X 5/5、YouTube 4/4 自動化測試全數通過，實機驗收完成。

---

## 階段四驗收紀錄：Instagram (`www.instagram.com`) 支援（已驗收，v2.4.0）

- **Meta 系一致設計與首頁／探索頁支援**（[ig.js](file:///c:/Users/YuZhe/Documents/cleanline/ig.js)、[ig_page.js](file:///c:/Users/YuZhe/Documents/cleanline/ig_page.js)）：
  - 首頁 `main article` 依「為你推薦／追蹤」區分「推薦貼文／探索」（`home`）與「已追蹤貼文」（`play`，預設回饋關閉），沿用 1px 虛擬化高度防捲動跳動；無字側欄可透過頭像 `img[alt$="的大頭貼照"]` 辨識登入帳號（不讀 Cookie）。
  - 探索頁（`/explore/`）透過 `ig_page.js` 攔截 `/api/graphql` 與 `/graphql/query` 預抓完整文案、圖片 `accessibility_caption` 與 Meta `gen_ai_detection_method`／`AI 資訊` 標註，連無文字的純影片 Reels 磚塊也能隱藏。
  - **尊重一般廣告（`igAds`，預設開啟）**：不遮擋一般非 AI 廣告；命中 AI 的贊助貼文與推薦貼文統一於靜默遮罩（`data-qingliu-quiet-menu`＋`data-qingliu-fb-quiet`）下點擊 `[role="dialog"][aria-label="更多選項"]` 內的 **`沒興趣`**，搭配 GraphQL HTTP 200 確認與 `igHideSurvey` 靜默隱藏回饋問卷卡；「本頁命中」提供一鍵「屏蔽帳號」。
- **五站面板整合**（[manifest.json](file:///c:/Users/YuZhe/Documents/cleanline/manifest.json)、[popup.html](file:///c:/Users/YuZhe/Documents/cleanline/popup.html)、[popup.js](file:///c:/Users/YuZhe/Documents/cleanline/popup.js)、[popup.css](file:///c:/Users/YuZhe/Documents/cleanline/popup.css)）：導覽更新為 `B站 | X | YT | FB | IG`，新增洋紅主題與 IG 風險確認對話框。
- **驗證狀態**：全部 12 個 JS 檔＋`manifest.json (2.4.0)` 通過 V8 語法檢查；IG 3/3、FB 8/8、X 5/5、YouTube 4/4 自動化測試全數通過，實機驗收完成。

---

## 階段六（已納入 v1.0.1）：Bilibili 2026 主動 AI 標示強化

- **2026 新版 B 站 AI 宣告規則擴充**（[core.js](file:///c:/Users/YuZhe/Documents/cleanline/core.js)）：
  - 補齊實測到的新版宣告文案：`含AI生成内容`、`可能含AI生成内容`、`作者声明：该视频使用人工智能合成技术`、`疑似由AI生成`、`AI生成合成内容` 等，並嚴格排除非 AI 提醒（如「纯属虚构」「危险动作，请勿模仿」「虚构演绎」）。
  - B 站預設改為 `mode: 'both'`（標題或 B 站 AI 標註）、`feedbackMode: 'both'`、`labelInterval: 1` 秒與 `biliInspect: true`；[worker.js](file:///c:/Users/YuZhe/Documents/cleanline/worker.js) 透過 `onInstalled` 一次性無痛升級舊版預設 `mode: 'title'`，並完整保留使用者後續手動切換。
- **輕量 `view` API 優先查驗＋備援＋快取**（[filter.js](file:///c:/Users/YuZhe/Documents/cleanline/filter.js)）：
  - 修復 2026 B 站無 Cookie（`credentials: 'omit'`）呼叫 `view` API 回 HTTP 412 及影片頁回 25 KB 風控頁導致無法查詢的問題；改以同站瀏覽器 `buvid3`（`credentials: 'include'` ＋ `Referer: https://www.bilibili.com/`）呼叫唯讀 `https://api.bilibili.com/x/web-interface/view`（約 2 KB JSON，不寫入觀看紀錄與播放數），查詢間隔預設提速至 **0.5 秒**，並以 `sessionStorage` 快取已查結果（上限 1500 筆）。
- **Popup 介面補強**（[popup.html](file:///c:/Users/YuZhe/Documents/cleanline/popup.html)、[popup.js](file:///c:/Users/YuZhe/Documents/cleanline/popup.js)、[popup.css](file:///c:/Users/YuZhe/Documents/cleanline/popup.css)）：B 站面板新增「背景查驗推薦影片『含 AI 生成內容／作者聲明』標註」開關、1 秒查詢間隔與即時「已查／命中標註」統計。
- **驗證狀態**：全部 14 個 JS 檔＋`manifest.json` 語法通過；Bilibili 3/3、Threads 4/4、IG 3/3、FB 8/8、X 5/5、YouTube 4/4 無頭 Chrome 測試全數通過。

---

## 階段五（已驗收）：Threads (`www.threads.com` / `www.threads.net`) 支援（v2.5.0）

- **2026 Threads 桌面版 DOM 與 GraphQL 支援**（[th.js](file:///c:/Users/YuZhe/Documents/cleanline/th.js)、[th_page.js](file:///c:/Users/YuZhe/Documents/cleanline/th_page.js)）：
  - 支援雙網域 `www.threads.com` 與 `www.threads.net`，從可見 `[role="navigation"]` 解析個人檔案 `/@handle`（不讀 Cookie），並自動略過自己的貼文。
  - 鎖定 `[role="region"][aria-label="直欄內文"]` 內的 `div[data-pressable-container="true"]`，區分「為你推薦」（`/`、`home`）與「追蹤中」（`/following`、`play`，預設回饋關閉）。
  - 完整支援主題標籤（`serp_type=tags`）、24 小時限時串文（無 `/post/` 連結時以雜湊 `th_` ID 穩定辨識）、**同作者自引串文**（同時排除跨作者引用避免誤殺），以及 `th_page.js` 攔截 `/api/graphql` 預抓 `gen_ai_detection_method`／`Threads AI 標註` 與完整文案。
- **Meta 系一致體驗與廣告保護**（[th.js](file:///c:/Users/YuZhe/Documents/cleanline/th.js)、[filter.css](file:///c:/Users/YuZhe/Documents/cleanline/filter.css)）：
  - **尊重一般廣告（`thAds`，預設開啟）**：不遮擋非 AI 廣告；命中 AI 的串文與 AI 贊助貼文均於靜默遮罩下點擊 `<svg title="更多">` → `[role="menu"]` 內的 **`不感興趣`**（嚴格排除 `萬事問 Meta AI`、`噤聲`、`限制`、`取消追蹤`、`封鎖`、`檢舉`），搭配 GraphQL HTTP 200 確認與 `thHideSurvey` 靜默隱藏回饋卡片。
  - 強化 [filter.css](file:///c:/Users/YuZhe/Documents/cleanline/filter.css) `html[data-qingliu-quiet-menu]` 排除 `[role="region"]`，確保無 `<main>` 標籤的 Threads 主時間軸在靜默操作選單時完全不閃動。
- **六站面板整合**（[manifest.json](file:///c:/Users/YuZhe/Documents/cleanline/manifest.json)、[core.js](file:///c:/Users/YuZhe/Documents/cleanline/core.js)、[filter.js](file:///c:/Users/YuZhe/Documents/cleanline/filter.js)、[worker.js](file:///c:/Users/YuZhe/Documents/cleanline/worker.js)、[popup.html](file:///c:/Users/YuZhe/Documents/cleanline/popup.html)、[popup.js](file:///c:/Users/YuZhe/Documents/cleanline/popup.js)、[popup.css](file:///c:/Users/YuZhe/Documents/cleanline/popup.css)）：導覽更新為 `B站 | X | YT | FB | IG | Th`，新增岩灰藍主題、Threads 風險對話框與一鍵「屏蔽帳號」。
- **形似 AI 暱稱／帳號防誤殺保護（全站適用）**（[core.js](file:///c:/Users/YuZhe/Documents/cleanline/core.js)、[th.js](file:///c:/Users/YuZhe/Documents/cleanline/th.js)、[ig.js](file:///c:/Users/YuZhe/Documents/cleanline/ig.js)、[fb.js](file:///c:/Users/YuZhe/Documents/cleanline/fb.js)）：
  - Threads、Instagram 與 Facebook（個人／一般粉專貼文，不含 AI 社團與 AI 廣告）改為僅以貼文正文進入關鍵字比對，作者 `@handle`／暱稱僅保留給「本頁命中」顯示，絕不觸發過濾。
  - [core.js](file:///c:/Users/YuZhe/Documents/cleanline/core.js) 收緊獨立 `AI`/`A.I.` 詞邊界並於比對前忽略 `@mention`，排除 `wEeizAi`、`wEeiz_Ai`、`wEeiz.Ai`、`wEeiz-Ai`、`wEeiz123Ai`、`ai_chan`、`a.i.kawa`、`@foo-ai` 等帳號／暱稱誤判，同時保留真實 AI 關鍵字與 `@OpenAI` 等明確品牌詞。
- **驗證狀態**：全部 14 個 JS 檔＋`manifest.json (2.5.0)` 語法通過；Threads 4/4、IG 3/3、FB 8/8、X 5/5、YouTube 4/4 無頭 Chrome 測試全數通過。
