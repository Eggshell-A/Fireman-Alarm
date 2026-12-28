import type {SpecialDuty} from '../types';
import {affectedDates} from './finalSchedule';
import {formatDuration,specialDutyMinutes} from './work';

export function statLabel(label:string){
 return label==='Claim Time-off'?'Claim Time-off（賺取）':label==='Time-off'?'Time-off（扣減）':label;
}

export function specialTotals(stats:{specialDutyDays:number;specialDutyMinutes:number}){
 const units=[];
 if(stats.specialDutyDays)units.push(stats.specialDutyDays+' 天');
 if(stats.specialDutyMinutes)units.push(formatDuration(stats.specialDutyMinutes));
 return units.join(' · ');
}

export function specialDetail(op:SpecialDuty){
 const start=op.startTime??'09:00',end=op.endTime??start,overnight=op.endNextDay??true;
 const period=op.pattern==='daily'
  ?`${op.date} 至 ${op.endDate??op.date} · 每日 ${start}–${overnight?'翌日 ':''}${end}`
  :`連續 · ${op.date} ${start} – ${op.endDate??(overnight?'翌日':op.date)} ${end}`;
 const quantity=op.recordUnit==='days'?`${affectedDates(op).length} 天`:formatDuration(specialDutyMinutes(op));
 return {title:op.dutyType||'Special Duty',period,quantity};
}
