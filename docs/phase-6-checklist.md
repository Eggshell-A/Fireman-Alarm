# Phase 6 Task Checklist

本清單已在使用者選擇 A 前提供；A 確認後開始實作。Phase 6 完成後停止。

## 架構檢查與必要調整

- 延續 BaseScheduleResolver、FinalScheduleResolver、IndexedDB v2、既有 operation 與 History；2027 baseline 不變。
- CR 原有驗證偏重 System Duty：補上原始 Watch、目前 Final Duty、同 cycle 及排班衝突判斷，UI 和儲存共用 domain 方法。既有舊操作仍保留，既有覆核採相容模式；不自動改寫歷史。
- GlobalAlarmState 是 UserProfile 內的獨立可選設定，缺值等於未暫停；不修改任何 alarm.enabled，不需 schema migration。與同 profile 的偏好一樣，按 live/demo 分庫持久化。儲存身份時保留最新 pause 值，避免舊畫面覆寫。
- 月統計抽成同一 range selector；年份直接解析全年。沿用 DR 首個實際休假日、CD source、CR destination 的歸屬規則。
- History 的 before/after JSON 只在 presentation 層解析，保留原始資料和 Undo transaction。未知舊摘要顯示缺少摘要，不猜測。
- 風險：新 CR 不能選到已休假的日期；新選單比舊版嚴格。全局 flag 加入既有 snapshot token，使舊預覽在設定改變後會要求重新預覽。
- 確認 A：Special Duty 自訂／明確引用的鬧鐘獨立於一般 enabled，再套用 global pause 和 day Alarm Off。

## 實作清單

- [x] CR presentation rename，內部 rota-swap / RotaSwap 保留。
- [x] CR domain eligibility + UI 合法候選日期 + transaction 再驗證。
- [x] Next Rota 共用 Final effective Rota helper，獨立首頁卡及 Day Detail 導航。
- [x] Calendar 日期格去除 Alarm Off badge，維持 Duty / Special / Notes 等資訊。
- [x] GlobalAlarmState model 與持久化。
- [x] Settings 全部暫停確認／恢復。
- [x] Day Detail 當日鬧鐘 switch，一般與 Special 共用，Off 無 switch。
- [x] Records Page：統計／歷史紀錄。
- [x] range-based statistics selector。
- [x] 月／年完整八項統計、單位、未支援年份提示。
- [x] 可讀 History、實際操作順序、不顯示操作時間、多日期明細。
- [x] 指定 Undo 確認、保留其他操作、Conflict UI、不提供 Redo。
- [x] Home 統計重用相同 selector。
- [x] Widget summary 反映全局 pause，無有效 Next Alarm。
- [x] 新增 Demo「全局鬧鐘暫停」「紀錄與統計」。
- [x] Persistence、Reset、Demo/live 隔離自動驗證。
- [x] validate:phase6：domain、transaction、rendered UI。
- [x] Phase 1–5 regression 與 build。
- [x] 新版瀏覽器互動、Reload、Light/Dark、手機／桌面版驗證：2026-10-07 完成，見 phase-6.md。

非必要的 Calendar Next Rota accent highlight 暫不加入；Next Rota 首頁卡提供直接日期導航。沒有改寫日期／跨年排班算法。
