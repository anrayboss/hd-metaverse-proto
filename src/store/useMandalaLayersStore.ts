/**
 * 終極曼陀羅十層分層控制 Store（參-1）
 *
 * 預設由外到內順序（依 Victor 最新定案）：
 *   鹼基 (dnaBases) → 神格 (godheads) → 八卦 (trigrams) → 立體中心環 (centersRing)
 *   → 象限 (quadrants) → 卦象 (hexagrams) → 閘門數字 (gateNumbers) → 星座 (zodiac)
 *   → 星體與爻線 (planets) → 四箭頭 (variables) → （核心：人體圖）
 *
 * 內建 4 組一鍵預設：
 * - 'ultimate' : 全 10 層開啟（終極曼陀羅 100%）
 * - 'basic'    : 基礎曼陀羅（卦象＋閘門數字＋星座＋星體＋四箭頭＋人體圖）
 * - 'iceberg'  : 市面常見 5% 冰山（僅人體圖＋四箭頭，暗掉外圍 95% 深度結構突顯反差）
 * - 'minimal'  : 極簡人體圖（僅留中央人體圖）
 */
import { create } from 'zustand';

export type MandalaLayerId =
  | 'dnaBases'
  | 'godheads'
  | 'trigrams'
  | 'centersRing'
  | 'quadrants'
  | 'hexagrams'
  | 'gateNumbers'
  | 'zodiac'
  | 'planets'
  | 'variables';

/** 可在 3D 曼陀羅同心圓盤上自由重排的 8 個外環層（planets 為內圈星體帶，variables 為四箭頭） */
export type RingBandLayerId =
  | 'dnaBases'
  | 'godheads'
  | 'trigrams'
  | 'centersRing'
  | 'quadrants'
  | 'hexagrams'
  | 'gateNumbers'
  | 'zodiac';

export interface MandalaLayerMeta {
  id: MandalaLayerId;
  label: string;
  shortLabel: string;
  /** 該環在 3D 曼陀羅上的預設徑向寬度（世界單位 m）；非環狀層為 0 */
  bandWidth: number;
  /** 是否為可自由上下重排的同心圓環層 */
  isRingBand: boolean;
}

export const MANDALA_LAYER_META: Record<MandalaLayerId, MandalaLayerMeta> = {
  dnaBases: { id: 'dnaBases', label: 'DNA 鹼基與密碼子', shortLabel: '鹼基', bandWidth: 7.0, isRingBand: true },
  godheads: { id: 'godheads', label: '16 神格', shortLabel: '神格', bandWidth: 6.6, isRingBand: true },
  trigrams: { id: 'trigrams', label: '易經八卦', shortLabel: '八卦', bandWidth: 6.6, isRingBand: true },
  centersRing: { id: 'centersRing', label: '立體中心環', shortLabel: '中心環', bandWidth: 6.6, isRingBand: true },
  quadrants: { id: 'quadrants', label: '四象限', shortLabel: '象限', bandWidth: 6.6, isRingBand: true },
  hexagrams: { id: 'hexagrams', label: '64 卦象', shortLabel: '卦象', bandWidth: 6.4, isRingBand: true },
  gateNumbers: { id: 'gateNumbers', label: '64 閘門數字', shortLabel: '閘門數字', bandWidth: 4.4, isRingBand: true },
  zodiac: { id: 'zodiac', label: '12 星座', shortLabel: '星座', bandWidth: 6.6, isRingBand: true },
  planets: { id: 'planets', label: '星體與 384 爻線', shortLabel: '星體', bandWidth: 0, isRingBand: false },
  variables: { id: 'variables', label: '四箭頭（Variables）', shortLabel: '四箭頭', bandWidth: 0, isRingBand: false },
};

/** 預設由外到內排列順序（對應 UI 列表由上到下） */
export const DEFAULT_LAYER_ORDER: MandalaLayerId[] = [
  'dnaBases',
  'godheads',
  'trigrams',
  'centersRing',
  'quadrants',
  'hexagrams',
  'gateNumbers',
  'zodiac',
  'planets',
  'variables',
];

