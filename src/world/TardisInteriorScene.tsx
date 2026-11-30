import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CENTERS, CHANNELS, CenterId, ChannelInfo } from '../data/mandalaData';
import { useWorldStore } from '../store/useWorldStore';
import { useSceneConfigStore } from '../store/useSceneConfigStore';
import { bodyGraphGateLocalOffsets } from './bodyGraphBounds';

const CENTER_TARDIS_META: Record<CenterId, { en: string; theme: string }> = {
  head: { en: 'Head', theme: '天文台' },
  ajna: { en: 'Ajna', theme: '資料中心' },
  throat: { en: 'Throat', theme: '露天劇場' },
  g: { en: 'Self', theme: '圓形祭壇' },
  ego: { en: 'Heart', theme: '心臟中心' },
  solar: { en: 'Solar Plexus', theme: '汪洋' },
  spleen: { en: 'Spleen', theme: '武道館' },
  sacral: { en: 'Sacral', theme: '創意工坊' },
  root: { en: 'Root', theme: '根中心' },
};

export interface CenterChannelPortal {
  channel: ChannelInfo;
  fromCenter: CenterId;
  toCenter: CenterId;
  fromGate: number;
  toGate: number;
  /** 進入通道後從哪一端開始：'start' = -halfLen，'end' = +halfLen */
  enterFromEnd: 'start' | 'end';
  /** 門洞中心世界 XZ 座標（貼齊該中心對應牆面） */
  x: number;
  z: number;
  /** 指向內室中央的牆面單位法線 */
  inwardX: number;
  inwardZ: number;
  /** 門洞面向內室的 Y 軸旋轉角 */
  faceRotY: number;
  /** 此通道門洞寬度（多通道共用同一閘門時自動細分） */
  bayWidth: number;
}

interface WallEdge {
  index: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  dx: number;
  dz: number;
  length: number;
  /** 指向內室中央的單位法線 */
  inwardX: number;
  inwardZ: number;
}

interface WallGateOpening {
  gate: number;
  edgeIndex: number;
  uStart: number;
  uEnd: number;
  uCenter: number;
  width: number;
  height: number;
  bays: CenterChannelPortal[];
}

/**
 * 依九中心在人體圖中的真實幾何輪廓產生 XZ 平面多邊形頂點（-Z = 頭頂北方、+Z = 根中心南方、-X = 脾臟西方、+X = 情緒東方）
 */
export function getCenterPolygonVertices(
  centerId: CenterId,
  roomRadius: number
): Array<[number, number]> {
  const R = roomRadius;
  switch (centerId) {
    case 'head':
      // 尖端朝上 (-Z)、平底朝下 (+Z) 的三角形（64 / 61 / 63 排在底邊牆）
      return [
        [0, -R * 1.15],
        [-R * 1.08, R * 0.72],
        [R * 1.08, R * 0.72],
      ];
    case 'ajna':
      // 平頂朝上 (-Z)、尖端朝下 (+Z) 的倒三角形（47 / 24 / 4 排在頂邊牆）
      return [
        [-R * 1.08, -R * 0.72],
        [0, R * 1.15],
        [R * 1.08, -R * 0.72],
      ];
    case 'g':
      // 45° 菱形（自性中心）
      return [
        [0, -R * 1.12],
        [-R * 1.12, 0],
        [0, R * 1.12],
        [R * 1.12, 0],
      ];
    case 'spleen':
      // 尖端朝右 (+X) 的三角形（脾臟中心）
      return [
        [-R * 0.74, -R * 1.08],
        [-R * 0.74, R * 1.08],
        [R * 1.15, 0],
      ];
    case 'solar':
      // 尖端朝左 (-X) 的三角形（情緒中心）
      return [
        [R * 0.74, -R * 1.08],
        [-R * 1.15, 0],
        [R * 0.74, R * 1.08],
      ];
    case 'ego':
      // 意志力／心臟中心：人體圖右側傾斜小三角
      return [
        [-R * 0.96, -R * 0.26],
        [R * 0.86, R * 0.86],
        [R * 0.56, -R * 0.96],
      ];
    case 'throat':
    case 'sacral':
    case 'root':
    default: {
      // 正方形（喉嚨／薦骨／根中心）
      const h = R * 0.9;
      return [
        [-h, -h],
        [-h, h],
        [h, h],
        [h, -h],
      ];
    }
  }
}

