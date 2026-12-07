# Phase 6 — Records & Statistics + Alarm Controls + Schedule UX Refinement

## 完成內容

- CR 名稱與候選規則；同 Watch + Final Duty + 同 108 日 cycle + 無排班衝突，UI／預覽／儲存一致。
- 首頁獨立 Next Rota 卡：日期、個人 Rota、距離日數、Rota Off、DR 關聯與既有 Day Detail。
- 全局鬧鐘暫停／恢復，不改 ON/OFF/ON 個別設定；包含一般、Special 自訂／引用。遵循已確認 A：Special 引用不受一般 enabled 控制。
- 單日鬧鐘 switch，沿用 Alarm Off／Cancel Alarm Off 與 History；不改 Duty、不改 Special operation；全局暫停不改單日 switch。
- 月曆格不顯示鬧鐘圖示及 Alarm Off badge。
- 正式紀錄頁：月／年八項統計、歷史清單、前後狀態、影響日期、原因、對方資料、已復原／取代狀態、指定 Undo 確認及衝突回傳。
- 首頁與紀錄頁共用 range 統計；Widget data 反映暫停；Demo / live 分離；Reload 與 Reset 涵蓋 pause。
- Demo 增加「全局鬧鐘暫停」及「紀錄與統計」情境，可從首頁 Demo 情境載入。

## 尚未完成

2026-10-12 已依使用者委託完成 26 項驗收核對，逐項證據如下。驗收包含本輪補測、2026-10-07 的同版本瀏覽器紀錄及本輪重跑的自動測試；不是宣稱每個邊界情境均重新以滑鼠操作。未進入 Phase 7。可選的月曆 Next Rota accent highlight 沒有加入。

## 已知限制

- 只解析已確認 2027 輪值資料。108 日 cycle 可計算未來邊界，但不生成未確認排班。
- 鬧鐘只完成設定與資格，沒有背景響鈴、全螢幕、原生鬧鐘或通知 scheduler。
- 既有不符合新 CD／CR 規則的舊資料保留，不自動改寫。
- 全局暫停 flag 存在 profile 的獨立欄位，舊資料缺欄位視為 false；無 schema migration。
- Demo 與 live 分庫；reload 預設返回 live，須重新進入 Demo 查看保留的資料。
- 沒有新增 Calendar 次要 Next Rota accent highlight（需求為可選），首頁卡提供明確入口。

## 自動驗證

`npm run build`、`npm run validate`、`npm run validate:phase2` 至 `validate:phase6` 全部通過。Phase 6 明細見 [phase-6-validation.json](phase-6-validation.json)。測試使用 fake-indexeddb；close/reopen 不能取代真實瀏覽器 reload，所以另列瀏覽器驗證狀態。

## 瀏覽器驗證（2026-10-07）

於使用者啟動的 http://127.0.0.1:4175/，確認載入 Phase 6 後完成以下測試，所有寫入皆在 Demo 空間：

