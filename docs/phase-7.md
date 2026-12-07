# Phase 7 — DSOA + Time-off + Multi-Work Schedule + Cycle Projection

日期：2026-10-12。Phase 7 開工前的範圍及必要模型擴充見 [Phase 7 Task Checklist](phase-7-checklist.md)。本報告區分自動驗證、瀏覽器實測及尚待逐項人工點測；核對結果不代表已在實體手機或背景環境驗證。

## 1. Completion／完成內容

- 沿用既有 BaseScheduleResolver、FinalScheduleResolver、operation／History／Undo 及 IndexedDB 架構。Final Schedule 新增有穩定 ID 的 `effectiveWorkItems`，可同日保留 Normal／CD／CR、Special Duty、DSOA；原本的 scalar Duty／Off、Original／System／Final、Rota 來源仍保留供舊資料使用。DSOA 不會被算成普通 Duty。
- DSOA 只接受原始正 R、First Off、Second Off；CD／CR 人工形成的 Off 不合資格。同日最多一筆。依來源提供預設時段及任意分鐘的自訂時段，支援翌日結束，單筆最多 24 小時。Special + DSOA 可以並存；時段重疊及前後不足 12 小時休息是可確認後儲存的警告。
- Special Duty 現可設定開始／結束時間及翌日結束。Normal／CD／CR 工作以 09:00–翌日 09:00 計。工作時間以香港本地排班日期與分鐘處理；Time-off 不縮短休息時間檢查的工作區間。
- DSOA 可不設鬧鐘，或引用一般鬧鐘、設自訂鬧鐘；其資格受全部暫停與單日 Alarm Off 控制，保留一次、5 分鐘貪睡設定。本階段沒有真正響鈴執行器。
- Time-off 綁定明確的 `parentWorkItemId`，可在 Normal／CD／CR、Special、DSOA 工作項目加入多段，支援任意分鐘及跨午夜；同一 parent 重疊會拒絕，不同 parent 重疊只警告。DSOA Time-off 顯示原則性警告。飯數由工作時段扣除 Time-off 後，是否仍有連續至少 12 小時的片段推得；Special Duty 不套用飯數規則。
- DSOA／Time-off 的新增、修改、刪除接入現有預覽、History、指定 Undo、Conflict。Parent 刪除或縮短，以及 CD／CR 改變來源時，相關 DSOA／Time-off 以操作 ID 記錄因果失效；Undo 僅嘗試恢復該筆操作造成的失效項，遇後續衝突須顯示而不靜默覆寫。
- CR 候選列出日期、Watch 及來源 Rota；對方 Rota 可從當日兩個值選取或留空。月曆保留原 Rota／Off 並顯示 DSOA、Time-off、推算標記；Day Detail 顯示工作時間、Time-off、飯數、警告、來源鏈。首頁顯示今日／明日多工作項目及按實際開始時間排序的 Next Actual Work。紀錄頁使用同一 range selector 計月、108 日 cycle、年統計。
- 由已核實 2027 排班推算跨年 108 日 cycle，推算日期明標 `Projected／推算`。2027 原 PDF 資料保持原樣，包括 5 月的 9A 例外。未來公眾假期沒有按 cycle 虛構；Holiday Provider 介面可接正式資料。官方來源對帳會先列差異與涉及的人工操作／衝突，再持久化新核實資料，保留舊人工紀錄。
- 新增七類 Phase 7 Demo 情境；IndexedDB 升至 v3，加入官方來源 store，沿用 live／demo 分隔。新增 `validate:phase7`，並完成 Phase 1–6 回歸。

## 2. Not Complete／尚未完成

- Phase 8 的 Alarm Runtime、背景響鈴、全螢幕響鈴、swipe 停止、原生鬧鐘能力均未開始。
- 尚未接駁可自動更新的正式香港公眾假期或輪值表網絡來源；目前提供 provider 邊界、受控導入與對帳機制，無未經核實的未來假期。
- 下方人工清單的所有邊界組合尚未逐項在瀏覽器操作。自動測試通過不等於每個畫面、裝置與通知環境都已人工驗收。

## 3. Known Limitations／已知限制

- 2028 及其他非 2027 日期是 108 日 cycle 的**推算**，不是官方已核實排班。推算選取與 2027 其餘已核實循環一致的序列；2027 年 5 月 9A 例外只保留於原表，不據此憑空修正其他年份。收到新官方來源後需先檢閱差異／衝突。
- 沒有正式 Holiday Provider 回應時，未來公眾假期顯示未核實或不標記；不推算假期。
- DSOA／Special 鬧鐘目前只計設定與資格，PWA 不保證背景、鎖屏、關閉 App 後響鈴。是否可實現需在 Phase 8 依瀏覽器／平台能力界定。
- Reload 會回到 live；Demo 資料仍存在，需重新進入 Demo。瀏覽器實測使用 4175 的本機預覽；手機驗證為 390×844 viewport 模擬，非實體裝置。Phase 7 未重新做斷網 Reload 驗證。
- 官方來源導入目前是資料層 API／fixture，尚無面向一般使用者的匯入畫面或自動同步。

