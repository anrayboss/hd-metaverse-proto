import { create } from 'zustand';
import { PlanetToggles, ViewMode } from '../engine/hdCalculator';
import { RING_RADII } from '../data/mandalaData';
import { useStageStore } from './useStageStore';

export type ThemeMode = 'light' | 'dark';
export type DisplayMode = 'bodygraph-2d' | 'mandala-2d' | 'universe-3d';

/** 四箭頭數值顯示層級：0 = 隱藏、1 = 純箭頭、2 = 箭頭+CT、3 = 箭頭+CTB */
export type VariableDetailLevel = 0 | 1 | 2 | 3;

/**
 * 人類設計冰山層級（00 預留給 to B 圖表工具；01 為 2D 市面人類圖；02–10 為固定半徑 3D 曼陀羅逐層點亮）
 */
export type IcebergLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export interface IcebergStepItem {
  level: IcebergLevel;
  code: string;
  label: string;
  shortLabel: string;
}

/** 固定 01→10 冰山刻度清單（完全對齊 人類設計宇宙.md 層級表與 RING_RADII 固定半徑） */
export const ICEBERG_STEPS: readonly IcebergStepItem[] = [
  { level: 1, code: '01', label: '市面人類圖', shortLabel: '市面人類圖' },
  { level: 2, code: '02', label: '密碼子', shortLabel: '密碼子' },
  { level: 3, code: '03', label: '三爻(八卦)', shortLabel: '三爻・八卦' },
  { level: 4, code: '04', label: '星座', shortLabel: '星座' },
  { level: 5, code: '05', label: '四爻(神格)', shortLabel: '四爻・神格' },
  { level: 6, code: '06', label: '九中心', shortLabel: '九中心' },
  { level: 7, code: '07', label: '閘門', shortLabel: '閘門' },
  { level: 8, code: '08', label: '二爻(四象)', shortLabel: '二爻・四象' },
  { level: 9, code: '09', label: '卦象', shortLabel: '卦象' },
  { level: 10, code: '10', label: '鹼基', shortLabel: '鹼基' },
] as const;

/** 依目前冰山層級計算 3D 曼陀羅外緣半徑（供鳥瞰相機自動推拉距離用） */
export function getIcebergOuterRadius(level: IcebergLevel): number {
  if (level <= 1) return 22;
  if (level === 2) return RING_RADII.codonToken + 3.5; // ~40.15
  if (level === 3) return RING_RADII.trigram + 5.5;    // ~47.8
  if (level === 4) return RING_RADII.zodiac + 5.5;     // ~56.8
  if (level === 5) return RING_RADII.godhead + 5.5;    // ~65.8
  if (level === 6) return RING_RADII.centerBlock + 5.0;// ~74.3
  if (level === 7) return RING_RADII.gateNumber + 4.0; // ~80.3
  if (level === 8) return RING_RADII.quadrant + 5.5;   // ~90.8
  if (level === 9) return RING_RADII.hexagram + 4.5;   // ~100.3
  return RING_RADII.base + 7.0;                        // ~107.5
}

const DISPLAY_MODE_ORDER: DisplayMode[] = ['bodygraph-2d', 'mandala-2d', 'universe-3d'];
const ICEBERG_STORAGE_KEY = 'hd_iceberg_ui_state_v5';

export const DEFAULT_PLANET_TOGGLES: PlanetToggles = {
  nodes: true,
  chiron: false,
  lilith: false,
  angles: false,
};

interface PersistedUiState {
  icebergLevel?: IcebergLevel;
  icebergAutoCamera?: boolean;
}

