import * as THREE from 'three';
import { CenterId } from '../data/mandalaData';

export interface CenterWorldBounds {
  centerId: CenterId;
  min: THREE.Vector3;
  max: THREE.Vector3;
  center: THREE.Vector3;
}

/**
 * 60fps 零 React 重繪的九中心外部世界包圍盒表（由 BodyGraph3D 更新，供 CameraRig 偵測金探子從外部飛入中心）
 */
export const bodyGraphCenterBounds: Partial<Record<CenterId, CenterWorldBounds>> = {};

/**
 * 每個中心內各閘門方塊相對於該中心幾何中心的正規化 XZ 偏移（值域約 [-1, 1]，由 BodyGraph3D 從 bodygraph.glb 寫入）
 * 供 TardisInteriorScene 將室內閘門開口精準開在對應牆面位置
 */
export const bodyGraphGateLocalOffsets: Partial<
  Record<CenterId, Record<number, { x: number; z: number }>>
> = {};

/** 剛從 TARDIS 室內退回外部時的短暫冷卻時間戳（ms），避免立刻重複觸發進入 */
export const interiorTransitionState = {
  exitCooldownUntilMs: 0,
  returnWorldPos: new THREE.Vector3(0, 14, 790),
};

export interface RevolvingDoorRuntime {
  activeIndex: number;
  targetAngle: number;
  currentAngle: number;
  wingCount: number;
}

export interface NearbyRevolvingDoorInfo {
  centerId: CenterId;
  gate: number;
  channelIds: string[];
  channelNames: string[];
  toCenterNames: string[];
  activeIndex: number;
}

const revolvingDoorListeners = new Set<() => void>();

/**
 * 尖角閘門旋轉門共享執行期狀態（60fps 動畫＋按 E 推動切換通道＋HUD 互動提示）
 */
export const revolvingDoorState = {
  doors: {} as Record<string, RevolvingDoorRuntime>,
  nearbyDoor: null as NearbyRevolvingDoorInfo | null,
};

export function getRevolvingDoorKey(centerId: CenterId, gate: number): string {
  return `${centerId}:${gate}`;
}

export function ensureRevolvingDoor(
  centerId: CenterId,
  gate: number,
  channelCount: number
): RevolvingDoorRuntime {
  const key = getRevolvingDoorKey(centerId, gate);
  const wingCount = Math.max(3, channelCount);
  let door = revolvingDoorState.doors[key];
  if (!door) {
    door = {
      activeIndex: 0,
      targetAngle: 0,
      currentAngle: 0,
      wingCount,
    };
    revolvingDoorState.doors[key] = door;
  } else if (door.wingCount !== wingCount) {
    door.wingCount = wingCount;
  }
  return door;
}

export function subscribeRevolvingDoor(listener: () => void): () => void {
  revolvingDoorListeners.add(listener);
  return () => {
    revolvingDoorListeners.delete(listener);
  };
}

function notifyRevolvingDoorListeners() {
  for (const fn of revolvingDoorListeners) {
    fn();
  }
}

/**
 * 按下 E 推動旋轉門：將門旋轉一格（2π / wingCount），多通道閘門同步切換目前選定通道
 */
export function pushRevolvingDoor(
  centerId: CenterId,
  gate: number,
  channelCount: number
): RevolvingDoorRuntime {
  const door = ensureRevolvingDoor(centerId, gate, channelCount);
  if (channelCount > 1) {
    door.activeIndex = (door.activeIndex + 1) % channelCount;
  }
  door.targetAngle += (Math.PI * 2) / door.wingCount;
  if (
    revolvingDoorState.nearbyDoor &&
    revolvingDoorState.nearbyDoor.centerId === centerId &&
    revolvingDoorState.nearbyDoor.gate === gate
  ) {
    revolvingDoorState.nearbyDoor = {
      ...revolvingDoorState.nearbyDoor,
      activeIndex: door.activeIndex,
    };
  }
  notifyRevolvingDoorListeners();
  return door;
}

export function setNearbyRevolvingDoor(info: NearbyRevolvingDoorInfo | null) {
  const prev = revolvingDoorState.nearbyDoor;
  if (
    prev === null &&
    info === null
  ) {
    return;
  }
  if (
    prev !== null &&
    info !== null &&
    prev.centerId === info.centerId &&
    prev.gate === info.gate &&
    prev.activeIndex === info.activeIndex
  ) {
    return;
  }
  revolvingDoorState.nearbyDoor = info;
  notifyRevolvingDoorListeners();
}
