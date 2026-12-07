# Phase 7 Task Checklist

開始改碼前已檢查 Phase 1–6 的 schedule、IndexedDB、History、Conflict、Undo、Calendar、Home 和統計。舊 FinalScheduleResolution 的 scalar Duty/Off 無法單獨表示 Special Duty + DSOA；會新增穩定 ID 的 effectiveWorkItems，保留舊 scalar 欄位的語義給既有資料和測試。新操作透過既有 operation / history 交易框架，不把規則寫在 React。IndexedDB 僅按需要升級，保留 live/demo 分庫與舊紀錄。

2027 Verified 原表中 5/4–5/6 的 9A 與其他 108 日 cycle 的同位置 9B 不一致；2027 照原表。推算選用其餘一致的 cycle，明標 Projected。跨年公眾假期不依 cycle 推算；若無官方 Holiday Provider，顯示未核實。

1. [x] Final Schedule multi-work model、相容 scalar。
2. [x] DSOA domain model、穩定 work ID。
3. [x] DSOA 正 R／First Off／Second Off 資格，排除人工 Off。
4. [x] DSOA 預設／自訂時間、跨午夜、24h 上限。
5. [x] Work timeline，包含 Normal/CD/CR/Special/DSOA。
6. [x] 重疊、前後 12h rest 軟警告。
7. [x] DSOA 可選 alarm；global/day suppression。
8. [x] DSOA add/edit/delete、History、targeted Undo。
9. [x] Time-off model、parentWorkItemId。
10. [x] 時段驗證、同 parent overlap hard reject／跨 parent 軟警告。
11. [x] 飯數純 selector，Special 不適用。
12. [x] Parent／CD／CR 依因果關係失效子項。
13. [x] Targeted Undo 只恢復該操作造成的失效項。
14. [x] DSOA／Time-off／Special Preview 與 warnings。
15. [x] CR 候選官方 Rota、對方 Rota 選單可留空。
16. [x] Calendar DSOA／Time-off／推算 badge，保留來源。
17. [x] Home 同日多工作、Next Actual Work。
18. [x] 月／108 日 Cycle／年統一 range 統計。
19. [x] 2027 anchor 的跨年 projection。
20. [x] Domain verificationStatus、所有關鍵 UI 推算標記。
21. [x] Official Source 對帳與 conflict report，舊 manual 保留。
22. [x] Holiday Provider interface，未核實未來假期不猜。
23. [x] 七類 Demo 情境。
24. [x] IndexedDB migration、live/demo 隔離與舊資料相容。
25. [x] validate:phase7。
26. [x] Phase 1–6 regression、build、瀏覽器／手動驗證（瀏覽器已驗部分情境；其餘按下列報告列作人工待核）。

風險重點：舊 Duty+Off=全部日期斷言只適用沒有 DSOA 的排班；同日多工作必須按類別分開計。Undo 依賴關係與新官方 Source 對帳不能靜默覆寫，需交易內驗證並保留因果 ID。
