# Phase 3 Task Checklist

開始前檢查：沿用 Phase 2 的 IndexedDB v2、profiles/alarms/notifications stores。毋須 schema migration 或重寫 Resolver。

身份修改限制：History 缺少完整 profile version，reverted operation 仍可能由取消的 Undo 恢復；更改 Team/Rota 會令舊記錄語義不明。因此只要存在任何 overrides/history，就限制身份修改，需 Reset App。UI 和 transaction 內都檢查；theme/tutorial 不屬身份變更。無資料時修改仍顯示確認警告。

- [x] 六步 Setup Wizard、逐步 validation、atomic completion、isOnboardingComplete。
- [x] Profile/Rota dropdown、uppercase、identity warning/lock。
- [x] Multiple alarms/time sort/name/enabled/builtin sound/vibration；last enabled warning 每次確認；固定 snooze。
- [x] 獨立 tomorrowDuty/doubleRota reminders、permission UI。
- [x] 手動 Light/Dark、IndexedDB persistence。
- [x] Capability：Notification/permission/vibration/audio/standalone/SW。
- [x] Reset 二次確認，清除 live/demo/validation 使用者 stores，回到 wizard。
- [x] Settings service、既有 repository/database integration；Resolver 不改。
- [x] Welcome/tutorial placeholder、navigation、Demo isolation、保留 developer pages。
- [x] 自動測試、Phase 1/2 regression、瀏覽器流程/reload/light-dark、人工清單。

非目標：Calendar/Home/Alarm Runtime/背景通知排程/Widget/部署。Phase 3 完成後停止。

詳細驗證條件及未實測項目見 phase-3.md。停止在 Phase 3。
