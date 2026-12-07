import {addDays} from '../clock';
import type {DateKey,Vacation,WorkItem} from '../types';
import {interval,workInterval} from './work';

export const vacationPeriods={
 full:{label:'24 小時',badge:'V',start:'09:00',end:'09:00',overnight:true,hours:24},
 early:{label:'12 小時 · 早半',badge:'早半V',start:'09:00',end:'21:00',overnight:false,hours:12},
 late:{label:'12 小時 · 夜半',badge:'夜半V',start:'21:00',end:'09:00',overnight:true,hours:12}
} as const;

export function vacationDetails(vacation:Vacation){
 if(vacation.period==='custom'&&vacation.startTime&&vacation.endTime)
  return {label:'自訂時段',badge:'自訂V',start:vacation.startTime,end:vacation.endTime,overnight:vacation.endNextDay===true};
 if(vacation.period==='custom')throw new Error('請填寫 Vacation 開始及結束時間');
 const period=vacationPeriods[vacation.period];
 if(!period)throw new Error('請選擇有效的 Vacation 時段');
 return period;
}
export function vacationWindow(vacation:Vacation){
 const period=vacationDetails(vacation);
 if(!period)throw new Error('請選擇有效的 Vacation 時段');
 return interval(vacation.date,period.start,period.end,period.overnight);
}

const dateFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit'});
const timeFormat=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Hong_Kong',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});

export function wholeShiftVacation(work:WorkItem,vacation:Vacation){
 return vacation.period==='full'&&work.kind==='specialDuty'&&work.date===vacation.date&&(!work.endDate||work.endDate<=addDays(work.date,1)&&workInterval(work).minutes<=1440);
}

export function remainingWork(work:WorkItem,date:DateKey,vacations:Vacation[]){
 if(!vacations.length)return [work];
 if(vacations.some(vacation=>wholeShiftVacation(work,vacation)))return [];
 const original=workInterval(work);
 let segments=[{start:original.start,end:original.end}];
 for(const vacation of vacations){
  const leave=vacationWindow(vacation);
  segments=segments.flatMap(segment=>{
   if(leave.start>=segment.end||leave.end<=segment.start)return [segment];
   return [
    {start:segment.start,end:Math.min(segment.end,leave.start)},
    {start:Math.max(segment.start,leave.end),end:segment.end}
   ].filter(part=>part.start<part.end);
  });
 }
 const continuous=original.minutes>1440;
 const windowStart=vacations.some(v=>v.date===date&&v.period!=='custom')?'09:00':'00:00';
 const currentDay=interval(date,windowStart,windowStart,true);
 return segments.filter(segment=>!continuous||segment.start<currentDay.end&&segment.end>currentDay.start).map(segment=>{
  const startDate=dateFormat.format(segment.start) as DateKey;
  const endDate=dateFormat.format(segment.end) as DateKey;
  return {...work,id:segment.start===original.start||work.kind==='normalDuty'&&segments.length===1?work.id:`${work.id}:after:${segment.start}`,
   vacationTargetId:work.id,date:startDate,startTime:timeFormat.format(segment.start),endTime:timeFormat.format(segment.end),
   endDate:work.endDate||endDate>addDays(startDate,1)?endDate:undefined,endNextDay:endDate!==startDate};
 });
}
