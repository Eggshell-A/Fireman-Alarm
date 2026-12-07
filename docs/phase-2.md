# Phase 2 完成報告

## 1 完成內容

- 在既有 React/Vite/TypeScript、BaseScheduleResolver、IndexedDB repository 上增量擴充。2027 baseline、五月 9A 與未來 generator 介面保留，不加入跨年算法。
- FinalScheduleResolver 組合既有 BaseScheduleResolver；提供 original/system/manual/final、Rota match、理由、appliedOverrides、alarmSuppressed、Special Duty alarm reference。Base 頁仍可獨立核對。
- 依使用者本次明確確認讀表規則，使用 2027 已匯入格位的日期覆蓋，只在本隊 Base Duty 套用 Rota1/2。RotaSwap 候選使用 System Duty；CD 換去另外隊當值日。
- IndexedDB v2：保留 profiles（內含 RotaConfig）、overrides、history、notes、alarms、notifications，新增 demo metadata。舊 undone operation 遷移為 reverted；History 補 reverted 欄位。
- Change Duty、Rota Swap 以單一 operation ID 記錄兩日期；Special Duty 保存類型/備註/明確 unconfigured alarm 或 reference/custom 設定；Alarm Off 只抑制 alarm。
- History 記錄新增、取消 Alarm Off、指定 Undo，附 affectedDates、before/after summary、operation ID、reverted、sequence、createdAt。Undo 不刪歷史、不回滾其他操作、不提供 Redo。
- 統一 domain conflict：同日 Duty 修改互斥、Alarm Off 可共存；重複 Alarm Off 衝突。Undo 還原取消的 Alarm Off 時如已有新 suppression，回傳新舊操作、日期、原因及處理選項，不寫入。
- 操作在同一 readwrite transaction 讀取、驗證、提交 override/history。並行提交的重複 Duty 僅一筆成功。Profile 更新會檢查是否破壞有效操作。
- Notes 同日多條、CRUD，不改排班、不寫 History。
- Demo/live/validation 獨立資料庫，九個情境可載入/重設。Double Rota 為 A 隊 Rota1=5、Rota2=5B：2027-01-01 命中 primary，下一本隊 duty 2027-01-04 命中 secondary；無 doubleRota 硬設旗標。
- Developer Harness：設定、四類操作、取消、指定 Undo、Conflict JSON、Notes、情境、資料指紋、完整 Final Schedule。

## 驗證

`npm run build`、`npm run validate`、`npm run validate:phase2` 通過。

Phase 1：365 天、1,095 隊別結果、日期邊界/無效輸入/9A/未確認年份拒絕、原子交易回滾。Phase 2 自動化見 phase-2-validation.json，涵蓋 migration、配對日期效果、共存、Notes、重新開啟、選定舊 Undo、取消還原/衝突、並行交易、baseline 不變、九種 Demo。

真實瀏覽器（Codex in-app browser，production preview，http://127.0.0.1:4173）：載入「完整持久化」，User A/5/5B、4 個 overrides、4 個 History、2 條 Notes 顯示成功；reload 後保留。資料指紋驗證覆蓋 profile/rota、overrides、history、notes、alarms、notifications。

Offline 基本實測：首次 production 載入且 SW 已控制後停止 preview，curl 確認連接拒絕，再 reload；shell 成功且 IndexedDB 指紋前後一致。並實測離線 Undo CD 成功，後續 Swap/Special/Alarm 保留。

## 2 尚未完成

- 裝置完全斷網（飛航模式）與手機安裝 PWA 的 reload 尚未實測。已完成來源伺服器不可連線條件下的離線基本實測。
- 完整 Setup/Calendar/Day Detail/Home/Statistics/Alarm Manager/通知/Widget/部署等後續階段未開始。

## 3 已知限制

- 2028 以後仍拒絕無已確認 baseline 的日期。
- 瀏覽器顯示 navigator.onLine 只代表網路介面，停止伺服器時仍可能顯示在線；不影響離線快取測試。
- Special Duty alarm 在工作台使用 unconfigured placeholder；沒有實際 alarm 排程或通知。
- 不驗證 Swap 對方是否真的 Rota Off。Conflict 選項為 domain 回傳建議；目前由使用者保留現況、先 Undo 相關操作或另選日期，無自動覆蓋。
- 已有 Duty 操作的日期不允許再增加另一 Duty 操作；Alarm Off 與 Notes 不受此限制。Undo 取消 suppression 是可產生依賴衝突的明確例子。
- 修改已有操作使用指定 Undo 再新增；沒有原地覆寫編輯或 Redo。Profile 不允許造成既有操作失效。
- 原 repository 為內部低階介面；產品寫入應走 operations service，不得繞過 domain 檢查。
- 多分頁寫入由 IndexedDB 序列化；其他分頁畫面須 reload 取得更新。Demo 載入含多筆操作，請勿同時由多個分頁重設同一 Demo。
- 清除瀏覽器網站資料會清除本機資料；無 backend/cloud/匯出備份。

## 4 下一步

使用以下人工清單驗收 Phase 2；完成後停止，須使用者另行指示才開始 Phase 3。

## Phase 2 人工驗證清單

除隔離檢查外，使用 Demo 空間，先載入「完整持久化」（A / 5 / 5B）。每個獨立案例可重新載入以還原起點。

| 項目 | 操作 | 預期結果 |
|---|---|---|
| CD | 查詢 2027-01-07、01-02 | 01-07 System Duty→Final Off；01-02 Off→Duty；同一 operation ID |
| Swap | 查詢 01-01、01-10 | 01-01 primary Rota Off→Duty；01-10 Duty→Off；同一 ID |
| Special Duty | 查詢 01-03 | 原 Off→Duty，保留訓練類型，alarm=unconfigured |
| Alarm Off | 查詢 01-13 | Duty 保持 Duty，alarmSuppressed=true |
| Cancel Alarm Off | 點該筆「取消 Alarm Off」 | Duty 不變，suppression=false，新增 cancel-alarm-off History |
| History | 展開任一筆 | id、兩日期（適用時）、before/after、source ID、狀態齊全；Notes 不在內 |
| 指定 Undo | 對最舊 CD 點 Undo | 只 revert 該 CD，兩日期重新解析；Swap/Special/Alarm 保留；舊 History reverted，新 Undo History |
| Conflict | 完整情境重複新增 CD（01-07→01-02，B） | 回傳日期/新舊修改/原因/處理選項；不增加 operation/history |
| Undo Conflict | 載入 History / Undo，展開 Demo 結果 | 最後取消舊 Alarm Off 的 Undo 因新 Alarm Off 衝突被拒；現有 suppression 保留 |
| Notes | 同日新增兩條、編輯一條、刪除一條 | 多条可共存，History 數量與排班不變 |
| Demo | 逐一載入九個情境；切換 live 再切回 demo；重設 demo | live 不變；demo 可重設；Double Rota 顯示 01-01/01-04 真實匹配 |
| Reload Persistence | 完整情境記下指紋，點重新載入 | 等資料處理完成後，User/Rota、CD、Swap、Special、Alarm、History、Notes 與指紋一致 |
| Offline Reload | production 首次載入、SW 已控制後停止 preview，再 reload | shell 可開，資料指紋一致，IndexedDB 內容可讀；可補手機飛航模式測試 |

啟動：`npm run build` → `npm run preview -- --port 4173`。開發模式不作離線測試。更新快取時可能需等待 SW 更新後再 reload。
