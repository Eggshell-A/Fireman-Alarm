# Phase 3 — Setup Wizard + Settings

## 1 完成內容

- 首次開啟以 `isOnboardingComplete` 檢查合法 profile、完成旗標、Team/Rota、theme/tutorial 型別，無有效設定時進入六步 Setup。
- Team、Rota 1、Rota 2 number/letter 都使用限定 dropdown，Rota 2 字母統一大寫。完成時 profile、alarms、notifications 在同一 IndexedDB transaction 寫入；不在 UI 計算 Duty/Off。
- Settings 分區：個人輪值、上班鬧鐘、通知、外觀、裝置能力、教學、Demo、Reset。
- 身份摘要顯示「B隊 · Rota 6 / 6C」等格式；供原 FinalScheduleResolver 使用。
- 多個鬧鐘、預設遞增名稱、時間排序、enable、三款內置 WAV 聲音、vibration；固定 snooze 5 分鐘最多一次。聲音資產加入離線快取，不存取手機系統鈴聲、不試聽。
- 關閉最後有效鬧鐘每次需確認；取消不改儲存值，確認允許全部關閉。交易內也重新檢查，避免兩分頁同時關閉而繞過警告。
- 明日當值和 Double Rota reminders 分別有 enable/time；沒有今日當值提醒。通知權限狀態、由按鈕觸發要求權限、拒絕時處理建議。
- 手動 Light/Dark，與 tutorialCompleted 一同使用既有 profile store，無另一套 localStorage。
- 能力頁顯示 Notification API/permission、Vibration API、Audio API、standalone、SW 支援和控制狀態；不把 API 存在視為背景鬧鐘保證。
- Reset 先警告再第二次確認，清除本 origin 的 live/demo/validation 所有 user stores，回到 Setup。保留 bundled baseline、app shell；瀏覽器本身的通知權限不由 App 重設。
- Welcome、重新觀看教學及狀態保存；首頁/月曆/紀錄為明確 placeholder，Settings 完整可用。
- 保留 Phase 1 驗證頁與 Phase 2 Developer Harness，加入 Phase 3 檢查入口、onboarding selector 與現有 Resolver 接線輸出。
- Demo 繼續分庫。進入空白 Demo 可獨立 Setup；離開恢復真實設定。重新載入預設回真實空間，避免 Demo 混淆。

## 開始前已提出的身份一致性限制

History 沒有完整身份版本快照；已撤銷 operation 亦可能涉及取消 Alarm Off 的 Undo。若更改 Team/Rota，舊歷史可能失去語義。因此只要 overrides 或 history 有任何資料（包括 reverted），UI 與 saveProfile transaction 都限制身份修改，提示先 Reset App。

沒有操作/歷史時可修改，但先顯示「修改隊別或 Rota 會重新計算你的預設輪值」確認。Theme/tutorial 不受此限制。沒有自行設計歷史 migration，也不改原 Schedule/Undo/Conflict 算法。

## 驗證結果

- `npm run build`、`npm run validate`、`npm run validate:phase2`、`npm run validate:phase3` 全部通過。
- Phase 1：365 天／1,095 隊別、日期邊界、9A、未確認年份拒絕、交易回滾保持通過。
- Phase 2：CD/Swap 配對、Special alarm placeholder、Alarm Off、指定 Undo/衝突、Notes、Demo 隔離保持通過。
- Phase 3：非法/缺失 profile、atomic Setup 失敗不寫入、複數鬧鐘排序、直接供 Resolver 使用、每次最後鬧鐘確認、同時關閉競爭、身份鎖定、獨立提醒/深色/tutorial reopen、Demo 隔離、所有 store Reset。
- 真實瀏覽器用獨立 origin `http://127.0.0.1:4174/`，避免改動原 4173 的資料。完成 B隊/6/6C、兩個鬧鐘、06:30 柔和鐘聲與 07:00 清晨鈴聲、明日提醒 18:45、Double Rota 關閉。
- Wizard 的最後鬧鐘警告實測取消仍開啟；Settings 再次警告，確認後允許全部關閉。reload 後全部關閉狀態、身份、時間/聲音、通知、Dark theme 保留。
- 實測身份修改確認與取消、Reset 警告與取消。完整 Reset 清空測試在 fake-indexeddb 隔離環境執行；沒有在真實瀏覽器按下永久清除。
- Light Settings、Dark Settings、Dark dialog 已視覺檢查。
- 測試瀏覽器通知權限為 denied，拒絕建議有顯示；未變更 OS／瀏覽器權限。
- 進入空白 Demo 看到獨立 Setup，離開恢復 B隊/6/6C、Dark；測試資料層也驗證改 Demo theme/reminder 不影響 live。

