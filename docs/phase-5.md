# Phase 5 — Home Dashboard

## 1. 完成內容

正式首頁已接入主要導覽，完成身份摘要、Today/Tomorrow、當值原因、今日 Duty 與下一次 Duty、12 小時倒數、下一個重要事件、下一次 Rota/DR、理論鬧鐘資格、本月六項統計及月曆入口。卡片直接開啟既有 Day Detail，統計開啟當月 Calendar。沒有首頁快速修改。

資料從現有 Calendar snapshot 批次讀取；純 Dashboard selectors 用同一 FinalScheduleResolver 解析已確認日期。月曆及首頁共用既有 Double Rota detection，沒有新 Schedule Engine。首頁切入時重新讀取，從 CD/CR/Special/Alarm Off/Undo 返回後重新計算。

### 已確認產品規則

- 香港時區固定，不隨裝置所在時區切換。
- 一般 Duty 09:00；Special Duty 預設 09:00，可在原表單自訂 startTime，與 alarm time 分開。
- 只在未來 Duty 開始前 12 小時至開始前顯示倒數；每分鐘更新並在頁面重新可見/取得焦點時重算。09:00 起顯示今日 Duty 已開始及後續 Duty。
- 設定提供持久化 countdownEnabled 開關；舊設定未有欄位時預設開啟。
- CD 只能交換來源 Duty 的前一天或後一天。正式表單直接選兩個相鄰更份，自動帶入隊別；domain 仍核對 System Duty/Off 與異隊。
- Swap 介面改稱 CR（Change Rota）。舊 type `rota-swap`、ID、History、資料庫記錄保持相容，毋須破壞性遷移。
- CR 原 Rota 日與新休假日必須在同一 108 日 cycle。共用 anchor 2027-03-11：3/11–6/26、6/27–10/12、10/13 起。cycle arithmetic 可延伸其他年份，但不生成 Duty 或 Rota 排班。
- DR 是相鄰本隊當值機會因兩個 Rota 自然形成的休假。以既有相鄰關聯合併事件；不硬設每 cycle 必定一次。
- Rota count：只計 Final Off 且有 Rota entitlement／CR 新休假日的日期；原日被 CR 改 Duty 不計。同日兩個命中只計一日。
- CD count 歸來源的實際休假月份；CR count 歸新 Rota Off 月份；每 operation 只計一次。DR 歸第一個實際休假更份所在月份，跨月不重複計。
- Important Event 包含今日，按日期排序，同日穩定標籤最多三個；CD/CR 的兩個受影響日期各有事件，但統計仍每 operation 一次。
- 一般 Duty 只用 enabled alarms；Special 只用其明確 custom/reference alarm；Alarm Off suppress 全日。已過時間不再列為下一次 Alarm。只標示預計資格，不宣稱背景會響。

### 相容性

保留不符合新 CD/CR 規則的既有 active 操作及原排班，在 Home/Day Detail 顯示待核對提示；不自動刪除、停用或改寫。新增與取代必須通過新規則。驗證其他既有操作時不把新限制溯及套用，避免無關舊資料阻止正常操作。Undo 仍保留其他操作；原子 replacement 行為不變。

DB 維持 v2。新增 optional profile countdownEnabled、SpecialDuty startTime、Demo metadata today/time。Base 2027 原資料及五月 9A 均未修改，沒有推算 2028 排班。

### Demo 與 Widget

Demo 固定日期／香港時間保存於 Demo DB，reload 後仍可重現；Live 永遠使用真實香港日期。九個首頁情境：正常 Duty、Rota Off、DR、CD、CR、Special、Alarm Off、全部鬧鐘關閉、衝突已處理。載入首頁情境會重設 Demo，不改真實資料。

`getWidgetSummary(model)` 直接重用 Dashboard model，回傳 today/tomorrow/currentDuty/nextDuty/nextAlarm/doubleRotaAlert，不做 OS Widget。

概念（僅文件）：

> 今日：Off · Rota 5B  
> 明日：Duty · 正常輪值  
> 預計鬧鐘：明日 08:30

## 2. 驗證結果

通過 `npm run build` 及 validate、validate:phase2、validate:phase3、validate:phase4、validate:phase5。Phase 2/4 的 CD fixture 改用相鄰更份，保留原子交易、Undo、隔離等回歸斷言。

自動測試涵蓋 12 小時邊界、關閉倒數、香港日期、月底/年底、所有原因、CR 與 cycle、Special custom/reference、Alarm Off、全關鬧鐘、實際休假月份計數、跨月 DR 去重、replacement/reverted 排除、舊操作保留、九個 Demo、Widget 及資料持久化。fake-indexeddb reopen 不當作真實瀏覽器 reload。

### 真實瀏覽器（127.0.0.1:4175，2026-10-04）

