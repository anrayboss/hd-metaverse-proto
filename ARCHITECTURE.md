# 專案架構圖（hd-metaverse-proto）

> 本文件由專案根目錄維護，反映 `hd-metaverse-proto` 當下的實際模組分層與資料流。依據 [AGENTS.md](./AGENTS.md) 規範，**凡專案架構發生變動（新增／移除／重構模組、資料流、Store、Engine 或外部服務）皆須同步更新本檔**。

## 技術棧總覽

- **建置與框架**：Vite 6 + React 18 + TypeScript 5
- **3D 渲染引擎**：Three.js (`0.170`) + React Three Fiber (`@react-three/fiber`) + `@react-three/drei`
- **狀態管理與調參**：Zustand 5 + Leva (`SceneStudioPanel`) + `r3f-perf`（開發者 server 專屬效能監控）
- **執行環境切分**：開發者 server（`npm run dev` / `dev:dev`，`:5178`）與玩家 server（`npm run dev:player`，`:5179` / `npm run build`）透過 `src/utils/appMode.ts` 隔離開發工具
- **星曆與人類設計計算**：純 TypeScript NASA JPL DE442s（1900–2100 精簡二進位 Chebyshev 表）＋ NASA JPL Horizons 凱龍靜態表（US Gov Public Domain，零 GPL、零 WASM、零外部 API 呼叫），於瀏覽器端自動透過專屬 Web Worker（`ephemeris.worker.ts`）非同步計算並支援通用 `findTimeWhen()` 時間反推與單點流日查詢
- **資料與驗證**：靜態 JSON/TS 字典 + `npm run verify`（`scripts/verify-data.mjs`、`scripts/verify-chart.mjs`）

---

## 1. 系統分層架構圖

