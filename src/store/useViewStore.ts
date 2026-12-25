import { create } from 'zustand';
import { PlanetToggles, ViewMode } from '../engine/hdCalculator';
import { useStageStore } from './useStageStore';

export type ThemeMode = 'light' | 'dark';
export type DisplayMode = 'bodygraph-2d' | 'mandala-2d' | 'universe-3d';

/** 四箭頭數值顯示層級：0 = 隱藏、1 = 純箭頭、2 = 箭頭+CT、3 = 箭頭+CTB */
export type VariableDetailLevel = 0 | 1 | 2 | 3;

/**
 * 人類設計冰山層級（00 預留給 to B 圖表工具；01–02 為平面視圖；03–11 為 3D 人體圖＋9 層獨立可排曼陀羅）
 */
export type IcebergLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;

/** 可拖曳改變內外順序之 9 個獨立曼陀羅層次識別碼（對應 03～11 層） */
export type MandalaLayerKey =
  | 'codon'       // 03 密碼子
  | 'trigram'     // 04 三爻(八卦)
  | 'zodiac'      // 05 星座
  | 'godhead'     // 06 四爻(神格)
  | 'centerBlock' // 07 九中心（立體中心環）
  | 'gate'        // 08 閘門
  | 'quadrant'    // 09 二爻(四象)
  | 'hexagram'    // 10 卦象
  | 'dnaBase';    // 11 鹼基

export const DEFAULT_MANDALA_LAYER_ORDER: MandalaLayerKey[] = [
  'codon',
  'trigram',
  'zodiac',
  'godhead',
  'centerBlock',
  'gate',
  'quadrant',
  'hexagram',
  'dnaBase',
];

export interface MandalaLayerMeta {
  key: MandalaLayerKey;
  label: string;
  shortLabel: string;
}

export const MANDALA_LAYER_META: Record<MandalaLayerKey, MandalaLayerMeta> = {
  codon: { key: 'codon', label: '密碼子', shortLabel: '密碼子' },
  trigram: { key: 'trigram', label: '三爻(八卦)', shortLabel: '三爻・八卦' },
  zodiac: { key: 'zodiac', label: '星座', shortLabel: '星座' },
  godhead: { key: 'godhead', label: '四爻(神格)', shortLabel: '四爻・神格' },
  centerBlock: { key: 'centerBlock', label: '九中心', shortLabel: '九中心' },
  gate: { key: 'gate', label: '閘門', shortLabel: '閘門' },
  quadrant: { key: 'quadrant', label: '二爻(四象)', shortLabel: '二爻・四象' },
  hexagram: { key: 'hexagram', label: '卦象', shortLabel: '卦象' },
  dnaBase: { key: 'dnaBase', label: '鹼基', shortLabel: '鹼基' },
};

export interface IcebergStepItem {
  level: IcebergLevel;
  code: string;
  label: string;
  shortLabel: string;
  layerKey?: MandalaLayerKey;
}

/** 依目前 mandalaLayerOrder 動態產出 01→10 冰山刻度清單 */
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
      code: lv < 10 ? `0${lv}` : String(lv),
      label: meta.label,
      shortLabel: meta.shortLabel,
      layerKey: key,
    });
  });
  return list;
}

const DISPLAY_MODE_ORDER: DisplayMode[] = ['bodygraph-2d', 'mandala-2d', 'universe-3d'];
const ICEBERG_STORAGE_KEY = 'hd_iceberg_ui_state_v4';

export const DEFAULT_PLANET_TOGGLES: PlanetToggles = {
  nodes: true,
  chiron: false,
  lilith: false,
  angles: false,
};

interface PersistedUiState {
  icebergLevel?: IcebergLevel;
  mandalaLayerOrder?: MandalaLayerKey[];
  hiddenMandalaLayers?: MandalaLayerKey[];
}

function sanitizeHidden(raw?: unknown): MandalaLayerKey[] {
  if (!Array.isArray(raw)) return [];
  const validSet = new Set<MandalaLayerKey>(DEFAULT_MANDALA_LAYER_ORDER);
  return Array.from(new Set(raw.filter((k): k is MandalaLayerKey => validSet.has(k as MandalaLayerKey))));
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
  /** 人類設計冰山層級（01–02 為 2D 人體圖，03–10 為 3D 人體圖＋曼陀羅） */
  icebergLevel: IcebergLevel;
  /** 03～10 獨立曼陀羅層次的由內向外排序（可透過 ☰ 漢堡拖曳即時調整） */
  mandalaLayerOrder: MandalaLayerKey[];
  /** 編輯模式下個別隱藏的曼陀羅層次 */
  hiddenMandalaLayers: MandalaLayerKey[];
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
  reorderMandalaLayers: (fromIndex: number, toIndex: number) => void;
  toggleMandalaLayerVisibility: (key: MandalaLayerKey) => void;
  resetIcebergDefaults: () => void;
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
    persistedUi.icebergLevel <= 11
      ? persistedUi.icebergLevel
      : 11,
  mandalaLayerOrder: sanitizeOrder(persistedUi.mandalaLayerOrder),
  hiddenMandalaLayers: sanitizeHidden(persistedUi.hiddenMandalaLayers),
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
    // 冰山 01/02 ↔ 03+ 切換一律綁定在曼陀羅版塊（mandala）座標；02→03 保持俯視人體圖視角
    if (icebergLevel <= 2 || prev <= 2) {
      useStageStore.getState().focusZone('mandala', prev <= 2 && icebergLevel >= 3);
    }
    set({ icebergLevel, displayMode: 'universe-3d' });
  },

  stepIcebergLevel: (delta) => {
    const cur = get().icebergLevel;
    const next = Math.max(1, Math.min(11, cur + delta)) as IcebergLevel;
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

  toggleMandalaLayerVisibility: (key) => {
    const cur = get().hiddenMandalaLayers;
    const next = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
    savePersistedUiState({ hiddenMandalaLayers: next });
    set({ hiddenMandalaLayers: next });
  },

  resetIcebergDefaults: () => {
    const defaultOrder = [...DEFAULT_MANDALA_LAYER_ORDER];
    savePersistedUiState({
      icebergLevel: 11,
      mandalaLayerOrder: defaultOrder,
      hiddenMandalaLayers: [],
    });
    useStageStore.getState().focusZone('mandala', false);
    set({
      icebergLevel: 11,
      mandalaLayerOrder: defaultOrder,
      hiddenMandalaLayers: [],
      displayMode: 'universe-3d',
    });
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
