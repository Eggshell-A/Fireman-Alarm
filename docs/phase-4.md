# Phase 4 — Month Calendar + Day Detail + Manual Schedule Operations UI

## 完成內容

- 正式 Month Calendar，只顯示現有 Base/Final Resolver 結果；香港目前月份為預設，無可靠 source 時顯示未確認年份及 2027 入口。
- 一次 IndexedDB readonly transaction 讀取 profile、overrides、history、alarms、notes。已確認 2027 的 365 天批次解析，以處理跨月 DR；沒有每格 async query。
- 月份按鈕、點年份/月份開 selector、向右下一月/向左上一月；70px 門檻、水平位移超過垂直 1.6 倍、900ms 內，垂直捲動不呼叫 preventDefault。
- Final Duty/Off 及 Rota/DR/CD/Swap/Special/Alarm Off/Notes badges；週末及原始 17 個 holiday flags 紅字；Legend 預設收合。不猜假期名稱。
- Day Detail 包含日期/星期/假期、原始隊別、Original/Rota/System/Applied Overrides/Final/Reasons、suppression、理論鬧鐘設定及 Notes。
- 操作入口由 domain 的 dayActions 提供；CD 異隊、Swap 已匹配 slot 自動帶入、Special Duty 明確設定 alarm、Alarm Off/Cancel。
- Notes 同日多條新增/編輯/刪除，不写 History、不影響 Duty/Alarm。
- 共用 Modification Preview 列所有受影響日期、before/after、原因、alarm 資格、由 Resolver 前後结果相減的 Duty count delta。
- 共用 Conflict UI：保留現有，或重新預覽使用新修改取代；必須再次確認，不會直接 delete/insert。
- 取代於原 changeOperation 增加 domain plan 與原子交易。舊操作標 reverted/replacedBy，舊 History 保留並標示 replacedBy，新 History 記 replacedOperationIds。兩日期舊操作會整筆取代，預覽涵蓋原配對的另一日期。
- Preview token 包含 profile/overrides/history/alarms；Save transaction 再讀取比較並重新驗證，過期預覽拒絕提交。Notes 變動不會使排班預覽失效。
- Day Detail 有指定 Undo；成功後重新讀取 snapshot，Calendar/Detail 即時重新解析；原 Developer Harness Undo 後可返回月曆或點重新整理。
- 維持 Settings 身份鎖定、Demo/live 隔離、Light/Dark；保留 Phase 1–3 工作台與 Phase 4 指定日期/情境入口。

## 必要調整與界線

沒有重寫 BaseScheduleResolver/FinalScheduleResolver，沒有更動 2027 baseline、跨年 generator、Team/Rota 鎖定策略。DB schema 維持 v2；replacedBy/replacedOperationIds 是無需新增 store/index 的可選欄位，舊資料仍可讀。

原 Phase 2 add API 保留相容性（包括舊 Special Duty unconfigured 測試資料）。正式 Calendar 的新增／取代必須走 requirePreview／replace，Special Duty 不能以 unconfigured 提交。舊 Special Duty 顯示未設定提示，可用管理／取代補上。

取代後 Undo 新操作只撤銷新操作，**不自動恢復舊操作**，避免等同未實作的 Redo。此說明在 Undo 確認中顯示。

現有鬧鐘引用代表使用者明確為 Special Duty 選用其設定；普通 enabled 開關不控制該 Special Duty。後续修改引用鬧鐘的時間/聲音會反映於 Special Duty 詳情。自訂鬧鐘則存為 operation 的獨立 config。不加入 Alarm Runtime。

若同日兩個 Rota 都匹配，提供兩個帶明確 Rota 1/2 標籤的 Swap 入口；無需再於表單選擇自己的 Rota。

## 驗證

`npm run build`、`npm run validate`、`npm run validate:phase2`、`npm run validate:phase3`、`npm run validate:phase4` 已通過（完成版本重跑結果見 phase-4-validation.json）。

Phase 4 包括：365 日期/原隊別、6/6C 匹配、104 週末紅字/17 假期紅字、自然 DR、未支援年份、香港日期、月切換/滑動門檻、CD preview/save/同隊同日拒絕、Swap 原日/目標驗證、Special custom/reference alarm、Alarm Off/Cancel、Notes、過期 Preview、取代原子回滾、History 關聯、Undo、reopen persistence、九種 Demo/live 隔離。Persistence 自動測試使用 fake-indexeddb 的關閉/重新開啟，不能代替真實瀏覽器 reload。

