import * as THREE from 'three';
import { CenterId } from '../data/mandalaData';

export interface Vec2XZ {
  x: number;
  z: number;
}

export interface CenterRoomPhysics {
  centerId: CenterId;
  /** 世界空間 2D 凸包頂點（逆時針 CCW，XZ 平面） */
  hull: Vec2XZ[];
  /** 世界空間中心點（XZ 質心，Y 為房間內部預設站立高度） */
  centerWorld: THREE.Vector3;
  /** 實心地板世界高度 Y */
  minY: number;
  /** 正上方出入口世界高度 Y */
  maxY: number;
  /** XZ 包圍圓半徑（用於快速粗判） */
  boundingRadius: number;
}

export interface ChannelPipePhysics {
  channelId: string;
  name: string;
  gates: [number, number];
  /** 起點世界座標（貼齊 Gate A 外牆） */
  startWorld: THREE.Vector3;
  /** 終點世界座標（貼齊 Gate B 外牆或匯流點） */
  endWorld: THREE.Vector3;
  /** 起點所屬中心（若有） */
  startCenterId: CenterId | null;
  /** 終點所屬中心（整合分支匯流點為 null） */
  endCenterId: CenterId | null;
  /** 管線軸向單位向量 */
  dir: THREE.Vector3;
  /** 管線長度 */
  length: number;
  /** 視覺半徑（世界座標） */
  radiusWorld: number;
}

export type MacroSpaceLocation =
  | { type: 'center'; centerId: CenterId }
  | { type: 'channel'; channelId: string; name: string }
  | null;

/**
 * 巨觀人體圖物理空間資料（60/120fps 零 React 重繪共享）
 * - 由 BodyGraph3D 依真實 GLB 頂點與斜切通道即時同步註冊
 * - 由 CameraRig 進行房間四牆滑行、實心地板、正上方出入口、通道管內穿梭與外部防穿牆
 */
export const bodyGraphPhysics = {
  centers: new Map<CenterId, CenterRoomPhysics>(),
  channels: [] as ChannelPipePhysics[],
  /** 整個九中心＋通道區域的世界包圍盒（快速早退用） */
  boundsMin: new THREE.Vector3(Infinity, Infinity, Infinity),
  boundsMax: new THREE.Vector3(-Infinity, -Infinity, -Infinity),
  /** 目前金探子所在的精確巨觀物理空間（驅動半透明與 HUD 顯示） */
  currentLocation: null as MacroSpaceLocation,
  version: 0,
};

/** 計算 2D 點集（XZ）的逆時針凸包（Andrew's Monotone Chain） */
export function computeConvexHullXZ(points: Vec2XZ[]): Vec2XZ[] {
  if (points.length <= 3) return points.slice();
  const sorted = points
    .slice()
    .sort((a, b) => (a.x !== b.x ? a.x - b.x : a.z - b.z));

  // 去重過近的頂點（避免退化邊）
  const unique: Vec2XZ[] = [];
  for (const p of sorted) {
    const prev = unique[unique.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.z - prev.z) > 1e-4) {
      unique.push(p);
    }
  }
  if (unique.length <= 3) return unique;

  const cross = (o: Vec2XZ, a: Vec2XZ, b: Vec2XZ) =>
    (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);

  const lower: Vec2XZ[] = [];
  for (const p of unique) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Vec2XZ[] = [];
  for (let i = unique.length - 1; i >= 0; i--) {
    const p = unique[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/**
 * 計算點 (px, pz) 相對於逆時針凸包多邊形的有號距離：
 * - 回傳 < 0 表示在多邊形內部，> 0 表示在外部
 * - 同時輸出多邊形邊界上的最近點與外向法線
 */
export function signedDistanceToConvexHullXZ(
  px: number,
  pz: number,
  hull: Vec2XZ[]
): {
  signedDist: number;
  closestX: number;
  closestZ: number;
  outNormalX: number;
  outNormalZ: number;
} {
  const n = hull.length;
  if (n < 3) {
    return { signedDist: 1e6, closestX: px, closestZ: pz, outNormalX: 0, outNormalZ: 1 };
  }

  let inside = true;
  let bestDistSq = Infinity;
  let bestX = px;
  let bestZ = pz;
  let bestNx = 0;
  let bestNz = 1;

  for (let i = 0; i < n; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % n];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const edgeLenSq = ex * ex + ez * ez;
    if (edgeLenSq < 1e-10) continue;
    const edgeLen = Math.sqrt(edgeLenSq);

    // 凸包逆時針 (CCW) 在 (X, Z) 平面：右側法線 (ez, -ex) 指向外部
    const nx = ez / edgeLen;
    const nz = -ex / edgeLen;

    const relX = px - a.x;
    const relZ = pz - a.z;
    const sideDist = relX * nx + relZ * nz;
    if (sideDist > 0) inside = false;

    const t = Math.max(0, Math.min(1, (relX * ex + relZ * ez) / edgeLenSq));
    const cx = a.x + ex * t;
    const cz = a.z + ez * t;
    const dx = px - cx;
    const dz = pz - cz;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestX = cx;
      bestZ = cz;
      bestNx = nx;
      bestNz = nz;
    }
  }

  const dist = Math.sqrt(bestDistSq);
  return {
    signedDist: inside ? -dist : dist,
    closestX: bestX,
    closestZ: bestZ,
    outNormalX: bestNx,
    outNormalZ: bestNz,
  };
}

