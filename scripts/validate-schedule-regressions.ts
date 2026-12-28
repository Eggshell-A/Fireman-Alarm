import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test,beforeEach,after} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {openAppDatabase} from '../src/storage/db';
import {demoProfile as profile} from '../src/services/demo';
import {changeOperation,saveProfile} from '../src/services/operations';
import {previewModification,readCalendarSnapshot} from '../src/services/calendar';
import {finalScheduleResolver as resolver} from '../src/services/schedule';
import {atHongKong} from '../src/domain/clock';
import {parseDateKey as date} from '../src/domain/validation/date';
import {activeTimeOffs} from '../src/domain/schedule/work';
import {dayActions,type DayAction} from '../src/domain/schedule/calendarView';
import {buildDashboard,monthlyScheduleSummary,rangeScheduleSummary} from '../src/domain/schedule/dashboard';
import {getEffectiveAlarmOccurrences} from '../src/domain/alarmRuntime/occurrences';
import {ModificationForm} from '../src/features/calendar/ModificationForm';
import type {AlarmConfig,DateKey,ManualOverride,SpecialDuty,TimeOff,Vacation} from '../src/domain/types';

let db=await openAppDatabase('validation');
const alarm:AlarmConfig={id:'morning',name:'上班',enabled:true,time:'08:00',ringtone:{kind:'builtin',id:'default'},vibration:true,snoozeMinutes:5,maxSnoozes:1};
beforeEach(async()=>{
 await db.clear('overrides');
 await db.clear('history');
 await saveProfile(db,profile);
 await db.put('alarms',alarm);
});
after(()=>db.close());
const draft={id:'preview-operation',status:'active'} as const;
const duty=date('2027-01-07'),normal='normal:2027-01-07:A',off=date('2027-01-03');
const special=(start:DateKey,end=start):SpecialDuty=>({...draft,type:'special-duty',date:start,endDate:end,pattern:'continuous',dutyType:'舊班',startTime:'09:00',endTime:'17:00',endNextDay:false,alarm:{mode:'custom',config:{...alarm,id:'special'}}});
const vacation=(date:DateKey,workItemId:string,period:Vacation['period']='full'):Vacation=>({...draft,type:'vacation',date,workItemId,period});
const deduction=(parentWorkItemId:string,startTime='12:00',endTime='13:00'):TimeOff=>({...draft,type:'time-off',date:duty,purpose:'use',parentWorkItemId,startTime,endTime,startNextDay:false,endNextDay:false});
const ops=()=>db.getAll('overrides');
const day=async(d:DateKey)=>resolver.resolve(d,profile,await ops());
const reopen=async()=>{db.close();db=await openAppDatabase('validation');};
async function save(operation:ManualOverride,replaceIds:string[]=[]){
 const plan=await previewModification(db,operation,replaceIds);
 assert(plan.ok,JSON.stringify(plan));
 const result=await changeOperation(db,replaceIds.length?{kind:'replace',operation,replaceIds,expectedToken:plan.token}:{kind:'add',operation,requirePreview:true,expectedToken:plan.token});
 assert(result.ok,JSON.stringify(result));
 const history=await db.get('history',result.historyId);
 assert(history);
 return history;
}
async function undo(historyId:string){
 const result=await changeOperation(db,{kind:'undo',historyId});
 assert(result.ok,JSON.stringify(result));
}
async function form(d:DateKey,action:DayAction){
 return renderToStaticMarkup(createElement(ModificationForm,{date:d,action,snapshot:await readCalendarSnapshot(db),onClose(){},onPreview:(op,ids)=>previewModification(db,op,ids),onCommit:async()=>({ok:false})}));
}
for(const [label,old,next] of [
 ['legacy single day',{...special(off),endDate:undefined},date('2027-01-09')],
 ['midnight end',{...special(date('2027-01-02'),off),startTime:'18:00',endTime:'00:00'},off]
] as const)test('B05 new Special Duty leaves original intact at '+label,async()=>{
 const entry=await save(old);
 const action=dayActions(await day(next)).find(a=>a.kind==='special-duty')!;
 const html=await form(next,action);
 assert(!html.includes('舊班')&&html.includes('<b>'+next+'</b>'));
 await save({...special(next),dutyType:'新班'});
 assert.deepEqual(await db.get('history',entry.id),entry);
 assert.equal((await db.get('overrides',entry.operationId))?.status,'active');
 assert.deepEqual(getEffectiveAlarmOccurrences([await day(old.date)],[]).map(a=>a.scheduleDate),[old.date]);
});
for(const pattern of ['continuous','daily'] as const)test('B05 explicit edit from middle or end of '+pattern+' duty',async()=>{
 const start=date('2027-12-31'),last=date('2028-01-02');
 const entry=await save({...special(start,last),pattern,startTime:'00:00',endTime:'00:01',alarm:{mode:'unconfigured'}});
 for(const d of [start,date('2028-01-01'),last]){
  const action=dayActions(await day(d)).find(a=>a.kind==='special-duty')!;
  assert.equal(action.operationId,entry.operationId);
  assert((await form(d,action)).includes('舊班'));
  assert(!(await form(d,{kind:'special-duty',label:'新增'})).includes('舊班'));
 }
});
test('B06 Vacation add and edit select only the appropriate work',async()=>{
 const extra=await save(special(duty));
 const early=await save(vacation(duty,normal,'early'));
 const actions=dayActions(await day(duty)).filter(a=>a.kind==='vacation');
 const add=await form(duty,actions.find(a=>!a.operationId)!);
 assert(!add.includes('value="'+normal+'"'));
 assert(add.includes('value="'+extra.operationId+'" selected'));
 const edit=await form(duty,actions.find(a=>a.operationId===early.operationId)!);
 assert(!edit.includes('value="'+extra.operationId+'"'));
 const second=vacation(duty,extra.operationId);
 assert.equal((await previewModification(db,second,[early.operationId])).ok,false);
 const other=await save(second);
 await reopen();
 assert.deepEqual(getEffectiveAlarmOccurrences([await day(duty)],[alarm]),[]);
 const removed=await changeOperation(db,{kind:'cancel-vacation',id:other.operationId});
 assert(removed.ok);
 assert.deepEqual(getEffectiveAlarmOccurrences([await day(duty)],[alarm]).map(a=>a.sourceAlarmId),['special']);
 await undo(removed.historyId);
 assert.equal((await ops()).filter(o=>o.status==='active'&&o.type==='vacation').length,2);
});
const split={...vacation(duty,normal,'custom'),startTime:'12:00',endTime:'15:00'};
async function splitWork(){
 const first=await save(deduction(normal));
 const leave=await save(split);
 const second=await save(deduction((await day(duty)).effectiveWorkItems[1].id,'16:00','17:00'));
 return {first,leave,second};
}
test('B06 cancel previews both directions without writing or changing unrelated history',async()=>{
 const {first,leave,second}=await splitWork();
 const snapshot=await readCalendarSnapshot(db);
 const request={kind:'cancel-vacation' as const,id:leave.operationId,previewOnly:true};
 const preview=await changeOperation(db,request);
 assert(preview.ok&&preview.preview);
 assert.deepEqual(preview.preview.restoredIds,[first.operationId]);
 assert.deepEqual(preview.preview.invalidatedIds,[second.operationId]);
 assert.deepEqual(await readCalendarSnapshot(db),snapshot);
});
test('B06 cancellation and Undo reverse both dependent records across reopen and repeat',async()=>{
 const {first,leave,second}=await splitWork();
 async function check(active:typeof first,inactive:typeof first){
  await reopen();
  const resolved=await day(duty);
  assert.deepEqual(activeTimeOffs(resolved).map(o=>o.id),[active.operationId]);
  assert.equal((await db.get('overrides',inactive.operationId))?.status,'invalidated');
  assert(!(await db.get('history',active.id))?.invalidatedByOperationId);
  assert((await db.get('history',inactive.id))?.invalidatedByOperationId);
  assert.equal(rangeScheduleSummary([resolved],await ops(),duty,duty).timeOffMinutes,60);
  await saveProfile(db,{...profile,theme:'dark'});
 }
 for(let n=0;n<2;n++){
  const removed=await changeOperation(db,{kind:'cancel-vacation',id:leave.operationId});
  assert(removed.ok);
  await check(first,second);
  await undo(removed.historyId);
  await check(second,first);
 }
 await undo(leave.id);
 await check(first,second);
});
test('B06 legacy orphan is not counted or silently invalidated by unrelated changes',async()=>{
 const orphan={...deduction(normal+':after:1'),id:'old-segment'};
 await db.put('overrides',orphan);
 const stats=rangeScheduleSummary([await day(duty)],await ops(),duty,duty);
 assert.deepEqual([stats.timeOffCount,stats.timeOffMinutes],[0,0]);
 const model=buildDashboard(resolver,await readCalendarSnapshot(db),[duty],atHongKong(duty,'08:00'));
 assert(model.legacyWarnings.some(w=>w.id===orphan.id));
 await save({...draft,type:'alarm-off',date:date('2027-01-10')});
 await saveProfile(db,{...profile,theme:'dark'});
 assert.deepEqual(await db.get('overrides',orphan.id),orphan);
});

