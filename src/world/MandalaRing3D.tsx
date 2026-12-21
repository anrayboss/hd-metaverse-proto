import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import {
  CENTERS,
  CenterId,
  GATE_BY_NUMBER,
  MANDALA_GATES,
  QuadrantId,
  RING_RADII,
} from '../data/mandalaData';
import { useWorldStore } from '../store/useWorldStore';
import {
  CelestialBodyKey,
  getMandalaPlanetList,
  isAngleBody,
} from '../engine/hdCalculator';
import { useSceneConfigStore } from '../store/useSceneConfigStore';
import {
  computeRingBandLayouts,
  RingBandLayerId,
  useMandalaLayersStore,
} from '../store/useMandalaLayersStore';
import {
  ArcLabelSpec,
  buildMergedArcRingLabels,
  CENTER_ID_LIST,
  createInstancedAtlasMaterial,
  getCenterSideLabelAtlasTexture,
  getCenterSideLabelUvRect,
  getDnaBaseAtlasTexture,
  getDnaBaseUvRect,
  getGateAtlasUvRect,
  getGateNumberAtlasTexture,
  getPlanetAtlasUvRect,
  getPlanetGlyphAtlasTexture,
} from './mandalaBatchUtils';

type PlanetKey = CelestialBodyKey;

/** 3D 曼陀羅角度偏移：0 使 Gate 10 / 11 對齊 -Z（朝向地圖正中央世界樹方向） */
export const MANDALA_3D_ANGLE_OFFSET = 0;

const BODYGRAPH_GLB_URL = '/models/bodygraph.glb';
const CENTER_NAME_TO_ID: Record<string, CenterId> = {
  head: 'head',
  ajna: 'ajna',
  throat: 'throat',
  g: 'g',
  ego: 'ego',
  heart: 'ego',
  will: 'ego',
  solar: 'solar',
  solarplexus: 'solar',
  spleen: 'spleen',
  sacral: 'sacral',
  root: 'root',
};
const TRIANGLE_CENTER_IDS = new Set<CenterId>(['head', 'ajna', 'ego', 'spleen', 'solar']);
const DNA_BASE_COLORS: Record<string, string> = {
  A: '#414461',
  C: '#C02F37',
  G: '#B16D37',
  U: '#5D6B4D',
};

interface CenterSideFaceMeta {
  pos: [number, number, number];
  rotY: number;
  width: number;
  height: number;
}

interface CenterTopGateDot {
  gateNum: number;
  x: number;
  z: number;
}

interface CenterMarkerGeomMeta {
  geometry: THREE.BufferGeometry;
  sideFaces: CenterSideFaceMeta[];
  topY: number;
  topGates: CenterTopGateDot[];
}

const _camRight = new THREE.Vector3();
const _dummyObj = new THREE.Object3D();
const _tmpColor = new THREE.Color();

/**
 * 投影鏡頭右向量 (1, 0, 0) 至水平 XZ 平面，求零萬向鎖水平朝向角（90° 正上方俯瞰永不亂轉）
 */
function getCameraHorizontalTextZRot(camera: THREE.Camera): number {
  _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  const hLen = Math.hypot(_camRight.x, _camRight.z);
  if (hLen < 1e-4) {
    _camRight.set(0, 1, 0).applyQuaternion(camera.quaternion);
    return Math.atan2(_camRight.x, _camRight.z);
  }
  return Math.atan2(-_camRight.z, _camRight.x);
}

function pushArcRingBand(
  pos: number[],
  colors: number[] | null,
  rIn: number,
  rOut: number,
  a0: number,
  a1: number,
  segments: number,
  rgb?: [number, number, number]
) {
  for (let i = 0; i < segments; i++) {
    const t0 = a0 + ((a1 - a0) * i) / segments;
    const t1 = a0 + ((a1 - a0) * (i + 1)) / segments;
    const c0 = Math.cos(t0), s0 = Math.sin(t0);
    const c1 = Math.cos(t1), s1 = Math.sin(t1);
    const x0i = c0 * rIn, z0i = s0 * rIn;
    const x0o = c0 * rOut, z0o = s0 * rOut;
    const x1i = c1 * rIn, z1i = s1 * rIn;
    const x1o = c1 * rOut, z1o = s1 * rOut;
    pos.push(x0i, 0, z0i, x0o, 0, z0o, x1o, 0, z1o);
    pos.push(x0i, 0, z0i, x1o, 0, z1o, x1i, 0, z1i);
    if (colors && rgb) {
      for (let k = 0; k < 6; k++) colors.push(rgb[0], rgb[1], rgb[2]);
    }
  }
}

function pushRadialRibbon(pos: number[], rIn: number, rOut: number, angle: number, halfWidth: number) {
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const px = -sa * halfWidth, pz = ca * halfWidth;
  const x0 = ca * rIn, z0 = sa * rIn;
  const x1 = ca * rOut, z1 = sa * rOut;
  pos.push(
    x0 - px, 0, z0 - pz,
    x1 - px, 0, z1 - pz,
    x1 + px, 0, z1 + pz,
    x0 - px, 0, z0 - pz,
    x1 + px, 0, z1 + pz,
    x0 + px, 0, z0 + pz
  );
}

function pushOrientedFlatQuad(
  pos: number[],
  colors: number[],
  cx: number,
  cy: number,
  cz: number,
  angleY: number,
  localX: number,
  localZ: number,
  width: number,
  depth: number,
  rgb: [number, number, number]
) {
  const cos = Math.cos(angleY);
  const sin = Math.sin(angleY);
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const toWorld = (lx: number, lz: number): [number, number] => [
    cx + lx * cos + lz * sin,
    cz - lx * sin + lz * cos,
  ];
  const [x0, z0] = toWorld(localX - hw, localZ - hd);
  const [x1, z1] = toWorld(localX + hw, localZ - hd);
  const [x2, z2] = toWorld(localX + hw, localZ + hd);
  const [x3, z3] = toWorld(localX - hw, localZ + hd);

  pos.push(x0, cy, z0, x1, cy, z1, x2, cy, z2);
  pos.push(x0, cy, z0, x2, cy, z2, x3, cy, z3);
  for (let k = 0; k < 6; k++) colors.push(rgb[0], rgb[1], rgb[2]);
}

function buildGeometryFromArrays(
  positions: number[],
  colors?: number[] | null
): THREE.BufferGeometry | null {
  if (positions.length === 0) return null;
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (colors && colors.length > 0) {
    geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }
  geom.computeVertexNormals();
  return geom;
}

