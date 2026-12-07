# Phase 8 — Alarm Runtime 驗證報告

## 1. Completion

已接上 Phase 1–7 的 FinalScheduleResolver、`effectiveWorkItems` 和原有鬧鐘資格，建立單一 effective occurrence selector。Normal、CD、CR、Special Duty、DSOA 均有穩定 occurrence ID；Global Pause、單日 Alarm Off、個別鬧鐘開關及推算／核實標記會決定未觸發項目。Time-off 不改鬧鐘資格。Special／DSOA 新增「當日／翌日」明確選擇，舊資料按「當日」讀取。

Runtime 採短週期檢查及載入／focus／visibility／Service Worker 訊息 reconciliation。30 分鐘內（含正好 30 分鐘）補響，超過記 Missed；同分鐘合併，後到鬧鐘加入現有 Ring Session。Snooze 固定 5 分鐘一次，任何成員不可再 Snooze 時，整個 Session 只可 Stop。正在響的 Session 保存顯示快照，不受後續排班修改或暫停自動中止。Stop 先停止聲音／震動，再 best effort 寫資料。

Ring Screen 提供右滑停止、明確停止按鈕、鍵盤 Escape、焦點管理、聲音被阻止時的啟動按鈕。WAV 以單一 loop 播放；震動及通知經獨立 adapter 處理。Service Worker 擴充通知點擊及喚醒路由，沒有聲稱可可靠執行背景計時。多分頁以本機 lease 及 BroadcastChannel 協調，只有 leader 播放聲音／震動。

Settings 有測試鬧鐘和能力狀態；Special／DSOA 表單亦可測試其自訂／引用鬧鐘。Test Alarm 不寫正式 Alarm Log 或 Schedule History。紀錄頁新增獨立 Alarm Log；首頁「下一個鬧鐘」及 Day Detail 使用同一 selector／Runtime 狀態。Demo／live 隔離，加入 13 個 Runtime 情境及可推進 5 分鐘的 Demo 時鐘。Phase 1–7 Resolver 和 2027 基準未重寫。

## 2. Not Complete

未做 Native Alarm、Widget、完整背景通知排程或 Phase 9。以下平台層面的人工檢驗仍未完成：真實手機震動感受、通知被點擊後的系統跳轉、iOS／Android 鎖屏與系統終止 App 行為。瀏覽器沒有實際等待完整 5 分鐘，使用可注入時鐘及 Demo 第二次響鈴驗證規則。多分頁只做了協調器自動測試，未在兩個可見瀏覽器分頁同時聽覺比對。

## 3. Known Limitations

PWA 關閉、鎖屏、背景分頁被節流或 OS 終止後，響鈴與通知均不保證準時。Service Worker 只處理快取與通知點擊，不能維持可靠長時間 alarm timer。自動播放、震動和通知取決於裝置／權限。若 IndexedDB 寫入失敗，當前 Stop／Snooze 會先關閉聲音與畫面並保留本頁暫存狀態；無法承諾在持久化故障後重新開 App 仍保留該操作。

## 4. Validation Results

`npm run build`、`npm run validate`、`npm run validate:phase2` 至 `validate:phase8` 全數通過。Phase 8 自動測試涵蓋 Normal／CD／CR／Special／DSOA、開關與抑制、翌日選擇、推算來源、29／30／31 分鐘邊界、同分鐘合併、後到加入、一次 Snooze、第二次不可 Snooze、reload 持久化、重複 reconcile、雙分頁 leader、響鈴期間暫停／Alarm Off、Alarm Log 單筆生命週期，以及 13 個隔離 Demo 情境。

## 5. Browser Verification

在本機 Chrome 與 Codex in-app browser 已確認：Test Alarm 開啟 Ring Screen、Stop 與首次 Snooze、測試不入正式 Log；Normal／Special／DSOA Demo 響鈴；同分鐘兩個鬧鐘列於同一畫面；第二次響鈴沒有 Snooze；超過 30 分鐘只記「錯過」和原定時間；推算排班在畫面顯示；右滑 Stop、按鈕 Stop、reload 仍可恢復正在響的 Session；首頁下一鬧鐘在 Stop 後跳至下一項；390×844 版面可用。曾發現滑動行程與橫向捲動問題，已修正。

