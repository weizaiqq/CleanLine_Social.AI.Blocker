# 清流 Cleanline v1.0

> Bilibili、X、YouTube、Facebook、Instagram 與 Threads 六平台 AI 推薦過濾與靜默「不感興趣」回饋 Chrome 擴充功能（Manifest V3）

## 核心特色

- **六站獨立設定面板**：單一擴充功能分站管理 **B站｜X｜YT｜FB｜IG｜Th** 的過濾開關、關鍵字、全域例外、回饋條件、每日上限與記錄。
- **精準防誤殺**：
  - 內建英文詞界與 **Muse AI** 語境規則（排除 `Muse木棉花`、`Muse 樂團`、`MuseScore`）。
  - 全站排除形似 AI 的作者帳號、個人暱稱與 `@mention`（如 `wEeizAi`、`wEeiz_Ai`、`a.i.kawa`）。
  - **尊重廣告主**：Meta 系（FB / IG / Threads）絕不遮擋一般非 AI 廣告，僅對命中 AI 的贊助貼文執行溫和「沒興趣／不感興趣」回饋。
- **靜默無干擾體驗**：
  - X 與 YouTube 支援繪製前即時隱藏與可選「靜默批次回饋」，適應快速連滑。
  - Meta 系採用透明選單與轉圈載入遮罩，並可預設靜默隱藏「你為什麼不感興趣？」回饋卡片。
- **純本機、無第三方伺服器**：所有規則與統計皆僅存於 Chrome `storage.local`，不傳送任何外部伺服器或外部 AI API；X／YouTube／FB／IG／Threads 均不讀取登入 Cookie。

## 支援平台一覽

| 平台 | 支援頁面 | 隱藏依據 | 自動回饋（預設關閉） |
| --- | --- | --- | --- |
| **Bilibili** | 首頁、播放頁推薦 | 標題、公開頁 AI 標註 | B 站網頁不感興趣端點（支援撤銷） |
| **X** | 首頁「為你推薦」、詳情頁推薦 | 貼文文字、自引、alt、GraphQL 與 AI 標註 | 原生選單／可選靜默批次 |
| **YouTube** | 首頁、播放頁推薦（含 Shorts） | 標題、卡片標註、匿名背景查驗「變造或合成的內容」 | 原生選單／可選靜默批次 |
| **Facebook** | 動態消息首頁、推薦社團列 | 貼文文字、AI 社團名、AI 標註、AI 廣告 | 僅未追蹤推薦與 AI 廣告（「沒興趣」） |
| **Instagram** | 首頁動態、探索頁（`/explore/`） | 文案、圖片 alt、GraphQL 與 Meta AI 標註 | 僅未追蹤推薦與 AI 廣告（「沒興趣」） |
| **Threads** | 「為你推薦」（`/`）、「追蹤中」（`/following`） | 串文文字、主題標籤、自引與 Meta AI 標註 | 僅「為你推薦」與 AI 廣告（「不感興趣」） |

## 安裝方式（Chrome / Edge 120+）

1. 下載本專案程式碼（點擊右上角 **Code → Download ZIP** 並解壓縮，或使用 `git clone`）。
2. 在瀏覽器開啟 `chrome://extensions/`，打開右上角 **開發人員模式**。
3. 點擊 **載入未封裝項目**，選擇本專案根目錄（含 `manifest.json` 的資料夾）。
4. 重新整理已開啟的支援網站分頁即可使用。

詳細功能說明與各平台設定請見 [安裝與使用.md](安裝與使用.md)，完整開發歷程請見 [CHANGELOG.md](CHANGELOG.md)。