const march=[date('2027-03-01'),date('2027-03-02'),date('2027-03-03')];
async function dailyClaim(){
 const activity=await save({...special(march[0],march[2]),pattern:'daily'});
 return {...deduction(activity.operationId,'09:00','17:00'),date:march[0],purpose:'earn' as const,dailyRange:true,endDate:march[2]};
}
async function total(minutes:number,dailyMinutes=minutes){
 const data=await ops(),days=march.map(d=>resolver.resolve(d,profile,data));
 assert.equal(monthlyScheduleSummary(days,data,'2027-03').claimTimeOffMinutes,minutes);
 assert.equal(rangeScheduleSummary(days,data,'2027-01-01','2027-12-31').claimTimeOffMinutes,minutes);
 assert.equal(rangeScheduleSummary(days,data,'2026-11-23','2027-03-10').claimTimeOffMinutes,minutes);
 assert.equal(activeTimeOffs(days[0]).find(o=>o.dailyRange)?.creditedMinutes,dailyMinutes);
}
for(const index of [1,0])test('B07 sick leave changes the daily claim and Undo restores it, day '+(index+1),async()=>{
 const claim=await dailyClaim();
 const saved=await save(claim);
 await total(1440);
 const absence=await save({...draft,type:'sick-leave',date:march[index]});
 await reopen();
 await total(960);
 assert.equal((await db.get('overrides',saved.operationId) as TimeOff).creditedMinutes,960);
 await undo(absence.id);
 await total(1440);
});
test('B07 daily claim ignores full and partial Vacation, including a split work day',async()=>{
 const claim=await dailyClaim(),target=claim.parentWorkItemId+':'+march[1];
 const leave=await save(vacation(march[1],target));
 const plan=await previewModification(db,claim);
 assert(plan.ok&&plan.operation.type==='time-off');
 assert.equal(plan.operation.creditedMinutes,960);
 await save(claim);
 await total(960);
 const edited=await save({...split,date:march[1],workItemId:target},[leave.operationId]);
 await total(1260);
 const removed=await changeOperation(db,{kind:'cancel-vacation',id:edited.operationId});
 assert(removed.ok);
 await total(1440);
 await undo(removed.historyId);
 await total(1260);
});
test('B07 only credited intervals block other claims, in either creation order',async()=>{
 const claim=await dailyClaim();
 const overtime={...claim,dailyRange:false,endDate:undefined,startTime:'18:00',endTime:'19:00'};
 const range=await save(claim);
 await save(overtime);
 assert(!(await previewModification(db,{...overtime,startTime:'16:59'})).ok);
 await undo(range.id);
 await save(claim);
 await total(1500,1440);
});
test('B07 overnight daily shifts across months retain work-start attribution and skip leave',async()=>{
 const first=date('2027-03-31'),last=date('2027-04-01');
 const activity=await save({...special(first,last),pattern:'daily',startTime:'21:00',endTime:'09:00',endNextDay:true});
 await save({...deduction(activity.operationId,'21:00','09:00'),date:first,purpose:'earn',dailyRange:true,endDate:date('2027-04-02')});
 await save(vacation(last,activity.operationId+':'+last));
 const days=[await day(first),await day(last)];
 assert.equal(monthlyScheduleSummary(days,await ops(),'2027-03').claimTimeOffMinutes,720);
 assert.equal(monthlyScheduleSummary(days,await ops(),'2027-04').claimTimeOffMinutes,0);
});
test('B06 deleting an edited Vacation releases deductions from its earlier version',async()=>{
 const first=await save(deduction(normal));
 const old=await save(split);
 const edited=await save({...split,endTime:'16:00'},[old.operationId]);
 const removed=await changeOperation(db,{kind:'cancel-vacation',id:edited.operationId});
 assert(removed.ok);
 assert.deepEqual(activeTimeOffs(await day(duty)).map(o=>o.id),[first.operationId]);
 assert(!(await ops()).some(o=>o.type==='vacation'&&o.status==='active'));
 await undo(removed.historyId);
 assert.equal((await db.get('overrides',first.operationId))?.invalidatedByOperationId,old.operationId);
});
test('B06 undo cancellation cannot replace a new Vacation on the same work',async()=>{
 const {leave}=await splitWork();
 const removed=await changeOperation(db,{kind:'cancel-vacation',id:leave.operationId});
 assert(removed.ok);
 await save(vacation(duty,normal,'late'));
 const before=await readCalendarSnapshot(db);
 const blocked=await changeOperation(db,{kind:'undo',historyId:removed.historyId});
 assert(!blocked.ok);
 assert.deepEqual(await readCalendarSnapshot(db),before);
});
test('B07 saved discrepancy is visible and recalculated for display without rewriting the old claim',async()=>{
 const claim=await dailyClaim();
 const entry=await save(claim);
 await db.put('overrides',{...draft,id:'legacy-absence',date:march[1],type:'sick-leave'});
 const before=await db.get('overrides',entry.operationId);
 const model=buildDashboard(resolver,await readCalendarSnapshot(db),march,atHongKong(march[0],'08:00'));
 assert(model.legacyWarnings.some(w=>w.id===entry.operationId));
 await total(960);
 await save({...draft,type:'alarm-off',date:date('2027-01-10')});
 assert.deepEqual(await db.get('overrides',entry.operationId),before);
});
test('B07 preview shows daily claim changes before committing leave or Undo',async()=>{
 const claim=await dailyClaim();
 await save(claim);
 const leave=vacation(march[1],claim.parentWorkItemId+':'+march[1]);
 const preview=await previewModification(db,leave);
 assert(preview.ok&&preview.warnings.some(w=>w.message.includes('24 小時')&&w.message.includes('16 小時')));
 await total(1440);
 const entry=await save(leave);
 const undoPreview=await changeOperation(db,{kind:'undo',historyId:entry.id,previewOnly:true});
 assert(undoPreview.ok&&undoPreview.preview?.warnings.some(w=>w.includes('16 小時')&&w.includes('24 小時')));
 await total(960);
});

