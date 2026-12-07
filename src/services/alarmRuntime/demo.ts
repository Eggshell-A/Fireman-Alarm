import {atHongKong} from '../../domain/clock';
import {datesForYear} from '../../domain/schedule/projection';
import {finalScheduleResolver} from '../schedule';
import {demoProfile,resetDemo} from '../demo';
import {openAppDatabase} from '../../storage/db';
import type {AlarmConfig,ManualOverride} from '../../domain/types';
import {getEffectiveAlarmOccurrences} from '../../domain/alarmRuntime/occurrences';
import type {RuntimeRecord} from '../../domain/alarmRuntime/types';
export const alarmDemoScenarios=['Normal 即時響鈴','同分鐘兩個鬧鐘','後到鬧鐘加入','Snooze 後第二次響','30 分鐘內補響','超過 30 分鐘錯過','Special Duty 鬧鐘','DSOA 鬧鐘','推算日期鬧鐘','全局暫停','單日 Alarm Off','自動播放受阻提示','震動不支援檢查'] as const;
const normal:AlarmConfig={id:'demo-normal',name:'上班鬧鐘 1',time:'06:30',enabled:true,ringtone:{kind:'builtin',id:'default'},vibration:true,snoozeMinutes:5,maxSnoozes:1};
export async function loadAlarmRuntimeDemo(name:string){if(!alarmDemoScenarios.includes(name as typeof alarmDemoScenarios[number]))throw new Error('未知 Demo 情境');
 await resetDemo();const db=await openAppDatabase('demo');try{
  const profile={...demoProfile,tutorialCompleted:true,globalAlarmState:{globallyPaused:name==='全局暫停'}};await db.put('profiles',profile);await db.put('alarms',normal);
  if(name==='同分鐘兩個鬧鐘')await db.put('alarms',{...normal,id:'demo-second',name:'上班鬧鐘 2',ringtone:{kind:'builtin',id:'chime'}});
  if(name==='後到鬧鐘加入')await db.put('alarms',{...normal,id:'demo-later',name:'五分鐘後鬧鐘',time:'06:35',ringtone:{kind:'builtin',id:'pulse'}});
  const ops:ManualOverride[]=[];let date='2027-01-07',time='06:30';
  if(name==='Special Duty 鬧鐘'){date='2027-01-02';time='20:00';ops.push({id:'demo-special',status:'active',type:'special-duty',date:date as never,startTime:'21:00',endTime:'09:00',endNextDay:true,alarm:{mode:'custom',day:'same-day',config:{...normal,id:'demo-special-alarm',name:'Special Duty 鬧鐘',time}}});}
  if(name==='DSOA 鬧鐘'){date='2027-01-03';time='08:00';ops.push({id:'demo-dsoa',status:'active',type:'dsoa',date:date as never,source:'Second Off',startTime:'09:00',endTime:'21:00',endNextDay:false,alarm:{mode:'custom',day:'same-day',config:{...normal,id:'demo-dsoa-alarm',name:'DSOA 鬧鐘',time}}});}
  if(name==='推算日期鬧鐘'){date=datesForYear(2028).find(d=>finalScheduleResolver.resolve(d,profile).systemState==='Duty')!;}
  if(name==='單日 Alarm Off')ops.push({id:'demo-alarm-off',status:'active',type:'alarm-off',date:date as never});
  for(const op of ops)await db.put('overrides',op);
  const at=atHongKong(date,time);let now=at;
  if(name==='30 分鐘內補響')now=at+29*60000;
  if(name==='超過 30 分鐘錯過')now=at+31*60000;
  if(name==='Snooze 後第二次響')now=at+5*60000;
  const alarms=await db.getAll('alarms');const occurrences=getEffectiveAlarmOccurrences([finalScheduleResolver.resolve(date,profile,ops)],alarms,profile.globalAlarmState.globallyPaused);const occurrence=occurrences[0];
  if(name==='Snooze 後第二次響'&&occurrence){const record:RuntimeRecord={id:occurrence.occurrenceId,occurrence,status:'snoozed',snoozedOnce:true,snoozeDueAt:now,actualTriggerAt:at};await db.put('runtime',record);}
  await db.put('runtime',{id:'runtime-meta',lastReconciledAt:at-60000});
  await db.put('demo',{id:'scenario',name,loadedAt:new Date().toISOString(),details:[`Runtime Demo：${name}`,`模擬香港時間 ${new Date(now).toISOString()}`,name==='自動播放受阻提示'?'播放限制提示為開發模擬；實際瀏覽器限制依裝置。':''],today:date as never,time:new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Hong_Kong',hour:'2-digit',minute:'2-digit',hour12:false}).format(now)});
  return now;
 }finally{db.close();}
}
