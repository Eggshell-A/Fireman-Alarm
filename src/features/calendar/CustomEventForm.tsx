import {useState} from 'react';
import type {DateKey} from '../../domain/types';
import type {CustomEventDraft,CustomEventNote} from '../../domain/schedule/customEvents';
import {Sheet} from './ModificationForm';

export function CustomEventForm({date,event,onSave,onClose}:{
 date:DateKey;event?:CustomEventNote;onSave:(draft:CustomEventDraft,id?:string)=>Promise<void>;onClose:()=>void;
}){
 const existing=event?.customEvent;
 const [draft,setDraft]=useState<CustomEventDraft>(()=>existing&&event?{...existing,date:event.date}:
  {name:'',date,endDate:date,unit:'count',note:''});
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const timing=draft.timing;
 const defaultTiming={pattern:'continuous' as const,start:'09:00',end:'17:00',overnight:false};
 async function submit(){
  setError('');setBusy(true);
  try{await onSave(draft,event?.id);onClose();}
  catch(e){setError((e as Error).message);}
  finally{setBusy(false);}
 }
 return <Sheet title={event?'編輯自訂事項':'新增自訂事項'} onClose={()=>{if(!busy)onClose();}}>
  <form onSubmit={e=>{e.preventDefault();void submit();}}>
   <fieldset disabled={busy}>
    <label>事項名稱<input required maxLength={100} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
    <label>開始日期<input required type="date" value={draft.date} onChange={e=>{
     const date=e.target.value;
     setDraft({...draft,date,endDate:!date||draft.endDate===draft.date||draft.endDate<date?date:draft.endDate});
    }}/></label>
    <label>結束日期<input required type="date" min={draft.date} value={draft.endDate} onChange={e=>setDraft({...draft,endDate:e.target.value})}/></label>
    <label>計算方式<select value={draft.unit} onChange={e=>{
     const unit=e.target.value as CustomEventDraft['unit'];
     setDraft({...draft,unit,timing:unit==='hours'?timing??defaultTiming:timing});
    }}>
     <option value="count">次數</option><option value="days">日曆天數</option><option value="hours">時數</option>
    </select></label>
    {draft.unit!=='hours'&&<label className="check"><input type="checkbox" checked={Boolean(timing)} onChange={e=>setDraft({...draft,timing:e.target.checked?defaultTiming:undefined})}/>設定時間</label>}
    {timing&&<>
     {draft.endDate>draft.date&&<label>時間模式<select value={timing.pattern} onChange={e=>setDraft({...draft,timing:{...timing,pattern:e.target.value as typeof timing.pattern}})}>
      <option value="continuous">連續計算</option><option value="daily">每日固定時段</option>
     </select></label>}
     <label>開始時間<input required type="time" value={timing.start} onChange={e=>setDraft({...draft,timing:{...timing,start:e.target.value}})}/></label>
     <label>結束時間<input required type="time" value={timing.end} onChange={e=>setDraft({...draft,timing:{...timing,end:e.target.value}})}/></label>
     {timing.pattern==='daily'&&<label className="check"><input type="checkbox" checked={timing.overnight} onChange={e=>setDraft({...draft,timing:{...timing,overnight:e.target.checked}})}/>每日翌日結束</label>}
    </>}
    <label>備註（選填）<textarea rows={3} value={draft.note} onChange={e=>setDraft({...draft,note:e.target.value})}/></label>
    <button className="primary" type="submit">儲存自訂事項</button>
   </fieldset>
   {error&&<p className="warning" role="alert">{error}</p>}
  </form>
 </Sheet>;
}
