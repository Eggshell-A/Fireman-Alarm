export type Team = 'A' | 'B' | 'C';
export type DateKey = string & { readonly __dateKey: unique symbol };
export type RotaNumber = '1'|'2'|'3'|'4'|'5'|'6'|'7'|'8'|'9';
export type RotaSuffix = 'A'|'B'|'C'|'D';
export type RotaCode = RotaNumber | `${RotaNumber}${RotaSuffix}`;
export type DutyState = 'Duty'|'Off';
export type DutyReason = 'base-duty'|'base-off'|'rota'|'change-duty'|'rota-swap'|'special-duty';
export interface RotaConfig { primary:RotaNumber; secondary:{number:RotaNumber;suffix:RotaSuffix} }
export interface GlobalAlarmState {globallyPaused:boolean}
export interface UserProfile { id:'profile'; team:Team; timezone:'Asia/Hong_Kong'; rota:RotaConfig; setupCompleted:boolean; tutorialCompleted:boolean; theme:'light'|'dark'; countdownEnabled?:boolean; alarmPauseAccepted?:boolean; identityLockAccepted?:boolean; globalAlarmState?:GlobalAlarmState }
export type VerificationStatus='verified'|'projected';
export interface BaselineScheduleDay { readonly date:DateKey; readonly dutyTeam:Team; readonly isPublicHoliday:boolean }
export interface RotaCell { readonly id:string; readonly month:number; readonly startDate:DateKey; readonly endDate:DateKey; readonly primary:RotaNumber; readonly secondary:`${RotaNumber}${RotaSuffix}`; readonly rawSecondary:string; readonly page:number; readonly bounds:readonly number[] }
export interface ScheduleResolution {
 date:DateKey; phase:'base-only'; timezone:'Asia/Hong_Kong';
 base:{dutyTeam:Team;userTeam:Team;userBaseState:DutyState};
 rota:{status:'not-evaluated';sourceCells:readonly RotaCell[]};
 manual:{status:'not-evaluated'};
 originalState:DutyState; systemDefaultState:null; finalState:null;
 reason:DutyReason; isPublicHoliday:boolean;verificationStatus?:VerificationStatus;holidayStatus?:'verified'|'unavailable';
 trace:readonly {stage:string;message:string}[];
}
export interface AlarmConfig {id:string;name:string;time:string;enabled:boolean;ringtone:{kind:'builtin'|'system';id:string};vibration:boolean;snoozeMinutes:5;maxSnoozes:1}
export interface Operation {id:string;status:'active'|'reverted'|'undone'|'invalidated';createdAt?:string;replacedBy?:string;invalidatedByOperationId?:string;invalidationReason?:string}
export interface ChangeDuty extends Operation {type:'change-duty';sourceDate:DateKey;targetDate:DateKey;counterpartyTeam:Team;counterpartyName?:string}
export interface RotaSwap extends Operation {type:'rota-swap';rotaSlot:'primary'|'secondary';originalRotaOffDate:DateKey;newRotaOffDate:DateKey;counterpartyNameOrId?:string;counterpartyRota?:RotaCode}
export type AlarmDay='same-day'|'next-day';
export type WorkAlarm={mode:'unconfigured'}|{mode:'existing-alarm';alarmIds:string[];day?:AlarmDay}|{mode:'custom';config:AlarmConfig;day?:AlarmDay};
export interface SpecialDuty extends Operation {type:'special-duty';date:DateKey;endDate?:DateKey;pattern?:'continuous'|'daily';startTime?:string;endTime?:string;endNextDay?:boolean;dutyType?:string;recordUnit?:'days'|'hours';note?:string;alarm:WorkAlarm}
export type DsoaSource='正 R'|'CR'|'First Off'|'Second Off';
export interface Dsoa extends Operation {type:'dsoa';date:DateKey;source:DsoaSource;startTime:string;endTime:string;endNextDay:boolean;alarm?:WorkAlarm}
export interface TimeOff extends Operation {type:'time-off';purpose?:'earn'|'use';dailyRange?:boolean;creditedMinutes?:number;date:DateKey;endDate?:DateKey;parentWorkItemId:string;startTime:string;endTime:string;startNextDay:boolean;endNextDay:boolean}
export interface AlarmOverride extends Operation {type:'alarm-off';date:DateKey}
export interface Vacation extends Operation {type:'vacation';date:DateKey;workItemId:string;period:'full'|'early'|'late'|'custom';startTime?:string;endTime?:string;endNextDay?:boolean;eveningAlarm?:AlarmConfig}
export interface SickLeave extends Operation {type:'sick-leave';date:DateKey}
export type ManualOverride=SickLeave|Vacation|ChangeDuty|RotaSwap|SpecialDuty|AlarmOverride|Dsoa|TimeOff;
export interface WorkItem {id:string;kind:'normalDuty'|'specialDuty'|'dsoa';date:DateKey;endDate?:DateKey;startTime:string;endTime:string;endNextDay:boolean;sourceOperationId?:string;vacationTargetId?:string}
export interface HistoryEntry {id:string;operationId:string;operationType:ManualOverride['type']|'cancel-alarm-off'|'cancel-vacation'|'undo';affectedDates:DateKey[];beforeSummary:string;afterSummary:string;targetEntityIds:string[];undoStatus:'active'|'undone';undoOf?:string;createdAt:string;reverted?:boolean;sequence?:number;replacedBy?:string;replacedOperationIds?:string[];restoredInvalidations?:{id:string;by:string}[];invalidatedByOperationId?:string;invalidationReason?:string;baseVerificationStatus?:VerificationStatus}
export interface CustomEventDetails {
 name:string;endDate:DateKey;unit:'count'|'days'|'hours';note:string;
 timing?:{pattern:'continuous'|'daily';start:string;end:string;overnight:boolean};
}
export interface Note {kind?:'custom-action'|'custom-event';customEvent?:CustomEventDetails;id:string;date:DateKey;content:string;createdAt:string;updatedAt:string}
export interface NotificationConfig {id:'notifications';tomorrowDuty:{enabled:boolean;time:string};doubleRotaReminder:{enabled:boolean;time:string}}
export interface DeviceCapability {notificationsSupported:boolean;notificationPermission:string;vibrationSupported:boolean;audioSupported:boolean;isInstalledPwa:boolean;limitations:string[]}
export interface Holiday {date:DateKey;name?:string;source:string}
export interface OfficialSourceRecord {id:string;date:DateKey;day:BaselineScheduleDay;cells:RotaCell[];source:string;verifiedAt:string}
export interface DemoScenario {id:string;name:string;seed:string}

