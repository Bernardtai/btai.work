# MVP 不使用 Phaser，改以 CSS 像素風格

狀態：accepted

架構文件 v2.0 規劃 Phaser 4 作為工作室遊戲層。Grilling 後 MVP 裁決為：**功能型 Studio + CSS 像素美學**，先驗證「上傳照片 → 雪景短片」端到端與 Credits 帳本，再投入遊戲引擎與 sprite 資產。

**取捨**：放棄 Worker 動畫、地圖相機與粒子等遊戲感，換取更短的前端交付週期、更小的 bundle、以及與 React 表單／上傳／Wallet 的單一 DOM 無障礙路徑。Phaser 列為 Phase 2（見架構文件 Phase 2），且必須滿足「移除 Canvas 後核心功能仍可操作」的驗收條件。