/** 計算點到 3D 線段的最近點與參數 t（可選允許延伸端點） */
function closestPointOnSegment(
  p: THREE.Vector3,
  a: THREE.Vector3,
  dir: THREE.Vector3,
  length: number,
  extendStart = 0,
  extendEnd = 0,
  outClosest?: THREE.Vector3
): { t: number; dist: number; closest: THREE.Vector3 } {
  const rx = p.x - a.x;
  const ry = p.y - a.y;
  const rz = p.z - a.z;
  const rawProj = rx * dir.x + ry * dir.y + rz * dir.z;
  const clampedProj = Math.max(-extendStart, Math.min(length + extendEnd, rawProj));
  const closest = outClosest ?? new THREE.Vector3();
  closest.set(
    a.x + dir.x * clampedProj,
    a.y + dir.y * clampedProj,
    a.z + dir.z * clampedProj
  );
  const dist = p.distanceTo(closest);
  return {
    t: length > 1e-6 ? clampedProj / length : 0,
    dist,
    closest,
  };
}

/** 取得某個中心的推薦傳送安全世界座標（位於房間中央、實心地板之上） */
export function getCenterSpawnWorldPos(centerId: CenterId): [number, number, number] | null {
  const room = bodyGraphPhysics.centers.get(centerId);
  if (!room) return null;
  const safeY = THREE.MathUtils.lerp(room.minY, room.maxY, 0.45);
  return [room.centerWorld.x, safeY, room.centerWorld.z];
}

/** 檢查外部自由飛行的金探子是否從正上方進入某個中心房間 */
export function detectTopEntryCenter(
  prevPos: THREE.Vector3,
  nextPos: THREE.Vector3
): CenterRoomPhysics | null {
  if (bodyGraphPhysics.centers.size === 0) return null;
  if (
    nextPos.x < bodyGraphPhysics.boundsMin.x - 1 ||
    nextPos.x > bodyGraphPhysics.boundsMax.x + 1 ||
    nextPos.z < bodyGraphPhysics.boundsMin.z - 1 ||
    nextPos.z > bodyGraphPhysics.boundsMax.z + 1
  ) {
    return null;
  }

  for (const room of bodyGraphPhysics.centers.values()) {
    // 必須是從正上方開口飛入（前一幀在頂部開口附近或以上，這一幀降到頂部以下且高於地板）
    if (nextPos.y <= room.maxY + 0.05 && nextPos.y >= room.minY - 0.15 && prevPos.y >= room.maxY - 0.18) {
      const dx = nextPos.x - room.centerWorld.x;
      const dz = nextPos.z - room.centerWorld.z;
      if (dx * dx + dz * dz > (room.boundingRadius + 0.2) ** 2) continue;
      const sdf = signedDistanceToConvexHullXZ(nextPos.x, nextPos.z, room.hull);
      if (sdf.signedDist <= -0.05) {
        return room;
      }
    }
  }
  return null;
}

