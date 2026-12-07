# Phase 9 — Real Device Reliability + Native Alarm Strategy

**Status: implementation source and automated domain checks ready; native builds and physical reliability are not complete.** This is a development/debug implementation, not a claim that a locked or terminated phone has reliably sounded an alarm.

## 1. Completion

- Added Capacitor 8 to the existing React/Vite/TypeScript app and generated/synced both native projects. PWA remains available. Native detection prevents the Phase 8 browser scheduler and Service Worker registration in a Capacitor container.
- Kept BaseScheduleResolver, FinalScheduleResolver and `getEffectiveAlarmOccurrences()` as the sole schedule/eligibility path. A bounded 14-day, at most 32-item `NativeAlarmPlan` carries stable occurrence/OS IDs, Hong Kong trigger instant, work metadata, sound and snooze policy. A pure diff computes add/update/metadata/cancel.
- Added adapter/coordinator interfaces, desired-plan persistence, native event-journal import, 30-minute delivery-gap logic, health states, Settings resync/test controls, developer diagnostics and `runtimeSource` on the existing Alarm Log.
- Added conditional iOS AlarmKit and older-iOS notification source, plus Android AlarmManager/receiver/reboot/full-screen/notification source. These files have **not** passed SDK compilation or phone testing on this host.
- Added independent physical-device checklist. No physical box is checked.

## 2. Not Complete

- iOS project cannot be compiled or run: `xcodebuild` reports only `/Library/Developer/CommandLineTools`; no Xcode/iPhone SDK is installed or selected. `swiftc -frontend -parse` and plist/project-file lint pass, but they do not type-check AlarmKit/Capacitor SDK calls.
- Android project cannot be assembled or run: Android Studio/SDK is absent. Gradle wrapper attempted to download Gradle but sandbox DNS denied `services.gradle.org`; Java/Android APIs remain uncompiled.
- No simulator, emulator, physical iPhone or physical Android result exists. AlarmKit authorization/presentation, Android exact-alarm delivery, lock screen, silent/Focus/DND, Doze, reboot and OS Stop/Snooze still need actual observation.
- Native event journal and native scheduled-plan comparison have automated JS validation but no native integration pass. Native success must not be inferred from TypeScript tests.

## 3. Known Limitations

- The bounded plan covers up to 14 days/32 alarms. Opening/resuming the app refreshes the horizon; a device that remains unopened beyond coverage has no promised alarms after the shown date.
- Android has no general public API to enumerate all `AlarmManager` scheduled alarms. The adapter checks persisted manifest entries against matching pending intents; Alarm Health must be read as best available evidence, not a proof of physical delivery.
- Older iOS uses local notifications and is explicitly Limited; it cannot be treated as AlarmKit through Silent or Focus.
- Android full-screen intent and exact-alarm permissions are device/system dependent. When full-screen is denied, code uses an alarm notification; whether it appears and sounds as intended needs device testing.
- Native sound files are the existing PCM WAV assets. iOS copies them to Library/Sounds when available; Android bundles them in `res/raw`. Missing/unsupported resource behavior still requires native build and device validation.
- Native data is a fresh Capacitor local store. Browser PWA data is not migrated or synchronized.

## 4. Architecture / Native Plan

`FinalScheduleResolver → getEffectiveAlarmOccurrences() → NativeAlarmPlan → NativeAlarmCoordinator → NativeAlarmAdapter → AlarmKit / UNUserNotificationCenter / AlarmManager`.

Native code persists only an execution snapshot and event journal; it does not calculate Duty, Rota, CD, CR, DSOA, Special Duty or alarm eligibility. `occurrenceId` deterministically maps to a UUID-shaped `nativeId`. A version based on trigger, sound and visible alarm content causes actual presentation changes to update; projected→verified alone changes metadata without cancel/recreate. Domain writes commit first; a failed platform sync sets health to Error and queues a retry on a later app wake/60-second foreground timer.

## 5. iOS Implementation

