import { create } from 'zustand';
import { PlanetToggles, ViewMode } from '../engine/hdCalculator';

export type ThemeMode = 'light' | 'dark';
export type DisplayMode = 'bodygraph-2d' | 'mandala-2d' | 'universe-3d';

/** 四箭頭數值顯示層級：0 = 隱藏、1 = 純箭頭、2 = 箭頭+CT、3 = 箭頭+CTB */
export type VariableDetailLevel = 0 | 1 | 2 | 3;

const DISPLAY_MODE_ORDER: DisplayMode[] = ['bodygraph-2d', 'mandala-2d', 'universe-3d'];

export const DEFAULT_PLANET_TOGGLES: PlanetToggles = {
  nodes: true,
  chiron: false,
  lilith: false,
  angles: false,
};

export interface ViewState {
  theme: ThemeMode;
  displayMode: DisplayMode;
  viewMode: ViewMode;
  variableDetailLevel: VariableDetailLevel;
  planetToggles: PlanetToggles;
  showChartDrawer: boolean;
  isIdleCinematic: boolean;
  showReceiptModal: boolean;
  toggleTheme: () => void;
  setDisplayMode: (mode: DisplayMode) => void;
  stepDisplayMode: (delta: -1 | 1) => void;
  setViewMode: (mode: ViewMode) => void;
  setVariableDetailLevel: (level: VariableDetailLevel) => void;
  stepVariableDetailLevel: (delta: -1 | 1) => void;
  togglePlanet: (key: keyof PlanetToggles) => void;
  setShowChartDrawer: (open: boolean) => void;
  setIdleCinematic: (active: boolean) => void;
  setShowReceiptModal: (open: boolean) => void;
}

export const useViewStore = create<ViewState>((set, get) => ({
  theme: 'light',
  displayMode: 'universe-3d',
  viewMode: 2,
  variableDetailLevel: 3,
  planetToggles: DEFAULT_PLANET_TOGGLES,
  showChartDrawer: false,
  isIdleCinematic: false,
  showReceiptModal: false,

  toggleTheme: () => set((s) => ({ theme: s.theme === 'light' ? 'dark' : 'light' })),

  setDisplayMode: (displayMode) =>
    set((s) => ({
      displayMode,
      isIdleCinematic: displayMode === 'universe-3d' ? s.isIdleCinematic : false,
      // 三種視角切換時右側資訊卡一律預設收合，保持畫面乾淨
      showChartDrawer: false,
    })),

  stepDisplayMode: (delta) => {
    const cur = get().displayMode;
    const idx = DISPLAY_MODE_ORDER.indexOf(cur);
    const nextIdx = Math.max(0, Math.min(DISPLAY_MODE_ORDER.length - 1, idx + delta));
    if (nextIdx !== idx) {
      get().setDisplayMode(DISPLAY_MODE_ORDER[nextIdx]);
    }
  },

  setViewMode: (viewMode) => set({ viewMode }),

  setVariableDetailLevel: (variableDetailLevel) => set({ variableDetailLevel }),

  stepVariableDetailLevel: (delta) =>
    set((s) => ({
      variableDetailLevel: Math.max(
        0,
        Math.min(3, s.variableDetailLevel + delta)
      ) as VariableDetailLevel,
    })),

  togglePlanet: (key) =>
    set((s) => ({
      planetToggles: {
        ...s.planetToggles,
        [key]: !s.planetToggles[key],
      },
    })),

  setShowChartDrawer: (showChartDrawer) => set({ showChartDrawer }),

  setIdleCinematic: (active) =>
    set((s) => (s.isIdleCinematic === active ? s : { isIdleCinematic: active })),

  setShowReceiptModal: (showReceiptModal) => set({ showReceiptModal }),
}));
