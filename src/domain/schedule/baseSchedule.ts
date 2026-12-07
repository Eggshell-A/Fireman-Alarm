import type { BaselineScheduleDay, DateKey, RotaCell, ScheduleResolution } from '../types';
import { parseDateKey, parseTeam } from '../validation/date';
export interface BaselineProvider {getDay(date:DateKey):BaselineScheduleDay|undefined;getSourceCells(date:DateKey):readonly RotaCell[]}
/** Inject only after a concrete continuation rule has been confirmed. */
export interface FutureScheduleGenerator {readonly ruleReference:string;getDay(date:DateKey):BaselineScheduleDay|undefined;getSourceCells?(date:DateKey):readonly RotaCell[]}
export class BaseScheduleResolver {
 constructor(private readonly baseline:BaselineProvider,private readonly future?:FutureScheduleGenerator,private readonly holidays?:{get(date:DateKey):{status:'verified'|'unavailable';holiday?:unknown}}){}
 resolve(dateInput:string,teamInput:string):ScheduleResolution {
  const date=parseDateKey(dateInput),team=parseTeam(teamInput);
  const official=this.baseline.getDay(date);
  const day=official ?? this.future?.getDay(date);
  if(!day) throw new Error('此日期沒有已確認的基準資料；未啟用未來年份推算。');
  if(day.date!==date) throw new Error('基準日期不一致');
  parseTeam(day.dutyTeam);
  const state=day.dutyTeam===team?'Duty':'Off';
  const holiday=this.holidays?.get(date);
  return {date,phase:'base-only',timezone:'Asia/Hong_Kong',base:{dutyTeam:day.dutyTeam,userTeam:team,userBaseState:state},rota:{status:'not-evaluated',sourceCells:official?this.baseline.getSourceCells(date):this.future?.getSourceCells?.(date)??[]},manual:{status:'not-evaluated'},originalState:state,systemDefaultState:null,finalState:null,reason:state==='Duty'?'base-duty':'base-off',isPublicHoliday:holiday?.status==='verified'?Boolean(holiday.holiday):day.isPublicHoliday,verificationStatus:official?'verified':'projected',holidayStatus:holiday?.status==='verified'?'verified':official?'verified':'unavailable',trace:[{stage:'source',message:official?'2027 官方 PDF，每日直接讀取':'108 日循環推算，待官方核實'},{stage:'base',message:`${day.dutyTeam} 隊當值；${team} 隊基礎狀態為 ${state}`},{stage:'pending',message:'Rota 與人工修改尚未計算；此結果不可供鬧鐘決策使用。'}]};
 }
}
