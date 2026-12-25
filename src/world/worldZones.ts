/**
 * 開放世界區域座標系統（壹-6：ZoneId & PlayerLocation）
 *
 * - 單一真相來源（Single Source of Truth）：定義楚門穹頂內所有版塊的世界原點、半徑與區域座標轉換。
 * - 徹底區分「世界樹原點 (0,0,0)」、「曼陀羅版塊區域原點 (0,0,mandalaCenterZ)」、「三大平行板塊」
 *   與「微觀／巨觀室內原點 (0,y,0)」，避免未來開放世界與地下城座標互相衝突。
 */
import { CENTERS, CenterId } from '../data/mandalaData';

export const MANDALA_OUTER_RADIUS = 100;
export const MANDALA_EDGE_MARGIN = 10;
export const SELF_PLAZA_RADIUS = 125; // Ø250m
export const SECTOR_RADIUS = 190;     // Ø380m

export type OutdoorZoneId =
  | 'self-plaza'
  | 'mandala'
  | 'guide-sector'
  | 'demystify-sector'
  | 'empower-sector'
  | 'open-world'
  | 'outside-dome';

export type IndoorZoneId = 'macro-center' | 'macro-channel' | 'gate-corridor';

export type ZoneId = OutdoorZoneId | IndoorZoneId;

export interface WorldZoneDef {
  id: OutdoorZoneId;
  label: string;
  shortLabel: string;
  subtitle: string;
  /** 此版塊原點在開放世界中的 XZ 座標 */
  origin: [number, number, number];
  /** 版塊有效半徑（公尺） */
  radius: number;
  /** 角度（弧度，僅三大板塊使用） */
  angle?: number;
}

export type PlayerLocation =
  | {
      zoneId: OutdoorZoneId;
      localPos: [number, number, number];
    }
  | {
      zoneId: 'macro-center';
      centerId: CenterId;
      localPos: [number, number, number];
    }
  | {
      zoneId: 'macro-channel';
      channelId: string;
      progress: number;
      localPos: [number, number, number];
    }
  | {
      zoneId: 'gate-corridor';
      gateNumber: number;
      radius: number;
      direction: 'in' | 'out';
      localPos: [number, number, number];
    };

export function getMandalaCenterZ(worldMapRadius: number): number {
  return worldMapRadius - MANDALA_EDGE_MARGIN - MANDALA_OUTER_RADIUS;
}

/**
 * 依據世界地圖半徑（預設 900m = Ø1.8km），回傳所有開放世界版塊定義與各自原點座標。
 */
export function getWorldZones(worldMapRadius: number): Record<
  'self-plaza' | 'mandala' | 'guide-sector' | 'demystify-sector' | 'empower-sector',
  WorldZoneDef
> {
  const mandalaZ = getMandalaCenterZ(worldMapRadius);
  const sectorOrbitR = Math.round(worldMapRadius * (550 / 900));

  const guideAngle = Math.PI / 2;           // 6 點鐘 (+Z)
  const demystifyAngle = (-5 * Math.PI) / 6; // 10 點鐘
  const empowerAngle = -Math.PI / 6;        // 2 點鐘

  return {
    'self-plaza': {
      id: 'self-plaza',
      label: '中央自性廣場',
      shortLabel: '自性廣場',
      subtitle: 'Ø250m · 世界樹起點 (0, 0)',
      origin: [0, 0, 0],
      radius: SELF_PLAZA_RADIUS,
    },
    mandala: {
      id: 'mandala',
      label: '曼陀羅版塊',
      shortLabel: '曼陀羅',
      subtitle: 'Ø200m · 終極人類設計曼陀羅',
      origin: [0, 0, mandalaZ],
      radius: MANDALA_OUTER_RADIUS + 8,
    },
    'guide-sector': {
      id: 'guide-sector',
      label: '引導板塊',
      shortLabel: '引導板塊',
      subtitle: 'Ø380m · 終極曼陀羅',
      origin: [Math.cos(guideAngle) * sectorOrbitR, 0, Math.sin(guideAngle) * sectorOrbitR],
      radius: SECTOR_RADIUS,
      angle: guideAngle,
    },
    'demystify-sector': {
      id: 'demystify-sector',
      label: '去魅板塊',
      shortLabel: '去魅板塊',
      subtitle: 'Ø380m · 拆標籤與話術',
      origin: [Math.cos(demystifyAngle) * sectorOrbitR, 0, Math.sin(demystifyAngle) * sectorOrbitR],
      radius: SECTOR_RADIUS,
      angle: demystifyAngle,
    },
    'empower-sector': {
      id: 'empower-sector',
      label: '賦能板塊',
      shortLabel: '賦能板塊',
      subtitle: 'Ø380m · 自性實踐',
      origin: [Math.cos(empowerAngle) * sectorOrbitR, 0, Math.sin(empowerAngle) * sectorOrbitR],
      radius: SECTOR_RADIUS,
      angle: empowerAngle,
    },
  };
}

