# Phase 2 Task Checklist

檢查結果：現有 BaseScheduleResolver 只計算 base；ScheduleResolution 的 rota/manual 未計算，finalState 為 null。保留此基礎入口，在同一 domain 新增 FinalScheduleResolver 組合既有結果。依本次使用者確認，2027 原始格位按日期覆蓋且只在本隊 duty opportunity 套用 Rota。保留五月 9A；不加入跨年算法。

- [x] Domain：operation active/reverted、Special Duty 類型/note/alarm placeholder、Final resolution、Conflict Result。
- [x] Storage：v2 migration、Demo metadata；profile 內的 RotaConfig 繼續原子儲存。既有六個 stores 保留。
- [x] Resolver：original/system/manual/final/reasons、Rota match、alarm suppression；Base immutable。
- [x] History/Undo：新增/取消/指定撤銷，原子提交，保留舊紀錄；無 Redo。
- [x] Conflict：同日語意判斷、Undo 後重驗其餘操作，衝突回傳日期/新舊修改/原因/選项。
- [x] Demo：分庫隔離、載入與重設，各操作/正常月/自然 Double Rota/衝突/Undo。
- [x] Harness：profile、操作、History/Undo、Notes CRUD、Demo、解析與持久化。
- [x] Persistence：真實瀏覽器 reload 核對 profile/rota/CD/swap/special/alarm/history/notes。
- [x] Offline reload：production shell 首次載入後離線 reload 與 IndexedDB 讀取。

必要調整：型別與 DB v2 增量 migration；無引擎重寫。風險：舊 undone 狀態遷移、History/operation 原子性、取消 Alarm Off 後 Undo 與新 suppression 的衝突、同時分頁修改。以 transaction 內讀取/檢查/寫入及回歸測試處理。Special Duty 鬧鐘為明確 placeholder，不推斷普通 Duty alarm。

Phase 2 完成後停止，Phase 3 UI/Alarm/部署不在範圍。

完成驗證與條件限制見 phase-2.md；已停在 Phase 2。
