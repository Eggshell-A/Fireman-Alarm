import Foundation
import UIKit
import Capacitor
import UserNotifications
#if canImport(AlarmKit)
import AlarmKit
import ActivityKit
import SwiftUI
import AppIntents
#endif

private enum NativeStore {
    static let planKey = "fire-rota-native-plan"
    static let eventsKey = "fire-rota-native-events"
    static func plan() -> [[String: Any]] { UserDefaults.standard.array(forKey: planKey) as? [[String: Any]] ?? [] }
    static func save(_ plan: [[String: Any]]) { UserDefaults.standard.set(plan, forKey: planKey) }
    static func event(_ kind: String, alarm: [String: Any], detail: String? = nil) {
        var events = UserDefaults.standard.array(forKey: eventsKey) as? [[String: Any]] ?? []
        events.append(["eventId": UUID().uuidString, "occurrenceId": alarm["occurrenceId"] ?? "", "kind": kind,
                       "at": Date().timeIntervalSince1970 * 1000, "platform": "ios", "test": alarm["test"] ?? false,
                       "detail": detail ?? "", "occurrenceSnapshot": alarm["occurrenceSnapshot"] ?? [:]])
        UserDefaults.standard.set(events, forKey: eventsKey)
    }
    static func alarm(_ nativeId: String) -> [String: Any]? { plan().first { $0["nativeId"] as? String == nativeId } }
    static func update(_ nativeId: String, _ change: (inout [String: Any]) -> Void) {
        var entries = plan(); guard let index = entries.firstIndex(where: { $0["nativeId"] as? String == nativeId }) else { return }
        change(&entries[index]); save(entries)
    }
}

private func installBuiltInSound(_ key: String) -> String {
    let selected = ["default", "chime", "pulse"].contains(key) ? key : "default"
    let name = selected + ".wav"
    guard let source = Bundle.main.url(forResource: selected, withExtension: "wav", subdirectory: "public/sounds") else { return "" }
    let sounds = FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask)[0].appendingPathComponent("Sounds")
    try? FileManager.default.createDirectory(at: sounds, withIntermediateDirectories: true)
    let target = sounds.appendingPathComponent(name)
    if !FileManager.default.fileExists(atPath: target.path) { try? FileManager.default.copyItem(at: source, to: target) }
    return FileManager.default.fileExists(atPath: target.path) ? name : ""
}

#if canImport(AlarmKit)
@available(iOS 26.0, *)
private struct FireAlarmMetadata: AlarmMetadata { }

@available(iOS 26.0, *)
private enum FireAlarmKit {
    static func sound(_ key: String) -> AlertConfiguration.AlertSound {
        let name = installBuiltInSound(key)
        if !name.isEmpty { return .named(name) }
        return .default
    }
    static func schedule(_ alarm: [String: Any], second: Bool = false) async throws {
        guard let string = (second ? alarm["secondNativeId"] : alarm["nativeId"]) as? String,
              let id = UUID(uuidString: string), let instant = (second ? alarm["secondDueAt"] : alarm["triggerInstant"]) as? Double else { throw NSError(domain: "NativeAlarm", code: 1) }
        let stop = AlarmButton(text: "停止", textColor: .white, systemImageName: "stop.circle")
        let snooze = AlarmButton(text: "5 分鐘後再響", textColor: .white, systemImageName: "clock.arrow.circlepath")
        let alert = AlarmPresentation.Alert(title: LocalizedStringResource(stringLiteral: alarm["label"] as? String ?? "消防輪值鬧鐘"), stopButton: stop,
                                            secondaryButton: second ? nil : snooze,
                                            secondaryButtonBehavior: second ? nil : .custom)
        let attributes = AlarmAttributes<FireAlarmMetadata>(presentation: AlarmPresentation(alert: alert), tintColor: .red)
        let stopIntent = FireStopIntent(nativeId: alarm["nativeId"] as? String ?? "")
        let snoozeIntent = second ? nil : FireSnoozeIntent(nativeId: alarm["nativeId"] as? String ?? "")
        let configuration = AlarmManager.AlarmConfiguration<FireAlarmMetadata>.alarm(
            schedule: .fixed(Date(timeIntervalSince1970: instant / 1000)), attributes: attributes,
            stopIntent: stopIntent, secondaryIntent: snoozeIntent, sound: sound(alarm["soundKey"] as? String ?? "default"))
        try await AlarmManager.shared.schedule(id: id, configuration: configuration)
    }
}

