import {addDays,atHongKong,DAY_MS} from '../clock';
import type {CustomEventDetails,DateKey,Note} from '../types';
import {parseDateKey} from '../validation/date';
import {formatDuration,interval} from './work';

export interface CustomEventDraft extends Omit<CustomEventDetails,'endDate'|'timing'> {
 date:string;
 endDate:string;
 timing?:CustomEventDetails['timing'];
}

export function customEventTotals(date:DateKey,event:CustomEventDetails){
 const elapsedDays=(atHongKong(event.endDate,'00:00')-atHongKong(date,'00:00'))/DAY_MS;
 if(elapsedDays<0)throw new Error('結束日期不可早於開始日期');
 const days=elapsedDays+1;
 const timing=event.timing;
 if(!timing){
  if(event.unit==='hours')throw new Error('按時數計算時，請填寫開始及結束時間');
  return {days,minutes:0};
 }
 if(timing.pattern==='daily'){
  return {days,minutes:days*interval(date,timing.start,timing.end,timing.overnight).minutes};
 }
 const start=atHongKong(date,timing.start);
 const end=atHongKong(event.endDate,timing.end);
 if(end<=start)throw new Error('結束日期及時間必須晚於開始');
 return {days,minutes:(end-start)/60000};
}

export function validateCustomEvent(draft:CustomEventDraft){
 const date=parseDateKey(draft.date);
 const name=draft.name.trim();
 if(!name)throw new Error('請輸入事項名稱');
 const event:CustomEventDetails={name,endDate:parseDateKey(draft.endDate),unit:draft.unit,timing:draft.timing,note:draft.note.trim()};
 customEventTotals(date,event);
 return {date,event};
}

export type CustomEventNote=Note&{customEvent:CustomEventDetails};
export function isCustomEvent(note:Note):note is CustomEventNote{
 return note.kind==='custom-event'&&Boolean(note.customEvent);
}
export function customEventEnd(note:CustomEventNote){
 const {endDate,timing}=note.customEvent;
 return timing?.pattern==='daily'&&timing.overnight&&timing.end!=='00:00'?addDays(endDate,1):endDate;
}
export function customEventsInRange(notes:Note[],start:string,end:string){
 return notes.filter(isCustomEvent).filter(note=>note.date>=start&&note.date<=end).sort((a,b)=>a.date.localeCompare(b.date)||a.createdAt.localeCompare(b.createdAt));
}
export function summarizeCustomEvents(events:CustomEventNote[]){
 let days=0,minutes=0;
 for(const note of events){
  const totals=customEventTotals(note.date,note.customEvent);
  if(note.customEvent.unit==='days')days+=totals.days;
  if(note.customEvent.unit==='hours')minutes+=totals.minutes;
 }
 return {days,minutes};
}
export function customEventDisplay({date,customEvent:event}:CustomEventNote){
 const totals=customEventTotals(date,event);
 const timing=event.timing;
 const dates=date===event.endDate?date:`${date} 至 ${event.endDate}`;
 const period=timing?.pattern==='daily'?`${dates} · 每日 ${timing.start}–${timing.overnight?'翌日 ':''}${timing.end}`:
  timing?`${date} ${timing.start} – ${event.endDate} ${timing.end}`:dates;
 return {period,quantity:event.unit==='days'?`${totals.days} 天`:event.unit==='hours'?formatDuration(totals.minutes):'1 次'};
}