Chrome DevTools 將測試分頁切為 **Offline** 後，reload 仍成功開啟 App shell 並讀取 IndexedDB 輪值；Test Alarm 顯示 Ring Screen。Network 面板顯示 `sounds/default.wav` 為 **200、ServiceWorker**，Chrome 顯示分頁音訊播放中；Stop 及鬧鐘紀錄頁可用。測試後已還原為 **No throttling** 並關閉 DevTools。這證明已快取內容的離線 reload，不代表 App 關閉後仍可背景定時響鈴。

通知權限流程在本機瀏覽器由「未允許」變為「已允許」；未實際點擊系統通知。聲音 loop 使用 `HTMLAudioElement.loop`，瀏覽器顯示音訊播放中；未以錄音或長時間監聽核對主觀聲量／循環。震動 API 可用狀態已顯示，但沒有實際手機觸覺測試。

## 6. PWA Capability Matrix

| 能力 | 此次檢驗 | 產品顯示／邊界 |
| --- | --- | --- |
| Notifications | 權限流程通過；系統通知點擊未實測 | Supported 或 Limited／Unavailable，依實際權限 |
| Service Worker | 已控制頁面；離線 shell、WAV 已驗證 | Supported；不保證背景計時 |
| Audio playback | Test Alarm 離線播放資源 200，分頁顯示播放中 | Supported，播放失敗有手動啟動 |
| Audio autoplay | 有失敗後備 UI；真實阻擋未重現 | Limited |
| Vibration | API 支援狀態已顯示，實際震動未觸覺驗證 | Supported 或 Unavailable，依裝置 |
| Background execution | 不作準時保證 | Limited |
| Installed PWA | 測試時非獨立模式 | Limited；不能據此判斷曾否安裝 |
| Visibility | 前台／背景狀態由瀏覽器讀取 | Supported 或 Limited |

## 7. Data Migration

IndexedDB 版本由 3 升至 4，只新增 `runtime`、`alarmLogs` store。既有 profile、operations、history、notes、alarms、official source 及 live／demo namespace 保持原樣；舊 DB 的 Alarm Log 從空資料開始，沒有遷移假紀錄。舊 Special／DSOA `WorkAlarm` 沒有 day 欄位時，以 `same-day` 讀取，不強行改寫舊資料。Reset App 會清除兩個新 store；瀏覽器自身的通知權限仍由瀏覽器管理。

## 8. Phase 8 人工驗證清單

| 項目 | 結果 |
| --- | --- |
| Test Alarm／Ring Screen | 已在瀏覽器確認 |
| 內置 WAV／Audio loop | WAV 離線 200、分頁顯示播放中；長時間循環未聽覺測量 |
| Vibration | API 狀態已查；實機觸覺未驗證 |
| 右滑 Stop／後備 Stop | 已在瀏覽器確認 |
| Snooze 5 分鐘一次／第二次不可 Snooze | 首次及第二次 UI 已確認；5 分鐘邊界自動測試 |
| 同分鐘合併 | 已在瀏覽器確認 |
| 後到鬧鐘加入 | domain／engine 測試通過；新 Demo 入口可人工重測 |
| Global Pause／Day Alarm Off | 自動測試通過；未逐項瀏覽器觸發 |
| Normal／Special／DSOA | 已在瀏覽器確認 |
| CD／CR／推算排班 | selector 自動測試通過；推算標記瀏覽器確認 |
| 30 分鐘內補響／超過 30 分鐘 Missed | 自動邊界測試通過；Missed Log 瀏覽器確認 |
| 通知權限／點擊 | 權限流程確認；點擊未實測 |
| Autoplay 被阻止／震動不支援 | Demo 後備情境已加入；實際裝置限制未重現 |
| Ring reload／Snooze reload | Ring reload 瀏覽器確認；Snooze reload 自動測試 |
| Alarm Log／Demo 隔離 | 瀏覽器及自動測試確認 |
| Light／Dark／390×844 | 響鈴版面及尺寸檢視；Dark 使用同一高對比 Ring Screen |
| Offline reload | 已在 Chrome Offline 模式確認 shell、IndexedDB、WAV、Stop、Log 頁 |

## 9. Next Step

Phase 8 停止於此。若進入 Phase 9，先由使用者確認範圍；平台特有的通知點擊、震動及鎖屏測試需在目標手機上補做。
