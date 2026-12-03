# HANDOFF.md — 人類設計宇宙 #1 & #2 完整上下文打包

> 本檔整理至 **2026-12-04（HEAD `7b0b65d`）**，涵蓋 **#1 基礎原型**、**#2 專業跑圖 × 純向量雙曼陀羅 × 1.8km 開放世界定位 × 巨觀／微觀拆分定調** 的完整脈絡，供新開對話直接接手。
> 新對話開局建議依序讀取：`AGENTS.md` → `SPEC.md` → `WORLD.md` → 本檔 → **`D:\Victor's brain\Metaverse\元宇宙微觀巨觀切分構想 261202.md`**（視需要補充 `D:\Victor's brain\Metaverse\MD data.md` 與 `D:\Victor's brain\Metaverse\hd-metaverse-log.md` 近期幾筆）。

---

## 1. 專案定位與核心設計
- **產品願景**：無 Mentor 的開放世界「人類設計宇宙」（中央自性小樹苗 → 520m 世界樹 → 推開《楚門的世界》穹頂畢業；外圍為去魅／引導／賦能三大平行板塊；空間體驗對標 GTA 6 無縫進出；商業變現對標小地圖，未來採 PayUni UPP API + Serverless）。
- **核心底圖**：`D:\Victor's brain\附件\終極人類設計曼陀羅海報.pdf` 十層同心圓結構，打造大阪世博「大屋根」式扁平實心圓盤建築（現有直徑 `180 m`，目標開放世界黃金尺度直徑 `1.5–2.0 km`、穹頂高 `500–600 m`）。
- **三視圖一體**：
  1. **2D 本命圖**（`BodyGraph2DSvg.tsx`）：完整移植 `public/assets/body-graph.svg`，含九中心、64 閘門單/雙色、`coveringGates` 覆蓋與點擊跳 3D。
  2. **2D 基礎曼陀羅**（`BasicMandala2D.tsx`）：純 SVG 向量四圈結構（最外圈 64 卦象無外框 → 6 爻小色塊 → 閘門數字 → 12 星座 → 放射星體符號 → 中央可點擊 2D 人體圖）。
  3. **3D 終極曼陀羅元宇宙**（`UniverseScene.tsx`）：純 3D 向量十層圓盤 + 64 條 `1/64` 貫穿走廊 + 中庭躺平 3D 人體圖（`public/models/bodygraph.glb`）+ 36 條斜口貼牆中空通道管。

---

## 2. 技術棧與關鍵檔案地圖
- **核心套件**：`Vite 6` + `React 18` + `TypeScript` + `Three.js` + `@react-three/fiber` + `@react-three/drei` + `Zustand` + `leva`（僅 `DEV`）+ `swisseph-wasm`。
- **計算引擎 (`src/engine/`)**：
  - `ephemeris.ts`：封裝 `swisseph-wasm`（支援 `Chiron` 與 `Mean Lilith`），二分搜尋精確回推設計時刻（太陽退 88° 誤差 `0.000000°`）。
  - `hdCalculator.ts`：30 星體黃經轉 `Gate/Line/Color/Tone/Base/FixingState`、即時 `analyzeBodygraph`（視角 `0/1/2` 與星體開關）、四箭頭 `VariableArrow`（含 `base` 1–5）、192 組人生主題 `resolveIncarnationCross` 與中文術語對照 `TERM_MAP`。
  - `hdChart.ts` & `chartRecords.ts`：離線城市（`src/data/cities.ts`）與 IANA 時區，純 `localStorage` 存讀歷史紀錄（`src/data/chartRecords.json` 已排除於 `.gitignore`）。
- **資料層 (`src/data/`)**：
  - `mandalaData.ts`：64 閘門 Rave Mandala 序列（Gate 10/11 在 12 點鐘）、4 象限、8 八卦（乾卦對齊 1–11）、12 星座（天蠍／射手交界對齊 14／34）、16 神格、22 密碼子環（雙球短 bar 切線排列）、9 大中心與 36 條通道（對齊 `src/data/通道字典.md`）。
  - `fixings.ts` / `dictionary.json`（已由使用者校訂角色定位、薦骨人策略、黑月莉莉絲虛點等）/ `crossNames.json`。
  - `sceneConfig.json`：完整持久化所有 3D 尺寸／高度、大地圖預覽預設關閉（`showWorldMapPreview: false`）、待機電影參數、金探子飛行／衝刺速度（衝刺倍率 `3`）、雙面板字體尺寸、調參／調色盤資料夾排序（`studioFolderOrder` / `paletteFolderOrder`）、根部 6 管與 16/35 通道位移、九中心外牆延伸厚度、60 筆手動微調 `gateDigitOffsets` 與 26 項全站調色盤色碼。
