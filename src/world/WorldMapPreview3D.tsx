import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useWorldStore } from '../store/useWorldStore';
import { useSceneConfigStore } from '../store/useSceneConfigStore';

/** 曼陀羅實心底盤外半徑約 100m，置於地圖六點鐘方向（+Z）距地圖邊緣約 10 單位 */
export const MANDALA_OUTER_RADIUS = 100;
export const MANDALA_EDGE_MARGIN = 10;

export function getMandalaCenterZ(worldMapRadius: number): number {
  return worldMapRadius - MANDALA_EDGE_MARGIN - MANDALA_OUTER_RADIUS;
}

function createCirclePoints(cx: number, cz: number, radius: number, segments = 128): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(new THREE.Vector3(cx + Math.cos(a) * radius, 0, cz + Math.sin(a) * radius));
  }
  return pts;
}

function createFlatLabelTexture(title: string, subtitle: string, color: string): THREE.CanvasTexture {
  const w = 1024;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 92px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
    ctx.fillText(title, w / 2, h * 0.38);
    ctx.font = '600 54px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
    ctx.globalAlpha = 0.78;
    ctx.fillText(subtitle, w / 2, h * 0.76);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function GroundPreviewLabel({
  position,
  title,
  subtitle,
  color,
  width,
  opacity,
}: {
  position: [number, number, number];
  title: string;
  subtitle: string;
  color: string;
  width: number;
  opacity: number;
}) {
  const tex = useMemo(() => createFlatLabelTexture(title, subtitle, color), [title, subtitle, color]);
  useEffect(() => () => tex.dispose(), [tex]);

  return (
    <mesh
      position={position}
      rotation={[-Math.PI / 2, 0, 0]}
      userData={{ ignoreRuler: true }}
      renderOrder={2}
    >
      <planeGeometry args={[width, width * 0.25]} />
      <meshBasicMaterial
        map={tex}
        transparent
        opacity={opacity}
        depthWrite={false}
        side={THREE.DoubleSide}
        toneMapped={false}
      />
    </mesh>
  );
}

/**
 * 開放世界黃金尺度地面預覽線（依 人類設計宇宙整理.md L83-L86）：
 * - 楚門穹頂外圈：直徑 1.5–2.0 km（預設半徑 900m = Ø1.8 km）
 * - 中央自性廣場：直徑 250m（半徑 125m，中心為世界樹起點）
 * - 三大板塊（去魅／引導／賦能）：120° 三角分佈於半徑 550m 處，每塊直徑 380m（半徑 190m）
 */
export function WorldMapPreview3D() {
  const theme = useWorldStore((s) => s.theme);
  const config = useSceneConfigStore((s) => s.config);
  const showWorldMapPreview = useSceneConfigStore((s) => s.showWorldMapPreview);
  const isLight = theme === 'light';

  const mapR = config.worldMapRadius;
  const opacity = config.worldMapLineOpacity;
  const y = config.floorY + 0.015;

  const { outerGeom, plazaGeom, sectorsGeom, axesGeom, sectorCenters } = useMemo(() => {
    const outerPts = createCirclePoints(0, 0, mapR, 160);
    const outerG = new THREE.BufferGeometry().setFromPoints(outerPts);

    const plazaR = 125; // 直徑 250m
    const plazaPts = createCirclePoints(0, 0, plazaR, 96);
    const plazaG = new THREE.BufferGeometry().setFromPoints(plazaPts);

    // 三大板塊中心：120° 分佈（6 點鐘 +Z 為引導板塊、10 點鐘為去魅板塊、2 點鐘為賦能板塊）
    const sectorOrbitR = Math.round(mapR * (550 / 900));
    const sectorRadius = 190; // 直徑 380m（落在 300–450m 黃金區間）
    const sectorDefs: Array<{
      id: string;
      title: string;
      subtitle: string;
      angle: number;
      x: number;
      z: number;
    }> = [
      { id: 'guide', title: '引導板塊', subtitle: 'Ø380m · 終極曼陀羅', angle: Math.PI / 2, x: 0, z: 0 },
      { id: 'demystify', title: '去魅板塊', subtitle: 'Ø380m · 拆標籤與話術', angle: (-5 * Math.PI) / 6, x: 0, z: 0 },
      { id: 'empower', title: '賦能板塊', subtitle: 'Ø380m · 自性實踐', angle: -Math.PI / 6, x: 0, z: 0 },
    ].map((s) => ({
      ...s,
      x: Math.cos(s.angle) * sectorOrbitR,
      z: Math.sin(s.angle) * sectorOrbitR,
    }));

    // 以 LineSegments 一次繪製三個板塊外圈＋中央世界樹基座小圈
    const segPositions: number[] = [];
    const pushCircleSegments = (cx: number, cz: number, r: number, segs: number) => {
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        segPositions.push(
          cx + Math.cos(a0) * r, 0, cz + Math.sin(a0) * r,
          cx + Math.cos(a1) * r, 0, cz + Math.sin(a1) * r
        );
      }
    };
    for (const s of sectorDefs) {
      pushCircleSegments(s.x, s.z, sectorRadius, 72);
    }
    // 中央世界樹基座參考圓（R = 16m）
    pushCircleSegments(0, 0, 16, 36);

    const sectorsG = new THREE.BufferGeometry();
    sectorsG.setAttribute('position', new THREE.Float32BufferAttribute(segPositions, 3));

    // 軸線：3 條 120° 連接線＋中央十字準星
    const axisPositions: number[] = [
      -mapR, 0, 0, mapR, 0, 0,
      0, 0, -mapR, 0, 0, mapR,
    ];
    for (const s of sectorDefs) {
      axisPositions.push(
        Math.cos(s.angle) * plazaR, 0, Math.sin(s.angle) * plazaR,
        Math.cos(s.angle) * mapR, 0, Math.sin(s.angle) * mapR
      );
    }
    const axesG = new THREE.BufferGeometry();
    axesG.setAttribute('position', new THREE.Float32BufferAttribute(axisPositions, 3));

    return {
      outerGeom: outerG,
      plazaGeom: plazaG,
      sectorsGeom: sectorsG,
      axesGeom: axesG,
      sectorCenters: sectorDefs,
    };
  }, [mapR]);

  useEffect(() => {
    return () => {
      outerGeom.dispose();
      plazaGeom.dispose();
      sectorsGeom.dispose();
      axesGeom.dispose();
    };
  }, [outerGeom, plazaGeom, sectorsGeom, axesGeom]);

  if (!showWorldMapPreview || opacity <= 0.005) return null;

  const mainColor = isLight ? '#64748b' : '#475569';
  const accentColor = isLight ? '#d97706' : '#f59e0b';
  const sectorColor = isLight ? '#0284c7' : '#38bdf8';
  const labelColor = isLight ? '#334155' : '#cbd5e1';

  return (
    <group position={[0, y, 0]} name="開放世界地圖預覽線">
      {/* 楚門穹頂最外圈邊界 */}
      <lineLoop geometry={outerGeom} userData={{ ignoreRuler: true }}>
        <lineBasicMaterial color={mainColor} transparent opacity={opacity} />
      </lineLoop>

      {/* 中央自性廣場 Ø250m */}
      <lineLoop geometry={plazaGeom} userData={{ ignoreRuler: true }}>
        <lineBasicMaterial color={accentColor} transparent opacity={opacity} />
      </lineLoop>

      {/* 三大板塊圓圈＋世界樹基座 */}
      <lineSegments geometry={sectorsGeom} userData={{ ignoreRuler: true }}>
        <lineBasicMaterial color={sectorColor} transparent opacity={opacity * 0.85} />
      </lineSegments>

      {/* 方位與 120° 結構參考軸線 */}
      <lineSegments geometry={axesGeom} userData={{ ignoreRuler: true }}>
        <lineBasicMaterial color={mainColor} transparent opacity={opacity * 0.32} />
      </lineSegments>

      {/* 地面文字標註 */}
      <GroundPreviewLabel
        position={[0, 0.02, 0]}
        title="中央自性廣場"
        subtitle="Ø250m · 世界樹起點 (0, 0)"
        color={accentColor}
        width={175}
        opacity={opacity * 0.9}
      />

      <GroundPreviewLabel
        position={[0, 0.02, -mapR + 55]}
        title={`楚門穹頂邊界 Ø${((mapR * 2) / 1000).toFixed(2)}km`}
        subtitle={`半徑 ${mapR}m · 穹頂目標高 500–600m`}
        color={labelColor}
        width={260}
        opacity={opacity * 0.8}
      />

      {sectorCenters.map((s) => (
        <GroundPreviewLabel
          key={s.id}
          position={[s.x, 0.02, s.id === 'guide' ? s.z - 120 : s.z]}
          title={s.title}
          subtitle={s.subtitle}
          color={sectorColor}
          width={210}
          opacity={opacity * 0.85}
        />
      ))}
    </group>
  );
}
