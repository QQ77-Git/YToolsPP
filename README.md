# YTools++

**讓 YouTube 更符合你的觀看習慣。**

**Make YouTube fit the way you watch.**

> Chromium 擴充功能 · Browser Extension · Chrome / Brave / Edge

---

## 繁體中文

YTools++ 是一款以 YouTube 觀看體驗為核心的 Chromium 擴充功能（Manifest V3）。從 Shorts 導向、播放器版面、雙語字幕到廣告略過，常用控制都集中在工具列彈出視窗，設定自動儲存並即時套用。

### 功能總覽

#### 🎬 觀看體驗
- **Shorts 連結改開一般影片** — 點擊 Shorts 連結時導向標準播放器。
- **偏好畫質** — 設定 720p / 1080p / 1440p / 2160p 或自動，影片載入時自動套用可用的最佳匹配畫質。
- **略過「繼續觀看」提示** — 自動關閉 YouTube 閒置暫停的確認提示。
- **頻道名稱替換** — 在留言與推薦列表中，以頻道名稱取代 `@handle` 連結文字。

#### 🖥️ 播放器版面
- **自動劇院／滿版模式** — 切換劇院模式，自動跳至影片多個隨機時間點取樣偵測黑邊並裁切，取樣過程完全無感。
- **背景選擇** — 裁切區域可選黑色或模糊背景（模糊使用 Canvas 即時繪製）。
- **直播聊天室配置** — 滿版模式下將直播聊天室提升至視窗頂部並延伸至全高。

#### 💬 雙語字幕
- **同步雙語顯示** — 在播放器上同時呈現原文字幕與翻譯字幕。
- **翻譯引擎** — 支援 Google 翻譯（預設）與 Gemini API。
- **字幕外觀** — 可自訂翻譯字幕顏色，另有 RGB 呼吸光暈、流動漸層、流動光暈等動畫模式；流動光暈保留自訂字色，只讓光暈移動。
- **原生字幕軌優先** — 若 YouTube 已有與翻譯目標語言相同的原生字幕軌，直接選用該字幕，不觸發翻譯服務。
- **自動切回原文字幕軌** — 啟用時若選到 YouTube 原生自動翻譯字幕，會自動切回原文軌。
- **記住字幕軌** — 可記住每支影片選用的字幕軌，之後播放時自動還原。
- **Gemini 快取** — Gemini 翻譯結果以批次快取在本機，供稍後重用。

#### 🚀 廣告與片段略過
- **自動略過 YouTube 廣告** — 偵測廣告狀態，靜音、加速並點擊可略過按鈕，結束後還原播放設定。
- **SponsorBlock** — 自動查詢並略過社群標記的贊助、開場、自我推薦等片段。

#### 📶 連線速度
- **播放器速度顯示** — 在播放器中顯示 YouTube Stats for Nerds 回報的連線速度（MB/s）。

#### 🎨 介面偏好
- **主題** — 淺色、深色或跟隨系統。
- **介面語言** — 繁體中文、簡體中文、英文，或跟隨系統。

### 隱私與資料

- 設定使用 `chrome.storage.sync` 同步，Gemini API 金鑰與翻譯快取僅存在本機（`chrome.storage.local`）。
- 翻譯時字幕內容會送至所選的翻譯服務；SponsorBlock 僅傳送影片 ID 查詢片段資料。
- 擴充功能不收集、傳送或儲存任何其他使用者資料。

### 安裝方式

1. 開啟 `chrome://extensions`（或對應瀏覽器的擴充功能頁面）。
2. 開啟「開發人員模式」，選擇「載入未封裝項目」。
3. 選取 YTools++ 專案資料夾。
4. 點選工具列上的擴充功能圖示，調整功能與外觀設定。

設定會自動儲存並即時套用。安裝或更新後，請重新載入擴充功能並重新整理已開啟的 YouTube 分頁一次。

### 瀏覽器支援

