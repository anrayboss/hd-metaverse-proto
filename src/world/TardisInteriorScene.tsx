import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CENTERS, CHANNELS, CenterId, ChannelInfo } from '../data/mandalaData';
import { useWorldStore } from '../store/useWorldStore';
import { useSceneConfigStore } from '../store/useSceneConfigStore';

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
  angle: number;
  x: number;
  z: number;
}

/**
 * 計算單一中心內室周圍所有連接通道的傳送門框位置（供 TardisInteriorScene 渲染與 CameraRig 碰撞傳送共用）
 */
export function getCenterChannelPortals(
  centerId: CenterId,
  roomRadius: number
): CenterChannelPortal[] {
  const connected = CHANNELS.filter(
    (ch) => ch.centers[0] === centerId || ch.centers[1] === centerId
  );
  const count = Math.max(connected.length, 1);
  const portalR = Math.max(6, roomRadius - 1.8);

  return connected.map((ch, idx) => {
    const isFirst = ch.centers[0] === centerId;
    const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
    return {
      channel: ch,
      fromCenter: centerId,
      toCenter: isFirst ? ch.centers[1] : ch.centers[0],
      fromGate: isFirst ? ch.gates[0] : ch.gates[1],
      toGate: isFirst ? ch.gates[1] : ch.gates[0],
      enterFromEnd: isFirst ? 'start' : 'end',
      angle,
      x: Math.cos(angle) * portalR,
      z: Math.sin(angle) * portalR,
    };
  });
}

