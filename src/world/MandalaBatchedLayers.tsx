/**
 * High-Performance Batched / Instanced 3D Mandala Ring Layers (壹-11 & 參-1)
 *
 * Replaces ~912 individual per-gate meshes in MandalaRing3D with 8 total Draw Calls:
 * - BatchedHexagrams3D:   64 × 6 hexagram lines -> 1 merged BufferGeometry (1 DC)
 * - BatchedGateNumbers3D: 64 camera-facing gate numbers -> 1 InstancedMesh + 8×8 Atlas (1 DC)
 * - BatchedDnaBases3D:    192 DNA base tiles (A/C/G/U) -> 4 InstancedMeshes (4 DC)
 * - BatchedCodonTokens3D: 64 codon beads (single & double-orb) -> 2 InstancedMeshes (2 DC)
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CenterId, MANDALA_GATES, QuadrantId, RING_RADII } from '../data/mandalaData';
import { avatarState } from './avatarState';

const MANDALA_3D_ANGLE_OFFSET = 0;
const DOUBLE_ORB_CODON_RINGS = new Set(['旋風之環', '奇蹟之環', '啟迪者之環']);

const _camRight = new THREE.Vector3();
const _tmpMat = new THREE.Matrix4();
const _tmpPos = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3();
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisX = new THREE.Vector3(1, 0, 0);
const _qY = new THREE.Quaternion();
const _qX = new THREE.Quaternion();

/**
 * 計算水平面向鏡頭視平面的 Y 軸旋轉角：
 * 統一對齊鏡頭水平右向量（即使在正上方俯視 polar ≈ 0 時，相機右向量仍水平且長度為 1），
 * 徹底避免正上方俯視時因極點奇異點造成 360° 亂轉。
 */
function getSafeCameraHorizontalYaw(camera: THREE.Camera, fallbackYaw: number): number {
  _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  const rx = _camRight.x;
  const rz = _camRight.z;
  if (rx * rx + rz * rz < 1e-4) return fallbackYaw;
  return Math.atan2(-rz, rx);
}

export interface BatchedCenterSideFace {
  pos: [number, number, number];
  rotY: number;
  width: number;
  height: number;
}

export interface BatchedCenterTopGate {
  gateNum: number;
  x: number;
  z: number;
}

export interface BatchedCenterGeomMeta {
  geometry: THREE.BufferGeometry;
  sideFaces: BatchedCenterSideFace[];
  topY: number;
  topGates: BatchedCenterTopGate[];
}

/**
 * 1. 64 閘門易經六爻合併單一 BufferGeometry（1 Draw Call，取代 ~576 個獨立 Mesh）
 */