- **狀態管理 (`src/store/`)**：
  - `useWorldStore.ts`：開機自動載入當下流日（意識側）、主題（預設 `light`）、`displayMode`、`stage`（`ENABLE_SUN_GUIDE = false`）、`ENABLE_INTERIOR_MODE = false`（已退版移除 TARDIS 室內）、`viewMode`、`variableDetailLevel`（`0..3`）、`planetToggles`、`activeCorridorIndex`、`corridorRadius`、`isIdleCinematic`。
  - `useSceneConfigStore.ts`：管理全場景參數、色碼、資料夾排序、`savedConfig`（每次寫回 JSON 同步更新供精準還原）與 `gateDigitOffsets`；DEV 模式透過 `vite.config.ts` 的 `POST /__save-scene-config` 寫回 `sceneConfig.json`。
- **3D 場景 (`src/world/`)**：
  - `UniverseScene.tsx`：Canvas（`logarithmicDepthBuffer: true`）、燈光、HDRI／星空、1.8 km 開放世界地圖地面預覽線與主場景掛載。
  - `MandalaRing3D.tsx`：**100% 純 3D 向量幾何底層**（已移除 2048px 像素貼圖：合併 `BufferGeometry` 繪製定義閘門底色、6 圈 384 爻頂點色小色塊、384 條細刻度、14 圈同心圓與 4/8/12/16/64 切塊主線），整體位於 `mandalaCenterZ = worldMapRadius - 110`（10/11 閘門朝向 `-Z` 世界樹）；純向量 `VectorEarthSymbol`、鏡頭跟隨 MSDF `<Text>`（星體符號／外環閘門數字／外環立體中心英文標籤 `Mind` / `Emotion` 等）、立體卦象／三圈放射 DNA 鹼基／雙球密碼子環。
  - `BodyGraph3D.tsx`：`SplineAtriumBodyGraph`（載入 `public/models/bodygraph.glb`，定義中心獨立採用 `colorBodyGraphCenterDefined`、無定義純白、九中心統一水平外牆延伸厚度 `centerWallOutset`、隱藏原閘門方塊改於中心頂面放平面正擺黑體數字並套用 `gateDigitOffsets`）；36 條 `ChannelConduit`（已移除藍色導光環，以 `Raycaster` 求外牆法線並由 `buildMiterTubeGeometry` 切出 100% 貼合外牆的斜口，含 34/10 匯流終點貼合 57-20 的斜口、根部 6 管與 16/35 位移）與 `VariableArrows3D`（2D 書法貝茲擠出＋Times 字形置中 Ajna 兩側）。
  - `PhysiologyCorridors3D.tsx`：1/64 閘門走廊極座標結構與側牆點擊切換鄰近閘門。
  - `CameraRig.tsx` & `PlayerAvatar.tsx`：OrbitControls（`maxDistance: 360`）+ 優先權接管（待機電影水平垂直混搭運鏡 → 編輯自由鏡頭 → 走廊極座標 → 鳥瞰自由探索），含金探子離地 2m 陰影、鳥瞰按鈕記憶座標平滑還原與 `getCameraPlanarBasis` 全視角統一 `WASD` 畫面方向。
- **UI 與調參 (`src/components/`)**：
  - `HudOverlay.tsx` / `ChartResultPanel.tsx` / `InfoModal.tsx`：極簡頂部（僅保留去編號 `鳥瞰入口` / `鳥瞰自由探索` 與右上 `📊` 跑圖結果鈕；深色模式與座標卡暫隱），右側跑圖抽屜支援 `--chart-panel-zoom` 字體等比縮放。
  - `SceneStudioPanel.tsx`：左上角固定 2D 平面 SVG 齒輪按鈕（全環境顯示），點擊展開收納：品牌標題、`🧭 檢視模式`、DEV 專屬 `🎛️ 場景調參 Studio`（釘選頂部尺規／存檔重設列、手風琴資料夾互斥展開、長按 260ms 拖曳自訂排序並寫回 JSON、滑鼠懸停滾輪微調＋`Shift×5`、`Shift + R` 尺規顯示尺寸與世界座標）與 `🎨 全站調色盤`、以及操作提示。
  - `IdleCinematicOverlay.tsx`：3D 閒置自動觸發（預設 180s，調參可改 10–600s；快捷鍵 **`Shift + C`** 立即預覽）GTA 風格 16:9 四周暗色電影邊框與 HUD 平滑淡出，任意操作立即恢復。

