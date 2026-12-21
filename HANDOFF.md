# HANDOFF.md — 人類設計宇宙完整上下文交接包

> 本檔整理至 **2026-12-21（HEAD `e6e811f`）**，涵蓋巨觀人體圖物理空間、開發者／玩家雙 server 切分、效能座標監控（`玖-1`/`玖-2` 全清零）、玩家調色盤本機記憶、專案架構圖（`ARCHITECTURE.md`）與定案之三階段零重複開發藍圖，供新對話零失真接手。
> 新對話開局建議依序讀取：`AGENTS.md` → `SPEC.md` → `ARCHITECTURE.md` → 本檔（開發階段對照 `D:\Victor's brain\Metaverse\元宇宙待辦總覽.md` 與 `待辦矛盾與順序鍊.md`）。

---

## 1. 專案定位與核心設計
- **產品願景**：無 Mentor 的開放世界「人類設計宇宙」（品牌 Slogan：**「不說教、不篩選；自己玩，自己醒。」**），以「去魅／引導／賦能」三大板塊＋中央自性世界樹畢業閉環，讓使用者透過體感實驗與 Know-why 覺察日記親手驗證並覆寫個人操作手冊。
- **核心策略定調**：
  - **巨觀優先變現 → 微觀地下城課程**：第一階段先完成巨觀跑圖、3D 終極曼陀羅、流日覺察提問與日記沉默成本（封測 25–40 人 → 創始 Lifetime）；第二階段再透過地板 `<MeshPortalMaterial>` 傳送門進入獨立尺度微觀九中心公版（含定義／無定義分支）RPG 地下城。
  - **純 Web 路線**：絕不轉原生 App，靠 `InstancedMesh` 壓低 Draw Call `< 100` ＋ 動態降 DPR ＋ PWA 征服手機端；知識層聯動高亮採「不透明混色暗化（`transparent: false`）＋微浮起」零 Overdraw 方案。
  - **競合上游收割**：對齊《小地圖》排除命理的 B2B/B2E Counter-positioning，未來以通用外部後天盤點匯入口（支援貼上小地圖足跡／蓋洛普報告）對照先天人類圖做制約落差健檢；借鑑韓國《山寺》「無聊天室靜默共處」與《線上靜坐》「全球流日共時人數」打造低壓療癒場域。
  - **資料與版權架構**：Notion「人類設計資料庫」（14 張結構化 DB）當創作者 Headless CMS，建置期腳本同步為靜態 JSON／Supabase／Workers KV（搭配 `授權狀態` 欄位與 Cloudflare R2 圖床）；外部概念一律採 Clean-room 4 步重寫 SOP，絕不直譯原文或搬運他人圖表。

---

## 2. 技術棧與關鍵檔案地圖
- **核心套件**：`Vite 6` + `React 18` + `TypeScript 5` + `Three.js 0.170` + `@react-three/fiber` + `@react-three/drei` + `Zustand 5` + `leva` + `r3f-perf`（MIT，僅 dev server）+ `swisseph-wasm`（待 `貳-1` 替換為 NASA JPL `de442s.bsp`）。
- **完整系統架構圖**：見根目錄 [`ARCHITECTURE.md`](./ARCHITECTURE.md)（含 Mermaid 分層圖、純文字 ASCII 圖、資料流與職責表；依 `AGENTS.md` 凡架構變動必同步更新）。
- **核心模組異動摘要（截至 `e6e811f`）**：
  - `src/utils/appMode.ts`：切分開發者 server（`APP_MODE === 'dev'`，`:5178`）與玩家 server（`'player'`，`:5179`／正式 `build`），並提供零 React 高頻重繪之 `devPerfMetrics` 與 `r3f-perf` 座標狀態匯流排。
  - `src/world/DevPerfMonitor.tsx` & `src/components/DevPerfHud.tsx`：開發者專用 4:3 圓角常駐監控方框（FPS / DC / Tris / FoV 縮放% / Cam XYZ / Pos XYZ）、即時白話 Hover Tooltip、長按 0.28s 拖曳記憶（`localStorage`）、可拖曳附圖例之 `r3f-perf` 動態圖，並已根治關閉 `r3f-perf` 後 `gl.info.autoReset` 未恢復導致 DC 破百萬問題。
  - `src/world/RulerOverlay.tsx` & `src/store/useSceneConfigStore.ts`：`Shift + R` 3D 懸停尺規新增「距鏡頭 `ΔX/ΔY/ΔZ`（直線距離）」與「距金探子 `ΔX/ΔY/ΔZ`（直線距離）＋金探子座標」；玩家服自動持久化 26 色調色盤至 `localStorage`（`hd_user_palette_v1`）並提供 `resetPalette()`。
  - `src/world/BodyGraph3D.tsx` & `src/world/bodyGraphPhysics.ts`：巨觀九中心凸包牆面碰撞、實心地板、上方自由進出、進入後全體半透明、內牆 `WallAlignedFlipGateSign`（貼牆隨鏡頭翻面並自動隱藏中心頂面數字）、10/20/34/57 五段整合迴路管網＋兩顆接頭球＋多張通道卡片；全 36 條通道微中子流（不論有無定義）統一依 `src/data/通道字典.md` 單向流動。
  - `src/world/MandalaRing3D.tsx`：鏡頭水平角改為直接投影鏡頭右向量 `(1, 0, 0)` 至 XZ 平面，徹底消除鏡頭在曼陀羅正上方 90° 俯瞰時星體／外環中心／閘門數字亂轉與倒立。
  - `src/store/useWorldStore.ts` & `src/components/BodyGraph2DSvg.tsx` / `BasicMandala2D.tsx` / `HudOverlay.tsx`：三視角切換時右側跑圖結果面板一律 `showChartDrawer: false` 預設收合；移除 2D 閘門跳走廊互動與走廊殘留教學卡（2D 中心點擊傳送進 3D 房間保留）。
  - `vite.config.ts`：依 `mode` 自動隔離 `/__save-scene-config` 本機寫檔端點，並於 `server.allowedHosts` 放行 `.trycloudflare.com` 支援手機端 Cloudflare Quick Tunnel 實測。

