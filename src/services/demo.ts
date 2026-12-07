import {addDays} from '../domain/clock';
import {openAppDatabase} from '../storage/db';
import {stores} from '../storage/schema';
import {baselineDays} from '../data/baseline/2027';
import type {UserProfile,ManualOverride,DateKey} from '../domain/types';
import {finalScheduleResolver as resolver} from './schedule';
import {saveProfile,changeOperation,saveNote} from './operations';
import {planModification} from '../domain/schedule/modification';
export const demoProfile:UserProfile={id:'profile',team:'A',timezone:'Asia/Hong_Kong',rota:{primary:'5',secondary:{number:'5',suffix:'B'}},setupCompleted:true,tutorialCompleted:false,theme:'light'};
export const scenarios=['正常月份','CD','CR','Double Rota','Special Duty','Alarm Off','多重衝突','History / Undo','完整持久化','正 R + DSOA','First Off + DSOA','DSOA + Time-off + 無飯','Special Duty + DSOA','休息不足 12 小時','CR 取消 DSOA','推算未來 Cycle'] as const;
export function demoDates(profile=demoProfile){
 const days=baselineDays.map(d=>resolver.resolve(d.date,profile));
 const firstDuty=days.find(d=>d.systemState==='Duty')!;
 const cdBefore=resolver.resolve(addDays(firstDuty.date,-1),profile),cdAfter=resolver.resolve(addDays(firstDuty.date,1),profile);
 return {cdBefore,cdAfter,duty:days.filter(d=>d.systemState==='Duty'),off:days.filter(d=>d.systemState==='Off'&&d.originalState==='Off'),rota:days.filter(d=>d.rotaMatch.includes('primary')),double:days.filter(d=>d.originalState==='Duty').flatMap((d,i,all)=>{const n=all[i+1];return n&&d.rotaMatch.includes('primary')&&n.rotaMatch.includes('secondary')?[{dates:[d.date,n.date],matches:[d.rotaMatch,n.rotaMatch]}]:[];})};
}
export async function resetDemo(){const db=await openAppDatabase('demo');try{const tx=db.transaction(stores,'readwrite');for(const name of stores)await tx.objectStore(name).clear();await tx.done;}finally{db.close();}}
export async function loadDemo(name:string){
 await resetDemo();const db=await openAppDatabase('demo');const details:string[]=[];
 try{
 await saveProfile(db,demoProfile);const d=demoDates();
 const add=async(operation:ManualOverride)=>{const r=await changeOperation(db,{kind:'add',operation});details.push(JSON.stringify(r));return r;};
 const previewAdd=async(operation:ManualOverride)=>{const snapshot={profile:demoProfile,overrides:await db.getAll('overrides'),history:await db.getAll('history'),alarms:await db.getAll('alarms')};const plan=planModification(resolver,snapshot,operation);if(!plan.ok)throw new Error(plan.conflicts.map(c=>c.reason).join('；'));const r=await changeOperation(db,{kind:'add',operation,requirePreview:true,expectedToken:plan.token});if(!r.ok)throw new Error(r.conflicts.map(c=>c.reason).join('；'));details.push(`${operation.type}：${r.historyId}；警告 ${plan.warnings.map(w=>w.message).join('、')||'無'}`);return r;};
 const cd:ManualOverride={id:'',type:'change-duty',status:'active',sourceDate:d.duty[0].date,targetDate:d.cdBefore.date,counterpartyTeam:d.cdBefore.base.dutyTeam};
 const swap:ManualOverride={id:'',type:'rota-swap',status:'active',originalRotaOffDate:d.rota[0].date,newRotaOffDate:d.duty[1].date,rotaSlot:'primary'};
 const special:ManualOverride={id:'',type:'special-duty',status:'active',date:d.off[1].date,dutyType:'訓練',note:'Demo 特別當值',alarm:{mode:'unconfigured'}};
 const alarm:ManualOverride={id:'',type:'alarm-off',status:'active',date:d.duty[2].date};
 if(['CD','完整持久化','多重衝突'].includes(name))await add(cd);
 if(['CR','完整持久化'].includes(name))await add(swap);
 if(['Special Duty','完整持久化','多重衝突'].includes(name))await add(special);
 if(['Alarm Off','完整持久化','多重衝突'].includes(name))await add(alarm);
 if(name==='多重衝突'){
  await add(cd);await add({...special,type:'special-duty'});await add(alarm);
 }
 if(name==='History / Undo'){
  const result=await add(alarm);if(result.ok)details.push(JSON.stringify(await changeOperation(db,{kind:'undo',historyId:result.historyId})));
  await add({...alarm,date:d.duty[3].date});const active=(await db.getAll('overrides')).find(o=>o.status==='active')!;
  const cancel=await changeOperation(db,{kind:'cancel-alarm',id:active.id});
  await add({...alarm,date:d.duty[3].date});
  if(cancel.ok)details.push(JSON.stringify(await changeOperation(db,{kind:'undo',historyId:cancel.historyId})));
 }
 if(name==='Double Rota'){
  if(!d.double.length)throw new Error('實際資料未找到相鄰雙 Rota');details.push(JSON.stringify(d.double));
 }
 const dsoa:ManualOverride={id:'draft',status:'active',type:'dsoa',date:'2027-01-01' as DateKey,source:'正 R',startTime:'09:00',endTime:'21:00',endNextDay:false};
 if(['正 R + DSOA','DSOA + Time-off + 無飯','CR 取消 DSOA'].includes(name))await previewAdd(dsoa);
 if(name==='DSOA + Time-off + 無飯'||name==='CR 取消 DSOA'){
  const parent=(await db.getAll('overrides')).find(o=>o.type==='dsoa'&&o.status==='active')!;
  await previewAdd({id:'draft',status:'active',type:'time-off',date:dsoa.date,parentWorkItemId:parent.id,startTime:'12:00',endTime:'13:00',startNextDay:false,endNextDay:false});
 }
 if(name==='First Off + DSOA'||name==='Special Duty + DSOA')await previewAdd({id:'draft',status:'active',type:'dsoa',date:'2027-01-02' as DateKey,source:'First Off',startTime:'21:00',endTime:'09:00',endNextDay:true});
 if(name==='Special Duty + DSOA')await previewAdd({id:'draft',status:'active',type:'special-duty',date:'2027-01-02' as DateKey,startTime:'10:00',endTime:'22:00',endNextDay:false,dutyType:'訓練',alarm:{mode:'custom',config:{id:'demo-special-alarm',name:'Special',time:'09:00',enabled:true,ringtone:{kind:'builtin',id:'default'},vibration:true,snoozeMinutes:5,maxSnoozes:1}}});
 if(name==='休息不足 12 小時')await previewAdd({id:'draft',status:'active',type:'dsoa',date:'2027-01-06' as DateKey,source:'Second Off',startTime:'18:00',endTime:'23:30',endNextDay:false});
 if(name==='CR 取消 DSOA')await previewAdd({id:'draft',status:'active',type:'rota-swap',rotaSlot:'primary',originalRotaOffDate:dsoa.date,newRotaOffDate:'2027-01-07' as DateKey});
 await saveNote(db,d.duty[0].date,'Demo 備註一');await saveNote(db,d.duty[0].date,'Demo 同日備註二');
 await db.put('alarms',{id:'demo-alarm',name:'佔位設定',time:'07:00',enabled:false,ringtone:{kind:'builtin',id:'default'},vibration:true,snoozeMinutes:5,maxSnoozes:1});
 await db.put('notifications',{id:'notifications',tomorrowDuty:{enabled:false,time:'20:00'},doubleRotaReminder:{enabled:false,time:'20:00'}});
 await db.put('demo',{id:'scenario',name,loadedAt:new Date().toISOString(),details,...(['正 R + DSOA','DSOA + Time-off + 無飯','CR 取消 DSOA'].includes(name)?{today:'2027-01-01' as DateKey}:['First Off + DSOA','Special Duty + DSOA'].includes(name)?{today:'2027-01-02' as DateKey}:name==='休息不足 12 小時'?{today:'2027-01-06' as DateKey}:name==='推算未來 Cycle'?{today:'2028-01-01' as DateKey}:{})});
 return details;
 }finally{db.close();}
}
