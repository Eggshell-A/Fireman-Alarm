import type {ManualOverride} from '../types';
import {addDays,DAY_MS} from '../clock';
export const CYCLE_ANCHOR='2027-03-11';
export const CYCLE_DAYS=108;
/** Cycle arithmetic is independent of schedule availability; it never generates Duty data. */
export function cycleFor(date:string){
 const delta=(Date.parse(`${date}T00:00:00Z`)-Date.parse(`${CYCLE_ANCHOR}T00:00:00Z`))/DAY_MS;
 if(!Number.isInteger(delta))throw new Error('Cycle 日期無效');
 const index=Math.floor(delta/CYCLE_DAYS);return {index,start:addDays(CYCLE_ANCHOR,index*CYCLE_DAYS),end:addDays(CYCLE_ANCHOR,(index+1)*CYCLE_DAYS-1)};
}
export function operationRuleIssues(op:ManualOverride):string[]{
 if(op.type==='change-duty'&&![addDays(op.sourceDate,-1),addDays(op.sourceDate,1)].includes(op.targetDate))return ['CD 只可交換原 Duty 日期的前一天或後一天'];
 if(op.type==='rota-swap'&&cycleFor(op.originalRotaOffDate).index!==cycleFor(op.newRotaOffDate).index)return ['CR 的原 Rota 日及新休假日必須在同一個 108 日 cycle'];
 return [];
}