function extractCenterSideFaces(
  geom: THREE.BufferGeometry,
  expectedSides: number
): CenterSideFaceMeta[] {
  const posAttr = geom.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!posAttr) return [];

  const index = geom.getIndex();
  const triCount = index ? Math.floor(index.count / 3) : Math.floor(posAttr.count / 3);
  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const n = new THREE.Vector3();

  interface SideCluster {
    sumNx: number;
    sumNz: number;
    area: number;
    verts: THREE.Vector3[];
  }
  const clusters: SideCluster[] = [];
  const MERGE_COS = Math.cos((18 * Math.PI) / 180);

  for (let i = 0; i < triCount; i++) {
    const i0 = index ? index.getX(i * 3) : i * 3;
    const i1 = index ? index.getX(i * 3 + 1) : i * 3 + 1;
    const i2 = index ? index.getX(i * 3 + 2) : i * 3 + 2;
    v0.fromBufferAttribute(posAttr, i0);
    v1.fromBufferAttribute(posAttr, i1);
    v2.fromBufferAttribute(posAttr, i2);

    e1.subVectors(v1, v0);
    e2.subVectors(v2, v0);
    n.crossVectors(e1, e2);
    const area2 = n.length();
    if (area2 < 1e-6) continue;
    n.divideScalar(area2);
    if (Math.abs(n.y) > 0.28) continue;

    const cx = (v0.x + v1.x + v2.x) / 3;
    const cz = (v0.z + v1.z + v2.z) / 3;
    let nx = n.x;
    let nz = n.z;
    const hLen = Math.hypot(nx, nz);
    if (hLen < 1e-5) continue;
    nx /= hLen;
    nz /= hLen;
    if (nx * cx + nz * cz < 0) {
      nx = -nx;
      nz = -nz;
    }

    const triArea = area2 * 0.5;
    let matched: SideCluster | null = null;
    for (const c of clusters) {
      const cLen = Math.hypot(c.sumNx, c.sumNz) || 1;
      if ((c.sumNx / cLen) * nx + (c.sumNz / cLen) * nz >= MERGE_COS) {
        matched = c;
        break;
      }
    }
    if (!matched) {
      matched = { sumNx: 0, sumNz: 0, area: 0, verts: [] };
      clusters.push(matched);
    }
    matched.sumNx += nx * triArea;
    matched.sumNz += nz * triArea;
    matched.area += triArea;
    matched.verts.push(v0.clone(), v1.clone(), v2.clone());
  }

  clusters.sort((a, b) => b.area - a.area);
  return clusters.slice(0, expectedSides).map((c) => {
    const nLen = Math.hypot(c.sumNx, c.sumNz) || 1;
    const nx = c.sumNx / nLen;
    const nz = c.sumNz / nLen;
    const tx = -nz;
    const tz = nx;

    let maxN = -Infinity, minT = Infinity, maxT = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const v of c.verts) {
      const pn = v.x * nx + v.z * nz;
      const pt = v.x * tx + v.z * tz;
      if (pn > maxN) maxN = pn;
      if (pt < minT) minT = pt;
      if (pt > maxT) maxT = pt;
      if (v.y < minY) minY = v.y;
      if (v.y > maxY) maxY = v.y;
    }
    const midT = (minT + maxT) * 0.5;
    const midY = (minY + maxY) * 0.5;
    const outDist = maxN + 0.022;
    return {
      pos: [nx * outDist + tx * midT, midY, nz * outDist + tz * midT],
      rotY: Math.atan2(nx, nz),
      width: Math.max(0.5, maxT - minT),
      height: Math.max(0.35, maxY - minY),
    };
  });
}

/**
 * 單一 Draw Call 面向鏡頭的 Instanced Atlas 群組（用於 64 閘門數字、192 DNA 鹼基、全部星體符號、64 外環頂面數字）
 */
interface AtlasBillboardItem {
  x: number;
  y: number;
  z: number;
  size: number;
  uvRect: [number, number, number, number];
  color: string;
}

function BatchedFlatAtlasSprites({
  items,
  atlasTexture,
  opacity = 1,
  renderOrder = 5,
  visibleMaxCamY,
}: {
  items: AtlasBillboardItem[];
  atlasTexture: THREE.CanvasTexture;
  opacity?: number;
  renderOrder?: number;
  visibleMaxCamY?: number;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const lastRotRef = useRef<number>(NaN);

  const { geometry, material } = useMemo(() => {
    const geom = new THREE.PlaneGeometry(1, 1);
    const uvOffsets = new Float32Array(Math.max(1, items.length) * 4);
    for (let i = 0; i < items.length; i++) {
      const r = items[i].uvRect;
      uvOffsets[i * 4 + 0] = r[0];
      uvOffsets[i * 4 + 1] = r[1];
      uvOffsets[i * 4 + 2] = r[2];
      uvOffsets[i * 4 + 3] = r[3];
    }
    geom.setAttribute('aUvRect', new THREE.InstancedBufferAttribute(uvOffsets, 4));
    const mat = createInstancedAtlasMaterial(atlasTexture, { opacity });
    return { geometry: geom, material: mat };
  }, [items, atlasTexture, opacity]);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    for (let i = 0; i < items.length; i++) {
      _tmpColor.set(items[i].color);
      mesh.setColorAt(i, _tmpColor);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    lastRotRef.current = NaN;
  }, [items]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame(({ camera }) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    if (visibleMaxCamY !== undefined) {
      const shouldShow = camera.position.y <= visibleMaxCamY;
      if (mesh.visible !== shouldShow) mesh.visible = shouldShow;
      if (!shouldShow) return;
    }
    const zRot = getCameraHorizontalTextZRot(camera);
    if (!Number.isNaN(lastRotRef.current) && Math.abs(zRot - lastRotRef.current) < 1e-4) {
      return;
    }
    lastRotRef.current = zRot;

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      _dummyObj.position.set(it.x, it.y, it.z);
      _dummyObj.rotation.set(-Math.PI / 2, 0, zRot);
      _dummyObj.scale.set(it.size, it.size, 1);
      _dummyObj.updateMatrix();
      mesh.setMatrixAt(i, _dummyObj.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  if (items.length === 0) return null;
  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, items.length]}
      renderOrder={renderOrder}
      frustumCulled={false}
    />
  );
}

/**
 * 單環合併弧形文字（每一個同心圓環只花 1 個 Draw Call！）
 */
function MergedArcRingMesh({
  specs,
  y,
  color,
  opacity,
}: {
  specs: ArcLabelSpec[];
  y: number;
  color: string;
  opacity: number;
}) {
  const built = useMemo(() => buildMergedArcRingLabels(specs, color), [specs, color]);

  useEffect(() => {
    return () => {
      built?.geometry.dispose();
      built?.texture.dispose();
    };
  }, [built]);

  if (!built) return null;
  return (
    <mesh geometry={built.geometry} position={[0, y, 0]} renderOrder={4}>
      <meshBasicMaterial
        map={built.texture}
        transparent
        opacity={opacity}
        alphaTest={0.03}
        depthWrite={false}
        side={THREE.DoubleSide}
        toneMapped={false}
      />
    </mesh>
  );
}

