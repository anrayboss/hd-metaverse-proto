/**
 * Backward-Compatible Facade over the Split Stores (`useChartsStore`, `useViewStore`, `useStageStore`).
 *
 * - Single source of truth lives in the three domain stores (`charts` / `view` / `stage`).
 * - `chart.derived` / `activeGates` / `definedCenters` exposed through this facade are
 *   computed via the memoized `selectDisplayDerived()` selector without mutating canonical data.
 * - New code should import `useChartsStore`, `useViewStore`, `useStageStore`, and
 *   `useDisplayDerived` directly.
 */
import { create } from 'zustand';
import type { BirthInput, ChartData } from '../engine/hdChart';
import type { PlanetToggles, ViewMode } from '../engine/hdCalculator';
import type { ChartRecordEntry } from '../engine/chartRecords';
import type { CenterId, GateInfo } from '../data/mandalaData';
import { initialTransit, useChartsStore } from './useChartsStore';
import {
  DisplayMode,
  ThemeMode,
  useViewStore,
  VariableDetailLevel,
} from './useViewStore';
import {
  AvatarConfig,
  AvatarStyle,
  ChannelCardItem,
  CorridorDirection,
  ENABLE_INTERIOR_MODE,
  ENABLE_MANDALA_RING_CLICK,
  ENABLE_SUN_GUIDE,
  IDLE_CINEMATIC_TIMEOUT_MS,
  InteriorSpace,
  JourneyStage,
  SelectedEntity,
  useStageStore,
} from './useStageStore';
import { selectDisplayDerived } from './chartSelectors';

export type {
  ThemeMode,
  DisplayMode,
  VariableDetailLevel,
  JourneyStage,
  CorridorDirection,
  AvatarStyle,
  AvatarConfig,
  ChannelCardItem,
  SelectedEntity,
  InteriorSpace,
};
export {
  ENABLE_SUN_GUIDE,
  ENABLE_INTERIOR_MODE,
  ENABLE_MANDALA_RING_CLICK,
  IDLE_CINEMATIC_TIMEOUT_MS,
};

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

function buildDisplayChartProjection(
  chart: ChartData,
  viewMode: ViewMode,
  planetToggles: PlanetToggles
): ChartData {
  const bundle = selectDisplayDerived(chart, viewMode, planetToggles);
  if (
    chart.derived === bundle.derived &&
    chart.activeGates === bundle.activeGates &&
    chart.definedCenters === bundle.definedCenters
  ) {
    return chart;
  }
  return {
    ...chart,
    derived: bundle.derived,
    activeGates: bundle.activeGates,
    definedCenters: bundle.definedCenters,
  };
}

function getSunGates() {
  const c = useChartsStore.getState().chart;
  return { redSunGate: c.redSun.gateInfo, blackSunGate: c.blackSun.gateInfo };
}

function snapshotFromSplitStores() {
  const c = useChartsStore.getState();
  const v = useViewStore.getState();
  const s = useStageStore.getState();
  return {
    theme: v.theme,
    displayMode: v.displayMode,
    viewMode: v.viewMode,
    variableDetailLevel: v.variableDetailLevel,
    planetToggles: v.planetToggles,
    showChartDrawer: v.showChartDrawer,
    isIdleCinematic: v.isIdleCinematic,
    showReceiptModal: v.showReceiptModal,
    chart: buildDisplayChartProjection(c.chart, v.viewMode, v.planetToggles),
    isCalculatingChart: c.isCalculatingChart,
    chartError: c.chartError,
    lastSavedToDisk: c.lastSavedToDisk,
    chartRecords: c.chartRecords,
    stage: s.stage,
    selected: s.selected,
    interiorSpace: s.interiorSpace,
    avatarConfig: s.avatarConfig,
    cameraFocusTarget: s.cameraFocusTarget,
    freeRoamResetTick: s.freeRoamResetTick,
    activeCorridorIndex: s.activeCorridorIndex,
    corridorRadius: s.corridorRadius,
    corridorDirection: s.corridorDirection,
  };
}