export function BatchedHexagrams3D({
  radius = RING_RADII.hexagram,
  y,
  scale,
  color,
}: {
  radius?: number;
  y: number;
  scale: number;
  color: string;
}) {
  const geometry = useMemo(() => {
    const positions: number[] = [];
    const pushQuadXZ = (
      cx: number,
      cz: number,
      angleY: number,
      localX: number,
      localZ: number,
      w: number,
      h: number
    ) => {
      const cosR = Math.cos(angleY);
      const sinR = Math.sin(angleY);
      const hw = w * 0.5;
      const hh = h * 0.5;
      const corners: Array<[number, number]> = [
        [localX - hw, localZ - hh],
        [localX + hw, localZ - hh],
        [localX + hw, localZ + hh],
        [localX - hw, localZ + hh],
      ];
      // Three.js rotation Y by angleY maps (lx, 0, lz) -> (lx*cosR + lz*sinR, 0, -lx*sinR + lz*cosR)
      const worldPts = corners.map(([lx, lz]) => [
        cx + (lx * cosR + lz * sinR) * scale,
        0,
        cz + (-lx * sinR + lz * cosR) * scale,
      ]);
      const p0 = worldPts[0];
      const p1 = worldPts[1];
      const p2 = worldPts[2];
      const p3 = worldPts[3];
      positions.push(
        p0[0], p0[1], p0[2],
        p1[0], p1[1], p1[2],
        p2[0], p2[1], p2[2],
        p0[0], p0[1], p0[2],
        p2[0], p2[1], p2[2],
        p3[0], p3[1], p3[2]
      );
    };

    for (const gate of MANDALA_GATES) {
      const angle3D = gate.angleRad + MANDALA_3D_ANGLE_OFFSET;
      const cx = Math.cos(angle3D) * radius;
      const cz = Math.sin(angle3D) * radius;
      // Same orientation as original GateHexagram: rotation={[0, -angle3D + Math.PI / 2, 0]}
      const rotY = -angle3D + Math.PI / 2;

      gate.lines.forEach((isYang, idx) => {
        const lz = (idx - 2.5) * 0.44;
        if (isYang === 1) {
          pushQuadXZ(cx, cz, rotY, 0, lz, 2.55, 0.24);
        } else {
          pushQuadXZ(cx, cz, rotY, -0.76, lz, 1.02, 0.24);
          pushQuadXZ(cx, cz, rotY, 0.76, lz, 1.02, 0.24);
        }
      });
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.computeBoundingSphere();
    return geom;
  }, [radius, scale]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <mesh name="BatchedHexagrams3D" geometry={geometry} position={[0, y, 0]} renderOrder={4}>
      <meshBasicMaterial color={color} side={THREE.DoubleSide} toneMapped={false} />
    </mesh>
  );
}

/**
 * 2. 64 閘門數字環：1 顆 InstancedMesh + 8×8 Canvas Atlas（1 Draw Call，取代 64 個 troika Text）
 *    無白框、比照 2D 曼陀羅依四象限上色、字體加粗 1/4、固定朝向曼陀羅圓心（不跟隨鏡頭）。
 */
export function BatchedGateNumbers3D({
  radius = RING_RADII.gateNumber,
  y,
  size,
  fontWeight = 900,
  strokeWidth = 4.5,
  quadColors,
}: {
  radius?: number;
  y: number;
  size: number;
  fontWeight?: number;
  strokeWidth?: number;
  quadColors: Record<QuadrantId, string>;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  const atlasTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 1024, 1024);
      const cell = 128;
      const w = Math.max(100, Math.min(900, Math.round(fontWeight / 100) * 100));
      ctx.font =
        `${w} 76px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(0, strokeWidth);

      MANDALA_GATES.forEach((gate, i) => {
        const col = i % 8;
        const row = Math.floor(i / 8);
        const cx = col * cell + cell * 0.5;
        const cy = row * cell + cell * 0.5 + 3;
        const fillColor = quadColors[gate.quadrant] || '#0f172a';
        ctx.fillStyle = fillColor;
        const label = String(gate.gate);
        if (strokeWidth > 0) {
          ctx.strokeStyle = fillColor;
          ctx.strokeText(label, cx, cy);
        }
        ctx.fillText(label, cx, cy);
      });
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  }, [
    fontWeight,
    strokeWidth,
    quadColors.initiation,
    quadColors.civilization,
    quadColors.duality,
    quadColors.mutation,
  ]);

  useEffect(() => () => atlasTexture.dispose(), [atlasTexture]);

  const { geometry, material } = useMemo(() => {
    const geom = new THREE.PlaneGeometry(1, 1);
    const offsets = new Float32Array(MANDALA_GATES.length * 2);
    for (let i = 0; i < MANDALA_GATES.length; i++) {
      const col = i % 8;
      const row = Math.floor(i / 8);
      offsets[i * 2] = col / 8;
      // Canvas row 0 is at top -> UV v = 1 - (row + 1) / 8
      offsets[i * 2 + 1] = 1 - (row + 1) / 8;
    }
    geom.setAttribute('aUvOffset', new THREE.InstancedBufferAttribute(offsets, 2));

    const mat = new THREE.MeshBasicMaterial({
      map: atlasTexture,
      transparent: true,
      alphaTest: 0.05,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aUvOffset;')
        .replace(
          '#include <uv_vertex>',
          '#include <uv_vertex>\n#ifdef USE_MAP\n  vMapUv = uv * 0.125 + aUvOffset;\n#endif'
        );
    };
    mat.customProgramCacheKey = () => 'batched-gate-atlas-8x8-v1';

    return { geometry: geom, material: mat };
  }, [atlasTexture]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  // 全部固定朝向曼陀羅圓心（文字底部朝內、頂部朝外，與 2D 曼陀羅／鹼基環一致，不跟隨鏡頭）
  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const tileSize = size * 1.95;
    _tmpScale.set(tileSize, tileSize, 1);
    _qX.setFromAxisAngle(_axisX, -Math.PI / 2);

    for (let i = 0; i < MANDALA_GATES.length; i++) {
      const a = MANDALA_GATES[i].angleRad + MANDALA_3D_ANGLE_OFFSET;
      _tmpPos.set(Math.cos(a) * radius, y, Math.sin(a) * radius);
      _qY.setFromAxisAngle(_axisY, -a - Math.PI / 2);
      _tmpQuat.copy(_qY).multiply(_qX);
      _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale);
      mesh.setMatrixAt(i, _tmpMat);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [radius, y, size]);

  return (
    <instancedMesh
      ref={meshRef}
      name="BatchedGateNumbers3D"
      args={[geometry, material, MANDALA_GATES.length]}
      frustumCulled={false}
      renderOrder={5}
    />
  );
}

/**
 * 3. 192 個 DNA 鹼基（A / C / G / U）分 4 顆 InstancedMesh（4 Draw Calls，取代 192 個 Mesh）
 */
const DNA_CHARS = ['A', 'C', 'G', 'U'] as const;

const DNA_BASE_COLORS: Record<string, string> = {
  A: '#414461',
  C: '#C02F37',
  G: '#B16D37',
  U: '#5D6B4D',
};

function createSingleDnaTexture(ch: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    ctx.fillStyle = DNA_BASE_COLORS[ch] ?? '#334155';
    ctx.font = '800 88px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ch, 64, 68);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export function BatchedDnaBases3D({
  innerRadius = RING_RADII.base,
  y,
  baseTextSize,
}: {
  innerRadius?: number;
  y: number;
  baseTextSize: number;
}) {
  const tileSize = baseTextSize * 1.45;
  const baseRingStep = Math.max(1.55, baseTextSize * 1.65);

  const groupedMatrices = useMemo(() => {
    const byChar: Record<string, THREE.Matrix4[]> = { A: [], C: [], G: [], U: [] };
    for (const gate of MANDALA_GATES) {
      const angle3D = gate.angleRad + MANDALA_3D_ANGLE_OFFSET;
      const cosA = Math.cos(angle3D);
      const sinA = Math.sin(angle3D);
      const chars = gate.bases.toUpperCase().split('').slice(0, 3);
      chars.forEach((ch, idx) => {
        const arr = byChar[ch];
        if (!arr) return;
        const r = innerRadius + idx * baseRingStep;
        // Same orientation as original: group rotY = -angle3D - PI/2, child rotX = -PI/2
        const m = new THREE.Matrix4();
        const qY = new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(0, 1, 0),
          -angle3D - Math.PI / 2
        );
        const qX = new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(1, 0, 0),
          -Math.PI / 2
        );
        qY.multiply(qX);
        m.compose(
          new THREE.Vector3(cosA * r, y, sinA * r),
          qY,
          new THREE.Vector3(tileSize, tileSize, 1)
        );
        arr.push(m);
      });
    }
    return byChar;
  }, [innerRadius, y, tileSize, baseRingStep]);

  const textures = useMemo(() => {
    const out: Record<string, THREE.CanvasTexture> = {};
    for (const ch of DNA_CHARS) {
      out[ch] = createSingleDnaTexture(ch);
    }
    return out;
  }, []);

  useEffect(() => {
    return () => {
      Object.values(textures).forEach((t) => t.dispose());
    };
  }, [textures]);

  const sharedPlane = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
  useEffect(() => () => sharedPlane.dispose(), [sharedPlane]);

  return (
    <group name="BatchedDnaBases3D">
      {DNA_CHARS.map((ch) => (
        <DnaCharInstancedGroup
          key={ch}
          ch={ch}
          geometry={sharedPlane}
          texture={textures[ch]}
          matrices={groupedMatrices[ch]}
        />
      ))}
    </group>
  );
}

function DnaCharInstancedGroup({
  ch,
  geometry,
  texture,
  matrices,
}: {
  ch: string;
  geometry: THREE.PlaneGeometry;
  texture: THREE.CanvasTexture;
  matrices: THREE.Matrix4[];
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
  }, [matrices]);

  if (matrices.length === 0) return null;
  return (
    <instancedMesh
      ref={ref}
      name={`DnaBase_${ch}`}
      args={[geometry, undefined, matrices.length]}
      frustumCulled={false}
      renderOrder={5}
    >
      <meshBasicMaterial
        map={texture}
        transparent
        alphaTest={0.05}
        depthWrite={false}
        side={THREE.DoubleSide}
        toneMapped={false}
      />
    </instancedMesh>
  );
}

/**
 * 4. 64 閘門密碼子珠（含雙球＋短 bar）合併為 2 顆 InstancedMesh（2 Draw Calls，取代 ~80 個 Mesh）
 */
export function BatchedCodonTokens3D({
  radius = RING_RADII.codonToken,
  y,
}: {
  radius?: number;
  y: number;
}) {
  const sphereRef = useRef<THREE.InstancedMesh>(null);
  const barRef = useRef<THREE.InstancedMesh>(null);

  const { spheres, bars } = useMemo(() => {
    const sList: Array<{ matrix: THREE.Matrix4; color: THREE.Color }> = [];
    const bList: Array<{ matrix: THREE.Matrix4; color: THREE.Color }> = [];

    for (const gate of MANDALA_GATES) {
      const angle3D = gate.angleRad + MANDALA_3D_ANGLE_OFFSET;
      const cx = Math.cos(angle3D) * radius;
      const cz = Math.sin(angle3D) * radius;
      const col = new THREE.Color(gate.codonColor);

      if (DOUBLE_ORB_CODON_RINGS.has(gate.codonRing)) {
        const rotY = -angle3D + Math.PI / 2;
        const cosR = Math.cos(rotY);
        const sinR = Math.sin(rotY);
        for (const ox of [-0.48, 0.48]) {
          const m = new THREE.Matrix4();
          m.compose(
            new THREE.Vector3(cx + ox * cosR, y, cz - ox * sinR),
            new THREE.Quaternion(),
            new THREE.Vector3(0.42, 0.42, 0.42)
          );
          sList.push({ matrix: m, color: col });
        }
        const qBar = new THREE.Quaternion()
          .setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY)
          .multiply(
            new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2)
          );
        const bm = new THREE.Matrix4();
        bm.compose(new THREE.Vector3(cx, y, cz), qBar, new THREE.Vector3(1, 1, 1));
        bList.push({ matrix: bm, color: col });
      } else {
        const m = new THREE.Matrix4();
        m.compose(
          new THREE.Vector3(cx, y, cz),
          new THREE.Quaternion(),
          new THREE.Vector3(0.72, 0.72, 0.72)
        );
        sList.push({ matrix: m, color: col });
      }
    }

    return { spheres: sList, bars: bList };
  }, [radius, y]);

  const sphereGeom = useMemo(() => new THREE.SphereGeometry(1, 12, 12), []);
  const barGeom = useMemo(() => new THREE.CylinderGeometry(0.14, 0.14, 0.92, 10), []);
  useEffect(() => {
    return () => {
      sphereGeom.dispose();
      barGeom.dispose();
    };
  }, [sphereGeom, barGeom]);

  useEffect(() => {
    const sMesh = sphereRef.current;
    if (sMesh) {
      spheres.forEach((item, i) => {
        sMesh.setMatrixAt(i, item.matrix);
        sMesh.setColorAt(i, item.color);
      });
      sMesh.instanceMatrix.needsUpdate = true;
      if (sMesh.instanceColor) sMesh.instanceColor.needsUpdate = true;
    }
    const bMesh = barRef.current;
    if (bMesh) {
      bars.forEach((item, i) => {
        bMesh.setMatrixAt(i, item.matrix);
        bMesh.setColorAt(i, item.color);
      });
      bMesh.instanceMatrix.needsUpdate = true;
      if (bMesh.instanceColor) bMesh.instanceColor.needsUpdate = true;
    }
  }, [spheres, bars]);

  return (
    <group name="BatchedCodonTokens3D">
      <instancedMesh
        ref={sphereRef}
        args={[sphereGeom, undefined, spheres.length]}
        frustumCulled={false}
      >
        <meshStandardMaterial color="#ffffff" roughness={0.35} metalness={0.2} />
      </instancedMesh>
      {bars.length > 0 && (
        <instancedMesh
          ref={barRef}
          args={[barGeom, undefined, bars.length]}
          frustumCulled={false}
        >
          <meshStandardMaterial color="#ffffff" roughness={0.35} metalness={0.2} />
        </instancedMesh>
      )}
    </group>
  );
}

/**
 * 5. 外環 64 顆立體中心模型批次化渲染（~512 DC → 11 DC，降幅 98%）：
 *    - 9 種中心本體：最多 9 顆 InstancedMesh（9 DC）
 *    - 所有側面英文標籤：1 張 3×3 Canvas Atlas + 1 顆合併 BufferGeometry（1 DC）
 *    - 64 顆頂部閘門數字：1 張 8×8 Canvas Atlas + 1 顆合併 BufferGeometry（1 DC）
 */
const CENTER_IDS_ORDERED: readonly CenterId[] = [
  'head',
  'ajna',
  'throat',
  'g',
  'ego',
  'solar',
  'spleen',
  'sacral',
  'root',
] as const;

const CENTER_NAME_EN_BATCHED: Record<CenterId, string> = {
  head: 'Head',
  ajna: 'Mind',
  throat: 'Throat',
  g: 'Self',
  ego: 'Heart',
  solar: 'Emotion',
  spleen: 'Spleen',
  sacral: 'Sacral',
  root: 'Root',
};

const CENTER_LABEL_ASPECT_BATCHED = 256 / 512;

function createCenterSideAtlasTexture(): THREE.CanvasTexture {
  const cellW = 512;
  const cellH = 256;
  const cols = 3;
  const rows = 3;
  const canvas = document.createElement('canvas');
  canvas.width = cellW * cols;
  canvas.height = cellH * rows;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontFamily = '"Georgia", "Times New Roman", "Noto Serif", serif';

    CENTER_IDS_ORDERED.forEach((cid, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const label = CENTER_NAME_EN_BATCHED[cid];
      const maxW = cellW * 0.92;
      let fontPx = 138;
      ctx.font = `700 ${fontPx}px ${fontFamily}`;
      const measured = Math.max(ctx.measureText(label).width, 1);
      if (measured > maxW) {
        fontPx = Math.max(40, Math.floor((fontPx * maxW) / measured));
        ctx.font = `700 ${fontPx}px ${fontFamily}`;
      }
      ctx.fillText(label, col * cellW + cellW * 0.5, row * cellH + cellH * 0.5 + 4);
    });
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createCenterTopGateAtlasTexture(): THREE.CanvasTexture {
  const cell = 128;
  const canvas = document.createElement('canvas');
  canvas.width = cell * 8;
  canvas.height = cell * 8;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    MANDALA_GATES.forEach((gate, i) => {
      const col = i % 8;
      const row = Math.floor(i / 8);
      const text = String(gate.gate);
      const fontPx = text.length >= 2 ? 78 : 88;
      ctx.font = `800 ${fontPx}px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif`;
      ctx.fillText(text, col * cell + cell * 0.5, row * cell + cell * 0.5 + 3);
    });
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function CenterBodyInstancedGroup({
  cid,
  geometry,
  color,
  positions,
  scale,
  yawRef,
}: {
  cid: CenterId;
  geometry: THREE.BufferGeometry;
  color: string;
  positions: Array<[number, number, number]>;
  scale: number;
  yawRef: React.MutableRefObject<number>;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const lastAppliedYawRef = useRef(Number.NaN);

  useEffect(() => {
    lastAppliedYawRef.current = Number.NaN;
  }, [positions, scale]);

  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh || positions.length === 0) return;
    const yaw = yawRef.current;
    if (Math.abs(yaw - lastAppliedYawRef.current) < 1e-4) return;
    lastAppliedYawRef.current = yaw;

    _qY.setFromAxisAngle(_axisY, yaw);
    _tmpScale.set(scale, scale, scale);
    for (let i = 0; i < positions.length; i++) {
      const p = positions[i];
      _tmpPos.set(p[0], p[1], p[2]);
      _tmpMat.compose(_tmpPos, _qY, _tmpScale);
      mesh.setMatrixAt(i, _tmpMat);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  if (positions.length === 0) return null;

  return (
    <instancedMesh
      ref={meshRef}
      name={`BatchedCenterBody_${cid}`}
      args={[geometry, undefined, positions.length]}
      frustumCulled={false}
    >
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.28} />
    </instancedMesh>
  );
}

/** 建立支援單一 uYaw uniform 繞各中心原點 aCenterPos 做 Y 軸同步旋轉的批次材質 */
function createYawFollowAtlasMaterial(
  map: THREE.CanvasTexture,
  yawUniform: { value: number },
  cacheKey: string
): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    alphaTest: 0.05,
    depthTest: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uYaw = yawUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aCenterPos;\nuniform float uYaw;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec2 _relXZ = transformed.xz - aCenterPos;
        float _c = cos(uYaw);
        float _s = sin(uYaw);
        transformed.x = aCenterPos.x + _relXZ.x * _c + _relXZ.y * _s;
        transformed.z = aCenterPos.y - _relXZ.x * _s + _relXZ.y * _c;`
      );
  };
  mat.customProgramCacheKey = () => cacheKey;
  return mat;
}