- 紀錄情境初始一月：Duty 9、Off 22、Rota 3、DR 0、CD 1、CR 1、Special 1、Alarm Off 1。全年 Duty 105 + Off 260 = 365；選 2028 正確顯示無已確認資料。
- 指定復原舊 CR：CR 1→0、DR 0→1，CD／Special／Alarm Off 不變；首頁同步，Next Rota 2027-01-28（5、21 天後），卡片開正確日期詳情。
- CR 候選只列 A Watch Duty；1/1、1/4 Rota Off、1/7 CD Off、跨 cycle 日期均不出現。
- Special 日期 1/3：取消 Alarm Off 後 switch ON；全局暫停仍保留 ON。重新關閉後恢復全局，單日 Alarm Off 仍生效。一般 Duty 1/13 亦完成關閉／取消，Duty 不變。
- 暫停前後及 Reload 後，三個鬧鐘各自 OFF／ON／ON 保持，未把全部 enabled 寫成 false。回到 live 仍未暫停，身份仍 B / 6 / 6C；Demo 的 A / 5 / 5B 獨立。
- Undo 舊取消操作與新 Alarm Off 衝突：顯示 1/3、舊／目前修改及拒絕原因，資料未覆寫。
- CD 由 1/6 改為 1/8：經衝突、取代預覽及確認，舊 History 顯示已取代，新 operation 一筆，包含三個受影響日期。CD 統計仍一次。
- 再次 Reload：復原、取消、取代及有效操作的歷史均保留；Demo 深色設定亦保留。
- 月曆 Special + Alarm Off 格只顯示 Duty / Special；一般 Duty 格沒有 Alarm Off badge；Off 詳情無 switch。
- 390 × 844 手機 viewport（內容寬 375），淺／深色沒有橫向溢出；1024 × 1000 桌面 viewport（內容寬 1009）亦無溢出。已還原 viewport。
- 本次瀏覽器 error log 為空。沒有重做斷網 Reload；本輪 Reload 是在線驗證，舊版離線快取不作為新版離線驗證證據。

截圖：[手機淺色](phase-6-records-mobile-light.jpg)、[手機深色](phase-6-records-mobile-dark.jpg)、[桌面深色](phase-6-records-desktop.jpg)。手機 full-page 截圖中的固定底部導覽會覆蓋截圖中間部分；實際頁面可捲動讀取全部卡片。

## 下一步

代理驗收已完成，請查看以下結果及限制；收到下一階段明確指示前，停止於 Phase 6。


## 委託驗收結果（2026-10-12）

**26 / 26 項已核對通過，沒有發現需要修改程式的缺陷。** 核取方塊表示相應要求有驗證證據，並非使用者本人簽核。證據分為本輪瀏覽器補測、10/7 同版瀏覽器測試及本輪 domain／storage／rendered UI 自動測試，詳列於下表。

本輪重新執行 build、validate、validate:phase2–6 均 exit 0。建置產物仍為 `index-Dy7fEUCE.js`，與前次相同；沒有更動應用程式碼。所有瀏覽器測試資料寫入只在 Demo，未 Reset live。啟動的預覽僅監聽 127.0.0.1:4175。