function getPolygonEdges(verts: Array<[number, number]>): WallEdge[] {
  const edges: WallEdge[] = [];
  for (let i = 0; i < verts.length; i++) {
    const [ax, az] = verts[i];
    const [bx, bz] = verts[(i + 1) % verts.length];
    const vx = bx - ax;
    const vz = bz - az;
    const length = Math.hypot(vx, vz) || 1;
    const dx = vx / length;
    const dz = vz / length;
    // 動態朝原點 (0, 0) 指向決定內法線，完全不受頂點順逆時針影響
    let nx = -dz;
    let nz = dx;
    const mx = (ax + bx) * 0.5;
    const mz = (az + bz) * 0.5;
    if (nx * -mx + nz * -mz < 0) {
      nx = -nx;
      nz = -nz;
    }
    edges.push({ index: i, ax, az, bx, bz, dx, dz, length, inwardX: nx, inwardZ: nz });
  }
  return edges;
}

/**
 * 判斷 XZ 座標是否已飛出該中心多邊形牆面外緣超過 margin（公尺）
 */
export function isOutsideCenterPolygon(
  x: number,
  z: number,
  centerId: CenterId,
  roomRadius: number,
  margin = 2.4
): boolean {
  const edges = getPolygonEdges(getCenterPolygonVertices(centerId, roomRadius));
  for (const e of edges) {
    // signedDist > 0 表示在該牆內側，< 0 表示已穿出該牆外側
    const signedDist = (x - e.ax) * e.inwardX + (z - e.az) * e.inwardZ;
    if (signedDist < -margin) return true;
  }
  return false;
}

/**
 * 依據 bodygraph.glb 的閘門方塊相對座標，將該中心所有閘門精準投影到對應多邊形牆面上並挖出不重疊門洞
 */
