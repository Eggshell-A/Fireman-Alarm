# Phase 8 Task Checklist — Alarm Runtime

此清單在修改程式前建立。Phase 8 沿用 Phase 1–7 的 FinalScheduleResolver、effectiveWorkItems、鬧鐘設定及 live/demo IndexedDB；不重寫排班規則。

## 架構與資料

- [x] 1. 建立獨立 Alarm Runtime domain/service 架構，React 只負責展示和操作。
- [x] 2. 建立單一 effective occurrence selector；Normal／CD／CR／Special／DSOA、全局暫停、Alarm Off、推算資料皆由既有 Final Schedule 判定。
- [x] 3. 建立短期 scheduler，按目前系統時間檢查到期事件。
- [x] 4. 初次載入、reload、focus、visibility、Service Worker 訊息及通知點擊時 reconcile。
- [x] 5. 實作 30 分鐘補響（含邊界）及逾時 Missed。
- [x] 6. 以穩定 occurrence ID 和持久化狀態防止重複觸發。
- [x] 7. 建立可持久化 Ring Session，保存響鈴時的顯示快照。
- [x] 8. 同分鐘事件合併為單一 Session。
- [x] 9. 後到事件加入現有 Session，維持第一個聲音。
- [x] 10. 建立優先顯示的 Ring Screen。
- [x] 11. 手機提供達門檻才停止的右滑操作。
- [x] 12. 提供清晰的按鈕、鍵盤與讀屏 Stop 後備操作。
- [x] 13. 建立 WAV loop Audio adapter，處理 autoplay 拒絕與手動啟動。
- [x] 14. 建立 Vibration adapter，支援、失敗、停止皆安全處理。
- [x] 15. 建立 Notification adapter，按權限 best effort 顯示及路由。
- [x] 16. 擴充 Service Worker 通知點擊／喚醒訊號；不宣稱可靠背景計時。
- [x] 17. Snooze 5 分鐘一次，混合不可 Snooze Session 只可 Stop。
- [x] 18. IndexedDB 保存 runtime、snooze、完成、Missed、Ring Session；reload 不重置。
- [x] 19. 同來源多分頁協調，只有 leader 播放聲音／震動。
- [x] 20. Special／DSOA 加明確「當日／翌日」鬧鐘日選擇與舊資料相容預設。
- [x] 21. Settings 與 Special／DSOA 提供不寫正式 Alarm Log 的 Test Alarm。
- [x] 22. 新增獨立 Alarm Log store 與「紀錄」分頁，維持原 History 語義。
- [x] 23. Settings 顯示 Supported／Limited／Unavailable 能力及 PWA 限制。
- [x] 24. Home Next Alarm 改用同一 occurrence selector，納入 snooze。
- [x] 25. Day Detail 使用共用 selector 顯示 runtime 摘要。
- [x] 26. 加入 12 種隔離 Demo／Developer 情境。
- [x] 27. 新增 `validate:phase8`，涵蓋 selector、生命週期、儲存與邊界。
- [x] 28. 執行 build、Phase 1–8 回歸及瀏覽器檢驗；Chrome DevTools Offline 模式下已確認 reload、IndexedDB、Service Worker 內置 WAV、Stop 與 Alarm Log 頁，之後已還原網路設定。

## 必要相容改動與風險

現有 `alarmDescription` 可判定大致資格，但將 Special／DSOA 鬧鐘扁平化，缺少 workItemId、工作類型及觸發日期，因此不能直接驅動 Runtime。會新增共用 occurrence selector，讓 Home 與 Day Detail 使用它；既有 Resolver 和 2027／跨年規則不改。`WorkAlarm` 加選填的 day selector；舊記錄以「當日」讀取，不改寫舊記錄。IndexedDB 版本由 3 升至 4，只新增 `runtime`、`alarmLogs` store；舊 Log 為空，無偽造遷移紀錄。主要風險是瀏覽器背景計時、autoplay、通知及震動限制；UI 與報告會清楚標示實際能力。
