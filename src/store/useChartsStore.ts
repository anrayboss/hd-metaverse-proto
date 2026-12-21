import { create } from 'zustand';
import {
  BirthInput,
  calculateChart,
  calculateFullChartAsync,
  ChartData,
  chartDataToRecordEntry,
  recordEntryToChartData,
} from '../engine/hdChart';
import { ActivationLayer } from '../engine/chartLayers';
import { PlanetToggles, ViewMode } from '../engine/hdCalculator';
import {
  ChartRecordEntry,
  loadChartRecords,
  upsertChartRecord,
} from '../engine/chartRecords';
import { CITY_OPTIONS, DEFAULT_CITY } from '../data/cities';
import { useViewStore } from './useViewStore';
import { useStageStore } from './useStageStore';

export function getCurrentTransitInput(): { input: BirthInput; tzOffsetHours: number } {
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
export const initialTransit = getCurrentTransitInput();
const initialChart: ChartData = calculateChart(
  initialTransit.input.birthDate,
  initialTransit.input.birthTime,
  initialTransit.tzOffsetHours,
  '當下流日'
);

// Align initial corridor index with initial chart's red sun
useStageStore.getState().setActiveCorridorIndex(initialChart.redSun.gateInfo.wheelIndex);

export interface ChartsState {
  /** 主圖原始資料（不隨 UI viewMode / planetToggles 覆寫 canonicalDerived） */
  chart: ChartData;
  /** 疊加層（流日／合盤／回歸／夢圖），與 chart.layers 組合為完整 N 層 ActivationLayer[] */
  overlayLayers: ActivationLayer[];
  isCalculatingChart: boolean;
  chartError: string | null;
  lastSavedToDisk: boolean;
  chartRecords: ChartRecordEntry[];
  updateBirthData: (birthDate: string, birthTime: string) => void;
  generateFullChart: (input: BirthInput, saveRecord?: boolean) => Promise<ChartData | null>;
  loadSavedRecord: (recordId: string) => void;
  addOverlayLayer: (layer: ActivationLayer) => void;
  removeOverlayLayer: (layerId: string) => void;
  toggleOverlayLayerVisibility: (layerId: string) => void;
  clearOverlayLayers: () => void;
}

export const useChartsStore = create<ChartsState>((set, get) => ({
  chart: initialChart,
  overlayLayers: [],
  isCalculatingChart: false,
  chartError: null,
  lastSavedToDisk: false,
  chartRecords: initialRecords,

  updateBirthData: (birthDate, birthTime) => {
    const chart = calculateChart(birthDate, birthTime, 8);
    set({ chart });
    useStageStore.getState().setActiveCorridorIndex(chart.redSun.gateInfo.wheelIndex);
  },

  generateFullChart: async (input, saveRecord = true) => {
    const viewState = useViewStore.getState();
    const targetViewMode: ViewMode = saveRecord ? 1 : viewState.viewMode;
    const toggles: PlanetToggles = viewState.planetToggles;
    set({ isCalculatingChart: true, chartError: null });
    try {
      const fullChart = await calculateFullChartAsync(input, targetViewMode, toggles);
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
        isCalculatingChart: false,
        chartRecords: nextRecords,
        lastSavedToDisk: savedToDisk,
      });
      useViewStore.setState({
        viewMode: targetViewMode,
        showChartDrawer: true,
      });
      useStageStore.getState().setActiveCorridorIndex(fullChart.redSun.gateInfo.wheelIndex);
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
    const { chartRecords } = get();
    const found = chartRecords.find((r) => r.id === recordId);
    if (!found) return;
    const toggles = useViewStore.getState().planetToggles;
    const restored = recordEntryToChartData(found, 1, toggles);
    set({ chart: restored });
    useViewStore.setState({ viewMode: 1, showChartDrawer: true });
    useStageStore.getState().setActiveCorridorIndex(restored.redSun.gateInfo.wheelIndex);
  },

  addOverlayLayer: (layer) =>
    set((s) => ({
      overlayLayers: [...s.overlayLayers.filter((l) => l.id !== layer.id), layer],
    })),

  removeOverlayLayer: (layerId) =>
    set((s) => ({
      overlayLayers: s.overlayLayers.filter((l) => l.id !== layerId),
    })),

  toggleOverlayLayerVisibility: (layerId) =>
    set((s) => ({
      overlayLayers: s.overlayLayers.map((l) =>
        l.id === layerId ? { ...l, visible: !l.visible } : l
      ),
    })),

  clearOverlayLayers: () => set({ overlayLayers: [] }),
}));
