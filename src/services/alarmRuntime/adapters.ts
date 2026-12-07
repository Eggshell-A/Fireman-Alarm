import {builtinSounds} from '../../domain/alarms';
import type {EffectiveAlarmOccurrence,RingSession} from '../../domain/alarmRuntime/types';
export class AlarmAudioAdapter {
 private audio?:HTMLAudioElement;error='';
 async play(id:string){this.stop();const sound=builtinSounds.find(s=>s.id===id)??builtinSounds[0];const audio=new Audio(sound.file);audio.loop=true;this.audio=audio;this.error='';try{await audio.play();return true;}catch(e){this.error=String(e);return false;}}
 stop(){if(this.audio){this.audio.pause();this.audio.currentTime=0;this.audio=undefined;}}
}
export class VibrationAdapter {
 private timer?:number;
 start(enabled:boolean){this.stop();if(!enabled||typeof navigator.vibrate!=='function')return false;try{navigator.vibrate([500,250,500]);this.timer=window.setInterval(()=>{try{navigator.vibrate([500,250,500]);}catch{}},1500);return true;}catch{return false;}}
 stop(){if(this.timer)clearInterval(this.timer);this.timer=undefined;try{navigator.vibrate?.(0);}catch{}}
}
export class AlarmNotificationAdapter {
 async show(session:RingSession){if(typeof Notification==='undefined'||Notification.permission!=='granted'||document.visibilityState==='visible')return false;
  const first=session.occurrences[0];const title=session.occurrences.map(o=>o.alarmLabel).join('、');const data={sessionId:session.id,occurrenceId:first.occurrenceId,scheduleDate:first.scheduleDate};
  try{if(navigator.serviceWorker?.ready){const registration=await navigator.serviceWorker.ready;await registration.showNotification(title,{body:`${first.workType} · ${first.scheduleDate}`,tag:`alarm-${session.id}`,data,requireInteraction:true});}else new Notification(title,{body:`${first.workType} · ${first.scheduleDate}`,data});return true;}catch{return false;}
 }
}
export function testOccurrence(alarm:import('../../domain/types').AlarmConfig):EffectiveAlarmOccurrence{const now=Date.now(),date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now)) as EffectiveAlarmOccurrence['scheduleDate'];return {occurrenceId:`test-${crypto.randomUUID()}`,sourceAlarmId:alarm.id,workItemId:'test',scheduleDate:date,triggerDate:date,triggerDateTime:now,alarmLabel:`測試 · ${alarm.name}`,alarmType:'normal',workType:'Normal Duty',workStartTime:'09:00',workEndTime:'09:00',workEndNextDay:true,sound:alarm.ringtone,vibration:alarm.vibration,verificationStatus:'verified',snoozeMinutes:5,maxSnoozes:1,test:true};}
