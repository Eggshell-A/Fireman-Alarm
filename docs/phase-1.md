# Phase 1 執行紀錄

## Checklist

- [x] 讀取原需求與完整先前規劃、檢視官方 PDF。
- [x] React + Vite + TypeScript、PWA 基礎、domain/data/storage/services/features。
- [x] 核心型別、BaseScheduleResolver、可追蹤 ScheduleResolution 初版。
- [x] 365 天官方 A/B/C baseline；原始格位、suffix 大寫化、17 個紅底假期。
- [x] 未來 generator 介面，未注入未確認算法。
- [x] IndexedDB v1、repository abstraction、原子 operation/history 交易。
- [x] 指定日期 debug 頁與可重跑 JSON validation output。
- [x] npm install / build / validate / dev 啟動成功。
- [ ] Rota 格位正式套用日期規則：待明確回答，不以「確定」推導多選答案。
- [ ] 跨年循環：待具體規則，Phase 1 只要求介面。

## 驗證證據

- 安裝：356 packages；npm audit 報告 0 vulnerabilities（此次安裝時間）。
- TypeScript strict + Vite production build 通過；生成 manifest、sw.js 和預快取。
- `npm run validate`：365 日連續性、每日唯一格位、1,095 個隊別解析、月初／月底／跨月／12月31日、錯誤日期、非法隊別、2028 閏日語法、未確認年份拒絕、9A 原文保留，全部通過。
- IndexedDB abstraction（fake-indexeddb）：CRUD、重新開啟保留資料、namespace 隔離、第二筆寫入失敗後整筆交易回滾，全部通過。
- 真實瀏覽器：驗證頁顯示 365 / 129 / 17；五月 4 日讀出 1 / 9A；本機 IndexedDB 寫入、讀回、刪除成功。
- PDF 全頁視覺核對：每月隊別起訖、Rota 格位邊界、五月 9a 異常及假期紅底。

## 已知限制與下一步

原始資料已保留；Rota 套用規則、具體跨年規則仍未確定。CD/Swap 合法日期、Double Rota adjacency、Undo 和 Alarm 時區的細節在對應後續階段開始前再明確確認。假期沒有自行加名稱。

停止在 Phase 1。先由使用者核對指定日期及原始格位，補足讀表規則；得到下一階段授權才開始 Phase 2。

離線重新載入實測未完成：正式預覽載入成功，但瀏覽器測試分頁在停止伺服器後失效，無法用該分頁完成 reload。已確認 service worker / precache 建置產物；不能據此宣稱真實離線重新載入已驗證。可依 README 在一般瀏覽器使用 preview 完成首次載入後，停止伺服器並重新整理核對。