@available(iOS 26.0, *)
private struct FireStopIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "停止消防輪值鬧鐘"
    @Parameter(title: "Alarm ID") var nativeId: String
    init(nativeId: String) { self.nativeId = nativeId }
    init() { self.nativeId = "" }
    func perform() async throws -> some IntentResult {
        if let alarm = NativeStore.alarm(nativeId) { NativeStore.event("stopped", alarm: alarm) }
        NativeStore.update(nativeId) { $0["stopped"] = true }
        return .result()
    }
}

@available(iOS 26.0, *)
private struct FireSnoozeIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "5 分鐘後再響"
    @Parameter(title: "Alarm ID") var nativeId: String
    init(nativeId: String) { self.nativeId = nativeId }
    init() { self.nativeId = "" }
    func perform() async throws -> some IntentResult {
        guard var alarm = NativeStore.alarm(nativeId), alarm["snoozedOnce"] as? Bool != true else { return .result() }
        NativeStore.event("snoozed", alarm: alarm)
        alarm["snoozedOnce"] = true
        alarm["secondDueAt"] = Date().addingTimeInterval(300).timeIntervalSince1970 * 1000
        alarm["secondNativeId"] = UUID().uuidString
        NativeStore.update(nativeId) { $0 = alarm }
        if let original = UUID(uuidString: nativeId) { try? AlarmManager.shared.stop(id: original) }
        try await FireAlarmKit.schedule(alarm, second: true)
        return .result()
    }
}
#endif

