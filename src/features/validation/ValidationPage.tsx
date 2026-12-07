import {useState} from 'react';
import {baseScheduleResolver} from '../../services/schedule';
import {baselineDays,baselineSource,rotaCells} from '../../data/baseline/2027';
import {validateStorage} from '../../services/storageValidation';
const samples=['2027-01-01','2027-01-31','2027-02-01','2027-02-28','2027-03-01','2027-05-04','2027-12-31'];
export function ValidationPage(){
 const [date,setDate]=useState('2027-01-01'),[team,setTeam]=useState('A'),[storage,setStorage]=useState('尚未驗證'),[busy,setBusy]=useState(false);
 let result;let error='';try{result=baseScheduleResolver.resolve(date,team);}catch(e){error=(e as Error).message;}
 async function probe(){setBusy(true);try{setStorage(await validateStorage());}catch(e){setStorage(`儲存失敗：${(e as Error).message}`);}finally{setBusy(false);}}
 return <main><header><span className="eyebrow">消防輪值 · PHASE 1</span><h1>輪值基準驗證</h1><p>先確認每一天的原始資料，再建立個人輪值。</p><span className="badge">基礎引擎 · 尚非最終排班</span></header>
 <section className="metrics"><div><b>{baselineDays.length}</b><span>官方日期</span></div><div><b>{rotaCells.length}</b><span>原始 Rota 格</span></div><div><b>17</b><span>公眾假期標記</span></div></section>
 <section><h2>指定日期核對</h2><div className="controls"><label>香港日期<input aria-label="香港日期" type="date" value={date} onChange={e=>setDate(e.target.value)}/></label><label>驗證隊別<select value={team} onChange={e=>setTeam(e.target.value)}><option>A</option><option>B</option><option>C</option></select></label></div><div className="samples">{samples.map(d=><button key={d} onClick={()=>setDate(d)}>{d.slice(5)}</button>)}</div>
 {error?<p role="alert" className="warning">{error}</p>:result&&<><div className="result"><div><small>PDF 當值隊別</small><strong>{result.base.dutyTeam} 隊</strong></div><div><small>所選隊別基礎狀態</small><strong>{result.originalState==='Duty'?'當值 Duty':'休息 Off'}</strong></div><div><small>公眾假期標記</small><strong>{result.isPublicHoliday?'有':'無'}</strong></div></div><p className="warning">僅為 Base Schedule。Rota、人工修改尚未計算，Final State 尚未產生，不可用於鬧鐘。</p><h3>PDF 格位記錄</h3>{result.rota.sourceCells.map(c=><p key={c.id}>{c.startDate} 至 {c.endDate}：<b>{c.primary} / {c.secondary}</b>（原文 {c.rawSecondary}）</p>)}<p className="muted">此頁只展示 Phase 1 原始格位；Phase 2 工作台會計算個人 Rota 與 Final Schedule。</p><details><summary>查看完整解析輸出</summary><pre>{JSON.stringify(result,null,2)}</pre></details></>}
 </section><section><h2>資料與儲存檢查</h2><p>五月 4–6 日格位原文為 9a，已保留為 9A，未自行修正。</p><p>2028 起保留 generator 介面，未注入未確認的循環規則。</p><button className="primary" disabled={busy} onClick={probe}>{busy?'驗證中…':'驗證本機儲存'}</button><p role="status">{storage}</p><details><summary>資料來源與指紋</summary><p>{baselineSource.title}，第 1 頁</p><code>{baselineSource.sha256}</code></details></section><footer>Phase 1 驗證工作台 · 無登入 · 無雲端 · 未啟用任何鬧鐘</footer></main>;
}
