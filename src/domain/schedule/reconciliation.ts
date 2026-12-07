import {baselineDays,rotaCells} from '../../data/baseline/2027';
import {BaseScheduleResolver,type BaselineProvider} from './baseSchedule';
import {FinalScheduleResolver} from './finalSchedule';
import {projectedGenerator} from './projection';
import type {BaselineScheduleDay,DateKey,DomainConflict,Holiday,ManualOverride,OfficialSourceRecord,RotaCell,UserProfile,VerificationStatus} from '../types';

/** An official source may be plugged in without changing the bundled 2027 PDF. */
export interface OfficialScheduleSource extends BaselineProvider {readonly name:string}
export interface HolidayProvider {get(date:DateKey):{status:'verified'|'unavailable';holiday?:Holiday}}
export const bundledHolidayProvider:HolidayProvider={get(date){const day=baselineDays.find(d=>d.date===date);return day?{status:'verified',...(day.isPublicHoliday?{holiday:{date,source:'2027 PDF'}}:{})}:{status:'unavailable'};}};
export interface SourceDifference {date:DateKey;oldBase:{team:string;rota:string[];status:VerificationStatus};newOfficialBase:{team:string;rota:string[]};manualOperationIds:string[];expectedEffect:string;conflicts:DomainConflict[]}
export function reconcileOfficialSource(official:OfficialScheduleSource,dates:DateKey[],profile:UserProfile,operations:ManualOverride[],current:OfficialSourceRecord[]=[]){
 if(dates.some(d=>d.startsWith('2027-')))throw new Error('2027 已由內置 PDF 核實；不得以新來源覆蓋原表');
 const bundled=new Map(baselineDays.map(d=>[d.date,d]));
 const stored=new Map(current.map(r=>[r.date,r]));
 const oldBase=new BaseScheduleResolver({getDay:d=>stored.get(d)?.day??bundled.get(d),getSourceCells:d=>stored.get(d)?.cells??rotaCells.filter(c=>c.startDate<=d&&d<=c.endDate)},projectedGenerator);
 const officialResolver=new BaseScheduleResolver({getDay:d=>official.getDay(d)??stored.get(d)?.day??bundled.get(d),getSourceCells:d=>official.getDay(d)?official.getSourceCells(d):stored.get(d)?.cells??rotaCells.filter(c=>c.startDate<=d&&d<=c.endDate)},projectedGenerator);
 const oldFinal=new FinalScheduleResolver(oldBase),newFinal=new FinalScheduleResolver(officialResolver);
 const differences:SourceDifference[]=[];
 for(const date of dates){const supplied=official.getDay(date);if(!supplied)continue;
  const old=oldBase.resolve(date,profile.team),next=officialResolver.resolve(date,profile.team);
  const signature=(cells:readonly RotaCell[])=>cells.map(c=>`${c.primary}/${c.secondary}`);
  const oldCodes=signature(old.rota.sourceCells),newCodes=signature(next.rota.sourceCells);
  if(old.base.dutyTeam===next.base.dutyTeam&&JSON.stringify(oldCodes)===JSON.stringify(newCodes))continue;
  const impacted=operations.filter(o=>o.status==='active'&&(o.type==='change-duty'?[o.sourceDate,o.targetDate].includes(date):o.type==='rota-swap'?[o.originalRotaOffDate,o.newRotaOffDate].includes(date):o.date===date));
  const conflicts=impacted.flatMap(op=>{
   const found=newFinal.conflicts(op,profile,operations.filter(o=>o.id!==op.id),true);
   if(op.type==='alarm-off'&&!newFinal.resolve(date,profile,operations.filter(o=>o.id!==op.id)).effectiveWorkItems.length)found.push({dates:[date],oldModification:op,currentModification:null,reason:'新官方排班下此日沒有工作，Alarm Off 失去對象',options:['keep-current','undo-dependent-first','choose-other-date']});
   return found;
  });
  let expectedEffect:string;try{const before=oldFinal.resolve(date,profile,operations),after=newFinal.resolve(date,profile,operations);expectedEffect=`${before.finalDutyState} → ${after.finalDutyState}；工作 ${before.effectiveWorkItems.length} → ${after.effectiveWorkItems.length}`;}catch(e){expectedEffect=`重新解析需處理：${(e as Error).message}`;}
  differences.push({date,oldBase:{team:old.base.dutyTeam,rota:oldCodes,status:old.verificationStatus??'projected'},newOfficialBase:{team:next.base.dutyTeam,rota:newCodes},manualOperationIds:impacted.map(o=>o.id),expectedEffect,conflicts});
 }
 return {resolver:newFinal,differences,requiresReview:differences.some(d=>d.manualOperationIds.length>0||d.conflicts.length>0)};
}
export function fixtureOfficialSource(days:BaselineScheduleDay[],cells:RotaCell[]):OfficialScheduleSource {const map=new Map(days.map(d=>[d.date,d]));return {name:'test fixture',getDay:d=>map.get(d),getSourceCells:d=>cells.filter(c=>c.startDate<=d&&d<=c.endDate)};}