---

## 3. 協作規則與使用者偏好（務必嚴格遵守）
- **Git & 架構圖 & Log 規範（見 `AGENTS.md`）**：
  1. 每次專案檔案變動必先檢 `git status -s`（避開 `.env` 或無關檔），以**正體中文 + Conventional Commits** 提交並**立即 `git push origin main`**。
  2. 每當專案架構有變動（新增／移除／重構核心模組、Store、資料流、後端或 Worker），**必須自動同步更新根目錄 `ARCHITECTURE.md`** 一併提交。
  3. 每則指令與操作重點（除非明確指示「不用 log」）必**倒序寫入** `D:\Victor's brain\Metaverse\hd-metaverse-log.md`，timetag 與標題加橘色螢光筆 `==🟠[[YYYY-MM-DD (星期X)]] HH:mm｜...==`（日期與筆記用 Obsidian wikilink，`.md` 標題不使用反引號；編輯前必先 `read_file` 頂部以防覆蓋使用者手動日結標題）。
  4. 創作者友善規則：指令新增／移除任何前端視覺或空間物件時，自動同步增刪調參面板對應參數並註明於回覆與 log；採用任何外部資源必確認可商用授權並註明引用條件（開源免費優先）。
- **不可逾越紅線**：
  - 絕不覆蓋使用者手動微調的 `public/models/bodygraph.glb`、`sceneConfig.json`、`dictionary.json`、`通道字典.md` 與 `AGENTS.md`。
  - 禁止主動建立 `README.md`；禁止使用新細明體（PMingLiU）；嚴禁任何 PROC 相關服務／工具。
  - 全程使用**正體中文（zh-TW）**、預設幣別 NTD（次要 USD）；回覆直接給結論與程式碼，不講空泛高階廢話。
- **Windows PowerShell 5.1 注意**：不可用 `&&` 串接指令，請用 `; if ($?) { ... }`；勿在專案根目錄對 `不版控的\hd-kit` 跑遞迴掃描（含數千 Ruby 檔）；複雜 JSON 腳本放 `<appDataDir>\brain\<conversation-id>\scratch\` 以 `.cjs` 執行避免 PowerShell 引號被剝除。

---

## 4. 常用指令
```powershell
npm run dev              # 啟動開發者 Server（http://localhost:5178/）含調參、尺規、DEV 效能 HUD 與 r3f-perf
npm run dev:player       # 啟動純淨玩家 Server（http://localhost:5179/）含玩家自訂調色盤，隔離所有開發工具
npm run dev:player -- --host  # 開放同 Wi-Fi 手機區網測試（或另開 cloudflared tunnel --url http://localhost:5179 取免費 HTTPS）
npm run verify           # 驗證 64 閘門資料完整性 + 30 星體計算基準測試（Δ88° 誤差 0.000000°）
npm run build            # TypeScript 嚴格檢查 + Vite 正式玩家包建置（--mode player）
npm run build:dev        # 建置含開發者效能 HUD 之測試包（--mode dev）
```

---

## 5. 下一階段待辦（嚴格依 Phase 0 順序啟動）
1. **【全案第一步】`貳-1` 商用星曆引擎去 GPL 化**：以 NASA JPL 公有領域 `de442s.bsp`（計算 13 天體至 Gate/Line/Color/Tone/Base）＋建置期單次靜態 1900–2100 凱龍星插值表取代 GPL-3.0 的 `swisseph-wasm`，通過 `npm run verify`（Δ88° 誤差 `0.000000°`）驗證。
2. **`貳-3` 計算精度與靜默錯誤修復 ＋ `貳-2` 星曆移入 Web Worker**：黃經保留 raw double、`resolveIncarnationCross` 192 組全 exact 斷言、存檔保留 `speedDegPerDay` 與 `houses.cusps`；透過 Comlink 移入 Worker 並抽出通用 `findTimeWhen()`。
3. **`壹-1` Chart → Layer 多層資料模型 ＋ `壹-2` Canonical/Display 分離 ＋ `貳-4` Term Registry**：拆分為 `charts`/`stage`/`view` Store，對接 Notion Headless CMS 同步管線。
4. **`壹-11` 3D 曼陀羅 WebGL 渲染瘦身（Draw Call `< 100`）＋ `參-1` 十層分層控制（必須同一次重構）**：搭配已完成的 `玖-1` DC 監控 HUD 實測驗證筆電火狐與手機幀率。
5. **`壹-9 / 壹-14`（PARAMS Schema 三分＋動態載入 `leva`）與 `壹-4 / 壹-5 / 壹-6 / 壹-7 / 壹-12 / 壹-13`（空間、輸入與巨觀物理重構）**，接著清理 `貳-10`（192 交叉 Clean-room 重寫）與接通 `捌-1` 輕量雲端帳號進入 Phase 1 封測冷啟動（含 `伍-9` 手機 RWD 與觸控適配）。
