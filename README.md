# Lexi 學測英文複習

## 3.0 跨裝置進度

[Google 與電子郵件登入設定、資料移轉和同步衝突處理](public/sync.txt)。部署時讀取兩個公開的 Supabase 設定值。尚未設定時維持離線優先的本機模式。啟用雲端前請先套用 [資料庫結構與權限](supabase/lexi.sql)。使用者登入並確認啟用後才開始同步。每次寫入會比對雲端版號，雲端內容不含登入或 GitHub 授權。共用瀏覽器的本機資料不會因登出自動移除。

測試時於本機 4173 埠從專案根目錄提供靜態檔，執行 npm run test:cloud。這會以 PGlite 驗證 PostgreSQL 存取權限，再以虛擬的 Supabase 回應測試兩個隔離瀏覽器。測試站不會套用真實服務憑證。

## 2.0 單字庫管理

首次開啟可選空白庫或 Lexi 自編的學測核心 70 字（22 個示範字加 48 個主題字，並非大考中心官方清單）。已有資料的使用者可在「管理單字庫」建立另一個庫。舊庫會保留原進度。點頂部的庫名切換，首頁任務、統計和個人卡片只計算目前的庫。新庫會沿用建立當下的設定，之後各庫分別調整。

每位使用者都能在自己的裝置匯入 JSON、CSV 或 Markdown。Markdown 請參考 public/example.md，支援每列一個單字或片語的表格，舊測驗次數與熟練度不匯入。未辨識的欄位會略過，請保留原始檔。不同裝置或瀏覽器設定檔各自保存。共用同一瀏覽器設定檔的人能讀取所有詞庫。

要追蹤共用 JSON，請先建立空白庫，進入「單字庫 → 連結 GitHub 單字庫」，填入公開的 https://raw.githubusercontent.com/OWNER/REPO/main/path/words.json ，勾選自動同步後按「儲存並同步」。網址請指向分支，避免固定至某一個 commit。公開檔案任何人均可存取，請勿放入個人資料或測驗紀錄。

開啟或切換到這個庫、網路恢復、回到前景時會檢查更新。複習或編輯時暫停。GitHub 快取可能使更新稍有延遲。首次同名不同內容保留本機版本。之後只更新上次同步後未在本機修改的詞條，來源刪除的字保留。若要採用來源內容，可下載 JSON 在本機手動匯入覆蓋。解除連結不會移除單字。網站不會寫回 GitHub，也無法直接讀取 ChatGPT Library。

## 私人 GitHub 詞庫

1. 在日常使用的裝置建立空白庫，切到「單字庫 → 連結 GitHub 單字庫 → 私人儲存庫」。每個庫只能設定一個來源。
2. 在 GitHub 的 Developer settings → Personal access tokens → Fine-grained tokens 建立有期限的權杖，Repository access 選 Only select repositories，僅勾選私人詞庫。Repository permissions 僅增加 Contents 的 Read-only，保留預設唯讀 Metadata。不要授予寫入權或使用傳統權杖。
3. 填寫帳號/儲存庫，確認 main 分支根目錄有 vocabulary.json。僅在自己信任的 Lexi 網站內輸入權杖。勾選記住才會自動同步，未勾選則只下載一次。網站無法繼承 ChatGPT 的授權。權杖到期後到「管理同步來源」換新。
4. 勾選記住後，權杖以 AES-GCM 加密，與不可匯出的 CryptoKey 分開於同一瀏覽器資料庫內保存。這無法防禦同源惡意程式，包含相同 GitHub Pages 主機下的其他專案。請只在個人裝置及可信任的網域使用。單字、紀錄與備份本身未加密，請妥善保管。還原後須重新授權。
5. 「解除連結」移除本機授權並保留單字。若要徹底撤銷，請同時在 GitHub 刪除權杖。每台裝置建議各用一枚權杖。自動同步只在 Lexi 開啟時運作。

## 每天使用

首次連網開啟，設定學測日期，再按「開始今日複習」。先試著回想，再按空白鍵看答案。按 1 完全忘記、2 勉強想起、3 正確想起、4 非常熟悉。短期學習卡片會在幾分鐘後重新出現。記憶參數由 ts-fsrs 計算。首頁以每張 15 秒粗估，完成數是臺北當日已評分的不重複單字數。若同一張卡再度到期，會同時列入已完成與待複習。統計的每日次數則計入每次評分，成功率排除首次學習，Hard 以上為成功。