function buildCenterWallLayout(
  centerId: CenterId,
  roomRadius: number
): {
  verts: Array<[number, number]>;
  edges: WallEdge[];
  openingsByEdge: WallGateOpening[][];
  portals: CenterChannelPortal[];
} {
  const centerInfo = CENTERS.find((c) => c.id === centerId) ?? CENTERS[0];
  const centerMap = Object.fromEntries(CENTERS.map((c) => [c.id, c])) as Record<
    CenterId,
    (typeof CENTERS)[number]
  >;
  const verts = getCenterPolygonVertices(centerId, roomRadius);
  const edges = getPolygonEdges(verts);
  const gateOffsets = bodyGraphGateLocalOffsets[centerId] ?? {};

  // 先求每個閘門歸屬哪一面牆與在該牆上的位置 u
  type DraftOpening = {
    gate: number;
    edgeIndex: number;
    uTarget: number;
    channels: ChannelInfo[];
  };
  const perEdgeDrafts: DraftOpening[][] = edges.map(() => []);

  for (const gate of centerInfo.gates) {
    const chList = CHANNELS.filter(
      (ch) =>
        (ch.centers[0] === centerId && ch.gates[0] === gate) ||
        (ch.centers[1] === centerId && ch.gates[1] === gate)
    );
    if (chList.length === 0) continue;

    let gx = gateOffsets[gate]?.x;
    let gz = gateOffsets[gate]?.z;
    if (gx === undefined || gz === undefined) {
      // 若模型尚未寫入偏移，依該閘門連往目標中心的 flatPos 方向作為備援
      const ch0 = chList[0];
      const otherId = ch0.centers[0] === centerId ? ch0.centers[1] : ch0.centers[0];
      const selfFlat = centerInfo.flatPos;
      const otherFlat = centerMap[otherId]?.flatPos ?? [0, 0];
      const vx = otherFlat[0] - selfFlat[0];
      const vz = otherFlat[1] - selfFlat[1];
      const len = Math.hypot(vx, vz) || 1;
      gx = (vx / len) * 0.95;
      gz = (vz / len) * 0.95;
    }

    const px = gx * roomRadius * 0.92;
    const pz = gz * roomRadius * 0.92;

    let bestEdge = 0;
    let bestU = edges[0].length * 0.5;
    let bestDistSq = Infinity;

    for (const e of edges) {
      const proj = (px - e.ax) * e.dx + (pz - e.az) * e.dz;
      const clampedU = THREE.MathUtils.clamp(proj, e.length * 0.08, e.length * 0.92);
      const cx = e.ax + e.dx * clampedU;
      const cz = e.az + e.dz * clampedU;
      const dSq = (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestEdge = e.index;
        bestU = clampedU;
      }
    }

    perEdgeDrafts[bestEdge].push({
      gate,
      edgeIndex: bestEdge,
      uTarget: bestU,
      channels: chList,
    });
  }

  const doorH = 4.35;
  const openingsByEdge: WallGateOpening[][] = edges.map(() => []);
  const portals: CenterChannelPortal[] = [];

  for (let ei = 0; ei < edges.length; ei++) {
    const e = edges[ei];
    const drafts = perEdgeDrafts[ei];
    if (drafts.length === 0) continue;

    drafts.sort((a, b) => a.uTarget - b.uTarget);

    // 依單牆容納寬度計算每個閘門門洞寬度並解開重疊
    const cornerPad = Math.min(1.8, e.length * 0.08);
    const usableLen = Math.max(2, e.length - cornerPad * 2);
    const gap = 0.85;
    const rawWidths = drafts.map((d) =>
      d.channels.length > 1 ? Math.min(2.45 * d.channels.length, 6.8) : 3.1
    );
    const totalNeeded =
      rawWidths.reduce((s, w) => s + w, 0) + gap * Math.max(0, drafts.length - 1);
    const fitFactor = totalNeeded > usableLen ? usableLen / totalNeeded : 1;
    const widths = rawWidths.map((w) => Math.max(1.5, w * fitFactor));
    const effGap = gap * fitFactor;

    // 1D 最小偏移不重疊排版（先正向推開、再反向拉回牆內）
    const centers = drafts.map((d) => d.uTarget);
    for (let i = 0; i < drafts.length; i++) {
      const halfW = widths[i] * 0.5;
      const minU =
        i === 0
          ? cornerPad + halfW
          : centers[i - 1] + widths[i - 1] * 0.5 + effGap + halfW;
      if (centers[i] < minU) centers[i] = minU;
    }
    for (let i = drafts.length - 1; i >= 0; i--) {
      const halfW = widths[i] * 0.5;
      const maxU =
        i === drafts.length - 1
          ? e.length - cornerPad - halfW
          : centers[i + 1] - widths[i + 1] * 0.5 - effGap - halfW;
      if (centers[i] > maxU) centers[i] = maxU;
    }

    const faceRotY = Math.atan2(e.inwardX, e.inwardZ);

    for (let i = 0; i < drafts.length; i++) {
      const d = drafts[i];
      const w = widths[i];
      const uCenter = centers[i];
      const uStart = uCenter - w * 0.5;
      const uEnd = uCenter + w * 0.5;
      const bayCount = d.channels.length;
      const bayWidth = w / bayCount;
      const bays: CenterChannelPortal[] = [];

      for (let bi = 0; bi < bayCount; bi++) {
        const ch = d.channels[bi];
        const isFirst = ch.centers[0] === centerId;
        const uBay = uStart + (bi + 0.5) * bayWidth;
        const bx = e.ax + e.dx * uBay;
        const bz = e.az + e.dz * uBay;
        const portal: CenterChannelPortal = {
          channel: ch,
          fromCenter: centerId,
          toCenter: isFirst ? ch.centers[1] : ch.centers[0],
          fromGate: isFirst ? ch.gates[0] : ch.gates[1],
          toGate: isFirst ? ch.gates[1] : ch.gates[0],
          enterFromEnd: isFirst ? 'start' : 'end',
          x: bx,
          z: bz,
          inwardX: e.inwardX,
          inwardZ: e.inwardZ,
          faceRotY,
          bayWidth,
        };
        bays.push(portal);
        portals.push(portal);
      }

      openingsByEdge[ei].push({
        gate: d.gate,
        edgeIndex: ei,
        uStart,
        uEnd,
        uCenter,
        width: w,
        height: doorH,
        bays,
      });
    }
  }

  return { verts, edges, openingsByEdge, portals };
}

