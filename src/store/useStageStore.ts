import { create } from 'zustand';
import { CenterId, GateInfo, MANDALA_GATES } from '../data/mandalaData';
import type { OutdoorZoneId, PlayerLocation, ZoneId } from '../world/worldZones';

/** 日後製作完整新手導覽（紅太陽進 → 走廊 → 人體圖 → 黑太陽出）時改為 true */
export const ENABLE_SUN_GUIDE = false;

/** 巨觀人體圖九中心與 36 通道物理空間模式 */
export const ENABLE_INTERIOR_MODE = true;

/** 目前先停用 3D 曼陀羅外環點擊直接進走廊（避免操作鏡頭時誤按）；日後要開改為 true */
export const ENABLE_MANDALA_RING_CLICK = false;

/** 待機電影模式觸發門檻（3 分鐘無操作） */
export const IDLE_CINEMATIC_TIMEOUT_MS = 3 * 60 * 1000;

export type JourneyStage =
  | 'intro'
  | 'red-sun'
  | 'corridor'
  | 'bodygraph'
  | 'black-sun'
  | 'free-roam';

export type CorridorDirection = 'in' | 'out';

export type AvatarStyle = 'neutrino-orb' | 'crystal-sprite';

export interface AvatarConfig {
  style: AvatarStyle;
  primaryColor: string;
  accentColor: string;
  scale: number;
}

export interface ChannelCardItem {
  channelId: string;
  name: string;
  description?: string;
  gates: [number, number];
}

export type SelectedEntity =
  | { type: 'gate'; gate: GateInfo }
  | { type: 'center'; centerId: CenterId; worldPos?: [number, number, number] }
  | {
      type: 'channel';
      channelId: string;
      name: string;
      description?: string;
      gates: [number, number];
      start: [number, number, number];
      end: [number, number, number];
      /** 若為整合迴路閘門延伸段（10/20/34/57），一次列出相關的 3 張通道卡片 */
      cards?: ChannelCardItem[];
      sourceGate?: number;
    }
  | null;

export type InteriorSpace =
  | {
      type: 'free';
      fromGate?: number;
    }
  | {
      type: 'center';
      centerId: CenterId;
      position: [number, number, number];
      /** true = 點擊 UI 捷徑傳送進入；false = 從中心正上方飛入（保留當前位置無縫銜接） */
      teleport?: boolean;
    }
  | {
      type: 'channel';
      channelId: string;
      name: string;
      start: [number, number, number];
      end: [number, number, number];
      progress: number;
    }
  | null;

const STAGE_ORDER: JourneyStage[] = [
  'intro',
  'red-sun',
  'corridor',
  'bodygraph',
  'black-sun',
  'free-roam',
];

export interface StageState {
  stage: JourneyStage;
  /** 壹-6：統一玩家區域定位（含各版塊 ZoneId 與區域座標，取代零散空間狀態的單一真相來源） */
  playerLocation: PlayerLocation;
  /** 鏡頭目前所在的開放世界／室內版塊（由 DevPerfMonitor／鏡頭位置即時同步） */
  activeCameraZoneId: ZoneId;
  /** 02 2D → 03 3D 切換時，讓 3D 鏡頭維持與 2D 相同的俯視中央人體圖距離，不拉遠至整個曼陀羅 */
  pendingBodyGraphTopDown: boolean;
  selected: SelectedEntity;
  interiorSpace: InteriorSpace;
  avatarConfig: AvatarConfig;
  cameraFocusTarget: [number, number, number] | null;
  freeRoamResetTick: number;
  activeCorridorIndex: number;
  corridorRadius: number;
  corridorDirection: CorridorDirection;
  setPlayerLocation: (loc: PlayerLocation) => void;
  setActiveCameraZoneId: (zoneId: ZoneId) => void;
  focusZone: (zoneId: OutdoorZoneId, bodyGraphTopDown?: boolean) => void;
  consumeBodyGraphTopDown: () => boolean;
  setStage: (
    stage: JourneyStage,
    sunGates?: { redSunGate: GateInfo; blackSunGate: GateInfo }
  ) => void;
  nextStage: (sunGates?: { redSunGate: GateInfo; blackSunGate: GateInfo }) => void;
  prevStage: (sunGates?: { redSunGate: GateInfo; blackSunGate: GateInfo }) => void;
  setActiveCorridorIndex: (idx: number) => void;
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
  clearSelection: () => void;
}

