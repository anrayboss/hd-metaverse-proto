import { create } from 'zustand';
import {
  BirthInput,
  calculateChart,
  calculateFullChartAsync,
  ChartData,
  chartDataToRecordEntry,
  recordEntryToChartData,
} from '../engine/hdChart';
import {
  analyzeBodygraph,
  PlanetToggles,
  ViewMode,
} from '../engine/hdCalculator';
import {
  ChartRecordEntry,
  loadChartRecords,
  upsertChartRecord,
} from '../engine/chartRecords';
import { CenterId, GateInfo, MANDALA_GATES } from '../data/mandalaData';
import { CITY_OPTIONS, DEFAULT_CITY } from '../data/cities';

export type ThemeMode = 'light' | 'dark';

export type DisplayMode = 'bodygraph-2d' | 'mandala-2d' | 'universe-3d';

/** 四箭頭數值顯示層級：0 = 隱藏、1 = 純箭頭、2 = 箭頭+CT、3 = 箭頭+CTB */
export type VariableDetailLevel = 0 | 1 | 2 | 3;

/** 日後製作完整新手導覽（紅太陽進 → 走廊 → 人體圖 → 黑太陽出）時改為 true */
export const ENABLE_SUN_GUIDE = false;

/** 巨觀人體圖九中心與 36 通道物理空間模式 */
export const ENABLE_INTERIOR_MODE = true;

/** 目前先停用 3D 曼陀羅外環點擊直接進走廊（避免操作鏡頭時誤按）；日後要開改為 true */
export const ENABLE_MANDALA_RING_CLICK = false;

/** 待機電影模式觸發門檻（3 分鐘無操作） */
export const IDLE_CINEMATIC_TIMEOUT_MS = 3 * 60 * 1000;

export type JourneyStage =
  | 'intro'
  | 'red-sun'
  | 'corridor'
  | 'bodygraph'
  | 'black-sun'
  | 'free-roam';

export type CorridorDirection = 'in' | 'out';

export type AvatarStyle = 'neutrino-orb' | 'crystal-sprite';

export interface AvatarConfig {
  style: AvatarStyle;
  primaryColor: string;
  accentColor: string;
  scale: number;
}

export interface ChannelCardItem {
  channelId: string;
  name: string;
  description?: string;
  gates: [number, number];
}

export type SelectedEntity =
  | { type: 'gate'; gate: GateInfo }
  | { type: 'center'; centerId: CenterId; worldPos?: [number, number, number] }
  | {
      type: 'channel';
      channelId: string;
      name: string;
      description?: string;
      gates: [number, number];
      start: [number, number, number];
      end: [number, number, number];
      /** 若為整合迴路閘門延伸段（10/20/34/57），一次列出相關的 3 張通道卡片 */
      cards?: ChannelCardItem[];
      sourceGate?: number;
    }
  | null;

export type InteriorSpace =
  | {
      type: 'free';
      fromGate?: number;
    }
  | {
      type: 'center';
      centerId: CenterId;
      position: [number, number, number];
      /** true = 點擊 UI 捷徑傳送進入；false = 從中心正上方飛入（保留當前位置無縫銜接） */
      teleport?: boolean;
    }
  | {
      type: 'channel';
      channelId: string;
      name: string;
      start: [number, number, number];
      end: [number, number, number];
      progress: number;
    }
  | null;

