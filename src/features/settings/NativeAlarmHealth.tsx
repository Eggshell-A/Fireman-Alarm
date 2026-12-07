import {useState} from 'react';
import type {NativeAlarmCoordinator} from '../../services/nativeAlarm/coordinator';

export function NativeAlarmHealthPanel({coordinator}:{coordinator:NativeAlarmCoordinator}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const health=coordinator.health,capabilities=health?.capabilities;
 const labels:Record<string,string>={Healthy:'已同步','Needs Sync':'需要同步','Permission Required':'需要授權',Limited:'功能受限',Error:'同步失敗'};
 async function act(action:()=>Promise<void>){setBusy(true);setMessage('');try{await action();}catch{setMessage('未能完成，請檢查裝置設定後重試。');}finally{setBusy(false);}}
 return <section><h2>鬧鐘狀態</h2>
  <p role="status">{health?labels[health.state]??'正在核對':'正在核對裝置排程…'}</p>
  {capabilities?.mode==='ios-notification'&&<p className="warning">此裝置使用通知提醒，靜音與專注模式可能影響聲音。</p>}
  {capabilities&&capabilities.permission!=='authorized'&&<button disabled={busy} onClick={()=>void act(()=>coordinator.requestAuthorization())}>允許鬧鐘</button>}
  {health&&<><p>已安排 {health.scheduledCount} 個鬧鐘，覆蓋至 {health.coverageThrough??'尚未安排'}。</p><p>下一個鬧鐘：{health.nextAlarmAt?new Date(health.nextAlarmAt).toLocaleString('zh-HK',{timeZone:'Asia/Hong_Kong'}):'尚未安排'}</p></>}
  {coordinator.diagnostics.error&&<p role="alert">無法同步鬧鐘，請檢查授權及裝置設定。</p>}
  <button disabled={busy} onClick={()=>void act(()=>coordinator.sync())}>重新同步鬧鐘</button>
  <p className="muted">請定期開啟 App，以更新之後的鬧鐘。</p><p role="status">{message}</p>
 </section>;
}
