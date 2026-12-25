import { create } from 'zustand';
import { PlanetToggles, ViewMode } from '../engine/hdCalculator';

export type ThemeMode = 'light' | 'dark';
export type DisplayMode = 'bodygraph-2d' | 'mandala-2d' | 'universe-3d';

/** 四箭頭數值顯示層級：0 = 隱藏、1 = 純箭頭、2 = 箭頭+CT、3 = 箭頭+CTB */
export type VariableDetailLevel = 0 | 1 | 2 | 3;

/**
 * 人類設計冰山層級（00 預留給 to B 圖表工具；01 最淺市面人類圖 → 07 最深終極曼陀羅）
 */
export type IcebergLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface IcebergLevelMeta {
  level: IcebergLevel;
  code: string;
  label: string;
  shortLabel: string;
  summary: string;
}

export const ICEBERG_LEVELS: readonly IcebergLevelMeta[] = [
  { level: 0, code: '00', label: '圖表工具（預留）', shortLabel: '圖表工具', summary: '預留 to B 獨立部位素材模式' },
  { level: 1, code: '01', label: '市面人類圖', shortLabel: '市面人類圖', summary: '正上方人體圖＋雙側星體表格（無四箭頭）' },
  { level: 2, code: '02', label: 'Zen HD', shortLabel: 'Zen HD', summary: '人體圖兩側平面純文字展示能量區塊與模式' },
  { level: 3, code: '03', label: '基礎曼陀羅', shortLabel: '基礎曼陀羅', summary: '加上星座、數字、卦象、星體與 384 爻線' },
  { level: 4, code: '04', label: '二爻（四象）', shortLabel: '二爻・四象', summary: '加上四象限環' },
  { level: 5, code: '05', label: '三爻（八卦）', shortLabel: '三爻・八卦', summary: '加上八卦環' },
  { level: 6, code: '06', label: '四爻（神格）', shortLabel: '四爻・神格', summary: '加上 16 神格環' },
  { level: 7, code: '07', label: '終極曼陀羅', shortLabel: '終極曼陀羅', summary: '加上 192 DNA 鹼基與 64 密碼子環' },
];

const DISPLAY_MODE_ORDER: DisplayMode[] = ['bodygraph-2d', 'mandala-2d', 'universe-3d'];
const ICEBERG_STORAGE_KEY = 'hd_iceberg_ui_state_v1';

export const DEFAULT_PLANET_TOGGLES: PlanetToggles = {
  nodes: true,
  chiron: false,
  lilith: false,
  angles: false,
};

interface PersistedUiState {
  icebergLevel?: IcebergLevel;
  showCenterMarkerRing?: boolean;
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
  /** 人類設計冰山層級（01 市面人類圖 → 07 終極曼陀羅） */
  icebergLevel: IcebergLevel;
  /** 外環 64 顆立體中心模型獨立開關（預設關閉，壓低 Draw Call） */
  showCenterMarkerRing: boolean;
  /** 左上角互斥展開選單（齒輪 studio 與眼睛 eye 互斥） */
  activeTopLeftMenu: TopLeftMenu;
  /** 右上人形 RPG 面板（原右側跑圖結果抽屜） */
  showChartDrawer: boolean;
  /** 出生資料輸入與命例管理彈窗（「切換玩家」入口） */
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
  setShowCenterMarkerRing: (show: boolean) => void;
  toggleCenterMarkerRing: () => void;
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
    persistedUi.icebergLevel <= 7
      ? persistedUi.icebergLevel
      : 7,
  showCenterMarkerRing: Boolean(persistedUi.showCenterMarkerRing ?? false),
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
    savePersistedUiState({ icebergLevel });
    // 滑動冰山滾軸時確保處於 3D 一鏡到底場景
    set({ icebergLevel, displayMode: 'universe-3d' });
  },

  stepIcebergLevel: (delta) => {
    const cur = get().icebergLevel;
    const next = Math.max(1, Math.min(7, cur + delta)) as IcebergLevel;
    if (next !== cur) {
      get().setIcebergLevel(next);
    }
  },

  setShowCenterMarkerRing: (showCenterMarkerRing) => {
    savePersistedUiState({ showCenterMarkerRing });
    set({ showCenterMarkerRing });
  },

  toggleCenterMarkerRing: () => {
    const next = !get().showCenterMarkerRing;
    savePersistedUiState({ showCenterMarkerRing: next });
    set({ showCenterMarkerRing: next });
  },

  toggleTopLeftMenu: (menu) =>
    set((s) => ({ activeTopLeftMenu: s.activeTopLeftMenu === menu ? null : menu })),

  closeTopLeftMenus: () => set({ activeTopLeftMenu: null }),

  setShowChartDrawer: (showChartDrawer) => set({ showChartDrawer }),

  setShowPlayerSwitchModal: (showPlayerSwitchModal) => set({ showPlayerSwitchModal }),

  setIdleCinematic: (active) =>
    set((s) => (s.isIdleCinematic === active ? s : { isIdleCinematic: active })),

  setShowReceiptModal: (showReceiptModal) => set({ showReceiptModal }),
}));