| 項目 | 結果／證據 |
|---|---|
| Next Rota | 通過。10/12 瀏覽器：Rota 2 的 CR 1/4→1/7，首頁跳過已變 Duty 的 1/4，顯示 1/7、5B、4 天後；10/7 已驗證卡片導航。 |
| CR 合法日期 | 通過。10/12 瀏覽器：1/4 入口自動指定 Rota 2／5B，候選全部 A 隊 Duty，截止同 cycle 3/8；Rota 1 見 10/7。 |
| CR 拒絕休假 | 通過。10/7 瀏覽器候選排除 Rota Off、CD Off；10/12 validate:phase4/6 重新通過同隊、Final Duty、跨 cycle、衝突及過期 snapshot 拒絕，transaction 無部分寫入。過期預覽本輪以自動測試核對。 |
| 全部暫停 | 通過。10/12 瀏覽器先按取消，暫停未生效；再確認暫停，Special 自訂資格消失而單日 switch 仍 ON。三鬧鐘 ON/OFF 保留見 10/7；正常與引用資格另有 phase6 測試。 |
| 恢復鬧鐘 | 通過。10/12 Reload 後恢復，Special 08:15 再次出現；10/7 已驗證恢復不取消單日 suppression。 |
| 單日鬧鐘 | 通過。10/7 一般 Duty 1/13 ON→OFF→ON，不改 Duty；本輪 phase6 回歸通過。 |
| Special 鬧鐘 | 通過。10/12 自訂 Special 1/3 開始 10:30、alarm 08:15，關閉／取消及全局暫停／恢復後，原 operation ID 與開始時間不變；引用模式見 10/7 與本輪 phase6。 |
| Off 日期 | 通過。10/12 1/4 CR 前為 Rota Off，沒有 switch；本輪 rendered UI 測試亦驗證 Off 無 switch。 |
| 月曆顯示 | 通過。10/7 瀏覽器確認一般及 Special 格無 Alarm Off；10/12 phase6 驗證所有月曆 badges 不含 Alarm Off 或鈴鐺，Special badge 保留。 |
| 月統計 | 通過。10/12 一月 Special 復原前 Duty 9 + Off 22 = 31，復原後 8 + 23 = 31；Rota 3 不變。 |
| 年統計 | 通過。10/7 瀏覽器全年 105 + 260 = 365，2028 正確缺資料；10/12 phase6 年度回歸通過。 |
| DR | 通過。10/12 phase5/6：自然相鄰兩更分組、跨月首日歸屬及全年一次計數通過；本輪未另建跨月瀏覽器情境。 |
| CD 次數 | 通過。10/7 CD 取代後一筆、三個受影響日期但計一次；10/12 phase5/6 有效操作及取代／復原排除回歸通過。 |
| CR 次數 | 通過。10/12 CR 1/4→1/7 儲存後 CR 1、Rota 3；10/12 phase5 跨月 CR 歸新休假月份回歸通過。 |
| Special 日數 | 通過。10/12 瀏覽器指定復原 Special 後，Special 1→0、Duty 9→8、Off 22→23；其餘資料保留。 |
| Alarm Off 日數 | 通過。10/12 單日取消後 Alarm Off 0，global pause 沒有增加日數；10/7 衝突情境 active suppression 計 1。 |
| History 清單 | 通過。10/12 正式 History 最新 CR 在首位、舊 Special 已復原；不顯示操作時間。phase6 rendered UI 測試再次確認。 |
| 多日期詳情 | 通過。10/12 CR 一條／影響兩日，展開 1/4 Off→Duty、1/7 Duty→Off、原因及 Demo 驗收對方／6C。 |
| 指定 Undo | 通過。10/12 確認後復原 Special，單日取消歷史與 Notes 保留；10/7 舊 CR Undo 保留後續 CD／Special／Alarm Off。 |
| 復原／取代狀態 | 通過。10/12 Special 已復原且無復原按鈕；10/7 CD 舊紀錄已取代；本輪 phase6 no-redo 回歸通過。 |
| Undo 衝突 | 通過。10/7 實際 Undo 舊取消與新 suppression 衝突，顯示 1/3 舊／目前操作，不覆寫；10/12 phase6 再次驗證無資料變動。 |
| Notes | 通過。10/12 新增具識別文字的備註，History 仍只有 Special、Alarm Off、取消三項；Duty 9／Off 22／Special 1／Alarm Off 0；Reload 後同文字保留。 |
| Reload | 通過。10/12 全局暫停、Special ID、10:30、08:15、備註及三條 History 在真實瀏覽器 Reload 後保留；CR／CD 取代等持久化見 10/7。 |
| Demo isolation | 通過。10/12 重返 live 仍 B/6/6C，Demo A/5/5B；本輪所有修改均 Demo。各資料庫完整隔離由本輪 phase2/3/5/6 測試補強。 |
| Light / Dark | 通過。10/12 淺色 CR 對話框、深色展開 History 可讀；10/7 已保存淺／深色統計畫面。 |
| Mobile layout | 通過。10/12 390×844 模擬尺寸，內容寬375、scrollWidth375；CR 選單、History、多日期明細與底部導覽可用，viewport 已還原。10/7 另有手機統計及桌面驗證。不是實體手機測試。 |

本輪新增截圖：[CR 手機淺色](phase-6-audit-cr-mobile.jpg)、[History 手機深色](phase-6-audit-history-mobile.jpg)。瀏覽器 error log 為空。既有截圖及 10/7 驗證紀錄保留；本輪結果另存 [phase-6-acceptance-2026-10-12.json](phase-6-acceptance-2026-10-12.json)。

### 驗收範圍限制