/**
 * 外部自由探索時的防穿牆解算：
 * - 阻擋從側面穿牆進入九中心房間（僅允許從正上方飛入）
 * - 阻擋從外部穿入 36 條通道管線（通道不作為外部出入口）
 */
export function resolveExternalBodyGraphCollision(
  pos: THREE.Vector3,
  avatarRadius = 0.22
): void {
  if (bodyGraphPhysics.centers.size === 0) return;
  if (
    pos.x < bodyGraphPhysics.boundsMin.x - 1.2 ||
    pos.x > bodyGraphPhysics.boundsMax.x + 1.2 ||
    pos.z < bodyGraphPhysics.boundsMin.z - 1.2 ||
    pos.z > bodyGraphPhysics.boundsMax.z + 1.2 ||
    pos.y > bodyGraphPhysics.boundsMax.y + 0.8
  ) {
    return;
  }

  // 1. 阻擋從側面穿過九中心外牆（高於 maxY - 0.12 時視為正上方開口，不阻擋以利飛入）
  for (const room of bodyGraphPhysics.centers.values()) {
    if (pos.y < room.maxY - 0.12 && pos.y > room.minY - 0.35) {
      const dx = pos.x - room.centerWorld.x;
      const dz = pos.z - room.centerWorld.z;
      if (dx * dx + dz * dz > (room.boundingRadius + avatarRadius + 0.2) ** 2) continue;
      const sdf = signedDistanceToConvexHullXZ(pos.x, pos.z, room.hull);
      if (sdf.signedDist < avatarRadius) {
        pos.x = sdf.closestX + sdf.outNormalX * (avatarRadius + 0.01);
        pos.z = sdf.closestZ + sdf.outNormalZ * (avatarRadius + 0.01);
      }
    }
  }

  // 2. 阻擋從外部穿入任何通道管線
  const tmpClosest = new THREE.Vector3();
  for (const ch of bodyGraphPhysics.channels) {
    const res = closestPointOnSegment(pos, ch.startWorld, ch.dir, ch.length, 0, 0, tmpClosest);
    const minDist = ch.radiusWorld + avatarRadius;
    if (res.dist < minDist) {
      const pushDir = pos.clone().sub(res.closest);
      if (pushDir.lengthSq() < 1e-8) {
        pushDir.set(0, 1, 0);
      } else {
        pushDir.normalize();
      }
      pos.copy(res.closest).addScaledVector(pushDir, minDist + 0.01);
    }
  }
}

export interface InteriorStepResult {
  /** 是否從中心正上方開口飛出，回到外部自由探索 */
  exitedToExternal: boolean;
  /** 解算後的目前空間位置（某中心房間或某通道管線） */
  location: MacroSpaceLocation;
}

/** 10、20、34、57 整合迴路 5 段互連管線 ID（於 J10 / J34 匯流點自由切換） */
const INTEGRATION_PIPE_IDS = new Set([
  'seg-20',
  'seg-10',
  'seg-57-20-mid',
  'seg-34',
  'seg-57',
]);

/** 檢查是否可在整合迴路兩段相連管線間轉彎切換（共享匯流點） */
function areIntegrationPipesConnected(a: string, b: string): boolean {
  if (a === b) return false;
  const j10Group = new Set(['seg-20', 'seg-10', 'seg-57-20-mid']);
  const j34Group = new Set(['seg-57', 'seg-34', 'seg-57-20-mid']);
  return (j10Group.has(a) && j10Group.has(b)) || (j34Group.has(a) && j34Group.has(b));
}

const _tmpClosest = new THREE.Vector3();
const _tmpRadial = new THREE.Vector3();

/**
 * 巨觀人體圖內部移動物理核心：
 * 1. 九中心房間：實心地板托底、四面牆滑牆阻擋（引導進通道口）、正上方開口可向上飛出
 * 2. 36 通道管線：管壁四周密閉阻擋，僅於兩端連通對應中心或整合迴路匯流點，不可從管壁進出外部
 */
