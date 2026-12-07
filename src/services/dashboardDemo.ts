import {loadDemo,demoDates} from './demo';
import {openAppDatabase} from '../storage/db';
import {changeOperation} from './operations';
import {newAlarm,saveGlobalAlarmState} from './settings';
import {saveDemoClock} from './dashboard';
import {finalScheduleResolver} from './schedule';
import {previewModification} from './calendar';
import {addDays} from '../domain/clock';
import type {ManualOverride} from '../domain/types';
export const dashboardScenarios=['正常 Duty','Rota Off','Double Rota','CD','CR','Special Duty','Alarm Off','全部鬧鐘關閉','衝突已處理','全局鬧鐘暫停','紀錄與統計'] as const;
export async function loadDashboardDemo(name:string){
 if(!(dashboardScenarios as readonly string[]).includes(name))throw new Error('未知首頁 Demo 情境');
 await loadDemo('正常月份');const db=await openAppDatabase('demo');let today=demoDates().duty[0].date;
 try{
  const profile=(await db.get('profiles','profile'))!;await db.put('profiles',{...profile,tutorialCompleted:true});
  const alarm={...newAlarm(1),id:'demo-alarm',time:'08:30',enabled:name!=='全部鬧鐘關閉'};await db.put('alarms',alarm);
  const add=async(operation:ManualOverride)=>{const result=await changeOperation(db,{kind:'add',operation});if(!result.ok)throw new Error(result.conflicts.map(c=>c.reason).join('；'));return result;};
  const base={id:'draft',status:'active' as const};const target=addDays(today,-1);
  const cd:ManualOverride={...base,type:'change-duty',sourceDate:today,targetDate:target,counterpartyTeam:finalScheduleResolver.resolve(target,profile).base.dutyTeam};
  if(name==='Rota Off'||name==='Double Rota')today=demoDates().rota[0].date;
  if(name==='CD'||name==='衝突已處理')await add(cd);
  if(name==='CR'){today=demoDates().rota[0].date;await add({...base,type:'rota-swap',originalRotaOffDate:today,newRotaOffDate:demoDates().duty[1].date,rotaSlot:'primary'});}
  if(name==='Special Duty'){today=demoDates().off[1].date;await add({...base,type:'special-duty',date:today,dutyType:'訓練',startTime:'10:30',alarm:{mode:'custom',config:{...alarm,id:'demo-special',time:'08:15',enabled:true}}});}
  if(name==='Alarm Off')await add({...base,type:'alarm-off',date:today});
  if(name==='衝突已處理'){
   const old=(await db.getAll('overrides')).find(o=>o.type==='change-duty')!;const date=addDays(today,1);const op={...cd,targetDate:date,counterpartyTeam:finalScheduleResolver.resolve(date,profile).base.dutyTeam};
   const p=await previewModification(db,op,[old.id]);if(!p.ok)throw new Error('Demo 取代預覽失敗');
   const result=await changeOperation(db,{kind:'replace',operation:op,replaceIds:[old.id],expectedToken:p.token});if(!result.ok)throw new Error('Demo 取代失敗');
  }
  if(name==='全局鬧鐘暫停'||name==='紀錄與統計'){
   await db.put('alarms',{...alarm,id:'demo-disabled',name:'原本關閉',enabled:false,time:'07:30'});
   await db.put('alarms',{...alarm,id:'demo-second',name:'第二個啟用鬧鐘',enabled:true,time:'08:00'});
   await add(cd);
   await add({...base,type:'rota-swap',originalRotaOffDate:demoDates().rota[0].date,newRotaOffDate:demoDates().duty[1].date,rotaSlot:'primary'});
   await add({...base,type:'special-duty',date:demoDates().off[1].date,dutyType:'訓練',alarm:{mode:'existing-alarm',alarmIds:['demo-disabled']}});
   await add({...base,type:'alarm-off',date:demoDates().off[1].date});
   const reversible=await add({...base,type:'alarm-off',date:demoDates().duty[2].date});
   const undo=await changeOperation(db,{kind:'undo',historyId:reversible.historyId});if(!undo.ok)throw new Error('Demo 復原失敗');
   if(name==='全局鬧鐘暫停')await saveGlobalAlarmState(db,true);
  }
  const meta=(await db.get('demo','scenario'))!;await db.put('demo',{...meta,name});
 }finally{db.close();}
 await saveDemoClock(today,'08:00');
}