export const useStageStore = create<StageState>((set, get) => ({
  stage: 'intro',
  playerLocation: { zoneId: 'mandala', localPos: [0, 14, 0] },
  activeCameraZoneId: 'mandala',
  pendingBodyGraphTopDown: false,
  selected: null,
  interiorSpace: null,
  avatarConfig: {
    style: 'neutrino-orb',
    primaryColor: '#f5c542',
    accentColor: '#fef08a',
    scale: 1,
  },
  cameraFocusTarget: null,
  freeRoamResetTick: 0,
  activeCorridorIndex: 0,
  corridorRadius: 85,
  corridorDirection: 'in',

  setPlayerLocation: (playerLocation) => set({ playerLocation }),

  setActiveCameraZoneId: (activeCameraZoneId) =>
    set((s) => (s.activeCameraZoneId === activeCameraZoneId ? s : { activeCameraZoneId })),

  focusZone: (zoneId, bodyGraphTopDown = false) =>
    set({
      playerLocation: { zoneId, localPos: [0, 14, 0] },
      activeCameraZoneId: zoneId,
      pendingBodyGraphTopDown: bodyGraphTopDown,
      interiorSpace: null,
    }),

  consumeBodyGraphTopDown: () => {
    const val = get().pendingBodyGraphTopDown;
    if (val) set({ pendingBodyGraphTopDown: false });
    return val;
  },

  setStage: (stage, sunGates) => {
    if (stage === 'corridor' && sunGates) {
      set({
        stage,
        activeCorridorIndex: sunGates.redSunGate.wheelIndex,
        corridorRadius: 85,
        corridorDirection: 'in',
        selected: { type: 'gate', gate: sunGates.redSunGate },
        interiorSpace: null,
        cameraFocusTarget: null,
      });
      return;
    }
    if (stage === 'black-sun' && sunGates) {
      set({
        stage,
        activeCorridorIndex: sunGates.blackSunGate.wheelIndex,
        corridorRadius: 25,
        corridorDirection: 'out',
        selected: { type: 'gate', gate: sunGates.blackSunGate },
        interiorSpace: null,
        cameraFocusTarget: null,
      });
      return;
    }
    if (stage === 'free-roam') {
      set((s) => ({
        stage,
        interiorSpace: null,
        cameraFocusTarget: null,
        freeRoamResetTick: s.freeRoamResetTick + 1,
      }));
      return;
    }
    set({ stage, interiorSpace: null, cameraFocusTarget: null });
  },

  nextStage: (sunGates) => {
    const idx = STAGE_ORDER.indexOf(get().stage);
    if (idx < STAGE_ORDER.length - 1) {
      get().setStage(STAGE_ORDER[idx + 1], sunGates);
    }
  },

  prevStage: (sunGates) => {
    const idx = STAGE_ORDER.indexOf(get().stage);
    if (idx > 0) {
      get().setStage(STAGE_ORDER[idx - 1], sunGates);
    }
  },

  setActiveCorridorIndex: (activeCorridorIndex) => set({ activeCorridorIndex }),

  enterCorridorByGate: (gateNumber, dir = 'in', startRadius) => {
    const idx = MANDALA_GATES.findIndex((g) => g.gate === gateNumber);
    if (idx < 0) return;
    const radius = startRadius ?? (dir === 'in' ? 85 : 25);
    set({
      stage: dir === 'in' ? 'corridor' : 'black-sun',
      playerLocation: {
        zoneId: 'gate-corridor',
        gateNumber,
        radius,
        direction: dir,
        localPos: [0, 0, radius],
      },
      activeCameraZoneId: 'gate-corridor',
      activeCorridorIndex: idx,
      corridorRadius: radius,
      corridorDirection: dir,
      interiorSpace: null,
      selected: { type: 'gate', gate: MANDALA_GATES[idx] },
      cameraFocusTarget: null,
    });
  },

  switchAdjacentCorridor: (dir) => {
    const nextIdx = (get().activeCorridorIndex + dir + 64) % 64;
    set({
      activeCorridorIndex: nextIdx,
      selected: { type: 'gate', gate: MANDALA_GATES[nextIdx] },
    });
  },

  setCorridorRadius: (r) =>
    set({
      corridorRadius: Math.max(23, Math.min(91, r)),
    }),

  toggleCorridorDirection: () =>
    set((s) => ({
      corridorDirection: s.corridorDirection === 'in' ? 'out' : 'in',
    })),

  selectGate: (gate, focusPos) =>
    set({
      selected: { type: 'gate', gate },
      cameraFocusTarget: focusPos ?? null,
    }),

  selectCenter: (centerId, focusPos) =>
    set({
      selected: { type: 'center', centerId, worldPos: focusPos },
      cameraFocusTarget: focusPos ?? null,
    }),

  selectChannel: (channelId, name, description, gates, start, end, cards, sourceGate) =>
    set({
      selected: {
        type: 'channel',
        channelId,
        name,
        description,
        gates,
        start,
        end,
        cards,
        sourceGate,
      },
      cameraFocusTarget: [
        (start[0] + end[0]) / 2,
        (start[1] + end[1]) / 2,
        (start[2] + end[2]) / 2,
      ],
    }),

  enterBodyGraphInteriorAuto: (fromGate) => {
    if (!ENABLE_INTERIOR_MODE) return;
    set({
      stage: 'free-roam',
      interiorSpace: { type: 'free', fromGate },
      selected: null,
      cameraFocusTarget: null,
    });
  },

  enterCenterInterior: (centerId, position, teleport = true) => {
    if (!ENABLE_INTERIOR_MODE) return;
    set({
      stage: 'free-roam',
      playerLocation: { zoneId: 'macro-center', centerId, localPos: [0, 0, 0] },
      activeCameraZoneId: 'macro-center',
      interiorSpace: { type: 'center', centerId, position, teleport },
      selected: null,
      cameraFocusTarget: null,
    });
  },

  syncInteriorLocation: (loc) =>
    set((s) => {
      if (!s.interiorSpace) return s;
      if (loc.type === 'center') {
        if (s.interiorSpace.type === 'center' && s.interiorSpace.centerId === loc.centerId) {
          return s;
        }
        return {
          interiorSpace: {
            type: 'center',
            centerId: loc.centerId,
            position: loc.position,
            teleport: false,
          },
        };
      }
      if (s.interiorSpace.type === 'channel' && s.interiorSpace.channelId === loc.channelId) {
        return s;
      }
      return {
        interiorSpace: {
          type: 'channel',
          channelId: loc.channelId,
          name: loc.name,
          start: [0, 0, 0],
          end: [0, 0, 0],
          progress: 0.5,
        },
      };
    }),

  enterChannelInterior: (channelId, name, start, end) => {
    if (!ENABLE_INTERIOR_MODE) return;
    set({
      stage: 'free-roam',
      interiorSpace: { type: 'channel', channelId, name, start, end, progress: 0.15 },
      selected: null,
      cameraFocusTarget: null,
    });
  },

  setChannelInteriorProgress: (progress) =>
    set((s) =>
      s.interiorSpace?.type === 'channel'
        ? {
            interiorSpace: {
              ...s.interiorSpace,
              progress: Math.max(0.02, Math.min(0.98, progress)),
            },
          }
        : s
    ),

  exitInteriorSpace: () =>
    set({
      interiorSpace: null,
      stage: 'free-roam',
      playerLocation: { zoneId: 'mandala', localPos: [0, 14, 0] },
      activeCameraZoneId: 'mandala',
    }),

  setAvatarConfig: (partial) =>
    set((s) => ({
      avatarConfig: { ...s.avatarConfig, ...partial },
    })),

  clearSelection: () => set({ selected: null, cameraFocusTarget: null }),
}));