export type MandalaPresetId = 'ultimate' | 'basic' | 'iceberg' | 'minimal' | 'custom';

export type LayerVisibilityMap = Record<MandalaLayerId, boolean>;

const PRESET_VISIBILITY: Record<Exclude<MandalaPresetId, 'custom'>, LayerVisibilityMap> = {
  ultimate: {
    dnaBases: true,
    godheads: true,
    trigrams: true,
    centersRing: true,
    quadrants: true,
    hexagrams: true,
    gateNumbers: true,
    zodiac: true,
    planets: true,
    variables: true,
  },
  basic: {
    dnaBases: false,
    godheads: false,
    trigrams: false,
    centersRing: false,
    quadrants: false,
    hexagrams: true,
    gateNumbers: true,
    zodiac: true,
    planets: true,
    variables: true,
  },
  iceberg: {
    dnaBases: false,
    godheads: false,
    trigrams: false,
    centersRing: false,
    quadrants: false,
    hexagrams: false,
    gateNumbers: false,
    zodiac: false,
    planets: false,
    variables: true,
  },
  minimal: {
    dnaBases: false,
    godheads: false,
    trigrams: false,
    centersRing: false,
    quadrants: false,
    hexagrams: false,
    gateNumbers: false,
    zodiac: false,
    planets: false,
    variables: false,
  },
};

export interface RingBandLayout {
  id: RingBandLayerId;
  rIn: number;
  rOut: number;
  rMid: number;
}

/**
 * 依據目前使用者排序（order 為由外到內）與顯隱（visibility），
 * 由內而外緊密計算各可見同心圓環的 [rIn, rOut] 與總外圓盤半徑。
 */
export function computeRingBandLayouts(
  order: MandalaLayerId[],
  visibility: LayerVisibilityMap,
  isIcebergDimmed = false
): {
  bands: RingBandLayout[];
  byId: Partial<Record<RingBandLayerId, RingBandLayout>>;
  outerRadius: number;
  hasAnyOuterRing: boolean;
} {
  // order 是由外到內，反轉成由內到外排列
  const innerToOuter = [...order].reverse();
  const bands: RingBandLayout[] = [];
  const byId: Partial<Record<RingBandLayerId, RingBandLayout>> = {};

  // 星體帶固定在 R = 22.0..32.5；若有開任何外環（或冰山暗化模式需保留外環輪廓），從 34.5 開始往外鋪
  const showBand = (id: MandalaLayerId) => visibility[id] || isIcebergDimmed;
  let cursor = visibility.planets || isIcebergDimmed ? 34.5 : 23.0;
  const GAP = 1.6;

  for (const id of innerToOuter) {
    const meta = MANDALA_LAYER_META[id];
    if (!meta.isRingBand || !showBand(id)) continue;
    const rIn = cursor;
    const rOut = rIn + meta.bandWidth;
    const layout: RingBandLayout = {
      id: id as RingBandLayerId,
      rIn,
      rOut,
      rMid: (rIn + rOut) * 0.5,
    };
    bands.push(layout);
    byId[layout.id] = layout;
    cursor = rOut + GAP;
  }

  const hasAnyOuterRing = bands.length > 0;
  const outerRadius = hasAnyOuterRing
    ? bands[bands.length - 1].rOut + 2.4
    : visibility.planets
      ? 34.8
      : 22.4;

  return { bands, byId, outerRadius, hasAnyOuterRing };
}

const STORAGE_KEY = 'hd_mandala_layers_v1';

