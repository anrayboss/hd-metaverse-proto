import { create } from 'zustand';
import initialConfig from '../data/sceneConfig.json';
import { IS_DEV_SERVER } from '../utils/appMode';

const PLAYER_PALETTE_STORAGE_KEY = 'hd_user_palette_v1';

function extractPaletteColors(cfg: Partial<SceneConfig>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(cfg)) {
    if (k.startsWith('color') && typeof v === 'string') {
      out[k] = v;
    }
  }
  return out;
}

function loadPlayerPalette(): Partial<SceneConfig> {
  if (IS_DEV_SERVER || typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PLAYER_PALETTE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const valid: Partial<SceneConfig> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (k.startsWith('color') && typeof v === 'string') {
        (valid as Record<string, string>)[k] = v;
      }
    }
    return valid;
  } catch {
    return {};
  }
}

function savePlayerPalette(cfg: SceneConfig): void {
  if (IS_DEV_SERVER || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      PLAYER_PALETTE_STORAGE_KEY,
      JSON.stringify(extractPaletteColors(cfg))
    );
  } catch {
    // ignore storage errors
  }
}

export interface SceneConfig {
  // 地板與曼陀羅
  floorY: number;
  floorDepth: number;
  gateDividerWidth: number;
  ringLabelY: number;
  ringLabelFontScale: number;
  planetSymbolSize: number;
  hexagramBaseY: number;
  hexagramY: number;
  hexagramScale: number;
  gateNumberY: number;
  gateNumberSize: number;
  gateNumberFontWeight: number;
  gateNumberStrokeWidth: number;
  gateNumberRingWidth: number;
  gateRingNumberY: number;
  baseTextY: number;
  baseTextSize: number;
  centerMarkerY: number;
  centerMarkerScale: number;
  centerMarkerLabelScale: number;
  centerTopGateShowMaxY: number;
  codonTokenY: number;
  avatarMinY: number;
  // 1/64 閘門走廊
  corridorWallHeight: number;
  corridorWallOpacity: number;
  corridorCameraY: number;
  corridorWalkSpeed: number;
  corridorStationScale: number;
  // 中庭人體圖與九中心
  bodyGraphFlatY: number;
  bodyGraphScale: number;
  bodyGraphAtriumRadius: number;
  centerEmissiveDefined: number;
  centerInteriorOpacity: number;
  centerInteriorLight: number;
  centerWallOutset: number;
  bodyGraphGateNumSize: number;
  bodyGraphGateExtrude: number;
  macroSpaceOpacity: number;
  macroWallGateNumSize: number;
  macroAvatarScale: number;
  macroCameraDist: number;
  // Zen HD 兩側平面純文字（Gate 16 管線外：能量區塊；Gate 35 管線外：模式）
  zenLabelSize: number;
  zenLabelOffsetX: number;
  zenLabelOffsetZ: number;
  zenLabelY: number;
  // 通道管線與匯流點
  channelRadius: number;
  channelActiveRadius: number;
  channelInsideRadius: number;
  channelPulseSize: number;
  channelPulseSpeed: number;
  channelRingOpacity: number;
  junctionSphereRadius: number;
  rootSideChannelOffsetZ: number;
  throatTopChannelOffsetZ: number;
  gate55ChannelOffsetZ: number;
  gate28ChannelOffsetZ: number;
  // 微中子流場
  neutrinoPointSize: number;
  neutrinoOpacity: number;
  neutrinoRotSpeed: number;
  neutrinoArcHeight: number;
  neutrinoPulseScale: number;
  // 光影與鏡頭
  ambientIntensity: number;
  directionalIntensity: number;
  centerPointLightIntensity: number;
  fogDensity: number;
  birdEyeHeight: number;
  icebergZoomRadiusRatio: number;
  bodyGraphCamY: number;
  bodyGraphCamZ: number;
  freeRoamSpeed: number;
  freeRoamSprintMultiplier: number;
  interiorFlySpeed: number;
  interiorSprintSpeed: number;
  avatarShadowMaxHeight: number;
  // 開放世界地圖預覽線（楚門穹頂＋中央自性廣場＋三大板塊）
  worldMapRadius: number;
  worldMapLineOpacity: number;
  // 待機電影模式
  idleTimeoutSec: number;
  idleOrbitSpeed: number;
  idleVerticalSpeed: number;
  idleVerticalAmp: number;
  idleCameraDistMin: number;
  idleCameraDistMax: number;
  idleZoomSpeed: number;
  // 介面字體尺寸
  studioFontSize: number;
  chartPanelFontSize: number;
  // 全站調色盤（2D 本命圖 / 2D 基礎曼陀羅 / 3D 元宇宙共用）
  colorDesign: string;
  colorPersonality: string;
  colorBoth: string;
  colorActiveGateBg: string;
  colorFloorLight: string;
  colorGridStroke: string;
  colorCircleDefined: string;
  colorCircleUndefined: string;
  colorChannelActive: string;
  colorChannelInactive: string;
  colorBodyGraphCenterDefined: string;
  colorBodyGraphGateDefined: string;
  colorBodyGraphGateUndefined: string;
  colorCenterHead: string;
  colorCenterAjna: string;
  colorCenterThroat: string;
  colorCenterG: string;
  colorCenterEgo: string;
  colorCenterSolar: string;
  colorCenterSpleen: string;
  colorCenterSacral: string;
  colorCenterRoot: string;
  colorQuadInitiation: string;
  colorQuadCivilization: string;
  colorQuadDuality: string;
  colorQuadMutation: string;
  /** 冰山滾軸純水藍色（可於前端調色盤與開發者調色盤自訂） */
  colorIceberg: string;
  // 3D 人體圖閘門數字自訂水平偏移 [dx, dz]（可於前端滑鼠拖曳調整並寫回 JSON）
  gateDigitOffsets: Record<string, [number, number]>;
  // 調參面板與調色盤資料夾自訂順序（長按資料夾標題上下拖曳調整，並隨「寫回本機 JSON」持久化）
  studioFolderOrder: string[];
  paletteFolderOrder: string[];
}