- 手機只用 viewport 模擬，未在實體 iPhone／Android 或各作業系統逐一驗證。
- 跨月 DR、跨月 CR、過期預覽及 storage 原子性等邊界本輪採自動測試，未將其冒充新一次滑鼠流程。
- 本輪未執行斷網 Reload；原清單的 Reload 已以真實瀏覽器在線重新載入完成。背景響鈴未實作，不作為此階段驗收成功項目。
- 本次是代辦測試與報告，不表示使用者批准 Phase 7。

## Phase 6 人工驗證清單

可在設定進入 Demo，首頁展開 Demo 日期／情境，載入「紀錄與統計」或「全局鬧鐘暫停」。請避免用真實資料作破壞性測試。

- [x] **Next Rota**：卡顯示日期、Rota、距離、Rota Off；點擊開同日期詳情。CR 原日變 Duty 後不再列作下一個 Rota，新休假日可列入。
- [x] **CR 合法日期**：從 Rota Off 進入 CR，系統自動指定 Rota 1/2，只列本隊 Final Duty、同 cycle、無衝突日期。
- [x] **CR 拒絕休假**：原 Rota Off、其他操作改成 Off、其他 Watch、跨 cycle 日期不可選；資料在預覽後變更時拒絕儲存。
- [x] **全部暫停**：先取消確認，設定不變；再確認暫停，一般與 Special 都無有效鬧鐘。個別 ON/OFF/ON 保持。
- [x] **恢復鬧鐘**：解除全局暫停後仍 ON/OFF/ON；單日 Alarm Off 保持。
- [x] **單日鬧鐘**：Duty 開→關新增 Alarm Off；關→開取消 Alarm Off；Duty 不變、History 各保留一筆。
- [x] **Special 鬧鐘**：自訂或引用鬧鐘均可單日開關；Special 本身的日期、開始時間及設定不變。
- [x] **Off 日期**：顯示「此日沒有當值鬧鐘」，無 switch。
- [x] **月曆顯示**：Duty + Alarm Off 仍 Duty；Special + Alarm Off 保留 Special，沒有鈴鐺或 Alarm Off badge。
- [x] **月統計**：選年／月，Duty + Off 等於當月已確認天數；Rota 只計實際休假。
- [x] **年統計**：2027 Duty + Off = 365；未支援年份顯示缺少資料，沒有虛構數字。
- [x] **DR**：一組兩更計一次；跨月歸首個休假日，全年不重複。
- [x] **CD 次數**：一筆影響兩日只計一次；已復原或被取代的舊操作不計。
- [x] **CR 次數**：一筆只計一次，按新休假日月份；原日變 Duty 不計 Rota 休假。
- [x] **Special 日數**：有效日期計天數，復原／取代後更新。
- [x] **Alarm Off 日數**：取消後減少；全局 pause 不增加日數。
- [x] **History 清單**：最新在上，只顯示排班日期，不顯示實際操作時間；所有 CR 標籤一致。
- [x] **多日期詳情**：CD／CR 每 operation 一條、展開完整 before→after、原因、對方資料。
- [x] **指定 Undo**：先確認、再復原舊操作；其他後續操作保持；首頁、月曆、統計重新載入後一致。
- [x] **復原／取代狀態**：舊紀錄保留「已復原」「已取代」；不提供 Redo。
- [x] **Undo 衝突**：例如 Alarm Off 取消後另建同日 Alarm Off，再復原舊取消操作，顯示日期、舊／目前修改、原因；不覆寫。
- [x] **Notes**：新增備註不增加 History 或改統計。
- [x] **Reload**：暫停、個別鬧鐘、操作、Notes、History 保留；重新進 Demo 可讀回其資料。
- [x] **Demo isolation**：Demo 暫停／復原／統計／History 不影響 live。
- [x] **Light / Dark**：兩種模式卡片、字色、switch、確認及衝突內容可讀。
- [x] **Mobile layout**：窄螢幕統計卡、History、CR 選單及單日開關不溢出；底部導覽可用。
