# Lexi 3.7.1 架構

前端為 React、TypeScript、Vite 單頁 PWA。IndexedDB 支撐無網路學習，雲端同步、詞庫下載與推播是三條獨立流程。資料欄位見 [DATABASE_SCHEMA](DATABASE_SCHEMA.md)。

## 入口與畫面

- [index.html](index.html) 先顯示書本。[launch.css](launch.css) 與 [launch.ts](launch.ts) 在資料讀取及首次渲染期間銜接頁首，初次歡迎頁走淡出。新文件載入會播放，恢復既有分頁不重播。支援減少動態效果。
- [app.tsx](app.tsx) 呼叫 read 後建立 App。今日、單字庫、測驗、統計、設定共用目前詞庫。update 用寫入鎖及本機 revision 防止過期畫面覆蓋新資料。切換或匯入時注意目前詞庫和其他詞庫一起保存。
- [style.css](style.css) 使用動態視窗高度，main 獨立捲動，導覽或評級列占用底部獨立空間，避免鍵盤及長筆記重疊。統計清單有可收合標題。
- [build-cloud.mjs](build-cloud.mjs) 執行相對路徑建置。[cache.js](cache.js) 寫入 CSP 和 dist/sw.js，安裝時快取站內檔案，啟用時清理相同 scope 的舊快取。同源 GET 優先查快取。前端偵測控制器變更後提示重新開啟。離線資料與靜態快取分開。

## 學習與統計

1. [model.tsx](model.tsx) 的 day 採固定 UTC+8。每五秒及回前景更新時間，正式評級前再次檢查日期與清單。排除暫停和今日隱藏後，依實際到期時刻由早到晚排卡。
2. [ceec.ts](ceec.ts) 配合 ceec.json，按臺北日期、詞庫名稱和穩定 ID 重現抽樣。每日新字額度扣除當天首次學習的不重複 ID。每批優先抽至少 75% 表內字，無條件進位、數量不足再補。額外學習使用正式評級，不更改上限設定。
3. ts-fsrs 5.2.3 停用 fuzz，以 repeat 預覽、next 寫入。Again、Hard、Good、Easy 對應 1–4。保留率變更自後續評級生效。回想率即時計算。當日最後一筆有效評級可在同一工作階段復原。
4. 首頁完成數按當日不重複單字計，短期卡可再到期。統計圖按評級次數計。回想成功率排除首次學習，Hard 以上計成功。未來七天由明天起算，排除暫停卡。
5. 英中、中文回想、拼字、填空、易忘與考前練習不寫正式歷史。考前模式以臺北考試日 08:00 估算，未設定或已過期則用當下，先排回想率低的已學字再帶新字。[Questions.tsx](Questions.tsx) 內建八題，錯題只留當輪。

[自由練習](practice.ts) 只取每字最近四次正式評級。有 Again、至少兩次 Hard、回想機率低於 80%，或難度至少 7 且穩定度不足 21 天或回想機率低於 90% 時列入易忘。連續三次 Good 以上且回想機率至少 90% 時優先退出。填空依完整詞與片語比對常見規則與不規則變化，同一答案全部挖空，不同答案混用時跳題。翻面前隱藏發音。

## 資料流與故障邊界

| 流程 | 入口與觸發 | 寫入及限制 |
| --- | --- | --- |
| 詞條 | [Decks.tsx](Decks.tsx)、[privateFeed.ts](privateFeed.ts)、[markdown.tsx](markdown.tsx) | 公開 Raw JSON 或私人 main 根目錄 vocabulary.json 單向下載。自動模式在開啟詞庫、回前景、恢復連線檢查，操作中可暫停。依 baseline 保留本機修改及來源刪除的詞。手動匯入則依格式規範覆蓋同字欄位。 |
| 學習進度 | [cloud.tsx](cloud.tsx)、[snapshots.ts](snapshots.ts) | 登入並啟用後，變更約 850 ms 後、前景每 60 秒、恢復連線及回前景檢查。Realtime 僅提示新版本。翻卡遇遠端變動會延後合併，衝突暫停自動同步。 |
| 復原 | [Recovery.tsx](Recovery.tsx) | 預覽前檢查同步及版本。還原會取代整份資料，之後可能同步到其他裝置。操作前保留各裝置獨立備份。 |
| 每日推播 | [Reminders.tsx](Reminders.tsx)、[Edge Function](supabase/functions/lexi-reminders/index.ts)、[任務計算](supabase/functions/lexi-reminders/tasks.ts) | cron 每分鐘檢查，pg_net 喚起函式。依最後成功同步的指定詞庫計算待複習與新字，無任務即跳過。Service Worker 顯示通知，點擊後聚焦或開啟 Lexi。 |

## 多裝置合併

讀本機同步基準、目前本機狀態、最新遠端版本。reconcile 先按詞庫名稱配對，再依單字 ID 合併。設定逐欄比較，單方變更可採用。兩方新增同卡評級時，確認基準事件仍存在，按 eventId、單字、時間、評級與當次保留率核對，忽略重算的 FSRS 衍生值。兩邊僅追加時沿用基準卡，插入較早事件時從空卡按時間重播。缺 ID 的基準歷史直到最後一筆無 ID 事件須完整保留原前綴，缺保留率的事件重播時採合併後設定。時間衝突、事件內容不一致、撤銷與新增競爭時保留人工處理。見[交接案例](HANDOFF.md)。

[快照容量](capacity.ts) 以 UTF-8 估算 jsonb 文字，含結構空格與數字展開。設定頁顯示本機快照與最近成功時間，達 80% 提醒，送出前另檢查合併後大小。

合併有雲端差異時，以讀取的版本號呼叫 lexi_save。版本競爭時拒寫並重新檢查。前端套用需要更新的資料後才寫入同步基準。無法判定時提示詞庫或單字，使用者選「保留兩份」才保留遠端原名及本機副本。GitHub 的下載摘要與雲端進度訊息各自獨立。