export interface HoveredRulerInfo {
  name: string;
  size: [number, number, number];
  position: [number, number, number];
  /** 鏡頭與物件中心之三軸絕對距離 [ΔX, ΔY, ΔZ]（公尺） */
  cameraDelta: [number, number, number];
  /** 鏡頭與物件中心之直線距離（公尺） */
  cameraDistance: number;
  /** 金探子當下世界座標 [X, Y, Z]（公尺） */
  avatarPosition: [number, number, number];
  /** 金探子與物件中心之三軸絕對距離 [ΔX, ΔY, ΔZ]（公尺） */
  avatarDelta: [number, number, number];
  /** 金探子與物件中心之直線距離（公尺） */
  avatarDistance: number;
  clientX: number;
  clientY: number;
}

interface SceneConfigState {
  config: SceneConfig;
  savedConfig: SceneConfig;
  showRuler: boolean;
  showWorldMapPreview: boolean;
  hoveredRuler: HoveredRulerInfo | null;
  editGateDigits: boolean;
  isDraggingGateDigit: boolean;
  saveStatus: string;
  setConfig: (partial: Partial<SceneConfig>) => void;
  setShowRuler: (show: boolean) => void;
  setShowWorldMapPreview: (show: boolean) => void;
  toggleWorldMapPreview: () => void;
  setHoveredRuler: (info: HoveredRulerInfo | null) => void;
  setEditGateDigits: (enabled: boolean) => void;
  setIsDraggingGateDigit: (dragging: boolean) => void;
  setGateDigitOffset: (gateNum: number, dx: number, dz: number) => void;
  resetGateDigitOffsets: () => void;
  resetPalette: () => void;
  resetConfig: () => void;
  saveToLocalFile: () => Promise<void>;
}

const rawInitial = initialConfig as unknown as Partial<SceneConfig>;
export const DEFAULT_SCENE_CONFIG: SceneConfig = {
  ...(rawInitial as SceneConfig),
  ringLabelFontScale: rawInitial.ringLabelFontScale ?? 1.0,
  planetSymbolSize: rawInitial.planetSymbolSize ?? 2.1,
  centerMarkerLabelScale: rawInitial.centerMarkerLabelScale ?? 0.8,
  centerTopGateShowMaxY: rawInitial.centerTopGateShowMaxY ?? 5,
  avatarShadowMaxHeight: rawInitial.avatarShadowMaxHeight ?? 2.0,
  worldMapRadius: rawInitial.worldMapRadius ?? 900,
  worldMapLineOpacity: rawInitial.worldMapLineOpacity ?? 0.75,
  gate55ChannelOffsetZ: rawInitial.gate55ChannelOffsetZ ?? 0,
  gate28ChannelOffsetZ: rawInitial.gate28ChannelOffsetZ ?? 0,
  macroSpaceOpacity: rawInitial.macroSpaceOpacity ?? 0.34,
  macroWallGateNumSize: rawInitial.macroWallGateNumSize ?? 0.36,
  macroAvatarScale: rawInitial.macroAvatarScale ?? 0.24,
  macroCameraDist: rawInitial.macroCameraDist ?? 3.6,
  zenLabelSize: rawInitial.zenLabelSize ?? 1.45,
  zenLabelOffsetX: rawInitial.zenLabelOffsetX ?? 12.8,
  zenLabelOffsetZ: rawInitial.zenLabelOffsetZ ?? -3.2,
  zenLabelY: rawInitial.zenLabelY ?? 0.28,
  gateNumberFontWeight: rawInitial.gateNumberFontWeight ?? 900,
  gateNumberStrokeWidth: rawInitial.gateNumberStrokeWidth ?? 4.5,
  gateNumberRingWidth: rawInitial.gateNumberRingWidth ?? 4.4,
  icebergZoomRadiusRatio: rawInitial.icebergZoomRadiusRatio ?? 2.15,
  colorIceberg: rawInitial.colorIceberg ?? '#38bdf8',
  gateDigitOffsets: { ...(rawInitial.gateDigitOffsets ?? {}) },
  studioFolderOrder: Array.isArray(rawInitial.studioFolderOrder)
    ? [...rawInitial.studioFolderOrder]
    : [],
  paletteFolderOrder: Array.isArray(rawInitial.paletteFolderOrder)
    ? [...rawInitial.paletteFolderOrder]
    : [],
};

