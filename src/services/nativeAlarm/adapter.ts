import type {NativeReminder} from '../../domain/nativeAlarm/reminders';
import type {NativeAlarmPlan,NativePlannedAlarm,NativePlanDiff,NativeScheduledAlarm} from '../../domain/nativeAlarm/plan';
import type {NativeCapabilities,NativeAlarmHealth} from '../../domain/nativeAlarm/health';
import type {NativeAlarmEvent} from '../../domain/nativeAlarm/journal';
export interface NativeAlarmAdapter {
 getCapabilities():Promise<NativeCapabilities>;
 requestReminderAuthorization?():Promise<void>;
 syncReminders?(reminders:NativeReminder[]):Promise<void>;
 requestAuthorization():Promise<NativeCapabilities>;
 listScheduled():Promise<NativeScheduledAlarm[]>;
 syncAlarmPlan(plan:NativeAlarmPlan,diff:NativePlanDiff):Promise<void>;
 cancel(nativeId:string):Promise<void>;
 snooze(nativeId:string):Promise<void>;
 stop(nativeId:string):Promise<void>;
 reconcile(plan:NativeAlarmPlan):Promise<NativeAlarmHealth>;
 getHealth():Promise<NativeAlarmHealth|undefined>;
 readEventJournal():Promise<NativeAlarmEvent[]>;
 acknowledgeEvents(eventIds:string[]):Promise<void>;
 scheduleTestAlarm(alarm:NativePlannedAlarm):Promise<void>;
 scheduleCatchUp(alarm:NativePlannedAlarm):Promise<void>;
}
