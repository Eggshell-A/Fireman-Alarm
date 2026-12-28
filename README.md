# 消防輪值 PWA

## 0.1.1 本機候選版本

- 鬧鐘、通知權限及工作倒數暫停。請另設手機鬧鐘。保留舊設定和歷史，舊裝置撤回未送出的提醒期間仍會顯示狀態。
- 首次設定前可參考「加入主畫面」，或選「繼續使用網頁版」。已安裝的用戶可在「設定 → 查看使用提示」重看步驟。
- Safari 與主畫面版分開儲存。遷移前請在原版本「設定 → 輪值資料備份與預覽」匯出並預覽檔案，於新版本首次設定畫面選「已有備份？從檔案還原」。僅支援空白資料庫，不合併或覆蓋。檔案包含個人資料，未加密，請自行妥善保管。校驗碼用於檢查檔案完整性，請只開啟自己的備份。完成後請保留原資料直至核對無誤。
- 在設定檢查更新。儲存所有修改並關閉其他分頁後才選「立即更新」。首次升級至含此按鈕的版本，需先連線開啟一次，再關閉所有舊分頁及主畫面 App，重新開啟。
- 2027 年採用已核實輪值資料。跨日統計按開始日入帳，Special Duty 的天數與時數分列，賺取及扣減 Time-off 分開統計。

## 本機驗證

建議 Node.js 24.12 或以上及 npm。執行 `npm ci`，再執行 `npm run validate:all`。此命令隔離建置、型別檢查、所有 validate 系列腳本及伺服器測試，毋須部署。可用 `FIREMAN_TEST_REPORT` 指定 JSON 報告的新檔案路徑。舊版獨立腳本可能更新 docs 內的歷史結果，請優先使用整合命令。

如已安裝 Chrome 和 Playwright，可用 `npm run validate:all -- --browser` 加入本機模擬資料的瀏覽器測試。Playwright 亦可經 `PLAYWRIGHT_MODULE` 指向其 index.mjs 絕對路徑。實體裝置驗收另行安排 iPhone 17 AlarmKit 與 iPhone 12 mini iOS 18，暫緩 Android 實機。

本機預覽可執行 `npm run build` 和 `npm run preview -- --port 4175`。

---

## 歷史文件

下列各階段描述及推播部署步驟僅供追溯。現行 PWA 功能狀態以本頁頂部為準。

### Phase 5

- [Phase 5 checklist](docs/phase-5-checklist.md)
- [完成報告、規則與人工驗證清單](docs/phase-5.md)
- [自動測試](docs/phase-5-validation.json) / [瀏覽器驗證](docs/phase-5-browser-validation.json)

首頁使用香港時間；Duty 09:00（Special 可自訂）；開始前12小時顯示可關閉倒數。CD只換前後一日，CR限定同一108日cycle（2027/3/11 anchor）。只有2027排班已確認。Demo 可設固定日期／時間。

啟動：`npm run build` 後 `npm run preview -- --port 4175`。
回歸：`npm run validate`、`npm run validate:phase2`、`npm run validate:phase3`、`npm run validate:phase4`、`npm run validate:phase5`。

以下保留先前階段紀錄。

---

# 消防輪值 PWA — Phase 4

已實作 Month Calendar、Day Detail 及人工排班操作介面。自動測試通過；瀏覽器操作、手機視覺與重新載入驗證待本機預覽連線恢復。未進入 Phase 5。

- [Phase 4 checklist](docs/phase-4-checklist.md)
- [實作報告與人工驗證清單](docs/phase-4.md)
- [自動測試結果](docs/phase-4-validation.json)

啟動：`npm run build` 後 `npm run preview -- --port 4175`，保持終端運行。
驗證：`npm run validate`、`npm run validate:phase2`、`npm run validate:phase3`、`npm run validate:phase4`。

有效設定後點「月曆」。預設香港目前月份；目前只有 2027 已確認資料，可點 2027 入口。人工操作先預覽再確認；Demo 與真實資料分離。

以下為先前階段紀錄，以 Phase 4 報告為目前狀態。

---

# 消防輪值 PWA — Phase 3

已完成 Setup Wizard + Settings，未進入 Phase 4。

- [Phase 3 checklist](docs/phase-3-checklist.md)
- [完成報告與人工驗證清單](docs/phase-3.md)
- [自動測試](docs/phase-3-validation.json) / [瀏覽器驗證](docs/phase-3-browser-validation.json)

`npm run dev` 啟動開發；`npm run build` + `npm run preview -- --port 4174` 正式預覽。
`npm run validate`、`npm run validate:phase2`、`npm run validate:phase3` 為三階段回歸。

