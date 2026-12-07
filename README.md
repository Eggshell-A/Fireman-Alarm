# 消防輪值 PWA — Phase 5

已完成 Home Dashboard；停止在 Phase 5，等待人工驗收。

- [Phase 5 checklist](docs/phase-5-checklist.md)
- [完成報告、規則與人工驗證清單](docs/phase-5.md)
- [自動測試](docs/phase-5-validation.json) / [瀏覽器驗證](docs/phase-5-browser-validation.json)

首頁使用香港時間；Duty 09:00（Special 可自訂）；開始前12小時顯示可關閉倒數。CD只換前後一日，CR限定同一108日cycle（2027/3/11 anchor）。只有2027排班已確認。Demo 可設固定日期／時間。

啟動：`npm run build` 後 `npm run preview -- --port 4175`。
回歸：`npm run validate`、`npm run validate:phase2`、`npm run validate:phase3`、`npm run validate:phase4`、`npm run validate:phase5`。

以下保留先前階段紀錄，以 Phase 5 報告為目前狀態。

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

## GitHub checkout

Run `npm ci` and `npm run build` from the repository root. Run `npx cap sync ios` before opening the Xcode project to regenerate the native web assets. The bundled schedule and holiday JSON files are included. To regenerate the baseline via `scripts/extract-baseline.py`, supply the original rota PDF locally at `src/data/baseline/2027/source.pdf`.
