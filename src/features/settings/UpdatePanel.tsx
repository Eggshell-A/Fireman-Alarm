import {useEffect,useState} from 'react';
import {version} from '../../../package.json';

export function UpdatePanel(){
 const [waiting,setWaiting]=useState<ServiceWorker>(),[checking,setChecking]=useState(false);
 const [message,setMessage]=useState('');
 useEffect(()=>{
  let active=true,registration:ServiceWorkerRegistration|undefined;
  const inspect=()=>{
   if(!active||!registration)return;
   const installing=registration.installing;
   if(installing){
    installing.addEventListener('statechange',inspect,{once:true});
    if(installing.state==='redundant')setMessage('下載中斷，請再檢查更新。');
   }
   setWaiting(registration.waiting??undefined);
  };
  const blocked=(event:MessageEvent)=>{
   if(event.data?.type==='UPDATE_BLOCKED')setMessage('請先儲存修改並關閉其他消防輪值分頁，再試一次。');
  };
  navigator.serviceWorker?.addEventListener('message',blocked);
  void navigator.serviceWorker?.getRegistration().then(r=>{
   if(!active||!r)return;
   registration=r;r.addEventListener('updatefound',inspect);inspect();
  }).catch(()=>setMessage('無法讀取更新狀態。'));
  return()=>{active=false;registration?.removeEventListener('updatefound',inspect);navigator.serviceWorker?.removeEventListener('message',blocked);};
 },[]);
 async function check(){
  setMessage('');setChecking(true);
  try{
   const reg=await navigator.serviceWorker?.getRegistration();
   if(!reg){setMessage('離線功能尚未就緒，請稍後重試。');return;}
   if(!navigator.onLine)throw new Error();
   await reg.update();
   if(reg.waiting)setWaiting(reg.waiting);
   else setMessage(reg.installing?'正在下載更新…':'目前已是最新版本。');
  }catch{setMessage('暫時無法檢查更新，請連線後重試。');}
  finally{setChecking(false);}
 }
 return <section><h2>版本與更新</h2><p>消防輪值 {version}</p>
  {waiting?<><p>新版本已就緒。請先儲存修改並關閉其他分頁，更新後會重新載入。</p>
   <button onClick={()=>{setMessage('');waiting.postMessage({type:'ACTIVATE_IF_ALONE'});}}>立即更新</button></>
   :<button disabled={checking} onClick={()=>void check()}>{checking?'正在檢查…':'檢查更新'}</button>}
  {message&&<p role="status">{message}</p>}
 </section>;
}
