import {useEffect,useRef,useState} from 'react';
import type {RuntimeView,AlarmRuntimeEngine} from '../../services/alarmRuntime/engine';
import {canSnooze} from '../../domain/alarmRuntime/lifecycle';
export function RingScreen({runtime,view,demo=false}:{runtime:AlarmRuntimeEngine;view:RuntimeView;demo?:boolean}){
 const session=view.session!;const button=useRef<HTMLButtonElement>(null);const track=useRef<HTMLDivElement>(null);const start=useRef<number|undefined>(undefined);const [progress,setProgress]=useState(0);const [now,setNow]=useState(Date.now());
 useEffect(()=>{button.current?.focus();const id=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(id);},[]);
 const displayNow=demo?session.startedAt:now;
 const time=new Intl.DateTimeFormat('zh-HK',{timeZone:'Asia/Hong_Kong',hour:'2-digit',minute:'2-digit',hour12:false}).format(displayNow);
 const date=new Intl.DateTimeFormat('zh-HK',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'long',day:'numeric',weekday:'long'}).format(displayNow);
 const snooze=session.test?!view.testSnoozed:canSnooze(session,view.records);
 return <div className="ring-backdrop" role="alertdialog" aria-modal="true" aria-label="鬧鐘正在響" onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();void runtime.stopRing();}}}><main className="ring-screen"><span className="eyebrow">{demo?'Demo · 模擬時間':session.test?'測試鬧鐘':'上班鬧鐘'}</span><time className="ring-clock">{time}</time><p>{date}</p>{!view.leader&&<p className="warning">鬧鐘正在另一分頁響；此分頁不會重複播放聲音。</p>}{view.audioBlocked&&<div className="ring-audio-warning" role="alert"><p>瀏覽器阻止自動播放，請點擊啟動鬧鐘聲音。</p><button onClick={()=>void runtime.retryAudio()}>啟動聲音</button></div>}
 {view.demoVibrationUnavailable&&<p className="warning">Demo 模擬：此裝置不支援震動；視覺與聲音鬧鐘仍可使用。</p>}{session.occurrences.map(o=><article className="ring-item" key={o.occurrenceId}><h1>{o.alarmLabel}</h1><p><strong>{o.workType}</strong> · {o.scheduleDate}</p><p>工作 {o.workStartTime}–{o.workEndNextDay?'翌日':''}{o.workEndTime}</p>{o.verificationStatus==='projected'&&<p className="warning">推算排班</p>}</article>)}{session.joinedCount>0&&<p role="status">另有 {session.joinedCount} 個鬧鐘加入</p>}
 <div ref={track} className="swipe-stop" aria-label="向右滑動停止鬧鐘" onPointerDown={e=>{start.current=e.clientX;e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{if(start.current!==undefined)setProgress(Math.min((track.current?.clientWidth??300)-72,Math.max(0,e.clientX-start.current)));}} onPointerUp={()=>{if(progress>=((track.current?.clientWidth??300)-72)*0.8)void runtime.stopRing();start.current=undefined;setProgress(0);}} onPointerCancel={()=>{start.current=undefined;setProgress(0);}}><span className="swipe-thumb" style={{transform:`translateX(${progress}px)`}}>→</span><span>向右滑動停止</span></div>
 <button ref={button} className="ring-stop" onClick={()=>void runtime.stopRing()} aria-label="停止鬧鐘">停止鬧鐘</button>{snooze&&<button className="ring-snooze" onClick={()=>void runtime.snooze()}>5 分鐘後再響（只可一次）</button>}{demo&&<button className="ring-snooze" onClick={()=>void runtime.advanceDemo(5)}>Demo：時間前進 5 分鐘</button>}
 <p className="muted">PWA 背景播放受瀏覽器及系統限制。</p></main></div>;
}
