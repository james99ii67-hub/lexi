# 資料與相容性契約

以 [model.tsx](model.tsx)、[snapshots.ts](snapshots.ts) 和 Supabase SQL 為準。產品 3.7.1、本機資料庫 v1、詞條格式 v1、完整備份 v2、雲端 schema 1 各自演進。

## 詞庫與卡片

- [Word 格式](public/format.txt) 是共用內容的唯一欄位規範。id 穩定，字形去頭尾空白並忽略大小寫，同字多義共用一張卡。不同詞庫各自保存記憶狀態。
- Deck 包含 name、words、cards、logs、settings，可含 holds 和 feed。Data 另有本機 revision、others。settings 含 limit、retention、exam、theme。上限 0–999，保留率 70–99%。holds 以單字 ID 對應 pause 或臺北日期。
- cards 依 ID 保存 ts-fsrs Card，含 due、last_review、stability、difficulty、state、reps、lapses 等。logs 每項包含 id 和 ReviewLog，3.7 新增 eventId 與當次 retention。舊紀錄可缺這兩欄。反序列化時只轉換指定日期欄位。每張卡 reps 須等於該字的歷史筆數。
- 詞庫匯出只含內容。完整備份為 JSON v2，含所有詞庫及來源設定，排除授權識別碼、登入及密鑰。restore 也接受 v1 單庫格式。完整備份含私人資料，應離線妥善保管。

## IndexedDB

資料庫 lexi，版本 1。下列鍵均為瀏覽器本機狀態。

| Object store | 鍵 | 內容 |
| --- | --- | --- |
| lexicon | words | active 詞條陣列與 rest 陣列，依序對應目前庫及 others |
| personal | data | 除 words 以外的詞庫狀態、其他庫與 revision |
| personal | cloud-anchor | account、雲端 revision、base 快照與 checked |
| personal | auth- 加來源識別碼 | 私人來源授權封裝，僅限該瀏覽器 |
| personal | recovery-index | 可還原副本的鍵、時間、庫數、單字數及評級數 |
| personal | daily-、restore-、sync- 前綴 | 依序保留 7 個有變更日的首次寫入前、3 次還原前、3 次套用雲端變更前快照 |

read 支援早期缺少 others 的單庫資料。write 在同一筆交易檢查舊 revision、寫入適用的安全副本、內容和個人資料。舊分頁寫入會被拒絕。checkpoint 另行核對本機 revision 後才更新 cloud-anchor。清除網站資料會一併刪除本機副本。

## Supabase

| 物件 | 結構與存取 |
| --- | --- |
| [public.lexi_versions](supabase/lexi.sql) | owner UUID 參照 auth.users，與 revision bigint 組成主鍵。payload jsonb 為 schema 1 和 decks，saved_at 為 timestamptz。RLS 的 lexi_read 限本人讀取。 |
| public.lexi_save | 已登入使用者傳 expected、snapshot。內部函式按帳號鎖定並比較最新版本，成功回傳新版號，競爭回傳 -1。每帳號保留最近 10 版。 |
| [supabase_realtime](supabase/realtime.sql) | publication 只列 owner、revision。前端按帳號訂閱 INSERT，再經 RLS 讀取新版。 |
| [public.lexi_reminders](supabase/reminders.sql) | endpoint text 主鍵，owner UUID 參照 auth.users，subscription jsonb、deck text、minute int、enabled boolean、handled date、tested timestamptz。啟用 RLS，訂閱由後端服務角色管理。 |

兩張表的 owner 均隨帳號刪除而級聯移除。雲端整份快照排除 feed 和裝置授權。localize 依同名詞庫接回本機來源。單版限制為 PostgreSQL 計算的 `octet_length(snapshot::text) <= 8000000`，超出即拒寫。序列化、字元及欄位均影響容量，不能用固定單字數換算。

提醒的 minute 為臺北當日 0–1439 分。lexi_claim_reminders 在排定時間起五分鐘內、同日範圍先標記 handled，再由 Edge Function 處理。3.7.1 在同一次領取內對網路失敗、408、429、5xx 最多重試兩次，間隔 1、2 秒並尊重 Retry-After，單筆預算 30 秒，不跨臺北日期重試。成功、無任務或永久錯誤即停止，404、410 清除失效訂閱。沿用每日通知標籤，逾時無法保證只送達一次。tested 用於測試通知節流。VAPID 私鑰與排程驗證資料只留後端。不得查詢或匯出 Vault 內容做交接。

## 變更前檢查

新環境依 README 與 [同步設定](public/sync.txt) 建置。現有環境先核對結構、權限及 migration 紀錄，勿直接重跑一次性 reminders.sql。資料異動要測試舊備份、日期往返、重複事件、跨帳號隔離、失敗交易及恢復流程。用測試專案或 PGlite，不使用真實學習紀錄。
