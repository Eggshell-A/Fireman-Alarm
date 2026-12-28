import {createContext,useContext} from 'react';
import {suspendWebPush,webPushStatus} from '../services/webPush/client';

type Policy={paused:boolean;status?:ReturnType<typeof webPushStatus>;hasDevice?:boolean;accepted?:boolean;onAccept?:()=>Promise<void>};
export const AlarmAvailability=createContext<Policy>({paused:false});
export const useAlarmAvailability=()=>useContext(AlarmAvailability);

export function AlarmPauseNotice({compact=false}:{compact?:boolean}){
 const {status,hasDevice,accepted,onAccept}=useAlarmAvailability();
 const unconfirmed=hasDevice||status==='retry';
 const withdrawal=unconfirmed
  ?status==='retry'?'尚未確認撤回舊提醒，仍可能收到通知。連線後會自動重試。':'正在撤回舊提醒，確認前仍可能收到通知。'
  :status==='cleared'?'已撤回此裝置尚未發送的提醒。':undefined;
 const visible=unconfirmed||!accepted;
 const accept=visible&&!unconfirmed&&onAccept&&<button onClick={()=>void onAccept()}>確定</button>;
 if(compact&&!visible)return null;
 if(compact)return <aside className="alarm-pause-banner" role="status">
  <div><strong>上班鬧鐘及提醒已暫停，請另設手機鬧鐘。</strong>
  {withdrawal&&<span>{withdrawal}</span>}</div>{accept}
 </aside>;
 return <section className="alarm-pause-notice">
  <h2>鬧鐘與通知權限 <span className="badge">開發中</span></h2>
  {visible&&<><p>上班鬧鐘和鎖屏提醒已暫停，毋須授權。請另設手機鬧鐘。</p>
  <p className="muted">原有設定和歷史紀錄已保留。輪值、月曆及統計可照常使用。</p>
  {withdrawal&&<p role="status">{withdrawal}</p>}
  {accept}</>}
  {status==='retry'&&<button onClick={()=>void suspendWebPush()}>重試撤回舊提醒</button>}
 </section>;
}