export interface FinalScheduleResolution extends Omit<ScheduleResolution,'phase'|'rota'|'manual'|'systemDefaultState'|'finalState'> {
 phase:'final'; team:Team; originalDutyState:DutyState; systemState:DutyState; finalDutyState:DutyState;
 systemDefaultState:DutyState; finalState:DutyState;
 rota:{status:'evaluated';sourceCells:readonly RotaCell[]};rotaMatch:('primary'|'secondary')[];
 manual:{status:'evaluated'};appliedOverrides:ManualOverride[];alarmSuppressed:boolean;reasons:string[];
 effectiveWorkItems:WorkItem[];
 specialDutyAlarm?:SpecialDuty['alarm'];
}
export interface DomainConflict {dates:DateKey[];oldModification:ManualOverride|null;currentModification:ManualOverride|null;reason:string;options:('keep-current'|'undo-dependent-first'|'choose-other-date')[]}
export type OperationResult={ok:true;historyId:string;preview?:{affectedDates:DateKey[];beforeSummary:string;afterSummary:string;invalidatedIds:string[];restoredIds:string[];warnings:string[]}}|{ok:false;conflicts:DomainConflict[]};
export interface DemoMetadata {id:'scenario';name:string;loadedAt:string;details:string[];today?:DateKey;time?:string}
