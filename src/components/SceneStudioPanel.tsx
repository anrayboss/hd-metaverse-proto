import { useEffect, useMemo, useRef, useState } from 'react';
import { LevaPanel, button, folder, useControls, useCreateStore } from 'leva';
import {
  DEFAULT_SCENE_CONFIG,
  SceneConfig,
  useSceneConfigStore,
} from '../store/useSceneConfigStore';
import { DisplayMode, useWorldStore } from '../store/useWorldStore';
import { useViewStore } from '../store/useViewStore';
import { IS_DEV_SERVER } from '../utils/appMode';

const DISPLAY_MODES: Array<{ id: DisplayMode; label: string; short: string }> = [
  { id: 'bodygraph-2d', label: '2D 本命圖', short: '2D 本命圖' },
  { id: 'mandala-2d', label: '2D 基礎曼陀羅', short: '基礎曼陀羅' },
  { id: 'universe-3d', label: '3D 元宇宙', short: '3D 元宇宙' },
];

function DisplayModeDockPanel({ fontSize }: { fontSize: number }) {
  const displayMode = useWorldStore((s) => s.displayMode);
  const setDisplayMode = useWorldStore((s) => s.setDisplayMode);
  const stepDisplayMode = useWorldStore((s) => s.stepDisplayMode);
  const [expanded, setExpanded] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const activeIdx = Math.max(
    0,
    DISPLAY_MODES.findIndex((m) => m.id === displayMode)
  );
  const current = DISPLAY_MODES[activeIdx];

  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    let lastWheelAt = 0;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const now = performance.now();
      if (now - lastWheelAt < 140) return;
      lastWheelAt = now;
      // 向上滾進階（2D → 曼陀羅 → 3D），向下滾退回
      stepDisplayMode(e.deltaY < 0 ? 1 : -1);
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [stepDisplayMode]);

  return (
    <div
      ref={panelRef}
      className="dock-mode-panel"
      style={{ fontSize: `${Math.max(11, fontSize)}px` }}
      title="滑鼠滾輪或展開拖曳切換：2D 本命圖 ↔ 2D 基礎曼陀羅 ↔ 3D 元宇宙"
    >
      <button
        type="button"
        className="dock-mode-panel__head"
        style={{ fontSize: `${Math.max(11, fontSize)}px` }}
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
      >
        <span className="dock-mode-panel__title">
          <span>{expanded ? '▼' : '▶'}</span>
          <span>🧭 檢視模式</span>
        </span>
        <span className="dock-mode-panel__badge">{current.short}</span>
      </button>

      {expanded && (
        <div className="dock-mode-panel__body">
          <input
            type="range"
            className="hd-var-slider"
            min={0}
            max={2}
            step={1}
            value={activeIdx}
            onChange={(e) => {
              const target = DISPLAY_MODES[Number(e.target.value)];
              if (target) setDisplayMode(target.id);
            }}
            aria-label="切換 2D 本命圖、2D 基礎曼陀羅、3D 元宇宙"
          />
          <div className="hd-var-ticks">
            {DISPLAY_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`hd-var-tick ${displayMode === m.id ? 'hd-var-tick--active' : ''}`}
                onClick={() => setDisplayMode(m.id)}
              >
                {m.short}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const PALETTE_KEYS = [
  'colorDesign',
  'colorPersonality',
  'colorBoth',
  'colorActiveGateBg',
  'colorFloorLight',
  'colorGridStroke',
  'colorCircleDefined',
  'colorCircleUndefined',
  'colorChannelActive',
  'colorChannelInactive',
  'colorBodyGraphCenterDefined',
  'colorBodyGraphGateDefined',
  'colorBodyGraphGateUndefined',
  'colorCenterHead',
  'colorCenterAjna',
  'colorCenterThroat',
  'colorCenterG',
  'colorCenterEgo',
  'colorCenterSolar',
  'colorCenterSpleen',
  'colorCenterSacral',
  'colorCenterRoot',
  'colorQuadInitiation',
  'colorQuadCivilization',
  'colorQuadDuality',
  'colorQuadMutation',
  'colorIceberg',
] as const;

type PaletteKey = (typeof PALETTE_KEYS)[number];
type StudioNumericKey = Exclude<
  keyof SceneConfig,
  | PaletteKey
  | 'gateDigitOffsets'
  | 'studioFolderOrder'
  | 'paletteFolderOrder'
  | 'rootSideChannelOffsetZ'
  | 'throatTopChannelOffsetZ'
  | 'gate55ChannelOffsetZ'
  | 'hexagramBaseY'
  | 'hexagramY'
  | 'gateNumberY'
>;

interface ParamSpec {
  min: number;
  max: number;
  step: number;
  label: string;
}

/**
 * 所有場景數值參數規格（不傳 min/max 給 Leva 以取消 slider bar，
 * 改由滑鼠移至參數上直接滾輪微調＋原生拖曳／鍵盤輸入，並依此表安全 clamp）
 */
const STUDIO_PARAM_SPECS: Record<StudioNumericKey, ParamSpec> = {
  // 介面字體
  studioFontSize: { min: 9, max: 18, step: 0.5, label: '調參面板字體 (px)' },
  chartPanelFontSize: { min: 10, max: 20, step: 0.5, label: '跑圖面板字體 (px)' },
  // 地板與曼陀羅
  floorY: { min: -4, max: 2, step: 0.05, label: '地板高度 Y' },
  floorDepth: { min: 0.4, max: 8, step: 0.1, label: '圓盤厚度' },
  gateDividerWidth: { min: 0.5, max: 10, step: 0.2, label: '閘門分隔線粗細' },
  ringLabelY: { min: 0, max: 4, step: 0.05, label: '象限/神格/星座/八卦 Y' },
  ringLabelFontScale: { min: 0.4, max: 2.0, step: 0.05, label: '象限/神格/星座/八卦字體' },
  planetSymbolSize: { min: 0.8, max: 3.6, step: 0.05, label: '星體符號大小' },
  hexagramScale: { min: 0.4, max: 2.5, step: 0.05, label: '卦象縮放' },
  gateNumberSize: { min: 0.6, max: 3, step: 0.05, label: '數字大小' },
  gateNumberFontWeight: { min: 100, max: 900, step: 100, label: '閘門環字重' },
  gateNumberStrokeWidth: { min: 0, max: 12, step: 0.5, label: '閘門環外描邊' },
  gateNumberRingWidth: { min: 2.5, max: 9.0, step: 0.2, label: '閘門環寬度' },
  gateRingNumberY: { min: 0, max: 5, step: 0.05, label: '第4層數字環 Y' },
  baseTextY: { min: 0, max: 4, step: 0.05, label: '鹼基文字 Y' },
  baseTextSize: { min: 0.5, max: 2.5, step: 0.05, label: '鹼基字大小' },
  centerMarkerY: { min: 0, max: 5, step: 0.05, label: '外環立體中心 Y' },
  centerMarkerScale: { min: 0.4, max: 2.5, step: 0.05, label: '外環立體中心尺寸' },
  centerMarkerLabelScale: { min: 0.2, max: 2.0, step: 0.05, label: '外環中心英文大小' },
  centerTopGateShowMaxY: { min: 1, max: 30, step: 0.5, label: '上蓋閘門顯隱高度 Y' },
  codonTokenY: { min: 0, max: 5, step: 0.05, label: '密碼子環 Token Y' },
  avatarMinY: { min: 0, max: 5, step: 0.05, label: '金探子最低高度 Y' },
  // 人體圖與九中心
  bodyGraphFlatY: { min: -1, max: 3, step: 0.02, label: '躺平人體圖 Y' },
  bodyGraphScale: { min: 0.4, max: 2.2, step: 0.02, label: '人體圖縮放' },
  bodyGraphAtriumRadius: { min: 14, max: 26, step: 0.2, label: '中庭底板半徑' },
  centerEmissiveDefined: { min: 0, max: 1.5, step: 0.02, label: '定義中心發光' },
  centerInteriorOpacity: { min: 0.15, max: 1, step: 0.02, label: '室內牆透明度' },
  centerInteriorLight: { min: 0, max: 12, step: 0.2, label: '室內點光強度' },
  centerWallOutset: { min: 0, max: 0.4, step: 0.01, label: '中心外牆延伸厚度' },
  bodyGraphGateNumSize: { min: 0.35, max: 2.0, step: 0.04, label: '閘門數字大小' },
  bodyGraphGateExtrude: { min: 0.04, max: 0.8, step: 0.02, label: '定義閘門突出高度' },
  macroSpaceOpacity: { min: 0.08, max: 0.9, step: 0.02, label: '飛入空間半透明濃度' },
  macroWallGateNumSize: { min: 0.16, max: 1.0, step: 0.02, label: '內牆閘門數字大小' },
  macroAvatarScale: { min: 0.1, max: 0.6, step: 0.02, label: '房內金探子縮放' },
  macroCameraDist: { min: 1.5, max: 10.0, step: 0.2, label: '傳送進入鏡頭距離' },
  zenLabelSize: { min: 0.6, max: 3.5, step: 0.05, label: 'ZenHD 側標字級' },
  zenLabelOffsetX: { min: 6, max: 24, step: 0.2, label: 'ZenHD 側標左右距' },
  zenLabelOffsetZ: { min: -14, max: 14, step: 0.2, label: 'ZenHD 側標前後偏移' },
  zenLabelY: { min: 0.05, max: 4.0, step: 0.05, label: 'ZenHD 側標高度' },
  // 通道管線與匯流點
  channelRadius: { min: 0.06, max: 0.8, step: 0.01, label: '一般通道管徑' },
  channelActiveRadius: { min: 0.08, max: 1.0, step: 0.01, label: '定義通道管徑' },
  channelInsideRadius: { min: 0.2, max: 1.5, step: 0.02, label: '管內穿梭管徑' },
  channelPulseSize: { min: 0.05, max: 0.8, step: 0.02, label: '微中子光點大小' },
  channelPulseSpeed: { min: 0.05, max: 2.0, step: 0.05, label: '微中子流速' },
  channelRingOpacity: { min: 0, max: 1, step: 0.02, label: '管內導光環濃度' },
  junctionSphereRadius: { min: 0.1, max: 0.9, step: 0.02, label: '34/10 匯流點半徑' },
  gate28ChannelOffsetZ: { min: -3.0, max: 3.0, step: 0.05, label: '28 閘門管子位移 Z' },
  // 1/64 閘門走廊
  corridorWallHeight: { min: 2, max: 14, step: 0.2, label: '透明牆高度' },
  corridorWallOpacity: { min: 0.02, max: 0.6, step: 0.02, label: '透明牆濃度' },
  corridorCameraY: { min: 1.2, max: 6, step: 0.05, label: '走廊視角高度' },
  corridorWalkSpeed: { min: 4, max: 40, step: 1, label: '走廊移動速度' },
  corridorStationScale: { min: 0.4, max: 2.0, step: 0.05, label: '8 站物件縮放' },
  // 微中子流場
  neutrinoPointSize: { min: 0.08, max: 1.2, step: 0.02, label: '粒子大小' },
  neutrinoOpacity: { min: 0, max: 1, step: 0.02, label: '粒子透明度' },
  neutrinoRotSpeed: { min: 0, max: 0.15, step: 0.002, label: '旋轉速度' },
  neutrinoArcHeight: { min: 0, max: 40, step: 1, label: '太陽弧線高度' },
  neutrinoPulseScale: { min: 0.1, max: 2.5, step: 0.05, label: '太陽飛球大小' },
  // 光影與鏡頭
  ambientIntensity: { min: 0.2, max: 3.5, step: 0.05, label: '環境光強度' },
  directionalIntensity: { min: 0.2, max: 3.5, step: 0.05, label: '方向光強度' },
  centerPointLightIntensity: { min: 0, max: 12, step: 0.2, label: '中庭頂光強度' },
  fogDensity: { min: 0, max: 0.008, step: 0.0002, label: '迷霧濃度' },
  birdEyeHeight: { min: 120, max: 380, step: 2, label: '鳥瞰高度' },
  icebergZoomRadiusRatio: { min: 1.2, max: 3.5, step: 0.05, label: '冰山推拉倍率' },
  bodyGraphCamY: { min: 10, max: 90, step: 1, label: '人體圖鏡頭 Y' },
  bodyGraphCamZ: { min: 0.1, max: 60, step: 1, label: '人體圖鏡頭 Z' },
  // 金探子飛行與衝刺
  freeRoamSpeed: { min: 4, max: 120, step: 1, label: '外部飛行速度' },
  freeRoamSprintMultiplier: { min: 1.0, max: 5.0, step: 0.05, label: '外部衝刺倍率 (Shift)' },
  interiorFlySpeed: { min: 1.0, max: 20.0, step: 0.2, label: '室內飛行速度' },
  interiorSprintSpeed: { min: 2.0, max: 35.0, step: 0.5, label: '室內衝刺速度 (Shift)' },
  avatarShadowMaxHeight: { min: 0.5, max: 8.0, step: 0.2, label: '離地陰影顯現高度 (m)' },
  // 開放世界地圖預覽
  worldMapRadius: { min: 750, max: 1000, step: 25, label: '世界地圖半徑 (m)' },
  worldMapLineOpacity: { min: 0, max: 1, step: 0.05, label: '地圖預覽線濃度' },
  // 待機電影模式
  idleTimeoutSec: { min: 10, max: 600, step: 5, label: '閒置觸發秒數' },
  idleOrbitSpeed: { min: 0.02, max: 1.0, step: 0.02, label: '水平旋轉速度' },
  idleVerticalSpeed: { min: 0, max: 1.0, step: 0.02, label: '垂直起伏速度' },
  idleVerticalAmp: { min: 0, max: 0.6, step: 0.02, label: '垂直起伏幅度' },
  idleCameraDistMin: { min: 1.5, max: 40, step: 0.2, label: '最近距離下限 (m)' },
  idleCameraDistMax: { min: 2.0, max: 80, step: 0.5, label: '最遠距離上限 (m)' },
  idleZoomSpeed: { min: 0, max: 1.0, step: 0.02, label: '距離推拉速度' },
};

const STUDIO_NUMERIC_KEYS = Object.keys(STUDIO_PARAM_SPECS) as StudioNumericKey[];
const STUDIO_KEY_SET = new Set<string>(STUDIO_NUMERIC_KEYS);

function numCtrl(key: StudioNumericKey) {
  const spec = STUDIO_PARAM_SPECS[key];
  // 不傳 min/max 讓 Leva 取消 slider bar，保留精簡數字框＋拖曳＋本元件滾輪微調
  return {
    value: DEFAULT_SCENE_CONFIG[key],
    step: spec.step,
    label: spec.label,
  };
}

function pickStudioValues(cfg: SceneConfig): Record<StudioNumericKey, number> {
  const out = {} as Record<StudioNumericKey, number>;
  for (const k of STUDIO_NUMERIC_KEYS) {
    out[k] = cfg[k];
  }
  return out;
}

function pickPaletteValues(cfg: SceneConfig): Record<PaletteKey, string> {
  const out = {} as Record<PaletteKey, string>;
  for (const k of PALETTE_KEYS) {
    out[k] = cfg[k];
  }
  return out;
}

function extractParamKeyFromId(id: string | null | undefined): StudioNumericKey | null {
  if (!id) return null;
  const lastSegment = id.split('.').pop() ?? id;
  return STUDIO_KEY_SET.has(lastSegment) ? (lastSegment as StudioNumericKey) : null;
}

export function SceneStudioPanel() {
  const displayMode = useWorldStore((s) => s.displayMode);
  const interiorSpace = useWorldStore((s) => s.interiorSpace);
  const exitInteriorSpace = useWorldStore((s) => s.exitInteriorSpace);
  const setConfig = useSceneConfigStore((s) => s.setConfig);
  const showRuler = useSceneConfigStore((s) => s.showRuler);
  const setShowRuler = useSceneConfigStore((s) => s.setShowRuler);
  const showWorldMapPreview = useSceneConfigStore((s) => s.showWorldMapPreview);
  const toggleWorldMapPreview = useSceneConfigStore((s) => s.toggleWorldMapPreview);
  const hoveredRuler = useSceneConfigStore((s) => s.hoveredRuler);
  const saveToLocalFile = useSceneConfigStore((s) => s.saveToLocalFile);
  const resetPalette = useSceneConfigStore((s) => s.resetPalette);
  const saveStatus = useSceneConfigStore((s) => s.saveStatus);
  const studioFontSize = useSceneConfigStore((s) => s.config.studioFontSize);
  const studioFolderOrder = useSceneConfigStore((s) => s.config.studioFolderOrder);
  const paletteFolderOrder = useSceneConfigStore((s) => s.config.paletteFolderOrder);

  const gearOpen = useViewStore((s) => s.activeTopLeftMenu === 'studio');
  const toggleTopLeftMenu = useViewStore((s) => s.toggleTopLeftMenu);
  const [activeLevaPanel, setActiveLevaPanel] = useState<'studio' | 'palette' | null>(null);
  const studioWrapRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);

  // 用 useState 鎖定 store 參考，使其生命週期與 useControls 內部 useState 一致，避免 Vite HMR 時不同步導致面板變空隱藏
  const rawStudioStore = useCreateStore();
  const rawPaletteStore = useCreateStore();
  const [studioStore] = useState(() => rawStudioStore);
  const [paletteStore] = useState(() => rawPaletteStore);

  const [studioValues, setStudio] = useControls(
    () => ({
      '介面字體': folder(
        {
          studioFontSize: numCtrl('studioFontSize'),
          chartPanelFontSize: numCtrl('chartPanelFontSize'),
        },
        { collapsed: true }
      ),
      '地板與曼陀羅': folder(
        {
          floorY: numCtrl('floorY'),
          floorDepth: numCtrl('floorDepth'),
          gateDividerWidth: numCtrl('gateDividerWidth'),
          ringLabelY: numCtrl('ringLabelY'),
          ringLabelFontScale: numCtrl('ringLabelFontScale'),
          planetSymbolSize: numCtrl('planetSymbolSize'),
          hexagramScale: numCtrl('hexagramScale'),
          gateNumberSize: numCtrl('gateNumberSize'),
          gateNumberFontWeight: numCtrl('gateNumberFontWeight'),
          gateNumberStrokeWidth: numCtrl('gateNumberStrokeWidth'),
          gateNumberRingWidth: numCtrl('gateNumberRingWidth'),
          gateRingNumberY: numCtrl('gateRingNumberY'),
          baseTextY: numCtrl('baseTextY'),
          baseTextSize: numCtrl('baseTextSize'),
          centerMarkerY: numCtrl('centerMarkerY'),
          centerMarkerScale: numCtrl('centerMarkerScale'),
          centerMarkerLabelScale: numCtrl('centerMarkerLabelScale'),
          centerTopGateShowMaxY: numCtrl('centerTopGateShowMaxY'),
          codonTokenY: numCtrl('codonTokenY'),
          avatarMinY: numCtrl('avatarMinY'),
        },
        { collapsed: true }
      ),
      '人體圖與九中心': folder(
        {
          bodyGraphFlatY: numCtrl('bodyGraphFlatY'),
          bodyGraphScale: numCtrl('bodyGraphScale'),
          bodyGraphAtriumRadius: numCtrl('bodyGraphAtriumRadius'),
          centerEmissiveDefined: numCtrl('centerEmissiveDefined'),
          centerInteriorOpacity: numCtrl('centerInteriorOpacity'),
          centerInteriorLight: numCtrl('centerInteriorLight'),
          centerWallOutset: numCtrl('centerWallOutset'),
          bodyGraphGateNumSize: numCtrl('bodyGraphGateNumSize'),
          bodyGraphGateExtrude: numCtrl('bodyGraphGateExtrude'),
          macroSpaceOpacity: numCtrl('macroSpaceOpacity'),
          macroWallGateNumSize: numCtrl('macroWallGateNumSize'),
          macroAvatarScale: numCtrl('macroAvatarScale'),
          macroCameraDist: numCtrl('macroCameraDist'),
          zenLabelSize: numCtrl('zenLabelSize'),
          zenLabelOffsetX: numCtrl('zenLabelOffsetX'),
          zenLabelOffsetZ: numCtrl('zenLabelOffsetZ'),
          zenLabelY: numCtrl('zenLabelY'),
        },
        { collapsed: true }
      ),
      '通道管線與匯流點': folder(
        {
          channelRadius: numCtrl('channelRadius'),
          channelActiveRadius: numCtrl('channelActiveRadius'),
          channelInsideRadius: numCtrl('channelInsideRadius'),
          channelPulseSize: numCtrl('channelPulseSize'),
          channelPulseSpeed: numCtrl('channelPulseSpeed'),
          channelRingOpacity: numCtrl('channelRingOpacity'),
          junctionSphereRadius: numCtrl('junctionSphereRadius'),
          gate28ChannelOffsetZ: numCtrl('gate28ChannelOffsetZ'),
        },
        { collapsed: true }
      ),
      '1/64 閘門走廊': folder(
        {
          corridorWallHeight: numCtrl('corridorWallHeight'),
          corridorWallOpacity: numCtrl('corridorWallOpacity'),
          corridorCameraY: numCtrl('corridorCameraY'),
          corridorWalkSpeed: numCtrl('corridorWalkSpeed'),
          corridorStationScale: numCtrl('corridorStationScale'),
        },
        { collapsed: true }
      ),
      '微中子流場': folder(
        {
          neutrinoPointSize: numCtrl('neutrinoPointSize'),
          neutrinoOpacity: numCtrl('neutrinoOpacity'),
          neutrinoRotSpeed: numCtrl('neutrinoRotSpeed'),
          neutrinoArcHeight: numCtrl('neutrinoArcHeight'),
          neutrinoPulseScale: numCtrl('neutrinoPulseScale'),
        },
        { collapsed: true }
      ),
      '光影與鏡頭': folder(
        {
          ambientIntensity: numCtrl('ambientIntensity'),
          directionalIntensity: numCtrl('directionalIntensity'),
          centerPointLightIntensity: numCtrl('centerPointLightIntensity'),
          fogDensity: numCtrl('fogDensity'),
          birdEyeHeight: numCtrl('birdEyeHeight'),
          icebergZoomRadiusRatio: numCtrl('icebergZoomRadiusRatio'),
          bodyGraphCamY: numCtrl('bodyGraphCamY'),
          bodyGraphCamZ: numCtrl('bodyGraphCamZ'),
        },
        { collapsed: true }
      ),
      '金探子飛行與衝刺': folder(
        {
          freeRoamSpeed: numCtrl('freeRoamSpeed'),
          freeRoamSprintMultiplier: numCtrl('freeRoamSprintMultiplier'),
          interiorFlySpeed: numCtrl('interiorFlySpeed'),
          interiorSprintSpeed: numCtrl('interiorSprintSpeed'),
          avatarShadowMaxHeight: numCtrl('avatarShadowMaxHeight'),
        },
        { collapsed: true }
      ),
      '開放世界地圖預覽': folder(
        {
          '🗺️ 切換大地圖預覽／隱藏': button(() => {
            useSceneConfigStore.getState().toggleWorldMapPreview();
          }),
          worldMapRadius: numCtrl('worldMapRadius'),
          worldMapLineOpacity: numCtrl('worldMapLineOpacity'),
        },
        { collapsed: true }
      ),
      '待機電影模式': folder(
        {
          idleTimeoutSec: numCtrl('idleTimeoutSec'),
          idleOrbitSpeed: numCtrl('idleOrbitSpeed'),
          idleVerticalSpeed: numCtrl('idleVerticalSpeed'),
          idleVerticalAmp: numCtrl('idleVerticalAmp'),
          idleCameraDistMin: numCtrl('idleCameraDistMin'),
          idleCameraDistMax: numCtrl('idleCameraDistMax'),
          idleZoomSpeed: numCtrl('idleZoomSpeed'),
        },
        { collapsed: true }
      ),
    }),
    { store: studioStore }
  );

  const [paletteValues, setPalette] = useControls(
    () => ({
      '核心啟動與畫布': folder(
        {
          colorDesign: { value: DEFAULT_SCENE_CONFIG.colorDesign, label: '無意識／品牌色' },
          colorPersonality: { value: DEFAULT_SCENE_CONFIG.colorPersonality, label: '意識深色' },
          colorBoth: { value: DEFAULT_SCENE_CONFIG.colorBoth, label: '紅黑雙重色' },
          colorActiveGateBg: { value: DEFAULT_SCENE_CONFIG.colorActiveGateBg, label: '定義閘門底色' },
          colorFloorLight: { value: DEFAULT_SCENE_CONFIG.colorFloorLight, label: '淺色底盤／畫布' },
          colorGridStroke: { value: DEFAULT_SCENE_CONFIG.colorGridStroke, label: '曼陀羅格線色' },
          colorCircleDefined: { value: DEFAULT_SCENE_CONFIG.colorCircleDefined, label: '2D 定義閘門圈' },
          colorCircleUndefined: { value: DEFAULT_SCENE_CONFIG.colorCircleUndefined, label: '2D 空白閘門圈' },
          colorChannelActive: { value: DEFAULT_SCENE_CONFIG.colorChannelActive, label: '3D 啟動通道色' },
          colorChannelInactive: { value: DEFAULT_SCENE_CONFIG.colorChannelInactive, label: '3D 空白通道色' },
          colorBodyGraphCenterDefined: {
            value: DEFAULT_SCENE_CONFIG.colorBodyGraphCenterDefined,
            label: '3D 定義中心色',
          },
          colorBodyGraphGateDefined: { value: DEFAULT_SCENE_CONFIG.colorBodyGraphGateDefined, label: '3D 定義閘門數字色 (備用)' },
          colorBodyGraphGateUndefined: { value: DEFAULT_SCENE_CONFIG.colorBodyGraphGateUndefined, label: '3D 人體圖閘門數字色' },
        },
        { collapsed: true }
      ),
      '九中心色碼': folder(
        {
          colorCenterHead: { value: DEFAULT_SCENE_CONFIG.colorCenterHead, label: '頭頂中心' },
          colorCenterAjna: { value: DEFAULT_SCENE_CONFIG.colorCenterAjna, label: '心智中心' },
          colorCenterThroat: { value: DEFAULT_SCENE_CONFIG.colorCenterThroat, label: '喉嚨中心' },
          colorCenterG: { value: DEFAULT_SCENE_CONFIG.colorCenterG, label: '自性中心' },
          colorCenterEgo: { value: DEFAULT_SCENE_CONFIG.colorCenterEgo, label: '心臟中心' },
          colorCenterSolar: { value: DEFAULT_SCENE_CONFIG.colorCenterSolar, label: '情緒中心' },
          colorCenterSpleen: { value: DEFAULT_SCENE_CONFIG.colorCenterSpleen, label: '脾臟中心' },
          colorCenterSacral: { value: DEFAULT_SCENE_CONFIG.colorCenterSacral, label: '薦骨中心' },
          colorCenterRoot: { value: DEFAULT_SCENE_CONFIG.colorCenterRoot, label: '根中心' },
        },
        { collapsed: true }
      ),
      '2D 四象限數字色': folder(
        {
          colorQuadInitiation: { value: DEFAULT_SCENE_CONFIG.colorQuadInitiation, label: '第一象限 起始' },
          colorQuadCivilization: { value: DEFAULT_SCENE_CONFIG.colorQuadCivilization, label: '第二象限 文明' },
          colorQuadDuality: { value: DEFAULT_SCENE_CONFIG.colorQuadDuality, label: '第三象限 二元' },
          colorQuadMutation: { value: DEFAULT_SCENE_CONFIG.colorQuadMutation, label: '第四象限 突變' },
          colorIceberg: { value: DEFAULT_SCENE_CONFIG.colorIceberg, label: '冰山滾軸色' },
        },
        { collapsed: true }
      ),
      '💾 儲存調色盤至 JSON': button(() => {
        void saveToLocalFile();
      }),
      '↩️ 重置調色盤': button(() => {
        const savedPalette = pickPaletteValues(useSceneConfigStore.getState().savedConfig);
        setPalette(savedPalette);
        setConfig(savedPalette);
        useSceneConfigStore.setState({ saveStatus: '↩️ 已還原已儲存調色盤' });
        setTimeout(() => useSceneConfigStore.setState({ saveStatus: '' }), 2200);
      }),
    }),
    { store: paletteStore }
  );

  useEffect(() => {
    // 安全 clamp，避免手動鍵盤輸入或拖曳超出合理區間
    const clamped: Partial<SceneConfig> = {};
    for (const k of STUDIO_NUMERIC_KEYS) {
      const raw = studioValues[k];
      if (typeof raw === 'number' && Number.isFinite(raw)) {
        const { min, max } = STUDIO_PARAM_SPECS[k];
        clamped[k] = Math.max(min, Math.min(max, raw));
      }
    }
    setConfig(clamped);
  }, [studioValues, setConfig]);

  const handleResetStudio = () => {
    const saved = useSceneConfigStore.getState().savedConfig;
    const savedStudio = pickStudioValues(saved);
    setStudio(savedStudio);
    setConfig({ ...savedStudio, gateDigitOffsets: { ...saved.gateDigitOffsets } });
    setShowRuler(false);
    useSceneConfigStore.setState({ saveStatus: '↩️ 已重設回已儲存數值' });
    setTimeout(() => useSceneConfigStore.setState({ saveStatus: '' }), 2200);
  };

  useEffect(() => {
    setConfig(paletteValues);
  }, [paletteValues, setConfig]);

  // 熱鍵 Shift + R 快速切換尺規（尺寸＋座標）顯示
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.shiftKey && e.code === 'KeyR') {
        e.preventDefault();
        const cur = useSceneConfigStore.getState().showRuler;
        useSceneConfigStore.getState().setShowRuler(!cur);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // 滑鼠移到任一參數列（標籤或數字框）上時，直接用滾輪微調數值（按住 Shift 為 5 倍步進）
  useEffect(() => {
    if (!gearOpen) return;
    const wrap = studioWrapRef.current;
    if (!wrap) return;

    const findParamKeyAtTarget = (target: EventTarget | null): StudioNumericKey | null => {
      if (!(target instanceof HTMLElement)) return null;

      // 1. 直接在 input 上
      const directInput = target.closest('input[id]') as HTMLInputElement | null;
      if (directInput) {
        const key = extractParamKeyFromId(directInput.id);
        if (key) return key;
      }

      // 2. 在 label 上
      const labelEl = target.closest('label[for]') as HTMLLabelElement | null;
      if (labelEl) {
        const key = extractParamKeyFromId(labelEl.htmlFor);
        if (key) return key;
      }

      // 3. 往父層最多找 3 層，匹配單一數值輸入列
      let node: HTMLElement | null = target;
      for (let depth = 0; depth < 3 && node && node !== wrap; depth++) {
        const inputs = node.querySelectorAll<HTMLInputElement>('input[id]');
        if (inputs.length === 1) {
          const key = extractParamKeyFromId(inputs[0].id);
          if (key) return key;
        }
        node = node.parentElement;
      }
      return null;
    };

    const handleWheel = (e: WheelEvent) => {
      const key = findParamKeyAtTarget(e.target);
      if (!key) return;
      e.preventDefault();
      e.stopPropagation();

      const spec = STUDIO_PARAM_SPECS[key];
      const currentVal = useSceneConfigStore.getState().config[key];
      const dir = e.deltaY < 0 ? 1 : -1;
      const mult = e.shiftKey ? 5 : 1;
      const nextVal = Number(
        Math.max(spec.min, Math.min(spec.max, currentVal + dir * spec.step * mult)).toFixed(6)
      );
      if (nextVal !== currentVal) {
        setStudio({ [key]: nextVal } as Partial<typeof studioValues>);
      }
    };

    wrap.addEventListener('wheel', handleWheel, { passive: false });
    return () => wrap.removeEventListener('wheel', handleWheel);
  }, [setStudio, gearOpen, displayMode]);

  // 調參面板與調色盤內部各摺疊資料夾套用展開互斥（展開其中一個時自動收合其他同層資料夾）
  useEffect(() => {
    if (!gearOpen) return;
    const dock = dockRef.current;
    if (!dock) return;

    const isLevaFolder = (el: Element | null): el is HTMLElement =>
      el instanceof HTMLElement && el.style.getPropertyValue('--leva-colors-folderWidgetColor') !== '';

    const isChevronCollapsed = (titleEl: Element | null): boolean => {
      const svg = titleEl?.querySelector('svg');
      if (!svg) return true;
      const tr = svg.style.transform || window.getComputedStyle(svg).transform;
      // Leva 收合時設 inline style transform: rotate(-90deg)
      if (svg.style.transform) return svg.style.transform.includes('-90');
      return tr !== 'none' && tr !== 'matrix(1, 0, 0, 1, 0, 0)';
    };

    const handleClickCapture = (e: MouseEvent) => {
      // 忽略由本互斥邏輯觸發的程式點擊，避免遞迴
      if (!e.isTrusted) return;
      if (!(e.target instanceof Element)) return;

      // 往上尋找是否點在 Leva Folder 的標題列（Folder 的第一個子元素）
      let node: HTMLElement | null = e.target as HTMLElement;
      let clickedFolder: HTMLElement | null = null;
      let clickedTitle: HTMLElement | null = null;
      while (node && node !== dock) {
        const parent: HTMLElement | null = node.parentElement;
        if (isLevaFolder(parent) && parent.firstElementChild === node) {
          clickedFolder = parent;
          clickedTitle = node;
          break;
        }
        node = parent;
      }

      if (!clickedFolder || !clickedTitle) return;
      // 只有當點擊的是「目前收合中（即將展開）」的資料夾時，才收合其他同層已展開資料夾
      if (!isChevronCollapsed(clickedTitle)) return;

      const siblingsContainer = clickedFolder.parentElement;
      if (!siblingsContainer) return;
      for (const child of Array.from(siblingsContainer.children)) {
        if (child === clickedFolder || !isLevaFolder(child)) continue;
        const sibTitle = child.firstElementChild as HTMLElement | null;
        if (sibTitle && !isChevronCollapsed(sibTitle)) {
          sibTitle.click();
        }
      }
    };

    dock.addEventListener('click', handleClickCapture, true);
    return () => dock.removeEventListener('click', handleClickCapture, true);
  }, [gearOpen]);

  // 調參面板／調色盤各資料夾支援「長按 (260ms) 上下拖曳自訂排序」，同步寫入 SceneConfig 並可透過「寫回本機 JSON」持久化
  useEffect(() => {
    if (!gearOpen) return;
    const dock = dockRef.current;
    if (!dock) return;

    const isLevaFolder = (el: Element | null): el is HTMLElement =>
      el instanceof HTMLElement &&
      el.style.getPropertyValue('--leva-colors-folderWidgetColor') !== '';

    const getFolderTitle = (folderEl: HTMLElement): string =>
      (folderEl.firstElementChild?.textContent ?? '').trim();

    const saveOrderForContainer = (container: HTMLElement) => {
      const folders = Array.from(container.children).filter(isLevaFolder);
      if (folders.length < 2) return;
      const titles = folders.map(getFolderTitle).filter(Boolean);
      const isStudio = Boolean(container.closest('.studio-leva-dock__studio-wrap'));
      if (isStudio) {
        useSceneConfigStore.getState().setConfig({ studioFolderOrder: titles });
      } else {
        useSceneConfigStore.getState().setConfig({ paletteFolderOrder: titles });
      }
    };

    const applySavedOrders = () => {
      const cfg = useSceneConfigStore.getState().config;
      const allFolders = Array.from(dock.querySelectorAll<HTMLElement>('*')).filter(isLevaFolder);
      const containers = new Set<HTMLElement>();
      for (const f of allFolders) {
        if (f.parentElement) containers.add(f.parentElement);
      }
      for (const container of containers) {
        const isStudio = Boolean(container.closest('.studio-leva-dock__studio-wrap'));
        const saved = isStudio ? cfg.studioFolderOrder : cfg.paletteFolderOrder;
        if (!saved || saved.length < 2) continue;
        const folders = Array.from(container.children).filter(isLevaFolder);
        if (folders.length < 2) continue;
        const orderIndex = new Map(saved.map((t, i) => [t, i]));
        const sorted = [...folders].sort((a, b) => {
          const ia = orderIndex.get(getFolderTitle(a)) ?? 9999;
          const ib = orderIndex.get(getFolderTitle(b)) ?? 9999;
          return ia - ib;
        });
        let changed = false;
        for (let i = 0; i < sorted.length; i++) {
          if (sorted[i] !== folders[i]) {
            changed = true;
            break;
          }
        }
        if (changed) {
          for (const f of sorted) {
            container.appendChild(f);
          }
        }
      }
    };

    let pressTimer: number | null = null;
    let startX = 0;
    let startY = 0;
    let pendingFolder: HTMLElement | null = null;
    let draggingFolder: HTMLElement | null = null;
    let dragContainer: HTMLElement | null = null;
    let suppressNextClickUntil = 0;

    applySavedOrders();
    const observer = new MutationObserver(() => {
      if (!draggingFolder) applySavedOrders();
    });
    observer.observe(dock, { childList: true, subtree: true });

    const clearPressTimer = () => {
      if (pressTimer !== null) {
        window.clearTimeout(pressTimer);
        pressTimer = null;
      }
    };

    const endDrag = () => {
      clearPressTimer();
      if (draggingFolder) {
        draggingFolder.style.outline = '';
        draggingFolder.style.background = '';
        draggingFolder.style.opacity = '';
        draggingFolder.style.cursor = '';
        draggingFolder.style.boxShadow = '';
        draggingFolder.style.position = '';
        draggingFolder.style.zIndex = '';
        if (dragContainer) saveOrderForContainer(dragContainer);
        suppressNextClickUntil = performance.now() + 350;
      }
      pendingFolder = null;
      draggingFolder = null;
      dragContainer = null;
      document.body.style.userSelect = '';
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || !(e.target instanceof Element)) return;
      let node: HTMLElement | null = e.target as HTMLElement;
      let hitFolder: HTMLElement | null = null;
      while (node && node !== dock) {
        const parent: HTMLElement | null = node.parentElement;
        if (isLevaFolder(parent) && parent.firstElementChild === node) {
          hitFolder = parent;
          break;
        }
        node = parent;
      }
      if (!hitFolder || !hitFolder.parentElement) return;

      pendingFolder = hitFolder;
      startX = e.clientX;
      startY = e.clientY;
      clearPressTimer();

      pressTimer = window.setTimeout(() => {
        if (!pendingFolder || !pendingFolder.parentElement) return;
        draggingFolder = pendingFolder;
        dragContainer = pendingFolder.parentElement;
        draggingFolder.style.outline = '2px solid #f59e0b';
        draggingFolder.style.background = 'rgba(245, 158, 11, 0.14)';
        draggingFolder.style.opacity = '0.94';
        draggingFolder.style.cursor = 'grabbing';
        draggingFolder.style.boxShadow = '0 6px 18px rgba(0,0,0,0.35)';
        draggingFolder.style.position = 'relative';
        draggingFolder.style.zIndex = '20';
        document.body.style.userSelect = 'none';
      }, 260);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!draggingFolder && pendingFolder) {
        if (Math.hypot(e.clientX - startX, e.clientY - startY) > 8) {
          clearPressTimer();
          pendingFolder = null;
        }
        return;
      }
      if (!draggingFolder || !dragContainer) return;

      const siblings = Array.from(dragContainer.children).filter(isLevaFolder);
      for (const sib of siblings) {
        if (sib === draggingFolder) continue;
        const rect = sib.getBoundingClientRect();
        const midY = rect.top + rect.height * 0.5;
        const dragIdx = siblings.indexOf(draggingFolder);
        const sibIdx = siblings.indexOf(sib);
        if (dragIdx > sibIdx && e.clientY < midY) {
          dragContainer.insertBefore(draggingFolder, sib);
          break;
        } else if (dragIdx < sibIdx && e.clientY > midY) {
          dragContainer.insertBefore(draggingFolder, sib.nextSibling);
          break;
        }
      }
    };

    const onClickSuppress = (e: MouseEvent) => {
      if (performance.now() < suppressNextClickUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    dock.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    dock.addEventListener('click', onClickSuppress, true);

    return () => {
      endDrag();
      observer.disconnect();
      dock.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
      dock.removeEventListener('click', onClickSuppress, true);
    };
  }, [gearOpen, activeLevaPanel, displayMode, studioFolderOrder, paletteFolderOrder]);

  const dockWidthPx = Math.round(280 * Math.max(1, studioFontSize / 11));
  const levaTheme = useMemo(
    () => ({
      fonts: {
        mono: '"Noto Sans TC", "Microsoft JhengHei", "PingFang TC", "Heiti TC", sans-serif',
        sans: '"Noto Sans TC", "Microsoft JhengHei", "PingFang TC", "Heiti TC", sans-serif',
      },
      fontSizes: {
        root: `${studioFontSize}px`,
      },
      sizes: {
        rootWidth: `${dockWidthPx}px`,
        controlWidth: `${Math.round(92 * Math.max(1, studioFontSize / 11))}px`,
      },
    }),
    [studioFontSize, dockWidthPx]
  );

  return (
    <>
      <div className="studio-gear-root">
        {/* 左上 2D 齒輪按鈕：點擊展開／收合標題、模式切換、調參面板、調色盤與操作提示 */}
        <button
          type="button"
          className={`studio-gear-btn ${gearOpen ? 'studio-gear-btn--open' : ''}`}
          onClick={() => toggleTopLeftMenu('studio')}
          aria-expanded={gearOpen}
          aria-label="開啟設定與工具選單"
          title="設定、檢視模式、調參與操作說明"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="3.2" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>

        {/* 僅於開啟齒輪選單時掛載 LevaPanel（store 由外層鎖定保留狀態），徹底避免 display:none 導致初次開啟高度量測為 0 而文字重疊 */}
        {gearOpen && (
          <div
            ref={dockRef}
            className="studio-leva-dock"
            style={{ width: `${dockWidthPx}px` }}
          >
            {/* 原左上品牌標題 */}
            <div className="studio-gear-brand">
              <span className="hud-brand__dot" />
              <div>
                <div className="studio-gear-brand__title">人類設計宇宙｜1/64 閘門走廊</div>
                <div className="studio-gear-brand__sub">鳥瞰曼陀羅 · NASA JPL 星曆 30 星體跑圖</div>
              </div>
            </div>

            <DisplayModeDockPanel fontSize={studioFontSize} />

            {IS_DEV_SERVER && displayMode === 'universe-3d' && (
              <div
                ref={studioWrapRef}
                className="studio-leva-dock__studio-wrap"
                title="滑鼠移至任一參數上滾動滾輪或左右拖曳即可調整（按住 Shift 加速 5 倍）"
              >
                {/* 釘選在調參面板最上方的三項常用操作：顯示尺規 → 寫回 JSON / 重設數值 */}
                {activeLevaPanel === 'studio' && (
                  <div
                    className="studio-pinned-bar"
                    style={{ fontSize: `${Math.max(11, studioFontSize)}px` }}
                  >
                    <label className="studio-pinned-bar__ruler">
                      <span>📏 顯示尺規 (Shift+R)</span>
                      <input
                        type="checkbox"
                        checked={showRuler}
                        onChange={(e) => setShowRuler(e.target.checked)}
                      />
                    </label>
                    <button
                      type="button"
                      className="studio-pinned-bar__btn studio-pinned-bar__btn--reset"
                      style={{ width: '100%' }}
                      onClick={toggleWorldMapPreview}
                    >
                      {showWorldMapPreview ? '🗺️ 隱藏大地圖預覽' : '🗺️ 顯示大地圖預覽'}
                    </button>
                    <div className="studio-pinned-bar__btns">
                      <button
                        type="button"
                        className="studio-pinned-bar__btn studio-pinned-bar__btn--save"
                        onClick={() => void saveToLocalFile()}
                      >
                        💾 寫回本機 JSON
                      </button>
                      <button
                        type="button"
                        className="studio-pinned-bar__btn studio-pinned-bar__btn--reset"
                        onClick={handleResetStudio}
                      >
                        ↩️ 重設已儲存數值
                      </button>
                    </div>
                  </div>
                )}

                <LevaPanel
                  store={studioStore}
                  theme={levaTheme}
                  fill
                  collapsed={{
                    collapsed: activeLevaPanel !== 'studio',
                    onChange: (c) => setActiveLevaPanel(c ? null : 'studio'),
                  }}
                  neverHide
                  titleBar={{ title: '🎛️ 場景調參 Studio', drag: false, filter: true }}
                />
              </div>
            )}

            {/* 全站調色盤：開發者與玩家服皆開放（玩家服自動存本機 localStorage，日後接資料庫） */}
            <div className="studio-leva-wrap">
              {activeLevaPanel === 'palette' && (
                <div
                  className="studio-pinned-bar"
                  style={{ fontSize: `${Math.max(11, studioFontSize)}px` }}
                >
                  <button
                    type="button"
                    className="studio-pinned-bar__btn studio-pinned-bar__btn--reset"
                    style={{ width: '100%' }}
                    onClick={() => {
                      resetPalette();
                      const defaults: Record<string, string> = {};
                      for (const [k, v] of Object.entries(useSceneConfigStore.getState().config)) {
                        if (k.startsWith('color') && typeof v === 'string') {
                          defaults[k] = v;
                        }
                      }
                      setPalette(defaults);
                    }}
                  >
                    ↩️ 重設調色盤（{IS_DEV_SERVER ? '還原預設' : '清除本機配色'}）
                  </button>
                </div>
              )}
              <LevaPanel
                store={paletteStore}
                theme={levaTheme}
                fill
                collapsed={{
                  collapsed: activeLevaPanel !== 'palette',
                  onChange: (c) => setActiveLevaPanel(c ? null : 'palette'),
                }}
                neverHide
                titleBar={{
                  title: IS_DEV_SERVER ? '🎨 全站調色盤 (2D / 3D)' : '🎨 自訂配色 (本機記憶)',
                  drag: false,
                  filter: true,
                }}
              />
            </div>

            {/* 原左下操作提示（與人體圖內部退出鈕） */}
            {displayMode === 'universe-3d' && (
              <div className="studio-gear-hint">
                {interiorSpace ? (
                  <>
                    <div className="studio-gear-hint__line">
                      <strong>人體圖內部漫遊</strong>｜<code>W A S D</code> 穿梭九中心與通道 ·{' '}
                      <code>Q / E</code> 升降
                    </div>
                    <button
                      type="button"
                      className="btn-primary controls-hint__exit-btn"
                      style={{ width: '100%', marginTop: 6 }}
                      onClick={exitInteriorSpace}
                    >
                      退出人體圖內部空間 (Esc)
                    </button>
                  </>
                ) : (
                  <>
                    <div className="studio-gear-hint__line">
                      <strong>操作提示</strong>｜點擊任一卦象或 1/64 扇形進入走廊
                    </div>
                    <div className="studio-gear-hint__line">
                      <code>W A S D</code> 移動 · <code>Q / E</code> 升降 · <code>Shift</code> 衝刺 ·{' '}
                      <code>Shift + C</code> 電影待機 · <code>Shift + R</code> 尺規
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {displayMode === 'universe-3d' && hoveredRuler && (
        <div
          className="ruler-badge"
          style={{
            position: 'fixed',
            left: Math.min(window.innerWidth - 380, hoveredRuler.clientX + 16),
            top: Math.min(window.innerHeight - 156, hoveredRuler.clientY + 16),
            pointerEvents: 'none',
            zIndex: 9998,
          }}
        >
          <div className="ruler-badge__name">{hoveredRuler.name}</div>
          <div className="ruler-badge__dims">
            長(X) {hoveredRuler.size[0].toFixed(2)}m · 高(Y) {hoveredRuler.size[1].toFixed(2)}m · 深(Z){' '}
            {hoveredRuler.size[2].toFixed(2)}m
          </div>
          <div className="ruler-badge__dims">
            物件座標 X {hoveredRuler.position[0].toFixed(2)} · Y {hoveredRuler.position[1].toFixed(2)} · Z{' '}
            {hoveredRuler.position[2].toFixed(2)}
          </div>
          <div className="ruler-badge__dims">
            距鏡頭 ΔX {hoveredRuler.cameraDelta[0].toFixed(2)}m · ΔY {hoveredRuler.cameraDelta[1].toFixed(2)}m · ΔZ{' '}
            {hoveredRuler.cameraDelta[2].toFixed(2)}m（直線 {hoveredRuler.cameraDistance.toFixed(2)}m）
          </div>
          <div className="ruler-badge__dims">
            距金探子 ΔX {hoveredRuler.avatarDelta[0].toFixed(2)}m · ΔY {hoveredRuler.avatarDelta[1].toFixed(2)}m · ΔZ{' '}
            {hoveredRuler.avatarDelta[2].toFixed(2)}m（直線 {hoveredRuler.avatarDistance.toFixed(2)}m）
          </div>
          <div className="ruler-badge__dims">
            金探子座標 X {hoveredRuler.avatarPosition[0].toFixed(2)} · Y {hoveredRuler.avatarPosition[1].toFixed(2)} · Z{' '}
            {hoveredRuler.avatarPosition[2].toFixed(2)}
          </div>
        </div>
      )}
      {saveStatus && <div className="studio-toast">{saveStatus}</div>}
    </>
  );
}
