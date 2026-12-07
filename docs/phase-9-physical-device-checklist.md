# Phase 9 Physical Device Verification Checklist

All boxes are intentionally unchecked. Record device model, OS version, app build, local date/time, permission state, observed trigger time and Alarm Log result for each run. A simulator, emulator or browser viewport cannot be recorded as a physical-device pass.

## Physical iPhone — iOS 26+ AlarmKit

Device/build: ______  iOS: ______  Tester/date: ______

- [ ] First launch / Setup Wizard creates independent native local data; PWA data is not silently imported.
- [ ] AlarmKit permission: not requested → authorized; denied case shows Permission Required and no false Healthy state.
- [ ] Test Native Alarm appears roughly one minute after scheduling through the OS, marked test and absent from formal Alarm Log.
- [ ] Lock screen and screen off: AlarmKit system presentation, bundled sound, label and app identity.
- [ ] Silent switch and Focus: record actual system presentation and sound, without assuming entitlement.
- [ ] App foreground, background and swipe away: record each outcome separately.
- [ ] Offline: pre-scheduled alarm still fires without network.
- [ ] First Snooze schedules exactly five minutes; second ring has Stop only.
- [ ] Stop from system UI persists event; reopening App imports one native Alarm Log row with actual times.
- [ ] Notification/system alarm interaction opens the matching alarm or schedule detail without a second PWA ring.
- [ ] Device restart, if relevant: record whether previously scheduled AlarmKit alarm remains.
- [ ] Device timezone Asia/Tokyo and Europe/London: Hong Kong 08:00 alarm fires at matching absolute instant; repeat near London DST boundary.
- [ ] Alarm Health compares desired vs system alarms, count, next time, coverage and last sync; resync repairs a safe mismatch.
- [ ] CD, CR, Alarm Off, Special Duty and DSOA edits change future OS alarms only; active alarm stays active.
- [ ] 29/30/31-minute recovery: catch-up through 30, Missed after 30; delivered event never causes duplicate catch-up.

## Older iPhone — local notification fallback

Device/build: ______  iOS: ______  Tester/date: ______

- [ ] App clearly labels notification fallback as Limited.
- [ ] Notification authorization denied/authorized states and system settings route are understandable.
- [ ] Bounded future pending notifications match desired plan; selected built-in sound or visible diagnostic fallback.
- [ ] Stop/Snooze notification actions persist and second notification has no Snooze.
- [ ] Silent switch and Focus limitations are recorded; do not claim AlarmKit behavior.

## Physical Android — exact alarm

Device/build: ______  Android/API: ______  Tester/date: ______

- [ ] Notification permission and exact-alarm access are checked independently; denying either does not show Healthy.
- [ ] Full-screen intent capability is checked on Android 14+; permitted path shows native alarm UI.
- [ ] Without full-screen permission, high-priority alarm notification appears and opens alarm UI when tapped.
- [ ] Test Native Alarm fires through AlarmManager after roughly one minute and is not a formal Alarm Log entry.
- [ ] Locked screen, background and recents swipe away: record each outcome separately.
- [ ] Settings → Force Stop tested separately from recents swipe; record actual OS behavior without promising delivery.
- [ ] Doze and offline: pre-scheduled exact alarm delivery observed.
- [ ] DND with/without user-granted policy access: record observed sound and capability label.
- [ ] First Snooze schedules one OS trigger five minutes later; second UI has Stop only.
- [ ] Stop/action event is in native journal before WebView opens; reopening imports one Alarm Log row.
- [ ] Reboot restores future manifest alarms; Alarm Health shows boot resync timestamp/diagnostic.
- [ ] Device timezone Asia/Tokyo and Europe/London, including DST: Hong Kong schedule instant remains stable.
- [ ] CD, CR, Alarm Off, Special Duty and DSOA edits diff-sync future AlarmManager entries.
- [ ] Alarm Health and manual resync reflect exact permission, notification, full-screen, DND, count and coverage.
- [ ] 29/30/31-minute recovery and native/PWA duplicate-prevention observed on device.

Keep simulator/emulator findings in a separate log, labeled **Simulator** or **Emulator**. None of the above is complete until a person has observed it on the named physical device.
