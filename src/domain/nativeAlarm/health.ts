import type {NativeAlarmPlan,NativePlanDiff} from './plan';
export type NativePlatform='ios'|'android';
export type NativeHealthState='Healthy'|'Needs Sync'|'Permission Required'|'Limited'|'Error';
export interface NativeCapabilities {platform:NativePlatform;mode:'alarmkit'|'ios-notification'|'android-exact';permission:'not-requested'|'authorized'|'denied';notification:'authorized'|'denied'|'not-requested';fullScreen?:'authorized'|'denied'|'unavailable';dnd?:'authorized'|'limited'|'unavailable';soundAvailable:boolean;bootResyncAt?:number;reason?:string}
export interface NativeAlarmHealth {state:NativeHealthState;capabilities:NativeCapabilities;desiredCount:number;scheduledCount:number;coverageThrough?:string;nextAlarmAt?:number;lastSyncAt?:number;lastSyncResult?:string;diff:NativePlanDiff}
export function assessNativeHealth(plan:NativeAlarmPlan,actualCount:number,diff:NativePlanDiff,capabilities:NativeCapabilities,lastSyncAt?:number,lastSyncResult?:string):NativeAlarmHealth{
 const changes=diff.add.length+diff.update.length+diff.cancel.length;let state:NativeHealthState=capabilities.permission!=='authorized'||capabilities.platform==='android'&&capabilities.notification!=='authorized'?'Permission Required':changes?'Needs Sync':'Healthy';
 if(state==='Healthy'&&(capabilities.mode==='ios-notification'||capabilities.fullScreen==='denied'||!capabilities.soundAvailable))state='Limited';
 if(lastSyncResult?.startsWith('Error'))state='Error';
 return {state,capabilities,desiredCount:plan.alarms.length,scheduledCount:actualCount,coverageThrough:plan.coverageThrough,nextAlarmAt:plan.alarms[0]?.triggerInstant,lastSyncAt,lastSyncResult,diff};
}
