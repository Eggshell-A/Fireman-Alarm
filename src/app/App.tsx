import {BackupPanel} from '../features/settings/BackupPanel';
import {InstallGuide,isInstalledWebApp} from '../features/settings/InstallGuide';
import {pwaAlarmsPaused} from '../pwaAlarmPolicy.js';
import {AlarmAvailability,AlarmPauseNotice} from './alarmAvailability';
import {RecordsPage} from '../features/records/RecordsPage';
import {HomePage} from '../features/home/HomePage';
import {CalendarPage} from '../features/calendar/CalendarPage';
import {useEffect,useState} from 'react';
import {SetupWizard} from '../features/settings/SetupWizard';
import {SettingsPage} from '../features/settings/SettingsPage';
import {openAppDatabase} from '../storage/db';
import {isOnboardingComplete,readSettings,resetAllUserData,savePreference,type SettingsSnapshot} from '../services/settings';
import {activateOfficialSource} from '../services/schedule';
import {loadOfficialSource} from '../services/officialSource';
import {discardPausedSession,AlarmRuntimeEngine,type RuntimeView} from '../services/alarmRuntime/engine';
import {RingScreen} from '../features/alarm/RingScreen';
import type {AlarmConfig} from '../domain/types';
import {createNativeAlarmAdapter,isNativeRuntime,syncNativeAppearance} from '../services/nativeAlarm/bridge';
import {NativeAlarmCoordinator} from '../services/nativeAlarm/coordinator';
import {shouldStartPwaScheduler} from '../domain/nativeAlarm/ownership';
import {suspendWebPush,disableWebPush,refreshWebPush,webPushChange,webPushDeviceKey,webPushEnabled,webPushStatus} from '../services/webPush/client';
import {parseDateKey} from '../domain/validation/date';
export function App(){
 const [nativeCoordinator]=useState(()=>isNativeRuntime()?new NativeAlarmCoordinator(createNativeAlarmAdapter()):undefined);
 const paused=pwaAlarmsPaused&&!nativeCoordinator;
 const [,setNativeRevision]=useState(0);
 const [pushEnabled,setPushEnabled]=useState(()=>!nativeCoordinator&&webPushEnabled());
 const [installSkipped,setInstallSkipped]=useState(false);
 const [hasWorkAlarms,setHasWorkAlarms]=useState(false);
 const [pushStatus,setPushStatus]=useState(webPushStatus);
 const [space,setSpace]=useState<'live'|'demo'>('live'),[snapshot,setSnapshot]=useState<SettingsSnapshot>(),[page,setPage]=useState('首頁'),[error,setError]=useState(''),[tutorial,setTutorial]=useState(false);
 const [runtime,setRuntime]=useState(()=>new AlarmRuntimeEngine('live')),[runtimeView,setRuntimeView]=useState<RuntimeView>(runtime.view);
 useEffect(()=>{
  if(paused)return;
  const engine=new AlarmRuntimeEngine(space);
  setRuntime(engine);
  const unsubscribe=engine.subscribe(setRuntimeView);
  if(shouldStartPwaScheduler(Boolean(nativeCoordinator)))engine.start();
  return()=>{unsubscribe();engine.stop();};
 },[space,nativeCoordinator,paused]);
 useEffect(()=>{if(!nativeCoordinator||space!=='live')return;const unsubscribe=nativeCoordinator.subscribe(()=>{setNativeRevision(x=>x+1);setRuntimeView(view=>({...view,logs:nativeCoordinator.logs}));});const wake=()=>void nativeCoordinator.sync();window.addEventListener('focus',wake);document.addEventListener('visibilitychange',wake);void nativeCoordinator.sync();return()=>{unsubscribe();window.removeEventListener('focus',wake);document.removeEventListener('visibilitychange',wake);};},[nativeCoordinator,space]);
 useEffect(()=>{if(paused)return;const handle=(event:Event)=>void runtime.test((event as CustomEvent<AlarmConfig>).detail);window.addEventListener('alarm-test',handle);return()=>window.removeEventListener('alarm-test',handle);},[runtime,paused]);
 const [calendarEntry,setCalendarEntry]=useState<{date:string;detail:boolean}>();
 useEffect(()=>{
  if(nativeCoordinator||space!=='live')return;
  const statusChanged=()=>{setPushEnabled(webPushEnabled());setPushStatus(webPushStatus());};
  const sync=()=>{
   if(document.visibilityState!=='visible')return;
   if(paused)void suspendWebPush();
   else void refreshWebPush();
  };
  const storageChanged=(event:StorageEvent)=>{if(event.key===webPushDeviceKey){statusChanged();sync();}};
  window.addEventListener(webPushChange,statusChanged);
  window.addEventListener('storage',storageChanged);
  window.addEventListener('online',sync);
  window.addEventListener('focus',sync);
  if(paused)sync();
  document.addEventListener('visibilitychange',sync);
  return()=>{
   window.removeEventListener(webPushChange,statusChanged);
   window.removeEventListener('storage',storageChanged);
   window.removeEventListener('online',sync);
   window.removeEventListener('focus',sync);
   document.removeEventListener('visibilitychange',sync);
  };
 },[nativeCoordinator,space,paused]);
 useEffect(()=>{
  if(nativeCoordinator||space!=='live'||!['retry','unknown','cancelling'].includes(pushStatus))return;
  const timer=setInterval(()=>{
   if(!navigator.onLine||document.visibilityState!=='visible')return;
   if(paused)void suspendWebPush();
   else void refreshWebPush();
  },60000);
  return()=>clearInterval(timer);
 },[nativeCoordinator,space,paused,pushStatus]);
 useEffect(()=>{
  if(nativeCoordinator||space!=='live')return;
  const openDuty=(raw:unknown)=>{
   if(typeof raw!=='string')return;
   try{const date=parseDateKey(raw);setCalendarEntry({date,detail:true});setPage('月曆');}catch{}
  };
  const params=new URLSearchParams(location.search);
  if(params.has('alarm')&&params.has('scheduleDate')&&paused){
   openDuty(params.get('scheduleDate'));
   params.delete('alarm');params.delete('scheduleDate');
   history.replaceState(null,'',location.pathname+(params.size?'?'+params:''));
  }
  if(params.has('dutyReminderDate')){
   openDuty(params.get('dutyReminderDate'));
   params.delete('dutyReminderDate');
   history.replaceState(null,'',`${location.pathname}${params.size?`?${params}`:''}`);
  }
  const openNotification=(event:MessageEvent)=>{if(event.data?.type==='WEB_DUTY_OPEN')openDuty(event.data.date);else if(paused&&event.data?.type==='ALARM_WAKE')openDuty(event.data.scheduleDate);};
  navigator.serviceWorker?.addEventListener('message',openNotification);
  return()=>navigator.serviceWorker?.removeEventListener('message',openNotification);
 },[nativeCoordinator,space]);

 useEffect(()=>{const params=new URLSearchParams(location.search);const requested=params.get('alarm');if(!requested)return;const log=runtimeView.logs.find(x=>x.id===requested);if(!log)return;if(log.status==='missed'){setCalendarEntry({date:log.occurrence.scheduleDate,detail:true});setPage('月曆');}else if(log.status!=='ringing')setPage('紀錄');params.delete('alarm');params.delete('scheduleDate');history.replaceState(null,'',`${location.pathname}${params.size?`?${params}`:''}`);},[runtimeView.logs]);
 useEffect(()=>{const onClick=(event:MessageEvent)=>{if(event.data?.type!=='ALARM_WAKE')return;const log=runtimeView.logs.find(x=>x.id===event.data.occurrenceId);if(log?.status==='missed'){setCalendarEntry({date:log.occurrence.scheduleDate,detail:true});setPage('月曆');}else if(log?.status!=='ringing'&&event.data.scheduleDate){setCalendarEntry({date:event.data.scheduleDate,detail:true});setPage('月曆');}};navigator.serviceWorker?.addEventListener('message',onClick);return()=>navigator.serviceWorker?.removeEventListener('message',onClick);},[runtimeView.logs]);
 function navigateCalendar(date:string,detail:boolean){setCalendarEntry({date,detail});setPage('月曆');}
 async function reload(){
  const db=await openAppDatabase(space);
  try{
   await loadOfficialSource(db);
   setSnapshot(await readSettings(db));
  }finally{db.close();}
  if(space!=='live'||paused)return;
  if(nativeCoordinator)void nativeCoordinator.sync();
  else{
   if(pushEnabled)await refreshWebPush();
   void runtime.reconcile();
  }
 }
 useEffect(()=>{
  setSnapshot(undefined);setError('');
  let active=true;
  void (async()=>{
   const db=await openAppDatabase(space);
   try{
    const records=await db.getAll('official');
    if(!active)return;
    activateOfficialSource(records);
    if(paused){
     await discardPausedSession(space);
     const logs=(await db.getAll('alarmLogs')).sort((a,b)=>b.scheduledTrigger-a.scheduledTrigger);
     const workAlarms=(await db.getAll('overrides')).some(op=>op.status==='active'&&(
      ((op.type==='special-duty'||op.type==='dsoa')&&op.alarm&&op.alarm.mode!=='unconfigured')||
      (op.type==='vacation'&&op.eveningAlarm)
     ));
     if(active){
      setHasWorkAlarms(workAlarms);
      setRuntimeView({...runtime.view,logs});
     }
    }
    const data=await readSettings(db);
    if(!active)return;
    setSnapshot(data);
    if(!paused&&!nativeCoordinator&&space==='live'&&isOnboardingComplete(data.profile))void refreshWebPush();
   }finally{db.close();}
  })().catch(e=>{if(active)setError(String(e));});
  return()=>{active=false;};
 },[space,nativeCoordinator,paused]);
 useEffect(()=>{sessionStorage.setItem('fire-rota-space',space);},[space]);
 useEffect(()=>{const theme=snapshot?.profile?.theme??'light';document.documentElement.dataset.theme=theme;syncNativeAppearance(theme);},[snapshot?.profile?.theme]);
 async function reset(){
  if(nativeCoordinator)await nativeCoordinator.clearAll(resetAllUserData);
  else{
   if(paused){
    if(await suspendWebPush()==='retry')throw new Error('尚未確認撤回舊提醒，請連線後再重設。');
   }else await disableWebPush();
   await resetAllUserData();
  }
  setHasWorkAlarms(false);
  setRuntimeView({records:[],logs:[],audioBlocked:false,leader:false});
  setSnapshot(undefined);setTutorial(false);setPage('設定');if(space==='demo')setSpace('live');else await reload();}
 async function finishTutorial(){const db=await openAppDatabase(space);try{await savePreference(db,{tutorialCompleted:true});}finally{db.close();}setTutorial(false);await reload();}
 async function acceptPause(){
  try{
   const db=await openAppDatabase(space);
   try{await savePreference(db,{alarmPauseAccepted:true});}finally{db.close();}
   setSnapshot(current=>current?.profile?{...current,profile:{...current.profile,alarmPauseAccepted:true}}:current);
  }catch(e){setError(String(e));}
 }
 const complete=isOnboardingComplete(snapshot?.profile);
 const web=!nativeCoordinator&&space==='live';
 const installFirst=web&&!complete&&!installSkipped&&!snapshot?.identityLocked&&!isInstalledWebApp();
 const welcome=complete&&(!snapshot!.profile!.tutorialCompleted||tutorial);
 const needsWithdrawal=pushEnabled||pushStatus==='retry';
 const hadAlarms=hasWorkAlarms||Boolean(snapshot?.alarms.length||snapshot?.notifications.tomorrowDuty.enabled||runtimeView.logs.length)||pushStatus==='cleared';
 const showPauseNotice=paused&&(!complete||page!=='設定')&&(needsWithdrawal||(complete&&page==='首頁'&&hadAlarms));
 return <AlarmAvailability.Provider value={{paused,status:pushStatus,hasDevice:pushEnabled,accepted:snapshot?.profile?.alarmPauseAccepted,onAccept:complete?acceptPause:undefined}}>
 {!paused&&runtimeView.session&&<RingScreen runtime={runtime} view={runtimeView} demo={space==='demo'}/>}<div className="app-toolbar"><strong>消防輪值</strong><span>{space==='demo'?'DEMO · 獨立資料':nativeCoordinator?'本機資料':'本機資料'}</span></div>{space==='demo'&&<p className="demo-banner">Demo 資料不會影響你的真實設定。</p>}
 {showPauseNotice&&<AlarmPauseNotice compact/>}
 {!paused&&space==='live'&&pushEnabled&&(pushStatus==='retry'||pushStatus==='unknown'||pushStatus==='cancelling')&&<p className="warning" role="status">
  {pushStatus==='cancelling'?'尚未確認撤回舊提醒。':pushStatus==='unknown'?'未能核實提醒是否已排程。':'鎖屏提醒尚未同步。'}請檢查網絡，並另設手機鬧鐘。
 </p>}
 {error?<main><p role="alert">無法讀取設定：{error}</p><button onClick={()=>location.reload()}>重新載入</button></main>:!snapshot?<main><p role="status">正在讀取本機設定…</p></main>:installFirst?<main className="install-intro"><InstallGuide onContinue={()=>{setInstallSkipped(true);window.scrollTo(0,0);}}/></main>:!complete?<><SetupWizard key={space} space={space} snapshot={snapshot} onComplete={reload} onReset={reset}/>{web&&<div className="setup-restore"><BackupPanel newSetup/></div>}</>:<>{welcome&&<section className="welcome"><h2>歡迎使用消防輪值</h2><p>先在設定核對隊別與 Rota。{paused?'鬧鐘與提醒開發中，請另設手機鬧鐘。':<>{nativeCoordinator?'請在設定中允許鬧鐘和通知，並檢查排程狀態。':'PWA 背景執行受瀏覽器與系統限制。'}你可在設定先測試聲音。</>}</p>{web&&tutorial&&<InstallGuide/>}<button onClick={()=>void finishTutorial().catch(e=>setError(String(e)))}>知道了</button></section>}{page==='設定'?<SettingsPage key={space} native={space==='live'?nativeCoordinator:undefined} space={space} snapshot={snapshot} reload={reload} onReset={reset} onTutorial={()=>{setTutorial(true);window.scrollTo(0,0);}}/>:page==='紀錄'?<RecordsPage key={space} runtimeView={runtimeView} space={space} onDataChanged={reload}/>:page==='首頁'?<HomePage key={space} runtimeView={runtimeView} space={space} onNavigate={navigateCalendar} onDataChanged={reload}/>:page==='月曆'?<CalendarPage key={`${space}-${calendarEntry?.date}-${calendarEntry?.detail}`} runtimeView={runtimeView} space={space} entry={calendarEntry} onDataChanged={reload}/>:<main><section><h1>{page}</h1><p>目前無法顯示此頁，請返回設定。</p>{page==='首頁'&&<p>{snapshot.profile!.team}隊 · Rota {snapshot.profile!.rota.primary} / {snapshot.profile!.rota.secondary.number}{snapshot.profile!.rota.secondary.suffix}</p>}<button onClick={()=>setPage('設定')}>前往設定</button></section></main>}<nav className="bottom-nav" aria-label="主要導覽">{['首頁','月曆','紀錄','設定'].map(label=><button key={label} aria-current={page===label?'page':undefined} onClick={()=>{if(label==='月曆')setCalendarEntry(undefined);setPage(label);}}>{label}</button>)}</nav></>}
 </AlarmAvailability.Provider>;
}
