import {useAlarmAvailability} from '../../app/alarmAvailability';
import {Capacitor} from '@capacitor/core';
import {useState} from 'react';
import type {AlarmConfig,NotificationConfig} from '../../domain/types';
import {AlarmsPanel,IdentityFields,identityDraft,profileFromDraft,NotificationFields,PermissionPanel,useConfirmation} from './components';
import {completeSetup,defaultNotifications,LastAlarmConfirmationRequired,newAlarm,validateAlarm,validateNotifications,type SettingsSnapshot} from '../../services/settings';
import {validateProfile} from '../../services/operations';
import {openAppDatabase} from '../../storage/db';
import type {DatabaseNamespace} from '../../storage/schema';
export function SetupWizard({space,snapshot,onComplete,onReset}:{space:DatabaseNamespace;snapshot:SettingsSnapshot;onComplete:()=>Promise<void>;onReset:()=>Promise<void>}){
 const {paused}=useAlarmAvailability();
 const [step,setStep]=useState(1),[identity,setIdentity]=useState(identityDraft(snapshot.profile)),[alarms,setAlarms]=useState<AlarmConfig[]>(()=>paused||snapshot.alarms.length?snapshot.alarms:[newAlarm(1)]),[notifications,setNotifications]=useState<NotificationConfig>(snapshot.notifications??structuredClone(defaultNotifications)),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const lockedRotaNumber=snapshot.identityLocked?snapshot.profile?.rota.secondary.number:undefined;
 const {confirm,dialog}=useConfirmation();const titles=['選擇隊別','設定 Rota 1','設定 Rota 2',...(paused?['鬧鐘與通知權限']:['設定上班鬧鐘','設定通知與提醒']),'確認並完成'];
 const finalStep=titles.length;
 function updateDraft(alarm:AlarmConfig){
  setError('');
  setAlarms(current=>current.some(a=>a.id===alarm.id)?current.map(a=>a.id===alarm.id?alarm:a):[...current,alarm]);
 }
 async function saveDraftAlarm(alarm:AlarmConfig){setError('');try{const old=alarms.find(a=>a.id===alarm.id);if(old?.enabled&&!alarm.enabled&&!alarms.some(a=>a.id!==alarm.id&&a.enabled)&&!await confirm(new LastAlarmConfirmationRequired().message,'最後一個上班鬧鐘'))return;updateDraft(alarm);}catch(e){setError((e as Error).message);}}
 function validateStep(){if(step===1&&!['A','B','C'].includes(identity.team))throw new Error('請選擇隊別');if(step===2&&!/^[1-9]$/.test(identity.primary))throw new Error('請選擇 Rota 1');if(step===3&&!/^[A-D]$/.test(identity.suffix))throw new Error('請選擇 Rota 2 字母');if(!paused&&step===4){if(!alarms.length)throw new Error('請建立一個或多個鬧鐘');alarms.forEach(validateAlarm);}if(!paused&&step===5)validateNotifications(notifications);}
 async function next(){setError('');try{validateStep();if(step<finalStep){setStep(step+1);return;}const profile=profileFromDraft(identity,snapshot.profile,lockedRotaNumber);validateProfile(profile);setBusy(true);const db=await openAppDatabase(space);try{await completeSetup(db,profile,alarms,notifications,{skipAlarms:paused});}finally{db.close();}await onComplete();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <main className="setup"><header><span className="eyebrow">消防輪值 · 首次設定</span><h1>建立你的輪值身份</h1><p>資料只保存在此裝置，毋須登入。</p></header><section><p className="step-count">第 {step} / {finalStep} 步</p><h2>{titles[step-1]}</h2><fieldset disabled={busy}>{step<=3&&<IdentityFields value={identity} onChange={setIdentity} step={step} disabled={lockedRotaNumber!==undefined} lockedRotaNumber={lockedRotaNumber}/>} {step===4&&(paused?<><p className="badge">功能開發中</p>
 <p>上班鬧鐘及鎖屏提醒已暫停，請另設手機鬧鐘。</p>
 <p>按「下一步」會自動跳過鬧鐘設定和通知授權。</p></>:<AlarmsPanel alarms={alarms} onSave={saveDraftAlarm} onDraft={updateDraft}/>)} {!paused&&step===5&&<>{Capacitor.getPlatform()==='ios'?<p>完成設定後可在「設定 → 通知」開啟 iPhone 通知權限。</p>:<PermissionPanel/>}<NotificationFields value={notifications} onChange={setNotifications}/><p>通知權限可稍後設定，不影響完成身份設定。</p></>}{step===finalStep&&<><h3>{identity.team}隊 · Rota {identity.primary} / {lockedRotaNumber??identity.primary}{identity.suffix}</h3>{paused?<p>已跳過鬧鐘及通知權限。完成後即可查看輪值。</p>:<>
 <p>已啟用的上班鬧鐘　{alarms.filter(a=>a.enabled).map(a=>a.time).sort().join('、')||'無'}</p><p>明日當值提醒：{notifications.tomorrowDuty.enabled?notifications.tomorrowDuty.time:'關閉'}。</p><p>確認後會一次儲存設定。上班鬧鐘會按有效排班執行。{Capacitor.getPlatform()==='ios'?'請完成設定後允許鬧鐘及通知。':'瀏覽器背景通知可能受系統限制。'}</p></>}</>}<div className="actions">{step>1&&<button onClick={()=>{setError('');setStep(step-1);}}>上一步</button>}<button className="primary" onClick={()=>void next()}>{step===finalStep?'完成設定':'下一步'}</button></div></fieldset>{error&&<p role="alert" className="warning">{error}</p>}</section>{snapshot.identityLocked&&<section><h2>既有資料需要處理</h2><p>既有操作或歷史與未完成的身份設定並存。若無法完成設定，可重設所有本機使用者資料後重新開始。</p><button className="danger" onClick={()=>void (async()=>{if(await confirm('永久刪除真實、Demo 及測試資料，包括輪值、人工修改、History、Notes、鬧鐘、通知、外觀與教學狀態，無法復原。','重設 App — 無法復原')){try{await onReset();}catch(e){setError(String(e));}}})()}>Reset App</button></section>}{dialog}</main>;
}