- 新版首頁成功載入；真實 B/6/6C 身份保留，2026 顯示未確認年份。
- Demo A/5/5B、固定 2027-01-07 08:00：Duty、明日 Off、09:00 Duty、一小時倒數、08:30 鬧鐘、六項統計正常。
- 今日卡開既有 Day Detail；CD 1/7→1/8 預覽及儲存後，首頁今日 Off／明日 Duty、CD count 1；指定 Undo 後今日 Duty、CD count 0。
- Special 情境 1/3 10:30 start、08:15 custom alarm；08:00 顯示 2 小時 30 分倒數；Alarm Off 不改 Duty，下一 Alarm 跳到 1/7；取消後恢復 08:15。
- 倒數開關修正非同步事件讀取問題後，實測關閉成功、timer 消失。
- CR 情境：1/1 由 Rota Off 變 Duty、DR 消失，CR count 1、實際 Rota count 保持 3；統計卡開啟 2027/1 月曆。
- 全部鬧鐘關閉顯示「下一次 Duty 沒有啟用中的上班鬧鐘」。
- 原生日期控制：Demo 1/31 21:00 → Tomorrow 2/1，Next Duty 2/3；12/31 → 明日未有資料，停止未確認搜尋。
- reload 後重返 Demo：固定 12/31 21:00、深色設定保留；另一輪 reload 已確認 Special/取消 Alarm Off 後的結果保留。Live 仍為 B/6/6C。
- 390px / 1000px viewport 無水平溢出；淺色、深色與完整首頁截圖已檢視。原生觸控滑動及實體手機未重測。

瀏覽器操作證據見 `phase-5-browser-validation.json`；截圖：`phase-5-home-mobile-light.jpg`、`phase-5-home-mobile-dark.jpg`、`phase-5-home-desktop.jpg`。

## 3. 尚未完成／已知限制

- Phase 5 功能已實作；仍等待使用者人工驗收。
- 只有 2027 已確認排班。可計算 2028 cycle 邊界，但目前首頁及月曆不產生 2028 Duty/Off。
- 無 Full Alarm Runtime、背景響鈴、通知 Scheduler、真正 Widget 或部署。
- 時間更新以分鐘為單位，背景分頁可能被瀏覽器節流；返回頁面會重算，不作鬧鐘準時保證。
- Demo 模式本身不跨 reload 保留：重新載入回 Live；在設定重新進入 Demo 可讀到其已保存內容。
- 不做即時多分頁同步；其他分頁修改需重新載入。固定 Demo 時間不自行流逝。
- 既有不合新限制的操作需使用者核對並 Undo/取代；系統保留其現有結果。
- 本輪未補做真正斷網 reload／實體 iPhone/Android／背景鎖屏測試。現有 PWA 產出與 SW 已控制頁面不等同離線測試通過。

## 4. 下一步

依下方清單人工驗收 Phase 5。停止在本階段；使用者確認後才進入 Phase 6。未自動新增後續年份排班或部署。

## Phase 5 人工驗證清單

在設定進入 Demo；若尚無 Demo 身份，可從開發測試載入正常月份，再返回設定及首頁。在首頁展開「Demo 日期與首頁情境」載入指定情境。

| 項目 | 操作 | 預期 |
|---|---|---|
| 身份摘要 | 比較設定與首頁 | Team / Rota 相同，無設定副本 |
| Today / Tomorrow | 正常 Duty，1/7 08:00 | 今日 Duty、明日 Off，原因清楚 |
| Day Detail | 點今日、明日卡 | 開啟既有對應日期詳情 |
| Next Duty | 今日前/後09:00比較 | 分開今日 Duty 與今天之後下一更 |
| Countdown | 1/6 20:59、21:00；1/7 08:59、09:00 | 只在12小時窗口顯示，開始後轉下一更 |
| Countdown 開關 | 設定關閉，再回首頁及reload | 不顯示倒數，日期與鬧鐘不變；偏好保留 |
| CD 限制 | 1/7 CD 表單 | 只能選1/6 C或1/8 B，自動帶隊別 |
| CD / Undo 刷新 | 儲存CD、回首頁、再指定Undo | 狀態、Next Duty/Alarm及統計即時更新 |
| Important Event | 點最接近日期事件 | 包含今日，進入該日Day Detail |
| Next Rota | 展開Rota資訊；載入CR | 原Rota改Duty後不列為實際Rota Off |
| Double Rota | 載入Double Rota | 1/1–1/4自然形成DR，1月只計1次 |
| CR cycle | 原日與新日選跨3/11等cycle邊界 | 不同108日cycle拒絕；同cycle仍核對本隊正常Duty |
| Next Alarm | 正常Duty 08:00、08:31 | 08:30未過才顯示；過時後找下一個 |
| Alarm Off / Cancel | Duty日新增，再取消 | Duty不變；鬧鐘跳過／恢復 |
| Special Duty | 開始時間改10:30，自訂08:15 alarm | 倒數用10:30，鬧鐘只用Special設定 |
| 全部鬧鐘關閉 | 載入對應情境 | 顯示提示，首頁仍可用 |
| Monthly Statistics | 看六項數字及點卡 | Duty+Off等於當月日數；只計有效operation；進當月月曆 |
| 實際休假月份 | 跨月CD／CR，檢查兩月 | CD歸source Off月、CR歸target Off月，各一次 |
| 跨月DR | 兩更跨月 | DR只歸第一個實際休假更份月份 |
| Cross-month | Demo Today 1/31 | Tomorrow 2/1；Next Duty可跨月 |
| Unsupported | Demo Today 12/31、2028/1/1 | 不猜後續年份；合理提示及2027入口 |
| Demo Today | 修改固定日期／時間、reload後重入Demo | 固定值保留，不改系統時鐘 |
| Demo isolation | 進出Demo | 真實Team/Rota/資料不變 |
| Light / Dark | Demo設定切换、回首頁 | 卡片、原因、數字、提示清楚 |
| Mobile layout | 390px及實機 | 可點卡、無橫向溢出、可捲動到所有內容 |
| 錯誤狀態 | 資料無法讀取 | 顯示錯誤及重試，不假造schedule |
| 舊操作 | 舊跨多日CD／跨cycle CR | 提示待核對，但不靜默更改結果 |