`ios/App/App/NativeAlarmPlugin.swift` contains `#if canImport(AlarmKit)` and `#available(iOS 26.0, *)` handling, `NSAlarmKitUsageDescription`, authorization state, fixed absolute instants, system alarm listing, built-in sound mapping, Stop and one native five-minute Snooze via App Intents. Older iOS uses a bounded `UNUserNotificationCenter` fallback with Stop/Snooze actions. The source is registered through a custom Capacitor bridge view controller. Apple documents AlarmKit authorization, fixed alarms and system-managed presentation; final behavior awaits a matching SDK and device. [AlarmKit](https://developer.apple.com/documentation/alarmkit), [Apple AlarmKit guide](https://developer.apple.com/documentation/AlarmKit/scheduling-an-alarm-with-alarmkit).

## 6. Android Implementation

The Java adapter uses `AlarmManager.setAlarmClock`, checks `canScheduleExactAlarms()`, persists a native execution manifest, and receives triggers outside the WebView. A boot/time/permission receiver reschedules future entries. The receiver journals before showing a native full-screen alarm activity when permitted, otherwise a high-priority alarm notification. Built-in default/chime/pulse sounds use separate alarm-audio notification channels; Stop and Snooze are native actions, and Snooze schedules one second OS trigger five minutes later. These choices follow Android's exact-alarm and full-screen guidance but are not yet compiled or measured on a device. [Android exact alarms](https://developer.android.com/develop/background-work/services/alarms), [Android 14 full-screen intents](https://developer.android.com/about/versions/14/behavior-changes-14).

## 7. Automated Validation

- `npm run build`: passed (TypeScript and PWA bundle).
- `npm run validate:phase9`: passed: stable IDs, Normal/CD/CR/Special/DSOA selection, global pause/Alarm Off, Hong Kong instants across HK/Tokyo/London and London DST, diff/health states, journal dedupe, 29/30/31-minute policy, scheduler ownership and v4/v5→v6 data upgrades.
- `swiftc -frontend -parse` on iOS source, `plutil -lint` on iOS plist/project and XML lint on Android Manifest: passed. These are syntax checks only.

## 8. Native Build Results

| Target | Result | Meaning |
|---|---|---|
| `npx cap add/sync ios` | Passed | Xcode project and Web assets generated/synced; native code not compiled. |
| iOS simulator build | Blocked | Full Xcode/iPhone SDK absent; `xcodebuild` requires Xcode. |
| `npx cap add/sync android` | Passed | Android project and Web assets generated/synced; Java code not compiled. |
| Android debug assemble | Blocked | No Android SDK; Gradle distribution could not download inside sandbox. |

## 9. PWA Regression

Phase 1–8 validation commands all passed after the schema change. The latest PWA shell opened in the in-app browser at a separate local preview origin and showed the first-launch Setup Wizard. This is browser smoke testing, not real-device PWA background reliability testing.

## 10. Native Capability Matrix

| Capability | Automated/source status | Simulator/emulator | Physical device |
|---|---|---|---|
| iOS AlarmKit authorization/presentation | Conditional source; JS plan tests | Pending | Pending iPhone |
| Older iOS notification fallback | Source only | Pending | Pending older iPhone |
| Android exact alarm/permission | Source; pure health tests | Pending | Pending Android |
| Android full-screen/fallback | Source only | Pending | Pending Android |
| DND / Silent / Focus | Capability labels/source only | Pending | Pending both |
| Built-in sound and vibration | Resources bundled; no SDK run | Pending | Pending both |
| Native five-minute Snooze / Stop | Source; pure policy tests | Pending | Pending both |
| Android reboot restoration | Receiver source only | Pending | Pending Android |
| Hong Kong timezone / DST | Automated JS passed | Pending | Pending both |
| Offline OS delivery | No network dependency in plan; not delivered in test | Pending | Pending both |

## 11. Alarm Health Results

Automated checks distinguish Healthy (desired and observed match), Needs Sync (missing OS entry), Permission Required (denied exact/notification), Limited (older iOS/full-screen or sound limits), and Error. Native OS listing and permission transitions remain unverified. Settings shows runtime mode, permissions, next alarm, count, coverage date, last sync and a resync button; developer mode shows IDs/diff/journal.

## 12. Data / Schema Changes

IndexedDB version 6 adds a `nativePlan` store for the last successfully synced desired plan. The upgrade to version 6 adds `runtimeSource: 'pwa'` to older Alarm Log entries, including version 5 Phase 8 records; subsequent native entries retain `native-ios` or `native-android`. Native UserDefaults/SharedPreferences hold only execution snapshots and journal events. Reset cancels observed native alarms before clearing Web data. Existing 2027 baseline and schedule rules are unchanged.

## 13. Physical Device Verification

No physical device was connected or tested during this report. No claims are made for App swipe-away, lock screen, silent switch, Focus, DND, Doze, reboot, offline delivery, system UI action or actual audible alarm.

## 14. Physical Device Checklist

Use [the separate unchecked checklist](./phase-9-physical-device-checklist.md). Record iPhone and Android findings separately from simulator/emulator findings and from browser smoke tests.

## 15. Next Step

Install/select Xcode 26 with iPhone SDK and Android Studio/SDK, then compile both native targets and repair any SDK errors. Connect physical devices, run the checklist, and only then decide whether Phase 9 meets its reliability completion definition. No Phase 10 work has begun.
