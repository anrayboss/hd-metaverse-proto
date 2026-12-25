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
import { MANDALA_GATES, RING_RADII } from '../data/mandalaData';

const MANDALA_3D_ANGLE_OFFSET = 0;
const DOUBLE_ORB_CODON_RINGS = new Set(['旋風之環', '奇蹟之環', '啟迪者之環']);

const _camRight = new THREE.Vector3();
const _tmpMat = new THREE.Matrix4();
const _tmpPos = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3();
const _tmpEuler = new THREE.Euler();

function getCameraHorizontalTextZRot(camera: THREE.Camera): number {
  _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  const rx = _camRight.x;
  const rz = _camRight.z;
  if (rx * rx + rz * rz < 1e-8) return 0;
  return Math.atan2(-rz, rx);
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
 *    維持跟隨鏡頭水平旋轉不倒立、零萬向鎖。
 */
export function BatchedGateNumbers3D({
  radius = RING_RADII.gateNumber,
  y,
  size,
  isLight,
}: {
  radius?: number;
  y: number;
  size: number;
  isLight: boolean;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const lastRotRef = useRef(Number.NaN);

  const atlasTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 1024, 1024);
      const cell = 128;
      ctx.font =
        '700 72px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 10;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = isLight ? '#ffffff' : '#05070e';
      ctx.fillStyle = isLight ? '#0f172a' : '#e2e8f0';

      MANDALA_GATES.forEach((gate, i) => {
        const col = i % 8;
        const row = Math.floor(i / 8);
        const cx = col * cell + cell * 0.5;
        const cy = row * cell + cell * 0.5 + 3;
        const txt = String(gate.gate);
        ctx.strokeText(txt, cx, cy);
        ctx.fillText(txt, cx, cy);
      });
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  }, [isLight]);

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

  const positionsXZ = useMemo(
    () =>
      MANDALA_GATES.map((g) => {
        const a = g.angleRad + MANDALA_3D_ANGLE_OFFSET;
        return [Math.cos(a) * radius, Math.sin(a) * radius] as const;
      }),
    [radius]
  );

  // Force matrix refresh when radius, y, or size changes
  useEffect(() => {
    lastRotRef.current = Number.NaN;
  }, [radius, y, size]);

  useFrame(({ camera }) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const zRot = getCameraHorizontalTextZRot(camera);
    if (Math.abs(zRot - lastRotRef.current) < 1e-4) return;
    lastRotRef.current = zRot;

    const tileSize = size * 1.95;
    _tmpEuler.set(-Math.PI / 2, 0, zRot);
    _tmpQuat.setFromEuler(_tmpEuler);
    _tmpScale.set(tileSize, tileSize, 1);

    for (let i = 0; i < positionsXZ.length; i++) {
      _tmpPos.set(positionsXZ[i][0], y, positionsXZ[i][1]);
      _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale);
      mesh.setMatrixAt(i, _tmpMat);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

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