## 4. Validation Results／自動驗證

2026-10-12 最終改動後，`npm run build`、`npm run validate`、`npm run validate:phase2`、`:phase3`、`:phase4`、`:phase5`、`:phase6`、`:phase7` 全部 exit 0。Phase 7 測試涵蓋 DSOA 資格、時段與鬧鐘、Time-off／飯數／重疊、CD／CR 失效與指定 Undo、Special + DSOA、休息警告、DR／統計、跨年推算、官方來源對帳、IndexedDB 重開與 live／demo 分隔。

因已獲確認的 Phase 7 規則改變，舊 `validate.ts` 及 `validate-phase4.ts` 的「未支援年份／Undo 取代」斷言已調整：未來年份現在必須明標推算，Undo 取代操作須恢復可安全恢復的舊操作。不是為了讓測試通過而將 DSOA 錯算成 Duty／Off。Phase 6 回歸亦通過。

## 5. Browser / Manual Verification／瀏覽器實測

於本機預覽 `http://127.0.0.1:4175/` 使用 Demo 空間操作，沒有 Reset live：

- 2026-10-12 live 首頁在當前非 2027 日期顯示「推算」，Next Actual Work 指向 10 月 13 日 09:00；Next Rota 及月統計可載入。紀錄頁可查看跨月的 108 日 cycle 範圍與推算提示。
- 載入「DSOA + Time-off + 無飯」情境，月曆同格顯示來源 Rota、DSOA、Time-off；Day Detail 顯示 DSOA、1 小時 Time-off 及持續的「今日沒有飯數」。
- 載入「正 R + DSOA」情境，月曆顯示 `R 5 + DSOA`；Day Detail 顯示 Final `Off + DSOA`、來源 `正 R`，仍保留 CR 入口。DSOA 編輯畫面列出正 R 三個預設時段、自訂時段、鬧鐘不設定／引用／自訂；選 09:00–翌日09:00 時翌日結束欄位同步勾選，自訂鬧鐘顯示時間、聲音、震動欄位，未儲存此編輯。
- 載入「First Off + DSOA」以及「Special Duty + DSOA」情境，Day Detail 顯示兩個有效工作項目與各自來源。10:00–22:00 Special 和 21:00–翌日09:00 DSOA 同日同時保留，列出工作重疊、休息 0 小時的警告；沒有硬性阻止保存。
- 在該同日多工作情境關閉當日鬧鐘後，Duty + DSOA 未變、Alarm Suppression 變 On、資格顯示受抑制；取消 Alarm Off 後資格恢復，History 分別保留 Alarm Off 與取消紀錄。
- 再載入「DSOA + Time-off + 無飯」情境，Day Detail 顯示 Time-off 綁定 DSOA parent、12:00–13:00 為 1 小時，並持續顯示「今日沒有飯數」；Developer Test Harness 顯示 Time-off 操作警告「DSOA 原則上不應使用 Time-off」及飯數結果。
- 在 Demo 新增 DSOA Time-off 14:17–15:03，預覽顯示 46 分鐘及合計 60→106 分鐘，確認後 Day Detail 同時顯示兩段，沒有影響 DSOA／Final Off；對新增的第二段做指定 Undo 後，只有該段消失，DSOA 和先前 Time-off 保留，History 標示已復原。於 First Off DSOA 建立 23:30–翌日00:30，預覽顯示 1 小時、飯數「有→無」，確認後 Day Detail 正確顯示跨午夜區間；該測試段已 Undo。
- 檢查 2027-01-03 普通 Second Off，Day Detail 有「新增 DSOA」入口；表單來源明確顯示 Second Off，預設 09:00–21:00，鬧鐘可以不設定。未儲存這筆測試。
- CR 候選顯示來源 Rota 值；對方 Rota 選單可見兩個來源值，亦可留空。CR 預覽列明將失效的 DSOA／Time-off；儲存後 History 保留失效標記，對該 CR 做指定 Undo 後兩者恢復。
- Time-off 表單可選 parent，任意分鐘 14:17–15:03 的預覽與時長正常顯示；此額外測試沒有儲存。
- 重載後原 Demo DSOA、Time-off、操作 ID 與飯數狀態仍保留；live 身份沒有被 Demo 改寫。Reload 會先回 live，再重新進 Demo 讀資料。
- 390×844 模擬手機寬度沒有橫向溢出；淺色與深色設定畫面可讀，已恢復淺色。這些只證明所檢畫面，未代表整份清單在兩種主題下逐項完成。

## 6. Data Migration／資料遷移

