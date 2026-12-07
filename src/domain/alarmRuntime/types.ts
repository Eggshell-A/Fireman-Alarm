import type {AlarmConfig,DateKey,VerificationStatus} from '../types';
export type AlarmWorkType='Normal Duty'|'CD'|'CR'|'Special Duty'|'DSOA';
export interface EffectiveAlarmOccurrence {
 occurrenceId:string;sourceAlarmId:string;workItemId:string;scheduleDate:DateKey;triggerDateTime:number;triggerDate:DateKey;alarmLabel:string;alarmType:'normal'|'special'|'dsoa';workType:AlarmWorkType;workStartTime:string;workEndTime:string;workEndNextDay:boolean;sound:AlarmConfig['ringtone'];vibration:boolean;verificationStatus:VerificationStatus;snoozeMinutes:5;maxSnoozes:1;sourceOperationId?:string;test?:boolean;
}
export type RuntimeStatus='ringing'|'snoozed'|'stopped'|'missed';
export interface RuntimeRecord {id:string;occurrence:EffectiveAlarmOccurrence;status:RuntimeStatus;snoozedOnce:boolean;snoozeDueAt?:number;actualTriggerAt?:number;stoppedAt?:number;missedAt?:number;sessionId?:string}
export interface AlarmLogEntry {id:string;occurrence:EffectiveAlarmOccurrence;scheduledTrigger:number;actualTriggerAt?:number;snoozeDueAt?:number;stoppedAt?:number;snoozed:boolean;missed:boolean;status:RuntimeStatus;updatedAt:number;runtimeSource?:'pwa'|'native-ios'|'native-android'}
export interface RingSession {id:string;startedAt:number;occurrences:EffectiveAlarmOccurrence[];sound:AlarmConfig['ringtone'];test:boolean;joinedCount:number}
export interface RuntimeSessionRecord {id:'active-session';session:RingSession}
export interface RuntimeMetaRecord {id:'runtime-meta';lastReconciledAt:number}
