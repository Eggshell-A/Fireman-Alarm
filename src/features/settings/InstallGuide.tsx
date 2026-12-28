import {useState} from 'react';

export function isInstalledWebApp(){
 return window.matchMedia?.('(display-mode: standalone)').matches||
  (navigator as Navigator&{standalone?:boolean}).standalone===true;
}

function ShareIcon(){
 return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <path d="M12 14V2m-4 4 4-4 4 4M7 9H4v12h16V9h-3"/>
 </svg>;
}

export function InstallGuide({onContinue}:{onContinue?:()=>void}){
 const [android,setAndroid]=useState(()=>typeof navigator!=='undefined'&&/Android/i.test(navigator.userAgent));
 return <section className="install-guide" aria-labelledby="installation-title">
  <div className="install-heading"><img src="/icon-180.png" width="58" height="58" alt=""/>
   <div><span className="eyebrow">消防輪值 · 首次使用</span><h2 id="installation-title">加入主畫面</h2></div>
  </div>
  <p>建議先將消防輪值加入手機主畫面，再從圖示開啟並設定隊別和 Rota。</p>
  <div className="platform-picker" role="group" aria-label="手機系統">
   <button aria-pressed={!android} onClick={()=>setAndroid(false)}>iPhone</button>
   <button aria-pressed={android} onClick={()=>setAndroid(true)}>Android</button>
  </div>
  <ol>
   <li>{android?<>在 <b>Chrome</b> 開啟本頁，按右上角的「⋮」選單。</>:<>在 <b>Safari</b> 開啟本頁，按 <ShareIcon/>「分享」。如未見此按鈕，請先按「更多」。</>}</li>
   <li>{android?'選「加到主畫面」或「安裝應用程式」，按指示完成。':<>選「<b>加入主畫面</b>」。如有「打開為網頁 App」選項，請開啟，然後按「加入」。</>}</li>
   <li>回到主畫面，點按「<b>消防輪值</b>」圖示開始設定。</li>
  </ol>
  {!android&&<details><summary>找不到「加入主畫面」？</summary><p>捲到分享選單底部，按「編輯動作」，把「加入主畫面」加到選單。</p></details>}
  <p className="install-storage">輪值資料只保存在此裝置。iPhone 的網頁版及主畫面版會分開儲存，資料不會自動轉移。已有紀錄時，請先在原版本的設定匯出備份。</p>
  {onContinue&&<button className="continue-web" onClick={onContinue}>繼續使用網頁版</button>}
 </section>;
}