/**
 * 取得該中心牆面上所有通道傳送門位置（供 CameraRig 碰撞傳送與出生點對齊使用）
 */
export function getCenterChannelPortals(
  centerId: CenterId,
  roomRadius: number
): CenterChannelPortal[] {
  return buildCenterWallLayout(centerId, roomRadius).portals;
}

/**
 * 建立單面帶有真實閘門矩形挖空門洞的建築牆幾何（座標系：X ∈ [0, edgeLen]，Y ∈ [0, wallH]，Z = 0）
 */
function buildWallWithOpeningsGeometry(
  edgeLen: number,
  wallH: number,
  openings: WallGateOpening[]
): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);

  const sorted = [...openings].sort((a, b) => a.uStart - b.uStart);
  for (const op of sorted) {
    const u0 = THREE.MathUtils.clamp(op.uStart, 0.05, edgeLen - 0.05);
    const u1 = THREE.MathUtils.clamp(op.uEnd, u0 + 0.1, edgeLen - 0.05);
    const dh = Math.min(op.height, wallH - 0.5);
    shape.lineTo(u0, 0);
    shape.lineTo(u0, dh);
    shape.lineTo(u1, dh);
    shape.lineTo(u1, 0);
  }

  shape.lineTo(edgeLen, 0);
  shape.lineTo(edgeLen, wallH);
  shape.lineTo(0, wallH);
  shape.closePath();

  return new THREE.ShapeGeometry(shape);
}

function createSignTexture(
  line1: string,
  line2: string,
  accent: string,
  bg = 'rgba(15, 23, 42, 0.9)'
): THREE.CanvasTexture {
  const w = 512;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 50px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
    ctx.fillText(line1, w / 2, h * 0.37);

    ctx.fillStyle = accent;
    ctx.font = '700 32px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
    ctx.fillText(line2, w / 2, h * 0.74);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function PortalSign({
  line1,
  line2,
  accent,
  position,
  rotationY,
  width = 3.4,
}: {
  line1: string;
  line2: string;
  accent: string;
  position: [number, number, number];
  rotationY: number;
  width?: number;
}) {
  const tex = useMemo(() => createSignTexture(line1, line2, accent), [line1, line2, accent]);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <mesh position={position} rotation={[0, rotationY, 0]}>
      <planeGeometry args={[width, width * (192 / 512)]} />
      <meshBasicMaterial map={tex} transparent side={THREE.DoubleSide} toneMapped={false} />
    </mesh>
  );
}

/**
 * 單面多邊形牆體（挖出對應閘門方塊開口＋上下發光邊條）
 */