/**
 * 外環立體中心積木（依 CenterId 分 9 組 InstancedMesh = 9 DC，外加側面標籤 1 DC 與頂面閘門號 1 DC）
 */
function BatchedOuterCentersRing({
  rMid,
  markerY,
  markerScale,
  labelScale,
  topGateShowMaxY,
  centerGeometries,
  centerColorMap,
  opacity,
}: {
  rMid: number;
  markerY: number;
  markerScale: number;
  labelScale: number;
  topGateShowMaxY: number;
  centerGeometries: Partial<Record<CenterId, CenterMarkerGeomMeta>>;
  centerColorMap: Record<CenterId, string>;
  opacity: number;
}) {
  const fallbackBox = useMemo(() => new THREE.BoxGeometry(1.4, 0.7, 1.4), []);
  useEffect(() => () => fallbackBox.dispose(), [fallbackBox]);

  // 依 CenterId 分群出 64 顆外環中心的位置與角度
  const groupedByCenter = useMemo(() => {
    const groups = new Map<CenterId, Array<{ x: number; z: number; rotY: number; gateNum: number }>>();
    for (const cid of CENTER_ID_LIST) groups.set(cid, []);
    for (const g of MANDALA_GATES) {
      const a = g.angleRad + MANDALA_3D_ANGLE_OFFSET;
      groups.get(g.centerId)?.push({
        x: Math.cos(a) * rMid,
        z: Math.sin(a) * rMid,
        rotY: -a - Math.PI / 2,
        gateNum: g.gate,
      });
    }
    return groups;
  }, [rMid]);

  // 收集全部側面標籤（1 個 InstancedMesh = 1 DC）
  const sideLabelMeshRef = useRef<THREE.InstancedMesh>(null);
  const sideLabelItems = useMemo(() => {
    const list: Array<{
      matrix: THREE.Matrix4;
      uvRect: [number, number, number, number];
    }> = [];
    const parentObj = new THREE.Object3D();
    const childObj = new THREE.Object3D();
    const mat = new THREE.Matrix4();

    for (const cid of CENTER_ID_LIST) {
      const meta = centerGeometries[cid];
      const instances = groupedByCenter.get(cid);
      if (!meta || !instances || instances.length === 0) continue;
      const uvRect = getCenterSideLabelUvRect(cid);
      for (const inst of instances) {
        parentObj.position.set(inst.x, markerY, inst.z);
        parentObj.rotation.set(0, inst.rotY, 0);
        parentObj.scale.set(markerScale, markerScale, markerScale);
        parentObj.updateMatrix();
        for (const sf of meta.sideFaces) {
          const w = Math.min(sf.width * 0.96, sf.height * 2.75) * labelScale;
          const h = Math.min(sf.height * 0.88, w * 0.42);
          childObj.position.set(sf.pos[0], sf.pos[1], sf.pos[2]);
          childObj.rotation.set(0, sf.rotY, 0);
          childObj.scale.set(w, h, 1);
          childObj.updateMatrix();
          mat.multiplyMatrices(parentObj.matrix, childObj.matrix);
          list.push({ matrix: mat.clone(), uvRect });
        }
      }
    }
    return list;
  }, [centerGeometries, groupedByCenter, markerY, markerScale, labelScale]);

  const { sideLabelGeom, sideLabelMat } = useMemo(() => {
    const geom = new THREE.PlaneGeometry(1, 1);
    const uvOffsets = new Float32Array(Math.max(1, sideLabelItems.length) * 4);
    for (let i = 0; i < sideLabelItems.length; i++) {
      const r = sideLabelItems[i].uvRect;
      uvOffsets[i * 4 + 0] = r[0];
      uvOffsets[i * 4 + 1] = r[1];
      uvOffsets[i * 4 + 2] = r[2];
      uvOffsets[i * 4 + 3] = r[3];
    }
    geom.setAttribute('aUvRect', new THREE.InstancedBufferAttribute(uvOffsets, 4));
    const mat = createInstancedAtlasMaterial(getCenterSideLabelAtlasTexture(), { opacity });
    return { sideLabelGeom: geom, sideLabelMat: mat };
  }, [sideLabelItems, opacity]);

  useEffect(() => {
    const mesh = sideLabelMeshRef.current;
    if (!mesh) return;
    for (let i = 0; i < sideLabelItems.length; i++) {
      mesh.setMatrixAt(i, sideLabelItems[i].matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [sideLabelItems]);

  useEffect(() => {
    return () => {
      sideLabelGeom.dispose();
      sideLabelMat.dispose();
    };
  }, [sideLabelGeom, sideLabelMat]);

  // 收集全部 64 顆中心頂面的閘門數字（1 DC，鏡頭高度 <= topGateShowMaxY 才顯示）
  const topGateItems = useMemo<AtlasBillboardItem[]>(() => {
    const items: AtlasBillboardItem[] = [];
    for (const cid of CENTER_ID_LIST) {
      const meta = centerGeometries[cid];
      const instances = groupedByCenter.get(cid);
      if (!meta || !instances) continue;
      for (const inst of instances) {
        const dot = meta.topGates.find((d) => d.gateNum === inst.gateNum);
        const lx = (dot?.x ?? 0) * markerScale;
        const lz = (dot?.z ?? 0) * markerScale;
        const cos = Math.cos(inst.rotY);
        const sin = Math.sin(inst.rotY);
        items.push({
          x: inst.x + lx * cos + lz * sin,
          y: markerY + (meta.topY + 0.03) * markerScale,
          z: inst.z - lx * sin + lz * cos,
          size: 0.42 * markerScale,
          uvRect: getGateAtlasUvRect(inst.gateNum),
          color: '#0f172a',
        });
      }
    }
    return items;
  }, [centerGeometries, groupedByCenter, markerY, markerScale]);

  return (
    <group>
      {CENTER_ID_LIST.map((cid) => {
        const instances = groupedByCenter.get(cid) ?? [];
        if (instances.length === 0) return null;
        const geom = centerGeometries[cid]?.geometry ?? fallbackBox;
        return (
          <CenterGroupInstanced
            key={cid}
            geometry={geom}
            color={centerColorMap[cid]}
            instances={instances}
            markerY={markerY}
            markerScale={markerScale}
            opacity={opacity}
          />
        );
      })}
      {sideLabelItems.length > 0 && (
        <instancedMesh
          ref={sideLabelMeshRef}
          args={[sideLabelGeom, sideLabelMat, sideLabelItems.length]}
          renderOrder={5}
          frustumCulled={false}
        />
      )}
      <BatchedFlatAtlasSprites
        items={topGateItems}
        atlasTexture={getGateNumberAtlasTexture()}
        opacity={opacity}
        renderOrder={6}
        visibleMaxCamY={topGateShowMaxY}
      />
    </group>
  );
}

function CenterGroupInstanced({
  geometry,
  color,
  instances,
  markerY,
  markerScale,
  opacity,
}: {
  geometry: THREE.BufferGeometry;
  color: string;
  instances: Array<{ x: number; z: number; rotY: number }>;
  markerY: number;
  markerScale: number;
  opacity: number;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    for (let i = 0; i < instances.length; i++) {
      const it = instances[i];
      _dummyObj.position.set(it.x, markerY, it.z);
      _dummyObj.rotation.set(0, it.rotY, 0);
      _dummyObj.scale.set(markerScale, markerScale, markerScale);
      _dummyObj.updateMatrix();
      mesh.setMatrixAt(i, _dummyObj.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [instances, markerY, markerScale]);

  return (
    <instancedMesh ref={ref} args={[geometry, undefined, instances.length]} frustumCulled={false}>
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={opacity < 0.5 ? 0.05 : 0.25}
        transparent={opacity < 0.99}
        opacity={opacity}
      />
    </instancedMesh>
  );
}

/**
 * 64 顆密碼子珠（1 個 InstancedMesh = 1 DC）
 */
function BatchedCodonBeads({
  rCodon,
  y,
  opacity,
}: {
  rCodon: number;
  y: number;
  opacity: number;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geom = useMemo(() => new THREE.SphereGeometry(0.45, 10, 10), []);
  useEffect(() => () => geom.dispose(), [geom]);

  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    MANDALA_GATES.forEach((g, idx) => {
      const a = g.angleRad + MANDALA_3D_ANGLE_OFFSET;
      _dummyObj.position.set(Math.cos(a) * rCodon, y, Math.sin(a) * rCodon);
      _dummyObj.rotation.set(0, 0, 0);
      _dummyObj.scale.set(1, 1, 1);
      _dummyObj.updateMatrix();
      mesh.setMatrixAt(idx, _dummyObj.matrix);
      _tmpColor.set(g.codonColor);
      mesh.setColorAt(idx, _tmpColor);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [rCodon, y]);

  return (
    <instancedMesh ref={ref} args={[geom, undefined, MANDALA_GATES.length]} frustumCulled={false}>
      <meshStandardMaterial
        roughness={0.32}
        metalness={0.22}
        transparent={opacity < 0.99}
        opacity={opacity}
      />
    </instancedMesh>
  );
}

export function MandalaRing3D() {
  const chart = useWorldStore((s) => s.chart);
  const viewMode = useWorldStore((s) => s.viewMode);
  const planetToggles = useWorldStore((s) => s.planetToggles);
  const selected = useWorldStore((s) => s.selected);
  const theme = useWorldStore((s) => s.theme);
  const config = useSceneConfigStore((s) => s.config);
  const layerOrder = useMandalaLayersStore((s) => s.order);
  const layerVisibility = useMandalaLayersStore((s) => s.visibility);
  const icebergDimMode = useMandalaLayersStore((s) => s.icebergDimMode);
  const isLight = theme === 'light';

  // 依據十層順序與顯隱動態計算各環半徑 [rIn, rOut] 與外圓盤總半徑
  const ringLayout = useMemo(
    () => computeRingBandLayouts(layerOrder, layerVisibility, icebergDimMode),
    [layerOrder, layerVisibility, icebergDimMode]
  );

  // 冰山反差模式下，被暗化的外層以 0.14 透明度呈現幽靈輪廓
  const getLayerOpacity = (id: RingBandLayerId | 'planets') => {
    if (layerVisibility[id]) return 1;
    return icebergDimMode ? 0.14 : 0;
  };

  // 從 bodygraph.glb 抽取 9 個中心模型幾何、側面與頂面閘門偏移
  const { scene: bodyGraphScene } = useGLTF(BODYGRAPH_GLB_URL);
  const centerGeometries = useMemo(() => {
    bodyGraphScene.updateMatrixWorld(true);
    const centerMeshMap: Partial<Record<CenterId, THREE.Mesh>> = {};
    const gateWorldPosMap = new Map<number, THREE.Vector3>();

    bodyGraphScene.traverse((obj: THREE.Object3D) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      const cid = CENTER_NAME_TO_ID[mesh.name.toLowerCase()];
      if (cid && !centerMeshMap[cid]) {
        centerMeshMap[cid] = mesh;
        return;
      }
      const gateMatch =
        mesh.name.match(/^Gate_(\d+)$/i) ?? mesh.parent?.name?.match(/^Gate_(\d+)$/i);
      if (gateMatch) {
        const gNum = Number(gateMatch[1]);
        if (!gateWorldPosMap.has(gNum)) {
          const gBox = new THREE.Box3().setFromObject(mesh);
          const gCenter = new THREE.Vector3();
          gBox.getCenter(gCenter);
          gateWorldPosMap.set(gNum, gCenter);
        }
      }
    });

    const rawSceneBox = new THREE.Box3().setFromObject(bodyGraphScene);
    const rawSceneSize = new THREE.Vector3();
    rawSceneBox.getSize(rawSceneSize);
    const bodyGraphFitScale = 30.5 / Math.max(rawSceneSize.x, rawSceneSize.z, 0.001);
    const savedDigitOffsets = config.gateDigitOffsets ?? {};

    const map: Partial<Record<CenterId, CenterMarkerGeomMeta>> = {};
    const rotMat = new THREE.Matrix4();
    for (const [cidKey, mesh] of Object.entries(centerMeshMap)) {
      const cid = cidKey as CenterId;
      if (!mesh) continue;

      const worldBox = new THREE.Box3().setFromObject(mesh);
      const worldCenter = new THREE.Vector3();
      const worldSize = new THREE.Vector3();
      worldBox.getCenter(worldCenter);
      worldBox.getSize(worldSize);
      const worldMaxDim = Math.max(worldSize.x, worldSize.y, worldSize.z, 0.001);
      const fitToNorm = 2.1 / (worldMaxDim * bodyGraphFitScale);

      const geom = mesh.geometry.clone();
      rotMat.extractRotation(mesh.matrixWorld);
      geom.applyMatrix4(rotMat);
      geom.computeBoundingBox();
      let topY = 0.5;
      if (geom.boundingBox) {
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        geom.boundingBox.getSize(size);
        geom.boundingBox.getCenter(center);
        geom.translate(-center.x, -center.y, -center.z);
        const maxDim = Math.max(size.x, size.y, size.z, 0.001);
        const normScale = 2.1 / maxDim;
        geom.scale(normScale, normScale, normScale);
        topY = (size.y * normScale) / 2;
      }

      const expectedSides = TRIANGLE_CENTER_IDS.has(cid) ? 3 : 4;
      const sideFaces = extractCenterSideFaces(geom, expectedSides);
      const insetRatio = TRIANGLE_CENTER_IDS.has(cid) ? 0.36 : 0.25;
      const topGates: CenterTopGateDot[] = [];
      for (const [gNum, gWorldPos] of gateWorldPosMap.entries()) {
        if (GATE_BY_NUMBER[gNum]?.centerId !== cid) continue;
        const baseFitX = (gWorldPos.x - worldCenter.x) * bodyGraphFitScale * (1 - insetRatio);
        const baseFitZ = (gWorldPos.z - worldCenter.z) * bodyGraphFitScale * (1 - insetRatio);
        const savedOff = savedDigitOffsets[String(gNum)];
        topGates.push({
          gateNum: gNum,
          x: (baseFitX + (savedOff ? savedOff[0] : 0)) * fitToNorm,
          z: (baseFitZ + (savedOff ? savedOff[1] : 0)) * fitToNorm,
        });
      }
      map[cid] = { geometry: geom, sideFaces, topY, topGates };
    }
    return map;
  }, [bodyGraphScene, config.gateDigitOffsets]);

  const centerColorMap: Record<CenterId, string> = useMemo(
    () => ({
      head: config.colorCenterHead,
      ajna: config.colorCenterAjna,
      throat: config.colorCenterThroat,
      g: config.colorCenterG,
      ego: config.colorCenterEgo,
      solar: config.colorCenterSolar,
      spleen: config.colorCenterSpleen,
      sacral: config.colorCenterSacral,
      root: config.colorCenterRoot,
    }),
    [
      config.colorCenterHead,
      config.colorCenterAjna,
      config.colorCenterThroat,
      config.colorCenterG,
      config.colorCenterEgo,
      config.colorCenterSolar,
      config.colorCenterSpleen,
      config.colorCenterSacral,
      config.colorCenterRoot,
    ]
  );

  const quadColorMap: Record<QuadrantId, string> = useMemo(
    () => ({
      initiation: config.colorQuadInitiation,
      civilization: config.colorQuadCivilization,
      duality: config.colorQuadDuality,
      mutation: config.colorQuadMutation,
    }),
    [
      config.colorQuadInitiation,
      config.colorQuadCivilization,
      config.colorQuadDuality,
      config.colorQuadMutation,
    ]
  );

  const discRadius = ringLayout.outerRadius;

  const grandRingGeometry = useMemo(() => {
    const outer = new THREE.Shape();
    outer.absarc(0, 0, discRadius, 0, Math.PI * 2, false);
    const geom = new THREE.ExtrudeGeometry(outer, {
      depth: config.floorDepth,
      bevelEnabled: false,
      curveSegments: 96,
    });
    geom.rotateX(Math.PI / 2);
    return geom;
  }, [config.floorDepth, discRadius]);

  useEffect(() => () => grandRingGeometry.dispose(), [grandRingGeometry]);

  // 向量底層（4 DC：有定義走廊底色 + 384 爻線色塊 + 細刻度 + 動態同心圓與切塊分割線）
  const vectorFloor = useMemo(() => {
    const activeLines = new Map<string, { d: boolean; p: boolean }>();
    const gatePlanets = new Map<number, Array<{ body: PlanetKey; side: 'd' | 'p' }>>();
    const mandalaPlanets = getMandalaPlanetList(planetToggles);
    const showPlanets = layerVisibility.planets || icebergDimMode;

    if (showPlanets && chart.design && chart.personality) {
      for (const body of mandalaPlanets) {
        // 占星四大尖軸不使用出生前 88°，曼陀羅只顯示意識側
        if ((viewMode === 0 || viewMode === 1) && !isAngleBody(body)) {
          const item = chart.design[body];
          if (item) {
            const key = `${item.gate}.${item.line}`;
            const cur = activeLines.get(key) || { d: false, p: false };
            cur.d = true;
            activeLines.set(key, cur);
            const arr = gatePlanets.get(item.gate) || [];
            arr.push({ body, side: 'd' });
            gatePlanets.set(item.gate, arr);
          }
        }
        if (viewMode === 2 || viewMode === 1) {
          const item = chart.personality[body];
          if (item) {
            const key = `${item.gate}.${item.line}`;
            const cur = activeLines.get(key) || { d: false, p: false };
            cur.p = true;
            activeLines.set(key, cur);
            const arr = gatePlanets.get(item.gate) || [];
            arr.push({ body, side: 'p' });
            gatePlanets.set(item.gate, arr);
          }
        }
      }
    }

    const activeSet = new Set(chart.activeGates);
    const sectorStep = (Math.PI * 2) / 64;
    const lineStep = sectorStep / 6;

    // 1. 有定義閘門柔和走廊底色（依實際外半徑縮放）
    const activeBgPos: number[] = [];
    if (ringLayout.hasAnyOuterRing || layerVisibility.planets) {
      const bgOuter = Math.max(RING_RADII.atriumMax + 1, discRadius - 1.2);
      for (const g of MANDALA_GATES) {
        if (!activeSet.has(g.gate)) continue;
        const gA = g.angleRad + MANDALA_3D_ANGLE_OFFSET;
        pushArcRingBand(
          activeBgPos,
          null,
          RING_RADII.atriumMax,
          bgOuter,
          gA - sectorStep / 2,
          gA + sectorStep / 2,
          2
        );
      }
    }

    // 2 & 3. 爻線小色塊與 384 細刻度（置於星體環外緣 32.5..34.5）
    const lineBlocksPos: number[] = [];
    const lineBlocksCol: number[] = [];
    const fineTicksPos: number[] = [];
    const colDesign = new THREE.Color(config.colorDesign);
    const colPers = new THREE.Color(isLight ? config.colorPersonality : '#e2e8f0');
    const colBoth = new THREE.Color(config.colorBoth);

    if (showPlanets) {
      const rIn = 32.5;
      const rOut = 34.5;
      const fineTickW = 0.04;
      for (const g of MANDALA_GATES) {
        const startAngle = g.angleRad + MANDALA_3D_ANGLE_OFFSET + sectorStep / 2;
        for (let line = 1; line <= 6; line++) {
          const st = activeLines.get(`${g.gate}.${line}`);
          if (st && (st.d || st.p)) {
            const a0 = startAngle - line * lineStep;
            const a1 = a0 + lineStep;
            const c = st.d && st.p ? colBoth : st.d ? colDesign : colPers;
            pushArcRingBand(lineBlocksPos, lineBlocksCol, rIn, rOut, a0, a1, 1, [c.r, c.g, c.b]);
          }
          if (line < 6) {
            pushRadialRibbon(fineTicksPos, rIn, rOut, startAngle - line * lineStep, fineTickW);
          }
        }
      }
    }

    // 4. 動態同心圓與各環切塊主分割線（隨十層排序與顯隱自動重排）
    const mainLinesPos: number[] = [];
    const pxToWorld = (px: number) => px * 0.068;
    const wheelIdxToAngle = (idx: number) =>
      -Math.PI / 2 - ((idx - 57.5) / 64) * Math.PI * 2 + MANDALA_3D_ANGLE_OFFSET;
    const addRadials = (angles: number[], rIn: number, rOut: number, widthPx: number) => {
      const w = pxToWorld(widthPx);
      for (const a of angles) pushRadialRibbon(mainLinesPos, rIn, rOut, a, w);
    };
    const addCircle = (r: number, widthPx: number) => {
      const halfW = pxToWorld(widthPx) * 0.5;
      pushArcRingBand(mainLinesPos, null, r - halfW, r + halfW, 0, Math.PI * 2, 128);
    };

    const gateAngles = MANDALA_GATES.map((g) => g.angleRad + MANDALA_3D_ANGLE_OFFSET - sectorStep / 2);

    // 內圈中庭框線
    addCircle(RING_RADII.atriumMax, 2.4);

    if (showPlanets) {
      addRadials(gateAngles, RING_RADII.atriumMax, 34.5, Math.max(1.6, config.gateDividerWidth * 0.72));
      addCircle(32.5, 1.4);
      addCircle(34.5, 2.0);
    }

    for (const band of ringLayout.bands) {
      addCircle(band.rIn, 2.0);
      addCircle(band.rOut, 2.0);
      if (band.id === 'quadrants') {
        const angles = Array.from({ length: 4 }, (_, i) => wheelIdxToAngle(i * 16 + 2 - 0.5));
        addRadials(angles, band.rIn, band.rOut, Math.max(2.4, config.gateDividerWidth));
      } else if (band.id === 'trigrams') {
        const angles = Array.from({ length: 8 }, (_, i) => wheelIdxToAngle(i * 8 + 2 - 0.5));
        addRadials(angles, band.rIn, band.rOut, Math.max(2.2, config.gateDividerWidth * 0.9));
      } else if (band.id === 'zodiac') {
        const angles = Array.from({ length: 12 }, (_, i) => wheelIdxToAngle(i * (64 / 12) - 5 / 6));
        addRadials(angles, band.rIn, band.rOut, Math.max(2.2, config.gateDividerWidth * 0.9));
      } else if (band.id === 'godheads') {
        const angles = Array.from({ length: 16 }, (_, i) => wheelIdxToAngle(i * 4 + 62 - 0.5));
        addRadials(angles, band.rIn, band.rOut, Math.max(2.0, config.gateDividerWidth * 0.85));
      } else {
        // 64 等分環：hexagrams / gateNumbers / centersRing / dnaBases
        addRadials(gateAngles, band.rIn, band.rOut, config.gateDividerWidth);
      }
    }

    // 5. 星體符號清單（1 DC InstancedMesh）
    const planetItems: AtlasBillboardItem[] = [];
    if (showPlanets) {
      const rPlanetMax = 31.8;
      const rPlanetMin = 22.6;
      const availRadial = rPlanetMax - rPlanetMin;
      const baseSymSize = config.planetSymbolSize;
      const baseRadialStep = Math.max(1.15, baseSymSize * 1.12);

      for (const g of MANDALA_GATES) {
        const list = gatePlanets.get(g.gate);
        if (!list || list.length === 0) continue;
        const count = list.length;
        const requiredSpan = baseSymSize + (count - 1) * baseRadialStep;
        const shrink = requiredSpan > availRadial ? Math.max(0.36, availRadial / requiredSpan) : 1;
        const groupSymSize = baseSymSize * shrink;
        const step =
          count > 1
            ? requiredSpan > availRadial
              ? (availRadial - groupSymSize) / (count - 1)
              : baseRadialStep
            : 0;
        const rStart = rPlanetMax - groupSymSize * 0.5;

        list.forEach((entry, idx) => {
          const rSym = Math.max(rPlanetMin + groupSymSize * 0.45, rStart - idx * step);
          const fittedSize = Math.min(groupSymSize, rSym * sectorStep * 0.96);
          const a = g.angleRad + MANDALA_3D_ANGLE_OFFSET;
          planetItems.push({
            x: Math.cos(a) * rSym,
            y: config.floorY + 0.044,
            z: Math.sin(a) * rSym,
            size: isAngleBody(entry.body) ? fittedSize * 1.24 : fittedSize * 1.12,
            uvRect: getPlanetAtlasUvRect(entry.body),
            color:
              entry.side === 'd'
                ? config.colorDesign
                : isLight
                  ? config.colorPersonality
                  : '#f1f5f9',
          });
        });
      }
    }

    return {
      activeBgGeom: buildGeometryFromArrays(activeBgPos),
      lineBlocksGeom: buildGeometryFromArrays(lineBlocksPos, lineBlocksCol),
      fineTicksGeom: buildGeometryFromArrays(fineTicksPos),
      mainLinesGeom: buildGeometryFromArrays(mainLinesPos),
      planetItems,
    };
  }, [
    chart.activeGates,
    chart.design,
    chart.personality,
    viewMode,
    planetToggles,
    isLight,
    config.gateDividerWidth,
    config.planetSymbolSize,
    config.colorDesign,
    config.colorPersonality,
    config.colorBoth,
    config.floorY,
    ringLayout,
    discRadius,
    layerVisibility.planets,
    icebergDimMode,
  ]);

  useEffect(() => {
    return () => {
      vectorFloor.activeBgGeom?.dispose();
      vectorFloor.lineBlocksGeom?.dispose();
      vectorFloor.fineTicksGeom?.dispose();
      vectorFloor.mainLinesGeom?.dispose();
    };
  }, [vectorFloor]);

  // 384 條 64 卦象陰陽爻合併為單一 BufferGeometry（1 DC，取代原 576 DC）
  const hexagramBand = ringLayout.byId.hexagrams;
  const hexagramsGeom = useMemo(() => {
    if (!hexagramBand) return null;
    const pos: number[] = [];
    const cols: number[] = [];
    const defaultCol = new THREE.Color(isLight ? '#1e293b' : '#cbd5e1');
    const selectedCol = new THREE.Color('#2563eb');
    const scale = config.hexagramScale;
    const halfBand = (hexagramBand.rOut - hexagramBand.rIn) * 0.44;
    const lineStepZ = Math.min(0.68 * scale, (halfBand * 2) / 6.2);

    for (const g of MANDALA_GATES) {
      const a = g.angleRad + MANDALA_3D_ANGLE_OFFSET;
      const cx = Math.cos(a) * hexagramBand.rMid;
      const cz = Math.sin(a) * hexagramBand.rMid;
      const rotY = -a - Math.PI / 2;
      const isSel = selected?.type === 'gate' && selected.gate.gate === g.gate;
      const c = isSel ? selectedCol : defaultCol;
      const rgb: [number, number, number] = [c.r, c.g, c.b];
      const barW = Math.min(2.6 * scale, hexagramBand.rMid * ((Math.PI * 2) / 64) * 0.68);
      const barH = Math.max(0.18, lineStepZ * 0.44);

      for (let idx = 0; idx < 6; idx++) {
        const zOff = (2.5 - idx) * lineStepZ;
        if (g.lines[idx] === 1) {
          pushOrientedFlatQuad(pos, cols, cx, 0, cz, rotY, 0, zOff, barW, barH, rgb);
        } else {
          const halfW = barW * 0.41;
          const shift = barW * 0.295;
          pushOrientedFlatQuad(pos, cols, cx, 0, cz, rotY, -shift, zOff, halfW, barH, rgb);
          pushOrientedFlatQuad(pos, cols, cx, 0, cz, rotY, shift, zOff, halfW, barH, rgb);
        }
      }
    }
    return buildGeometryFromArrays(pos, cols);
  }, [hexagramBand, isLight, config.hexagramScale, selected]);

  useEffect(() => () => hexagramsGeom?.dispose(), [hexagramsGeom]);

  // 64 閘門數字（1 DC InstancedMesh + 四象限上色）
  const gateNumBand = ringLayout.byId.gateNumbers;
  const gateNumberItems = useMemo<AtlasBillboardItem[]>(() => {
    if (!gateNumBand) return [];
    const maxFit = Math.min(
      config.gateNumberSize * 1.45,
      (gateNumBand.rOut - gateNumBand.rIn) * 0.82,
      gateNumBand.rMid * ((Math.PI * 2) / 64) * 0.92
    );
    return MANDALA_GATES.map((g) => {
      const a = g.angleRad + MANDALA_3D_ANGLE_OFFSET;
      const isSel = selected?.type === 'gate' && selected.gate.gate === g.gate;
      return {
        x: Math.cos(a) * gateNumBand.rMid,
        y: config.gateNumberY,
        z: Math.sin(a) * gateNumBand.rMid,
        size: maxFit,
        uvRect: getGateAtlasUvRect(g.gate),
        color: isSel ? '#2563eb' : isLight ? quadColorMap[g.quadrant] : '#f1f5f9',
      };
    });
  }, [gateNumBand, config.gateNumberSize, config.gateNumberY, selected, isLight, quadColorMap]);

  // 192 DNA 鹼基字元（1 DC InstancedMesh）
  const dnaBand = ringLayout.byId.dnaBases;
  const dnaBaseItems = useMemo<AtlasBillboardItem[]>(() => {
    if (!dnaBand) return [];
    const rStep = Math.min(1.5, (dnaBand.rOut - dnaBand.rIn) * 0.28);
    const charSize = Math.min(config.baseTextSize * 1.4, rStep * 0.95);
    const items: AtlasBillboardItem[] = [];
    for (const g of MANDALA_GATES) {
      const a = g.angleRad + MANDALA_3D_ANGLE_OFFSET;
      const letters = g.bases.split('');
      letters.forEach((ch: string, idx: number) => {
        const r = dnaBand.rMid + (1 - idx) * rStep;
        items.push({
          x: Math.cos(a) * r,
          y: config.baseTextY,
          z: Math.sin(a) * r,
          size: charSize,
          uvRect: getDnaBaseUvRect(ch),
          color: DNA_BASE_COLORS[ch] ?? '#475569',
        });
      });
    }
    return items;
  }, [dnaBand, config.baseTextSize, config.baseTextY]);

  // 4 個文字環（象限、神格、星座、八卦）各自合併為 1 DC（共 ≤ 4 DC，取代原 40 DC）
  const arcRingSpecs = useMemo(() => {
    const result: Partial<Record<RingBandLayerId, ArcLabelSpec[]>> = {};
    const fontScale = config.ringLabelFontScale;

    if (ringLayout.byId.quadrants) {
      const b = ringLayout.byId.quadrants;
      const quadCenters: Array<[string, number]> = [
        ['第一象限：起始（開創・心智）', 9.5],
        ['第二象限：文明（形式）', 25.5],
        ['第三象限：二元（連結）', 41.5],
        ['第四象限：突變（轉化）', 57.5],
      ];
      result.quadrants = quadCenters.map(([text, idx]) => ({
        text,
        rIn: b.rIn + 0.2,
        rOut: b.rOut - 0.2,
        midAngle: -Math.PI / 2 - ((idx - 57.5) / 64) * Math.PI * 2 + MANDALA_3D_ANGLE_OFFSET,
        spanAngle: Math.PI * 0.44,
        fontFillRatio: 0.48 * fontScale,
      }));
    }

    if (ringLayout.byId.godheads) {
      const b = ringLayout.byId.godheads;
      result.godheads = Array.from({ length: 16 }, (_, i) => {
        const midIdx = (i * 4 + 62 + 1.5) % 64;
        const g = MANDALA_GATES[Math.floor(midIdx)];
        return {
          text: g.godhead,
          rIn: b.rIn + 0.2,
          rOut: b.rOut - 0.2,
          midAngle: -Math.PI / 2 - ((midIdx - 57.5) / 64) * Math.PI * 2 + MANDALA_3D_ANGLE_OFFSET,
          spanAngle: ((Math.PI * 2) / 16) * 0.92,
          fontFillRatio: 0.5 * fontScale,
        };
      });
    }

    if (ringLayout.byId.zodiac) {
      const b = ringLayout.byId.zodiac;
      result.zodiac = Array.from({ length: 12 }, (_, i) => {
        const midIdx = ((i + 0.5) * (64 / 12) - 5 / 6 + 64) % 64;
        const g = MANDALA_GATES[Math.floor(midIdx)];
        return {
          text: g.zodiac,
          rIn: b.rIn + 0.2,
          rOut: b.rOut - 0.2,
          midAngle: -Math.PI / 2 - ((midIdx - 57.5) / 64) * Math.PI * 2 + MANDALA_3D_ANGLE_OFFSET,
          spanAngle: ((Math.PI * 2) / 12) * 0.88,
          fontFillRatio: 0.52 * fontScale,
        };
      });
    }

    if (ringLayout.byId.trigrams) {
      const b = ringLayout.byId.trigrams;
      result.trigrams = Array.from({ length: 8 }, (_, i) => {
        const midIdx = (i * 8 + 2 + 3.5) % 64;
        const g = MANDALA_GATES[Math.floor(midIdx)];
        return {
          text: g.trigram,
          rIn: b.rIn + 0.2,
          rOut: b.rOut - 0.2,
          midAngle: -Math.PI / 2 - ((midIdx - 57.5) / 64) * Math.PI * 2 + MANDALA_3D_ANGLE_OFFSET,
          spanAngle: ((Math.PI * 2) / 8) * 0.88,
          fontFillRatio: 0.5 * fontScale,
        };
      });
    }

    return result;
  }, [ringLayout, config.ringLabelFontScale]);

  const labelY = Math.max(config.floorY + 0.048, config.ringLabelY);
  const labelColor = isLight ? '#1e293b' : '#cbd5e1';
  const centersBand = ringLayout.byId.centersRing;

  return (
    <group>
      {/* 圓盤底盤 */}
      <mesh geometry={grandRingGeometry} position={[0, config.floorY - 0.16, 0]} receiveShadow>
        <meshStandardMaterial
          color={isLight ? '#ffffff' : '#0c1324'}
          metalness={isLight ? 0.05 : 0.45}
          roughness={isLight ? 0.85 : 0.45}
        />
      </mesh>

      {/* 純向量地板底面 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, config.floorY, 0]} receiveShadow>
        <circleGeometry args={[discRadius, 128]} />
        {isLight ? (
          <meshBasicMaterial color={config.colorFloorLight} toneMapped={false} />
        ) : (
          <meshStandardMaterial color="#0c1324" roughness={0.88} metalness={0.02} />
        )}
      </mesh>

      {/* 向量層 1：有定義閘門柔和走廊底色 */}
      {vectorFloor.activeBgGeom && (
        <mesh geometry={vectorFloor.activeBgGeom} position={[0, config.floorY + 0.008, 0]}>
          <meshBasicMaterial
            color={isLight ? config.colorActiveGateBg : '#fcf2e4'}
            transparent={!isLight || icebergDimMode}
            opacity={icebergDimMode ? 0.08 : isLight ? 1 : 0.14}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      )}

      {/* 向量層 2：384 爻線小色塊（1 DC） */}
      {vectorFloor.lineBlocksGeom && (
        <mesh geometry={vectorFloor.lineBlocksGeom} position={[0, config.floorY + 0.016, 0]}>
          <meshBasicMaterial
            vertexColors
            transparent={icebergDimMode}
            opacity={getLayerOpacity('planets')}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      )}

      {/* 向量層 3：384 細刻度（1 DC） */}
      {vectorFloor.fineTicksGeom && (
        <mesh geometry={vectorFloor.fineTicksGeom} position={[0, config.floorY + 0.024, 0]}>
          <meshBasicMaterial
            color={isLight ? '#64748b' : '#94a3b8'}
            transparent
            opacity={(isLight ? 0.5 : 0.34) * getLayerOpacity('planets')}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      )}

      {/* 向量層 4：動態同心圓與各環主分割線（1 DC） */}
      {vectorFloor.mainLinesGeom && (
        <mesh geometry={vectorFloor.mainLinesGeom} position={[0, config.floorY + 0.032, 0]}>
          <meshBasicMaterial
            color={isLight ? config.colorGridStroke : '#94a3b8'}
            transparent={!isLight || icebergDimMode}
            opacity={icebergDimMode ? 0.16 : isLight ? 1 : 0.5}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      )}

      {/* 向量層 5：星體與四大尖軸符號（1 DC InstancedMesh） */}
      {vectorFloor.planetItems.length > 0 && (
        <BatchedFlatAtlasSprites
          items={vectorFloor.planetItems}
          atlasTexture={getPlanetGlyphAtlasTexture()}
          opacity={getLayerOpacity('planets')}
          renderOrder={5}
        />
      )}

      {/* 四象限 / 十六神格 / 十二星座 / 易經八卦合併弧形文字（每環 1 DC，共 ≤ 4 DC） */}
      {(['quadrants', 'godheads', 'zodiac', 'trigrams'] as const).map((ringId) => {
        const specs = arcRingSpecs[ringId];
        if (!specs) return null;
        return (
          <MergedArcRingMesh
            key={ringId}
            specs={specs}
            y={labelY}
            color={labelColor}
            opacity={getLayerOpacity(ringId)}
          />
        );
      })}

      {/* 64 卦象陰陽爻（1 DC 合併幾何，取代原 576 DC） */}
      {hexagramsGeom && (
        <mesh geometry={hexagramsGeom} position={[0, config.hexagramY, 0]} renderOrder={4}>
          <meshBasicMaterial
            vertexColors
            transparent={getLayerOpacity('hexagrams') < 0.99}
            opacity={getLayerOpacity('hexagrams')}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      )}

      {/* 64 閘門數字（1 DC InstancedMesh + 四象限上色，取代原 64 Troika Text DC） */}
      {gateNumberItems.length > 0 && (
        <BatchedFlatAtlasSprites
          items={gateNumberItems}
          atlasTexture={getGateNumberAtlasTexture()}
          opacity={getLayerOpacity('gateNumbers')}
          renderOrder={5}
        />
      )}

      {/* 外環 64 顆立體中心積木＋側面標籤＋頂面閘門號（11 DC，取代原 ~320 DC） */}
      {centersBand && (
        <BatchedOuterCentersRing
          rMid={centersBand.rMid}
          markerY={config.centerMarkerY}
          markerScale={config.centerMarkerScale}
          labelScale={config.centerMarkerLabelScale}
          topGateShowMaxY={config.centerTopGateShowMaxY}
          centerGeometries={centerGeometries}
          centerColorMap={centerColorMap}
          opacity={getLayerOpacity('centersRing')}
        />
      )}

      {/* 192 DNA 鹼基字元（1 DC）＋ 64 顆密碼子珠（1 DC） */}
      {dnaBand && (
        <>
          <BatchedFlatAtlasSprites
            items={dnaBaseItems}
            atlasTexture={getDnaBaseAtlasTexture()}
            opacity={getLayerOpacity('dnaBases')}
            renderOrder={5}
          />
          <BatchedCodonBeads
            rCodon={dnaBand.rOut + 0.9}
            y={config.codonTokenY}
            opacity={getLayerOpacity('dnaBases')}
          />
        </>
      )}
    </group>
  );
}