function createSignTexture(
  line1: string,
  line2: string,
  accent: string,
  bg = 'rgba(15, 23, 42, 0.88)'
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
    ctx.font = '800 54px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
    ctx.fillText(line1, w / 2, h * 0.38);

    ctx.fillStyle = accent;
    ctx.font = '700 34px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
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
  width = 3.6,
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

function buildCenterFloorShape(shapeType: string, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  if (shapeType === 'square') {
    const h = radius * 0.86;
    s.moveTo(-h, -h);
    s.lineTo(h, -h);
    s.lineTo(h, h);
    s.lineTo(-h, h);
    s.closePath();
    return s;
  }
  if (shapeType === 'diamond') {
    s.moveTo(0, -radius);
    s.lineTo(radius, 0);
    s.lineTo(0, radius);
    s.lineTo(-radius, 0);
    s.closePath();
    return s;
  }
  // 三角形中心：以圓形外接底板加上醒目內接三角形地坪
  const sides = 3;
  const startAngle =
    shapeType === 'triangle-up'
      ? -Math.PI / 2
      : shapeType === 'triangle-down'
        ? Math.PI / 2
        : shapeType === 'triangle-left'
          ? Math.PI
          : 0;
  for (let i = 0; i < sides; i++) {
    const a = startAngle + (i / sides) * Math.PI * 2;
    const x = Math.cos(a) * radius * 1.08;
    const y = Math.sin(a) * radius * 1.08;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

/**
 * 九中心 TARDIS 1:1 獨立大空間：
 * - 實心碰撞地板（不可穿地）
 * - 周圍為開放邊界＋各連接通道門框（走入門框直通 1:1 通道隧道；往天空或四周飛出即退回外部人體圖）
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

  const portals = useMemo(() => getCenterChannelPortals(centerId, roomR), [centerId, roomR]);

  const shapedFloorGeom = useMemo(() => {
    const shape = buildCenterFloorShape(centerInfo.shape, roomR * 0.88);
    const geom = new THREE.ShapeGeometry(shape);
    geom.rotateX(Math.PI / 2);
    return geom;
  }, [centerInfo.shape, roomR]);

  useEffect(() => () => shapedFloorGeom.dispose(), [shapedFloorGeom]);

  return (
    <group name={`TARDIS_Center_${centerId}`}>
      {/* 日後載入 World Labs Atlas .spz（SparkJS）1:1 場景之專屬掛載槽 */}
      <group name={`AtlasSpzMountSlot_${centerId}`} />

      {/* 實心圓形主地板（不可穿地） */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <circleGeometry args={[roomR + 1.2, 64]} />
        <meshStandardMaterial color="#111827" roughness={0.85} metalness={0.12} />
      </mesh>

      {/* 中心對應形狀發光地坪 */}
      <mesh geometry={shapedFloorGeom} position={[0, 0.03, 0]}>
        <meshStandardMaterial
          color={accentColor}
          emissive={accentColor}
          emissiveIntensity={0.22}
          roughness={0.6}
          metalness={0.15}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* 地板網格與開放邊界光環（提示往天空或穿出邊界即可飛回外部人體圖） */}
      <gridHelper args={[roomR * 2, 24, accentColor, '#334155']} position={[0, 0.05, 0]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
        <ringGeometry args={[roomR + 0.5, roomR + 1.0, 72]} />
        <meshBasicMaterial color={accentColor} transparent opacity={0.65} side={THREE.DoubleSide} />
      </mesh>

      {/* 上空飛出邊界指示環（飛高超過 roomH 自動退回外部人體圖） */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, roomH, 0]}>
        <ringGeometry args={[roomR - 0.3, roomR + 0.3, 72]} />
        <meshBasicMaterial color={accentColor} transparent opacity={0.28} side={THREE.DoubleSide} />
      </mesh>

      {/* 中央空中場域名牌 */}
      <PortalSign
        line1={`${centerInfo.name} · ${meta.en}`}
        line2={`${meta.theme}（往上或穿出邊界返回外部 · 走入門框進通道）`}
        accent={accentColor}
        position={[0, 6.2, -roomR * 0.42]}
        rotationY={0}
        width={9.5}
      />

      {/* 連接至各通道的實體傳送門框 */}
      {portals.map((p) => {
        const isChannelActive =
          activeGateSet.has(p.channel.gates[0]) && activeGateSet.has(p.channel.gates[1]);
        const isGateLit = activeGateSet.has(p.fromGate);
        const portalColor = isChannelActive
          ? config.colorChannelActive
          : isGateLit
            ? '#f59e0b'
            : '#64748b';
        const toInfo = centerMap[p.toCenter];
        const faceCenterRotY = Math.atan2(-p.x, -p.z);

        return (
          <group
            key={p.channel.id}
            name={`Portal_${p.channel.id}`}
            position={[p.x, 0, p.z]}
            rotation={[0, faceCenterRotY, 0]}
          >
            {/* 左柱、右柱與頂樑 */}
            <mesh position={[-1.9, 2.3, 0]}>
              <boxGeometry args={[0.35, 4.6, 0.6]} />
              <meshStandardMaterial color={portalColor} emissive={portalColor} emissiveIntensity={0.45} />
            </mesh>
            <mesh position={[1.9, 2.3, 0]}>
              <boxGeometry args={[0.35, 4.6, 0.6]} />
              <meshStandardMaterial color={portalColor} emissive={portalColor} emissiveIntensity={0.45} />
            </mesh>
            <mesh position={[0, 4.6, 0]}>
              <boxGeometry args={[4.15, 0.38, 0.65]} />
              <meshStandardMaterial color={portalColor} emissive={portalColor} emissiveIntensity={0.55} />
            </mesh>

            {/* 半透明能量門幕 */}
            <mesh position={[0, 2.25, 0]}>
              <planeGeometry args={[3.45, 4.35]} />
              <meshBasicMaterial
                color={portalColor}
                transparent
                opacity={isChannelActive ? 0.28 : 0.14}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>

            {/* 門框上方通道指示牌 */}
            <PortalSign
              line1={`通道 ${p.channel.id}（閘門 ${p.fromGate}）`}
              line2={`通往 ${toInfo?.name ?? p.toCenter}`}
              accent={portalColor}
              position={[0, 5.75, 0]}
              rotationY={0}
              width={4.2}
            />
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

  // 管內流動微中子粒子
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

      {/* 隧道結構環肋（增強第一人稱速度感與空間深度） */}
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
          <meshBasicMaterial color={activeA ? config.colorChannelActive : '#38bdf8'} transparent opacity={0.22} side={THREE.DoubleSide} />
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
          <meshBasicMaterial color={activeB ? config.colorChannelActive : '#38bdf8'} transparent opacity={0.22} side={THREE.DoubleSide} />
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