iPhone 建議用 Safari 在正式 HTTPS 網址選「分享 → 加入主畫面」，先從主畫面連網啟動一次，等候快取完成後再離線。發音使用裝置英文語音，離線可用性視系統而定。請在固定網址和瀏覽器使用，私人預覽和正式站的本機資料各自獨立。換站、換裝置、清理網站資料前，從設定下載完整備份，再到新站還原。單字庫匯出不含學習紀錄。勿公開個人備份。

## 部署到 GitHub Pages

1. 解壓縮 Lexi-source.zip，把含 package.json 的目錄內容放在 GitHub 儲存庫根目錄。保留隱藏目錄 .github/workflows。不要提交個人備份、Token 或 node_modules。
2. 在該儲存庫 Settings → Pages → Build and deployment → Source 選 GitHub Actions。
3. 推送 main 分支，或在 Actions → Lexi Pages → Run workflow 執行。工作流程以 Node 24 執行 npm ci 與 npm run build，再部署 dist。使用 GitHub 內建部署權限，前端不需要金鑰。
4. 開啟 deploy 工作傳回的網址，保留結尾斜線。逐一切換五個頁籤，重新整理並複習一張，再離線重開確認快取。更新後關閉所有舊分頁再開啟。
5. 可另將 Lexi-static.zip 解壓縮到任一 HTTPS 靜態網站目錄，保持 index.html、sw.js 與 assets 的相對位置。不可直接用 file:// 開啟。

## 本機開發及測試

使用 Node 24，執行 npm ci，再執行 npm run dev。正式版執行 npm run build。測試須先從專案根目錄執行 python3 -m http.server 4173 --bind 127.0.0.1，另一個終端執行 npm test。測試預設使用 /usr/bin/chromium，連到 /dist/ 模擬專案子目錄。僅正式版註冊 Service Worker。

## 資料與限制

- public/format.txt 是共用單字規範，public/example.json、public/example.csv 可直接匯入。支援手動匯入或公開 GitHub Raw JSON 自動合併，重新部署不會覆蓋本機資料。這是單向下載，未提供背景雙向同步。
- model.tsx 以 IndexedDB v1 的 lexicon 和 personal 分開存單字、個人資料。每次評分原子寫入卡片及歷史，以 revision 偵測分頁衝突。完整備份 v2 會包含所有庫和連結。還原支援 v1 與 v2，會取代目前所有庫。舊版資料首次寫入自動轉換。時區固定 UTC+8，依實際到期時刻選卡，每五秒與回到前景時更新。
- app.tsx 以 ts-fsrs 5.2.3 repeat 預覽、next 寫入，停用隨機間隔擾動，預設保留率 90%。retrievability 即時計算。一般練習不寫入正式歷史。考前模式以學測當天臺北上午八點估算回想率，由低至高排列已學卡，再帶入新字。未設定日期或已過期則以當下估算。Questions.tsx 是八道原創練習題，錯題限當輪重練。未使用付費 AI。
- 研究參考 https://github.com/ankitects/anki 的 rslib/src/scheduler/states/review.rs （AGPL-3.0-or-later），以及 https://github.com/open-spaced-repetition/fsrs4anki 的 fsrs4anki_scheduler.js （MIT）。僅研究評分及狀態，沒有移植兩者程式。實際排程函式庫 https://github.com/open-spaced-repetition/ts-fsrs （MIT），版本由 package-lock.json 鎖定。相依授權見 public/NOTICE.txt。

## 大考中心詞彙分級與抽字

`ceec.json` 取自財團法人大學入學考試中心基金會《高中英文參考詞彙表》111 學年度起適用（民國 109 年 7 月），書內頁 53–103。原詞表著作權屬該基金會，僅供非營利使用，轉載請註明出處，營利用途須事先取得書面授權。

6,008 個詞條依級別存放，斜線與括號明列的形式一併比對，同形詞取最低級別。以英文字形判斷，未區分個別詞義。可能相關字只做提示。私人詞庫、備份與 FSRS 資料格式不需修改。

每日新字與每輪額外學習優先抽取至少 75% 的表內字（無條件進位），其餘從全部剩餘候選字抽取。表內字不足就全部取用。先處理到期卡，複習不占新字額度。依臺北日期、詞庫名稱和穩定 ID 重現當日順序。更名、增刪詞條或更改上限可能改變尚未學習的清單。
