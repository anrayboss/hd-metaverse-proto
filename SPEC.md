# SPEC.md — 人類設計宇宙北極星、階段進度與護欄

> 更新日期：2026-12-21（對應 HEAD `e6e811f`）

---

## 專案總願景與品牌定位
- **品牌核心**：無 Mentor 的開放世界「人類設計宇宙」——中央自性小樹苗隨破關長成 520m 世界樹，登頂推開《楚門的世界》穹頂畢業；外圍為**去魅／引導／賦能**三大平行板塊與漂流關卡 Chunk。
- **品牌 Slogan**：「**不說教、不篩選；自己玩，自己醒。**」
- **路線定調**：堅守 **Web 路線（不轉原生 App）**，以 `InstancedMesh` / 幾何合併壓低 Draw Call `< 100` ＋ 動態降 DPR ＋ PWA 兼顧桌機與行動裝置流暢度。
- **整體藍圖**：所有未完成待辦、10 組已結案矛盾與 7 條硬性先後依賴鏈已定案，收斂為零重複的三階段路線（詳見 `D:\Victor's brain\Metaverse\元宇宙待辦總覽.md`、`待辦矛盾與順序鍊.md`、`Metaverse vision.canvas`）：
  - **Phase 0（7 條依賴鏈核心骨幹，第一步 = `貳-1`）** → **Phase 1（封測冷啟動 25–40 人＋創始 Lifetime）** → **Phase 2（261213 新版 Landing 公開發表）**。

---

## 已完成里程碑 ✅（截至 HEAD `e6e811f`）

1. **#1 基礎原型與三視圖一體（✅）**：`2D 本命圖` ↔ `2D 基礎曼陀羅` ↔ `3D 元宇宙` 三段切換（收納於左上 2D 齒輪選單），視角切換時右側跑圖結果抽屜一律預設收合保持畫面乾淨；2D 九中心點擊可傳送進 3D 該中心房間（2D 閘門點擊已暫停跳走廊，預留給未來 `參-9` 知識層互動聯動引擎；走廊殘留教學卡已清除）。
2. **#2 跑圖引擎與雙曼陀羅對齊（✅）**：`swisseph-wasm` 計算 30 星體（含凱龍、黑月莉莉絲、二分搜尋精確退 88°、Δ88° 誤差 `0.000000°`）、離線城市與 IANA 時區、Zen HD 主面板＋Ra 標籤包、四箭頭 4 檔滾輪控制、100% 純 3D 向量合併幾何底層與正上方俯瞰零萬向鎖／零亂轉鏡頭右向量對齊。
3. **巨觀人體圖九中心＋36 通道真實物理空間（✅，`589a90c` / `5e596f5` / `3a2df45` / `076c267`）**：
   - 建立 `bodyGraphPhysics.ts` 凸包牆面滑行碰撞、實心地板（預留地下城入口）、上方自由進出、中空通道穿梭與點擊空間彈出 UI 快捷傳送按鈕；飛入人體圖後全體統一半透明。
   - 重拉 10/20/34/57 整合迴路 5 段互連管線（`seg-20 / seg-10 / seg-57-20-mid / seg-34 / seg-57`）與 2 顆匯流接頭球（`J10 / J34`），點擊端點分支一次顯示 3 張通道卡、中段顯示 `57-20` 卡片。
   - 中心內牆閘門數字採 `WallAlignedFlipGateSign`（貼齊牆面僅隨鏡頭 180° 翻面），進入該中心時自動隱藏中心頂面閘門數字；全 36 條通道微中子流（不論有無定義）統一依 `src/data/通道字典.md` 單向流動。
4. **開發者／玩家雙 Server 切分與效能監控（✅，`玖-1`、`玖-2` 全數清零，`852ae02`～`e6e811f`）**：
   - `npm run dev`（`:5178` 開發者服）vs. `npm run dev:player`（`:5179` 玩家服）透過 `src/utils/appMode.ts` 與 `vite.config.ts` 徹底隔離；正式 `npm run build` 預設打 player 包並自動 tree-shake 移除開發者監控與 `r3f-perf`；`vite.config.ts` 已放行 `.trycloudflare.com` 支援手機 Cloudflare Quick Tunnel 實測。
   - 開發者服配備 4:3 圓角常駐監控方框（`DevPerfHud.tsx` + `DevPerfMonitor.tsx` + `r3f-perf`）：顯示 `FPS / DC / Tris / FoV（縮放%）`、`Cam (X/Y/Z)`、`Pos (X/Y/Z)`，全欄位附即時白話 Hover Tooltip、支援長按 0.28s 拖曳並記憶於 `localStorage`；`r3f-perf` 附掛可拖曳標頭與圖例並已根治關閉後 `gl.info.autoReset` 未還原導致 DC 飆破百萬的 Bug。
   - `Shift + R` 3D 懸停尺規同步顯示物件尺寸、座標、距鏡頭三軸／直線距離與**距金探子三軸／直線距離與座標**。
   - 玩家服開放 `🎨 自訂配色 (本機記憶)`（26 色調色盤自動寫入 `localStorage` `hd_user_palette_v1` 並附一鍵重設）。
