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
  for(const day of days){
   if(day.effectiveWorkItems.some(work=>work.date===day.date))add('tomorrow-duty',day.date,settings.tomorrowDuty.time,'明日當值',`${day.date} 有工作安排，請查看輪值。`);
  }
 }
 return reminders.sort((a,b)=>a.triggerInstant-b.triggerInstant||a.id.localeCompare(b.id)).slice(0,28);
}