test('B07 first-day leave keeps the remaining earned sessions visible in day detail',async()=>{
 const {DayDetail}=await import('../src/features/calendar/DayDetail');
 const {buildMonthView}=await import('../src/domain/schedule/calendarView');
 const claim=await dailyClaim();
 await save(claim);
 await save(vacation(march[0],claim.parentWorkItemId));
 const snapshot=await readCalendarSnapshot(db);
 const selected=buildMonthView(resolver,profile,snapshot.overrides,[],2027,3,march).days[0];
 const noop=async()=>undefined;
 const html=renderToStaticMarkup(createElement(DayDetail,{day:selected,snapshot,onBack:noop,onAction:noop,onDisableAlarm:noop,onCancelAlarm:noop,onUndo:noop,onSaveNote:noop,onDeleteNote:noop}));
 assert.match(html.split('day-history')[0],/Claim Time-off[^<]+16 小時/);
});

test('B06 and B07 v5 upgrade keeps stale records intact, reviewable and reversible',async()=>{
 const {openDB,deleteDB}=await import('idb');
 const {first,leave,second}=await splitWork();
 const claim=await dailyClaim();
 const claimHistory=await save(claim);
 const sickness=await save({...draft,type:'sick-leave',date:march[1]});
 const snapshot=await readCalendarSnapshot(db);
 db.close();
 await deleteDB('fire-rota-validation');
 const legacy=await openDB('fire-rota-validation',5,{upgrade(old){
  for(const name of ['profiles','overrides','history','notes','alarms','notifications','demo','official','runtime','alarmLogs'])old.createObjectStore(name,{keyPath:'id'});
 }});
 await legacy.put('profiles',profile);
 for(const entry of snapshot.history)await legacy.put('history',entry);
 for(const o of snapshot.overrides){
  if(o.id===leave.operationId)await legacy.put('overrides',{...o,status:'reverted'});
  else if(o.id===claimHistory.operationId)await legacy.put('overrides',{...o,creditedMinutes:1440});
  else await legacy.put('overrides',o);
 }
 await legacy.put('history',{...leave,id:'legacy-cancellation',operationType:'cancel-vacation',sequence:10});
 legacy.close();
 db=await openAppDatabase('validation');
 await total(960);
 assert.equal((await db.get('overrides',claimHistory.operationId) as TimeOff).creditedMinutes,1440);
 assert.equal((await db.get('overrides',first.operationId))?.status,'invalidated');
 assert.equal((await db.get('overrides',second.operationId))?.status,'active');
 assert.equal(rangeScheduleSummary([await day(duty)],await ops(),duty,duty).timeOffMinutes,0);
 await undo('legacy-cancellation');
 await reopen();
 assert.deepEqual(activeTimeOffs(await day(duty)).map(o=>o.id),[second.operationId]);
 await undo(leave.id);
 assert.deepEqual(activeTimeOffs(await day(duty)).map(o=>o.id),[first.operationId]);
 await undo(sickness.id);
 await reopen();
 await total(1440);
});
test('B06 removing a Vacation also retires a later split of a continuous shift',async()=>{
 const start=date('2027-01-02'),last=date('2027-01-04');
 const work=await save(special(start,last));
 const leave=await save({...split,date:off,workItemId:work.operationId});
 const segment=(await day(last)).effectiveWorkItems.find(w=>w.sourceOperationId===work.operationId)!;
 const offTime=await save({...deduction(segment.id),date:last});
 const removed=await changeOperation(db,{kind:'cancel-vacation',id:leave.operationId});
 assert(removed.ok);
 assert.equal((await db.get('overrides',offTime.operationId))?.status,'invalidated');
 await undo(removed.historyId);
 assert.deepEqual(activeTimeOffs(await day(last)).map(o=>o.id),[offTime.operationId]);
});
test('B07 removing then reinstating the last credited session invalidates and restores its claim',async()=>{
 const claim=await dailyClaim();
 const saved=await save({...claim,endDate:march[1]});
 await save({...draft,type:'sick-leave',date:march[0]});
 const leave=await save(vacation(march[1],claim.parentWorkItemId+':'+march[1]));
 assert.equal((await db.get('overrides',saved.operationId))?.status,'invalidated');
 const cancel=await changeOperation(db,{kind:'cancel-vacation',id:leave.operationId});
 assert(cancel.ok);
 await total(480);
 await undo(cancel.historyId);
 assert.equal((await db.get('overrides',saved.operationId))?.status,'invalidated');
 await undo(leave.id);
 await total(480);
});

