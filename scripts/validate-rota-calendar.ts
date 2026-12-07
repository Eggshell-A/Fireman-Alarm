import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {buildMonthView,dayActions} from '../src/domain/schedule/calendarView';
import {actualRotaOff,rangeScheduleSummary} from '../src/domain/schedule/dashboard';
import {getEffectiveAlarmOccurrences} from '../src/domain/alarmRuntime/occurrences';
import {datesForYear} from '../src/domain/schedule/projection';
import {parseDateKey as date} from '../src/domain/validation/date';
import {ModificationForm,ModificationPreview} from '../src/features/calendar/ModificationForm';
import {readCalendarSnapshot,previewModification} from '../src/services/calendar';
import {demoProfile} from '../src/services/demo';
import {changeOperation,saveProfile} from '../src/services/operations';
import {finalScheduleResolver as resolver} from '../src/services/schedule';
import {openAppDatabase} from '../src/storage/db';
import type {AlarmConfig,ChangeDuty,Dsoa,RotaSwap} from '../src/domain/types';

const db=await openAppDatabase('validation');
await saveProfile(db,demoProfile);
const from=date('2027-01-01'),to=date('2027-01-07'),alternate=date('2027-01-10');
const swap:RotaSwap={id:'swap',type:'rota-swap',status:'active',originalRotaOffDate:from,newRotaOffDate:to,rotaSlot:'primary'};
const alarm:AlarmConfig={id:'exception',name:'額外當值',time:'08:30',enabled:true,ringtone:{kind:'builtin',id:'default'},vibration:true,snoozeMinutes:5,maxSnoozes:1};
const dsoa:Dsoa={id:'exceptional-dsoa',type:'dsoa',status:'active',date:from,source:'正 R',startTime:'09:00',endTime:'09:00',endNextDay:true,alarm:{mode:'custom',config:alarm}};
const swapPlan=await previewModification(db,swap);
assert(swapPlan.ok);
const savedSwap=await changeOperation(db,{kind:'add',operation:swap,requirePreview:true,expectedToken:swapPlan.token});
assert(savedSwap.ok);
const snapshot=await readCalendarSnapshot(db);
const original=resolver.resolve(from,demoProfile,snapshot.overrides);
const destination=resolver.resolve(to,demoProfile,snapshot.overrides);
assert(dayActions(original).some(a=>a.kind==='dsoa'),'original Rota date after CR must have a DSOA action');
assert(!dayActions(destination).some(a=>a.kind==='dsoa'));
const plan=await previewModification(db,dsoa);
assert(plan.ok,JSON.stringify(plan));
assert(!((await previewModification(db,{...dsoa,date:to})).ok));
assert(!resolver.conflicts(dsoa,demoProfile,snapshot.overrides).length);
const cd:ChangeDuty={id:'cd',type:'change-duty',status:'active',sourceDate:to,targetDate:date('2027-01-06'),counterpartyTeam:'C'};
assert(resolver.conflicts({...dsoa,date:cd.targetDate,source:'Second Off'},demoProfile,[cd]).length);
const notice='只限特殊情況或許可後';
const form=renderToStaticMarkup(createElement(ModificationForm,{
 date:from,action:{kind:'dsoa',label:'新增 DSOA'},snapshot,onClose:()=>{},
 onPreview:async()=>plan,onCommit:async()=>({ok:false})
}));
assert(form.includes(notice));
assert(renderToStaticMarkup(createElement(ModificationPreview,{plan})).includes(notice));
const savedDsoa=await changeOperation(db,{kind:'add',operation:dsoa,requirePreview:true,expectedToken:plan.token});
assert(savedDsoa.ok);

async function month(number:number){
 const data=await readCalendarSnapshot(db);
 return buildMonthView(resolver,data.profile,data.overrides,data.notes,2027,number,datesForYear(2027));
}
let january=await month(1);
const originalDay=january.days.find(d=>d.date===from)!;
const destinationDay=january.days.find(d=>d.date===to)!;
assert.deepEqual(originalDay.badges,['XR','DSOA']);
assert.deepEqual(destinationDay.badges,['CR']);
assert.deepEqual(originalDay.resolution?.effectiveWorkItems.map(w=>w.kind),['normalDuty','dsoa']);
assert.equal(getEffectiveAlarmOccurrences([originalDay.resolution!],[])[0]?.sourceAlarmId,alarm.id);
const active=await db.getAll('overrides');
const stats=rangeScheduleSummary(january.days.map(d=>d.resolution!),active,from,to);
assert.deepEqual([stats.swapCount,stats.dsoaCount,stats.dsoaMinutes],[1,1,1440]);
const sick={id:'sick',type:'sick-leave',status:'active',date:from} as const;
assert(!actualRotaOff(resolver.resolve(from,demoProfile,[...snapshot.overrides,sick])),'XR stays exchanged even if Sick Leave creates a day off');
const oldSwap=active.find(o=>o.type==='rota-swap')!;
const replacement=await previewModification(db,{...swap,newRotaOffDate:alternate},[oldSwap.id]);
assert(replacement.ok,JSON.stringify(replacement));
assert(!replacement.invalidated.some(o=>o.type==='dsoa'));
assert((await changeOperation(db,{kind:'replace',operation:replacement.operation,replaceIds:[oldSwap.id],expectedToken:replacement.token})).ok);
assert((await db.getAll('overrides')).some(o=>o.type==='dsoa'&&o.status==='active'));
january=await month(1);
assert(january.days.find(d=>d.date===alternate)?.badges.includes('CR'));
assert(!january.days.find(d=>d.date===to)?.badges.includes('CR'));
const june=await month(6);
assert.deepEqual(june.days.find(d=>d.date==='2027-06-01')?.rotaCodes,['B1_9c']);
assert.deepEqual(june.days.find(d=>d.date==='2027-06-04')?.rotaCodes,['B2_1d']);
assert.deepEqual(june.days.find(d=>d.date==='2027-06-28')?.rotaCodes,['B1_9d']);
db.close();
console.log('XR/CR calendar markings, exceptional DSOA, replacement and display Rota codes passed');