export function BatchedCenterMarkers3D({
  radius = RING_RADII.centerBlock,
  y,
  scale,
  labelScale,
  topGateShowMaxY,
  centerColorMap,
  centerGeometries,
}: {
  radius?: number;
  y: number;
  scale: number;
  labelScale: number;
  topGateShowMaxY: number;
  centerColorMap: Record<CenterId, string>;
  centerGeometries: Partial<Record<CenterId, BatchedCenterGeomMeta>>;
}) {
  const topGatesMeshRef = useRef<THREE.Mesh>(null);
  const yawRef = useRef(0);
  const yawUniformRef = useRef({ value: 0 });

  // 1. 9 種中心本體分組座標（旋轉由各 InstancedMesh 依 yawRef 同步更新）
  const groupedPositions = useMemo(() => {
    const byCenter: Record<CenterId, Array<[number, number, number]>> = {
      head: [],
      ajna: [],
      throat: [],
      g: [],
      ego: [],
      solar: [],
      spleen: [],
      sacral: [],
      root: [],
    };
    for (const gate of MANDALA_GATES) {
      const angle3D = gate.angleRad + MANDALA_3D_ANGLE_OFFSET;
      byCenter[gate.centerId].push([Math.cos(angle3D) * radius, y, Math.sin(angle3D) * radius]);
    }
    return byCenter;
  }, [radius, y]);

  // 2. 合併所有側面標籤成 1 顆 BufferGeometry（1 DC，含 aCenterPos 供 Shader 同步繞自身原點旋轉）
  const sideLabelsGeom = useMemo(() => {
    const positions: number[] = [];
    const centerPosAttr: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let vertOffset = 0;

    for (const gate of MANDALA_GATES) {
      const meta = centerGeometries[gate.centerId];
      if (!meta || meta.sideFaces.length === 0) continue;
      const cidIdx = CENTER_IDS_ORDERED.indexOf(gate.centerId);
      if (cidIdx < 0) continue;

      const col = cidIdx % 3;
      const row = Math.floor(cidIdx / 3);
      const u0 = col / 3;
      const u1 = (col + 1) / 3;
      const v1 = 1 - row / 3;
      const v0 = 1 - (row + 1) / 3;

      const angle3D = gate.angleRad + MANDALA_3D_ANGLE_OFFSET;
      const cx = Math.cos(angle3D) * radius;
      const cz = Math.sin(angle3D) * radius;

      for (const face of meta.sideFaces) {
        const targetW = face.width * labelScale;
        const maxWByHeight =
          (face.height * 0.96 * Math.max(1, labelScale)) / CENTER_LABEL_ASPECT_BATCHED;
        const planeW = Math.min(targetW, maxWByHeight) * scale;
        const planeH = planeW * CENTER_LABEL_ASPECT_BATCHED;
        const hw = planeW * 0.5;
        const hh = planeH * 0.5;

        const fx = cx + face.pos[0] * scale;
        const fy = y + face.pos[1] * scale;
        const fz = cz + face.pos[2] * scale;
        const cosR = Math.cos(face.rotY);
        const sinR = Math.sin(face.rotY);

        positions.push(
          fx - hw * cosR, fy - hh, fz + hw * sinR,
          fx + hw * cosR, fy - hh, fz - hw * sinR,
          fx + hw * cosR, fy + hh, fz - hw * sinR,
          fx - hw * cosR, fy + hh, fz + hw * sinR
        );
        centerPosAttr.push(cx, cz, cx, cz, cx, cz, cx, cz);
        uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
        indices.push(
          vertOffset,
          vertOffset + 1,
          vertOffset + 2,
          vertOffset,
          vertOffset + 2,
          vertOffset + 3
        );
        vertOffset += 4;
      }
    }

    if (positions.length === 0) return null;
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('aCenterPos', new THREE.Float32BufferAttribute(centerPosAttr, 2));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geom.setIndex(indices);
    geom.computeBoundingSphere();
    return geom;
  }, [radius, y, scale, labelScale, centerGeometries]);

  // 3. 合併 64 顆頂部閘門數字成 1 顆 BufferGeometry（1 DC，含 aCenterPos 供 Shader 同步旋轉）
  const topGatesGeom = useMemo(() => {
    const positions: number[] = [];
    const centerPosAttr: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let vertOffset = 0;

    MANDALA_GATES.forEach((gate, i) => {
      const meta = centerGeometries[gate.centerId];
      if (!meta) return;
      const dot = meta.topGates.find((d) => d.gateNum === gate.gate);
      if (!dot) return;

      const col = i % 8;
      const row = Math.floor(i / 8);
      const u0 = col / 8;
      const u1 = (col + 1) / 8;
      const v1 = 1 - row / 8;
      const v0 = 1 - (row + 1) / 8;

      const angle3D = gate.angleRad + MANDALA_3D_ANGLE_OFFSET;
      const centerX = Math.cos(angle3D) * radius;
      const centerZ = Math.sin(angle3D) * radius;
      const cx = centerX + dot.x * scale;
      const cy = y + (meta.topY + 0.028) * scale;
      const cz = centerZ + dot.z * scale;
      const h = 0.21 * scale;

      positions.push(
        cx - h, cy, cz + h,
        cx + h, cy, cz + h,
        cx + h, cy, cz - h,
        cx - h, cy, cz - h
      );
      centerPosAttr.push(centerX, centerZ, centerX, centerZ, centerX, centerZ, centerX, centerZ);
      uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
      indices.push(
        vertOffset,
        vertOffset + 1,
        vertOffset + 2,
        vertOffset,
        vertOffset + 2,
        vertOffset + 3
      );
      vertOffset += 4;
    });

    if (positions.length === 0) return null;
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('aCenterPos', new THREE.Float32BufferAttribute(centerPosAttr, 2));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geom.setIndex(indices);
    geom.computeBoundingSphere();
    return geom;
  }, [radius, y, scale, centerGeometries]);

  const sideAtlasTex = useMemo(() => createCenterSideAtlasTexture(), []);
  const topAtlasTex = useMemo(() => createCenterTopGateAtlasTexture(), []);
  const sideLabelMat = useMemo(
    () => createYawFollowAtlasMaterial(sideAtlasTex, yawUniformRef.current, 'batched-center-side-yaw-v1'),
    [sideAtlasTex]
  );
  const topGateMat = useMemo(
    () => createYawFollowAtlasMaterial(topAtlasTex, yawUniformRef.current, 'batched-center-top-yaw-v1'),
    [topAtlasTex]
  );

  useEffect(() => () => sideLabelsGeom?.dispose(), [sideLabelsGeom]);
  useEffect(() => () => topGatesGeom?.dispose(), [topGatesGeom]);
  useEffect(() => () => sideLabelMat.dispose(), [sideLabelMat]);
  useEffect(() => () => topGateMat.dispose(), [topGateMat]);
  useEffect(() => () => sideAtlasTex.dispose(), [sideAtlasTex]);
  useEffect(() => () => topAtlasTex.dispose(), [topAtlasTex]);

  useFrame(({ camera }) => {
    // 水平跟隨鏡頭視平面，正上方俯視（polar ≈ 0）時右向量仍水平穩定，絕不亂轉向
    const yaw = getSafeCameraHorizontalYaw(camera, yawRef.current);
    yawRef.current = yaw;
    yawUniformRef.current.value = yaw;

    const m = topGatesMeshRef.current;
    if (m) {
      m.visible = avatarState.position.y < topGateShowMaxY;
    }
  });

  return (
    <group name="BatchedCenterMarkers3D">
      {CENTER_IDS_ORDERED.map((cid) => {
        const meta = centerGeometries[cid];
        if (!meta) return null;
        return (
          <CenterBodyInstancedGroup
            key={cid}
            cid={cid}
            geometry={meta.geometry}
            color={centerColorMap[cid]}
            positions={groupedPositions[cid]}
            scale={scale}
            yawRef={yawRef}
          />
        );
      })}

      {sideLabelsGeom && (
        <mesh
          name="BatchedCenterSideLabels3D"
          geometry={sideLabelsGeom}
          material={sideLabelMat}
          renderOrder={10}
        />
      )}

      {topGatesGeom && (
        <mesh
          ref={topGatesMeshRef}
          name="BatchedCenterTopGates3D"
          geometry={topGatesGeom}
          material={topGateMat}
          visible={false}
          renderOrder={11}
        />
      )}
    </group>
  );
}