首次無有效 profile 自動 Setup；有效 profile 開 Settings。全部核心設定沿用 IndexedDB v2，無新 schema 或平行 storage。已有任何 overrides/history 時修改 Team/Rota 須 Reset；鬧鐘/通知/theme 可正常改。

以下保留先前階段紀錄，以 Phase 3 報告為目前狀態。

---

# 消防輪值 PWA — Phase 2

目前已完成 Local Storage + History + Undo + Demo Data，未進入 Phase 3。

- [Phase 2 checklist](docs/phase-2-checklist.md)
- [完成報告與人工驗證清單](docs/phase-2.md)
- [自動化結果](docs/phase-2-validation.json)

啟動：`npm run dev`。正式離線測試：`npm run build` 後 `npm run preview -- --port 4173`。
驗證：`npm run validate` 與 `npm run validate:phase2`。

預設開啟獨立 Demo 工作台；可切換 live。所有資料本機保存。RotaConfig 隨 profile 原子儲存；DB v2 保留原 stores 並加入 demo metadata。人工操作走 services/operations.ts；FinalScheduleResolver 延續 Phase 1 BaseScheduleResolver。

2027 依已确认格位範圍與本隊當值日匹配 Rota。2028 後不推算。Special Duty 鬧鐘保留明確佔位，未實作 Alarm Manager。

以下為 Phase 1 歷史紀錄；其中「尚未進入 Phase 2／Rota 待確認」描述已由上述 Phase 2 實作與報告取代。

---

# 消防輪值 PWA — Phase 1

本階段只建立 Foundation、2027 Baseline 和 Base Schedule Engine。未進入 Phase 2。

## 本機執行

需要 Node.js 22+。

```sh
npm install
npm run dev
```

開啟終端顯示的本機網址。驗證頁可選日期、隊別、查看完整解析 JSON，並測試獨立 validation 資料庫。

```sh
npm run build
npm run validate
npm run preview
```

`validate` 產生 `docs/validation-output.json`。開發模式不啟用 service worker；production build 包含 manifest、service worker 與 app shell 預快取。使用 preview 首次在線載入後，才可測試離線。尚未驗證手機安裝、背景通知或鬧鐘。

## 架構

- `src/domain/`：純 TypeScript types、日期輸入檢查、BaseScheduleResolver；不依賴 React、IndexedDB 或官方資料實體。
- `src/data/baseline/2027/`：原始 PDF、SHA-256、365 天資料、129 個原始 Rota 格位、17 個公眾假期標記。
- `src/services/schedule.ts`：組裝 baseline provider 和 resolver；UI 使用唯一入口。
- `src/storage/`：IndexedDB v1，型別化 repository、跨 overrides/history 原子新增交易。
- `src/features/validation/`：Phase 1 專用人工驗證頁。
- `src/services/pwa/`：離線 shell 註冊。

日期使用 YYYY-MM-DD civil date，驗證運算使用 UTC 避免裝置時區偏移；排班日期語意為香港日期。Alarm 時區規則尚未實作。

## 官方資料與規則界線

每日隊別直接由 PDF 欄位提取，沒有用循環生成 2027。紅色底格表示公眾假期；紅字星期日不是額外假期名稱。保留 PDF 雜湊與可重跑的 `scripts/extract-baseline.py`（需要 pdfplumber）。

Rota 格位依 PDF 邊框及文字座標提取。`startDate/endDate` 只代表視覺欄位範圍，**尚不表示已確認的休假適用規則**。原文小寫 suffix 正規化為大寫。五月 4–6 日 `9a` 保留為 `9A`，不得自行改為 `9B`。

先前只回覆「確定」，未明確回答讀表多選問題及跨年循環。因此保留原始 Rota cells，不套用 Rota 休假。FutureScheduleGenerator 只提供注入介面，不含推測算法。2027 之外預設回報無已確認資料；日期工具可處理合法閏日。

ScheduleResolution.phase 為 `base-only`；originalState 是基礎 Duty/Off，systemDefaultState 與 finalState 為 null。Rota/manual status 明確為 not-evaluated，不能拿這個結果作最終鬧鐘決策。

## 儲存界線

Schema v1 stores：profiles、overrides、history、notes、alarms、notifications，均以 id 作主鍵。官方 baseline 為 bundled immutable reference，不允許使用者覆寫。live/demo/validation 使用不同資料庫名稱；現階段驗證頁只寫 validation。

Repository 是內部持久化介面，不代表業務驗證已完成。後續新增 CD/Swap 等 service 必須先驗證日期、衝突與 preview，再一次提交 operation/history。已保留 operationId、affectedDates、undoStatus 等 selective undo 所需欄位；未實作 Undo 或衝突解決。

