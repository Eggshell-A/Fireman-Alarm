import raw from './baseline.json';
import type { BaselineScheduleDay, RotaCell, RotaNumber, RotaSuffix } from '../../../domain/types';
import { parseDateKey, parseTeam } from '../../../domain/validation/date';
export const baselineSource=Object.freeze(raw.source);
export const baselineDays:readonly BaselineScheduleDay[]=Object.freeze(raw.days.map(d=>Object.freeze({...d,date:parseDateKey(d.date),dutyTeam:parseTeam(d.dutyTeam)})));
export const rotaCells:readonly RotaCell[]=Object.freeze(raw.rotaCells.map(c=>{
 if(!/^[1-9]$/.test(c.primary)||! /^[1-9][A-D]$/.test(c.secondary)) throw new Error('Invalid baseline rota code');
 return Object.freeze({...c,startDate:parseDateKey(c.startDate),endDate:parseDateKey(c.endDate),primary:c.primary as RotaNumber,secondary:c.secondary as `${RotaNumber}${RotaSuffix}`,bounds:Object.freeze(c.bounds)});
}));
