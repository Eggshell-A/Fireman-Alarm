import {useEffect,useState} from 'react';
import {disableWebPush,enableWebPush,prepareWebPush,supportsWebPush,webPushChange,webPushEnabled,webPushStatus,refreshWebPush} from '../../services/webPush/client';
import {webPushDays} from '../../services/webPush/schedule';

export function WebPushPanel(){
 const [enabled,setEnabled]=useState(webPushEnabled);
 const [status,setStatus]=useState(webPushStatus);
 const [supported]=useState(supportsWebPush);
 const [prepared,setPrepared]=useState<Awaited<ReturnType<typeof prepareWebPush>>>();
 const [unavailable,setUnavailable]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 useEffect(()=>{
  const update=()=>{setEnabled(webPushEnabled());setStatus(webPushStatus());};
  window.addEventListener(webPushChange,update);
  return()=>window.removeEventListener(webPushChange,update);
 },[]);
 useEffect(()=>{
  if(!supported||enabled)return;
  let stale=false;
  void prepareWebPush().then(config=>{if(!stale)setPrepared(config);},error=>{if(!stale)setUnavailable(String(error.message));});
  return()=>{stale=true;};
 },[supported,enabled]);
 async function toggle(){
  setBusy(true);setError('');
  try{
   if(enabled)await disableWebPush();
   else if(prepared)await enableWebPush(prepared);
  }catch(error){
   setError(Notification.permission==='denied'?'請在 iPhone「設定 → 通知」允許消防輪值發送通知。':(error as Error).message);
  }finally{setBusy(false);}
 }
 return <>
  <h3>鎖屏上班提醒</h3>
  {!supported?<p>在 iPhone 上，請先從 Safari 將消防輪值加入主畫面，再從圖示開啟。</p>:
   enabled?<>
    <p role="status">{status==='synced'?`已同步未來 ${webPushDays} 天的上班提醒。請定期開啟 App 更新排程。`:status==='retry'?'提醒尚未同步，請連線後重試。':'正在同步鎖屏提醒。'}</p>
    <div className="actions">
     {status==='retry'&&<button disabled={busy} onClick={()=>void refreshWebPush()}>重新同步提醒</button>}
     <button disabled={busy} onClick={()=>void toggle()}>關閉鎖屏提醒</button>
    </div>
   </>:unavailable?<p>{unavailable}</p>:<>
    <p>開啟後會傳送通知訂閱和接下來的提醒時間，排班、備註及紀錄留在此裝置。</p>
    <button disabled={!prepared||busy} onClick={()=>void toggle()}>開啟鎖屏提醒</button>
   </>}
  {error&&<p role="alert" className="warning">{error}</p>}
 </>;
}
