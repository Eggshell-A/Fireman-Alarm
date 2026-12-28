import type {AlarmConfig,SpecialDuty} from './types';
export const builtinSounds=[{id:'default',name:'清晨鈴聲',file:'/sounds/default.wav'},{id:'chime',name:'柔和鐘聲',file:'/sounds/chime.wav'},{id:'pulse',name:'節奏提示',file:'/sounds/pulse.wav'}] as const;
export function validateTime(time:string){if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw new Error('請選擇有效時間（00:00–23:59）');}
export function validateAlarm(a:AlarmConfig){
 validateTime(a.time);if(!a.id||!a.name.trim()||typeof a.enabled!=='boolean'||typeof a.vibration!=='boolean'||a.snoozeMinutes!==5||a.maxSnoozes!==1||a.ringtone.kind!=='builtin'||!builtinSounds.some(s=>s.id===a.ringtone.id))throw new Error('鬧鐘設定無效；請選擇名稱、內置聲音及有效開關');
}

/** Preserve an existing activity alarm choice when opening its editor. */
export function initialWorkAlarmMode(alarm:import('./types').WorkAlarm|undefined):'none'|'existing-alarm'|'custom'{
 if(alarm?.mode==='existing-alarm')return 'existing-alarm';
 if(alarm?.mode==='custom')return 'custom';
 return 'none';
}

// Legacy single-shift records have a separate next-day selector.
export function specialAlarmBeforeStart(op:SpecialDuty,time:string){
 if(op.alarm.mode!=='unconfigured'&&op.alarm.day==='next-day')return !op.endDate;
 return time<(op.startTime??'09:00');
}
