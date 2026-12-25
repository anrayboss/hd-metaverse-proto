import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { Line, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import {
  CENTERS,
  CENTER_LINKS,
  CHANNELS,
  CenterId,
  CenterInfo,
  GATE_BY_NUMBER,
} from '../data/mandalaData';
import { VariableArrow, ViewMode } from '../engine/hdCalculator';
import { ChannelCardItem, useWorldStore, VariableDetailLevel } from '../store/useWorldStore';
import { useViewStore } from '../store/useViewStore';
import { useSceneConfigStore } from '../store/useSceneConfigStore';
import { getMandalaCenterZ } from './WorldMapPreview3D';
import {
  bodyGraphPhysics,
  CenterRoomPhysics,
  ChannelPipePhysics,
  computeConvexHullXZ,
  Vec2XZ,
} from './bodyGraphPhysics';

const BODYGRAPH_GLB_URL = '/models/bodygraph.glb';

const CENTER_NAME_TO_ID: Record<string, CenterId> = {
  center_head: 'head',
  center_ajna: 'ajna',
  center_throat: 'throat',
  center_g: 'g',
  center_ego: 'ego',
  center_solar: 'solar',
  center_spleen: 'spleen',
  center_sacral: 'sacral',
  center_root: 'root',
};

/** 整合迴路 6 條通道（10、20、34、57 彼此連通，由 5 段管線＋2 匯流點重拉） */
const INTEGRATION_ALL_IDS = new Set(['57-20', '10-20', '34-20', '34-10', '57-10', '34-57']);

/** 整合迴路各閘門延伸段對應之 3 條通道 ID */
const INTEGRATION_GATE_CHANNEL_IDS: Record<number, string[]> = {
  10: ['10-20', '34-10', '57-10'],
  20: ['10-20', '34-20', '57-20'],
  34: ['34-20', '34-10', '34-57'],
  57: ['57-20', '57-10', '34-57'],
};

/** 根中心左右兩側 6 條通道端點（58/41/38/54/39/19），同步沿鳥瞰下方（+Z）平移並保持通道連接 */
const ROOT_SIDE_SHIFT_GATES = new Set([58, 41, 38, 54, 39, 19]);

/** 喉嚨左右上角 16、35 閘門通道端點，可由調參面板調整 Z 軸位移並保持通道連接 */
const THROAT_TOP_SHIFT_GATES = new Set([16, 35]);

/** 三角形中心（較窄尖角），閘門數字需較大幅度往中心內縮避免超出邊界 */
const TRIANGLE_CENTERS = new Set<CenterId>(['head', 'ajna', 'ego', 'solar', 'spleen']);

/** 計算點 P 投影到線段 A-B 上的匯流點（限制在 t ∈ [0.22, 0.78] 以保持自然接管） */
function projectPointToSegment(
  p: THREE.Vector3,
  a: THREE.Vector3,
  b: THREE.Vector3
): THREE.Vector3 {
  const ab = b.clone().sub(a);
  const lenSq = ab.lengthSq();
  if (lenSq < 1e-6) return a.clone().lerp(b, 0.5);
  const t = Math.max(0.22, Math.min(0.78, p.clone().sub(a).dot(ab) / lenSq));
  return a.clone().addScaledVector(ab, t);
}

interface WallClipResult {
  point: THREE.Vector3;
  normal: THREE.Vector3 | null;
}

/**
 * 將通道端點以 Raycaster 精準裁切至目標能量中心外牆表面，並回傳外牆面法線：
 * - 供斜口圓柱（Miter-Cut Tube）依實際牆面夾角裁出 100% 密合的斜口
 * - 確保非 90° 斜邊（三角形中心）外看無縫貼牆、內部房間零突刺
 */
function clipEndpointToCenterWall(
  midLocal: THREE.Vector3,
  endLocal: THREE.Vector3,
  modelRoot: THREE.Object3D,
  centerMeshes?: THREE.Mesh[]
): WallClipResult {
  if (!centerMeshes || centerMeshes.length === 0) return { point: endLocal, normal: null };

  modelRoot.updateMatrixWorld(true);
  const midWorld = midLocal.clone();
  const endWorld = endLocal.clone();
  modelRoot.localToWorld(midWorld);
  modelRoot.localToWorld(endWorld);

  const vec = endWorld.clone().sub(midWorld);
  const totalDist = vec.length();
  if (totalDist < 1e-4) return { point: endLocal, normal: null };
  const dir = vec.divideScalar(totalDist);

  const raycaster = new THREE.Raycaster(midWorld, dir, 0, totalDist + 0.5);
  const hits = raycaster.intersectObjects(centerMeshes, false);
  if (hits.length === 0) return { point: endLocal, normal: null };

  const hit = hits[0];
  const hitLocal = hit.point.clone();
  modelRoot.worldToLocal(hitLocal);

  let normalLocal: THREE.Vector3 | null = null;
  if (hit.face) {
    // 將命中面法線由 mesh 局部 → 世界 → modelRoot 局部
    const normalWorld = hit.face.normal
      .clone()
      .transformDirection(hit.object.matrixWorld)
      .normalize();
    const invRootMat = modelRoot.matrixWorld.clone().invert();
    normalLocal = normalWorld.transformDirection(invRootMat).normalize();
  }

  return { point: hitLocal, normal: normalLocal };
}

/**
 * 建立兩端依牆面法線精準斜切（Miter-Cut）的中空圓柱管 BufferGeometry：
 * - 90° 牆自動為平口，斜角三角形外牆自動切出完全貼齊該面的斜口
 */
function buildMiterTubeGeometry(
  pStart: THREE.Vector3,
  pEnd: THREE.Vector3,
  radius: number,
  startNormal: THREE.Vector3 | null,
  endNormal: THREE.Vector3 | null,
  radialSegments = 24
): THREE.BufferGeometry {
  const axis = pEnd.clone().sub(pStart);
  const len = axis.length();
  const dir = len > 1e-6 ? axis.clone().divideScalar(len) : new THREE.Vector3(0, 1, 0);

  // 建立垂直於管軸的局部基底 (u, v)
  const refUp = Math.abs(dir.y) < 0.92 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const u = new THREE.Vector3().crossVectors(dir, refUp).normalize();
  const v = new THREE.Vector3().crossVectors(dir, u).normalize();

  const maxSlant = Math.min(radius * 2.2, len * 0.45);
  const denomS = startNormal ? dir.dot(startNormal) : 0;
  const denomE = endNormal ? dir.dot(endNormal) : 0;
  const useStartMiter = startNormal !== null && Math.abs(denomS) > 0.2;
  const useEndMiter = endNormal !== null && Math.abs(denomE) > 0.2;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const ringOffset = new THREE.Vector3();
  const radialNorm = new THREE.Vector3();
  const vStart = new THREE.Vector3();
  const vEnd = new THREE.Vector3();

  for (let i = 0; i <= radialSegments; i++) {
    const theta = (i / radialSegments) * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    radialNorm.set(0, 0, 0).addScaledVector(u, cosT).addScaledVector(v, sinT).normalize();
    ringOffset.copy(radialNorm).multiplyScalar(radius);

    const tS = useStartMiter
      ? THREE.MathUtils.clamp(-ringOffset.dot(startNormal!) / denomS, -maxSlant, maxSlant)
      : 0;
    const tE = useEndMiter
      ? THREE.MathUtils.clamp(-ringOffset.dot(endNormal!) / denomE, -maxSlant, maxSlant)
      : 0;

    vStart.copy(pStart).add(ringOffset).addScaledVector(dir, tS);
    vEnd.copy(pEnd).add(ringOffset).addScaledVector(dir, tE);

    // 頂點 2*i（起點斜口）與 2*i+1（終點斜口）
    positions.push(vStart.x, vStart.y, vStart.z, vEnd.x, vEnd.y, vEnd.z);
    normals.push(
      radialNorm.x, radialNorm.y, radialNorm.z,
      radialNorm.x, radialNorm.y, radialNorm.z
    );
    const uCoord = i / radialSegments;
    uvs.push(uCoord, 0, uCoord, 1);

    if (i < radialSegments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeBoundingSphere();
  return geom;
}

/**
 * 單條可進入的中空 3D 通道管（openEnded + DoubleSide 內壁，兩端依外牆法線精準斜切貼齊）
 */
function ChannelConduit({
  channelId,
  channelName,
  gates,
  start,
  end,
  startNormal = null,
  endNormal = null,
  activeA,
  activeB,
  flowReversed = false,
  isLight,
  isInInterior,
  isActiveInteriorChannel,
  onSelectChannel,
}: {
  channelId: string;
  channelName: string;
  gates: [number, number];
  start: THREE.Vector3;
  end: THREE.Vector3;
  startNormal?: THREE.Vector3 | null;
  endNormal?: THREE.Vector3 | null;
  activeA: boolean;
  activeB: boolean;
  flowReversed?: boolean;
  isLight: boolean;
  isInInterior: boolean;
  isActiveInteriorChannel: boolean;
  onSelectChannel: () => void;
}) {
  const pulseRef = useRef<THREE.Mesh>(null);
  const config = useSceneConfigStore((s) => s.config);
  const editGateDigits = useSceneConfigStore((s) => s.editGateDigits);
  const bothActive = activeA && activeB;
  const hasAnyActive = activeA || activeB;

  const inactiveColor = isLight ? config.colorChannelInactive : '#334155';
  const activeColor = config.colorChannelActive;
  // 進入人體圖內部空間時，全部通道皆展開為可通行中空管徑
  const radius = isInInterior
    ? config.channelInsideRadius
    : bothActive
      ? config.channelActiveRadius
      : config.channelRadius;

  const { geomA, geomB, dir, length, startPt } = useMemo(() => {
    const rawVec = end.clone().sub(start);
    const len = rawVec.length();
    const d = len > 1e-6 ? rawVec.clone().divideScalar(len) : new THREE.Vector3(0, 1, 0);
    const mid = start.clone().add(end).multiplyScalar(0.5);
    return {
      geomA: buildMiterTubeGeometry(start, mid, radius, startNormal, null, 24),
      geomB: buildMiterTubeGeometry(mid, end, radius, null, endNormal, 24),
      dir: d,
      length: len,
      startPt: start.clone(),
    };
  }, [start, end, radius, startNormal, endNormal]);

  useEffect(() => {
    return () => {
      geomA.dispose();
      geomB.dispose();
    };
  }, [geomA, geomB]);

  useFrame((state) => {
    if (!pulseRef.current || !hasAnyActive) return;
    const tMin = activeA ? 0 : 0.5;
    const tMax = activeB ? 1 : 0.5;
    const span = tMax - tMin;
    if (span <= 0) return;
    // 維持固定物理流速，僅流經有定義的閘門半段（沒開的閘門不流過），方向一律依通道字典.md
    const speed = (bothActive ? config.channelPulseSpeed : config.channelPulseSpeed * 0.88) / span;
    const phase = (state.clock.elapsedTime * speed + (gates[0] % 7) * 0.13) % 1;
    const t = flowReversed ? tMax - phase * span : tMin + phase * span;
    pulseRef.current.position.copy(startPt).addScaledVector(dir, t * length);
  });

  return (
    <group
      name={`Channel_${channelId}_${channelName}`}
      onClick={(e) => {
        if (isInInterior || editGateDigits || e.delta > 8) return;
        e.stopPropagation();
        onSelectChannel();
      }}
      onPointerOver={(e) => {
        if (isInInterior || editGateDigits) return;
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        if (isInInterior || editGateDigits) return;
        document.body.style.cursor = 'auto';
      }}
    >
      {/* 前半段斜口中空管：飛入人體圖後整個人體圖（含全通道）統一變半透明 */}
      <mesh geometry={geomA} renderOrder={isInInterior ? 3 : 0}>
        <meshStandardMaterial
          color={activeA ? activeColor : inactiveColor}
          emissive={activeA ? activeColor : '#0f172a'}
          emissiveIntensity={activeA ? 0.65 : 0.12}
          roughness={0.35}
          metalness={0.25}
          side={THREE.DoubleSide}
          transparent={isInInterior}
          opacity={isInInterior ? config.macroSpaceOpacity : 1}
          depthWrite={!isInInterior}
        />
      </mesh>

      {/* 後半段斜口中空管：飛入人體圖後整個人體圖（含全通道）統一變半透明 */}
      <mesh geometry={geomB} renderOrder={isInInterior ? 3 : 0}>
        <meshStandardMaterial
          color={activeB ? activeColor : inactiveColor}
          emissive={activeB ? activeColor : '#0f172a'}
          emissiveIntensity={activeB ? 0.65 : 0.12}
          roughness={0.35}
          metalness={0.25}
          side={THREE.DoubleSide}
          transparent={isInInterior}
          opacity={isInInterior ? config.macroSpaceOpacity : 1}
          depthWrite={!isInInterior}
        />
      </mesh>

      {/* 能量微中子光點：僅依通道字典.md 方向流經有定義閘門，未開啟閘門不流過 */}
      {hasAnyActive && (
        <mesh ref={pulseRef}>
          <sphereGeometry
            args={[
              isInInterior
                ? config.channelPulseSize * 0.35
                : bothActive
                  ? config.channelPulseSize
                  : config.channelPulseSize * 0.85,
              12,
              12,
            ]}
          />
          <meshStandardMaterial
            color={bothActive ? '#fef08a' : '#fde68a'}
            emissive="#f59e0b"
            emissiveIntensity={bothActive ? 1.8 : 1.35}
            transparent
            opacity={bothActive ? 0.95 : 0.88}
          />
        </mesh>
      )}
    </group>
  );
}

/** 與 public/assets/body-graph.svg (#arrow-tr-right) 完全一致的 2D 書法風格右箭頭貝茲路徑 */
const BODYGRAPH_2D_ARROW_RIGHT_PATH =
  'M164.744,39.62c-0.471,0.183-0.9,0.38-1.29,0.589s-0.744,0.443-1.063,0.705' +
  'c-0.317,0.261-0.607,0.554-0.865,0.878c-0.26,0.324-0.496,0.693-0.71,1.105c-0.105,0.199-0.238,0.329-0.4,0.388' +
  'c-0.163,0.061-0.319,0.09-0.471,0.09c-0.127,0-0.246-0.024-0.363-0.074c-0.119-0.05-0.225-0.117-0.318-0.201' +
  'c-0.095-0.083-0.171-0.181-0.229-0.294c-0.057-0.112-0.085-0.23-0.085-0.356c0-0.163,0.03-0.306,0.091-0.431' +
  'c0.061-0.127,0.152-0.257,0.277-0.392c0.396-0.398,0.922-0.742,1.576-1.031c0.654-0.29,1.472-0.55,2.454-0.78h-1.41' +
  'c-1.256,0-2.368,0.043-3.34,0.129c-0.973,0.086-1.84,0.182-2.6,0.286c-0.762,0.105-1.431,0.201-2.008,0.287' +
  'c-0.579,0.086-1.097,0.129-1.557,0.129c-0.355,0-0.632-0.093-0.833-0.279c-0.196-0.185-0.296-0.44-0.296-0.764' +
  'c0-0.325,0.1-0.58,0.296-0.764c0.201-0.186,0.478-0.279,0.833-0.279c0.46,0,0.978,0.043,1.557,0.129' +
  'c0.577,0.086,1.246,0.183,2.008,0.29c0.76,0.108,1.627,0.205,2.6,0.291c0.972,0.086,2.084,0.129,3.34,0.129h1.41' +
  'c-0.982-0.236-1.8-0.497-2.454-0.784s-1.18-0.632-1.576-1.035c-0.125-0.136-0.217-0.266-0.277-0.388s-0.091-0.266-0.091-0.427' +
  'c0-0.131,0.028-0.252,0.085-0.365c0.059-0.112,0.135-0.21,0.229-0.294c0.094-0.083,0.199-0.149,0.318-0.2' +
  'c0.117-0.05,0.236-0.074,0.363-0.074c0.151,0,0.308,0.031,0.471,0.093c0.162,0.063,0.295,0.191,0.4,0.385' +
  'c0.214,0.413,0.45,0.781,0.71,1.105c0.258,0.324,0.548,0.616,0.865,0.879c0.318,0.26,0.673,0.496,1.063,0.705' +
  'c0.39,0.209,0.819,0.406,1.29,0.588V39.62z';

/** 以與 2D body-graph.svg 相同的 Times New Roman 字形繪製高解析水平置中 CTB 標籤 */
function VariableLabel3D({
  text,
  color,
  position,
}: {
  text: string;
  color: string;
  position: [number, number, number];
}) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = color;
      ctx.font = '500 74px "Times New Roman", "TimesNewRomanPSMT", Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 4);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  }, [text, color]);

  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <mesh position={position} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[4.4, 1.1]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/**
 * 3D 人體圖四箭頭（Variables）：
 * - 直接採用 2D body-graph.svg 的書法箭頭貝茲路徑擠出 3D 幾何，並以同款 Times New Roman 字形繪製數值
 * - 佈局對齊 2D：箭頭置中在上，CT / CTB 水平一排置中在箭頭正下方
 * - 同步連動 variableDetailLevel、viewMode 與南北交點開關
 */
function VariableArrows3D({
  variables,
  headPos,
  ajnaPos,
  viewMode,
  variableDetailLevel,
  showNodes,
  isLight,
}: {
  variables: VariableArrow[];
  headPos?: THREE.Vector3;
  ajnaPos?: THREE.Vector3;
  viewMode: ViewMode;
  variableDetailLevel: VariableDetailLevel;
  showNodes: boolean;
  isLight: boolean;
}) {
  const config = useSceneConfigStore((s) => s.config);

  const arrowGeo = useMemo(() => {
    const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg"><path d="${BODYGRAPH_2D_ARROW_RIGHT_PATH}"/></svg>`;
    const parsed = new SVGLoader().parse(svgMarkup);
    const shapes = parsed.paths.flatMap((p) => SVGLoader.createShapes(p));
    const geo = new THREE.ExtrudeGeometry(shapes, {
      depth: 0.14,
      bevelEnabled: false,
      curveSegments: 24,
    });
    geo.computeBoundingBox();
    if (geo.boundingBox) {
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      geo.boundingBox.getSize(size);
      geo.boundingBox.getCenter(center);
      geo.translate(-center.x, -center.y, 0);
      const targetWidth = 2.75;
      const s = targetWidth / Math.max(size.x, 0.001);
      // 翻轉 Y 以對齊 SVG 座標方向並等比縮放（深度維持約 0.14）
      geo.scale(s, -s, 1);
    }
    geo.computeVertexNormals();
    return geo;
  }, []);

  useEffect(() => () => arrowGeo.dispose(), [arrowGeo]);

  const ajnaZ = ajnaPos ? ajnaPos.z : -8.7;
  const halfRowGap = 2.05;
  const topZ = ajnaZ - halfRowGap;
  const botZ = ajnaZ + halfRowGap;
  const yArrow = 0.22;
  const yText = 0.4;

  const personalityColor = isLight ? config.colorPersonality : '#e2e8f0';

  if (variableDetailLevel === 0) return null;

  return (
    <group name="VariableArrows3D">
      {variables.map((v) => {
        const isNodeArrow = v.position === 'bl' || v.position === 'br';
        const sideVisible =
          viewMode === 1 ||
          (viewMode === 0 && v.side === 'design') ||
          (viewMode === 2 && v.side === 'personality');
        const visible = sideVisible && (!isNodeArrow || showNodes);
        if (!visible) return null;

        const isLeftSide = v.position === 'tl' || v.position === 'bl';
        const rowZ = v.position === 'tl' || v.position === 'tr' ? topZ : botZ;
        const colX = isLeftSide ? -6.6 : 6.6;
        const color = isLeftSide ? '#000000' : personalityColor;
        const labelText =
          variableDetailLevel >= 3
            ? `C${v.color} T${v.tone} B${v.base}`
            : `C${v.color} T${v.tone}`;

        return (
          <group key={v.position} name={`VariableArrow_${v.position}`}>
            <mesh
              geometry={arrowGeo}
              position={[colX, yArrow, rowZ - 0.15]}
              rotation={[-Math.PI / 2, 0, v.isLeft ? Math.PI : 0]}
            >
              <meshStandardMaterial
                color={color}
                emissive={color}
                emissiveIntensity={isLight ? 0.15 : 0.45}
                roughness={0.4}
                metalness={0.15}
                side={THREE.DoubleSide}
              />
            </mesh>

            {variableDetailLevel >= 2 && (
              <VariableLabel3D text={labelText} color={color} position={[colX, yText, rowZ + 1.15]} />
            )}
          </group>
        );
      })}
    </group>
  );
}

/** 建立單一閘門黑體數字 CanvasTexture（正擺於中心頂面，不跟隨鏡頭） */
function createGateDigitTexture(gateNum: number, color: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = color;
    ctx.font =
      '900 82px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", "Heiti TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(gateNum), canvas.width / 2, canvas.height / 2 + 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 3D 人體圖中心表面平面黑體閘門數字：
 * - 全部 64 閘門統一採平面正擺黑體數字（不跟隨鏡頭）、統一採用 colorBodyGraphGateUndefined 色碼
 * - 開啟調參面板「✋ 拖曳調整閘門數字位置」後，可直接用滑鼠於中心表面即時拖曳各閘門位置並寫回 JSON
 */
function BodyGraphGateNumbers3D({
  gatePositions,
  centerPositions,
  centerTopYs,
  isInInterior,
  hiddenCenterId,
  onSelectGate,
}: {
  gatePositions: Record<number, THREE.Vector3>;
  centerPositions: Partial<Record<CenterId, THREE.Vector3>>;
  centerTopYs: Partial<Record<CenterId, number>>;
  isInInterior: boolean;
  hiddenCenterId: CenterId | null;
  onSelectGate: (gateNum: number, pos: THREE.Vector3) => void;
}) {
  const { camera, gl } = useThree();
  const groupRef = useRef<THREE.Group>(null);
  const config = useSceneConfigStore((s) => s.config);
  const editGateDigits = useSceneConfigStore((s) => s.editGateDigits);
  const setIsDraggingGateDigit = useSceneConfigStore((s) => s.setIsDraggingGateDigit);
  const setGateDigitOffset = useSceneConfigStore((s) => s.setGateDigitOffset);
  const [draggingGate, setDraggingGate] = useState<number | null>(null);

  const dragCtxRef = useRef<{
    gateNum: number;
    baseX: number;
    baseZ: number;
    planeWorldY: number;
    grabOffsetX: number;
    grabOffsetZ: number;
  } | null>(null);

  const gateEntries = useMemo(
    () =>
      Object.entries(gatePositions)
        .map(([k, pos]) => {
          const gateNum = Number(k);
          const info = GATE_BY_NUMBER[gateNum];
          const centerId = info?.centerId;
          const centerPos = centerId ? centerPositions[centerId] : undefined;
          const surfaceY = (centerId ? centerTopYs[centerId] : undefined) ?? pos.y;
          const insetRatio = centerId && TRIANGLE_CENTERS.has(centerId) ? 0.36 : 0.25;
          const baseX = centerPos ? THREE.MathUtils.lerp(pos.x, centerPos.x, insetRatio) : pos.x;
          const baseZ = centerPos ? THREE.MathUtils.lerp(pos.z, centerPos.z, insetRatio) : pos.z;
          return { gateNum, centerId, pos, baseX, baseZ, surfaceY };
        })
        .filter((item) => Number.isFinite(item.gateNum)),
    [gatePositions, centerPositions, centerTopYs]
  );

  const textures = useMemo(() => {
    const map = new Map<number, THREE.CanvasTexture>();
    for (const { gateNum } of gateEntries) {
      map.set(gateNum, createGateDigitTexture(gateNum, config.colorBodyGraphGateUndefined));
    }
    return map;
  }, [gateEntries, config.colorBodyGraphGateUndefined]);

  useEffect(() => {
    return () => {
      textures.forEach((t) => t.dispose());
    };
  }, [textures]);

  // 監聽全域 pointermove / pointerup 完成精準水平面拖曳
  useEffect(() => {
    if (draggingGate === null) return;

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitWorld = new THREE.Vector3();
    const hitLocal = new THREE.Vector3();

    const onPointerMove = (e: PointerEvent) => {
      const ctx = dragCtxRef.current;
      const grp = groupRef.current;
      if (!ctx || !grp) return;

      const rect = gl.domElement.getBoundingClientRect();
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      plane.constant = -ctx.planeWorldY;

      if (raycaster.ray.intersectPlane(plane, hitWorld)) {
        hitLocal.copy(hitWorld);
        grp.worldToLocal(hitLocal);
        const targetX = hitLocal.x - ctx.grabOffsetX;
        const targetZ = hitLocal.z - ctx.grabOffsetZ;
        setGateDigitOffset(ctx.gateNum, targetX - ctx.baseX, targetZ - ctx.baseZ);
      }
    };

    const onPointerUp = () => {
      dragCtxRef.current = null;
      setDraggingGate(null);
      setIsDraggingGateDigit(false);
      document.body.style.cursor = editGateDigits ? 'grab' : 'auto';
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [draggingGate, camera, gl, editGateDigits, setGateDigitOffset, setIsDraggingGateDigit]);

  const size = config.bodyGraphGateNumSize;
  const offsets = config.gateDigitOffsets ?? {};

  return (
    <group ref={groupRef} name="BodyGraphGateNumbers3D">
      {gateEntries.map(({ gateNum, centerId, pos, baseX, baseZ, surfaceY }) => {
        if (hiddenCenterId && centerId === hiddenCenterId) return null;
        const tex = textures.get(gateNum);
        if (!tex) return null;

        const savedOff = offsets[String(gateNum)];
        const digitX = baseX + (savedOff ? savedOff[0] : 0);
        const digitZ = baseZ + (savedOff ? savedOff[1] : 0);
        const isDraggingThis = draggingGate === gateNum;

        return (
          <group
            key={gateNum}
            name={`GateDigit_${gateNum}`}
            position={[digitX, surfaceY + 0.024, digitZ]}
          >
            {/* 編輯模式下的半透明拖曳輔助底框 */}
            {editGateDigits && !isInInterior && (
              <mesh position={[0, -0.002, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={9}>
                <circleGeometry args={[size * 0.56, 20]} />
                <meshBasicMaterial
                  color={isDraggingThis ? '#f59e0b' : '#38bdf8'}
                  transparent
                  opacity={isDraggingThis ? 0.36 : 0.16}
                  depthWrite={false}
                  toneMapped={false}
                />
              </mesh>
            )}

            <mesh
              rotation={[-Math.PI / 2, 0, 0]}
              renderOrder={10}
              onPointerDown={(e) => {
                if (!editGateDigits || isInInterior) return;
                e.stopPropagation();
                const grp = groupRef.current;
                if (!grp) return;
                const worldPos = new THREE.Vector3(digitX, surfaceY + 0.024, digitZ);
                grp.localToWorld(worldPos);
                const hitLocal = e.point.clone();
                grp.worldToLocal(hitLocal);
                dragCtxRef.current = {
                  gateNum,
                  baseX,
                  baseZ,
                  planeWorldY: worldPos.y,
                  grabOffsetX: hitLocal.x - digitX,
                  grabOffsetZ: hitLocal.z - digitZ,
                };
                setDraggingGate(gateNum);
                setIsDraggingGateDigit(true);
                document.body.style.cursor = 'grabbing';
              }}
              onClick={(e) => {
                if (isInInterior || editGateDigits) return;
                e.stopPropagation();
                onSelectGate(gateNum, pos);
              }}
              onPointerOver={(e) => {
                if (isInInterior) return;
                e.stopPropagation();
                document.body.style.cursor = editGateDigits
                  ? draggingGate !== null
                    ? 'grabbing'
                    : 'grab'
                  : 'pointer';
              }}
              onPointerOut={() => {
                if (isInInterior || draggingGate !== null) return;
                document.body.style.cursor = 'auto';
              }}
            >
              <planeGeometry args={[size, size]} />
              <meshBasicMaterial
                map={tex}
                side={THREE.DoubleSide}
                transparent
                alphaTest={0.05}
                depthTest
                depthWrite={false}
                polygonOffset
                polygonOffsetFactor={-2}
                polygonOffsetUnits={-2}
                toneMapped={false}
              />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/**
 * 九中心房間內壁閘門數字標牌：
 * - 位於各通道連接該中心的牆面內側（洞口上方），面向房間內部
 * - 僅於玩家進入該中心房間時顯示，讓玩家在房內一眼辨識各通道對應的閘門編號
 */
interface WallGateMarker {
  key: string;
  gateNum: number;
  centerId: CenterId;
  position: [number, number, number];
  rotationY: number;
  isActive: boolean;
}

/**
 * 單個貼齊房間牆面的閘門數字標牌：
 * - 維持垂直貼牆角度（保留中心房間立體建築感）
 * - 僅依鏡頭所在側自動 180° 水平翻面，避免從半透明牆背面看成鏡像反字
 */
function WallAlignedFlipGateSign({
  position,
  baseRotationY,
  size,
  texture,
}: {
  position: [number, number, number];
  baseRotationY: number;
  size: number;
  texture: THREE.CanvasTexture;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  const worldPosRef = useRef(new THREE.Vector3());
  const baseNormalX = Math.sin(baseRotationY);
  const baseNormalZ = Math.cos(baseRotationY);

  useFrame(({ camera }) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    mesh.getWorldPosition(worldPosRef.current);
    const dx = camera.position.x - worldPosRef.current.x;
    const dz = camera.position.z - worldPosRef.current.z;
    const dot = dx * baseNormalX + dz * baseNormalZ;
    mesh.rotation.y = dot >= 0 ? baseRotationY : baseRotationY + Math.PI;
  });

  return (
    <mesh ref={meshRef} position={position} rotation={[0, baseRotationY, 0]} renderOrder={12}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial
        map={texture}
        transparent
        side={THREE.FrontSide}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}

function CenterInteriorWallGates3D({
  markers,
  activeCenterId,
}: {
  markers: WallGateMarker[];
  activeCenterId: CenterId | null;
}) {
  const config = useSceneConfigStore((s) => s.config);
  const visibleMarkers = useMemo(
    () => (activeCenterId ? markers.filter((m) => m.centerId === activeCenterId) : []),
    [markers, activeCenterId]
  );

  const textures = useMemo(() => {
    const map = new Map<string, THREE.CanvasTexture>();
    for (const m of visibleMarkers) {
      const key = `${m.gateNum}_${m.isActive ? '1' : '0'}`;
      if (map.has(key)) continue;
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = m.isActive ? 'rgba(245, 158, 11, 0.92)' : 'rgba(15, 23, 42, 0.84)';
        ctx.beginPath();
        ctx.roundRect(14, 20, 100, 88, 20);
        ctx.fill();
        ctx.strokeStyle = m.isActive ? '#fef08a' : '#cbd5e1';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font =
          '900 58px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", "Heiti TC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(m.gateNum), 64, 66);
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      tex.needsUpdate = true;
      map.set(key, tex);
    }
    return map;
  }, [visibleMarkers]);

  useEffect(() => {
    return () => {
      textures.forEach((t) => t.dispose());
    };
  }, [textures]);

  if (visibleMarkers.length === 0) return null;

  const size = config.macroWallGateNumSize;

  return (
    <group name="CenterInteriorWallGates3D">
      {visibleMarkers.map((m) => {
        const tex = textures.get(`${m.gateNum}_${m.isActive ? '1' : '0'}`);
        if (!tex) return null;
        return (
          <WallAlignedFlipGateSign
            key={m.key}
            position={m.position}
            baseRotationY={m.rotationY}
            size={size}
            texture={tex}
          />
        );
      })}
    </group>
  );
}

const _bodyGraphCamDir = new THREE.Vector3();
const STEEP_PITCH_THRESHOLD_DEG = 60;

/**
 * 讀取 Spline 匯出的 bodygraph.glb：
 * 1. 自動置中與等比縮放至中庭圓盤
 * 2. 依 Center_* 名稱套色與點擊事件
 * 3. 自動掃描所有 Gate_<編號> 物件的 3D 幾何中心，並從 CHANNELS 表自動生成立體通道管
 */
function SplineAtriumBodyGraph({
  definedCenters,
  activeGates,
  variables,
  viewMode,
  variableDetailLevel,
  showNodes,
  isLight,
  yOffset,
  isInInterior,
  interiorCenterId,
  interiorChannelId,
  onSelectCenter,
  onSelectGate,
  onSelectChannel,
}: {
  definedCenters: CenterId[];
  activeGates: number[];
  variables: VariableArrow[];
  viewMode: ViewMode;
  variableDetailLevel: VariableDetailLevel;
  showNodes: boolean;
  isLight: boolean;
  yOffset: number;
  isInInterior: boolean;
  interiorCenterId: CenterId | null;
  interiorChannelId: string | null;
  onSelectCenter: (c: CenterInfo, worldPos: [number, number, number]) => void;
  onSelectGate: (gateNum: number, worldPos: [number, number, number]) => void;
  onSelectChannel: (
    channelId: string,
    name: string,
    description: string,
    gates: [number, number],
    start: [number, number, number],
    end: [number, number, number],
    cards?: ChannelCardItem[],
    sourceGate?: number
  ) => void;
}) {
  const { scene } = useGLTF(BODYGRAPH_GLB_URL);
  const config = useSceneConfigStore((s) => s.config);
  const editGateDigits = useSceneConfigStore((s) => s.editGateDigits);
  const centerMap = useMemo(() => Object.fromEntries(CENTERS.map((c) => [c.id, c])), []);
  const [isSteepCamera, setIsSteepCamera] = useState(false);
  const isSteepRef = useRef(false);

  // 金探子在中心房間內時，偵測鏡頭與水平面夾角是否超過 60°（僅在跨越門檻時更新狀態，零多餘重繪）
  useFrame(({ camera }) => {
    if (!isInInterior || !interiorCenterId) {
      if (isSteepRef.current) {
        isSteepRef.current = false;
        setIsSteepCamera(false);
      }
      return;
    }
    camera.getWorldDirection(_bodyGraphCamDir);
    const pitchAbsDeg =
      Math.abs(Math.asin(Math.max(-1, Math.min(1, _bodyGraphCamDir.y)))) * (180 / Math.PI);
    const nextSteep = pitchAbsDeg > STEEP_PITCH_THRESHOLD_DEG;
    if (nextSteep !== isSteepRef.current) {
      isSteepRef.current = nextSteep;
      setIsSteepCamera(nextSteep);
    }
  });

  const { modelRoot, gatePositions, centerPositions, centerTopYs, centerMeshes } = useMemo(() => {
    const cloned = scene.clone(true);
    cloned.updateMatrixWorld(true);

    // 計算原始包圍盒並自動對齊中庭大小（Z 軸約 30.5 單位，底部貼齊 y = 0.08）
    const rawBox = new THREE.Box3().setFromObject(cloned);
    const rawSize = new THREE.Vector3();
    const rawCenter = new THREE.Vector3();
    rawBox.getSize(rawSize);
    rawBox.getCenter(rawCenter);

    const maxPlanar = Math.max(rawSize.x, rawSize.z, 0.001);
    const fitScale = 30.5 / maxPlanar;

    const wrapper = new THREE.Group();
    cloned.position.set(
      -rawCenter.x * fitScale,
      -rawBox.min.y * fitScale + 0.08,
      -rawCenter.z * fitScale
    );
    cloned.scale.setScalar(fitScale);
    wrapper.add(cloned);
    wrapper.updateMatrixWorld(true);

    const gates: Record<number, THREE.Vector3> = {};
    const centers: Partial<Record<CenterId, THREE.Vector3>> = {};
    const topYs: Partial<Record<CenterId, number>> = {};
    const meshesByCenter: Partial<Record<CenterId, THREE.Mesh[]>> = {};

    cloned.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;

      // 複製獨立材質，避免修改共享 material 互相污染，並預先設 DoubleSide 供 Raycaster 命中外牆
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => {
          const c = m.clone();
          c.side = THREE.DoubleSide;
          return c;
        });
      } else if (mesh.material) {
        const c = mesh.material.clone();
        c.side = THREE.DoubleSide;
        mesh.material = c;
      }

      const lower = mesh.name.toLowerCase();
      const parentLower = mesh.parent?.name?.toLowerCase() ?? '';
      const centerId = CENTER_NAME_TO_ID[lower] ?? CENTER_NAME_TO_ID[parentLower];
      if (centerId) {
        mesh.userData.centerId = centerId;
        // 複製獨立幾何並記錄原始頂點與 wrapper 空間基準，供統一調整九中心外牆延伸厚度
        mesh.geometry = mesh.geometry.clone();
        const posAttr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
        if (posAttr) {
          mesh.userData.basePositions = new Float32Array(posAttr.array as Float32Array);
        }
        const box = new THREE.Box3().setFromObject(mesh);
        const pos = new THREE.Vector3();
        box.getCenter(pos);
        centers[centerId] = pos;
        topYs[centerId] = Math.max(topYs[centerId] ?? -Infinity, box.max.y);
        if (!meshesByCenter[centerId]) meshesByCenter[centerId] = [];
        meshesByCenter[centerId]!.push(mesh);
        return;
      }

      const gateMatch = mesh.name.match(/^Gate_(\d+)$/i) ?? mesh.parent?.name?.match(/^Gate_(\d+)$/i);
      if (gateMatch) {
        const gateNum = Number(gateMatch[1]);
        mesh.userData.gateNumber = gateNum;
        const box = new THREE.Box3().setFromObject(mesh);
        const pos = new THREE.Vector3();
        box.getCenter(pos);
        gates[gateNum] = pos;
        // 閘門定位方塊僅用於拉通道與取得水平座標，渲染時隱藏改由中心頂面平面數字呈現
        mesh.visible = false;
      }
    });

    return {
      modelRoot: wrapper,
      gatePositions: gates,
      centerPositions: centers,
      centerTopYs: topYs,
      centerMeshes: meshesByCenter,
    };
  }, [scene]);

  // 依據定義中心即時更新 GLB 材質顏色（3D 定義中心獨立採用 colorBodyGraphCenterDefined，無定義用純白）
  useEffect(() => {
    modelRoot.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const centerId = mesh.userData.centerId as CenterId | undefined;
      if (!centerId) return;

      const isDef = definedCenters.includes(centerId);
      const isActiveRoom = isInInterior && interiorCenterId === centerId;
      const defColor = config.colorBodyGraphCenterDefined;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mesh.renderOrder = isInInterior ? 2 : 0;

      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial) {
          m.map = null;
          m.color.set(isDef ? defColor : '#ffffff');
          m.emissive.set(isDef ? defColor : '#ffffff');
          m.emissiveIntensity = isDef
            ? isActiveRoom
              ? config.centerEmissiveDefined * 1.35
              : config.centerEmissiveDefined
            : isLight
              ? 0.58
              : 0.25;
          m.metalness = isDef ? 0.12 : 0;
          m.roughness = isDef ? 0.45 : 0.65;
          m.side = THREE.DoubleSide;
          // 飛入人體圖後整個人體圖（全部九中心）統一變半透明，平時維持不透明
          m.transparent = isInInterior;
          m.opacity = isInInterior ? config.macroSpaceOpacity : 1;
          m.depthWrite = !isInInterior;
          m.needsUpdate = true;
        } else if ('color' in m && (m as THREE.MeshBasicMaterial).color instanceof THREE.Color) {
          const basic = m as THREE.MeshBasicMaterial;
          basic.color.set(isDef ? defColor : '#ffffff');
          basic.side = THREE.DoubleSide;
          basic.transparent = isInInterior;
          basic.opacity = isInInterior ? config.macroSpaceOpacity : 1;
          basic.depthWrite = !isInInterior;
          basic.needsUpdate = true;
        }
      }
    });
  }, [
    modelRoot,
    definedCenters,
    isLight,
    isInInterior,
    interiorCenterId,
    config.colorBodyGraphCenterDefined,
    config.centerEmissiveDefined,
    config.macroSpaceOpacity,
  ]);

  // 九中心統一向外延伸水平厚度（保持水密不裂縫、Y 軸不變，消除尖圓角與斜口管間的小縫隙）
  useEffect(() => {
    const outset = Math.max(0, config.centerWallOutset ?? 0);
    modelRoot.updateMatrixWorld(true);
    const invRootMat = modelRoot.matrixWorld.clone().invert();
    const vWorld = new THREE.Vector3();
    const vRoot = new THREE.Vector3();

    for (const [cid, meshes] of Object.entries(centerMeshes)) {
      const centerPos = centerPositions[cid as CenterId];
      if (!centerPos || !meshes) continue;

      for (const mesh of meshes) {
        const baseArr = mesh.userData.basePositions as Float32Array | undefined;
        const posAttr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
        if (!baseArr || !posAttr) continue;

        const meshToRoot = new THREE.Matrix4().multiplyMatrices(invRootMat, mesh.matrixWorld);
        const rootToMesh = meshToRoot.clone().invert();
        const outArr = posAttr.array as Float32Array;

        if (outset <= 1e-5) {
          outArr.set(baseArr);
        } else {
          for (let i = 0; i < baseArr.length; i += 3) {
            vRoot.set(baseArr[i], baseArr[i + 1], baseArr[i + 2]).applyMatrix4(meshToRoot);
            const dx = vRoot.x - centerPos.x;
            const dz = vRoot.z - centerPos.z;
            const r = Math.hypot(dx, dz);
            if (r > 1e-4) {
              const s = (r + outset) / r;
              vRoot.x = centerPos.x + dx * s;
              vRoot.z = centerPos.z + dz * s;
            }
            vWorld.copy(vRoot).applyMatrix4(rootToMesh);
            outArr[i] = vWorld.x;
            outArr[i + 1] = vWorld.y;
            outArr[i + 2] = vWorld.z;
          }
        }
        posAttr.needsUpdate = true;
        mesh.geometry.computeVertexNormals();
        mesh.geometry.computeBoundingBox();
        mesh.geometry.computeBoundingSphere();
      }
    }
  }, [modelRoot, centerMeshes, centerPositions, config.centerWallOutset]);

  // 排除 6 條整合迴路通道（10、20、34、57 彼此連通，由下方 5 段互連管線＋2 匯流點重拉）
  const standardChannels = useMemo(
    () =>
      CHANNELS.filter(
        (ch) =>
          !INTEGRATION_ALL_IDS.has(ch.id) &&
          gatePositions[ch.gates[0]] !== undefined &&
          gatePositions[ch.gates[1]] !== undefined
      ),
    [gatePositions]
  );

  // 查詢 CHANNELS 產生某閘門對應的 3 張整合迴路通道卡片
  const channelById = useMemo(() => Object.fromEntries(CHANNELS.map((c) => [c.id, c])), []);

  // 重拉 10、20、34、57 整合迴路 5 段互連管線（seg-20 / seg-10 / seg-57-20-mid / seg-34 / seg-57）
  const integrationNetwork = useMemo(() => {
    const p20 = gatePositions[20];
    const p57 = gatePositions[57];
    const p10 = gatePositions[10];
    const p34 = gatePositions[34];
    if (!p20 || !p57 || !p10 || !p34) {
      return { segments: [], junctions: [] };
    }

    const mainDir = p20.clone().sub(p57).normalize();
    const computeJunctionNormal = (fromPt: THREE.Vector3, toPt: THREE.Vector3) => {
      const bDir = toPt.clone().sub(fromPt).normalize();
      const n = bDir.clone().addScaledVector(mainDir, -bDir.dot(mainDir));
      return n.lengthSq() > 1e-6 ? n.normalize() : bDir;
    };

    // 匯流點 J10：10 閘門朝 9 點鐘方向（-X 水平）交會於 57-20 主幹線
    const dz = p20.z - p57.z;
    const t10 =
      Math.abs(dz) > 1e-5
        ? Math.max(0.08, Math.min(0.92, (p10.z - p57.z) / dz))
        : 0.65;
    const j10 = new THREE.Vector3(p57.x + t10 * (p20.x - p57.x), p10.y, p10.z);

    // 匯流點 J34：34 閘門投影至 57-20 主幹線
    const j34 = projectPointToSegment(p34, p57, p20);

    const clip20 = clipEndpointToCenterWall(j10, p20, modelRoot, centerMeshes.throat);
    const clip10 = clipEndpointToCenterWall(j10, p10, modelRoot, centerMeshes.g);
    const clip34 = clipEndpointToCenterWall(j34, p34, modelRoot, centerMeshes.sacral);
    const clip57 = clipEndpointToCenterWall(j34, p57, modelRoot, centerMeshes.spleen);

    const buildGateCards = (gateNum: number): ChannelCardItem[] =>
      (INTEGRATION_GATE_CHANNEL_IDS[gateNum] ?? [])
        .map((cid) => channelById[cid])
        .filter((c): c is (typeof CHANNELS)[number] => Boolean(c))
        .map((c) => ({
          channelId: c.id,
          name: c.name,
          description: c.description,
          gates: c.gates,
        }));

    const is20 = activeGates.includes(20);
    const is10 = activeGates.includes(10);
    const is34 = activeGates.includes(34);
    const is57 = activeGates.includes(57);
    const ch5720 = channelById['57-20'];

    const segments: Array<{
      id: string;
      name: string;
      description: string;
      gates: [number, number];
      start: THREE.Vector3;
      end: THREE.Vector3;
      startNormal: THREE.Vector3 | null;
      endNormal: THREE.Vector3 | null;
      startCenterId: CenterId | null;
      endCenterId: CenterId | null;
      activeA: boolean;
      activeB: boolean;
      flowReversed?: boolean;
      cards?: ChannelCardItem[];
      sourceGate?: number;
      wallGateNum?: number;
    }> = [
      {
        id: 'seg-20',
        name: 'Gate 20 整合分支（10-20 / 34-20 / 57-20）',
        description: '連結喉嚨中心 20 閘門與整合迴路匯流點',
        gates: [20, 10],
        start: clip20.point,
        end: j10,
        startNormal: clip20.normal,
        endNormal: null,
        startCenterId: 'throat',
        endCenterId: null,
        activeA: is20,
        activeB: is20,
        // 通道字典方向：10/34/57 → 20，故由 J10 流向 Gate 20
        flowReversed: true,
        cards: buildGateCards(20),
        sourceGate: 20,
        wallGateNum: 20,
      },
      {
        id: 'seg-10',
        name: 'Gate 10 整合分支（10-20 / 34-10 / 57-10）',
        description: '連結 G 中心 10 閘門與整合迴路匯流點',
        gates: [10, 20],
        start: clip10.point,
        end: j10,
        startNormal: clip10.normal,
        endNormal: computeJunctionNormal(p10, j10),
        startCenterId: 'g',
        endCenterId: null,
        activeA: is10,
        activeB: is10,
        cards: buildGateCards(10),
        sourceGate: 10,
        wallGateNum: 10,
      },
      {
        id: 'seg-57-20-mid',
        name: ch5720?.name ?? '第六感',
        description: ch5720?.description ?? '連結 57 與 20 的整合迴路主幹中段',
        gates: [57, 20],
        start: j10,
        end: j34,
        startNormal: null,
        endNormal: null,
        startCenterId: null,
        endCenterId: null,
        // 上半段靠近 J10（20 / 10），下半段靠近 J34（57 / 34）
        activeA: is20 || is10,
        activeB: is57 || is34,
        // 通道字典方向：57/34 → 20/10，故由 J34 流向 J10
        flowReversed: true,
      },
      {
        id: 'seg-34',
        name: 'Gate 34 整合分支（34-20 / 34-10 / 34-57）',
        description: '連結薦骨中心 34 閘門與整合迴路匯流點',
        gates: [34, 20],
        start: clip34.point,
        end: j34,
        startNormal: clip34.normal,
        endNormal: computeJunctionNormal(p34, j34),
        startCenterId: 'sacral',
        endCenterId: null,
        activeA: is34,
        activeB: is34,
        cards: buildGateCards(34),
        sourceGate: 34,
        wallGateNum: 34,
      },
      {
        id: 'seg-57',
        name: 'Gate 57 整合分支（57-20 / 57-10 / 34-57）',
        description: '連結直覺中心 57 閘門與整合迴路匯流點',
        gates: [57, 20],
        start: clip57.point,
        end: j34,
        startNormal: clip57.normal,
        endNormal: null,
        startCenterId: 'spleen',
        endCenterId: null,
        activeA: is57,
        activeB: is57,
        cards: buildGateCards(57),
        sourceGate: 57,
        wallGateNum: 57,
      },
    ];

    const junctions = [
      { id: 'junction-j10', pos: j10, active: is20 || is10 },
      { id: 'junction-j34', pos: j34, active: is57 || is34 },
    ];

    return { segments, junctions };
  }, [gatePositions, activeGates, modelRoot, centerMeshes, channelById, config.centerWallOutset]);

  const mandalaCenterZ = getMandalaCenterZ(config.worldMapRadius);

  const toWorldTuple = (v: THREE.Vector3): [number, number, number] => [
    v.x * config.bodyGraphScale,
    v.y * config.bodyGraphScale + yOffset + 0.12,
    v.z * config.bodyGraphScale + mandalaCenterZ,
  ];

  // 統一預先計算一般通道與整合分支的斜切端點與牆面法線（供渲染、內牆閘門標牌與物理碰撞共用）
  const computedStandardChannels = useMemo(() => {
    const rootDz = config.rootSideChannelOffsetZ ?? 0;
    const throatDz = config.throatTopChannelOffsetZ ?? 0;
    const gate55Dz = config.gate55ChannelOffsetZ ?? 0;
    const gate28Dz = config.gate28ChannelOffsetZ ?? 0;
    const shiftEndpoint = (gateNum: number, pt: THREE.Vector3) => {
      let dz = 0;
      if (ROOT_SIDE_SHIFT_GATES.has(gateNum)) dz += rootDz;
      if (THROAT_TOP_SHIFT_GATES.has(gateNum)) dz += throatDz;
      if (gateNum === 55) dz += gate55Dz;
      if (gateNum === 28) dz += gate28Dz;
      return dz !== 0 ? new THREE.Vector3(pt.x, pt.y, pt.z + dz) : pt;
    };

    return standardChannels.map((ch) => {
      const rawS = gatePositions[ch.gates[0]];
      const rawE = gatePositions[ch.gates[1]];
      const shiftedS = shiftEndpoint(ch.gates[0], rawS);
      const shiftedE = shiftEndpoint(ch.gates[1], rawE);
      const mid = shiftedS.clone().add(shiftedE).multiplyScalar(0.5);
      const startCenterId = GATE_BY_NUMBER[ch.gates[0]]?.centerId ?? null;
      const endCenterId = GATE_BY_NUMBER[ch.gates[1]]?.centerId ?? null;
      const clipS = clipEndpointToCenterWall(
        mid,
        shiftedS,
        modelRoot,
        startCenterId ? centerMeshes[startCenterId] : undefined
      );
      const clipE = clipEndpointToCenterWall(
        mid,
        shiftedE,
        modelRoot,
        endCenterId ? centerMeshes[endCenterId] : undefined
      );
      return { ch, startCenterId, endCenterId, clipS, clipE };
    });
  }, [
    standardChannels,
    gatePositions,
    modelRoot,
    centerMeshes,
    config.centerWallOutset,
    config.rootSideChannelOffsetZ,
    config.throatTopChannelOffsetZ,
    config.gate55ChannelOffsetZ,
    config.gate28ChannelOffsetZ,
  ]);

  // 建立每個中心房間內壁的閘門數字標牌（對應各通道洞口位置，隨鏡頭自動正對）
  const wallGateMarkers = useMemo(() => {
    const out: WallGateMarker[] = [];
    const seen = new Set<string>();

    const pushMarker = (
      centerId: CenterId | null,
      gateNum: number,
      wallPt: THREE.Vector3,
      outNormal: THREE.Vector3 | null,
      otherEnd: THREE.Vector3
    ) => {
      if (!centerId) return;
      const dedupKey = `${centerId}_${gateNum}`;
      if (seen.has(dedupKey)) return;
      seen.add(dedupKey);

      const centerPos = centerPositions[centerId];
      let inX = 0;
      let inZ = 0;
      if (outNormal && Math.hypot(outNormal.x, outNormal.z) > 0.1) {
        inX = -outNormal.x;
        inZ = -outNormal.z;
      } else if (centerPos) {
        inX = centerPos.x - wallPt.x;
        inZ = centerPos.z - wallPt.z;
      } else {
        inX = wallPt.x - otherEnd.x;
        inZ = wallPt.z - otherEnd.z;
      }
      const len = Math.hypot(inX, inZ) || 1;
      inX /= len;
      inZ /= len;

      const topY = centerTopYs[centerId] ?? wallPt.y + 0.4;
      const markerY = Math.min(topY - 0.14, wallPt.y + 0.24);
      const inset = 0.08;
      out.push({
        key: dedupKey,
        gateNum,
        centerId,
        position: [wallPt.x + inX * inset, markerY, wallPt.z + inZ * inset],
        rotationY: Math.atan2(inX, inZ),
        isActive: activeGates.includes(gateNum),
      });
    };

    for (const item of computedStandardChannels) {
      pushMarker(item.startCenterId, item.ch.gates[0], item.clipS.point, item.clipS.normal, item.clipE.point);
      pushMarker(item.endCenterId, item.ch.gates[1], item.clipE.point, item.clipE.normal, item.clipS.point);
    }
    for (const seg of integrationNetwork.segments) {
      if (seg.startCenterId && seg.wallGateNum !== undefined) {
        pushMarker(seg.startCenterId, seg.wallGateNum, seg.start, seg.startNormal, seg.end);
      }
    }
    return out;
  }, [computedStandardChannels, integrationNetwork.segments, centerPositions, centerTopYs, activeGates]);

  // 同步註冊真實九中心凸包房間與 36 條通道管線到巨觀物理引擎（bodyGraphPhysics）
  useEffect(() => {
    modelRoot.updateMatrixWorld(true);
    const invRootMat = modelRoot.matrixWorld.clone().invert();
    const scale = config.bodyGraphScale;
    const baseY = yOffset + 0.12;
    const toWorldVec = (v: THREE.Vector3) =>
      new THREE.Vector3(v.x * scale, v.y * scale + baseY, v.z * scale + mandalaCenterZ);

    const nextCenters = new Map<CenterId, CenterRoomPhysics>();
    const bMin = new THREE.Vector3(Infinity, Infinity, Infinity);
    const bMax = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    const tmpV = new THREE.Vector3();

    for (const [cid, meshes] of Object.entries(centerMeshes)) {
      if (!meshes || meshes.length === 0) continue;
      const centerId = cid as CenterId;
      const ptsXZ: Vec2XZ[] = [];
      let minY = Infinity;
      let maxY = -Infinity;

      for (const mesh of meshes) {
        const posAttr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
        if (!posAttr) continue;
        const meshToRoot = new THREE.Matrix4().multiplyMatrices(invRootMat, mesh.matrixWorld);
        for (let i = 0; i < posAttr.count; i++) {
          tmpV.fromBufferAttribute(posAttr, i).applyMatrix4(meshToRoot);
          const wx = tmpV.x * scale;
          const wy = tmpV.y * scale + baseY;
          const wz = tmpV.z * scale + mandalaCenterZ;
          ptsXZ.push({ x: wx, z: wz });
          if (wy < minY) minY = wy;
          if (wy > maxY) maxY = wy;
          bMin.x = Math.min(bMin.x, wx);
          bMin.y = Math.min(bMin.y, wy);
          bMin.z = Math.min(bMin.z, wz);
          bMax.x = Math.max(bMax.x, wx);
          bMax.y = Math.max(bMax.y, wy);
          bMax.z = Math.max(bMax.z, wz);
        }
      }

      const hull = computeConvexHullXZ(ptsXZ);
      if (hull.length < 3) continue;

      let cx = 0;
      let cz = 0;
      for (const p of hull) {
        cx += p.x;
        cz += p.z;
      }
      cx /= hull.length;
      cz /= hull.length;
      let maxR = 0;
      for (const p of hull) {
        const r = Math.hypot(p.x - cx, p.z - cz);
        if (r > maxR) maxR = r;
      }

      nextCenters.set(centerId, {
        centerId,
        hull,
        centerWorld: new THREE.Vector3(cx, THREE.MathUtils.lerp(minY, maxY, 0.45), cz),
        minY,
        maxY,
        boundingRadius: maxR,
      });
    }

    const nextChannels: ChannelPipePhysics[] = [];
    const pipeRadiusLocal = Math.max(config.channelInsideRadius, config.channelActiveRadius, config.channelRadius);
    const pipeRadiusWorld = pipeRadiusLocal * scale;

    const pushPipe = (
      channelId: string,
      name: string,
      gates: [number, number],
      startLocal: THREE.Vector3,
      endLocal: THREE.Vector3,
      startCenterId: CenterId | null,
      endCenterId: CenterId | null
    ) => {
      const startWorld = toWorldVec(startLocal);
      const endWorld = toWorldVec(endLocal);
      const vec = endWorld.clone().sub(startWorld);
      const length = vec.length();
      if (length < 1e-4) return;
      const dir = vec.divideScalar(length);
      nextChannels.push({
        channelId,
        name,
        gates,
        startWorld,
        endWorld,
        startCenterId,
        endCenterId,
        dir,
        length,
        radiusWorld: pipeRadiusWorld,
      });
    };

    for (const item of computedStandardChannels) {
      pushPipe(
        item.ch.id,
        item.ch.name,
        item.ch.gates,
        item.clipS.point,
        item.clipE.point,
        item.startCenterId,
        item.endCenterId
      );
    }
    for (const seg of integrationNetwork.segments) {
      pushPipe(
        seg.id,
        seg.name,
        seg.gates,
        seg.start,
        seg.end,
        seg.startCenterId,
        seg.endCenterId
      );
    }

    bodyGraphPhysics.centers = nextCenters;
    bodyGraphPhysics.channels = nextChannels;
    bodyGraphPhysics.boundsMin.copy(bMin);
    bodyGraphPhysics.boundsMax.copy(bMax);
    bodyGraphPhysics.version += 1;
  }, [
    modelRoot,
    centerMeshes,
    computedStandardChannels,
    integrationNetwork.segments,
    config.bodyGraphScale,
    config.centerWallOutset,
    config.channelRadius,
    config.channelActiveRadius,
    config.channelInsideRadius,
    yOffset,
    mandalaCenterZ,
  ]);

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    // 進入人體圖內部空間、閘門數字拖曳編輯模式或鏡頭拖曳旋轉時不觸發選取
    if (isInInterior || editGateDigits || e.delta > 8) return;
    const target = e.object;
    const gateNum = target.userData.gateNumber as number | undefined;
    if (gateNum !== undefined) {
      e.stopPropagation();
      const pos = gatePositions[gateNum];
      onSelectGate(gateNum, pos ? toWorldTuple(pos) : [0, yOffset + 0.5, mandalaCenterZ]);
      return;
    }
    const centerId = target.userData.centerId as CenterId | undefined;
    if (centerId) {
      e.stopPropagation();
      const info = centerMap[centerId];
      const pos = centerPositions[centerId];
      onSelectCenter(
        info,
        pos ? toWorldTuple(pos) : [info.flatPos[0], yOffset + 0.5, info.flatPos[1] + mandalaCenterZ]
      );
    }
  };

  const activeInteriorCenterPos = interiorCenterId ? centerPositions[interiorCenterId] : null;

  return (
    <group position={[0, 0.12, 0]} scale={config.bodyGraphScale}>
      {/* 中庭圓形底板（淺色模式純白底） */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 0]}>
        <circleGeometry args={[config.bodyGraphAtriumRadius, 64]} />
        {isLight ? (
          <meshBasicMaterial color={config.colorFloorLight} toneMapped={false} />
        ) : (
          <meshStandardMaterial color="#090e1c" roughness={0.9} />
        )}
      </mesh>

      {/* Spline 3D 模型（9 大中心 + 閘門定位塊） */}
      <primitive
        object={modelRoot}
        onClick={handleClick}
        onPointerOver={(e: ThreeEvent<PointerEvent>) => {
          if (isInInterior || editGateDigits) return;
          if (e.object.userData.centerId || e.object.userData.gateNumber) {
            e.stopPropagation();
            document.body.style.cursor = 'pointer';
          }
        }}
        onPointerOut={() => {
          if (isInInterior || editGateDigits) return;
          document.body.style.cursor = 'auto';
        }}
      />

      {/* 中心表面平面正擺黑體閘門數字（不跟隨鏡頭；金探子在中心房間內且鏡頭夾角 ≤60° 時隱藏該中心頂面數字改顯示內牆數字，>60° 時恢復顯示頂部數字） */}
      <BodyGraphGateNumbers3D
        gatePositions={gatePositions}
        centerPositions={centerPositions}
        centerTopYs={centerTopYs}
        isInInterior={isInInterior}
        hiddenCenterId={isInInterior && !isSteepCamera ? interiorCenterId : null}
        onSelectGate={(gateNum, pos) => onSelectGate(gateNum, toWorldTuple(pos))}
      />

      {/* 九中心房間內壁閘門數字標牌（金探子在房間內且鏡頭與水平面夾角 ≤60° 時顯示，>60° 時改顯頂部數字） */}
      <CenterInteriorWallGates3D
        markers={wallGateMarkers}
        activeCenterId={isInInterior && !isSteepCamera ? interiorCenterId : null}
      />

      {/* 當攝影機位於人體圖內部空間時，提供柔光照明看清九中心與通道連通內室 */}
      {isInInterior && (
        <pointLight
          position={
            activeInteriorCenterPos
              ? [activeInteriorCenterPos.x, activeInteriorCenterPos.y + 0.6, activeInteriorCenterPos.z]
              : [0, 1.5, 0]
          }
          intensity={config.centerInteriorLight}
          distance={26}
          color="#fef3c7"
        />
      )}

      {/* 一般通道中空管線（兩端以 Raycaster 精準斜切貼齊九中心外牆，房間內部零突刺） */}
      {computedStandardChannels.map(({ ch, clipS, clipE }) => (
        <ChannelConduit
          key={ch.id}
          channelId={ch.id}
          channelName={ch.name}
          gates={ch.gates}
          start={clipS.point}
          end={clipE.point}
          startNormal={clipS.normal}
          endNormal={clipE.normal}
          activeA={activeGates.includes(ch.gates[0])}
          activeB={activeGates.includes(ch.gates[1])}
          isLight={isLight}
          isInInterior={isInInterior}
          isActiveInteriorChannel={isInInterior && interiorChannelId === ch.id}
          onSelectChannel={() =>
            onSelectChannel(
              ch.id,
              ch.name,
              ch.description,
              ch.gates,
              toWorldTuple(clipS.point),
              toWorldTuple(clipE.point)
            )
          }
        />
      ))}

      {/* 整合迴路 5 段互連管線（10 / 20 / 34 / 57 彼此連通；四端點點擊出 3 張卡片、中段出 57-20 卡片） */}
      {integrationNetwork.segments.map((seg) => (
        <ChannelConduit
          key={seg.id}
          channelId={seg.id === 'seg-57-20-mid' ? '57-20' : seg.id}
          channelName={seg.name}
          gates={seg.gates}
          start={seg.start}
          end={seg.end}
          startNormal={seg.startNormal}
          endNormal={seg.endNormal}
          activeA={seg.activeA}
          activeB={seg.activeB}
          flowReversed={seg.flowReversed}
          isLight={isLight}
          isInInterior={isInInterior}
          isActiveInteriorChannel={isInInterior && interiorChannelId === seg.id}
          onSelectChannel={() =>
            onSelectChannel(
              seg.id === 'seg-57-20-mid' ? '57-20' : seg.id,
              seg.name,
              seg.description,
              seg.gates,
              toWorldTuple(seg.start),
              toWorldTuple(seg.end),
              seg.cards,
              seg.sourceGate
            )
          }
        />
      ))}

      {/* 整合迴路 2 顆匯流接頭球（J10 與 J34，飛入人體圖時同步變半透明） */}
      {integrationNetwork.junctions.map((j) => (
        <mesh key={j.id} position={j.pos} renderOrder={isInInterior ? 3 : 0}>
          <sphereGeometry
            args={[
              Math.max(config.junctionSphereRadius, config.channelRadius * 1.02),
              16,
              16,
            ]}
          />
          <meshStandardMaterial
            color={j.active ? config.colorChannelActive : isLight ? config.colorChannelInactive : '#475569'}
            emissive={j.active ? config.colorChannelActive : '#0f172a'}
            emissiveIntensity={j.active ? 0.65 : 0.1}
            side={THREE.DoubleSide}
            transparent={isInInterior}
            opacity={isInInterior ? config.macroSpaceOpacity : 1}
            depthWrite={!isInInterior}
          />
        </mesh>
      ))}

      {/* 3D 曼陀羅四箭頭（Variables）：位置對齊 2D 本命圖（頭頂與邏輯中心兩側） */}
      {variables.length > 0 && (
        <VariableArrows3D
          variables={variables}
          headPos={centerPositions.head}
          ajnaPos={centerPositions.ajna}
          viewMode={viewMode}
          variableDetailLevel={variableDetailLevel}
          showNodes={showNodes}
          isLight={isLight}
        />
      )}
    </group>
  );
}

useGLTF.preload(BODYGRAPH_GLB_URL);

function generateHumanSilhouettePoints(count: number) {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const cInner = new THREE.Color('#7dd3fc');
  const cOuter = new THREE.Color('#818cf8');
  const scale = 1.62;

  for (let i = 0; i < count; i++) {
    const r = Math.random();
    let x = 0;
    let y = 0;
    let z = 0;

    if (r < 0.14) {
      const u = Math.random() * Math.PI * 2;
      const v = Math.acos(2 * Math.random() - 1);
      const rad = 1.35 + (Math.random() - 0.5) * 0.12;
      x = rad * Math.sin(v) * Math.cos(u) * 0.88;
      y = 6.2 + rad * Math.cos(v) * 1.1;
      z = rad * Math.sin(v) * Math.sin(u) * 0.92;
    } else if (r < 0.19) {
      const a = Math.random() * Math.PI * 2;
      const rad = 0.62 + (Math.random() - 0.5) * 0.1;
      x = Math.cos(a) * rad;
      y = 3.9 + Math.random() * 1.1;
      z = Math.sin(a) * rad;
    } else if (r < 0.65) {
      const t = Math.random();
      const a = Math.random() * Math.PI * 2;
      const width = 2.1 + Math.sin(t * Math.PI * 0.9) * 1.45 + (t > 0.7 ? (t - 0.7) * 2.2 : 0);
      const depth = 1.25 + Math.sin(t * Math.PI) * 0.55;
      const jitter = 0.92 + Math.random() * 0.16;
      x = Math.cos(a) * width * jitter;
      y = -4.8 + t * 8.6;
      z = Math.sin(a) * depth * jitter;
    } else if (r < 0.84) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const t = Math.random();
      const a = Math.random() * Math.PI * 2;
      const armRad = 0.55 * (1 - t * 0.35);
      const cx = side * (3.2 + t * 2.4);
      const cy = 3.3 - t * 5.2;
      const cz = Math.sin(t * Math.PI) * 0.5;
      x = cx + Math.cos(a) * armRad;
      y = cy + Math.sin(a) * armRad * 0.6;
      z = cz + Math.sin(a) * armRad;
    } else {
      const a = Math.random() * Math.PI * 2;
      const rad = 1.4 + Math.random() * 3.8;
      x = Math.cos(a) * rad;
      y = -5.4 + (Math.random() - 0.5) * 1.4;
      z = Math.sin(a) * rad * 0.68;
    }

    positions[i * 3] = x * scale;
    positions[i * 3 + 1] = y * scale + 9.2;
    positions[i * 3 + 2] = z * scale;

    const mix = Math.min(1, Math.max(0, (y + 6) / 14));
    const c = cOuter.clone().lerp(cInner, mix);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  return { positions, colors };
}

function CenterNode({
  center,
  isDefined,
  isSelected,
  onSelect,
}: {
  center: CenterInfo;
  isDefined: boolean;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const meshRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    if (meshRef.current) {
      const t = state.clock.elapsedTime;
      const baseScale = isSelected ? 1.25 : 1;
      const pulse = isDefined ? 1 + Math.sin(t * 2.4 + center.position[1]) * 0.06 : 1;
      meshRef.current.scale.setScalar(baseScale * pulse);
    }
  });

  const rotZ =
    center.shape === 'triangle-down'
      ? Math.PI
      : center.shape === 'triangle-left'
        ? Math.PI / 2
        : center.shape === 'triangle-right'
          ? -Math.PI / 2
          : 0;

  return (
    <group
      position={[center.position[0], center.position[1] + 8.0, center.position[2]]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      <mesh ref={meshRef} rotation={[0, 0, rotZ]}>
        {center.shape === 'diamond' ? (
          <octahedronGeometry args={[1.45, 0]} />
        ) : center.shape === 'square' ? (
          <boxGeometry args={[1.8, 1.8, 0.85]} />
        ) : (
          <coneGeometry args={[1.35, 1.8, 3]} />
        )}
        <meshStandardMaterial
          color={isDefined ? center.color : '#94a3b8'}
          emissive={isDefined ? center.color : '#334155'}
          emissiveIntensity={isSelected ? 1.5 : isDefined ? 0.85 : 0.2}
          transparent
          opacity={isDefined ? 0.92 : 0.35}
          wireframe={!isDefined}
        />
      </mesh>
    </group>
  );
}

export function BodyGraph3D() {
  const monopoleRef = useRef<THREE.Mesh>(null);
  const theme = useWorldStore((s) => s.theme);
  const config = useSceneConfigStore((s) => s.config);
  const isLight = theme === 'light';
  const chart = useWorldStore((s) => s.chart);
  const viewMode = useWorldStore((s) => s.viewMode);
  const variableDetailLevel = useWorldStore((s) => s.variableDetailLevel);
  const icebergLevel = useViewStore((s) => s.icebergLevel);
  const planetToggles = useWorldStore((s) => s.planetToggles);
  // 01 市面人類圖層級：3D 四箭頭強制只顯示純箭頭（詳細數值由地板右側／下方「四箭頭詳細資料」表呈現）
  const effectiveVariableDetailLevel: VariableDetailLevel =
    icebergLevel === 1 ? 1 : variableDetailLevel;
  const selected = useWorldStore((s) => s.selected);
  const interiorSpace = useWorldStore((s) => s.interiorSpace);
  const selectCenter = useWorldStore((s) => s.selectCenter);
  const selectGate = useWorldStore((s) => s.selectGate);
  const selectChannel = useWorldStore((s) => s.selectChannel);

  const { positions, colors } = useMemo(() => generateHumanSilhouettePoints(2600), []);
  const centerMap = useMemo(() => Object.fromEntries(CENTERS.map((c) => [c.id, c])), []);

  // 隱藏站立的 3D 人體圖，僅顯示躺平的人體圖中庭
  const showVertical3D = false;

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (monopoleRef.current) {
      monopoleRef.current.rotation.x = t * 0.9;
      monopoleRef.current.rotation.y = t * 1.1;
    }
  });

  return (
    <group>
      <group position={[0, config.bodyGraphFlatY, 0]}>
        <Suspense fallback={null}>
          <SplineAtriumBodyGraph
            definedCenters={chart.definedCenters}
            activeGates={chart.activeGates}
            variables={chart.derived?.variables ?? []}
            viewMode={viewMode}
            variableDetailLevel={effectiveVariableDetailLevel}
            showNodes={planetToggles.nodes}
            isLight={isLight}
            yOffset={config.bodyGraphFlatY}
            isInInterior={interiorSpace !== null}
            interiorCenterId={interiorSpace?.type === 'center' ? interiorSpace.centerId : null}
            interiorChannelId={interiorSpace?.type === 'channel' ? interiorSpace.channelId : null}
            onSelectCenter={(c, worldPos) => selectCenter(c.id, worldPos)}
            onSelectGate={(gateNum, worldPos) => {
              const info = GATE_BY_NUMBER[gateNum];
              if (info) selectGate(info, worldPos);
            }}
            onSelectChannel={(id, name, description, gates, start, end, cards, sourceGate) =>
              selectChannel(id, name, description, gates, start, end, cards, sourceGate)
            }
          />
        </Suspense>
      </group>

      {showVertical3D && (
        <group>
          <points>
            <bufferGeometry>
              <bufferAttribute
                attach="attributes-position"
                count={positions.length / 3}
                array={positions}
                itemSize={3}
              />
              <bufferAttribute
                attach="attributes-color"
                count={colors.length / 3}
                array={colors}
                itemSize={3}
              />
            </bufferGeometry>
            <pointsMaterial
              size={isLight ? 0.22 : 0.18}
              color={isLight ? '#334155' : '#ffffff'}
              vertexColors={!isLight}
              transparent
              opacity={isLight ? 0.42 : 0.55}
              blending={isLight ? THREE.NormalBlending : THREE.AdditiveBlending}
              depthWrite={false}
              sizeAttenuation
            />
          </points>

          <mesh ref={monopoleRef} position={[0, 9.4, 0]}>
            <torusGeometry args={[2.25, 0.06, 12, 48]} />
            <meshBasicMaterial color="#eab308" transparent opacity={0.82} />
          </mesh>

          {CENTERS.map((center) => (
            <CenterNode
              key={center.id}
              center={center}
              isDefined={chart.definedCenters.includes(center.id)}
              isSelected={selected?.type === 'center' && selected.centerId === center.id}
              onSelect={() =>
                selectCenter(center.id, [
                  center.position[0],
                  center.position[1],
                  center.position[2] + getMandalaCenterZ(config.worldMapRadius),
                ])
              }
            />
          ))}

          {CENTER_LINKS.map(([aId, bId]) => {
            const a = centerMap[aId];
            const b = centerMap[bId];
            const bothDefined =
              chart.definedCenters.includes(aId) && chart.definedCenters.includes(bId);
            return (
              <Line
                key={`v-${aId}-${bId}`}
                points={[
                  [a.position[0], a.position[1] + 8.0, a.position[2]],
                  [b.position[0], b.position[1] + 8.0, b.position[2]],
                ]}
                color={bothDefined ? '#f59e0b' : '#475569'}
                lineWidth={bothDefined ? 2.4 : 1.0}
                transparent
                opacity={bothDefined ? 0.8 : 0.25}
              />
            );
          })}
        </group>
      )}
    </group>
  );
}
