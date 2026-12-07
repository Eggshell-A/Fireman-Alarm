# Phase 9 Task Checklist — Real Device Reliability + Native Alarm Strategy

## Architecture review before implementation

Phase 8 `getEffectiveAlarmOccurrences()` already resolves eligibility from `FinalScheduleResolution` and `effectiveWorkItems`; `AlarmRuntimeEngine` owns browser timing, Ring Session and IndexedDB `runtime`/`alarmLogs`. The native boundary will be **shared JS domain → bounded `NativeAlarmPlan` → Capacitor adapter → OS scheduler**. Swift/Kotlin may persist and execute the supplied snapshot, but may not calculate duty, rota or alarm eligibility. Native event journal entries will be imported into the existing Alarm Log. Browser/PWA continues to use Phase 8; Capacitor must not start its browser scheduler.

Necessary refactor: extract platform-independent desired-plan/diff/health logic and add a runtime-source boundary around Phase 8 startup. This touches alarm types, app bootstrap, Settings and Alarm Log. IndexedDB needs a backward-compatible version bump for native sync metadata/source tagging; old records must remain readable. Risk: native OS permissions and scheduling can fail after domain changes, so sync is idempotent, reported as degraded and retried without reverting valid schedule edits. No changes to the 2027 source or Base/FinalScheduleResolver rules.

## Checklist

- [x] 1. Capacitor bootstrap around existing Vite build; retain PWA build.
- [x] 2. Native runtime detection and explicit PWA/native ownership.
- [x] 3. Shared, bounded `NativeAlarmPlan` from the existing effective occurrence selector.
- [x] 4. Native adapter interface: capabilities, authorization, sync/list/cancel, snooze/stop, reconcile, health.
- [x] 5. Native execution manifest persistence, with no duplicate schedule domain (source and JS checks; native runtime pending).
- [x] 6. Native event journal persisted before WebView callbacks and imported idempotently (source and JS checks; native runtime pending).
- [ ] 7. iOS AlarmKit adapter, conditional on actual SDK/OS availability.
- [ ] 8. Older iOS local-notification fallback with a bounded horizon and explicit limited status.
- [ ] 9. iOS AlarmKit authorization and clear usage text.
- [ ] 10. iOS AlarmKit presentation, Stop and single five-minute Snooze.
- [ ] 11. iOS health reconciliation against actual system scheduled alarms.
- [ ] 12. Android AlarmManager exact-alarm adapter.
- [ ] 13. Android exact-alarm permission/capability flow.
- [ ] 14. Android alarm BroadcastReceiver independent of WebView.
- [ ] 15. Android reboot restoration from persisted native manifest.
- [ ] 16. Android full-screen intent when permitted.
- [ ] 17. Android notification fallback when full-screen is unavailable.
- [ ] 18. Native Snooze reschedules a second OS trigger, once only.
- [ ] 19. Map existing built-in sound keys to native resources, with diagnostics/fallback.
- [x] 20. Keep Hong Kong trigger instants stable across device time zones/DST (JS validation; physical confirmation pending).
- [x] 21. Native Alarm Health states and desired-vs-OS comparison (JS validation; native OS comparison pending).
- [x] 22. Settings health summary and explicit resync action.
- [x] 23. Add immutable `runtimeSource` to existing Alarm Log entries; migrate old entries as PWA.
- [x] 24. Prove Capacitor does not start Phase 8's PWA scheduler/audio simultaneously (code path and JS validation; device confirmation pending).
- [ ] 25. Native Test Alarm scheduled briefly through the OS, excluded from ordinary Alarm Log (source present; OS delivery pending).
- [x] 26. Developer diagnostics: plan, OS IDs, diff, permission, journal, sync, source.
- [x] 27. iOS sync/build or accurately record toolchain limitation (sync and syntax pass; build blocked by missing Xcode/iPhone SDK).
- [x] 28. Android sync/build or accurately record toolchain limitation (sync pass; build blocked by missing Android SDK and Gradle download).
- [x] 29. Add and run `validate:phase9` for plan/diff/timezone/health/journal/ownership.
- [x] 30. Build and run Phase 1–8 regressions.
- [x] 31. Write an unchecked physical iPhone/Android verification checklist and Phase 9 report.

Items 7–19 remain unchecked because native source is written but cannot be SDK-compiled or exercised on a device here. Native delivery and the Phase 9 completion definition remain pending.

Native device outcomes are not checked by automated tests or browser viewport tests. Physical results will remain pending unless actually performed on the named device.
