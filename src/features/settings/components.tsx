import {useEffect,useRef,useState} from 'react';
import {Capacitor} from '@capacitor/core';
import {SoundPreview} from '../alarm/SoundPreview';
import type {AlarmConfig,NotificationConfig,UserProfile} from '../../domain/types';
import {builtinSounds,newAlarm} from '../../services/settings';
import {getDeviceCapabilities,requestNotificationPermission} from '../../services/capabilities';
export type Confirm=(message:string,title?:string)=>Promise<boolean>;
export function useConfirmation(){
 const [request,setRequest]=useState<{message:string;title:string;resolve:(value:boolean)=>void}>();
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{if(request&&!ref.current?.open)ref.current?.showModal();},[request]);
 const confirm:Confirm=(message,title='請確認')=>new Promise(resolve=>setRequest({message,title,resolve}));
 const settle=(yes:boolean)=>{ref.current?.close();request?.resolve(yes);setRequest(undefined);};
 const dialog=request?<dialog ref={ref} aria-labelledby="confirmation-title" onCancel={e=>{e.preventDefault();settle(false);}}><h2 id="confirmation-title">{request.title}</h2><p>{request.message}</p><div className="actions"><button autoFocus onClick={()=>settle(false)}>取消</button><button className="danger" onClick={()=>settle(true)}>確認繼續</button></div></dialog>:null;
 return {confirm,dialog};
}
export interface IdentityDraft {team:string;primary:string;suffix:string}
export const identityDraft=(p?:UserProfile):IdentityDraft=>({team:p?.team??'',primary:p?.rota?.primary??'',suffix:p?.rota?.secondary?.suffix??''});
type RotaNumber=UserProfile['rota']['primary'];
export function IdentityFields({value,onChange,step,disabled=false,lockedRotaNumber}:{value:IdentityDraft;onChange:(v:IdentityDraft)=>void;step?:number;disabled?:boolean;lockedRotaNumber?:RotaNumber}){
 const dropdown=(key:keyof IdentityDraft,label:string,values:string[])=><label key={key}>{label}<select disabled={disabled} value={value[key]} onChange={e=>onChange({...value,[key]:e.target.value})}><option value="">請選擇</option>{values.map(v=><option key={v}>{v}</option>)}</select></label>;
 const numbers=Array.from({length:9},(_,i)=>String(i+1));
 return <div className="controls">{(!step||step===1)&&dropdown('team','隊別',['A','B','C'])}{(!step||step===2)&&dropdown('primary','Rota 1',numbers)}{(!step||step===3)&&<>
  <label>Rota 2 數字（固定）<input readOnly size={10} value={lockedRotaNumber??value.primary} placeholder="先選 Rota 1"/></label>
  {dropdown('suffix','Rota 2 字母',['A','B','C','D'])}
 </>}</div>;
}
export function profileFromDraft(d:IdentityDraft,existing?:UserProfile,lockedRotaNumber?:RotaNumber):UserProfile{
 const primary=d.primary as RotaNumber;
 return {...existing,id:'profile',team:d.team as UserProfile['team'],rota:{primary,secondary:{number:lockedRotaNumber??primary,suffix:d.suffix as UserProfile['rota']['secondary']['suffix']}},timezone:'Asia/Hong_Kong',setupCompleted:true,tutorialCompleted:existing?.tutorialCompleted??false,theme:existing?.theme??'light'};
}
function AlarmRow({alarm,onSave,onTest,onDelete,onDraft}:{alarm:AlarmConfig;onDraft?:(a:AlarmConfig)=>void;onSave:(alarm:AlarmConfig)=>Promise<void>;onTest?:(alarm:AlarmConfig)=>void;onDelete?:(alarm:AlarmConfig)=>Promise<void>}){
 // Wizard edits belong to its parent draft. Settings edits are local until saved.
 const [local,setLocal]=useState(alarm);
 const draft=onDraft?alarm:{...local,enabled:alarm.enabled};
 const setDraft=onDraft??setLocal;
 const dirty=!onDraft&&JSON.stringify(draft)!==JSON.stringify(alarm);
 return <article className="alarm-card"><div className="controls"><label>鬧鐘名稱<input value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label><label>鬧鐘時間<input type="time" required value={draft.time} onChange={e=>setDraft({...draft,time:e.target.value})}/></label><label>內置聲音<select value={draft.ringtone.kind==='builtin'?draft.ringtone.id:''} onChange={e=>setDraft({...draft,ringtone:{kind:'builtin',id:e.target.value}})}>{draft.ringtone.kind==='system'&&<option value="">請選擇內置聲音</option>}{builtinSounds.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label></div><SoundPreview soundId={draft.ringtone.kind==='builtin'?draft.ringtone.id:undefined}/><div className="actions"><label className="check"><input type="checkbox" checked={alarm.enabled} onChange={e=>void onSave({...alarm,enabled:e.target.checked})}/>啟用 {alarm.name}</label><label className="check"><input type="checkbox" checked={draft.vibration} onChange={e=>setDraft({...draft,vibration:e.target.checked})}/>震動</label>{!onDraft&&<button onClick={()=>void onSave(draft)}>儲存鬧鐘</button>}{dirty&&<span className="muted">此鬧鐘有未儲存的修改</span>}{onTest&&<button onClick={()=>onTest(draft)}>測試鬧鐘</button>}{onDelete&&<button onClick={()=>void onDelete(alarm)}>刪除鬧鐘</button>}</div></article>;
}
export function AlarmsPanel({alarms,onSave,onTest,onDelete,onDraft}:{alarms:AlarmConfig[];onDraft?:(a:AlarmConfig)=>void;onSave:(alarm:AlarmConfig)=>Promise<void>;onTest?:(alarm:AlarmConfig)=>void;onDelete?:(alarm:AlarmConfig)=>Promise<void>}){
 const nextNumber=Math.max(alarms.length,...alarms.map(a=>Number(a.name.match(/^上班鬧鐘 (\d+)$/)?.[1]??0)))+1;
 const rows=onDraft?alarms:[...alarms].sort((a,b)=>a.time.localeCompare(b.time)||a.id.localeCompare(b.id));
 return <><p>貪睡 5 分鐘，只可使用一次。</p>
 <p className="muted">{onDraft?'按「下一步」核對時間，完成設定後一併儲存。':'修改名稱、時間、聲音或震動後，請按該列「儲存鬧鐘」。啟用開關只會即時儲存開關狀態。'}</p>
 {rows.map(a=><AlarmRow key={onDraft?a.id:JSON.stringify({...a,enabled:false})} alarm={a} onDraft={onDraft} onSave={onSave} onTest={onTest} onDelete={onDelete}/>)}
 <button onClick={()=>void onSave(newAlarm(nextNumber))}>新增上班鬧鐘</button>{!alarms.some(a=>a.enabled)&&<p className="warning">所有一般上班鬧鐘均已關閉。</p>}</>;
}
export function NotificationFields({value,onChange}:{value:NotificationConfig;onChange:(n:NotificationConfig)=>void}){
 return <><div className="controls"><label className="check"><input type="checkbox" checked={value.tomorrowDuty.enabled} onChange={e=>onChange({...value,tomorrowDuty:{...value.tomorrowDuty,enabled:e.target.checked}})}/>明日當值提醒</label><label>明日當值提醒時間<input type="time" value={value.tomorrowDuty.time} onChange={e=>onChange({...value,tomorrowDuty:{...value.tomorrowDuty,time:e.target.value}})}/></label></div><p className="muted">{Capacitor.getPlatform()==='ios'?'請定期開啟 App 更新未來 14 日的提醒。':'此平台只會儲存提醒設定。'}</p></>;
}
export function PermissionPanel(){
 const [cap,setCap]=useState(getDeviceCapabilities),[message,setMessage]=useState('');
 useEffect(()=>{const refresh=()=>setCap(getDeviceCapabilities());window.addEventListener('focus',refresh);return()=>window.removeEventListener('focus',refresh);},[]);
 const permissionLabel:Record<string,string>={granted:'已允許',default:'未允許',denied:'被拒絕',unsupported:'Browser 不支援'};
 return <div><p>通知權限：<strong>{permissionLabel[cap.notificationPermission]}</strong></p>{cap.notificationPermission==='default'&&<button onClick={async()=>{try{await requestNotificationPermission();setCap(getDeviceCapabilities());window.dispatchEvent(new Event('alarm-capability-change'));}catch(e){setMessage(String(e));}}}>要求通知權限</button>}{cap.notificationPermission==='denied'&&<p className="warning">通知權限已被拒絕，請到瀏覽器／系統設定重新允許。</p>}{cap.notificationPermission==='unsupported'&&<p>此瀏覽器不支援 Notification API，可先儲存提醒偏好。</p>}<button onClick={()=>setCap(getDeviceCapabilities())}>重新檢查通知權限</button>{message&&<p role="alert">{message}</p>}</div>;
}
export function CapabilityPanel(){
 const [cap,setCap]=useState(getDeviceCapabilities);
 useEffect(()=>{const refresh=()=>setCap(getDeviceCapabilities());window.addEventListener('alarm-capability-change',refresh);window.addEventListener('focus',refresh);return()=>{window.removeEventListener('alarm-capability-change',refresh);window.removeEventListener('focus',refresh);};},[]);
 const rows=[['通知',!cap.notificationsSupported?'Unavailable · 不支援':cap.notificationPermission==='granted'?'Supported · 已允許':'Limited · 尚未允許'],['Service Worker',!cap.serviceWorkerSupported?'Unavailable · 不支援':cap.serviceWorkerControlled?'Supported · 已控制頁面':'Limited · 尚未控制'],['聲音播放',cap.audioSupported?'Supported · 具備 Audio API':'Unavailable · 不支援'],['自動播放',cap.audioSupported?'Limited · 可能需要點擊啟動聲音':'Unavailable · 不支援'],['震動',cap.vibrationSupported?'Supported · 可嘗試震動':'Unavailable · 不支援'],['背景執行','Limited · 瀏覽器及系統可暫停計時'],['安裝狀態',cap.isInstalledPwa?'Supported · 目前以獨立模式開啟':'Limited · 目前不是獨立模式'],['頁面可見',document.visibilityState==='visible'?'Supported · 正在顯示':'Limited · 背景分頁']];
 return <><dl className="capabilities">{rows.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><p className="warning">PWA 背景執行受瀏覽器及系統限制；關閉 App、鎖屏或系統終止程序後，鬧鐘不保證響。</p><button onClick={()=>setCap(getDeviceCapabilities())}>重新檢查裝置能力</button></>;
}