function PolygonWallSegment({
  edge,
  wallH,
  openings,
  accentColor,
}: {
  edge: WallEdge;
  wallH: number;
  openings: WallGateOpening[];
  accentColor: string;
}) {
  const wallGeom = useMemo(
    () => buildWallWithOpeningsGeometry(edge.length, wallH, openings),
    [edge.length, wallH, openings]
  );
  useEffect(() => () => wallGeom.dispose(), [wallGeom]);

  // 將本地 +X 對齊牆面方向 (edge.dx, edge.dz)
  const rotY = Math.atan2(-edge.dz, edge.dx);

  return (
    <group position={[edge.ax, 0, edge.az]} rotation={[0, rotY, 0]}>
      {/* 半透明建築感牆面（保留完整中心幾何形狀與閘門真實挖空門洞） */}
      <mesh geometry={wallGeom}>
        <meshStandardMaterial
          color="#1e293b"
          emissive={accentColor}
          emissiveIntensity={0.08}
          roughness={0.45}
          metalness={0.25}
          transparent
          opacity={0.56}
          side={THREE.DoubleSide}
        />
      </mesh>
      {/* 牆頂發光輪廓樑 */}
      <mesh position={[edge.length * 0.5, wallH, 0]}>
        <boxGeometry args={[edge.length, 0.16, 0.22]} />
        <meshBasicMaterial color={accentColor} transparent opacity={0.85} />
      </mesh>
      {/* 牆角柱 */}
      <mesh position={[0, wallH * 0.5, 0]}>
        <boxGeometry args={[0.32, wallH, 0.32]} />
        <meshStandardMaterial
          color={accentColor}
          emissive={accentColor}
          emissiveIntensity={0.45}
        />
      </mesh>
    </group>
  );
}

/**
 * 九中心 TARDIS 1:1 獨立大空間：
 * - 嚴格依九中心真實幾何形狀（三角形／菱形／正方形）建立實心地板與多邊形牆面
 * - 室內所有閘門開口完全依 bodygraph.glb 閘門方塊位置開在對應牆面上
 * - 地板實心不可穿出；上方與四周可自由飛出回到室外對應中心上方；走入牆面閘門開口進入對應 1:1 通道隧道
 * - 預留 AtlasSpzMountSlot 供日後直接 1:1 載入 World Labs Atlas .spz 場景
 */