```mermaid
flowchart TB
    subgraph Entry["入口層 (Entry)"]
        HTML["index.html"] --> MAIN["src/main.tsx"] --> APP["src/App.tsx"]
    end

    subgraph UI["2D 介面與調參層 (src/components/)"]
        FLAT["FlatChartStage.tsx<br/>2D 視圖容器"]
        BG2D["BodyGraph2DSvg.tsx<br/>2D 人體圖"]
        BM2D["BasicMandala2D.tsx<br/>2D 基礎曼陀羅"]
        RES["ChartResultPanel.tsx<br/>右上人形玩家面板（檔案頭像/切換/Ra標籤/閘門列表）"]
        HUD["HudOverlay.tsx<br/>3D HUD / 出生輸入＋暱稱搜尋 / 空間傳送"]
        EYE["PlayerEyeMenu.tsx<br/>左上眼睛互斥選單（檢視分層＋01→10冰山滾軸＋前端調色盤）"]
        FLATICE["IcebergFlat2DView.tsx<br/>01 市面人類圖＆02 Zen HD 2D 平面人體圖視圖"]
        MODAL["InfoModal.tsx<br/>閘門與通道卡片"]
        IDLE["IdleCinematicOverlay.tsx<br/>待機電影模式"]
        STUDIO["SceneStudioPanel.tsx<br/>Leva 創作者即時調參"]
        DEVHUD["DevPerfHud.tsx<br/>開發者 FPS/DC/Tris/FoV/座標 HUD"]
        FLAT --> BG2D
        FLAT --> BM2D
        FLAT --> RES
    end

    subgraph World["3D 元宇宙場景層 (src/world/)"]
        UNI["UniverseScene.tsx<br/>R3F 總場景與燈光"]
        MANDALA["MandalaRing3D.tsx<br/>3D 終極曼陀羅 03→10 獨立層動態排列＋Zen HD 側標"]
        MBATCH["MandalaBatchedLayers.tsx<br/>Instanced/合併幾何（64卦/64數/192鹼基/64密碼子，8 DC）"]
        BG3D["BodyGraph3D.tsx<br/>3D 巨觀九中心與 36 通道"]
        PHYS["bodyGraphPhysics.ts<br/>凸包牆面碰撞與 10-20-34-57 管線"]
        CORR["PhysiologyCorridors3D.tsx<br/>64 閘門生理走廊"]
        AVATAR["PlayerAvatar.tsx<br/>金探子玩家角色"]
        AVSTATE["avatarState.ts<br/>角色位置共享狀態"]
        CAM["CameraRig.tsx<br/>鏡頭控制與鍵盤/觸控移動"]
        NEU["NeutrinoField.tsx<br/>微中子粒子場"]
        MAP["WorldMapPreview3D.tsx<br/>世界地圖預覽"]
        ZONES["worldZones.ts<br/>壹-6 開放世界版塊 ZoneId 與區域座標單一來源"]
        RULER["RulerOverlay.tsx<br/>Shift+R 3D 尺規"]
        PERF["DevPerfMonitor.tsx<br/>r3f-perf / 鏡頭版塊判定與 3D 指標採樣"]

        UNI --> MANDALA
        MANDALA --> MBATCH
        UNI --> BG3D
        UNI --> CORR
        UNI --> AVATAR
        UNI --> CAM
        UNI --> NEU
        UNI --> MAP
        MAP --> ZONES
        PERF --> ZONES
        UNI --> RULER
        UNI --> PERF
        BG3D <--> PHYS
        AVATAR <--> AVSTATE
        CAM <--> AVSTATE
        CAM <--> PHYS
    end

    subgraph Store["狀態管理層 (src/store/)"]
        CHARTS["useChartsStore.ts<br/>主圖 / N 層疊加 / 紀錄存讀"]
        VIEWS["useViewStore.ts<br/>主題 / 2D-3D 視圖 / 視角與星體開關"]
        STAGES["useStageStore.ts<br/>3D 階段 / 物理空間 / 走廊 / 選取"]
        SEL["chartSelectors.ts<br/>useDisplayDerived / Canonical 分離 Memo Selector"]
        WSTORE["useWorldStore.ts<br/>薄相容外觀層（橋接三支獨立 Store）"]
        CSTORE["useSceneConfigStore.ts<br/>視覺、排版與巨觀物理參數"]
        CHARTS --> SEL
        VIEWS --> SEL
        CHARTS --> WSTORE
        VIEWS --> WSTORE
        STAGES --> WSTORE
    end

    subgraph Engine["計算與存取引擎 (src/engine/)"]
        JPLEPH["jplEphemeris.ts<br/>NASA JPL DE442s + 凱龍插值 + Placidus 12宮 + findTimeWhen"]
        EPHCORE["ephemerisCore.ts<br/>30 星體 / 單點流日 / 88° 反推核心"]
        EPHW["ephemeris.worker.ts<br/>專屬 Web Worker（離主執行緒計算）"]
        EPH["ephemeris.ts<br/>Worker RPC 外觀層（無 Worker 自動退回直算）"]
        CALC["hdCalculator.ts<br/>閘門 / 爻色調基 / 中心通道 / 類型權威"]
        LAYERS["chartLayers.ts<br/>N 層 ActivationLayer[] / gateHits / Canonical vs Display"]
        CHART["hdChart.ts<br/>本命圖與當下流日組裝"]
        REC["chartRecords.ts<br/>localStorage 檔案存讀"]
        JPLEPH --> EPHCORE --> EPHW --> EPH --> CALC --> LAYERS --> CHART
    end

    subgraph Data["靜態資料與資源 (src/data/ & public/)"]
        MDATA["mandalaData.ts / fixings.ts<br/>64 卦序與爻線修正"]
        CITIES["cities.ts<br/>離線城市經緯度與時區"]
        DICT["dictionary.json / crossNames.json / 通道字典.md"]
        SCFG["sceneConfig.json<br/>預設場景參數"]
        EPHEMBIN["public/ephemeris/<br/>de442s-1900-2100.bin / chiron-1900-2100.bin"]
        ASSETS["public/models/bodygraph.glb<br/>public/assets/body-graph.svg"]
    end

    subgraph Verify["建置與自動化驗證 (scripts/)"]
        BEPH["build-ephemeris.mjs<br/>NASA JPL 裁切建置腳本"]
        VDATA["verify-data.mjs"]
        VCHART["verify-chart.mjs"]
    end

    APP --> UI
    APP --> World
    UI <--> WSTORE
    World <--> WSTORE
    STUDIO <--> CSTORE
    World --> CSTORE
    CSTORE <--> SCFG
    WSTORE --> CHART
    WSTORE <--> REC
    CALC --> MDATA
    CALC --> DICT
    CHART --> CITIES
    EPH --> EPHEMBIN
    BG3D --> ASSETS
    BG2D --> ASSETS
    Verify -.-> Engine
    Verify -.-> Data
```

---

