import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Billboard, Html, Text, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import {
  CENTERS,
  CenterId,
  CenterInfo,
  GATE_BY_NUMBER,
  GateInfo,
  MANDALA_GATES,
  QUADRANT_META,
  RING_RADII,
} from '../data/mandalaData';
import { ENABLE_MANDALA_RING_CLICK, ENABLE_SUN_GUIDE, useWorldStore } from '../store/useWorldStore';
import {
  CelestialBodyKey,
  getMandalaPlanetList,
  isAngleBody,
  PLANET_SYMBOLS,
} from '../engine/hdCalculator';
import { useSceneConfigStore } from '../store/useSceneConfigStore';
import { avatarState } from './avatarState';

type PlanetKey = CelestialBodyKey;

/** 3D 曼陀羅角度偏移：0 使 Gate 10 / 11 對齊 -Z（朝向地圖正中央世界樹方向） */
export const MANDALA_3D_ANGLE_OFFSET = 0;

const ANGLE_SUPERSCRIPT_PARTS: Partial<Record<CelestialBodyKey, [string, string]>> = {
  ASC: ['A', 'SC'],
  DSC: ['D', 'SC'],
  MC: ['M', 'C'],
  IC: ['I', 'C'],
};

const GLYPH_TEX_CACHE = new Map<string, THREE.CanvasTexture>();

function getPlanetGlyphTexture(body: CelestialBodyKey, sym: string, color: string): THREE.CanvasTexture {
  const cacheKey = `${body}|${sym}|${color}`;
  const cached = GLYPH_TEX_CACHE.get(cacheKey);
  if (cached) return cached;

  const size = 160;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = color;
    ctx.textBaseline = 'middle';

    const angleParts = ANGLE_SUPERSCRIPT_PARTS[body];
    if (angleParts) {
      const [mainChar, supText] = angleParts;
      const mainFont = '700 76px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
      const supFont = '700 44px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
      ctx.font = mainFont;
      const mainW = ctx.measureText(mainChar).width;
      ctx.font = supFont;
      const supW = ctx.measureText(supText).width;
      const totalW = mainW + supW + 2;
      const startX = (size - totalW) / 2;

      ctx.textAlign = 'left';
      ctx.font = mainFont;
      ctx.fillText(mainChar, startX, size * 0.56);
      ctx.font = supFont;
      ctx.fillText(supText, startX + mainW + 2, size * 0.42);
    } else {
      ctx.textAlign = 'center';
      ctx.font =
        '700 104px "Segoe UI Symbol", "Apple Symbols", "Noto Sans Symbols 2", "Noto Sans TC", "Microsoft JhengHei", sans-serif';
      ctx.fillText(sym, size / 2, size * 0.52);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.needsUpdate = true;
  GLYPH_TEX_CACHE.set(cacheKey, tex);
  return tex;
}

/**
 * 沿圓弧路徑彎曲排列的高解析路徑文字（支援繁體中文、八卦與星座符號，上下半圓自動正向閱讀）
 */
function CurvedArcLabel3D({
  text,
  rIn,
  rOut,
  midAngle,
  spanAngle,
  y,
  color,
  fontFillRatio = 0.52,
}: {
  text: string;
  rIn: number;
  rOut: number;
  midAngle: number;
  spanAngle: number;
  y: number;
  color: string;
  fontFillRatio?: number;
}) {
  const { geometry, texture } = useMemo(() => {
    const rMid = (rIn + rOut) / 2;
    const bandH = Math.max(0.5, rOut - rIn);
    const arcLen = Math.max(1, rMid * spanAngle);
    const segments = Math.max(12, Math.min(48, Math.round((spanAngle / (Math.PI * 2)) * 128)));

    // 全圈統一朝向人體圖正中心擺放（文字底部在內圈 rIn、頂部在外圈 rOut，由中心向外順時針閱讀）
    const aStart = midAngle - spanAngle / 2;
    const aEnd = midAngle + spanAngle / 2;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      const a = aStart + (aEnd - aStart) * u;
      const cos = Math.cos(a);
      const sin = Math.sin(a);

      // v=0 為文字底部（朝向圓心 rIn）、v=1 為文字頂部（朝向外側 rOut）
      positions.push(cos * rIn, 0, sin * rIn);
      uvs.push(u, 0);

      positions.push(cos * rOut, 0, sin * rOut);
      uvs.push(u, 1);
    }

    for (let i = 0; i < segments; i++) {
      const b0 = i * 2;
      const t0 = b0 + 1;
      const b1 = b0 + 2;
      const t1 = b0 + 3;
      indices.push(b0, b1, t0, t0, b1, t1);
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geom.setIndex(indices);
    geom.computeBoundingSphere();

    // 依真實弧長與環寬比例建立 1:1 零變形高解析 Canvas
    const canvasH = 144;
    const canvasW = Math.min(2048, Math.max(256, Math.round((arcLen / bandH) * canvasH)));
    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvasW, canvasH);
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      let fontPx = Math.round(canvasH * Math.min(0.86, Math.max(0.18, fontFillRatio)));
      const fontFamily =
        '"Noto Sans TC", "Microsoft JhengHei", "PingFang TC", "Segoe UI Symbol", sans-serif';
      ctx.font = `700 ${fontPx}px ${fontFamily}`;
      const maxTextW = canvasW * 0.9;
      const measured = ctx.measureText(text).width;
      if (measured > maxTextW && measured > 0) {
        fontPx = Math.max(20, Math.floor((fontPx * maxTextW) / measured));
        ctx.font = `700 ${fontPx}px ${fontFamily}`;
      }
      ctx.fillText(text, canvasW / 2, canvasH / 2 + 2);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 16;
    tex.needsUpdate = true;

    return { geometry: geom, texture: tex };
  }, [text, rIn, rOut, midAngle, spanAngle, color, fontFillRatio]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      texture.dispose();
    };
  }, [geometry, texture]);

  return (
    <mesh geometry={geometry} position={[0, y, 0]} renderOrder={4}>
      <meshBasicMaterial
        map={texture}
        transparent
        alphaTest={0.02}
        depthWrite={false}
        side={THREE.DoubleSide}
        toneMapped={false}
      />
    </mesh>
  );
}