function loadPersistedLayers(): {
  order: MandalaLayerId[];
  visibility: LayerVisibilityMap;
  activePreset: MandalaPresetId;
  icebergDimMode: boolean;
} | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.order) || typeof parsed.visibility !== 'object') return null;
    // 確保 10 個 ID 完整存在
    const validSet = new Set<MandalaLayerId>(DEFAULT_LAYER_ORDER);
    const cleanedOrder = parsed.order.filter((id: MandalaLayerId) => validSet.has(id));
    for (const id of DEFAULT_LAYER_ORDER) {
      if (!cleanedOrder.includes(id)) cleanedOrder.push(id);
    }
    const visibility: LayerVisibilityMap = { ...PRESET_VISIBILITY.ultimate };
    for (const id of DEFAULT_LAYER_ORDER) {
      if (typeof parsed.visibility[id] === 'boolean') {
        visibility[id] = parsed.visibility[id];
      }
    }
    return {
      order: cleanedOrder,
      visibility,
      activePreset: parsed.activePreset || 'custom',
      icebergDimMode: Boolean(parsed.icebergDimMode),
    };
  } catch {
    return null;
  }
}

function persistLayers(state: {
  order: MandalaLayerId[];
  visibility: LayerVisibilityMap;
  activePreset: MandalaPresetId;
  icebergDimMode: boolean;
}) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

export type GraphicsQualityMode = 'auto' | 'high' | 'eco';

export interface MandalaLayersState {
  order: MandalaLayerId[];
  visibility: LayerVisibilityMap;
  activePreset: MandalaPresetId;
  /** 5% 冰山反差模式：將外圍 95% 結構保留輪廓但暗化淡出，突顯市面教學僅涵蓋冰山一角 */
  icebergDimMode: boolean;
  /** WebGL 畫質／動態降 DPR 檔位（壹-11） */
  graphicsQuality: GraphicsQualityMode;
  toggleLayer: (id: MandalaLayerId) => void;
  moveLayer: (id: MandalaLayerId, dir: -1 | 1) => void;
  applyPreset: (preset: Exclude<MandalaPresetId, 'custom'>) => void;
  resetOrder: () => void;
  setGraphicsQuality: (mode: GraphicsQualityMode) => void;
}

const persisted = loadPersistedLayers();

export const useMandalaLayersStore = create<MandalaLayersState>((set, get) => ({
  order: persisted?.order ?? [...DEFAULT_LAYER_ORDER],
  visibility: persisted?.visibility ?? { ...PRESET_VISIBILITY.ultimate },
  activePreset: persisted?.activePreset ?? 'ultimate',
  icebergDimMode: persisted?.icebergDimMode ?? false,
  graphicsQuality: 'auto',

  toggleLayer: (id) => {
    const nextVis = { ...get().visibility, [id]: !get().visibility[id] };
    const next = {
      order: get().order,
      visibility: nextVis,
      activePreset: 'custom' as MandalaPresetId,
      icebergDimMode: false,
    };
    persistLayers(next);
    set(next);
  },

  moveLayer: (id, dir) => {
    const meta = MANDALA_LAYER_META[id];
    if (!meta.isRingBand) return;
    const order = [...get().order];
    const idx = order.indexOf(id);
    if (idx < 0) return;
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= order.length) return;
    if (!MANDALA_LAYER_META[order[targetIdx]].isRingBand) return;
    [order[idx], order[targetIdx]] = [order[targetIdx], order[idx]];
    const next = {
      order,
      visibility: get().visibility,
      activePreset: get().activePreset,
      icebergDimMode: get().icebergDimMode,
    };
    persistLayers(next);
    set(next);
  },

  applyPreset: (preset) => {
    const next = {
      order: get().order,
      visibility: { ...PRESET_VISIBILITY[preset] },
      activePreset: preset as MandalaPresetId,
      icebergDimMode: preset === 'iceberg',
    };
    persistLayers(next);
    set(next);
  },

  resetOrder: () => {
    const next = {
      order: [...DEFAULT_LAYER_ORDER],
      visibility: get().visibility,
      activePreset: get().activePreset,
      icebergDimMode: get().icebergDimMode,
    };
    persistLayers(next);
    set(next);
  },

  setGraphicsQuality: (graphicsQuality) => set({ graphicsQuality }),
}));
