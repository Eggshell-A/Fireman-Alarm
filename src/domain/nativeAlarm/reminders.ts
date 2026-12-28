import {addDays,atHongKong} from '../clock';
import type {DateKey,FinalScheduleResolution,NotificationConfig} from '../types';

export interface NativeReminder {
 id:string;
 kind:'tomorrow-duty';
 targetDate:DateKey;
 triggerInstant:number;
 title:string;
 body:string;
}

/** A bounded plan leaves room for alarm notifications on iOS 18. */
export function buildReminderPlan(days:FinalScheduleResolution[],settings:NotificationConfig,now:number):NativeReminder[]{
 const end=now+14*86400000;
 const reminders:NativeReminder[]=[];
 function add(kind:NativeReminder['kind'],targetDate:DateKey,time:string,title:string,body:string){
  const triggerInstant=atHongKong(addDays(targetDate,-1),time);
  if(triggerInstant>now&&triggerInstant<=end)reminders.push({id:`fire-rota-reminder-${kind}-${targetDate}`,kind,targetDate,triggerInstant,title,body});
 }
 if(settings.tomorrowDuty.enabled){
  // Vacation can move the first remaining work to the next calendar date.
  // A continuous shift may also appear in several roster rows.
  const dates=new Set(days.flatMap(day=>day.effectiveWorkItems.map(work=>work.date)));
  for(const date of dates)add('tomorrow-duty',date,settings.tomorrowDuty.time,'明日當值',`${date} 有工作安排，請查看輪值。`);
 }
 return reminders.sort((a,b)=>a.triggerInstant-b.triggerInstant||a.id.localeCompare(b.id)).slice(0,28);
}