- IndexedDB v2 → v3 只增加 `official` store；既有 profile、operations、History、Notes 等保持原紀錄與 ID。舊紀錄缺少新欄位時由 resolver 按相容預設處理，不直接改寫 2027 bundled source。
- 官方資料導入先計差異及受影響的人工操作／衝突；2027 原表不可覆蓋。導入紀錄與 Demo 分庫，重新開啟後可讀。Reset App 清除 live／demo／validation 的使用者及導入資料，再由 bundled 2027 原表初始化。
- 既有人工操作如違反較新規則仍保留並標示待核，不以 migration 靜默刪除。

## 7. Phase 7 人工驗證清單

以下為可在 Demo 執行的逐項清單。`[x]` 表示本輪已實際點測該畫面流程；`[ ]` 表示尚需逐項人工點測，雖可能已有自動測試。操作前可先載入對應 Demo 情境，避免影響真實資料。

- [x] 正 R + DSOA 保留自然 Rota 身分與 CR 入口；First Off DSOA 時段與 23:30–翌日00:30 Time-off；Second Off 入口、來源標籤、預設時段均已核對。CD／CR 人工 Off 的入口仍待瀏覽器逐項核對。
- [ ] 正 R 四個選項（畫面列出自訂及三個預設）、First／Second Off 預設及自訂時段；任意分鐘、跨午夜、24 小時可存，超過 24 小時被拒絕，同日第二筆被拒絕。詳細邊界已有自動測試。
- [x] DSOA 鬧鐘欄位顯示不設定／引用／自訂，自訂模式有時間、聲音、震動；[x] 單日 Alarm Off 抑制 DSOA／Special 資格，取消後恢復並有兩筆 History。[ ] 鬧鐘引用、全部暫停與恢復後單日狀態需在瀏覽器另核。
- [x] Special + DSOA 同日並存，重疊和休息 0 小時只顯示警告且兩者保留；[ ] 其他不足 12 小時案例需另核。
- [x] CR 預覽提示 DSOA／Time-off 失效；儲存後 History 標示，指定 Undo CR 恢復兩者。
- [ ] CD 使 DSOA 失效、Undo CD 恢復；修改／刪除 parent 後 Time-off 因果失效，Undo 只恢復相關子項；後續衝突不得靜默覆寫。
- [x] Time-off 表單要求先選 parent，且同日 Special + DSOA 時列出兩個 parent。已核對任意分鐘 14:17–15:03 = 46 分鐘、同一 DSOA 多段共存及指定 Undo、跨午夜 23:30–翌日00:30 = 1 小時、DSOA 原則性警告、Time-off badge 與飯數變更；[ ] 同 parent 重疊拒絕、整段 Time-off、不同 parent 重疊警告尚待逐項點測。
- [x] Day Detail 持續顯示「今日沒有飯數」；[ ] 測試仍有連續 12 小時則不警告、移除 Time-off 後警告消失、Special 不套飯數。
- [x] 月曆來源 Rota + DSOA + Time-off badge，以及正 R 5 + DSOA、推算日期標記；[ ] 分別查看一般 Off、確認格內不顯示完整時段或鬧鐘 badge。
- [x] 首頁今日／明日、Next Actual Work、Next Rota 在推算日期可載入，正 R + DSOA 不移除 CR 入口；[ ] 同日多工作排序與 DSOA 正 R 跳過 Next Rota 尚待核對。
- [x] CR 候選來源 Rota 和對方 Rota 選單、可留空；[ ] Rota 1／2 對方值交叉選擇及日期合法性逐項核對。
- [x] 月／cycle 統計與推算提示可顯示；[ ] 年統計、前後 cycle、DSOA 次數／分鐘、Time-off 段數／分鐘、跨午夜歸工作開始日、DR 被 DSOA 移除並在刪除後恢復。
- [x] 推算年份的首頁、紀錄標記；[ ] 逐日對照跨 12 月／1 月的 Watch／Rota 序列與 2027 原 PDF，確認 5 月例外不被改動。
- [x] Demo 修改及 Reload 後資料保留，live 身份獨立；[ ] 測試新建 DSOA Alarm、Time-off、History、失效因果關係的 Reload，及 Reset 清理。
- [x] 所檢手機窄畫面、設定頁淺色／深色可讀；[ ] 在實體手機及全部 DSOA／Time-off 預覽、Conflict、History 畫面核對兩種主題。
- [ ] 有可信正式來源時執行核對／導入，檢視差異報告與人工衝突，重新載入後確認 Verified 標記；沒有正式來源時保持 Projected。

本輪 Demo 操作只載入／修改獨立 Demo 資料；未使用 Reset App，未更動 live profile。額外新增的 Time-off 測試段已透過指定 Undo 撤銷；頁面目前留在 Demo 的 2027-01-03 Second Off Day Detail。

## 8. Next Step／下一步

Phase 7 到此停止。下一階段可規劃 **Phase 8 — Alarm Runtime**，待使用者明確確認後再開始。
