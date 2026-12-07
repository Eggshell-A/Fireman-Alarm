import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ModificationPreview} from '../src/features/calendar/ModificationForm';
import {DayDetail} from '../src/features/calendar/DayDetail';
import {openAppDatabase} from '../src/storage/db';
import {readCalendarSnapshot,saveCustomEvent,removeCalendarNote,previewModification} from '../src/services/calendar';
import {changeOperation,saveNote,saveProfile} from '../src/services/operations';
import {demoProfile} from '../src/services/demo';
import {finalScheduleResolver as resolver} from '../src/services/schedule';
import {snapshotToken} from '../src/domain/schedule/modification';
import {buildMonthView} from '../src/domain/schedule/calendarView';
import {affectedDates} from '../src/domain/schedule/finalSchedule';
import {datesForYear} from '../src/domain/schedule/projection';
import {parseDateKey as date} from '../src/domain/validation/date';
import type {ManualOverride} from '../src/domain/types';

const db=await openAppDatabase('validation');
await saveProfile(db,demoProfile);
const duty=date('2027-01-07'),off=date('2027-01-03');
const base={id:'draft',status:'active' as const};
const workId=`normal:${duty}:${demoProfile.team}`;
const noAction=async()=>undefined;

async function detail(dayKey:string){
 const snapshot=await readCalendarSnapshot(db);
 const day=buildMonthView(resolver,snapshot.profile,snapshot.overrides,snapshot.notes,2027,1,datesForYear(2027)).days.find(d=>d.date===dayKey)!;
 return renderToStaticMarkup(createElement(DayDetail,{
  day,snapshot,onBack:()=>{},onAction:()=>{},onDisableAlarm:noAction,onCancelVacation:noAction,
  onCancelAlarm:noAction,onUndo:noAction,onSaveNote:noAction,onDeleteNote:noAction
 }));
}

async function add(operation:ManualOverride){
 const plan=await previewModification(db,operation);
 assert(plan.ok,JSON.stringify(plan));
 const html=renderToStaticMarkup(createElement(ModificationPreview,{plan}));
 assert.match(html,/>確認修改<\/h3>/,operation.type);
 assert.doesNotMatch(html,/鬧鐘抑制|Duty 數變化|非統計 Dashboard|無人工修改/,operation.type);
 if(operation.type==='special-duty'){
  assert.match(html,/2027-01-03 至 2027-01-05/);
  assert.match(html,/每日 10:00–16:00/);
 }
 if(operation.type==='time-off')assert.match(html,operation.purpose==='earn'?/賺取 1 小時/:/扣減 1 小時/);
 const result=await changeOperation(db,{kind:'add',operation,requirePreview:true,expectedToken:plan.token});
 assert(result.ok,JSON.stringify(result));
 return (await db.get('history',result.historyId))!;
}

const cases:{operation:ManualOverride;button:RegExp}[]=[
 {operation:{...base,type:'sick-leave',date:duty},button:/>刪除 Sick Leave<\/button>/},
 {operation:{...base,type:'change-duty',sourceDate:duty,targetDate:date('2027-01-06'),counterpartyTeam:'C'},button:/>刪除 CD<\/button>/},
 {operation:{...base,type:'rota-swap',originalRotaOffDate:date('2027-01-01'),newRotaOffDate:date('2027-01-10'),rotaSlot:'primary'},button:/>刪除 CR<\/button>/},
 {operation:{...base,type:'special-duty',date:off,endDate:date('2027-01-05'),pattern:'daily',startTime:'10:00',endTime:'16:00',endNextDay:false,dutyType:'訓練',alarm:{mode:'unconfigured'}},button:/>刪除 Special(?: Duty)?<\/button>/},
 {operation:{...base,type:'dsoa',date:off,source:'Second Off',startTime:'18:00',endTime:'21:00',endNextDay:false},button:/>刪除 DSOA<\/button>/},
 {operation:{...base,type:'time-off',purpose:'earn',date:duty,parentWorkItemId:workId,startTime:'18:00',endTime:'19:00',startNextDay:false,endNextDay:false},button:/>刪除<\/button>/},
 {operation:{...base,type:'time-off',purpose:'use',date:duty,parentWorkItemId:workId,startTime:'18:00',endTime:'19:00',startNextDay:false,endNextDay:false},button:/>刪除<\/button>/},
 {operation:{...base,type:'vacation',date:duty,workItemId:workId,period:'full'},button:/>刪除 Vacation<\/button>/},
 {operation:{...base,type:'alarm-off',date:duty},button:/<button role="switch"[^>]*aria-checked="false"[^>]*>開啟<\/button>/}
];

for(const {operation,button} of cases){
 const days=affectedDates(operation);
 const entry=await add(operation);
 for(const day of days)assert.match(await detail(day),button,`${operation.type} must be removable on ${day}`);
 const before=await readCalendarSnapshot(db);
 const expectedToken=snapshotToken(before);
 if(operation.type!=='alarm-off'&&operation.type!=='vacation'){
  const preview=await changeOperation(db,{kind:'undo',historyId:entry.id,previewOnly:true,expectedToken});
  assert(preview.ok,JSON.stringify(preview));
  assert.deepEqual(await readCalendarSnapshot(db),before);
 }
 const request=operation.type==='vacation'?{kind:'cancel-vacation' as const,id:entry.operationId}:
  operation.type==='alarm-off'?{kind:'cancel-alarm' as const,id:entry.operationId}:{kind:'undo' as const,historyId:entry.id};
 assert((await changeOperation(db,{...request,expectedToken})).ok,operation.type);
 assert.equal((await db.get('overrides',entry.operationId))?.status,'reverted');
 for(const day of days){
  assert.doesNotMatch(await detail(day),button);
  const original=resolver.resolve(day,demoProfile);
  const restored=resolver.resolve(day,demoProfile,await db.getAll('overrides'));
  assert.equal(restored.finalDutyState,original.finalDutyState);
  assert.deepEqual(restored.effectiveWorkItems,original.effectiveWorkItems);
 }
}

const alarmOff=await add({...base,type:'alarm-off',date:duty});
const sickLeave=await add({...base,type:'sick-leave',date:duty});
assert.match(await detail(duty),cases.at(-1)!.button,'existing alarm suppression can be removed while on leave');
assert((await changeOperation(db,{kind:'cancel-alarm',id:alarmOff.operationId})).ok);
assert((await changeOperation(db,{kind:'undo',historyId:sickLeave.id})).ok);
assert(!resolver.resolve(duty,demoProfile,await db.getAll('overrides')).alarmSuppressed);

const note=await saveNote(db,duty,'交接備註');
await saveCustomEvent(db,{name:'培訓',date:duty,endDate:date('2027-01-08'),unit:'days',note:''});
const event=(await db.getAll('notes')).find(n=>n.kind==='custom-event')!;
assert.match(await detail(duty),/>刪除備註<\/button>/);
assert.match(await detail('2027-01-08'),/>刪除自訂事項<\/button>/);
await removeCalendarNote(db,note.id);
await removeCalendarNote(db,event.id);
assert.doesNotMatch(await detail(duty),/>刪除備註<\/button>/);
assert.doesNotMatch(await detail('2027-01-08'),/>刪除自訂事項<\/button>/);
db.close();
console.log('All day operation deletion actions, restored schedules and alarm suppression passed');