interface WorldState {
  theme: ThemeMode;
  displayMode: DisplayMode;
  stage: JourneyStage;
  chart: ChartData;
  viewMode: ViewMode;
  variableDetailLevel: VariableDetailLevel;
  planetToggles: PlanetToggles;
  isCalculatingChart: boolean;
  chartError: string | null;
  lastSavedToDisk: boolean;
  chartRecords: ChartRecordEntry[];
  showChartDrawer: boolean;
  selected: SelectedEntity;
  interiorSpace: InteriorSpace;
  avatarConfig: AvatarConfig;
  cameraFocusTarget: [number, number, number] | null;
  freeRoamResetTick: number;
  isIdleCinematic: boolean;
  showReceiptModal: boolean;
  // 1/64 完整閘門走廊極座標狀態（R ∈ [23, 87]）
  activeCorridorIndex: number;
  corridorRadius: number;
  corridorDirection: CorridorDirection;
  toggleTheme: () => void;
  setDisplayMode: (mode: DisplayMode) => void;
  stepDisplayMode: (delta: -1 | 1) => void;
  setStage: (stage: JourneyStage) => void;
  nextStage: () => void;
  prevStage: () => void;
  updateBirthData: (birthDate: string, birthTime: string) => void;
  generateFullChart: (input: BirthInput, saveRecord?: boolean) => Promise<ChartData | null>;
  loadSavedRecord: (recordId: string) => void;
  setViewMode: (mode: ViewMode) => void;
  setVariableDetailLevel: (level: VariableDetailLevel) => void;
  stepVariableDetailLevel: (delta: -1 | 1) => void;
  togglePlanet: (key: keyof PlanetToggles) => void;
  setShowChartDrawer: (open: boolean) => void;
  enterCorridorByGate: (gateNumber: number, dir?: CorridorDirection, startRadius?: number) => void;
  switchAdjacentCorridor: (dir: -1 | 1) => void;
  setCorridorRadius: (r: number) => void;
  toggleCorridorDirection: () => void;
  selectGate: (gate: GateInfo, focusPos?: [number, number, number]) => void;
  selectCenter: (centerId: CenterId, focusPos?: [number, number, number]) => void;
  selectChannel: (
    channelId: string,
    name: string,
    description: string,
    gates: [number, number],
    start: [number, number, number],
    end: [number, number, number],
    cards?: ChannelCardItem[],
    sourceGate?: number
  ) => void;
  enterBodyGraphInteriorAuto: (fromGate?: number) => void;
  enterCenterInterior: (
    centerId: CenterId,
    position: [number, number, number],
    teleport?: boolean
  ) => void;
  syncInteriorLocation: (
    loc:
      | { type: 'center'; centerId: CenterId; position: [number, number, number] }
      | { type: 'channel'; channelId: string; name: string }
  ) => void;
  enterChannelInterior: (
    channelId: string,
    name: string,
    start: [number, number, number],
    end: [number, number, number]
  ) => void;
  setChannelInteriorProgress: (progress: number) => void;
  exitInteriorSpace: () => void;
  setAvatarConfig: (partial: Partial<AvatarConfig>) => void;
  setIdleCinematic: (active: boolean) => void;
  clearSelection: () => void;
  setShowReceiptModal: (open: boolean) => void;
}

const DISPLAY_MODE_ORDER: DisplayMode[] = ['bodygraph-2d', 'mandala-2d', 'universe-3d'];

const STAGE_ORDER: JourneyStage[] = [
  'intro',
  'red-sun',
  'corridor',
  'bodygraph',
  'black-sun',
  'free-roam',
];

const DEFAULT_TOGGLES: PlanetToggles = {
  nodes: true,
  chiron: false,
  lilith: false,
  angles: false,
};

function getCurrentTransitInput(): { input: BirthInput; tzOffsetHours: number } {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const birthDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const birthTime = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const tzOffsetHours = -now.getTimezoneOffset() / 60;
  let browserTz = DEFAULT_CITY.timezone;
  try {
    browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_CITY.timezone;
  } catch {
    browserTz = DEFAULT_CITY.timezone;
  }
  const matchedCity = CITY_OPTIONS.find((c) => c.timezone === browserTz) || DEFAULT_CITY;
  return {
    input: {
      name: '當下流日',
      birthDate,
      birthTime,
      locationLabel: matchedCity.label,
      timezone: browserTz,
      lat: matchedCity.lat,
      lng: matchedCity.lng,
    },
    tzOffsetHours,
  };
}

