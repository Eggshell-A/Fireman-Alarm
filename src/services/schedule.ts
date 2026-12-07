import holidays from '../data/holidays/hk-1823.json';
import { baselineDays,rotaCells } from '../data/baseline/2027';
import { BaseScheduleResolver } from '../domain/schedule/baseSchedule';
import {projectedGenerator} from '../domain/schedule/projection';
import type {OfficialSourceRecord,DateKey} from '../domain/types';
import type {HolidayProvider} from '../domain/schedule/reconciliation';
const days=new Map(baselineDays.map(day=>[day.date,day]));
let official=new Map<DateKey,OfficialSourceRecord>();
export function activateOfficialSource(records:OfficialSourceRecord[]){if(records.some(r=>r.date.startsWith('2027-')||r.day.date!==r.date||r.id!==r.date))throw new Error('官方來源日期無效或試圖覆蓋 2027 PDF');official=new Map(records.map(r=>[r.date,r]));}
const holidayDates=new Map(holidays.holidays.map(holiday=>[holiday.date,holiday.name]));
export const holidayProvider:HolidayProvider={get(date){if(holidays.coveredYears.includes(Number(date.slice(0,4)))){const name=holidayDates.get(date);return {status:'verified',...(name?{holiday:{date,name,source:'香港政府 1823'}}:{})};}const source=official.get(date);if(source)return {status:'verified',...(source.day.isPublicHoliday?{holiday:{date,source:source.source}}:{})};const bundled=days.get(date);return bundled?{status:'verified',...(bundled.isPublicHoliday?{holiday:{date,source:'2027 PDF'}}:{})}:{status:'unavailable'};}};
export const baseScheduleResolver=new BaseScheduleResolver({getDay:date=>official.get(date)?.day??days.get(date),getSourceCells:date=>official.get(date)?.cells??rotaCells.filter(cell=>cell.startDate<=date && date<=cell.endDate)},projectedGenerator,holidayProvider);
import {FinalScheduleResolver} from '../domain/schedule/finalSchedule';
export const finalScheduleResolver=new FinalScheduleResolver(baseScheduleResolver);