export const useWorldStore = create<WorldState>(() => ({
  ...snapshotFromSplitStores(),

  toggleTheme: () => useViewStore.getState().toggleTheme(),
  setDisplayMode: (mode) => useViewStore.getState().setDisplayMode(mode),
  stepDisplayMode: (delta) => useViewStore.getState().stepDisplayMode(delta),
  setViewMode: (mode) => useViewStore.getState().setViewMode(mode),
  setVariableDetailLevel: (level) => useViewStore.getState().setVariableDetailLevel(level),
  stepVariableDetailLevel: (delta) => useViewStore.getState().stepVariableDetailLevel(delta),
  togglePlanet: (key) => useViewStore.getState().togglePlanet(key),
  setShowChartDrawer: (open) => useViewStore.getState().setShowChartDrawer(open),
  setIdleCinematic: (active) => useViewStore.getState().setIdleCinematic(active),
  setShowReceiptModal: (open) => useViewStore.getState().setShowReceiptModal(open),

  updateBirthData: (birthDate, birthTime) =>
    useChartsStore.getState().updateBirthData(birthDate, birthTime),
  generateFullChart: (input, saveRecord) =>
    useChartsStore.getState().generateFullChart(input, saveRecord),
  loadSavedRecord: (recordId) => useChartsStore.getState().loadSavedRecord(recordId),

  setStage: (stage) => useStageStore.getState().setStage(stage, getSunGates()),
  nextStage: () => useStageStore.getState().nextStage(getSunGates()),
  prevStage: () => useStageStore.getState().prevStage(getSunGates()),
  enterCorridorByGate: (gateNumber, dir, startRadius) =>
    useStageStore.getState().enterCorridorByGate(gateNumber, dir, startRadius),
  switchAdjacentCorridor: (dir) => useStageStore.getState().switchAdjacentCorridor(dir),
  setCorridorRadius: (r) => useStageStore.getState().setCorridorRadius(r),
  toggleCorridorDirection: () => useStageStore.getState().toggleCorridorDirection(),
  selectGate: (gate, focusPos) => useStageStore.getState().selectGate(gate, focusPos),
  selectCenter: (centerId, focusPos) => useStageStore.getState().selectCenter(centerId, focusPos),
  selectChannel: (channelId, name, description, gates, start, end, cards, sourceGate) =>
    useStageStore
      .getState()
      .selectChannel(channelId, name, description, gates, start, end, cards, sourceGate),
  enterBodyGraphInteriorAuto: (fromGate) =>
    useStageStore.getState().enterBodyGraphInteriorAuto(fromGate),
  enterCenterInterior: (centerId, position, teleport) =>
    useStageStore.getState().enterCenterInterior(centerId, position, teleport),
  syncInteriorLocation: (loc) => useStageStore.getState().syncInteriorLocation(loc),
  enterChannelInterior: (channelId, name, start, end) =>
    useStageStore.getState().enterChannelInterior(channelId, name, start, end),
  setChannelInteriorProgress: (progress) =>
    useStageStore.getState().setChannelInteriorProgress(progress),
  exitInteriorSpace: () => useStageStore.getState().exitInteriorSpace(),
  setAvatarConfig: (partial) => useStageStore.getState().setAvatarConfig(partial),
  clearSelection: () => useStageStore.getState().clearSelection(),
}));

// Keep facade reactive whenever any split store updates
let isSyncing = false;
const syncFacade = () => {
  if (isSyncing) return;
  isSyncing = true;
  try {
    useWorldStore.setState(snapshotFromSplitStores());
  } finally {
    isSyncing = false;
  }
};
useChartsStore.subscribe(syncFacade);
useViewStore.subscribe(syncFacade);
useStageStore.subscribe(syncFacade);

// Forward legacy direct `useWorldStore.setState(...)` calls (e.g. from CameraRig.tsx) back into split stores
useWorldStore.subscribe((state, prev) => {
  if (isSyncing) return;
  isSyncing = true;
  try {
    if (
      state.stage !== prev.stage ||
      state.cameraFocusTarget !== prev.cameraFocusTarget ||
      state.interiorSpace !== prev.interiorSpace ||
      state.selected !== prev.selected
    ) {
      useStageStore.setState({
        stage: state.stage,
        cameraFocusTarget: state.cameraFocusTarget,
        interiorSpace: state.interiorSpace,
        selected: state.selected,
      });
    }
    if (state.showChartDrawer !== prev.showChartDrawer) {
      useViewStore.setState({ showChartDrawer: state.showChartDrawer });
    }
  } finally {
    isSyncing = false;
  }
});

// 進入系統即自動讀取當下時間，套用 NASA JPL 星曆計算並顯示當下流日（僅意識側）
if (typeof window !== 'undefined') {
  void useChartsStore
    .getState()
    .generateFullChart(initialTransit.input, false)
    .then(() => {
      // 首次背景載入完成不自動彈開抽屜，保留乾淨的入口鳥瞰畫面
      useViewStore.setState({ showChartDrawer: false });
    });
}