/** 輔助：將一段 XZ 平面圓弧環面（rIn..rOut, a0..a1）推入頂點與顏色陣列 */
function pushArcRingBand(
  positions: number[],
  colors: number[] | null,
  rIn: number,
  rOut: number,
  a0: number,
  a1: number,
  segments: number,
  color?: THREE.Color
) {
  const step = (a1 - a0) / segments;
  for (let i = 0; i < segments; i++) {
    const t0 = a0 + i * step;
    const t1 = a0 + (i + 1) * step;
    const c0 = Math.cos(t0);
    const s0 = Math.sin(t0);
    const c1 = Math.cos(t1);
    const s1 = Math.sin(t1);

    const x0i = c0 * rIn;
    const z0i = s0 * rIn;
    const x0o = c0 * rOut;
    const z0o = s0 * rOut;
    const x1o = c1 * rOut;
    const z1o = s1 * rOut;
    const x1i = c1 * rIn;
    const z1i = s1 * rIn;

    // 兩個三角形組成一個梯形弧段
    positions.push(
      x0i, 0, z0i,
      x1o, 0, z1o,
      x0o, 0, z0o,
      x0i, 0, z0i,
      x1i, 0, z1i,
      x1o, 0, z1o
    );
    if (colors && color) {
      for (let v = 0; v < 6; v++) {
        colors.push(color.r, color.g, color.b);
      }
    }
  }
}

/** 輔助：將一條沿角度 angle 從 rIn 到 rOut、寬度為 width 的 XZ 扁平向量線段推入頂點陣列 */
function pushRadialRibbon(
  positions: number[],
  rIn: number,
  rOut: number,
  angle: number,
  width: number
) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const halfW = width * 0.5;
  // 垂直於徑向的切線單位向量 (-sin, cos)
  const px = -sin * halfW;
  const pz = cos * halfW;

  const x0a = cos * rIn - px;
  const z0a = sin * rIn - pz;
  const x0b = cos * rIn + px;
  const z0b = sin * rIn + pz;
  const x1b = cos * rOut + px;
  const z1b = sin * rOut + pz;
  const x1a = cos * rOut - px;
  const z1a = sin * rOut - pz;

  positions.push(
    x0a, 0, z0a,
    x1b, 0, z1b,
    x0b, 0, z0b,
    x0a, 0, z0a,
    x1a, 0, z1a,
    x1b, 0, z1b
  );
}

function buildGeometryFromArrays(positions: number[], colors?: number[] | null): THREE.BufferGeometry | null {
  if (positions.length === 0) return null;
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (colors && colors.length === positions.length) {
    geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }
  geom.computeBoundingSphere();
  return geom;
}

/**
 * 純 3D 向量地球符號（⊕）：外圓環與內部十字四端無縫連接，拉近零鋸齒
 */
function VectorEarthSymbol({
  position,
  color,
  radius = 0.62,
}: {
  position: [number, number, number];
  color: string;
  radius?: number;
}) {
  const stroke = radius * 0.19;
  const innerR = radius - stroke;
  const barLen = radius * 2 - stroke * 0.4;
  return (
    <group position={position} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh>
        <ringGeometry args={[innerR, radius, 48]} />
        <meshBasicMaterial color={color} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      <mesh>
        <planeGeometry args={[barLen, stroke]} />
        <meshBasicMaterial color={color} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      <mesh>
        <planeGeometry args={[stroke, barLen]} />
        <meshBasicMaterial color={color} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
    </group>
  );
}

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

/** 對齊 MD data.md L4-L14 之九中心英文名稱（情緒中心改為 Solar Plexus 換行） */
const CENTER_NAME_EN: Record<CenterId, string> = {
  head: 'Head',
  ajna: 'Ajna',
  throat: 'Throat',
  g: 'Self',
  ego: 'Heart',
  solar: 'Solar\nPlexus',
  spleen: 'Spleen',
  sacral: 'Sacral',
  root: 'Root',
};

const TRIANGLE_CENTER_IDS = new Set<CenterId>(['head', 'ajna', 'ego', 'solar', 'spleen']);
const CENTER_SIDE_LABEL_TEX_CACHE = new Map<string, THREE.CanvasTexture>();
const CENTER_LABEL_ASPECT = 256 / 512;
const CENTER_LABEL_CAM_FWD = new THREE.Vector3();
const CENTER_LABEL_CAM_RIGHT = new THREE.Vector3();
const CENTER_LABEL_WORLD_UP = new THREE.Vector3(0, 1, 0);

