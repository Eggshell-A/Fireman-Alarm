import {useState} from 'react';
import {openAppDatabase} from '../../storage/db';
import {exportBackup,maxBackupBytes,previewBackup,restoreBackup} from '../../services/backup';

type Preview=Awaited<ReturnType<typeof previewBackup>>;
export function BackupPanel({newSetup=false}:{newSetup?:boolean}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [review,setReview]=useState<{raw:string;info:Preview}>();
 async function run(fn:()=>Promise<void>){
  setBusy(true);setMessage('');
  try{await fn();}catch(e){setMessage((e as Error).message);}finally{setBusy(false);}
 }
 async function download(){
  const db=await openAppDatabase();
  try{
   const raw=await exportBackup(db);
   const link=document.createElement('a');
   link.href=URL.createObjectURL(new Blob([raw],{type:'application/json'}));
   link.download='Fireman-Alarm-'+new Date().toISOString().slice(0,10)+'.json';
   document.body.append(link);link.click();link.remove();
   setTimeout(()=>URL.revokeObjectURL(link.href),60000);
   setMessage('請在「檔案」確認備份已儲存。可在下方選取檔案核對。');
  }finally{db.close();}
 }
 async function restore(raw:string){
  const db=await openAppDatabase();
  try{await restoreBackup(db,raw);}finally{db.close();}
  location.reload();
 }
 return <section className="backup-panel"><details onToggle={e=>{if(!e.currentTarget.open){setReview(undefined);setMessage('');}}}>
  <summary>{newSetup?'已有備份？從檔案還原':'輪值資料備份與預覽'}</summary>
  <p>包含隊別、Rota、輪值修改、紀錄、備註及鬧鐘設定。檔案未加密，請自行妥善保管，僅選用自己的備份。</p>
  <p className="muted">檔案只在本機處理。推播授權、運行中的鬧鐘和裝置排程不會轉移。</p>
  <fieldset disabled={busy}>
   {!newSetup&&<button onClick={()=>void run(download)}>匯出本機備份</button>}
   <label>選取備份檔案預覽<input type="file" accept=".json,application/json" onChange={e=>{
    const file=e.target.files?.[0];e.target.value='';setReview(undefined);
    if(file)void run(async()=>{
     if(file.size>maxBackupBytes)throw new Error('只支援 32 MB 以內的備份。');
     const raw=await file.text();
     setReview({raw,info:await previewBackup(raw)});
    });
   }}/></label>
   {review&&<div className="backup-review">
    <h3>備份預覽 · 尚未寫入</h3>
    <p>{review.info.team} 隊 · Rota {review.info.rota.primary} / {review.info.rota.secondary.number}{review.info.rota.secondary.suffix}</p>
    <p>{new Date(review.info.createdAt).toLocaleString('zh-HK',{timeZone:'Asia/Hong_Kong'})}（香港時間）</p>
    <p>輪值修改 {review.info.counts.overrides} 筆 · 歷史 {review.info.counts.history} 筆 · 備註及事項 {review.info.counts.notes} 筆 · 鬧鐘 {review.info.counts.alarms} 個</p>
    {newSetup?<button className="primary" onClick={()=>void run(()=>restore(review.raw))}>確認還原至空白裝置</button>:<p>現有資料不會被覆寫。請在新裝置的首次設定頁面還原。</p>}
    <button onClick={()=>setReview(undefined)}>取消預覽</button>
   </div>}
  </fieldset>
  <p role="status">{busy?'正在檢查本機資料…':message}</p>
 </details></section>;
}
