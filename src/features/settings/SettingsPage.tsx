import {BackupPanel} from './BackupPanel';
import {UpdatePanel} from './UpdatePanel';
import {AlarmPauseNotice,useAlarmAvailability} from '../../app/alarmAvailability';
import {useEffect,useState} from 'react';
import type {AlarmConfig} from '../../domain/types';
import type {DatabaseNamespace} from '../../storage/schema';
import {openAppDatabase} from '../../storage/db';
import {saveProfile} from '../../services/operations';
import {saveGlobalAlarmState,deleteAlarm,saveAlarm,saveNotifications,savePreference,identityChanged,LastAlarmConfirmationRequired,type SettingsSnapshot} from '../../services/settings';
import {AlarmsPanel,IdentityFields,identityDraft,profileFromDraft,NotificationFields,PermissionPanel,useConfirmation} from './components';
import type {NativeAlarmCoordinator} from '../../services/nativeAlarm/coordinator';
import {WebPushPanel} from './WebPushPanel';
import {isNativeRuntime} from '../../services/nativeAlarm/bridge';
import {NativeAlarmHealthPanel} from './NativeAlarmHealth';
export function SettingsPage({space,snapshot,reload,onReset,onTutorial,native}:{space:DatabaseNamespace;snapshot:SettingsSnapshot;reload:()=>Promise<void>;onReset:()=>Promise<void>;onTutorial:()=>void;native?:NativeAlarmCoordinator}){
 const {paused}=useAlarmAvailability();
 const profile=snapshot.profile!;
 const [identity,setIdentity]=useState(identityDraft(profile)),[notifications,setNotifications]=useState(snapshot.notifications),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[themeDraft,setThemeDraft]=useState(profile.theme);
 const {confirm,dialog}=useConfirmation();
 useEffect(()=>{setIdentity(identityDraft(profile));setNotifications(snapshot.notifications);setThemeDraft(profile.theme);},[snapshot]);
 async function run(fn:(db:Awaited<ReturnType<typeof openAppDatabase>>)=>Promise<void|false>){setBusy(true);setMessage('');let db;try{db=await openAppDatabase(space);const saved=await fn(db);await reload();setMessage(saved===false?'已取消，設定未變更':'設定已儲存');}catch(e){setMessage((e as Error).message);}finally{db?.close();setBusy(false);}}
 async function commitAlarm(alarm:AlarmConfig){await run(async db=>{try{await saveAlarm(db,alarm);}catch(e){if(e instanceof LastAlarmConfirmationRequired){if(await confirm(e.message,'最後一個上班鬧鐘'))await saveAlarm(db,alarm,true);else return false;}else throw e;}});}
 return <main className="settings-page"><header><h1>設定</h1><p className="identity-summary">{profile.team}隊 · Rota {profile.rota.primary} / {profile.rota.secondary.number}{profile.rota.secondary.suffix}</p></header><fieldset disabled={busy}>
 <section><h2>個人輪值設定</h2>{
  snapshot.identityLocked&&!profile.identityLockAccepted&&<div className="warning identity-warning">
   <span>已有輪值修改或歷史紀錄，隊別和 Rota 已鎖定。更改前須重設 App，其他設定仍可修改。{!isNativeRuntime()&&'請先匯出備份。'}</span>
   <button onClick={()=>void run(db=>savePreference(db,{identityLockAccepted:true}))}>確定</button>
  </div>}<IdentityFields value={identity} onChange={setIdentity} disabled={snapshot.identityLocked} lockedRotaNumber={snapshot.identityLocked?profile.rota.secondary.number:undefined}/><button disabled={snapshot.identityLocked} onClick={()=>void run(async db=>{const updated=profileFromDraft(identity,profile);if(identityChanged(profile,updated)&&!await confirm('修改隊別或 Rota 會重新計算你的預設輪值。確定儲存新設定？','修改個人輪值設定'))return false;await saveProfile(db,updated);})}>儲存輪值設定</button></section>
 {paused?<AlarmPauseNotice/>:<>
 <section><h2>全部鬧鐘控制</h2><p role="status">{profile.globalAlarmState?.globallyPaused?'全部鬧鐘已暫停':'全局暫停未啟用'}</p><button onClick={()=>void run(async db=>{const paused=profile.globalAlarmState?.globallyPaused===true;if(!paused&&!await confirm('暫停所有一般上班鬧鐘及 Special Duty 自訂／引用鬧鐘。每個鬧鐘的啟用設定及單日 Alarm Off 均會保留。確認暫停？','全部暫停鬧鐘'))return false;await saveGlobalAlarmState(db,!paused);})}>{profile.globalAlarmState?.globallyPaused?'恢復鬧鐘':'全部暫停鬧鐘'}</button><p>恢復後按原有個別設定及單日開關判斷，不會把原本關閉的鬧鐘開啟。</p></section>
 <section><h2>上班鬧鐘</h2><AlarmsPanel alarms={snapshot.alarms} onSave={commitAlarm} onDelete={alarm=>run(async db=>{
  if(!await confirm(`刪除「${alarm.name}」（${alarm.time}）？引用它的當值亦會取消這個響鬧時間。如刪除最後一個上班鬧鐘，一般當值將沒有鬧鐘響起。`,'刪除鬧鐘'))return false;
  await deleteAlarm(db,alarm.id);
 })}/></section>
 {native&&<NativeAlarmHealthPanel coordinator={native}/>}
 <section><h2>通知</h2>{space==='live'&&!isNativeRuntime()&&<WebPushPanel/>}{native?.health?.capabilities.platform==='ios'?<><p>本機通知權限：{native.health.capabilities.notification}</p><button onClick={()=>void native.requestReminderAuthorization().catch(e=>setMessage(String(e)))}>要求通知權限</button><p role="status">{native.reminderStatus}</p></>:<PermissionPanel/>}<NotificationFields value={notifications} onChange={setNotifications}/><button onClick={()=>void run(db=>saveNotifications(db,notifications))}>儲存通知設定</button></section>
 </>}
 {isNativeRuntime()&&<section><h2>下一次工作倒數</h2><label><input type="checkbox" checked={profile.countdownEnabled!==false} onChange={e=>{const countdownEnabled=e.target.checked;void run(db=>savePreference(db,{countdownEnabled}));}}/>開始前 12 小時顯示倒數</label><p>一般 Duty 09:00；Special Duty／DSOA 使用各自開始時間。時間以香港時間為準。</p></section>}
 <section><h2>外觀</h2><label>顯示模式<select value={themeDraft} onChange={e=>{const theme=e.target.value as 'light'|'dark';setThemeDraft(theme);void run(db=>savePreference(db,{theme}));}}><option value="light">Light · 淺色</option><option value="dark">Dark · 深色</option></select></label><p>手動選擇，重新載入後保留。</p></section>
 <section><h2>使用提示</h2><button onClick={onTutorial}>查看使用提示</button></section>
 {space==='live'&&!isNativeRuntime()&&<><UpdatePanel/><BackupPanel/></>}
 <section><h2>重設 App</h2><p>清除所有本機使用者資料，包括所有設定、鬧鐘和輪值紀錄。通知權限由系統管理，不會被重設。</p><button className="danger" onClick={()=>void (async()=>{if(await confirm('此操作會永久刪除所有本機資料，包括輪值設定、CD、CR（Change Rota）、特殊當值、Alarm Off、History、Notes、鬧鐘、通知偏好、外觀及教學狀態，無法復原。所有本機資料皆會清除。','重設 App — 無法復原')){setBusy(true);try{await onReset();}catch(e){setMessage(String(e));setBusy(false);}}})()}>Reset App</button></section>
 </fieldset><p role="status" className="save-status">{busy?'處理中…':message}</p>{dialog}</main>;
}