function loadPersistedUiState(): PersistedUiState {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(ICEBERG_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PersistedUiState;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function savePersistedUiState(partial: PersistedUiState): void {
  if (typeof window === 'undefined') return;
  try {
    const prev = loadPersistedUiState();
    window.localStorage.setItem(ICEBERG_STORAGE_KEY, JSON.stringify({ ...prev, ...partial }));
  } catch {
    // ignore storage errors
  }
}

const persistedUi = loadPersistedUiState();

export type TopLeftMenu = 'eye' | 'studio' | null;

export interface ViewState {
  theme: ThemeMode;
  displayMode: DisplayMode;
  viewMode: ViewMode;
  variableDetailLevel: VariableDetailLevel;
  planetToggles: PlanetToggles;
  /** 人類設計冰山層級（01 為 2D 平面視圖，02–10 為 3D 人體圖＋固定半徑曼陀羅） */
  icebergLevel: IcebergLevel;
  /** 滾動冰山卷軸時鏡頭是否自動跟著升降（false 則維持原位欣賞曼陀羅收放） */
  icebergAutoCamera: boolean;
  /** 左上角互斥展開選單（齒輪 studio 與眼睛 eye 互斥） */
  activeTopLeftMenu: TopLeftMenu;
  /** 右上人形玩家面板 */
  showChartDrawer: boolean;
  showPlayerSwitchModal: boolean;
  isIdleCinematic: boolean;
  showReceiptModal: boolean;

  toggleTheme: () => void;
  setDisplayMode: (mode: DisplayMode) => void;
  stepDisplayMode: (delta: -1 | 1) => void;
  setViewMode: (mode: ViewMode) => void;
  setVariableDetailLevel: (level: VariableDetailLevel) => void;
  stepVariableDetailLevel: (delta: -1 | 1) => void;
  togglePlanet: (key: keyof PlanetToggles) => void;
  setIcebergLevel: (level: IcebergLevel) => void;
  stepIcebergLevel: (delta: -1 | 1) => void;
  setIcebergAutoCamera: (enabled: boolean) => void;
  toggleTopLeftMenu: (menu: 'eye' | 'studio') => void;
  closeTopLeftMenus: () => void;
  setShowChartDrawer: (open: boolean) => void;
  setShowPlayerSwitchModal: (open: boolean) => void;
  setIdleCinematic: (active: boolean) => void;
  setShowReceiptModal: (open: boolean) => void;
}

export const useViewStore = create<ViewState>((set, get) => ({
  theme: 'light',
  displayMode: 'universe-3d',
  viewMode: 2,
  variableDetailLevel: 3,
  planetToggles: DEFAULT_PLANET_TOGGLES,
  icebergLevel:
    typeof persistedUi.icebergLevel === 'number' &&
    persistedUi.icebergLevel >= 1 &&
    persistedUi.icebergLevel <= 10
      ? persistedUi.icebergLevel
      : 10,
  icebergAutoCamera:
    typeof persistedUi.icebergAutoCamera === 'boolean' ? persistedUi.icebergAutoCamera : true,
  activeTopLeftMenu: null,
  showChartDrawer: false,
  showPlayerSwitchModal: false,
  isIdleCinematic: false,
  showReceiptModal: false,

  toggleTheme: () => set((s) => ({ theme: s.theme === 'light' ? 'dark' : 'light' })),

  setDisplayMode: (displayMode) =>
    set((s) => ({
      displayMode,
      isIdleCinematic: displayMode === 'universe-3d' ? s.isIdleCinematic : false,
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

  setIcebergLevel: (icebergLevel) => {
    const prev = get().icebergLevel;
    savePersistedUiState({ icebergLevel });
    // 冰山 01 ↔ 02+ 切換一律綁定在曼陀羅版塊（mandala）座標；01→02 保持俯視人體圖視角
    if (icebergLevel <= 1 || prev <= 1) {
      useStageStore.getState().focusZone('mandala', prev <= 1 && icebergLevel >= 2);
    }
    set({ icebergLevel, displayMode: 'universe-3d' });
  },

  stepIcebergLevel: (delta) => {
    const cur = get().icebergLevel;
    const next = Math.max(1, Math.min(10, cur + delta)) as IcebergLevel;
    if (next !== cur) {
      get().setIcebergLevel(next);
    }
  },

  setIcebergAutoCamera: (icebergAutoCamera) => {
    savePersistedUiState({ icebergAutoCamera });
    set({ icebergAutoCamera });
  },

  toggleTopLeftMenu: (menu) =>
    set((s) => ({ activeTopLeftMenu: s.activeTopLeftMenu === menu ? null : menu })),

  closeTopLeftMenus: () => set({ activeTopLeftMenu: null }),

  setShowChartDrawer: (showChartDrawer) => set({ showChartDrawer }),

  setShowPlayerSwitchModal: (showPlayerSwitchModal) => set({ showPlayerSwitchModal }),

  setIdleCinematic: (active) =>
    set((s) => {
      if (s.isIdleCinematic === active) return s;
      return active
        ? { isIdleCinematic: true, activeTopLeftMenu: null, showChartDrawer: false }
        : { isIdleCinematic: false };
    }),

  setShowReceiptModal: (showReceiptModal) => set({ showReceiptModal }),
}));
