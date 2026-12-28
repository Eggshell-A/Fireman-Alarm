// Run against a local production build only. Use a fresh Chrome context, no external traffic.
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFileSync} from 'node:fs';
import {extname} from 'node:path';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const paused=!process.argv.includes('--enabled');
const methods=[];
let buildDir=process.env.FIREMAN_PRIOR_DIST||'dist';
let confirmDelete=false,update=false;
const server=http.createServer((req,res)=>{
 const path=new URL(req.url,'http://127.0.0.1').pathname;
 if(path.startsWith('/api/')){
  methods.push([req.method,path]);
  if(req.method==='DELETE'&&confirmDelete)return res.writeHead(204).end();
  return res.writeHead(503).end();
 }
 const file=path==='/'?'/index.html':path;
 if(!/^\/[\w/.\-]+$/.test(file)||file.includes('..'))return res.writeHead(400).end();
 try{
  const data=readFileSync(buildDir+file);
  const type={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.wav':'audio/wav'}[extname(file)];
  res.writeHead(200,{'Content-Type':type||'application/octet-stream','Cache-Control':'no-store'}).end(update&&file==='/sw.js'?data+'\n// update fixture':data);
 }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true,args:['--disable-background-networking']});
 const context=await browser.newContext({viewport:{width:375,height:812},isMobile:true,hasTouch:true,timezoneId:'Asia/Hong_Kong',locale:'zh-HK'});
 await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 if(process.env.FIREMAN_PRIOR_DIST){
  // Install the previous production shell first. A waiting update takes over
  // after its last old window closes, without clearing the origin or profile.
  const old=await context.newPage();
  old.setDefaultTimeout(8000);
  await old.goto(origin);
  const click=name=>old.getByRole('button',{name,exact:true}).click();
  for(const val of ['A','3','A']){await old.locator('select').first().selectOption(val);await click('下一步');}
  const wasPaused=await old.locator('.alarm-card input[type=time]').count()===0;
  if(!wasPaused){
   await old.locator('.alarm-card input[type=time]').fill('08:10');
   await click('儲存鬧鐘');await click('下一步');
  }
  await click('下一步');await click('完成設定');await click('知道了');
  if(wasPaused)await old.evaluate(async()=>{
   const db=await new Promise((ok,no)=>{const r=indexedDB.open('fire-rota-live');r.onsuccess=()=>ok(r.result);r.onerror=no;});
   const tx=db.transaction('alarms','readwrite');
   tx.objectStore('alarms').put({id:'retained',name:'上班',time:'08:10',enabled:true,ringtone:{kind:'builtin',id:'default'},vibration:true,snoozeMinutes:5,maxSnoozes:1});
   await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=no;});
   db.close();
  });
  await old.locator('.status-pair').waitFor();
  await old.getByText('知道了',{exact:true}).waitFor({state:'hidden'});
  await old.evaluate(async()=>{await navigator.serviceWorker.ready;});
  await old.reload();await old.locator('.status-pair').waitFor();
  assert(await old.evaluate(()=>!!navigator.serviceWorker.controller));
  buildDir='dist';
  const [upgrade]=await Promise.all([
   context.waitForEvent('serviceworker',{timeout:6000}),
   old.evaluate(async()=>{await (await navigator.serviceWorker.ready).update();})
  ]);
  await old.waitForFunction(async()=>(await navigator.serviceWorker.ready).waiting?.state==='installed');
  // The previous worker may also report "activated". Observe this exact worker.
  await upgrade.evaluate(()=>{
   self.updateActivated=new Promise(resolve=>self.addEventListener('activate',()=>resolve(true),{once:true}));
  });
  await old.evaluate(()=>localStorage.setItem('fire-rota-web-push-device','c'.repeat(64)));
  await old.close();
  // Switching the test browser offline before activation can halt the update.
  await upgrade.evaluate(async()=>{
   const active=await Promise.race([self.updateActivated,new Promise(resolve=>setTimeout(()=>resolve(false),5000))]);
   if(!active)throw new Error('Did not receive the replacement worker activation');
   const end=Date.now()+5000;
   while(self.registration.waiting||self.registration.active?.state!=='activated'){
    if(Date.now()>=end)throw new Error('Previous window closed but worker has not activated');
    await new Promise(resolve=>setTimeout(resolve,50));
   }
  });
  await context.setOffline(true);
 }
 const p=await context.newPage();
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.setDefaultTimeout(5000);
 await p.addInitScript(()=>{
  window.permissionRequests=0;
  Notification.requestPermission=async()=>{window.permissionRequests++;return 'denied';};
  window.records=async(name,seed)=>{
   const db=await new Promise((ok,no)=>{const r=indexedDB.open('fire-rota-live');r.onsuccess=()=>ok(r.result);r.onerror=no;});
   try{
    const tx=db.transaction(name,seed?'readwrite':'readonly');
    if(seed)tx.objectStore(name).put(seed);
    const req=tx.objectStore(name).getAll();
    await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=no;});
    return req.result;
   }finally{db.close();}
  };
 });
 const button=name=>p.getByRole('button',{name,exact:true}).click();
 const text=()=>p.locator('body').innerText();
 const times=()=>p.evaluate(async()=>(await window.records('alarms')).map(a=>a.time).sort());
 const openDay=async date=>{
  if(await p.locator('.day-detail').isVisible())await button('← 返回月曆');
  else await button('月曆');
  await button('前往日期');await p.locator('dialog input[type=date]').fill(date);await button('查看日期');
  await p.getByText('當日操作',{exact:true}).waitFor();
 };
 await p.goto(origin);
 if(process.env.FIREMAN_PRIOR_DIST){
  await p.locator('.status-pair').waitFor();
  await p.waitForFunction(()=>document.body.innerText.includes('尚未確認撤回'));
  assert.deepEqual(await times(),['08:10']);
  assert.equal(methods.length,0);
  confirmDelete=true;
  await context.setOffline(false);
  await p.waitForFunction(()=>!localStorage.getItem('fire-rota-web-push-device'));
  await button('設定');
  assert.match(await text(),/已撤回/);
  assert.match(await text(),/開發中/);
  assert.deepEqual(await times(),['08:10']);
  assert.equal(await p.evaluate(()=>window.permissionRequests),0);
  assert.deepEqual(methods,[['DELETE','/api/web-push/schedule']]);
  assert.deepEqual(errors,[]);
  console.log('Chrome',browser.version(),'prior installed shell to offline paused upgrade and reconnect passed');
 }else{
  await p.getByRole('heading',{name:'加入主畫面'}).waitFor();
  assert.equal(await p.locator('select').count(),0);
  assert.match(await text(),/分開儲存/);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await button('Android');assert.match(await text(),/Chrome/);await button('iPhone');
  if(process.env.FIREMAN_CAPTURE_DIR)await p.screenshot({path:process.env.FIREMAN_CAPTURE_DIR+'/install.png',fullPage:true});
  await button('繼續使用網頁版');
  for(const val of ['A','3','A']){await p.locator('select').first().selectOption(val);await button('下一步');}
  const alarmTimes=p.locator('.alarm-card input[type=time]');
  if(paused){
   assert.match(await text(),/開發中/);
   assert.equal(await alarmTimes.count(),0);
   await button('下一步');
   await button('上一步');await button('下一步');
  }else{
   await alarmTimes.first().fill('');
   await button('下一步');
   await p.getByRole('alert').waitFor();
   await alarmTimes.first().fill('08:10');
   const toggle=p.locator('.alarm-card input[type=checkbox]').first();
   await toggle.click();await button('取消');
   assert(await toggle.isChecked());
   await button('新增上班鬧鐘');
   await alarmTimes.last().fill('08:25');
   await button('下一步');await button('上一步');
   assert.deepEqual(await alarmTimes.evaluateAll(items=>items.map(i=>i.value)),['08:10','08:25']);
   await button('下一步');await button('下一步');
   assert.match(await text(),/08:10.*08:25/s);
  }
  await button('完成設定');await button('知道了');await p.locator('.status-pair').waitFor();
  assert.deepEqual(await times(),paused?[]:['08:10','08:25']);
  await button('設定');
  if(paused){
   assert.match(await text(),/開發中/);
   assert.doesNotMatch(await text(),/新增上班鬧鐘|測試鬧鐘|要求通知權限|開啟鎖屏提醒/);
   assert.doesNotMatch(await text(),/工作倒數/);
   await button('查看使用提示');await p.getByRole('heading',{name:'加入主畫面'}).waitFor();await button('知道了');
   await openDay('2027-01-03');
   assert.doesNotMatch(await text(),/當日鬧鐘/);
   await button('新增 DSOA');
   assert.doesNotMatch(await p.locator('dialog').innerText(),/Alarm|鬧鐘/);
   await button('預覽修改');
   assert.doesNotMatch(await p.locator('dialog').innerText(),/鬧鐘/);
   await button('確認儲存');
   await p.locator('dialog').waitFor({state:'detached'});
   assert.equal(await p.evaluate(async()=>(await window.records('overrides')).find(o=>o.type==='dsoa').alarm),undefined);
   await openDay('2027-01-07');
   await button('Vacation');
   await p.locator('dialog select:has(option[value="early"])').selectOption('early');
   assert.doesNotMatch(await p.locator('dialog').innerText(),/Alarm|鬧鐘/);
   await button('關閉對話框');
   await button('Special Duty');
   assert.equal(await p.locator('dialog .special-duty-alarm').count(),0);
   await button('關閉對話框');
   assert.equal(await p.evaluate(()=>window.permissionRequests),0);
   await p.evaluate(async()=>{
    await navigator.serviceWorker.ready;
    await window.records('overrides',{id:'former-work',status:'active',type:'special-duty',date:'2027-01-09',endDate:'2027-01-09',startTime:'09:00',endTime:'17:00',pattern:'continuous',dutyType:'課程',alarm:{mode:'existing-alarm',alarmIds:['old']}});
    await window.records('notifications',{id:'notifications',tomorrowDuty:{enabled:true,time:'19:55'},doubleRotaReminder:{enabled:false,time:'20:00'}});
    await window.records('alarms',{id:'old',name:'早更',time:'08:30',enabled:true,ringtone:{kind:'builtin',id:'default'},vibration:true,snoozeMinutes:5,maxSnoozes:1});
    localStorage.setItem('fire-rota-web-push-device','b'.repeat(64));
   });
   await p.reload();await p.locator('.status-pair').waitFor();
   await p.waitForFunction(()=>document.body.innerText.includes('尚未確認撤回'));
   assert.deepEqual(await times(),['08:30']);
   assert(await p.evaluate(()=>localStorage.getItem('fire-rota-web-push-device')));
   confirmDelete=true;
   await p.evaluate(()=>window.dispatchEvent(new Event('online')));
   await p.waitForFunction(()=>!localStorage.getItem('fire-rota-web-push-device'));
   await button('設定');assert.match(await text(),/已撤回/);
   assert(methods.length>=2&&methods.every(([method,path])=>method==='DELETE'&&path==='/api/web-push/schedule'));
   await p.locator('.alarm-pause-notice').getByText('確定',{exact:true}).click();
   await p.locator('.identity-warning button').click();
   await p.locator('.identity-warning').waitFor({state:'detached'});
   await p.reload();await p.locator('.status-pair').waitFor();
   assert.equal(await p.locator('.alarm-pause-banner').count(),0);
   await button('設定');
   assert.equal(await p.locator('.identity-warning').count(),0);
   assert(await p.locator('.settings-page select').first().isDisabled());
   await p.locator('.backup-panel summary').click();
   const [download]=await Promise.all([p.waitForEvent('download',{timeout:6000}),button('匯出本機備份')]);
   const file={name:'backup.json',mimeType:'application/json',buffer:readFileSync(await download.path())};
   await p.locator('input[type=file]').setInputFiles(file);
   await p.getByText('備份預覽 · 尚未寫入').waitFor();
   assert.equal(await p.getByRole('button',{name:'確認還原至空白裝置'}).count(),0);
   const other=await browser.newContext({viewport:{width:320,height:640},isMobile:true,hasTouch:true});
   await other.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   await other.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true}));
   const q=await other.newPage();q.setDefaultTimeout(6000);
   await q.goto(origin);await q.locator('select').first().waitFor();
   assert.equal(await q.locator('.install-guide').count(),0);
   await q.locator('.backup-panel summary').click();
   await q.locator('input[type=file]').setInputFiles(file);
   await q.getByText('備份預覽 · 尚未寫入').waitFor();
   assert(await q.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await q.getByRole('button',{name:'確認還原至空白裝置'}).click();
   await q.locator('.status-pair').waitFor();
   assert.match(await q.locator('.identity-summary').innerText(),/A隊.*3A/);
   await other.close();
   console.log('Backup preview and standalone restore passed');
   await context.setOffline(true);await button('檢查更新');
   await p.getByText(/暫時無法檢查更新/).waitFor();await context.setOffline(false);
   const second=await context.newPage();
   await second.goto(origin);await second.locator('.status-pair').waitFor();
   await second.getByRole('button',{name:'月曆',exact:true}).click();
   await second.getByRole('button',{name:'前往日期',exact:true}).click();
   const draft=second.locator('dialog input[type=date]');
   await draft.fill('2027-04-21');
   update=true;await button('檢查更新');await button('立即更新');
   await p.getByText(/請先儲存修改並關閉其他消防輪值分頁/).waitFor();
   assert.equal(await draft.inputValue(),'2027-04-21');
   await second.close();await button('立即更新');
   await p.locator('.status-pair').waitFor();
   assert.deepEqual(await times(),['08:30']);
   console.log('Offline check, two-window deferral and explicit update passed');
   await button('紀錄');
   await p.getByRole('button',{name:'查看 Claim Time-off（賺取） 詳情'}).waitFor();
   await p.getByRole('button',{name:'查看 Time-off（扣減） 詳情'}).waitFor();
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await openDay('2027-01-09');
   assert.doesNotMatch(await text(),/星期六 · 星期六/);
   await button('管理／取代 Special Duty');
   await p.getByLabel('Duty 開始時間').fill('08:00');
   await button('預覽修改');
   await p.locator('.modification-preview').waitFor();
   assert.doesNotMatch(await p.locator('dialog').innerText(),/鬧鐘/);
   await button('確認儲存並取代');
   await p.locator('dialog').waitFor({state:'detached'});
   const retained=await p.evaluate(async()=>(await window.records('overrides')).find(o=>o.type==='special-duty'&&o.status==='active'));
   assert.deepEqual(retained.alarm,{mode:'existing-alarm',alarmIds:['old']});
   assert.equal(retained.startTime,'08:00');
   assert.equal(await p.evaluate(async()=>(await window.records('notifications'))[0].tomorrowDuty.time),'19:55');
   assert.equal(await p.evaluate(async()=>(await window.records('runtime')).length),0);
   assert.equal(await p.evaluate(()=>window.permissionRequests),0);
   await context.setOffline(true);await p.reload();await p.locator('.status-pair').waitFor();
   assert.deepEqual(await times(),['08:30']);
   for(const query of ['dutyReminderDate=2027-01-03','alarm=old&scheduleDate=2027-01-03']){
    await p.goto(origin+'/?'+query);
    await p.locator('.day-detail h1').getByText('2027-01-03').or(p.locator('.day-detail h1').filter({hasText:'2027-01-03'})).first().waitFor();
   }
   assert.equal(await p.evaluate(()=>fetch('/api/web-push/config').then(()=>true,()=>false)),false);
   assert.equal(await p.evaluate(()=>window.permissionRequests),0);
  }else{
   await alarmTimes.first().fill('08:20');
   await p.locator('.alarm-card input[type=checkbox]').first().click();
   await p.getByText('設定已儲存',{exact:true}).waitFor();
   assert.deepEqual(await times(),['08:10','08:25']);
   assert.equal(await alarmTimes.first().inputValue(),'08:20');
   await p.reload();await p.locator('.status-pair').waitFor();
   assert.deepEqual(await times(),['08:10','08:25']);
   await openDay('2027-01-03');await button('新增 DSOA');
   await p.locator('dialog select:has(option[value="existing-alarm"])').selectOption('existing-alarm');
   await button('預覽修改');
   await p.getByText(/請選擇一個現有上班鬧鐘/).first().waitFor();
  }
  assert.deepEqual(errors,[]);
  console.log('Chrome',browser.version(),paused?'PWA suspended, withdrawal and offline retention passed':'enabled drafts, toggles and validation passed');
 }
}finally{await browser?.close();server.closeAllConnections();server.close();}
