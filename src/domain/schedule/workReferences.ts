import type {ManualOverride} from '../types';

// A replacement keeps its own history ID. Re-link only children of an identical
// work interval, including daily and split segments and their reversible records.
export function transferWorkReferences(ops:ManualOverride[],from?:ManualOverride,to?:ManualOverride){
 if(!from||!to||from.id===to.id)return ops;
 if(from.type==='special-duty'&&to.type==='special-duty'){
  if(from.date!==to.date||from.endDate!==to.endDate||(from.pattern??'continuous')!==(to.pattern??'continuous')||
     (from.startTime??'09:00')!==(to.startTime??'09:00')||(from.endTime??from.startTime??'09:00')!==(to.endTime??to.startTime??'09:00')||
     ((!from.endDate||from.pattern==='daily')&&(from.endNextDay??true)!==(to.endNextDay??true)))return ops;
 }else if(from.type==='dsoa'&&to.type==='dsoa'){
  if(from.date!==to.date||from.source!==to.source||from.startTime!==to.startTime||from.endTime!==to.endTime||from.endNextDay!==to.endNextDay)return ops;
 }else return ops;
 const move=(id:string)=>{
  const tail=id.slice(from.id.length);
  return id.startsWith(from.id)&&/^(?::\d{4}-\d\d-\d\d)?(?::after:-?\d+)?$/.test(tail)?to.id+tail:id;
 };
 return ops.map(op=>{
  if(op.type==='time-off'&&move(op.parentWorkItemId)!==op.parentWorkItemId)return {...op,parentWorkItemId:move(op.parentWorkItemId)};
  if(op.type==='vacation'&&move(op.workItemId)!==op.workItemId)return {...op,workItemId:move(op.workItemId)};
  return op;
 });
}