function TardisCenterRoom({ centerId }: { centerId: CenterId }) {
  const chart = useWorldStore((s) => s.chart);
  const config = useSceneConfigStore((s) => s.config);
  const centerInfo = CENTERS.find((c) => c.id === centerId) ?? CENTERS[0];
  const centerMap = useMemo(() => Object.fromEntries(CENTERS.map((c) => [c.id, c])), []);
  const meta = CENTER_TARDIS_META[centerId];

  const isDefined = chart.definedCenters.includes(centerId);
  const activeGateSet = useMemo(() => new Set(chart.activeGates), [chart.activeGates]);
  const roomR = config.tardisRoomRadius;
  const roomH = config.tardisRoomHeight;
  const wallH = Math.max(5.8, Math.min(roomH * 0.52, 8.0));

  const centerColorMap: Record<CenterId, string> = {
    head: config.colorCenterHead,
    ajna: config.colorCenterAjna,
    throat: config.colorCenterThroat,
    g: config.colorCenterG,
    ego: config.colorCenterEgo,
    solar: config.colorCenterSolar,
    spleen: config.colorCenterSpleen,
    sacral: config.colorCenterSacral,
    root: config.colorCenterRoot,
  };
  const accentColor = isDefined ? config.colorBodyGraphCenterDefined : centerColorMap[centerId];

  const layout = useMemo(() => buildCenterWallLayout(centerId, roomR), [centerId, roomR]);

  // 依中心真實多邊形建立實心地板幾何（Shape 的 (x, y) 經 rotateX(+PI/2) 後映射為 (x, 0, y)）
  const { floorGeom, roofOutlineGeom } = useMemo(() => {
    const s = new THREE.Shape();
    layout.verts.forEach(([vx, vz], i) => {
      if (i === 0) s.moveTo(vx, vz);
      else s.lineTo(vx, vz);
    });
    s.closePath();
    const fg = new THREE.ShapeGeometry(s);
    fg.rotateX(Math.PI / 2);

    const pts = [
      ...layout.verts.map(([vx, vz]) => new THREE.Vector3(vx, roomH, vz)),
      new THREE.Vector3(layout.verts[0][0], roomH, layout.verts[0][1]),
    ];
    const rg = new THREE.BufferGeometry().setFromPoints(pts);
    return { floorGeom: fg, roofOutlineGeom: rg };
  }, [layout.verts, roomH]);

  useEffect(() => {
    return () => {
      floorGeom.dispose();
      roofOutlineGeom.dispose();
    };
  }, [floorGeom, roofOutlineGeom]);

  return (
    <group name={`TARDIS_Center_${centerId}`}>
      {/* 日後載入 World Labs Atlas .spz（SparkJS）1:1 場景之專屬掛載槽 */}
      <group name={`AtlasSpzMountSlot_${centerId}`} />

      {/* 實心多邊形地板（不可穿地，嚴格符合該中心形狀） */}
      <mesh geometry={floorGeom} position={[0, 0, 0]} receiveShadow>
        <meshStandardMaterial
          color="#111827"
          emissive={accentColor}
          emissiveIntensity={0.14}
          roughness={0.78}
          metalness={0.15}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* 內縮發光形狀地坪紋理 */}
      <mesh geometry={floorGeom} position={[0, 0.03, 0]} scale={[0.92, 1, 0.92]}>
        <meshStandardMaterial
          color={accentColor}
          emissive={accentColor}
          emissiveIntensity={0.22}
          roughness={0.6}
          metalness={0.12}
          transparent
          opacity={0.42}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* 多邊形各面牆（帶真實閘門方塊矩形開口） */}
      {layout.edges.map((edge, idx) => (
        <PolygonWallSegment
          key={edge.index}
          edge={edge}
          wallH={wallH}
          openings={layout.openingsByEdge[idx]}
          accentColor={accentColor}
        />
      ))}

      {/* 上空飛出邊界多邊形光環（飛高超過 roomH 自動退回外部人體圖） */}
      <lineLoop geometry={roofOutlineGeom}>
        <lineBasicMaterial color={accentColor} transparent opacity={0.45} />
      </lineLoop>

      {/* 中央空中場域名牌 */}
      <PortalSign
        line1={`${centerInfo.name} · ${meta.en}`}
        line2={`${meta.theme}（牆面閘門進通道 · 往上或飛出牆外返回室外）`}
        accent={accentColor}
        position={[0, wallH + 2.2, 0]}
        rotationY={0}
        width={9.2}
      />

      {/* 牆面上的各閘門開口框與通道傳送門 */}
      {layout.openingsByEdge.flat().map((op) => {
        const edge = layout.edges[op.edgeIndex];
        const gateX = edge.ax + edge.dx * op.uCenter;
        const gateZ = edge.az + edge.dz * op.uCenter;
        const faceRotY = Math.atan2(edge.inwardX, edge.inwardZ);
        const isGateLit = activeGateSet.has(op.gate);
        const anyChannelActive = op.bays.some(
          (b) => activeGateSet.has(b.channel.gates[0]) && activeGateSet.has(b.channel.gates[1])
        );
        const frameColor = anyChannelActive
          ? config.colorChannelActive
          : isGateLit
            ? '#f59e0b'
            : '#64748b';
        const halfW = op.width * 0.5;

        return (
          <group
            key={`GateOpening_${op.gate}`}
            name={`WallGateOpening_${op.gate}`}
            position={[gateX, 0, gateZ]}
            rotation={[0, faceRotY, 0]}
          >
            {/* 閘門外框：左柱、右柱、門楣 */}
            <mesh position={[-halfW, op.height * 0.5, 0]}>
              <boxGeometry args={[0.24, op.height, 0.42]} />
              <meshStandardMaterial
                color={frameColor}
                emissive={frameColor}
                emissiveIntensity={0.55}
              />
            </mesh>
            <mesh position={[halfW, op.height * 0.5, 0]}>
              <boxGeometry args={[0.24, op.height, 0.42]} />
              <meshStandardMaterial
                color={frameColor}
                emissive={frameColor}
                emissiveIntensity={0.55}
              />
            </mesh>
            <mesh position={[0, op.height, 0]}>
              <boxGeometry args={[op.width + 0.24, 0.28, 0.46]} />
              <meshStandardMaterial
                color={frameColor}
                emissive={frameColor}
                emissiveIntensity={0.65}
              />
            </mesh>

            {/* 若單一閘門連多條通道（如整合迴路 10/20/34/57），於門洞內均分並排通道子門幕 */}
            {op.bays.map((bay, bi) => {
              const bayActive =
                activeGateSet.has(bay.channel.gates[0]) &&
                activeGateSet.has(bay.channel.gates[1]);
              const bayColor = bayActive
                ? config.colorChannelActive
                : isGateLit
                  ? '#f59e0b'
                  : '#64748b';
              const localX = -halfW + (bi + 0.5) * bay.bayWidth;
              const toInfo = centerMap[bay.toCenter];

              return (
                <group key={bay.channel.id} position={[localX, 0, 0]}>
                  <mesh position={[0, op.height * 0.5, 0]}>
                    <planeGeometry args={[bay.bayWidth - 0.18, op.height - 0.14]} />
                    <meshBasicMaterial
                      color={bayColor}
                      transparent
                      opacity={bayActive ? 0.3 : 0.14}
                      side={THREE.DoubleSide}
                      depthWrite={false}
                    />
                  </mesh>
                  {bi > 0 && (
                    <mesh position={[-bay.bayWidth * 0.5, op.height * 0.5, 0]}>
                      <boxGeometry args={[0.12, op.height, 0.26]} />
                      <meshBasicMaterial color={frameColor} />
                    </mesh>
                  )}
                  <PortalSign
                    line1={
                      op.bays.length > 1
                        ? `閘門 ${op.gate} · ${bay.channel.id}`
                        : `閘門 ${op.gate}（通道 ${bay.channel.id}）`
                    }
                    line2={`→ ${toInfo?.name ?? bay.toCenter}`}
                    accent={bayColor}
                    position={[0, op.height + 0.85, 0.12]}
                    rotationY={0}
                    width={Math.min(3.6, Math.max(2.1, bay.bayWidth * 1.02))}
                  />
                </group>
              );
            })}
          </group>
        );
      })}
    </group>
  );
}