5. **架構文件與協作治理（✅，`21066ca` / `98a2cbb` / `ceb0408`）**：
   - 建立根目錄 `ARCHITECTURE.md`（Mermaid＋純文字 ASCII 雙版架構圖＋職責表），並於 `AGENTS.md` 加入「架構變動自動同步架構圖」與「商用授權檢核」規範；`.obsidian/` 已列入 `.gitignore`。
   - 台灣核心商標申請已送件（2026-12-20）。

---

## 下一階段里程碑（嚴守三階段零重複藍圖）🚧

### Phase 0｜7 條依賴鏈核心骨幹（目前尚餘 18 項，**全案第一步 = `貳-1`**）
1. **資料、星曆與計算骨幹（鏈 1＋鏈 7）**：`貳-1` NASA JPL `de442s.bsp`＋1900–2100 凱龍靜態表取代 GPL `swisseph-wasm` → `貳-3` 精度與存檔修復 → `貳-2` 星曆進 Web Worker ＋ `findTimeWhen()` → `壹-1` Chart→Layer 多層資料模型與 Store 拆分 → `壹-2` Canonical/Display 分離 → `貳-4` 真我／非我指標與語意 ID `Term Registry`（Notion Headless CMS 建置期同步＋R2 圖床＋授權狀態過濾）。
2. **設定與權限骨幹（鏈 4）**：`壹-9` PARAMS Schema 三分（`design`/`user`/`dev`）→ `壹-14` 拆出 `SceneStudioPanel` 並於 DEV 動態載入 `leva`（`壹-10` 已結案）。
3. **3D 效能瘦身與十層控制（鏈 2）**：`壹-11`（`InstancedMesh` / 合併幾何壓低 Draw Call `< 100`）**與 `參-1`（終極曼陀羅十層分層控制＋5% 冰山預設）同一次重構**（`玖-1` 量尺已完成）。
4. **空間、輸入與物理骨幹（鏈 3）**：`壹-7` 預烘焙 `bodygraphLayout.json` → `壹-6` `ZoneId`/`PlayerLocation` → `壹-12` 巨觀物理 3 件套修復 → `壹-4` `CameraRig` 四層拆解 → `壹-5` 集中式 Keymap／輸入框排除／`Esc` stack → `壹-13` 拆解 `BodyGraph3D.tsx`。
5. **封測前合規紅燈與雲端地基（鏈 6＋鏈 7）**：`貳-10` 192 組輪迴交叉 Clean-room 重寫替換 `dictionary.json` L64 起直譯舊文 → `捌-1` 輕量雲端 Auth + DB（Supabase 或 Firebase 評估見 `資料庫方案.md`）。

### Phase 1｜封測冷啟動流程（12 項，Phase 0 完工後啟動）
- `參-6`（3K 亮星星空）、`參-2`（星體互動）、`參-3`（3D 曼陀羅收尾）、`肆-5`（地板金屬板地下城預覽）、`貳-5`（今日流日覺察提問）、`陸-1`（Know-why 覺察日記本 MVP＋個人字典覆寫）、`伍-4`（超連結接入會員帳號）、`伍-7`（許願／Bug 回報）、`伍-9`（手機端 UI / RWD 與觸控操作全面適配）、`捌-2`/`捌-3`/`捌-4`（定價與創始 Lifetime、25–40 人兩波封測、Build in Public）。

### Phase 2｜261213 新版 Landing 公開發表流程（9 項，封測達標後啟動）
- `壹-3`（Entry State Machine ＋ 連線座標星空）、`伍-3`（獨立欄位輸入＋15,000 離線城市）、`伍-1`（0.3s 漸進首屏＋NASA 3D 地球選城市＋時間軸＋2D 拆框＋單向滾動）、`柒-1`（品牌敘事）、`伍-2`（六大動機起點＋記憶跳過）、`柒-2`（去魅代表關卡）、`伍-6`（RWD 與樣式統整）、`捌-6`（縱深防竊＋Workers 動態派發 `paid` 層＋後端高清出圖分離）、`捌-7`（Astro SEO 站 `free` 層＋接通 PayUni UPP）。

---

## 絕對不做（Scope Guardrails）
- **未解 `貳-1`（星曆去 GPL 化）與 `貳-10`（192 交叉清理）前，絕不裸公開可商用／收費網址**（雲端手機測試站必鎖 Cloudflare Access 密碼）。
- 禁止於前端裸出 2D 曼陀羅 `<svg>` DOM 分層（防搬運）；禁止不經 Clean-room 重寫直接商用外部翻譯段落與第三方圖表圖片。
- 禁止主動建立 `README.md`；絕不覆蓋使用者手動調整的 `bodygraph.glb`、`sceneConfig.json`、`dictionary.json`、`通道字典.md` 與 `AGENTS.md`。
- 不使用新細明體（PMingLiU）；不使用任何 PROC 相關工具或服務。

---

## 驗收標準
1. `npm run verify`：64 閘門曼陀羅序列、通道字典與 30 星體基準測試全部通過（Δ88° 誤差 `0.000000°`）。
2. `npm run build`：`tsc` 嚴格檢查通過、`vite build --mode player` 打包零錯誤且開發者監控與 `r3f-perf` 不進入 player 正式包。
3. 開發者服（`:5178`）與玩家服（`:5179`）皆可獨立啟動且透過 Cloudflare Tunnel（`.trycloudflare.com`）在手機端正常開啟。
