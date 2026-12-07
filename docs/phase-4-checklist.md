# Phase 4 Task Checklist

檢查：既有 Conflict API 沒有安全 replace。新增 domain plan + 原子 replacement commit；舊 operation/history 保留，標示 reverted/replacedBy，新 History 關聯 replacedOperationIds。Undo 新 replacement 僅撤銷新操作，不自動恢復舊操作（不提供 Redo）。

- [x] Month snapshot：一次 transaction 讀設定/operations/history/notes/alarms，批次 Resolver，無每格 query。
- [x] Month/Year navigation、swipe（向右下一月／向左上一月，依使用者明確規則）、unsupported year。
- [x] Final cell state、Rota/DR/manual/notes badges、收合 Legend、週末/既有 holiday 紅字。
- [x] Day Detail：來源鏈、原因、資格說明、Notes。
- [x] CD 表單、異隊、兩日期同一 operation。
- [x] Swap 由已匹配 slot 入口啟動，目標 domain 驗證；對方資料選填。
- [x] Special Duty：必須選現有 alarm 或有效 custom alarm；legacy unconfigured 明確提示。
- [x] Alarm Off/Cancel 確認、Notes CRUD。
- [x] 共用 Preview、before/after/原因/alarm impact/簡單 duty delta。
- [x] Conflict：保留或安全替換 preview；提交時 snapshot 與 domain 重驗。
- [x] History 關聯、Undo 後更新；Demo 隔離及情境入口。
- [x] Mobile/focus/Light-Dark 樣式與開發工作台已實作。
- [ ] 真實瀏覽器操作、手機視覺/手勢、reload/offline reload 實測：預覽連線被拒絕，尚未完成。
- [x] Phase 4 tests + Phase 1–3 regression，人工驗收文件。

不新增年份算法、不更改身份鎖定策略、不做 Phase 5/Alarm Runtime/部署。
