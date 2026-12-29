# Lexi 學測英文複習

Lexi 是臺灣高中生使用的離線優先 PWA。每日先排到期卡，再依詞庫上限抽新字。產品版本 **3.7.1**。使用者可只在本機學習，也可以登入同步多台裝置。

[開啟正式站](https://james99ii67-hub.github.io/lexi/) · [使用指南](public/guide.txt) · [裝置同步](public/sync.txt) · [交接入口](HANDOFF.md)

## 開始使用

1. 首次連網建立空白庫，或選 Lexi 自編 70 字。iPhone 與 iPad 可用 Safari 加入主畫面，從主畫面連網開啟一次以完成離線快取。
2. 在「設定」選擇學測日期、每日新字上限和目標保留率，預設 20 字、90%。正式評級會更新排程，測驗頁供自由練習。
3. 用 [JSON](public/example.json)、[CSV](public/example.csv) 或 [Markdown](public/example.md) 匯入詞條。提供給 ChatGPT 的 [詞庫格式](public/format.txt) 與「完整備份」用途不同。換機前請另存完整備份。
4. 個人工作流程是由獲授權的工具整理詞條至私人 GitHub 詞庫，Lexi 單向下載內容。Supabase 另負責多裝置學習進度。授權與備份注意事項見使用指南。

## 文件導航

| 文件 | 用途 |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Codex 進入此儲存庫後的工作規則 |
| [HANDOFF.md](HANDOFF.md) | 正式版基準、驗證證據與下一個可重現案例 |
| [ARCHITECTURE.md](ARCHITECTURE.md) | 入口、排程、同步、離線與服務邊界 |
| [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) | IndexedDB、雲端、備份與版本相容性 |
| [ROADMAP.md](ROADMAP.md) | 已知問題、修復順序與驗收條件 |
| [CHANGELOG.md](CHANGELOG.md) | 已交付功能與對應提交 |

## 從乾淨的 checkout 開始

Node.js 24、npm、Python 3。瀏覽器測試使用 playwright-core 與系統的 /usr/bin/chromium。可用環境變數 `LEXI_CHROMIUM` 指定 Chrome 執行檔。從含 package.json 的根目錄執行。

```sh
npm ci
npm run dev
```

開發伺服器適合調整 UI。正式建置才註冊 Service Worker。測試流程如下，第一個終端機保持執行，限本機存取。

```sh
npm run build
python3 -m http.server 4173 --bind 127.0.0.1
```

另一個終端機從同一目錄依序執行，任一步失敗先查明原因。

```sh
npm test
npm run test:cloud
node upgrade.test.mjs
```

- npm test 先跑 [穩定性回歸](stability.test.mjs)，再覆蓋大考中心分級、評級與統計、額外學習、詞庫、私人來源及復原。預設網址為 http://127.0.0.1:4173/dist/ 。
- test:cloud 先跑 PGlite 的權限、版本、通知測試，再建立 cloud-dist，以模擬 Supabase、WebSocket 和推播回應測試雙瀏覽器。upgrade.test.mjs 自建臨時伺服器測試舊快取升級。
- 使用隔離瀏覽器與合成資料。正式建置可能載入既有後端設定，測試時避免登入真實帳號。產生的 dist、cloud-dist、截圖和日誌不納入提交。

## 部署與服務設定

[Lexi Pages](.github/workflows/pages.yml) 在推送 main 或手動執行時，以 Node 24 執行 npm ci、npm run build 並發布 dist。工作流程沒有執行上述測試。純文件合併到 main 同樣觸發發布。Pages 的 Source 使用 GitHub Actions，保留 /lexi/ 結尾斜線。

- [帳號與同步設定](public/sync.txt) 說明新專案 SQL 順序、登入回呼及 Actions 變數。建置優先採環境變數，兩項皆缺才回讀 supabase/public.json。另建環境前先核對指向，避免誤連正式服務。
- 另建提醒服務時，先將 supabase/reminders.sql 中的函式網址改成自己的專案，於已套用 lexi.sql 的 Supabase 執行此一次性遷移，並將 supabase/functions/lexi-reminders 部署為同名 Edge Function。修改 VAPID 聯絡網址為自己的 HTTPS 網站。此函式自行驗證登入 JWT 或 Vault 的排程密鑰，部署時停用閘道 JWT 驗證。僅後端服務角色可讀寫訂閱，前端不得放入服務金鑰。以管理員執行 select lexi_internal.reminder_tick(true) 可在不送出通知的情況下測試排程連線及加密。
- Pages 僅發布靜態檔。SQL 和 Edge Function 需另行管理。發布後核對 Actions、首頁與 sw.js 的資產檔名，檢查五個頁籤、翻卡、離線重開及舊版更新提示。

3.7.1 更新沿用原本的資料表、RPC、IndexedDB 和備份格式。發布前先分別在各裝置匯出完整備份。前端和 lexi-reminders Edge Function 需各自發布，既有環境不需執行 SQL。先在測試環境確認兩端交錯離線評級收斂、設定頁容量與備份匯出、同一訂閱每日提醒及舊快取升級。回退時分別使用上一版前端及函式，保留原資料。

## 來源與授權

`ceec.json` 取自財團法人大學入學考試中心基金會《高中英文參考詞彙表》111 學年度起適用（民國 109 年 7 月），書內頁 53–103。原詞表著作權屬該基金會，僅供非營利使用，轉載請註明出處，營利用途須事先取得書面授權。

6,008 個詞條依級別存放，斜線與括號明列的形式一併比對，同形詞取最低級別。以英文字形判斷，未區分個別詞義。可能相關字只做提示。私人詞庫、備份與 FSRS 資料格式不需修改。

研究參考 https://github.com/ankitects/anki 的 rslib/src/scheduler/states/review.rs （AGPL-3.0-or-later），以及 https://github.com/open-spaced-repetition/fsrs4anki 的 fsrs4anki_scheduler.js （MIT）。僅研究評分及狀態，沒有移植兩者程式。實際排程函式庫 https://github.com/open-spaced-repetition/ts-fsrs （MIT），版本由 package-lock.json 鎖定。相依授權見 public/NOTICE.txt。