瀏覽器清除網站資料可能刪除 IndexedDB；尚無匯出／備份功能。後續 schema 版本須增加 migration，不得直接改版本 1。

## 範圍外

Setup Wizard、個人設定 UI、Rota/Double Rota 計算、Calendar、人工修改、History/Undo、Notes UI、鬧鐘與通知、完整 Demo、widget、正式部署均未實作。

## PWA 鎖屏上班提醒

PWA 可用 Web Push 在 iPhone 鎖屏顯示上班提醒。從 Safari 將網站加入主畫面，再從圖示開啟「設定 → 通知 → 鎖屏上班提醒」，按「開啟鎖屏提醒」並允許通知。提示受網絡、靜音及專注模式影響。原生 iPhone App 保留原有的本機排程方式。

推播取用使用者已啟用的上班鬧鐘時間。App 在開啟、重新連線或儲存排班／鬧鐘變更時同步未來 28 天，需定期開啟以更新。服務只儲存通知訂閱和待發提醒的日期及時間。輪值身份、完整排班、備註和歷史留在手機。

### 運行推播服務

使用 Node.js 22.13 或以上。先執行 `npm ci` 和 `npm run build`，再用 `npx --no-install web-push generate-vapid-keys` 生成一對 VAPID 金鑰。保持金鑰一致，並在主機的密鑰管理設定中提供以下環境變數。

| 變數 | 設定 |
| --- | --- |
| `PUSH_VAPID_PUBLIC_KEY`、`PUSH_VAPID_PRIVATE_KEY` | 同一對 Web Push 金鑰 |
| `PUSH_VAPID_SUBJECT` | 可用的 `mailto:` 聯絡地址或外部 HTTPS 網址 |
| `PUSH_DB_PATH` | 發送服務可寫入的持久 SQLite 檔案路徑，置於網頁目錄之外 |
| `HOST`、`PORT` | 監聽地址及連接埠，預設只在本機監聽 |

執行 `npm run start:web-push`。給 iPhone 使用時，在具有效憑證的 HTTPS 地址反向代理至服務。靜態網頁與 `/api/web-push/` 必須使用同一網址。發送服務需持續運行，使用單一實例和持久儲存。切勿把私鑰或 SQLite 檔案放入 `dist/` 或提交到 Git。

`npm run validate:web-push` 驗證排程及服務，不會向真實手機發送通知。

使用 Railway Hobby 時，建置指令為 `npm run build`，啟動指令為 `npm run start:web-push`。選用 Node.js 22.13 或以上版本，設定 `HOST=0.0.0.0`，使用平台提供的 `PORT`，將持久儲存掛載至 `/data` 並設定 `PUSH_DB_PATH=/data/web-push.sqlite`。維持單一實例及持續運行，並使用平台產生的 HTTPS 網址。部署後仍須在 iPhone 上驗證鎖屏送達。

### 在 Cloudflare Workers Free 部署

這個部署把網頁和推播 API 放在同一個 `workers.dev` HTTPS 網址，以 SQLite-backed Durable Objects 儲存排程，到點喚醒服務發送通知。使用者從設定開啟提醒後，可在 iPhone 鎖屏接收推播。Workers Free 有每日額度，超限時相關請求會失敗。

1. 登入 Cloudflare Dashboard，於 **Workers & Pages** 啟用帳戶的 `workers.dev` 子網域。保留 **Workers Free**。
2. 用 Node.js 22.13 或以上，在專案目錄執行 `npm ci` 和 `npx wrangler login`。在瀏覽器完成授權。
3. 首次部署時，以自己的有效聯絡電郵取代範例，執行 `npm run cloudflare:secrets -- you@example.com`。金鑰會寫入本機的 `tmp/cloudflare-secrets.env`。更新時沿用同一份檔案，避免已訂閱的裝置需要重新訂閱。
4. 執行 `npm run cloudflare:deploy`。Wrangler 會建置、上傳必要密鑰及建立 SQLite-backed Durable Object，並顯示 HTTPS 網址。未發佈前可用 `npm run cloudflare:check` 在本機檢查打包。
5. 在 iPhone 用 Safari 開啟網址，選「分享 → 加入主畫面」。從主畫面開啟消防輪值，到「設定 → 通知 → 鎖屏上班提醒」按「開啟鎖屏提醒」並允許通知。私鑰留在本機及 Cloudflare 的密鑰設定。
6. 分享前先在自己的 iPhone 設一筆幾分鐘後的上班提醒，確認畫面顯示已同步，鎖屏等候，並確認點按通知能開啟當值日期。

Cloudflare 版本與 Node.js 自架版本各自維護推播訂閱。更換部署網址時，既有 PWA 的本機資料和推播訂閱不會跟隨到新網址。
