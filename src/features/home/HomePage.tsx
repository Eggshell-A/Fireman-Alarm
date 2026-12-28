import {resolveScheduleDays} from '../../domain/schedule/finalSchedule';
import {specialTotals,statLabel} from '../../domain/schedule/display';
import {formatDuration} from '../../domain/schedule/work';
import {isNativeRuntime} from '../../services/nativeAlarm/bridge';
import {useAlarmAvailability} from '../../app/alarmAvailability';
import {customEventsInRange} from '../../domain/schedule/customEvents';
import {useEffect,useMemo,useState} from 'react';
import type {DatabaseNamespace} from '../../storage/schema';
import type {DateKey} from '../../domain/types';
import {readDashboardSnapshot,saveDemoClock} from '../../services/dashboard';
import {dashboardScenarios,loadDashboardDemo} from '../../services/dashboardDemo';
import {buildDashboard} from '../../domain/schedule/dashboard';
import {finalScheduleResolver} from '../../services/schedule';
import {datesForYear} from '../../domain/schedule/projection';
import {fixedClock,liveClock} from '../../domain/clock';
import type {RuntimeView} from '../../services/alarmRuntime/engine';
type Snapshot=Awaited<ReturnType<typeof readDashboardSnapshot>>;
const boundary='此範圍未有下一項工作。';
function dateLabel(date:string){return `${Number(date.slice(5,7))}月${Number(date.slice(8,10))}日`;}
function weekday(date:string){return `星期${'日一二三四五六'[new Date(`${date}T00:00:00Z`).getUTCDay()]}`;}
export function HomePage({space,onNavigate,onDataChanged,runtimeView}:{space:DatabaseNamespace;onNavigate:(date:string,detail:boolean)=>void;onDataChanged:()=>Promise<void>;runtimeView:RuntimeView}){
 const {paused}=useAlarmAvailability();
 const [snapshot,setSnapshot]=useState<Snapshot>(),[error,setError]=useState(''),[busy,setBusy]=useState(false),[now,setNow]=useState(liveClock.now()),[demoDate,setDemoDate]=useState('2027-01-07'),[demoTime,setDemoTime]=useState('08:00'),[scenario,setScenario]=useState<string>('正常 Duty');
 async function refresh(){setError('');const s=await readDashboardSnapshot(space);setSnapshot(s);if(s.demo?.today)setDemoDate(s.demo.today);if(s.demo?.time)setDemoTime(s.demo.time);setNow(liveClock.now());}
 useEffect(()=>{let active=true;void readDashboardSnapshot(space).then(s=>{if(active){setSnapshot(s);setDemoDate(s.demo?.today??'2027-01-07');setDemoTime(s.demo?.time??'08:00');}}).catch(e=>{if(active)setError((e as Error).message);});return()=>{active=false;};},[space]);
 const frozen=space==='demo'&&snapshot?.demo?.today;
 useEffect(()=>{if(frozen)return;const update=()=>setNow(liveClock.now());const id=setInterval(update,60000);document.addEventListener('visibilitychange',update);window.addEventListener('focus',update);return()=>{clearInterval(id);document.removeEventListener('visibilitychange',update);window.removeEventListener('focus',update);};},[frozen]);
 const instant=frozen?fixedClock(frozen,snapshot?.demo?.time??'08:00').now():now;
 const year=Number(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong',year:'numeric'}).format(new Date(instant)));
 const batch=useMemo(()=>{
  if(!snapshot)return;
  try{
   const dates=[year-1,year,year+1].filter(y=>y>=1900&&y<=2100).flatMap(datesForYear);
   return {dates,days:resolveScheduleDays(finalScheduleResolver,dates,snapshot.schedule.profile,snapshot.schedule.overrides)};
  }catch(e){return {error:(e as Error).message};}
 },[snapshot,year]);
 const result=useMemo(()=>{
  if(!snapshot||!batch?.days)return {error:batch?.error};
  try{return {data:buildDashboard(finalScheduleResolver,snapshot.schedule,batch.dates,instant,[],{days:batch.days,web:!isNativeRuntime()})};}
  catch(e){return {error:(e as Error).message};}
 },[snapshot,batch,instant]);
 const m=result?.data,p=snapshot?.schedule.profile;
 async function run(fn:()=>Promise<void>){setBusy(true);setError('');try{await fn();await refresh();await onDataChanged();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const next=m?.nextActualWork;
 return <main className="home-page"><header><span className="eyebrow">消防輪值 · 首頁</span><h1>掌握你的下一更</h1>{p&&<p className="identity-summary">{p.team}隊 · Rota {p.rota.primary} / {p.rota.secondary.number}{p.rota.secondary.suffix}</p>}<p className="muted">香港時間{frozen?` · Demo 固定 ${frozen} ${snapshot?.demo?.time??'08:00'}`:''}</p></header>
 {!paused&&runtimeView.logs.some(l=>l.status==='missed')&&<p className="warning" role="status">有錯過的鬧鐘，可在「紀錄 → 鬧鐘紀錄」查看。</p>}
 {!paused&&m?.globallyPaused&&<p className="warning" role="status">全部鬧鐘已暫停，可到設定恢復。</p>}
 {(error||result?.error)?<section role="alert"><h2>暫時無法讀取首頁資料</h2><p>{error||result?.error}</p><button onClick={()=>void run(async()=>{})}>重新載入</button></section>:!m?<section role="status" aria-busy="true"><h2>正在讀取你的輪值…</h2><p>整理今日、明日及本月資料</p></section>:!m.supported?<section><h2>目前年份未有已確認輪值資料</h2><p>今天是 {m.today}。目前只提供 2027 年的已確認排班。</p><button className="primary" onClick={()=>onNavigate('2027-01-01',false)}>查看 2027 月曆</button></section>:<>
 <div className="status-pair">{[{label:'今日',date:m.today,r:m.todayState,reasons:m.todayReasons},{label:'明日',date:m.tomorrow,r:m.tomorrowState,reasons:m.tomorrowReasons}].map(({label,date,r,reasons})=><button className={`status-card ${r?.effectiveWorkItems.length?'duty-card':''}`} key={label} onClick={()=>onNavigate(date,true)} aria-label={`${label} ${date} ${r?.effectiveWorkItems.map(w=>w.kind).join(' + ')||r?.finalDutyState||'未有資料'}，查看詳情`}><span>{label} · {dateLabel(date)} {weekday(date)} </span><strong>{r?r.effectiveWorkItems.length?r.effectiveWorkItems.map(w=>w.kind==='dsoa'?'DSOA':w.kind==='specialDuty'?'Special Duty':'Duty').join(' + '):'休假 Off':'未有資料'}</strong><span className="status-reasons">{reasons.filter(reason=>!paused||!reason.startsWith('Alarm Off')).map(reason=><span key={reason}>{reason}</span>)}{r?.effectiveWorkItems.map(w=><span key={w.id}>{w.endDate?`${w.date} ${w.startTime} – ${w.endDate} ${w.endTime}`:`${w.startTime}–${w.endNextDay?'翌日':''}${w.endTime}`}</span>)}</span><span className="card-link">查看當日詳情 →</span></button>)}</div>
 <section className="next-duty-panel"><h2>下一次實際工作</h2>{next?<><button className="text-card" onClick={()=>onNavigate(next.scheduleDate,true)}><strong>{next.items[0].date===m.today?'今日':dateLabel(next.items[0].date)} {next.items[0].startTime}</strong><span>{next.items.map(w=>w.kind==='dsoa'?'DSOA':w.kind==='specialDuty'?'Special Duty':'Normal Duty').join(' + ')}{next.scheduleDate!==next.items[0].date&&` · 原更 ${dateLabel(next.scheduleDate)}`} · 查看詳情 →</span></button>{isNativeRuntime()&&m.countdown&&<p className="countdown" role="timer" aria-label="距離工作開始">還有 <strong>{Math.floor(m.countdown.minutes/60)} 小時 {m.countdown.minutes%60} 分鐘</strong></p>}{isNativeRuntime()&&!m.countdown&&<p className="muted">{m.countdownEnabled?'開始前 12 小時顯示倒數':'工作倒數已關閉，可在設定開啟'}</p>}</>:<p>{boundary}</p>}</section>
 <section className="next-rota-card"><h2>Next Rota · 下一次輪值假</h2>{m.nextRota?<button className="text-card" onClick={()=>onNavigate(m.nextRota!.date,true)}><strong>{m.nextRota.date} · Rota {m.nextRota.codes.join(' / ')}</strong><span>{m.nextRota.daysAway===0?'今天':`還有 ${m.nextRota.daysAway} 天`} · Rota Off{m.nextRota.doubleRota?' · DR':''}</span><span>查看當日詳情 →</span></button>:<p>已確認範圍內沒有後續 Rota 休假。</p>}
 <details className="upcoming-rota"><summary>查看下一次雙 Rota</summary>{m.nextDoubleRota?<button className="text-card" onClick={()=>onNavigate((m.nextDoubleRota!.dates.find(d=>d>=m.today)??m.nextDoubleRota!.start) as DateKey,true)}>DR · {dateLabel(m.nextDoubleRota.start)}–{dateLabel(m.nextDoubleRota.end)}<span>兩個相鄰本隊更份的 Rota 休假</span></button>:<p>已確認範圍內沒有後續雙 Rota。</p>}</details></section>
 {m.monthly&&<section><h2>{Number(m.today.slice(5,7))}月統計</h2><button className="statistics-link" onClick={()=>onNavigate(m.today,false)} aria-label="本月統計，查看當月月曆"><span className="statistics-grid">{[['Duty',m.monthly.dutyCount],['Off',m.monthly.offCount],['Rota',m.monthly.rotaCount],['CD',m.monthly.cdCount],['CR',m.monthly.swapCount],['Special Duty',m.monthly.specialDutyCount,specialTotals(m.monthly)],['V',m.monthly.vacationCount],['S',m.monthly.sickLeaveCount],['自訂',customEventsInRange(snapshot?.schedule.notes??[],m.today.slice(0,7)+'-01',m.today.slice(0,7)+'-31').length],['DSOA',m.monthly.dsoaCount],['Claim Time-off',m.monthly.claimTimeOffCount,formatDuration(m.monthly.claimTimeOffMinutes)],['Time-off',m.monthly.timeOffCount,formatDuration(m.monthly.timeOffMinutes)]].map(([label,value,total])=><span key={label}><b>{value}{total?' 次':''}</b><span>{statLabel(String(label))}</span>{total&&<small>{total}</small>}</span>)}</span><span className="card-link">查看當月月曆 →</span></button><p className="muted">Rota 包含雙 Rota 的休假日。DSOA 與 Time-off 另行計數。跨月事件按工作開始日歸屬。</p></section>}
 {!!m.legacyWarnings.length&&<details className="warning"><summary>{m.legacyWarnings.length} 筆舊操作需要核對新規則</summary>{m.legacyWarnings.map(w=><p key={w.id}>{w.date}：{w.message}。原排班保留。<button onClick={()=>onNavigate(w.date,true)}>查看紀錄</button></p>)}</details>}
 <button className="primary calendar-entry" onClick={()=>onNavigate(m.today,false)}>查看月曆 →</button>
 </>}
 {space==='demo'&&<details className="home-demo"><summary>Demo 日期與首頁情境</summary><fieldset disabled={busy}><div className="controls"><label>Demo Today<input type="date" value={demoDate} onChange={e=>setDemoDate(e.target.value)}/></label><label>Demo 香港時間<input type="time" value={demoTime} onChange={e=>setDemoTime(e.target.value)}/></label><button onClick={()=>void run(()=>saveDemoClock(demoDate,demoTime))}>套用固定時間</button></div><label>首頁情境<select value={scenario} onChange={e=>setScenario(e.target.value)}>{dashboardScenarios.map(s=><option key={s}>{s}</option>)}</select></label><button onClick={()=>void run(()=>loadDashboardDemo(scenario))}>載入首頁 Demo 情境</button><p>載入情境會重設 Demo 資料，不影響真實資料。固定時間不會自行流逝，重新載入後保留。</p></fieldset></details>}
 </main>;
}