真實瀏覽器驗證：待本機預覽連線成功後補記；不可將 unit/integration tests 當成真實手機或瀏覽器手勢實測。

## 尚未完成／已知限制

- 真實瀏覽器與手機版視覺／手勢驗證仍待預覽連線。沙箱禁止啟動 localhost listener；使用者已回報啟動 4175，但重新嘗試瀏覽器連線仍被拒絕，正在確認實際網址。
- 年份 selector 可導覽其他年份，但只有 2027 source；不生成猜測排班。
- 年初/年底 DR 不跨入未確認年份。
- 月資料量很小，因此一次載入全部本機 overrides/notes；目前不做索引分頁。只批次解析 365 日，不做逐格 query。
- API 空白/錯誤/unsupported 有畫面狀態；多分頁更新需重新整理。Save 的 token 可防止以過期預覽提交。
- Special Duty 還未配置的舊 Demo 可顯示，但正式新建必須選 alarm。
- Home/Statistics/Alarm Runtime/背景通知/Widget/Production Deployment 不在本階段。

## Phase 4 人工驗證清單

先在 Demo 空間載入「完整持久化」。預設 A隊、Rota5/5B；測 Rota6/6C 時使用無 override/history 的正常月份，按 Settings 的身份確認流程修改。

| 項目 | 操作 | 預期 |
|---|---|---|
| Month Calendar | 點月曆，前往2027年1月 | 31 格、正確星期位置，Final 狀態與 Resolver 一致 |
| Swipe | 水平右滑/左滑超過70px，另試垂直捲動 | 右下一月、左上一月；垂直不切月 |
| Month/Year | 點 header 年/月；選2028 | 快速切換；2028 顯示未有已確認資料，不顯示 Duty/Off |
| Weekend/Holiday | 看2027/1/1及週六日 | 日期紅字；1/1 顯示公眾假期，Duty 不因假期改變 |
| Day Detail | 點任何日期 | 日期/星期/來源鏈/原隊別/Rota/overrides/reasons/suppression 完整 |
| Rota/DR | 正常 Demo 看1/1及1/4 | A5/5B自然連續兩個本隊當值機會 Off，顯示DR；將其中一天Swap成Duty後DR消失 |
| CD | 正常月1/7→1/2、對方B，先Preview再Save | 自己A不在對方選單；兩日同 operation；1/7 Off、1/2 Duty；同日/同隊拒绝 |
| Rota Swap | 正常月1/1的Rota1入口→1/10 | 自動帶入Rota5，1/1 Duty、1/10 Off；選不同隊日期拒绝；對方欄位可空 |
| Special Duty | 正常Off 1/3新增訓練 | Final Duty、Special badge；類型必填 |
| Special Alarm | 自訂06:15/柔和鐘聲/震動，或明確選現有alarm | Preview及Detail顯示選擇；未選現有alarm不能Save；不自動繼承一般鬧鐘 |
| Alarm Off | Duty日預覽並確認 | Duty不變、Alarm Off badge、suppression On；提示不是休假 |
| Cancel Alarm Off | 詳情點取消並確認 | Duty不變、suppression Off、新增History |
| Notes | 同日新增兩條、編輯、刪除一條 | cell有✎，不塞內文；History數不变 |
| Preview | 各類Save前查看 | 每個日期before/after、原因/鬧鐘資格、Duty delta；未確認前不寫入 |
| Conflict | 已有CD來源日點管理，改目標日期；或選到已有操作的目標日 | 顯示新舊修改/日期/原因；保留取消或預覽取代，不靜默覆蓋 |
| Replace History | 確認取代舊CD | 舊兩日期整筆還原後套新操作；Preview涵蓋第三日期；舊record/history保留reverted及關聯 |
| Undo | Day Detail撤銷選定舊操作；或Harness後回月曆 | Calendar立即/重新整理後正確；其他後續操作保留；取代Undo不自動恢復舊操作 |
| Reload Persistence | 儲存後reload，再開月曆及原日期 | 操作/Notes/History保留，不需清DB |
| Demo Isolation | Demo做操作後離開，再返回 | Live不改；Demo自己保留 |
| Light/Dark | Settings切換再開月曆/Preview/Conflict | 文字/日期/表單/dialog清楚，不只靠顏色 |
| Mobile Layout | 390px或實機 | 日期格可點、badge不溢出、表單/dialog可滾動，focus與返回正常 |

## 下一步

完成可行的瀏覽器驗證及使用者人工驗收；停止在 Phase 4，不自動進入 Phase 5。