## 2 尚未完成

- 真實手機／OS 權限授予、手機震動與音訊播放、安裝 PWA 實測。
- 瀏覽器完整 Reset 按下確認後的人工驗收；資料層清除及 onboarding 轉態自動測試已通過。
- Full Alarm Runtime、背景 Notification Scheduler、完整 Tutorial、正式 Calendar/Home/Day Detail/Widget/部署按要求留待後续階段。

## 3 已知限制

- 2028 後仍無已確認 baseline，不新增推算。
- Setup 未按「完成設定」前是本次畫面草稿，reload 會重新開始。鬧鐘名稱/時間/聲音/震動修改後按該列儲存；enable 開關即時提交到草稿或設定。
- 本階段只保存鬧鐘/提醒，不會實際在指定時間響鈴或發背景通知。
- `navigator.vibrate` / `Audio` 存在是 API 能力檢查，不能證明硬件實際震動或鎖屏播放。standalone false 也不能證明 App 未曾安裝。
- 未實測 default→granted 通知權限路徑（當前 browser 已 denied）；不會自動反覆要求權限。
- Reset 清除同一 origin 的所有 App namespace；不同網址/port 為不同瀏覽器儲存空間。Reset 多個 DB 分別原子清除，整組跨 DB 不具單一交易；若儲存錯誤會顯示錯誤，應重試而非宣稱已全部完成。
- 多分頁畫面無即時同步，需 reload；寫入/最後鬧鐘判斷與身份鎖定仍在交易內檢查。
- 本次測試資料在 4174，原 4173 瀏覽器資料沒有被重設。更新後開 4173 時會沿用自己的有效 profile。

## 4 下一步

由使用者按以下清單驗收 Phase 3。停止，不自動進入 Phase 4。

## Phase 3 人工驗證清單

| 項目 | 操作 | 預期 |
|---|---|---|
| 首次設定 | 新的 origin／Reset 後開啟 | 六步 Wizard；未選必要欄位不可繼續；完成前不寫入半套設定 |
| Team | 選 A/B/C；無歷史時於 Settings 修改 | dropdown 只有合法值；儲存前警告；確認後更新摘要 |
| Rota 1/2 | Rota1=6、Rota2=6+C | 顯示 Rota 6 / 6C，字母大寫；供原 Resolver 使用 |
| 身份一致性 | Demo 載入完整情境後回 Settings | Team/Rota 被鎖定，提示 Reset；theme/alarms 仍可改 |
| 多個 Alarm | 新增兩個，儲存 08:00 / 06:30，修改名稱/聲音/震動 | 06:30 在前；名稱可改、三款內置聲音；固定 snooze 文案 |
| Last Alarm Warning | 關閉至剩一個，再關閉；先取消、再確認；重新啟用再關閉 | 每次最後一個皆警告；取消保留；確認可全部關閉 |
| Notification Settings | 分別修改兩種 reminder 時間/開關 | 兩項獨立；權限狀態正確；denied 顯示建議；無今日提醒 |
| Dark Mode | Light→Dark→reload→Light | 文字、表單、按鈕、dialog 清楚；reload 保存手動選擇 |
| Device Capability | 查看/刷新能力區塊 | 六類狀態有說明；不宣稱 Native Alarm 或鎖屏保證 |
| Reload Persistence | 保存身份、鬧鐘、通知、theme，按重新整理 | 跳過 Wizard；已儲存設定完整保留 |
| Reset App | 按 Reset→取消；再按 Reset→確認（只在可清除資料環境） | 取消不改；確認清 profiles/alarms/notifications/overrides/history/notes/demo，theme/tutorial 重設；回 Wizard |
| Demo Isolation | 進 Demo 修改設定→離開 | Demo 標示清楚；回復真實身份、鬧鐘、提醒、theme |
| Tutorial | Welcome 按知道了→reload→重新觀看 | 首次提示不再自動出現，仍可重新觀看 |

啟動：`npm run build`，`npm run preview -- --port 4174`。一般開發使用 `npm run dev`。

API 參考：[MDN Notification permission](https://developer.mozilla.org/en-US/docs/Web/API/Notification/requestPermission_static)、[MDN Vibration API](https://developer.mozilla.org/en-US/docs/Web/API/Vibration_API)。