## 2. 純文字架構圖（ASCII / 純文字檢視用）

```text
+-----------------------------------------------------------------------------------+
|                                   ENTRY 入口層                                     |
|                    index.html  -->  src/main.tsx  -->  src/App.tsx                |
+-----------------------------------------+-----------------------------------------+
                                          |
                 +------------------------+------------------------+
                 v                                                 v
+----------------------------------------+   +--------------------------------------+
|       2D UI 與調參層 src/components/   |   |      3D 元宇宙場景層 src/world/       |
|  - FlatChartStage.tsx                  |   |  - UniverseScene.tsx (R3F 總場景)     |
|    ├─ BodyGraph2DSvg.tsx (2D 人體圖)   |   |    ├─ MandalaRing3D.tsx (10層曼陀羅)  |
|    ├─ BasicMandala2D.tsx (2D 曼陀羅)   |   |    ├─ BodyGraph3D.tsx (巨觀9中心/36道)|
|    └─ ChartResultPanel.tsx (結果清單)  |   |    │   └─ bodyGraphPhysics.ts (碰撞)  |
|  - HudOverlay.tsx (3D HUD / 空間傳送)  |   |    ├─ PhysiologyCorridors3D.tsx (64廊)|
|  - InfoModal.tsx (閘門/通道卡片)       |   |    ├─ PlayerAvatar.tsx + avatarState  |
|  - IdleCinematicOverlay.tsx (待機電影) |   |    ├─ CameraRig.tsx (鏡頭/移動/碰撞)  |
|  - SceneStudioPanel.tsx (Leva 調參)    |   |    ├─ NeutrinoField.tsx (微中子場)    |
|  - DevPerfHud.tsx (DEV 效能/座標 HUD)  |   |    ├─ WorldMapPreview3D.tsx (地圖預覽)|
+-------------------+--------------------+   |    ├─ RulerOverlay.tsx (Shift+R 尺規) |
                    |                        |    └─ DevPerfMonitor.tsx (r3f-perf)   |
                    |                        +-------------------+------------------+
                    |                                            |
                    +---------------------+----------------------+
                                          v
+-----------------------------------------------------------------------------------+
|                              STATE 狀態管理層 src/store/                           |
|  [useChartsStore.ts] 主圖 / N 層疊加 overlayLayers / 紀錄存讀                      |
|  [useViewStore.ts] 主題 / 視圖模式 / 意識無意識視角 / 星體開關 / 抽屜              |
|  [useStageStore.ts] 3D 階段 / 物理空間 / 走廊 / 選取 / 角色外觀                    |
|  [chartSelectors.ts] useDisplayDerived / Canonical 分離 Memo Selector              |
|  [useWorldStore.ts] 薄相容橋接層  |  [useSceneConfigStore.ts] <==> Leva 調參面板   |
+------------------------+---------------------------------------+------------------+
                         |                                       |
                         v                                       v
+--------------------------------------------+   +----------------------------------+
|        ENGINE 計算與存取層 src/engine/     |   |    DATA & ASSETS 資料與資源層    |
|  - jplEphemeris.ts (DE442s/凱龍/12宮/求解) |   |  src/data/                       |
|  - ephemerisCore.ts + ephemeris.worker.ts  |   |  - mandalaData.ts / fixings.ts   |
|  - ephemeris.ts (Web Worker RPC 外觀層)    |   |  - cities.ts (離線城市時區)      |
|      ↓                                     |   |  - dictionary.json / 通道字典.md |
|  - hdCalculator.ts + chartLayers.ts        |-->|  - crossNames.json               |
|      ↓                                     |   |  - sceneConfig.json (預設參數)   |
|  - hdChart.ts (本命圖與當下流日組裝)       |   |  public/                         |
|  - chartRecords.ts (localStorage 檔案存讀) |   |  - ephemeris/de442s+chiron.bin   |
+---------------------+----------------------+   |  - models/bodygraph.glb          |
                      ^                          |  - models/bodygraph.glb          |
                      | (npm run verify)         |  - assets/body-graph.svg         |
          +-----------+-----------+              +----------------------------------+
          |   scripts/ 建置驗證層 |                               ^
          | - build-ephemeris.mjs | - - - - - - - - - - - - - - - +
          | - verify-data.mjs     |
          | - verify-chart.mjs    |
          +-----------------------+
```

---

## 3. 核心資料流與調參同步