const initialRecords = loadChartRecords();
const initialTransit = getCurrentTransitInput();
const initialChart: ChartData = calculateChart(
  initialTransit.input.birthDate,
  initialTransit.input.birthTime,
  initialTransit.tzOffsetHours,
  '當下流日'
);

function recomputeDerivedOnChart(
  chart: ChartData,
  viewMode: ViewMode,
  toggles: PlanetToggles
): ChartData {
  if (!chart.design || !chart.personality) return chart;
  const derived = analyzeBodygraph(chart.design, chart.personality, viewMode, toggles);
  return {
    ...chart,
    derived,
    definedCenters: derived.definedCenters,
    activeGates: derived.activeGates,
  };
}

export const useWorldStore = create<WorldState>((set, get) => ({
  theme: 'light',
  displayMode: 'universe-3d',
  stage: 'intro',
  chart: initialChart,
  viewMode: 2,
  variableDetailLevel: 3,
  planetToggles: DEFAULT_TOGGLES,
  isCalculatingChart: false,
  chartError: null,
  lastSavedToDisk: false,
  chartRecords: initialRecords,
  showChartDrawer: false,
  selected: null,
  interiorSpace: null,
  avatarConfig: {
    style: 'neutrino-orb',
    primaryColor: '#f5c542',
    accentColor: '#fef08a',
    scale: 1,
  },
  cameraFocusTarget: null,
  freeRoamResetTick: 0,
  isIdleCinematic: false,
  showReceiptModal: false,
  activeCorridorIndex: initialChart.redSun.gateInfo.wheelIndex,
  corridorRadius: 85,
  corridorDirection: 'in',

  toggleTheme: () => set((s) => ({ theme: s.theme === 'light' ? 'dark' : 'light' })),

  setDisplayMode: (displayMode) =>
    set((s) => ({
      displayMode,
      isIdleCinematic: displayMode === 'universe-3d' ? s.isIdleCinematic : false,
      showChartDrawer: displayMode === 'universe-3d' ? s.showChartDrawer : true,
    })),

  stepDisplayMode: (delta) => {
    const cur = get().displayMode;
    const idx = DISPLAY_MODE_ORDER.indexOf(cur);
    const nextIdx = Math.max(0, Math.min(DISPLAY_MODE_ORDER.length - 1, idx + delta));
    if (nextIdx !== idx) {
      get().setDisplayMode(DISPLAY_MODE_ORDER[nextIdx]);
    }
  },

  setStage: (stage) => {
    const { chart } = get();
    if (stage === 'corridor') {
      set({
        stage,
        activeCorridorIndex: chart.redSun.gateInfo.wheelIndex,
        corridorRadius: 85,
        corridorDirection: 'in',
        selected: { type: 'gate', gate: chart.redSun.gateInfo },
        interiorSpace: null,
        cameraFocusTarget: null,
      });
      return;
    }
    if (stage === 'black-sun') {
      set({
        stage,
        activeCorridorIndex: chart.blackSun.gateInfo.wheelIndex,
        corridorRadius: 25,
        corridorDirection: 'out',
        selected: { type: 'gate', gate: chart.blackSun.gateInfo },
        interiorSpace: null,
        cameraFocusTarget: null,
      });
      return;
    }
    if (stage === 'free-roam') {
      set((s) => ({
        stage,
        interiorSpace: null,
        cameraFocusTarget: null,
        freeRoamResetTick: s.freeRoamResetTick + 1,
      }));
      return;
    }
    set({ stage, interiorSpace: null, cameraFocusTarget: null });
  },

  nextStage: () => {
    const idx = STAGE_ORDER.indexOf(get().stage);
    if (idx < STAGE_ORDER.length - 1) {
      get().setStage(STAGE_ORDER[idx + 1]);
    }
  },

  prevStage: () => {
    const idx = STAGE_ORDER.indexOf(get().stage);
    if (idx > 0) {
      get().setStage(STAGE_ORDER[idx - 1]);
    }
  },

  updateBirthData: (birthDate, birthTime) => {
    const chart = calculateChart(birthDate, birthTime, 8);
    set({
      chart,
      activeCorridorIndex: chart.redSun.gateInfo.wheelIndex,
    });
  },

  generateFullChart: async (input, saveRecord = true) => {
    const targetViewMode: ViewMode = saveRecord ? 1 : get().viewMode;
    const { planetToggles } = get();
    set({ isCalculatingChart: true, chartError: null });
    try {
      const fullChart = await calculateFullChartAsync(input, targetViewMode, planetToggles);
      let nextRecords = get().chartRecords;
      let savedToDisk = false;

      if (saveRecord) {
        const entry = chartDataToRecordEntry(fullChart);
        const saved = await upsertChartRecord(entry);
        nextRecords = saved.records;
        savedToDisk = saved.savedToDisk;
      }

      set({
        chart: fullChart,
        viewMode: targetViewMode,
        activeCorridorIndex: fullChart.redSun.gateInfo.wheelIndex,
        isCalculatingChart: false,
        chartRecords: nextRecords,
        lastSavedToDisk: savedToDisk,
        showChartDrawer: true,
      });
      return fullChart;
    } catch (err) {
      set({
        isCalculatingChart: false,
        chartError: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  },

  loadSavedRecord: (recordId) => {
    const { chartRecords, planetToggles } = get();
    const found = chartRecords.find((r) => r.id === recordId);
    if (!found) return;
    const restored = recordEntryToChartData(found, 1, planetToggles);
    set({
      chart: restored,
      viewMode: 1,
      activeCorridorIndex: restored.redSun.gateInfo.wheelIndex,
      showChartDrawer: true,
    });
  },

  setViewMode: (mode) => {
    const { chart, planetToggles } = get();
    const updated = recomputeDerivedOnChart(chart, mode, planetToggles);
    set({ viewMode: mode, chart: updated });
  },

  setVariableDetailLevel: (level) => set({ variableDetailLevel: level }),

  stepVariableDetailLevel: (delta) =>
    set((s) => ({
      variableDetailLevel: Math.max(0, Math.min(3, s.variableDetailLevel + delta)) as VariableDetailLevel,
    })),

  togglePlanet: (key) => {
    const { chart, viewMode, planetToggles } = get();
    const nextToggles: PlanetToggles = {
      ...planetToggles,
      [key]: !planetToggles[key],
    };
    const updated = recomputeDerivedOnChart(chart, viewMode, nextToggles);
    set({ planetToggles: nextToggles, chart: updated });
  },

  setShowChartDrawer: (open) => set({ showChartDrawer: open }),

  enterCorridorByGate: (gateNumber, dir = 'in', startRadius) => {
    const idx = MANDALA_GATES.findIndex((g) => g.gate === gateNumber);
    if (idx < 0) return;
    const radius = startRadius ?? (dir === 'in' ? 85 : 25);
    set({
      stage: dir === 'in' ? 'corridor' : 'black-sun',
      activeCorridorIndex: idx,
      corridorRadius: radius,
      corridorDirection: dir,
      interiorSpace: null,
      selected: { type: 'gate', gate: MANDALA_GATES[idx] },
      cameraFocusTarget: null,
    });
  },

  switchAdjacentCorridor: (dir) => {
    const nextIdx = (get().activeCorridorIndex + dir + 64) % 64;
    set({
      activeCorridorIndex: nextIdx,
      selected: { type: 'gate', gate: MANDALA_GATES[nextIdx] },
    });
  },

  setCorridorRadius: (r) =>
    set({
      corridorRadius: Math.max(23, Math.min(91, r)),
    }),

  toggleCorridorDirection: () =>
    set((s) => ({
      corridorDirection: s.corridorDirection === 'in' ? 'out' : 'in',
    })),

  selectGate: (gate, focusPos) =>
    set({
      selected: { type: 'gate', gate },
      cameraFocusTarget: focusPos ?? null,
    }),

  selectCenter: (centerId, focusPos) =>
    set({
      selected: { type: 'center', centerId, worldPos: focusPos },
      cameraFocusTarget: focusPos ?? null,
    }),

  selectChannel: (channelId, name, description, gates, start, end, cards, sourceGate) =>
    set({
      selected: {
        type: 'channel',
        channelId,
        name,
        description,
        gates,
        start,
        end,
        cards,
        sourceGate,
      },
      cameraFocusTarget: [
        (start[0] + end[0]) / 2,
        (start[1] + end[1]) / 2,
        (start[2] + end[2]) / 2,
      ],
    }),

  enterBodyGraphInteriorAuto: (fromGate) => {
    if (!ENABLE_INTERIOR_MODE) return;
    set({
      stage: 'free-roam',
      interiorSpace: { type: 'free', fromGate },
      selected: null,
      cameraFocusTarget: null,
    });
  },

  enterCenterInterior: (centerId, position, teleport = true) => {
    if (!ENABLE_INTERIOR_MODE) return;
    set({
      stage: 'free-roam',
      interiorSpace: { type: 'center', centerId, position, teleport },
      // 進入人體圖內部空間後不顯示預覽檢視卡
      selected: null,
      cameraFocusTarget: null,
    });
  },

  syncInteriorLocation: (loc) =>
    set((s) => {
      if (!s.interiorSpace) return s;
      if (loc.type === 'center') {
        if (s.interiorSpace.type === 'center' && s.interiorSpace.centerId === loc.centerId) {
          return s;
        }
        return {
          interiorSpace: {
            type: 'center',
            centerId: loc.centerId,
            position: loc.position,
            teleport: false,
          },
        };
      }
      if (s.interiorSpace.type === 'channel' && s.interiorSpace.channelId === loc.channelId) {
        return s;
      }
      return {
        interiorSpace: {
          type: 'channel',
          channelId: loc.channelId,
          name: loc.name,
          start: [0, 0, 0],
          end: [0, 0, 0],
          progress: 0.5,
        },
      };
    }),

  enterChannelInterior: (channelId, name, start, end) => {
    if (!ENABLE_INTERIOR_MODE) return;
    set({
      stage: 'free-roam',
      interiorSpace: { type: 'channel', channelId, name, start, end, progress: 0.15 },
      // 進入人體圖內部空間後不顯示預覽檢視卡
      selected: null,
      cameraFocusTarget: null,
    });
  },

  setChannelInteriorProgress: (progress) =>
    set((s) =>
      s.interiorSpace?.type === 'channel'
        ? {
            interiorSpace: {
              ...s.interiorSpace,
              progress: Math.max(0.02, Math.min(0.98, progress)),
            },
          }
        : s
    ),

  exitInteriorSpace: () => set({ interiorSpace: null, stage: 'free-roam' }),

  setAvatarConfig: (partial) =>
    set((s) => ({
      avatarConfig: { ...s.avatarConfig, ...partial },
    })),

  setIdleCinematic: (active) =>
    set((s) => (s.isIdleCinematic === active ? s : { isIdleCinematic: active })),

  clearSelection: () => set({ selected: null, cameraFocusTarget: null }),

  setShowReceiptModal: (open) => set({ showReceiptModal: open }),
}));

// 進入系統即自動讀取當下時間，套用瑞士星曆表計算並顯示當下流日（僅意識側）
if (typeof window !== 'undefined') {
  void useWorldStore
    .getState()
    .generateFullChart(initialTransit.input, false)
    .then(() => {
      // 首次背景載入完成不自動彈開抽屜，保留乾淨的入口鳥瞰畫面
      useWorldStore.setState({ showChartDrawer: false });
    });
}