export interface ResolvedZoneInfo {
  zoneId: ZoneId;
  label: string;
  localX: number;
  localZ: number;
}

/**
 * 依據世界座標 (x, z) 與地圖半徑判定目前所在版塊，並回傳相對於該版塊原點的區域座標 (localX, localZ)。
 * 判定優先序：曼陀羅版塊 > 中央自性廣場 > 引導/去魅/賦能三大板塊 > 開放世界 > 穹頂外圍。
 */
export function resolveWorldZoneAt(
  x: number,
  z: number,
  worldMapRadius: number
): ResolvedZoneInfo {
  const zones = getWorldZones(worldMapRadius);

  // 1. 曼陀羅版塊（優先於引導板塊，因曼陀羅坐落於引導板塊六點鐘前沿）
  const m = zones.mandala;
  const dxM = x - m.origin[0];
  const dzM = z - m.origin[2];
  if (dxM * dxM + dzM * dzM <= m.radius * m.radius) {
    return { zoneId: 'mandala', label: m.label, localX: dxM, localZ: dzM };
  }

  // 2. 中央自性廣場
  const p = zones['self-plaza'];
  if (x * x + z * z <= p.radius * p.radius) {
    return { zoneId: 'self-plaza', label: p.label, localX: x, localZ: z };
  }

  // 3. 三大平行板塊（引導／去魅／賦能）
  for (const key of ['guide-sector', 'demystify-sector', 'empower-sector'] as const) {
    const sec = zones[key];
    const dx = x - sec.origin[0];
    const dz = z - sec.origin[2];
    if (dx * dx + dz * dz <= sec.radius * sec.radius) {
      return { zoneId: sec.id, label: sec.label, localX: dx, localZ: dz };
    }
  }

  // 4. 楚門穹頂內其餘開放世界 vs 穹頂外圍
  if (x * x + z * z <= worldMapRadius * worldMapRadius) {
    return { zoneId: 'open-world', label: '開放世界', localX: x, localZ: z };
  }
  return { zoneId: 'outside-dome', label: '穹頂外圍', localX: x, localZ: z };
}

/** 取得中心房間中文名（供 Dev HUD 標示用） */
export function getCenterZoneLabel(centerId: CenterId): string {
  const found = CENTERS.find((c) => c.id === centerId);
  return found ? `內室·${found.name}` : `內室·${centerId}`;
}

/** 世界座標 → 指定室外版塊區域座標 */
export function worldToZoneLocal(
  worldPos: [number, number, number],
  zoneId: OutdoorZoneId,
  worldMapRadius: number
): [number, number, number] {
  const zones = getWorldZones(worldMapRadius);
  if (zoneId in zones) {
    const o = zones[zoneId as keyof typeof zones].origin;
    return [worldPos[0] - o[0], worldPos[1] - o[1], worldPos[2] - o[2]];
  }
  return [...worldPos];
}

/** 指定室外版塊區域座標 → 世界座標 */
export function zoneLocalToWorld(
  localPos: [number, number, number],
  zoneId: OutdoorZoneId,
  worldMapRadius: number
): [number, number, number] {
  const zones = getWorldZones(worldMapRadius);
  if (zoneId in zones) {
    const o = zones[zoneId as keyof typeof zones].origin;
    return [localPos[0] + o[0], localPos[1] + o[1], localPos[2] + o[2]];
  }
  return [...localPos];
}