```mermaid
flowchart LR
    INPUT["使用者出生輸入 / 開機當下流日 / 時間游標"] --> EPH["ephemeris.ts → ephemeris.worker.ts (NASA JPL DE442s)"]
    EPH --> CALC["hdCalculator.ts + hdChart.ts"]
    CALC --> WSTORE["useWorldStore"]
    WSTORE --> V2D["2D 視圖 (BodyGraph2DSvg / BasicMandala2D)"]
    WSTORE --> V3D["3D 場景 (MandalaRing3D / BodyGraph3D / Corridors)"]

    DEV["創作者操作 Leva 面板"] <--> STUDIO["SceneStudioPanel"]
    STUDIO <--> CSTORE["useSceneConfigStore"]
    CSTORE <--> JSON["sceneConfig.json"]
    CSTORE --> V3D
```

---

## 4. 目錄與模組職責速查

| 目錄 / 檔案 | 職責說明 |
| :--- | :--- |
| `src/App.tsx` | 應用外殼，統籌 2D（`FlatChartStage`）與 3D（`UniverseScene`）視圖切換、HUD、Modal 與 Leva 面板掛載 |
| `src/engine/` | 純前端 NASA JPL DE442s＋Horizons 凱龍星曆求值器與通用 `findTimeWhen()`（`jplEphemeris.ts`）、Web Worker 離線程算圖管線（`ephemerisCore.ts`、`ephemeris.worker.ts`、`ephemeris.ts`）、N 層 `ActivationLayer[]` 與 Canonical/Display 分析引擎（`chartLayers.ts`、`hdCalculator.ts`、`hdChart.ts`）與本機紀錄存取（`chartRecords.ts`） |
| `src/store/` | Zustand 狀態中心：拆分 `useChartsStore.ts`（星盤與疊加層）、`useViewStore.ts`（視圖與開關）、`useStageStore.ts`（3D 階段與空間），搭配 `chartSelectors.ts`（Memo Selector，衍生資料不存 Store）、`useWorldStore.ts`（相容橋接層）與 `useSceneConfigStore.ts`（對接 `sceneConfig.json`） |
| `src/utils/appMode.ts` | 切分開發者 server（`:5178`）與玩家 server（`:5179`）執行模式，並提供零重繪效能指標匯流排 |
| `src/world/` | Three.js / R3F 3D 場景：開放世界版塊區域座標單一來源（`worldZones.ts`、`WorldMapPreview3D.tsx`）、終極曼陀羅 03→10 獨立層動態由內向外排列與 8-DC 合併／Instanced 幾何層（`MandalaRing3D.tsx`、`MandalaBatchedLayers.tsx`）、巨觀九中心／36 通道物理空間（`bodyGraphPhysics.ts`）、64 閘門走廊、金探子角色、鏡頭控制器、微中子場、尺規與 `DevPerfMonitor`（`r3f-perf`＋即時版塊偵測） |
| `src/components/` | 2D 平面人體圖、基礎曼陀羅、01 市面人類圖＆02 Zen HD 2D 視圖（`IcebergFlat2DView.tsx`）、右上人形玩家面板（`ChartResultPanel.tsx`）、左上眼睛互斥選單含 01→10 冰山漢堡拖曳滾軸（`PlayerEyeMenu.tsx`）、3D HUD、閘門／通道資訊卡、電影待機覆蓋層、Leva 調參面板（與眼睛互斥）與 `DevPerfHud` |
| `src/data/` | 曼陀羅結構常數、離線城市時區、輪迴交叉名稱、術語與通道字典、預設場景參數 JSON |
| `public/` | NASA JPL 1900–2100 精簡星曆二進位檔（`ephemeris/de442s-1900-2100.bin`、`ephemeris/chiron-1900-2100.bin`）、3D 人體圖模型（`models/bodygraph.glb`）與 2D 向量底圖（`assets/body-graph.svg`） |
| `scripts/` | 星曆裁切建置腳本（`build-ephemeris.mjs`）與 CI / 本機驗證腳本（`npm run verify`），檢查字典完整性與星盤計算正確性 |
| `SPEC.md` / `HANDOFF.md` / `WORLD.md` | 專案規格書、跨對話交接文件與世界觀設計文件 |
| `AGENTS.md` | 專案協作規則（Git Commit/Push、開發日誌、創作者調參連動、商用授權檢查、架構圖自動同步） |