export function solveMacroInteriorMovement(
  pos: THREE.Vector3,
  currentLoc: MacroSpaceLocation,
  avatarRadius: number
): InteriorStepResult {
  if (bodyGraphPhysics.centers.size === 0) {
    return { exitedToExternal: false, location: currentLoc };
  }

  // 確保有有效的起始空間參考
  let loc = currentLoc;
  if (!loc) {
    loc = findNearestInteriorLocation(pos);
    if (!loc) return { exitedToExternal: true, location: null };
  }

  // ── 情況 A：目前位於某個中心房間內 ──
  if (loc.type === 'center') {
    const room = bodyGraphPhysics.centers.get(loc.centerId);
    if (!room) return { exitedToExternal: true, location: null };

    // 1. 檢查是否從房間正上方開口飛出
    if (pos.y > room.maxY + 0.14) {
      return { exitedToExternal: true, location: null };
    }

    // 2. 實心地板不可穿透（預留未來地下城入口）
    const floorLimit = room.minY + avatarRadius;
    if (pos.y < floorLimit) {
      pos.y = floorLimit;
    }

    // 3. 檢查是否正朝連接該中心的某條通道洞口移動並進入管線
    let matchedChannel: ChannelPipePhysics | null = null;
    let bestChannelDist = Infinity;
    let bestClosest = new THREE.Vector3();

    for (const ch of bodyGraphPhysics.channels) {
      if (ch.startCenterId !== room.centerId && ch.endCenterId !== room.centerId) continue;
      // 通道往中心內部微幅延伸 0.65m 形成漏斗狀洞口，讓玩家貼近通道口時自然滑入
      const extStart = ch.startCenterId === room.centerId ? 0.65 : 0.15;
      const extEnd = ch.endCenterId === room.centerId ? 0.65 : 0.15;
      const res = closestPointOnSegment(
        pos,
        ch.startWorld,
        ch.dir,
        ch.length,
        extStart,
        extEnd,
        _tmpClosest
      );
      const portalRadius = Math.max(ch.radiusWorld * 1.45, avatarRadius + 0.18);
      if (res.dist <= portalRadius && res.dist < bestChannelDist) {
        bestChannelDist = res.dist;
        matchedChannel = ch;
        bestClosest.copy(res.closest);
      }
    }

    const sdf = signedDistanceToConvexHullXZ(pos.x, pos.z, room.hull);
    const innerMargin = Math.min(avatarRadius, room.boundingRadius * 0.35);

    if (matchedChannel) {
      // 若玩家已穿過中心外牆進入管線段，正式切換為「通道管線內」並把座標柔順約束進管軸內
      if (sdf.signedDist > -innerMargin * 0.35) {
        const pipeMaxOffset = Math.max(0.03, matchedChannel.radiusWorld - avatarRadius * 0.6);
        // 輕微對齊管線軸心 Y（讓玩家不會因高低差卡在管口）
        const axisY = bestClosest.y;
        pos.y = THREE.MathUtils.clamp(pos.y, axisY - pipeMaxOffset, axisY + pipeMaxOffset);
        _tmpRadial.subVectors(pos, bestClosest);
        const radialLen = _tmpRadial.length();
        if (radialLen > pipeMaxOffset && radialLen > 1e-6) {
          pos.copy(bestClosest).addScaledVector(_tmpRadial.divideScalar(radialLen), pipeMaxOffset);
        }
        return {
          exitedToExternal: false,
          location: {
            type: 'channel',
            channelId: matchedChannel.channelId,
            name: matchedChannel.name,
          },
        };
      }
      // 還在房間內但對準洞口：允許繼續向牆面洞口前進（不推回）
      return { exitedToExternal: false, location: loc };
    }

    // 4. 一般四面牆碰撞：將超出內縮多邊形的 XZ 投影回牆內（自然沿牆滑行引導至通道口）
    if (sdf.signedDist > -innerMargin) {
      pos.x = sdf.closestX - sdf.outNormalX * innerMargin;
      pos.z = sdf.closestZ - sdf.outNormalZ * innerMargin;
    }

    return { exitedToExternal: false, location: loc };
  }

  // ── 情況 B：目前位於某條通道管線內 ──
  const ch = bodyGraphPhysics.channels.find((c) => c.channelId === loc.channelId);
  if (!ch) {
    const fallback = findNearestInteriorLocation(pos);
    return { exitedToExternal: !fallback, location: fallback };
  }

  // 1. 檢查是否已沿管線抵達任一端所連的中心房間內
  const endpointCenters: CenterId[] = [];
  if (ch.startCenterId) endpointCenters.push(ch.startCenterId);
  if (ch.endCenterId) endpointCenters.push(ch.endCenterId);

  for (const cid of endpointCenters) {
    const targetRoom = bodyGraphPhysics.centers.get(cid);
    if (!targetRoom) continue;
    const sdf = signedDistanceToConvexHullXZ(pos.x, pos.z, targetRoom.hull);
    if (sdf.signedDist <= -Math.min(avatarRadius * 0.5, 0.08)) {
      pos.y = THREE.MathUtils.clamp(pos.y, targetRoom.minY + avatarRadius, targetRoom.maxY - 0.04);
      return {
        exitedToExternal: false,
        location: { type: 'center', centerId: cid },
      };
    }
  }

  // 2. 檢查是否在 10 / 20 / 34 / 57 整合迴路匯流點（J10 / J34）轉彎切換到相連分支
  if (INTEGRATION_PIPE_IDS.has(ch.channelId)) {
    let bestOther: ChannelPipePhysics | null = null;
    let bestOtherDist = Infinity;
    const curRes = closestPointOnSegment(pos, ch.startWorld, ch.dir, ch.length, 0.25, 0.25, _tmpClosest);

    for (const other of bodyGraphPhysics.channels) {
      if (!areIntegrationPipesConnected(ch.channelId, other.channelId)) continue;
      const oRes = closestPointOnSegment(pos, other.startWorld, other.dir, other.length, 0.22, 0.22);
      if (oRes.dist < curRes.dist - 0.02 && oRes.dist < Math.max(other.radiusWorld * 1.75, 0.48)) {
        if (oRes.dist < bestOtherDist) {
          bestOtherDist = oRes.dist;
          bestOther = other;
        }
      }
    }
    if (bestOther) {
      const clamped = clampPositionToPipe(pos, bestOther, avatarRadius);
      pos.copy(clamped);
      return {
        exitedToExternal: false,
        location: {
          type: 'channel',
          channelId: bestOther.channelId,
          name: bestOther.name,
        },
      };
    }
  }

  // 3. 限制在通道圓柱內（不可穿過管壁離開，僅允許向兩端連通的中心延伸推進）
  const clamped = clampPositionToPipe(pos, ch, avatarRadius);
  pos.copy(clamped);
  return { exitedToExternal: false, location: loc };
}

