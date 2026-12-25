import { create } from 'zustand';
import { PlanetToggles, ViewMode } from '../engine/hdCalculator';

export type ThemeMode = 'light' | 'dark';
export type DisplayMode = 'bodygraph-2d' | 'mandala-2d' | 'universe-3d';

/** 四箭頭數值顯示層級：0 = 隱藏、1 = 純箭頭、2 = 箭頭+CT、3 = 箭頭+CTB */
export type VariableDetailLevel = 0 | 1 | 2 | 3;

/**
 * 人類設計冰山層級（00 預留給 to B 圖表工具；01 市面人類圖 → 08 終極曼陀羅）
 */
export type IcebergLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

/** 可拖曳改變內外順序之曼陀羅層次識別碼（對應 03～08 層） */
export type MandalaLayerKey =
  | 'baseMandala' // 03 基礎曼陀羅（星座、數字、卦象）
  | 'quadrant'    // 04 二爻(四象)
  | 'trigram'     // 05 三爻(八卦)
  | 'godhead'     // 06 四爻(神格)
  | 'dnaBase'     // 07 鹼基
  | 'codon';      // 08 終極曼陀羅（密碼子）

export const DEFAULT_MANDALA_LAYER_ORDER: MandalaLayerKey[] = [
  'baseMandala',
  'quadrant',
  'trigram',
  'godhead',
  'dnaBase',
  'codon',
];

export interface MandalaLayerMeta {
  key: MandalaLayerKey;
  label: string;
  shortLabel: string;
}

export const MANDALA_LAYER_META: Record<MandalaLayerKey, MandalaLayerMeta> = {
  baseMandala: { key: 'baseMandala', label: '基礎曼陀羅', shortLabel: '基礎曼陀羅' },
  quadrant: { key: 'quadrant', label: '二爻(四象)', shortLabel: '二爻・四象' },
  trigram: { key: 'trigram', label: '三爻(八卦)', shortLabel: '三爻・八卦' },
  godhead: { key: 'godhead', label: '四爻', shortLabel: '四爻・神格' },
  dnaBase: { key: 'dnaBase', label: '鹼基', shortLabel: '鹼基' },
  codon: { key: 'codon', label: '終極曼陀羅', shortLabel: '終極曼陀羅' },
};

export interface IcebergStepItem {
  level: IcebergLevel;
  code: string;
  label: string;
  shortLabel: string;
  layerKey?: MandalaLayerKey;
}

/** 依目前 mandalaLayerOrder 動態產出 01→08 冰山刻度清單 */
export function buildIcebergStepList(order: MandalaLayerKey[]): IcebergStepItem[] {
  const list: IcebergStepItem[] = [
    { level: 1, code: '01', label: '市面人類圖', shortLabel: '市面人類圖' },
    { level: 2, code: '02', label: 'Zen HD', shortLabel: 'Zen HD' },
  ];
  order.forEach((key, idx) => {
    const lv = (idx + 3) as IcebergLevel;
    const meta = MANDALA_LAYER_META[key];
    list.push({
      level: lv,
      code: `0${lv}`,
      label: meta.label,
      shortLabel: meta.shortLabel,
      layerKey: key,
    });
  });
  return list;
}

const DISPLAY_MODE_ORDER: DisplayMode[] = ['bodygraph-2d', 'mandala-2d', 'universe-3d'];
const ICEBERG_STORAGE_KEY = 'hd_iceberg_ui_state_v2';

export const DEFAULT_PLANET_TOGGLES: PlanetToggles = {
  nodes: true,
  chiron: false,
  lilith: false,
  angles: false,
};

interface PersistedUiState {
  icebergLevel?: IcebergLevel;
  showCenterMarkerRing?: boolean;
  mandalaLayerOrder?: MandalaLayerKey[];
}

function sanitizeOrder(raw?: unknown): MandalaLayerKey[] {
  if (!Array.isArray(raw)) return [...DEFAULT_MANDALA_LAYER_ORDER];
  const validSet = new Set<MandalaLayerKey>(DEFAULT_MANDALA_LAYER_ORDER);
  const kept = raw.filter((k): k is MandalaLayerKey => validSet.has(k as MandalaLayerKey));
  const unique = Array.from(new Set(kept));
  for (const k of DEFAULT_MANDALA_LAYER_ORDER) {
    if (!unique.includes(k)) unique.push(k);
  }
  return unique;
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
  /** 人類設計冰山層級（01 市面人類圖 → 08 終極曼陀羅） */
  icebergLevel: IcebergLevel;
  /** 03～08 曼陀羅層次的由內向外排序（可透過漢堡拖曳即時調整） */
  mandalaLayerOrder: MandalaLayerKey[];
  /** 外環 64 顆立體中心模型獨立開關（預設關閉，壓低 Draw Call） */
  showCenterMarkerRing: boolean;
  /** 左上角互斥展開選單（齒輪 studio 與眼睛 eye 互斥） */
  activeTopLeftMenu: TopLeftMenu;
  /** 右上人形 RPG 面板 */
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
  reorderMandalaLayers: (fromIndex: number, toIndex: number) => void;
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
    persistedUi.icebergLevel <= 8
      ? persistedUi.icebergLevel
      : 8,
  mandalaLayerOrder: sanitizeOrder(persistedUi.mandalaLayerOrder),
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
    set({ icebergLevel, displayMode: 'universe-3d' });
  },

  stepIcebergLevel: (delta) => {
    const cur = get().icebergLevel;
    const next = Math.max(1, Math.min(8, cur + delta)) as IcebergLevel;
    if (next !== cur) {
      get().setIcebergLevel(next);
    }
  },

  reorderMandalaLayers: (fromIndex, toIndex) => {
    const cur = [...get().mandalaLayerOrder];
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= cur.length ||
      toIndex >= cur.length
    ) {
      return;
    }
    const [moved] = cur.splice(fromIndex, 1);
    cur.splice(toIndex, 0, moved);
    savePersistedUiState({ mandalaLayerOrder: cur });
    set({ mandalaLayerOrder: cur });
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