test('M02 changing notes and label retains daily claims, Vacation and Undo',async()=>{
 const claim=await dailyClaim();
 const saved=await save(claim);
 const leave=await save(vacation(march[1],claim.parentWorkItemId+':'+march[1]));
 const edited:SpecialDuty={...special(march[0],march[2]),pattern:'daily',note:'備註',dutyType:'課程'};
 const preview=await previewModification(db,edited,[claim.parentWorkItemId]);
 assert(preview.ok);
 assert.equal(preview.invalidated.length,0);
 const h=await save(edited,[claim.parentWorkItemId]);
 await reopen();await total(960);
 for(const item of [saved,leave])assert.equal((await db.get('overrides',item.operationId))?.status,'active');
 const shortened=await previewModification(db,{...edited,endTime:'13:00'},[h.operationId]);
 assert(shortened.ok&&shortened.invalidated.length>0);
 await undo(h.id);
 await total(960);
 await undo(leave.id);
 await total(1440);
});
test('M03 guarded last cycle in 2100',async()=>{
 const html=await form(date('2100-11-07'),{kind:'rota-swap',slot:'primary',label:'CR'});
 assert.match(html,/2100 年/);
});
test('H06 midnight remainder navigates to the work-owning schedule day',async()=>{
 await save({...vacation(duty,normal,'custom'),startTime:'09:00',endTime:'01:00',endNextDay:true});
 const dash=buildDashboard(resolver,await readCalendarSnapshot(db),[duty,date('2027-01-08')],atHongKong(duty,'23:00'));
 assert.equal(dash.nextActualWork?.items[0].date,'2027-01-08');
 assert.equal(dash.nextActualWork?.scheduleDate,duty);
 const {buildReminderPlan}=await import('../src/domain/nativeAlarm/reminders');
 const settings={id:'notifications',tomorrowDuty:{enabled:true,time:'20:00'},doubleRotaReminder:{enabled:false,time:'20:00'}} as const;
 const days=[dash.todayState!,dash.tomorrowState!];
 const reminders=buildReminderPlan([...days,...days],settings,atHongKong(duty,'17:00'));
 assert.deepEqual(reminders.map(r=>r.targetDate),['2027-01-08']);
 assert.equal(getEffectiveAlarmOccurrences(days,[alarm]).length,0);
});
test('H07 official updates review intermediate days except exclusive midnight and reversed work',async()=>{
 const {fixtureOfficialSource,reconcileOfficialSource}=await import('../src/domain/schedule/reconciliation');
 const mid=date('2028-01-02');
 const shift=special(date('2028-01-01'),date('2028-01-03'));
 const base=resolver.resolve(mid,profile);
 const provider=fixtureOfficialSource([{date:mid,isPublicHoliday:false,dutyTeam:base.base.dutyTeam==='A'?'B':'A'}],[...base.rota.sourceCells]);
 const report=reconcileOfficialSource(provider,[mid],profile,[shift,{...shift,id:'excluded',endDate:mid,endTime:'00:00'},{...shift,id:'cancelled',status:'reverted'}]);
 assert(report.requiresReview);
 assert.deepEqual(report.differences[0].manualOperationIds,[shift.id]);
});
test('M04 mixed Special Duty units and P01 optimized roster preserve full resolution',async()=>{
 const {resolveScheduleDays}=await import('../src/domain/schedule/finalSchedule');
 const {specialDetail,statLabel,specialTotals}=await import('../src/domain/schedule/display');
 const fixed:SpecialDuty={...special(march[0],march[1]),pattern:'daily',recordUnit:'days'};
 assert.match(specialDetail(fixed).period,/每日/);
 assert.equal(statLabel('Claim Time-off'),'Claim Time-off（賺取）');
 assert.equal(statLabel('Time-off'),'Time-off（扣減）');
 const ops=[fixed,{...special(march[2]),id:'hours'}];
 const days=resolveScheduleDays(resolver,march,profile,ops);
 assert.equal(specialTotals(rangeScheduleSummary(days,ops,march[0],march[2])),'2 天 · 8 小時');
 const claim=await dailyClaim();
 await save(claim);
 await save(vacation(march[1],claim.parentWorkItemId+':'+march[1]));
 const {overrides}=await readCalendarSnapshot(db);
 for(const overridesToCheck of [overrides,[...overrides.map(o=>o.type==='special-duty'?{...o,pattern:'continuous' as const}:o),{...draft,id:'sick',type:'sick-leave' as const,date:march[1]}]]){
  assert.deepEqual(resolveScheduleDays(resolver,march,profile,overridesToCheck),march.map(d=>resolver.resolve(d,profile,overridesToCheck)));
 }
});
