import type {UserProfile,ManualOverride,HistoryEntry,Note,AlarmConfig,NotificationConfig,DemoMetadata,OfficialSourceRecord} from '../domain/types';
import type {RuntimeRecord,RuntimeSessionRecord,RuntimeMetaRecord,AlarmLogEntry} from '../domain/alarmRuntime/types';
import type {NativePlanRecord} from '../domain/nativeAlarm/plan';
export interface StoreRecords {profiles:UserProfile;overrides:ManualOverride;history:HistoryEntry;notes:Note;alarms:AlarmConfig;notifications:NotificationConfig;demo:DemoMetadata;official:OfficialSourceRecord;runtime:RuntimeRecord|RuntimeSessionRecord|RuntimeMetaRecord;alarmLogs:AlarmLogEntry;nativePlan:NativePlanRecord}
export type StoreName=keyof StoreRecords;
export type AppSchema= {[K in StoreName]:{key:string;value:StoreRecords[K]}};
export const DB_VERSION=6;
export const stores:readonly StoreName[]=['profiles','overrides','history','notes','alarms','notifications','demo','official','runtime','alarmLogs','nativePlan'];
export type DatabaseNamespace='live'|'demo'|'validation';
