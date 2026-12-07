# Phase 5 Task Checklist

依已確認規則：香港時區；一般 Duty 09:00；Special 預設 09:00 可自訂；開始前 12 小時顯示可關閉倒數；CD 僅前後一日；CR 共用 108 日 cycle，anchor 2027-03-11；只計實際休假月份。CR 改名但保留舊 storage discriminant，避免破壞歷史。

必要調整：新增純 cycle/date helpers 與修改資格驗證；不改 baseline 或 Base/Final 解析方式。既有不合新規則操作保留結果並提示，新增與取代須符合新規則。Optional profile/operation/demo 欄位沿用 DB v2，無破壞性 migration。Cycle 可算後續年份；不代表該年排班已確認。

- [x] Dashboard Snapshot：重用 calendar batch transaction
- [x] DateProvider / persistent Demo Today
- [x] Today Selector：沿用 Final reasons
- [x] Tomorrow Selector
- [x] Next Duty：今日與未來分開
- [x] Countdown：12h window + preference + Special start
- [x] Important Events：實際 Rota / DR / active operations
- [x] Next Alarm Eligibility：一般、Special、Alarm Off
- [x] Monthly Statistics：Final Duty/Off、實際 Rota、DR group、CD source off/CR target off
- [x] Widget Data Interface：同一 selectors
- [x] Home UI
- [x] Navigation：沿用 Calendar / Day Detail
- [x] Empty / Error / Unsupported
- [x] Demo integration / isolation
- [x] Responsive / Dark / accessibility
- [x] Phase 5 validation / browser / persistence
- [x] Phase 1–4 regression（CD fixtures 按新限制更新）

DR 跨月事件歸第一個實際休假更份月份，另一月份不重複。不假設每 cycle 強制一個 DR。停止於 Phase 5。