function clampPositionToPipe(
  pos: THREE.Vector3,
  ch: ChannelPipePhysics,
  avatarRadius: number
): THREE.Vector3 {
  const extStart = ch.startCenterId ? 0.55 : 0.08;
  const extEnd = ch.endCenterId ? 0.55 : 0.08;
  const res = closestPointOnSegment(pos, ch.startWorld, ch.dir, ch.length, extStart, extEnd, _tmpClosest);
  const maxRadial = Math.max(0.03, ch.radiusWorld - avatarRadius * 0.55);
  _tmpRadial.subVectors(pos, res.closest);
  const radialLen = _tmpRadial.length();
  const out = pos.clone();
  if (radialLen > maxRadial && radialLen > 1e-6) {
    out.copy(res.closest).addScaledVector(_tmpRadial.divideScalar(radialLen), maxRadial);
  }
  return out;
}

function findNearestInteriorLocation(pos: THREE.Vector3): MacroSpaceLocation {
  for (const room of bodyGraphPhysics.centers.values()) {
    const sdf = signedDistanceToConvexHullXZ(pos.x, pos.z, room.hull);
    if (sdf.signedDist <= 0.2 && pos.y >= room.minY - 0.3 && pos.y <= room.maxY + 0.3) {
      return { type: 'center', centerId: room.centerId };
    }
  }
  let bestCh: ChannelPipePhysics | null = null;
  let bestDist = Infinity;
  for (const ch of bodyGraphPhysics.channels) {
    const res = closestPointOnSegment(pos, ch.startWorld, ch.dir, ch.length, 0.3, 0.3);
    if (res.dist < bestDist) {
      bestDist = res.dist;
      bestCh = ch;
    }
  }
  if (bestCh && bestDist < 1.5) {
    return { type: 'channel', channelId: bestCh.channelId, name: bestCh.name };
  }
  return null;
}