const initialPlayerPalette = loadPlayerPalette();

export const useSceneConfigStore = create<SceneConfigState>((set, get) => ({
  config: {
    ...DEFAULT_SCENE_CONFIG,
    ...initialPlayerPalette,
    gateDigitOffsets: { ...DEFAULT_SCENE_CONFIG.gateDigitOffsets },
    studioFolderOrder: [...DEFAULT_SCENE_CONFIG.studioFolderOrder],
    paletteFolderOrder: [...DEFAULT_SCENE_CONFIG.paletteFolderOrder],
  },
  savedConfig: {
    ...DEFAULT_SCENE_CONFIG,
    gateDigitOffsets: { ...DEFAULT_SCENE_CONFIG.gateDigitOffsets },
    studioFolderOrder: [...DEFAULT_SCENE_CONFIG.studioFolderOrder],
    paletteFolderOrder: [...DEFAULT_SCENE_CONFIG.paletteFolderOrder],
  },
  showRuler: false,
  showWorldMapPreview: false,
  hoveredRuler: null,
  editGateDigits: false,
  isDraggingGateDigit: false,
  saveStatus: '',

  setConfig: (partial) =>
    set((state) => {
      const nextConfig = { ...state.config, ...partial };
      if (!IS_DEV_SERVER && Object.keys(partial).some((k) => k.startsWith('color'))) {
        savePlayerPalette(nextConfig);
      }
      return { config: nextConfig };
    }),

  resetPalette: () =>
    set((state) => {
      const defaults = extractPaletteColors(DEFAULT_SCENE_CONFIG);
      const nextConfig = { ...state.config, ...defaults } as SceneConfig;
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.removeItem(PLAYER_PALETTE_STORAGE_KEY);
        } catch {
          // ignore
        }
      }
      return { config: nextConfig, saveStatus: '已重設調色盤為預設值' };
    }),

  setShowRuler: (showRuler) => set({ showRuler, hoveredRuler: showRuler ? get().hoveredRuler : null }),

  setShowWorldMapPreview: (showWorldMapPreview) => set({ showWorldMapPreview }),

  toggleWorldMapPreview: () => set((state) => ({ showWorldMapPreview: !state.showWorldMapPreview })),

  setHoveredRuler: (hoveredRuler) => set({ hoveredRuler }),

  setEditGateDigits: (editGateDigits) =>
    set({ editGateDigits, isDraggingGateDigit: editGateDigits ? get().isDraggingGateDigit : false }),

  setIsDraggingGateDigit: (isDraggingGateDigit) => set({ isDraggingGateDigit }),

  setGateDigitOffset: (gateNum, dx, dz) =>
    set((state) => ({
      config: {
        ...state.config,
        gateDigitOffsets: {
          ...state.config.gateDigitOffsets,
          [String(gateNum)]: [Number(dx.toFixed(3)), Number(dz.toFixed(3))],
        },
      },
    })),

  resetGateDigitOffsets: () =>
    set((state) => ({
      config: {
        ...state.config,
        gateDigitOffsets: {},
      },
      saveStatus: '↩️ 已清除全部閘門數字手動偏移',
    })),

  resetConfig: () =>
    set((state) => ({
      config: {
        ...state.savedConfig,
        gateDigitOffsets: { ...state.savedConfig.gateDigitOffsets },
        studioFolderOrder: [...state.savedConfig.studioFolderOrder],
        paletteFolderOrder: [...state.savedConfig.paletteFolderOrder],
      },
      saveStatus: '已還原至已儲存數值',
    })),

  saveToLocalFile: async () => {
    try {
      const current: SceneConfig = {
        ...get().config,
        gateDigitOffsets: { ...get().config.gateDigitOffsets },
        studioFolderOrder: [...get().config.studioFolderOrder],
        paletteFolderOrder: [...get().config.paletteFolderOrder],
      };
      const res = await fetch('/__save-scene-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(current),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      set({
        savedConfig: { ...current, gateDigitOffsets: { ...current.gateDigitOffsets } },
        saveStatus: '✅ 已寫回 src/data/sceneConfig.json',
      });
    } catch {
      set({ saveStatus: '⚠️ 僅限本機 npm run dev 模式寫檔' });
    }
    setTimeout(() => set({ saveStatus: '' }), 3000);
  },
}));
