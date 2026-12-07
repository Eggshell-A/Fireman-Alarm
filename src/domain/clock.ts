import type {DateKey} from './types';
import {parseDateKey} from './validation/date';
import {validateTime} from './alarms';
import {hongKongToday} from './schedule/calendarView';
export const DAY_MS=86400000;
export const DUTY_START='09:00';
export function addDays(date:string,days:number):DateKey{return parseDateKey(new Date(Date.parse(`${parseDateKey(date)}T00:00:00Z`)+days*DAY_MS).toISOString().slice(0,10));}
export function atHongKong(date:string,time:string){parseDateKey(date);validateTime(time);return Date.parse(`${date}T${time}:00+08:00`);}
export interface DateProvider {now():number}
export const liveClock:DateProvider={now:()=>Date.now()};
export function fixedClock(date:string,time='12:00'):DateProvider{const instant=atHongKong(date,time);return {now:()=>instant};}
export function clockToday(clock:DateProvider){return hongKongToday(new Date(clock.now()));}