/**
 * 36 條通道 TARDIS 1:1 全封閉實牆隧道：
 * - 360° 實心圓管壁（撞牆滑牆，無法穿牆）
 * - 僅前後兩端出口分別連通對應的兩個能量中心
 */
function TardisChannelTunnel({ channelId }: { channelId: string }) {
  const chart = useWorldStore((s) => s.chart);
  const config = useSceneConfigStore((s) => s.config);
  const particlesRef = useRef<THREE.Points>(null);

  const channel = useMemo(
    () => CHANNELS.find((c) => c.id === channelId) ?? CHANNELS[0],
    [channelId]
  );
  const centerMap = useMemo(() => Object.fromEntries(CENTERS.map((c) => [c.id, c])), []);
  const activeGateSet = useMemo(() => new Set(chart.activeGates), [chart.activeGates]);

  const activeA = activeGateSet.has(channel.gates[0]);
  const activeB = activeGateSet.has(channel.gates[1]);
  const bothActive = activeA && activeB;

  const radius = config.tardisTunnelRadius;
  const length = config.tardisTunnelLength;
  const halfLen = length / 2;
  const centerY = radius;

  const wallColor = bothActive ? config.colorChannelActive : '#475569';
  const centerA = centerMap[channel.centers[0]];
  const centerB = centerMap[channel.centers[1]];

  const particleGeom = useMemo(() => {
    const count = 120;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = (0.25 + Math.random() * 0.6) * radius;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = centerY + Math.sin(a) * r;
      pos[i * 3 + 2] = (Math.random() - 0.5) * length;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, [radius, length, centerY]);

  useEffect(() => () => particleGeom.dispose(), [particleGeom]);

  useFrame((_, delta) => {
    if (!particlesRef.current) return;
    const attr = particlesRef.current.geometry.getAttribute('position') as THREE.BufferAttribute;
    const speed = (bothActive ? 6.5 : 3.0) * delta;
    for (let i = 0; i < attr.count; i++) {
      let z = attr.getZ(i) + speed;
      if (z > halfLen) z -= length;
      attr.setZ(i, z);
    }
    attr.needsUpdate = true;
  });

  const ribCount = Math.max(4, Math.floor(length / 4));

  return (
    <group name={`TARDIS_Channel_${channel.id}`}>
      {/* 360° 全封閉實牆圓管（軸向沿 Z 軸，openEnded 僅留兩端出口） */}
      <mesh position={[0, centerY, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[radius, radius, length, 32, 1, true]} />
        <meshStandardMaterial
          color={wallColor}
          emissive={wallColor}
          emissiveIntensity={bothActive ? 0.25 : 0.08}
          roughness={0.55}
          metalness={0.25}
          side={THREE.BackSide}
        />
      </mesh>

      {/* 隧道結構環肋 */}
      {Array.from({ length: ribCount + 1 }, (_, i) => {
        const z = -halfLen + (i / ribCount) * length;
        return (
          <mesh key={i} position={[0, centerY, z]}>
            <torusGeometry args={[radius - 0.05, 0.06, 8, 36]} />
            <meshBasicMaterial color={bothActive ? '#fef08a' : '#94a3b8'} transparent opacity={0.5} />
          </mesh>
        );
      })}

      {/* 管內流動微中子粒子 */}
      <points ref={particlesRef} geometry={particleGeom}>
        <pointsMaterial
          color={bothActive ? '#fef08a' : '#7dd3fc'}
          size={0.14}
          transparent
          opacity={0.85}
          depthWrite={false}
        />
      </points>

      {/* 入口 A（z = -halfLen）：連通 centerA */}
      <group position={[0, centerY, -halfLen + 0.15]}>
        <mesh>
          <circleGeometry args={[radius * 0.96, 36]} />
          <meshBasicMaterial
            color={activeA ? config.colorChannelActive : '#38bdf8'}
            transparent
            opacity={0.22}
            side={THREE.DoubleSide}
          />
        </mesh>
        <PortalSign
          line1={`出口 → ${centerA?.name ?? channel.centers[0]}`}
          line2={`閘門 ${channel.gates[0]} · ${channel.name}`}
          accent={activeA ? config.colorChannelActive : '#38bdf8'}
          position={[0, 0.4, 0.35]}
          rotationY={0}
          width={Math.min(3.4, radius * 1.45)}
        />
      </group>

      {/* 出口 B（z = +halfLen）：連通 centerB */}
      <group position={[0, centerY, halfLen - 0.15]} rotation={[0, Math.PI, 0]}>
        <mesh>
          <circleGeometry args={[radius * 0.96, 36]} />
          <meshBasicMaterial
            color={activeB ? config.colorChannelActive : '#38bdf8'}
            transparent
            opacity={0.22}
            side={THREE.DoubleSide}
          />
        </mesh>
        <PortalSign
          line1={`出口 → ${centerB?.name ?? channel.centers[1]}`}
          line2={`閘門 ${channel.gates[1]} · ${channel.name}`}
          accent={activeB ? config.colorChannelActive : '#38bdf8'}
          position={[0, 0.4, 0.35]}
          rotationY={0}
          width={Math.min(3.4, radius * 1.45)}
        />
      </group>
    </group>
  );
}

export function TardisInteriorScene() {
  const interiorSpace = useWorldStore((s) => s.interiorSpace);
  if (!interiorSpace) return null;

  return (
    <group name="TardisInteriorRoot">
      <ambientLight intensity={1.4} />
      <directionalLight position={[12, 24, 14]} intensity={1.1} color="#ffffff" />
      <pointLight position={[0, 8, 0]} intensity={3.2} distance={50} color="#fef3c7" />

      {interiorSpace.type === 'center' && (
        <TardisCenterRoom centerId={interiorSpace.centerId} />
      )}
      {interiorSpace.type === 'channel' && (
        <TardisChannelTunnel channelId={interiorSpace.channelId} />
      )}
    </group>
  );
}
