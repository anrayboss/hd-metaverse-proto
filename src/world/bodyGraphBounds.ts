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

/** 剛從 TARDIS 室內退回外部時的短暫冷卻時間戳（ms），避免立刻重複觸發進入 */
export const interiorTransitionState = {
  exitCooldownUntilMs: 0,
  returnWorldPos: new THREE.Vector3(0, 14, 790),
};