@objc(NativeAlarmPlugin)
public class NativeAlarmPlugin: CAPPlugin, CAPBridgedPlugin, UNUserNotificationCenterDelegate {
    public let identifier = "NativeAlarmPlugin"
    public let jsName = "NativeAlarm"
    public let pluginMethods: [CAPPluginMethod] = ["getCapabilities", "requestAuthorization", "listScheduled", "applyDiff", "cancel", "snooze", "stop", "readEventJournal", "acknowledgeEvents", "scheduleTestAlarm", "scheduleCatchUp", "requestReminderAuthorization", "syncReminders", "setAppearance"].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    override public func load() {
        let stop = UNNotificationAction(identifier: "FIRE_ROTA_STOP", title: "停止", options: [])
        let snooze = UNNotificationAction(identifier: "FIRE_ROTA_SNOOZE", title: "5 分鐘後再響", options: [])
        let center = UNUserNotificationCenter.current()
        center.setNotificationCategories([
            UNNotificationCategory(identifier: "FIRE_ROTA_FIRST", actions: [stop, snooze], intentIdentifiers: [], options: []),
            UNNotificationCategory(identifier: "FIRE_ROTA_SECOND", actions: [stop], intentIdentifiers: [], options: [])
        ])
        center.delegate = self
    }
    public func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        if let item = NativeStore.alarm(notification.request.identifier) { NativeStore.event("triggered", alarm: item) }
        completionHandler([.banner, .sound])
    }
    public func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler completionHandler: @escaping () -> Void) {
        let id = response.notification.request.identifier
        guard var item = NativeStore.alarm(id) else { completionHandler(); return }
        NativeStore.event("triggered", alarm: item)
        switch response.actionIdentifier {
        case "FIRE_ROTA_STOP":
            NativeStore.event("stopped", alarm: item)
            NativeStore.save(NativeStore.plan().filter { $0["nativeId"] as? String != id })
        case "FIRE_ROTA_SNOOZE" where item["snoozedOnce"] as? Bool != true:
            NativeStore.event("snoozed", alarm: item)
            item["snoozedOnce"] = true
            item["secondDueAt"] = Date().addingTimeInterval(300).timeIntervalSince1970 * 1000
            NativeStore.update(id) { $0 = item }
            Task { do { try await self.schedule(item) } catch { NativeStore.event("scheduling-error", alarm: item, detail: error.localizedDescription) } }
        default: break
        }
        completionHandler()
    }

    private func fallbackPermission(_ completion: @escaping (UNAuthorizationStatus) -> Void) {
        UNUserNotificationCenter.current().getNotificationSettings { completion($0.authorizationStatus) }
    }
    private func capabilities(_ call: CAPPluginCall) {
        fallbackPermission { status in
            let notification = status == .authorized || status == .provisional ? "authorized" : status == .denied ? "denied" : "not-requested"
            #if canImport(AlarmKit)
            if #available(iOS 26.0, *) {
                let state = AlarmManager.shared.authorizationState
                call.resolve(["platform": "ios", "mode": "alarmkit", "permission": state == .authorized ? "authorized" : state == .denied ? "denied" : "not-requested", "notification": notification, "soundAvailable": true])
                return
            }
            #endif
            call.resolve(["platform": "ios", "mode": "ios-notification", "permission": notification,
                          "notification": notification, "soundAvailable": true, "reason": "此 iOS／SDK 不支援 AlarmKit；通知受靜音與專注模式限制。"])
        }
    }
    @objc func setAppearance(_ call: CAPPluginCall) {
        let theme = call.getString("theme") ?? "light"
        DispatchQueue.main.async {
            (self.bridge?.viewController as? NativeAlarmViewController)?.applyAppearance(theme)
            call.resolve()
        }
    }
    @objc func requestReminderAuthorization(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { _, error in
            if let error = error { call.reject(error.localizedDescription) } else { call.resolve() }
        }
    }
    @objc func syncReminders(_ call: CAPPluginCall) {
        guard let reminders = call.getArray("reminders", JSObject.self) else { call.reject("Missing reminders"); return }
        let prefix = "fire-rota-reminder-"
        Task {
            do {
                let center = UNUserNotificationCenter.current()
                let existing = await center.pendingNotificationRequests()
                var wanted = Set<String>()
                for reminder in reminders {
                    guard let id = reminder["id"] as? String, id.hasPrefix(prefix),
                          let instant = reminder["triggerInstant"] as? Double,
                          let title = reminder["title"] as? String, let body = reminder["body"] as? String else {
                        throw NSError(domain: "NativeReminder", code: 1, userInfo: [NSLocalizedDescriptionKey: "提醒資料無效"])
                    }
                    wanted.insert(id)
                    let content = UNMutableNotificationContent()
                    content.title = title; content.body = body; content.sound = .default
                    var calendar = Calendar(identifier: .gregorian)
                    calendar.timeZone = TimeZone(secondsFromGMT: 0)!
                    var components = calendar.dateComponents([.year, .month, .day, .hour, .minute, .second], from: Date(timeIntervalSince1970: instant / 1000))
                    components.timeZone = calendar.timeZone
                    let request = UNNotificationRequest(identifier: id, content: content, trigger: UNCalendarNotificationTrigger(dateMatching: components, repeats: false))
                    try await center.add(request)
                }
                let obsolete = existing.map(\.identifier).filter { $0.hasPrefix(prefix) && !wanted.contains($0) }
                center.removePendingNotificationRequests(withIdentifiers: obsolete)
                call.resolve()
            } catch { call.reject(error.localizedDescription) }
        }
    }
    @objc func getCapabilities(_ call: CAPPluginCall) { capabilities(call) }
    @objc func requestAuthorization(_ call: CAPPluginCall) {
        #if canImport(AlarmKit)
        if #available(iOS 26.0, *) {
            Task { do { _ = try await AlarmManager.shared.requestAuthorization(); self.capabilities(call) }
                   catch { call.reject(error.localizedDescription) } }
            return
        }
        #endif
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { _, error in
            if let error = error { call.reject(error.localizedDescription) } else { self.capabilities(call) }
        }
    }
    @objc func listScheduled(_ call: CAPPluginCall) {
        #if canImport(AlarmKit)
        if #available(iOS 26.0, *) {
            guard AlarmManager.shared.authorizationState == .authorized else { call.resolve(["alarms": []]); return }
            do {
                let ids = Set(try AlarmManager.shared.alarms.map { $0.id.uuidString.lowercased() })
                let actual = NativeStore.plan().filter { entry in
                    let first = (entry["nativeId"] as? String ?? "").lowercased()
                    let second = (entry["secondNativeId"] as? String ?? "").lowercased()
                    return ids.contains(first) || ids.contains(second)
                }
                call.resolve(["alarms": actual]); return
            } catch { call.reject(error.localizedDescription); return }
        }
        #endif
        UNUserNotificationCenter.current().getPendingNotificationRequests { requests in
            let ids = Set(requests.map { $0.identifier });call.resolve(["alarms": NativeStore.plan().filter { ids.contains($0["nativeId"] as? String ?? "") }])
        }
    }
    private func schedule(_ alarm: [String: Any]) async throws {
        #if canImport(AlarmKit)
        if #available(iOS 26.0, *) { try await FireAlarmKit.schedule(alarm); return }
        #endif
        guard let id = alarm["nativeId"] as? String, let instant = alarm["triggerInstant"] as? Double else { throw NSError(domain: "NativeAlarm", code: 1) }
        let content = UNMutableNotificationContent();content.title = alarm["label"] as? String ?? "消防輪值鬧鐘"
        content.body = alarm["workType"] as? String ?? "當值提醒"
        let key = alarm["soundKey"] as? String ?? "default"
        let installed = installBuiltInSound(key)
        content.sound = installed.isEmpty ? .default : UNNotificationSound(named: UNNotificationSoundName(rawValue: installed))
        content.categoryIdentifier = alarm["snoozedOnce"] as? Bool == true ? "FIRE_ROTA_SECOND" : "FIRE_ROTA_FIRST"
        content.userInfo = ["nativeId": id, "occurrenceId": alarm["occurrenceId"] ?? ""]
        var calendar = Calendar(identifier: .gregorian);calendar.timeZone = TimeZone(secondsFromGMT: 0)!
        let due = alarm["secondDueAt"] as? Double ?? instant
        var components = calendar.dateComponents([.year,.month,.day,.hour,.minute,.second], from: Date(timeIntervalSince1970: due / 1000));components.timeZone = calendar.timeZone
        try await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: content, trigger: UNCalendarNotificationTrigger(dateMatching: components, repeats: false)))
    }
    private func cancelId(_ id: String) async throws {
        #if canImport(AlarmKit)
        if #available(iOS 26.0, *) {
            let manager = AlarmManager.shared
            let ids = [NativeStore.alarm(id)?["secondNativeId"] as? String, id].compactMap { $0 }
            for rawID in ids {
                guard let alarmID = UUID(uuidString: rawID) else {
                    throw NSError(domain: "NativeAlarm", code: 2, userInfo: [NSLocalizedDescriptionKey: "鬧鐘識別碼無效"])
                }
                guard try manager.alarms.contains(where: { $0.id == alarmID }) else { continue }
                do {
                    try manager.cancel(id: alarmID)
                } catch {
                    // The alarm may have ended since it was read.
                    if try manager.alarms.contains(where: { $0.id == alarmID }) { throw error }
                }
                guard try !manager.alarms.contains(where: { $0.id == alarmID }) else {
                    throw NSError(domain: "NativeAlarm", code: 3, userInfo: [NSLocalizedDescriptionKey: "iPhone 仍保留已要求取消的鬧鐘"])
                }
            }
            return
        }
        #endif
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: [id])
        let remaining = await center.pendingNotificationRequests()
        guard !remaining.contains(where: { $0.identifier == id }) else {
            throw NSError(domain: "NativeAlarm", code: 3, userInfo: [NSLocalizedDescriptionKey: "iPhone 仍保留已要求取消的通知"])
        }
    }
    @objc func applyDiff(_ call: CAPPluginCall) {
        guard let diff = call.getObject("diff") else { call.reject("Missing diff"); return }
        Task { do {
            var plan = NativeStore.plan()
            for id in diff["cancel"] as? [String] ?? [] {
                try await cancelId(id)
                plan.removeAll { $0["nativeId"] as? String == id }
                NativeStore.save(plan)
            }
            let changed = (diff["update"] as? [[String: Any]] ?? []) + (diff["add"] as? [[String: Any]] ?? [])
            for alarm in changed { guard let id = alarm["nativeId"] as? String else { continue }
                if plan.contains(where: { $0["nativeId"] as? String == id }) { try await cancelId(id) }
                try await schedule(alarm);plan.removeAll { $0["nativeId"] as? String == id };plan.append(alarm);NativeStore.save(plan)
            }
            for alarm in diff["metadata"] as? [[String: Any]] ?? [] { if let id = alarm["nativeId"] as? String,
                let index = plan.firstIndex(where: { $0["nativeId"] as? String == id }) { plan[index] = alarm } }
            NativeStore.save(plan);call.resolve()
        } catch { NativeStore.event("scheduling-error", alarm: ["occurrenceId": ""], detail: error.localizedDescription);call.reject(error.localizedDescription) } }
    }
    @objc func cancel(_ call: CAPPluginCall) {
        guard let id = call.getString("nativeId") else { call.reject("Missing ID"); return }
        Task {
            do {
                try await cancelId(id)
                NativeStore.save(NativeStore.plan().filter { $0["nativeId"] as? String != id })
                call.resolve()
            } catch { call.reject(error.localizedDescription) }
        }
    }
    @objc func stop(_ call: CAPPluginCall) { guard let id = call.getString("nativeId"), let alarm = NativeStore.alarm(id) else { call.reject("Missing ID");return }
        #if canImport(AlarmKit)
        if #available(iOS 26.0, *), let uuid = UUID(uuidString: id) { try? AlarmManager.shared.stop(id: uuid) }
        #endif
        NativeStore.event("stopped", alarm: alarm);call.resolve() }
    @objc func snooze(_ call: CAPPluginCall) { guard let id = call.getString("nativeId") else { call.reject("Missing ID");return }
        #if canImport(AlarmKit)
        if #available(iOS 26.0, *) { Task { do { _ = try await FireSnoozeIntent(nativeId: id).perform();call.resolve() } catch { call.reject(error.localizedDescription) } };return }
        #endif
        guard var item = NativeStore.alarm(id), item["snoozedOnce"] as? Bool != true else { call.reject("已使用貪睡");return }
        NativeStore.event("snoozed", alarm: item);item["snoozedOnce"] = true;item["secondDueAt"] = Date().addingTimeInterval(300).timeIntervalSince1970 * 1000;NativeStore.update(id) { $0 = item }
        Task { do { try await schedule(item);call.resolve() } catch { call.reject(error.localizedDescription) } } }
    @objc func readEventJournal(_ call: CAPPluginCall) { call.resolve(["events": UserDefaults.standard.array(forKey: NativeStore.eventsKey) ?? []]) }
    @objc func acknowledgeEvents(_ call: CAPPluginCall) { let ids = Set(call.getArray("eventIds", String.self) ?? []);let events = (UserDefaults.standard.array(forKey: NativeStore.eventsKey) as? [[String: Any]] ?? []).filter { !ids.contains($0["eventId"] as? String ?? "") };UserDefaults.standard.set(events, forKey: NativeStore.eventsKey);call.resolve() }
    @objc func scheduleTestAlarm(_ call: CAPPluginCall) { guard let alarm = call.getObject("alarm") else { call.reject("Missing test alarm");return }
        Task { do { try await schedule(alarm);call.resolve() } catch { call.reject(error.localizedDescription) } } }
    @objc func scheduleCatchUp(_ call: CAPPluginCall) { guard let alarm = call.getObject("alarm"), let id = alarm["nativeId"] as? String else { call.reject("Missing catch-up alarm");return }
        Task { do { try await schedule(alarm);NativeStore.update(id) { $0 = alarm };if NativeStore.alarm(id) == nil { NativeStore.save(NativeStore.plan() + [alarm]) };call.resolve() } catch { call.reject(error.localizedDescription) } } }
}