| 狀態 | 瀏覽器 |
|---|---|
| ✅ 已測試 | Brave、Microsoft Edge（Chromium / Manifest V3） |
| 🎯 目標平台 | Google Chrome、Brave；最低版本 Chrome 111 |
| 🔄 預期相容 | Opera 等 Chromium 瀏覽器 |
| ❌ 不支援 | Firefox、Safari |

連線速度顯示使用 YouTube 內部播放器介面；若 YouTube 更新其播放器，該功能可能需要調整。

---

## English

YTools++ is a Chromium extension (Manifest V3) built around making YouTube more comfortable to use. From Shorts redirection and player layout to bilingual captions and ad skipping, its everyday controls live in the toolbar popup, with settings saved automatically and applied live.

### Features

#### 🎬 Viewing Experience
- **Open Shorts in the regular player** — Redirect Shorts links to the standard video player.
- **Preferred quality** — Set 720p / 1080p / 1440p / 2160p or auto; the best matching available quality is applied when a video loads.
- **Dismiss "Continue watching" prompts** — Automatically close YouTube's idle-pause prompt.
- **Channel name replacement** — Replace `@handle` link text with actual channel names in comments and recommendations.

#### 🖥️ Player Layout
- **Automatic theater / immersive mode** — Enter theater mode with black-bar detection that samples multiple random time points invisibly, then locks the crop in place.
- **Background choice** — Choose black or blurred background for cropped areas (blur is rendered in real time on a canvas).
- **Live chat layout** — In immersive mode, the live-chat sidebar is raised to the top of the viewport and extended to full height.

#### 💬 Bilingual Captions
- **Synchronized dual-language display** — Show both original and translated captions on the player simultaneously.
- **Translation engines** — Google Translate (default) and Gemini API.
- **Caption styling** — Custom translated-caption color, plus RGB breathing glow, moving gradient, and flowing glow animations; flowing glow preserves the custom text color and animates only the halo.
- **Native track priority** — If YouTube already has a native caption track in the target translation language, it is used directly without calling any translation service.
- **Auto-switch to original track** — When enabled, selecting YouTube's native auto-translated captions switches back to the original track.
- **Remember caption track** — Optionally remember the selected caption track per video and restore it on the next visit.
- **Gemini cache** — Gemini translation results are cached locally in batches for later reuse.

#### 🚀 Ad & Segment Skipping
- **Auto-skip YouTube ads** — Detect ad state, mute, accelerate, and click the skip button when available; playback settings are restored afterward.
- **SponsorBlock** — Automatically look up and skip community-marked sponsor, intro, self-promotion, and other segments.

#### 📶 Connection Speed
- **Player speed display** — Show the connection speed reported by YouTube Stats for Nerds (MB/s) in the player.

#### 🎨 Appearance
- **Theme** — Light, dark, or follow system.
- **UI language** — Traditional Chinese, Simplified Chinese, English, or follow system.

### Privacy & Data

- Settings sync via `chrome.storage.sync`; the Gemini API key and translation cache are stored locally only (`chrome.storage.local`).
- Caption text is sent to the selected translation service when you request a translation. SponsorBlock sends only the video ID to look up segment data.
- The extension does not collect, transmit, or store any other user data.

### Installation

1. Open `chrome://extensions` (or your browser's extension page).
2. Enable **Developer mode**, then select **Load unpacked**.
3. Select the YTools++ project folder.
4. Open the extension from the toolbar to adjust features and appearance.

Settings are saved automatically and applied live. After installing or updating, reload the extension and refresh any open YouTube tabs once.

### Browser Support

| Status | Browser |
|---|---|
| ✅ Tested | Brave, Microsoft Edge (Chromium / Manifest V3) |
| 🎯 Target | Google Chrome, Brave; Chrome 111 or later required |
| 🔄 Expected | Opera and other Chromium browsers |
| ❌ Not supported | Firefox, Safari |

The connection-speed feature relies on YouTube's internal player interface and may need updates if YouTube changes its player.

---

*Created by QQ7 ❤️*
