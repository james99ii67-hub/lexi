# Lexi 3.7 交接

## 從這裡接手

Lexi 服務臺灣高中生的學測英文複習。現階段以個人使用為主，常在 iPhone 和 iPad 之間切換。優先順序是保存進度、準確選卡、減少每日安排時間。使用者可請 ChatGPT 在另外授權的私人儲存庫整理詞條，Lexi 再下載。公開程式庫只放示例與程式。

- [GitHub](https://github.com/james99ii67-hub/lexi) 的產品基準為 [main 的 b0903cb](https://github.com/james99ii67-hub/lexi/commit/b0903cb5bbcc41bd126253089797608b0de23e63)。package.json 的 1.0.0 是套件欄位，產品沿革見 [CHANGELOG](CHANGELOG.md)。
- 本次文件位於 `docs/lexi-3.7-handoff`。尚未合併時，請從此分支另開工作分支並先比較最新 main。若已合併，改以最新 main 為起點。先閱讀 [AGENTS](AGENTS.md) 和 [本機測試方式](README.md)。
- [正式站](https://james99ii67-hub.github.io/lexi/) 的前端由 GitHub Pages 提供。Supabase 負責帳號、進度和每日通知。GitHub 私人詞庫只提供詞條。新 Codex 專案的連接器權限需重新確認。

## 交接核對範圍

| 對象 | 結果與證據 |
| --- | --- |
| 正式前端 | 本次查得遠端 main 與本機基準相同。[發布工作](https://github.com/james99ii67-hub/lexi/actions/runs/52285261340) 先前成功。首頁和 sw.js 同列 index-CVgkPb7C.js、index-B9aSlBpF.css，兩個公開檔與本機既有 dist 逐位元組相符。這組檔名只適用該次發布。 |
| Supabase 唯讀核對 | 兩張表欄位、RLS、lexi_read、Realtime 欄位均符合 [資料契約](DATABASE_SCHEMA.md)。儲存函式含大小與版本保留限制。提醒函式狀態 ACTIVE，閘道 JWT 關閉，cron 每分鐘執行且最近一次成功。未比對線上函式全部原始碼。 |
| 本次重跑 | node ceec.test.mjs 通過。另以臨時合成資料驗證舊紀錄加 86 次評級的重疊合併、去重、交換順序、重跑與設定衝突，均通過。臨時腳本未納入版本庫。 |
| 3.7 開發期測試 | 建置、npm test、升級、PGlite 權限與版本、提醒模擬均曾通過。雲端還原預覽曾逾時一次，加入同步與預覽互斥後，重建模擬站再跑 cloud.test.mjs、recovery.test.mjs 通過。本次文件整理未重跑完整套件。 |
| 尚待驗證 | 真實兩裝置的歷史是否收斂、正式 Realtime 端到端送達、iOS 主畫面收件、圖示及動畫。排程成功不代表手機收件。未讀取使用者詞庫、評級內容或裝置資料。 |

## 3.7.1 本機接手狀態

工作分支 `fix/lexi-3.7.1` 由文件分支 6c3cae3 建立，當時 main 仍為 b0903cb。[回歸測試](stability.test.mjs) 先重現下列失敗，再驗證合併事件與整張卡等同按時間重播。其餘變更見[變更紀錄](CHANGELOG.md)。以上線上驗證僅適用 3.7。

## 3.7 原始案例

曾有一台裝置顯示已同步、另一台顯示同步衝突。舊版確切觸發原因未確認。3.7 改善單輪合併，仍有下列**已用合成資料重現**的多輪問題。建議先將案例寫入版本控制內的測試。

1. 同一張新卡、共同空歷史。A 在 10:00:10 按 Good 並上傳，A 的同步基準為 [A1]。
2. B 曾在離線時於 10:00:00 按 Good。B 上線合併並上傳 [B1, A1]。因時間排序，A1 的 FSRS 衍生欄位已重算。
3. A 尚未下載這個版本，在 10:11:10 再按 Good。本機為 [A1, A2]。三筆各有穩定且不同的 eventId。
4. 用 snapshots.ts 的 reconcile 傳入 A 的基準、本機、雲端。3.7 回傳 null，理由為「複習歷史曾被修改或還原」。目標是 [B1, A1, A2] 各一次，排程等於按時間重播。另測真正的刪除或復原仍須保護。

若使用者遇到實際衝突，先讓兩端分別匯出完整備份並停止交替作答，確認相同帳號、庫名、版本及訊息。若已選「保留兩份」，原名通常是雲端版本，本機副本另存。勿按單字總數或單一日期判定哪份可刪。後續依 [ROADMAP](ROADMAP.md) 安排，未經授權不要替使用者合併真實資料。