---

## 3. 協作規則與使用者偏好（務必嚴格遵守）
- **Git & Log 規範（見 `AGENTS.md`）**：
  1. 每次專案檔案變動後必檢 `git status`（排除 `.env` 或無關暫存檔），以**正體中文 + Conventional Commits** 提交，並**立即 `git push` 至 `origin main`**。
  2. 除非使用者明確說「不用 log」，每則指令與操作重點必須**倒序寫入** `D:\Victor's brain\Metaverse\hd-metaverse-log.md`，timetag 與標題加橘色螢光筆 `==🟠[[YYYY-MM-DD (星期X)]] HH:mm｜...==`（標題不使用反引號，保留最上方 frontmatter）。
  3. 創作者友善規則：指令中有新增／移除任何視覺或空間物件時，自動同步增刪調參面板對應參數並記錄於 log。
- **程式碼與內容紅線**：
  - 絕不覆蓋使用者手動調整的數值、`public/models/bodygraph.glb`、`AGENTS.md`、`src/data/dictionary.json`、`src/data/通道字典.md` 或 `sceneConfig.json` 參數；修改任何檔案前先 `read_file`。
  - 禁止主動建立 `README.md`；禁止使用新細明體（PMingLiU）；禁止使用任何 PROC 相關服務或工具。
  - 全介面與回覆皆使用**正體中文（zh-TW）**，預設幣別 NTD、次要 USD；回覆精簡、直接給結果與實作細節。
- **Windows PowerShell 5.1 注意**：串接指令不可用 `&&`，請用 `; if ($LASTEXITCODE -eq 0) { ... }`。

---

## 4. 常用指令
```powershell
npm run dev      # 啟動本機預覽（http://localhost:5178/）+ 左上齒輪調參與調色盤
npm run verify   # 驗證 64 閘門資料完整性 + swisseph-wasm 30 星體回歸測試
npm run build    # TypeScript 嚴格檢查 + Vite 正式建置
```

---

## 5. 下一階段待辦（開新對話建議優先順序）
1. **商用星曆引擎去 GPL 化（`swisseph-wasm` 替代方案）**：以 NASA JPL 公有領域 `de442.bsp` / `de442s.bsp`（算 13 天體至 Gate/Line/Color/Tone/Base）＋ 建置期依 JPL SSD Fair Use Policy 單次抓取的靜態凱龍星插值表取代 GPL-3.0 的 `swisseph-wasm`，達成零授權費商用與零執行期外部 API 請求（對照基準：`gethumandesign.com` 已驗證 DE421 可行）。
2. **終極曼陀羅十層分層控制**（`人類設計宇宙整理.md` L18）：於側欄實作各層顯隱開關與自訂排序（卦象、象限、數字、中心塊狀體、神格、星座、八卦、密碼子環、生理對應），順手附「市面常見教學範圍」冰山占比一鍵預設。
3. **雙曼陀羅 hover 星體相位線**：平時隱藏，滑鼠 hover / 點擊星體時即時顯示該星體相關占星相位線。
4. **巨觀人體圖輕量中心體驗 & 地下城入口預留**（對齊 `元宇宙微觀巨觀切分構想 261202.md`）：第一階段實作飛進半透明中心看 3 顆水晶＋專屬環境音效、地板預留帶把手金屬板地下城傳送入口（第二階段才開發獨立微觀 RPG 地下城課程與 Pass 通行證）。
5. **RPG 玩家數值面板（金探子置中 × Westworld 放射雷達圖 HUD） & Landing 升維體驗**：熱鍵 `I` 或金黃 `i` 鈕展開放射矩陣；3D 星空地球時間軸選出生資料與重啟 `ENABLE_SUN_GUIDE`。