function getCenterSideLabelTexture(label: string): THREE.CanvasTexture {
  const cached = CENTER_SIDE_LABEL_TEX_CACHE.get(label);
  if (cached) return cached;

  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontFamily = '"Georgia", "Times New Roman", "Noto Serif", serif';
    const lines = label.split('\n');
    const maxW = w * 0.92;

    let fontPx = lines.length > 1 ? 104 : 138;
    ctx.font = `700 ${fontPx}px ${fontFamily}`;
    const widest = Math.max(...lines.map((ln) => ctx.measureText(ln).width), 1);
    if (widest > maxW) {
      fontPx = Math.max(40, Math.floor((fontPx * maxW) / widest));
      ctx.font = `700 ${fontPx}px ${fontFamily}`;
    }

    if (lines.length === 1) {
      ctx.fillText(lines[0], w / 2, h / 2 + 4);
    } else {
      const lineStep = fontPx * 1.08;
      const startY = h / 2 - ((lines.length - 1) * lineStep) / 2 + 2;
      lines.forEach((ln, idx) => {
        ctx.fillText(ln, w / 2, startY + idx * lineStep);
      });
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.needsUpdate = true;
  CENTER_SIDE_LABEL_TEX_CACHE.set(label, tex);
  return tex;
}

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

const CENTER_TOP_GATE_NUM_TEX_CACHE = new Map<number, THREE.CanvasTexture>();

function getCenterTopGateNumTexture(gateNum: number): THREE.CanvasTexture {
  const cached = CENTER_TOP_GATE_NUM_TEX_CACHE.get(gateNum);
  if (cached) return cached;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const text = String(gateNum);
    const fontPx = text.length >= 2 ? 78 : 88;
    ctx.font = `800 ${fontPx}px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif`;
    ctx.fillText(text, size / 2, size / 2 + 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.needsUpdate = true;
  CENTER_TOP_GATE_NUM_TEX_CACHE.set(gateNum, tex);
  return tex;
}

/**
 * 從已置中並正規化的中心 GLB 幾何中，自動聚類垂直側面三角面，
 * 精準求出每個平坦側面的正中央座標、外法線朝向與寬高，供側面標籤零偏移貼合。
 */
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

    // 僅取近垂直的側面（排除頂面與底面）
    if (Math.abs(n.y) > 0.28) continue;

    // 確保法線朝外（與面心向量同向）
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
      const dot = (c.sumNx / cLen) * nx + (c.sumNz / cLen) * nz;
      if (dot >= MERGE_COS) {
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
  const picked = clusters.slice(0, expectedSides);

  return picked.map((c) => {
    const nLen = Math.hypot(c.sumNx, c.sumNz) || 1;
    const nx = c.sumNx / nLen;
    const nz = c.sumNz / nLen;
    // 水平切線向量（與外法線垂直）
    const tx = -nz;
    const tz = nx;

    let maxN = -Infinity;
    let minT = Infinity;
    let maxT = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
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

/** 旋風之環、奇蹟之環、啟迪者之環：雙圓球中間以短 bar 連接 */
const DOUBLE_ORB_CODON_RINGS = new Set(['旋風之環', '奇蹟之環', '啟迪者之環']);

/** 截圖取樣之 DNA 鹼基 A / C / G / U 專屬色碼 */
const DNA_BASE_COLORS: Record<string, string> = {
  A: '#414461',
  C: '#C02F37',
  G: '#B16D37',
  U: '#5D6B4D',
};

const DNA_SINGLE_BASE_TEX_CACHE = new Map<string, THREE.CanvasTexture>();

function getSingleDnaBaseTexture(ch: string): THREE.CanvasTexture {
  const key = ch.toUpperCase();
  const cached = DNA_SINGLE_BASE_TEX_CACHE.get(key);
  if (cached) return cached;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = DNA_BASE_COLORS[key] ?? '#334155';
    ctx.font = '800 88px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(key, size / 2, size / 2 + 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.needsUpdate = true;
  DNA_SINGLE_BASE_TEX_CACHE.set(key, tex);
  return tex;
}

const FACE_CAM_WORLD_POS = new THREE.Vector3();

/**
 * 計算物件水平面向鏡頭實際位置的 Y/Z 軸旋轉角（無論鏡頭旋轉或平移 WASD 皆即時跟隨面向鏡頭）
 */
function getFaceCameraHorizontalYaw(obj: THREE.Object3D, camera: THREE.Camera): number {
  obj.getWorldPosition(FACE_CAM_WORLD_POS);
  const dx = camera.position.x - FACE_CAM_WORLD_POS.x;
  const dz = camera.position.z - FACE_CAM_WORLD_POS.z;
  if (dx * dx + dz * dz > 0.25) {
    return Math.atan2(dx, dz);
  }
  return getCameraHorizontalTextZRot(camera);
}

/**
 * 單顆星體或尖軸符號（水平貼地、無論鏡頭旋轉或平移皆即時面向鏡頭）
 */
function CameraFacingPlanetGlyph({
  body,
  sym,
  position,
  color,
  size,
}: {
  body: PlanetKey;
  sym: string;
  position: [number, number, number];
  color: string;
  size: number;
}) {
  const grpRef = useRef<THREE.Group>(null);
  const tex = useMemo(
    () => (body === 'Earth' ? null : getPlanetGlyphTexture(body, sym, color)),
    [body, sym, color]
  );

  useFrame(({ camera }) => {
    const grp = grpRef.current;
    if (!grp) return;
    grp.rotation.y = getFaceCameraHorizontalYaw(grp, camera);
  });

  if (body === 'Earth') {
    return (
      <group ref={grpRef} position={position}>
        <VectorEarthSymbol position={[0, 0, 0]} color={color} radius={size * (0.62 / 2.1)} />
      </group>
    );
  }

  const planeSize = isAngleBody(body) ? size * 1.07 : size;
  return (
    <group ref={grpRef} position={position}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={5}>
        <planeGeometry args={[planeSize, planeSize]} />
        <meshBasicMaterial
          map={tex!}
          transparent
          alphaTest={0.02}
          depthWrite={false}
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

function getCameraHorizontalTextZRot(camera: THREE.Camera): number {
  camera.getWorldDirection(CENTER_LABEL_CAM_FWD);
  CENTER_LABEL_CAM_FWD.y = 0;
  if (CENTER_LABEL_CAM_FWD.lengthSq() < 1e-4) {
    CENTER_LABEL_CAM_FWD.set(0, 1, 0).applyQuaternion(camera.quaternion);
    CENTER_LABEL_CAM_FWD.y = 0;
  }
  if (CENTER_LABEL_CAM_FWD.lengthSq() < 1e-6) {
    CENTER_LABEL_CAM_FWD.set(0, 0, -1);
  } else {
    CENTER_LABEL_CAM_FWD.normalize();
  }
  CENTER_LABEL_CAM_RIGHT.crossVectors(CENTER_LABEL_CAM_FWD, CENTER_LABEL_WORLD_UP).normalize();
  return Math.atan2(-CENTER_LABEL_CAM_RIGHT.z, CENTER_LABEL_CAM_RIGHT.x);
}

interface GateHexagramProps {
  gate: GateInfo;
  isRedSun: boolean;
  isBlackSun: boolean;
  isSelected: boolean;
  isLight: boolean;
  hexagramBaseY: number;
  hexagramY: number;
  hexagramScale: number;
  gateNumberY: number;
  gateNumberSize: number;
  gateRingNumberY: number;
  baseTextY: number;
  baseTextSize: number;
  centerMarkerY: number;
  centerMarkerScale: number;
  centerMarkerLabelScale: number;
  centerTopGateShowMaxY: number;
  codonTokenY: number;
  centerInfo: CenterInfo;
  centerGeomMeta?: CenterMarkerGeomMeta;
  onEnterCorridor: (gateNumber: number) => void;
}

function CenterMiniMarker({
  centerId,
  activeGateNum,
  shape,
  color,
  position,
  scale,
  labelScale,
  topGateShowMaxY,
  customGeomMeta,
}: {
  centerId: CenterId;
  activeGateNum: number;
  shape: CenterInfo['shape'];
  color: string;
  position: [number, number, number];
  scale: number;
  labelScale: number;
  topGateShowMaxY: number;
  customGeomMeta?: CenterMarkerGeomMeta;
}) {
  const markerGroupRef = useRef<THREE.Group>(null);
  const topGatesGroupRef = useRef<THREE.Group>(null);
  const labelEn = CENTER_NAME_EN[centerId];
  const labelTex = useMemo(() => getCenterSideLabelTexture(labelEn), [labelEn]);
  const activeGateTex = useMemo(() => getCenterTopGateNumTexture(activeGateNum), [activeGateNum]);

  useFrame(({ camera }) => {
    const grp = markerGroupRef.current;
    if (grp) {
      // 外環立體中心水平面向鏡頭實際位置（旋轉與平移皆即時跟隨）
      grp.rotation.y = getFaceCameraHorizontalYaw(grp, camera);
    }

    // 僅於金探子飛行高度 < topGateShowMaxY 時顯示上蓋當前閘門數字
    if (topGatesGroupRef.current) {
      topGatesGroupRef.current.visible = avatarState.position.y < topGateShowMaxY;
    }
  });

  const rotZ =
    shape === 'triangle-down'
      ? Math.PI
      : shape === 'triangle-left'
        ? Math.PI / 2
        : shape === 'triangle-right'
          ? -Math.PI / 2
          : 0;

  const sideFaces = customGeomMeta?.sideFaces ?? [];
  const topY = customGeomMeta?.topY ?? 0.5;
  const activeGateDot = customGeomMeta?.topGates.find((d) => d.gateNum === activeGateNum) ?? null;

  return (
    <group ref={markerGroupRef} position={position} scale={scale}>
      {customGeomMeta ? (
        <mesh geometry={customGeomMeta.geometry}>
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.28} />
        </mesh>
      ) : (
        <mesh rotation={[0, 0, rotZ]}>
          {shape === 'diamond' ? (
            <octahedronGeometry args={[1.15, 0]} />
          ) : shape === 'square' ? (
            <boxGeometry args={[1.65, 1.0, 1.65]} />
          ) : (
            <cylinderGeometry args={[0.1, 1.25, 1.0, 3]} />
          )}
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.28} />
        </mesh>
      )}

      {/* 上蓋閘門標示（金探子高度 < topGateShowMaxY 顯示；對齊中央人體圖已微調之閘門位置，不顯示其他閘門灰點） */}
      {activeGateDot && (
        <group ref={topGatesGroupRef} visible={false}>
          <mesh
            position={[activeGateDot.x, topY + 0.028, activeGateDot.z]}
            rotation={[-Math.PI / 2, 0, 0]}
            renderOrder={11}
          >
            <planeGeometry args={[0.42, 0.42]} />
            <meshBasicMaterial
              map={activeGateTex}
              transparent
              alphaTest={0.05}
              depthTest
              depthWrite={false}
              polygonOffset
              polygonOffsetFactor={-2}
              polygonOffsetUnits={-2}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}

      {/* 每個側面的正中央：黑色襯線體英文標籤 */}
      {sideFaces.map((face, idx) => {
        const targetW = face.width * labelScale;
        const maxWByHeight = (face.height * 0.96 * Math.max(1, labelScale)) / CENTER_LABEL_ASPECT;
        const planeW = Math.min(targetW, maxWByHeight);
        const planeH = planeW * CENTER_LABEL_ASPECT;
        return (
          <mesh
            key={idx}
            position={face.pos}
            rotation={[0, face.rotY, 0]}
            renderOrder={10}
          >
            <planeGeometry args={[planeW, planeH]} />
            <meshBasicMaterial
              map={labelTex}
              transparent
              alphaTest={0.05}
              depthTest
              depthWrite={false}
              polygonOffset
              polygonOffsetFactor={-2}
              polygonOffsetUnits={-2}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>
        );
      })}
    </group>
  );
}

function GateHexagram({
  gate,
  isRedSun,
  isBlackSun,
  isSelected,
  isLight,
  hexagramBaseY,
  hexagramScale,
  gateNumberY,
  gateNumberSize,
  gateRingNumberY,
  baseTextY,
  baseTextSize,
  centerMarkerY,
  centerMarkerScale,
  centerMarkerLabelScale,
  centerTopGateShowMaxY,
  codonTokenY,
  centerInfo,
  centerGeomMeta,
  onEnterCorridor,
}: GateHexagramProps) {
  const portalRingRef = useRef<THREE.Mesh>(null);
  const ringNumGroupRef = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);

  const angle3D = gate.angleRad + MANDALA_3D_ANGLE_OFFSET;
  const cosA = Math.cos(angle3D);
  const sinA = Math.sin(angle3D);

  const hexPos: [number, number, number] = [cosA * RING_RADII.hexagram, hexagramBaseY, sinA * RING_RADII.hexagram];
  const numPos: [number, number, number] = [cosA * RING_RADII.gateNumber, gateRingNumberY, sinA * RING_RADII.gateNumber];
  const centerPos: [number, number, number] = [cosA * RING_RADII.centerBlock, centerMarkerY, sinA * RING_RADII.centerBlock];
  const codonPos: [number, number, number] = [cosA * RING_RADII.codonToken, codonTokenY, sinA * RING_RADII.codonToken];

  // DNA 三鹼基（第 1 碼最內圈、第 2 碼中圈、第 3 碼最外圈，沿半徑放射狀三圈排列）
  const baseChars = useMemo(() => gate.bases.toUpperCase().split(''), [gate.bases]);
  const baseTileSize = baseTextSize * 1.45;
  const baseRingStep = Math.max(1.55, baseTextSize * 1.65);

  // 放射狀旋轉：+Z 朝向外側（鹼基）、-Z 朝向圓心（下卦）
  const hexRadialRotY = -angle3D + Math.PI / 2;

  const accentColor = isRedSun
    ? '#dc2626'
    : isBlackSun
      ? '#d97706'
      : isSelected || hovered
        ? '#0284c7'
        : isLight
          ? '#0f172a'
          : QUADRANT_META[gate.quadrant].color;

  const isSpecial = ENABLE_SUN_GUIDE && (isRedSun || isBlackSun);

  useFrame((state) => {
    if (portalRingRef.current) {
      portalRingRef.current.rotation.z = state.clock.elapsedTime * (isRedSun ? 0.65 : -0.65);
    }
    if (ringNumGroupRef.current) {
      ringNumGroupRef.current.rotation.set(
        -Math.PI / 2,
        0,
        getFaceCameraHorizontalYaw(ringNumGroupRef.current, state.camera)
      );
    }
  });

  return (
    <group>
      {/* 外環第 2 層：易經 64 卦象（平面、放射狀排列：下卦朝圓心、上卦朝鹼基） */}
      <group position={hexPos}>
        <group rotation={[0, hexRadialRotY, 0]} scale={hexagramScale}>
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            onClick={(e) => {
              if (!ENABLE_MANDALA_RING_CLICK) return;
              e.stopPropagation();
              onEnterCorridor(gate.gate);
            }}
            onPointerOver={(e) => {
              if (!ENABLE_MANDALA_RING_CLICK) return;
              e.stopPropagation();
              setHovered(true);
              document.body.style.cursor = 'pointer';
            }}
            onPointerOut={() => {
              if (!ENABLE_MANDALA_RING_CLICK) return;
              setHovered(false);
              document.body.style.cursor = 'auto';
            }}
          >
            <planeGeometry args={[3.2, 3.2]} />
            <meshBasicMaterial
              color="#0284c7"
              transparent
              opacity={hovered || isSelected ? 0.2 : 0}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>

          {/* 平面易經六爻（idx=0 初爻在 -Z 朝圓心；idx=5 上爻在 +Z 朝鹼基） */}
          <group>
            {gate.lines.map((isYang, idx) => {
              const z = (idx - 2.5) * 0.44;
              if (isYang === 1) {
                return (
                  <mesh key={idx} position={[0, 0, z]} rotation={[-Math.PI / 2, 0, 0]}>
                    <planeGeometry args={[2.55, 0.24]} />
                    <meshBasicMaterial color={accentColor} side={THREE.DoubleSide} toneMapped={false} />
                  </mesh>
                );
              }
              return (
                <group key={idx} position={[0, 0, z]}>
                  <mesh position={[-0.76, 0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                    <planeGeometry args={[1.02, 0.24]} />
                    <meshBasicMaterial color={accentColor} side={THREE.DoubleSide} toneMapped={false} />
                  </mesh>
                  <mesh position={[0.76, 0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                    <planeGeometry args={[1.02, 0.24]} />
                    <meshBasicMaterial color={accentColor} side={THREE.DoubleSide} toneMapped={false} />
                  </mesh>
                </group>
              );
            })}
          </group>

          {isSpecial && (
            <group>
              <mesh ref={portalRingRef} rotation={[-Math.PI / 2, 0, 0]}>
                <torusGeometry args={[2.8, 0.14, 16, 48]} />
                <meshBasicMaterial color={accentColor} transparent opacity={0.9} />
              </mesh>
              <Html position={[0, 3.6, 0]} center distanceFactor={95} style={{ pointerEvents: 'none' }}>
                <div className={`portal-tag ${isRedSun ? 'portal-tag--red' : 'portal-tag--black'}`}>
                  <span className="portal-tag__badge">
                    {isRedSun ? '紅太陽入口' : '黑太陽出口'}
                  </span>
                  <span className="portal-tag__title">Gate {gate.gate}</span>
                </div>
              </Html>
            </group>
          )}
        </group>
      </group>

      {/* 第 1 層（最外三圈）：DNA 鹼基 A/C/G/U（第 1 碼最內圈 → 第 3 碼最外圈，平面放射狀三圈、文字底部朝向圓心、不跟隨鏡頭） */}
      {baseChars.map((ch, idx) => {
        const r = RING_RADII.base + idx * baseRingStep;
        return (
          <group
            key={`base-${idx}`}
            position={[cosA * r, baseTextY, sinA * r]}
            rotation={[0, -angle3D - Math.PI / 2, 0]}
          >
            <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={5}>
              <planeGeometry args={[baseTileSize, baseTileSize]} />
              <meshBasicMaterial
                map={getSingleDnaBaseTexture(ch)}
                transparent
                alphaTest={0.05}
                depthWrite={false}
                side={THREE.DoubleSide}
                toneMapped={false}
              />
            </mesh>
          </group>
        );
      })}

      {/* 第 4 層：64 閘門數字環（改為平面但保持跟隨鏡頭水平旋轉） */}
      <group ref={ringNumGroupRef} position={numPos} rotation={[-Math.PI / 2, 0, 0]}>
        <Text
          fontSize={gateNumberSize * 1.15}
          color={isSpecial ? accentColor : isLight ? '#0f172a' : '#e2e8f0'}
          outlineWidth={0.06}
          outlineColor={isLight ? '#ffffff' : '#05070e'}
          anchorX="center"
          anchorY="middle"
          fontWeight={700}
        >
          {String(gate.gate)}
        </Text>
      </group>

      {/* 第 5 層：所屬中心立體示意（直接使用 bodygraph.glb 中心模型＋側面英文名＋低空上蓋當前閘門數字） */}
      <CenterMiniMarker
        centerId={gate.centerId}
        activeGateNum={gate.gate}
        shape={centerInfo.shape}
        color={centerInfo.color}
        position={centerPos}
        scale={centerMarkerScale}
        labelScale={centerMarkerLabelScale}
        topGateShowMaxY={centerTopGateShowMaxY}
        customGeomMeta={centerGeomMeta}
      />

      {/* 第 9 層：密碼子環 Token 珠（旋風／奇蹟／啟迪者之環為雙圓球＋短 bar 沿圓環切線方向排列） */}
      {DOUBLE_ORB_CODON_RINGS.has(gate.codonRing) ? (
        <group position={codonPos} rotation={[0, -angle3D + Math.PI / 2, 0]}>
          <mesh position={[-0.48, 0, 0]}>
            <sphereGeometry args={[0.42, 12, 12]} />
            <meshStandardMaterial
              color={gate.codonColor}
              emissive={gate.codonColor}
              emissiveIntensity={0.4}
            />
          </mesh>
          <mesh position={[0.48, 0, 0]}>
            <sphereGeometry args={[0.42, 12, 12]} />
            <meshStandardMaterial
              color={gate.codonColor}
              emissive={gate.codonColor}
              emissiveIntensity={0.4}
            />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.14, 0.14, 0.92, 10]} />
            <meshStandardMaterial
              color={gate.codonColor}
              emissive={gate.codonColor}
              emissiveIntensity={0.4}
            />
          </mesh>
        </group>
      ) : (
        <mesh position={codonPos}>
          <sphereGeometry args={[0.72, 12, 12]} />
          <meshStandardMaterial
            color={gate.codonColor}
            emissive={gate.codonColor}
            emissiveIntensity={0.4}
          />
        </mesh>
      )}
    </group>
  );
}

/**
 * 大阪世博「大屋根」扁平厚圓環（10 層同心圓 + 64 等分 1/64 閘門放射分界線）
 */
export function MandalaRing3D() {
  const chart = useWorldStore((s) => s.chart);
  const viewMode = useWorldStore((s) => s.viewMode);
  const planetToggles = useWorldStore((s) => s.planetToggles);
  const selected = useWorldStore((s) => s.selected);
  const enterCorridorByGate = useWorldStore((s) => s.enterCorridorByGate);
  const theme = useWorldStore((s) => s.theme);
  const config = useSceneConfigStore((s) => s.config);
  const isLight = theme === 'light';

  const centerMap = useMemo(() => Object.fromEntries(CENTERS.map((c) => [c.id, c])), []);

  // 從 bodygraph.glb 抽取 9 個中心模型幾何、各側面正中央資訊與各中心上蓋的閘門相對位置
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
      // 只套用該物件在 GLB 中的真實世界旋轉（不含額外翻轉）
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

      // 完全對齊中央人體圖（BodyGraph3D）的閘門內縮比例與手動微調偏移 gateDigitOffsets
      const insetRatio = TRIANGLE_CENTER_IDS.has(cid) ? 0.36 : 0.25;
      const topGates: CenterTopGateDot[] = [];
      for (const [gNum, gWorldPos] of gateWorldPosMap.entries()) {
        if (GATE_BY_NUMBER[gNum]?.centerId !== cid) continue;
        const baseFitX = (gWorldPos.x - worldCenter.x) * bodyGraphFitScale * (1 - insetRatio);
        const baseFitZ = (gWorldPos.z - worldCenter.z) * bodyGraphFitScale * (1 - insetRatio);
        const savedOff = savedDigitOffsets[String(gNum)];
        const finalFitX = baseFitX + (savedOff ? savedOff[0] : 0);
        const finalFitZ = baseFitZ + (savedOff ? savedOff[1] : 0);
        topGates.push({
          gateNum: gNum,
          x: finalFitX * fitToNorm,
          z: finalFitZ * fitToNorm,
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

  const discRadius = RING_RADII.hexagram + 3.8;

  // 實心圓盤（取消上緣凸起 bevel，讓圓盤頂面精確切齊 config.floorY，不會切到上方物件）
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

  // 純 3D 向量幾何底層（告別 2048px 像素模糊：定義底色、6 圈 384 爻小色塊、所有同心圓與 4/8/12/16/64 切塊分割線、放射星體清單）
  const vectorFloor = useMemo(() => {
    const activeLines = new Map<string, { d: boolean; p: boolean }>();
    const gatePlanets = new Map<number, Array<{ body: PlanetKey; sym: string; side: 'd' | 'p' }>>();
    const mandalaPlanets = getMandalaPlanetList(planetToggles);
    if (chart.design && chart.personality) {
      for (const body of mandalaPlanets) {
        const sym = PLANET_SYMBOLS[body];
        if (viewMode === 0 || viewMode === 1) {
          const item = chart.design[body];
          if (item) {
            const key = `${item.gate}.${item.line}`;
            const cur = activeLines.get(key) || { d: false, p: false };
            cur.d = true;
            activeLines.set(key, cur);
            const arr = gatePlanets.get(item.gate) || [];
            arr.push({ body, sym, side: 'd' });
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
            arr.push({ body, sym, side: 'p' });
            gatePlanets.set(item.gate, arr);
          }
        }
      }
    }

    const activeSet = new Set(chart.activeGates);
    const sectorStep = (Math.PI * 2) / 64;
    const lineStep = sectorStep / 6;

    // 1. 有定義閘門柔和走廊底色（純向量扇形合併）
    const activeBgPos: number[] = [];
    for (const g of MANDALA_GATES) {
      if (!activeSet.has(g.gate)) continue;
      const gA = g.angleRad + MANDALA_3D_ANGLE_OFFSET;
      pushArcRingBand(
        activeBgPos,
        null,
        RING_RADII.atriumMax,
        RING_RADII.corridorOuter,
        gA - sectorStep / 2,
        gA + sectorStep / 2,
        4
      );
    }

    // 2. 6 圈獨立 6 爻小色塊（純向量頂點色合併為單一 Draw Call）
    const lineBlockBands: Array<[number, number]> = [
      [32.5, 34.5], // 星體那圈外緣
      [45.8, 47.8], // 八卦 ↔ 星座之間
      [54.8, 56.8], // 星座 ↔ 神格之間
      [63.8, 65.8], // 神格 ↔ 中心示意之間
      [79.8, 81.8], // 阿拉伯數字 ↔ 象限之間
      [88.8, RING_RADII.corridorOuter], // 象限 ↔ 卦象之間
    ];

    const colDesign = new THREE.Color(config.colorDesign);
    const colPersonality = new THREE.Color(isLight ? config.colorPersonality : '#e2e8f0');
    const colBoth = new THREE.Color(config.colorBoth);

    const lineBlocksPos: number[] = [];
    const lineBlocksCol: number[] = [];
    for (const g of MANDALA_GATES) {
      const startAngle = g.angleRad + MANDALA_3D_ANGLE_OFFSET + sectorStep / 2;
      for (let line = 1; line <= 6; line++) {
        const st = activeLines.get(`${g.gate}.${line}`);
        if (!st) continue;
        const aStart = startAngle - (line - 1) * lineStep;
        const aEnd = startAngle - line * lineStep;
        const color = st.d && st.p ? colBoth : st.d ? colDesign : colPersonality;
        for (const [rIn, rOut] of lineBlockBands) {
          pushArcRingBand(lineBlocksPos, lineBlocksCol, rIn, rOut, aEnd, aStart, 2, color);
        }
      }
    }

    // 3. 384 條 6 等分爻線細刻度（向量矩形條合併）
    const fineTicksPos: number[] = [];
    const fineTickW = 0.055;
    for (const [rIn, rOut] of lineBlockBands) {
      for (const g of MANDALA_GATES) {
        const startAngle = g.angleRad + MANDALA_3D_ANGLE_OFFSET + sectorStep / 2;
        for (let line = 1; line < 6; line++) {
          const a = startAngle - line * lineStep;
          pushRadialRibbon(fineTicksPos, rIn, rOut, a, fineTickW);
        }
      }
    }

    // 4. 所有主邊界分割線（4/8/12/16/64 切塊＋14 圈同心圓，依 gateDividerWidth 換算精準向量寬度）
    const mainLinesPos: number[] = [];
    const pxToWorld = (px: number) => px * 0.068;
    const wheelIdxToAngle = (idx: number) =>
      -Math.PI / 2 - ((idx - 57.5) / 64) * Math.PI * 2 + MANDALA_3D_ANGLE_OFFSET;
    const addRadials = (angles: number[], rIn: number, rOut: number, widthPx: number) => {
      const w = pxToWorld(widthPx);
      for (const a of angles) {
        pushRadialRibbon(mainLinesPos, rIn, rOut, a, w);
      }
    };

    const gateAngles = MANDALA_GATES.map((g) => g.angleRad + MANDALA_3D_ANGLE_OFFSET - sectorStep / 2);

    // 6 圈爻線環的 64 條閘門主邊界線
    for (const [rIn, rOut] of lineBlockBands) {
      addRadials(gateAngles, rIn, rOut, Math.max(1.8, config.gateDividerWidth * 0.75));
    }

    // 64 塊層
    const bands64: Array<[number, number]> = [
      [RING_RADII.atriumMax, 34.5],
      [34.5, 38.8],
      [65.8, 72.8],
      [72.8, 79.8],
      [88.8, RING_RADII.corridorOuter],
    ];
    for (const [rIn, rOut] of bands64) {
      addRadials(gateAngles, rIn, rOut, config.gateDividerWidth);
    }

    // 八卦 8 塊（乾卦對齊 1..11）
    const trigramAngles = Array.from({ length: 8 }, (_, i) => wheelIdxToAngle(i * 8 + 2 - 0.5));
    addRadials(trigramAngles, 38.8, 45.8, Math.max(2.2, config.gateDividerWidth * 0.9));

    // 星座 12 塊（天蠍／射手對齊 14／34）
    const zodiacAngles = Array.from({ length: 12 }, (_, i) =>
      wheelIdxToAngle(i * (64 / 12) - 5 / 6)
    );
    addRadials(zodiacAngles, 47.8, 54.8, Math.max(2.2, config.gateDividerWidth * 0.9));

    // 神格 16 塊
    const godheadAngles = Array.from({ length: 16 }, (_, i) => wheelIdxToAngle(i * 4 + 62 - 0.5));
    addRadials(godheadAngles, 56.8, 63.8, Math.max(2.0, config.gateDividerWidth * 0.85));

    // 象限 4 塊
    const quadrantAngles = Array.from({ length: 4 }, (_, i) => wheelIdxToAngle(i * 16 + 2 - 0.5));
    addRadials(quadrantAngles, 81.8, 88.8, Math.max(2.6, config.gateDividerWidth));

    // 14 圈同心圓框線（不封最外圈 R=92.8 保留通透感）
    const ringDefs = [
      { r: RING_RADII.atriumMax, w: 2.8 },
      { r: 32.5, w: 1.4 },
      { r: 34.5, w: 2.0 },
      { r: 38.8, w: 2.0 },
      { r: 45.8, w: 2.0 },
      { r: 47.8, w: 2.0 },
      { r: 54.8, w: 2.0 },
      { r: 56.8, w: 2.0 },
      { r: 63.8, w: 2.0 },
      { r: 65.8, w: 2.0 },
      { r: 72.8, w: 2.0 },
      { r: 79.8, w: 2.2 },
      { r: 81.8, w: 2.2 },
      { r: 88.8, w: 2.4 },
    ];
    for (const ring of ringDefs) {
      const halfW = pxToWorld(ring.w) * 0.5;
      pushArcRingBand(mainLinesPos, null, ring.r - halfW, ring.r + halfW, 0, Math.PI * 2, 128);
    }

    // 5. 3D 向量星體符號項目（位於星體圈內側 22.6..31.8，依星體列表順序由外向內放射排列；同閘門數量過多時自動等比縮小避免超出範圍或被遮擋）
    const planetItems: Array<{
      key: string;
      body: PlanetKey;
      sym: string;
      x: number;
      z: number;
      size: number;
      color: string;
    }> = [];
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
        // 同時限制符號寬度不超過該半徑處 1/64 扇形切線寬度，避免跨越鄰近閘門線
        const sectorW = rSym * sectorStep;
        const fittedSize = Math.min(groupSymSize, sectorW * 0.96);
        planetItems.push({
          key: `${g.gate}-${entry.side}-${entry.body}-${idx}`,
          body: entry.body,
          sym: entry.sym,
          x: Math.cos(g.angleRad + MANDALA_3D_ANGLE_OFFSET) * rSym,
          z: Math.sin(g.angleRad + MANDALA_3D_ANGLE_OFFSET) * rSym,
          size: fittedSize,
          color:
            entry.side === 'd'
              ? config.colorDesign
              : isLight
                ? config.colorPersonality
                : '#f1f5f9',
        });
      });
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
  ]);

  useEffect(() => {
    return () => {
      vectorFloor.activeBgGeom?.dispose();
      vectorFloor.lineBlocksGeom?.dispose();
      vectorFloor.fineTicksGeom?.dispose();
      vectorFloor.mainLinesGeom?.dispose();
    };
  }, [vectorFloor]);

  // 四象限、十六神格、十二星座、易經八卦沿圓弧路徑文字
  const ringLabels = useMemo(() => {
    const items: Array<{
      key: string;
      text: string;
      rIn: number;
      rOut: number;
      angle: number;
      spanAngle: number;
      fontFillRatio: number;
    }> = [];
    // 四象限文字（各佔 16 閘門，共 90°）
    const quadCenters: Array<[string, number]> = [
      ['第一象限：起始（開創・心智）', 9.5],
      ['第二象限：文明（形式）', 25.5],
      ['第三象限：二元（連結）', 41.5],
      ['第四象限：突變（轉化）', 57.5],
    ];
    for (const [text, idx] of quadCenters) {
      const a = -Math.PI / 2 - ((idx - 57.5) / 64) * Math.PI * 2 + MANDALA_3D_ANGLE_OFFSET;
      items.push({
        key: `q-${idx}`,
        text,
        rIn: 82.0,
        rOut: 88.6,
        angle: a,
        spanAngle: Math.PI * 0.44,
        fontFillRatio: 0.48,
      });
    }
    // 十六神格（每 4 閘門 1 個，共 22.5°）
    for (let i = 0; i < 16; i++) {
      const midIdx = (i * 4 + 62 + 1.5) % 64;
      const g = MANDALA_GATES[Math.floor(midIdx)];
      const a = -Math.PI / 2 - ((midIdx - 57.5) / 64) * Math.PI * 2 + MANDALA_3D_ANGLE_OFFSET;
      items.push({
        key: `gh-${i}`,
        text: g.godhead,
        rIn: 57.0,
        rOut: 63.6,
        angle: a,
        spanAngle: ((Math.PI * 2) / 16) * 0.92,
        fontFillRatio: 0.5,
      });
    }
    // 十二星座（精準對齊天蠍與射手交界 = Gate 14 與 Gate 34 交界，共 30°）
    for (let i = 0; i < 12; i++) {
      const midIdx = ((i + 0.5) * (64 / 12) - 5 / 6 + 64) % 64;
      const g = MANDALA_GATES[Math.floor(midIdx)];
      const a = -Math.PI / 2 - ((midIdx - 57.5) / 64) * Math.PI * 2 + MANDALA_3D_ANGLE_OFFSET;
      items.push({
        key: `zod-${i}`,
        text: g.zodiac,
        rIn: 48.0,
        rOut: 54.6,
        angle: a,
        spanAngle: ((Math.PI * 2) / 12) * 0.88,
        fontFillRatio: 0.52,
      });
    }
    // 易經八卦（每 8 閘門 1 個；乾卦對齊 Gate 1 (50) ~ Gate 11 (57)，共 45°）
    for (let i = 0; i < 8; i++) {
      const midIdx = (i * 8 + 2 + 3.5) % 64;
      const g = MANDALA_GATES[Math.floor(midIdx)];
      const a = -Math.PI / 2 - ((midIdx - 57.5) / 64) * Math.PI * 2 + MANDALA_3D_ANGLE_OFFSET;
      items.push({
        key: `tri-${i}`,
        text: g.trigram,
        rIn: 39.0,
        rOut: 45.6,
        angle: a,
        spanAngle: ((Math.PI * 2) / 8) * 0.88,
        fontFillRatio: 0.5,
      });
    }
    return items;
  }, []);

  const labelY = Math.max(config.floorY + 0.048, config.ringLabelY);
  const labelColor = isLight ? '#1e293b' : '#cbd5e1';

  return (
    <group>
      {/* 大阪世博大屋根扁平厚實心圓盤底盤（略低於貼圖面 0.16m，徹底消除鳥瞰 Z-fighting 破圖） */}
      <mesh geometry={grandRingGeometry} position={[0, config.floorY - 0.16, 0]} receiveShadow>
        <meshStandardMaterial
          color={isLight ? '#ffffff' : '#0c1324'}
          metalness={isLight ? 0.05 : 0.45}
          roughness={isLight ? 0.85 : 0.45}
        />
      </mesh>

      {/* 純向量地板底面（零像素貼圖，任意距離皆刀鋒銳利） */}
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
            transparent={!isLight}
            opacity={isLight ? 1 : 0.14}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      )}

      {/* 向量層 2：6 圈 384 爻線小色塊（頂點色單 Draw Call） */}
      {vectorFloor.lineBlocksGeom && (
        <mesh geometry={vectorFloor.lineBlocksGeom} position={[0, config.floorY + 0.016, 0]}>
          <meshBasicMaterial vertexColors side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
      )}

      {/* 向量層 3：384 條 6 等分爻線細刻度 */}
      {vectorFloor.fineTicksGeom && (
        <mesh geometry={vectorFloor.fineTicksGeom} position={[0, config.floorY + 0.024, 0]}>
          <meshBasicMaterial
            color={isLight ? '#64748b' : '#94a3b8'}
            transparent
            opacity={isLight ? 0.5 : 0.34}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      )}

      {/* 向量層 4：14 圈同心圓與 4/8/12/16/64 切塊主分割線 */}
      {vectorFloor.mainLinesGeom && (
        <mesh geometry={vectorFloor.mainLinesGeom} position={[0, config.floorY + 0.032, 0]}>
          <meshBasicMaterial
            color={isLight ? config.colorGridStroke : '#94a3b8'}
            transparent={!isLight}
            opacity={isLight ? 1 : 0.5}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      )}

      {/* 向量層 5：3D 啟動星體與四大尖軸符號（無論旋轉或平移皆即時面向鏡頭） */}
      {vectorFloor.planetItems.map((item) => (
        <CameraFacingPlanetGlyph
          key={item.key}
          body={item.body}
          sym={item.sym}
          position={[item.x, config.floorY + 0.044, item.z]}
          color={item.color}
          size={item.size}
        />
      ))}

      {/* 鳥瞰圖象限／神格／星座／八卦環沿圓弧路徑文字 */}
      {ringLabels.map((lbl) => (
        <CurvedArcLabel3D
          key={lbl.key}
          text={lbl.text}
          rIn={lbl.rIn}
          rOut={lbl.rOut}
          midAngle={lbl.angle}
          spanAngle={lbl.spanAngle}
          y={labelY}
          color={labelColor}
          fontFillRatio={lbl.fontFillRatio * config.ringLabelFontScale}
        />
      ))}

      {/* 64 閘門卦象＋鹼基＋數字＋中心塊＋密碼子珠 */}
      {MANDALA_GATES.map((gate) => (
        <GateHexagram
          key={gate.gate}
          gate={gate}
          isRedSun={ENABLE_SUN_GUIDE && chart.redSun.gate === gate.gate}
          isBlackSun={ENABLE_SUN_GUIDE && chart.blackSun.gate === gate.gate}
          isSelected={selected?.type === 'gate' && selected.gate.gate === gate.gate}
          isLight={isLight}
          hexagramBaseY={config.hexagramBaseY}
          hexagramY={config.hexagramY}
          hexagramScale={config.hexagramScale}
          gateNumberY={config.gateNumberY}
          gateNumberSize={config.gateNumberSize}
          gateRingNumberY={config.gateRingNumberY}
          baseTextY={config.baseTextY}
          baseTextSize={config.baseTextSize}
          centerMarkerY={config.centerMarkerY}
          centerMarkerScale={config.centerMarkerScale}
          centerMarkerLabelScale={config.centerMarkerLabelScale}
          centerTopGateShowMaxY={config.centerTopGateShowMaxY}
          codonTokenY={config.codonTokenY}
          centerInfo={{ ...centerMap[gate.centerId], color: centerColorMap[gate.centerId] }}
          centerGeomMeta={centerGeometries[gate.centerId]}
          onEnterCorridor={(gateNum) => enterCorridorByGate(gateNum, 'in', 85)}
        />
      ))}
    </group>
  );
}
