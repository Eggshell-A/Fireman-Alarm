import type {BaselineScheduleDay,DateKey,RotaCell} from '../types';
import type {FutureScheduleGenerator} from './baseSchedule';
import {addDays,DAY_MS} from '../clock';
import {parseDateKey} from '../validation/date';
import {baselineDays,rotaCells} from '../../data/baseline/2027';
import {CYCLE_DAYS} from './cycle';

// A complete 108-day verified run without the May 2027 9A source exception.
const anchor='2027-06-27',verified=new Map(baselineDays.map(d=>[d.date,d]));
const cells=new Map<DateKey,RotaCell>();
for(const c of rotaCells){let date=c.startDate;while(date<=c.endDate){cells.set(date,c);date=addDays(date,1);}}
function sourceDate(date:DateKey){const delta=(Date.parse(`${date}T00:00:00Z`)-Date.parse(`${anchor}T00:00:00Z`))/DAY_MS;return addDays(anchor,((delta%CYCLE_DAYS)+CYCLE_DAYS)%CYCLE_DAYS);}
export const projectedGenerator:FutureScheduleGenerator={
 ruleReference:'2027 PDF；以 2027-06-27 起的完整 108 日一致序列延伸（2027-05 9A 例外只在 verified 原表保留）',
 getDay(date){if(date.startsWith('2027-'))return;const source=verified.get(sourceDate(date));return source?{date,dutyTeam:source.dutyTeam,isPublicHoliday:false}:undefined;},
 getSourceCells(date){if(date.startsWith('2027-'))return [];const original=cells.get(sourceDate(date));if(!original)return [];return [{...original,id:`projected:${date}`,month:Number(date.slice(5,7)),startDate:parseDateKey(date),endDate:parseDateKey(date),page:0,bounds:[],rawSecondary:original.secondary.toLowerCase()}];}
};
export function datesForYear(year:number):DateKey[]{if(!Number.isInteger(year)||year<1900||year>2100)throw new Error('推算年份須在 1900–2100');let date=parseDateKey(`${year}-01-01`);const days:DateKey[]=[];while(date.startsWith(`${year}-`)){days.push(date);date=addDays(date,1);}return days;}
