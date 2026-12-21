/**
 * High-Performance WebGL Texture Atlas & Merged/Instanced Geometry Utilities (壹-11)
 *
 * Collapses ~1,286 individual draw calls in MandalaRing3D into < 30 draw calls:
 * - 8x8 Gate Number Atlas (1 DC for 64 gate numbers + 1 DC for 64 outer-center top gate numbers)
 * - 4x1 DNA Base Letter Atlas (1 DC for 192 DNA bases)
 * - 9x1 Center Name Atlas (1 DC for ~220 outer-center side labels)
 * - 5x4 Planet & Angle Glyph Atlas (1 DC for all active planet & angle symbols)
 * - Per-Ring Curved Arc Label Atlas (4 DC total for 4 quadrants + 16 godheads + 12 zodiac + 8 trigrams)
 */
import * as THREE from 'three';
import { CenterId, CENTERS } from '../data/mandalaData';
import { CelestialBodyKey, PLANET_ORDER_ALL, PLANET_SYMBOLS } from '../engine/hdCalculator';

const ANGLE_SUP_PARTS: Partial<Record<CelestialBodyKey, [string, string]>> = {
  ASC: ['A', 'SC'],
  DSC: ['D', 'SC'],
  MC: ['M', 'C'],
  IC: ['I', 'C'],
};

const ATLAS_CACHE = new Map<string, THREE.CanvasTexture>();

/**
 * Create a MeshBasicMaterial supporting per-instance UV atlas cell lookup (`aUvRect`: vec4(u0, v0, uScale, vScale)).
 * Allows an entire InstancedMesh of sprites/numbers/planets to render in 1 single Draw Call.
 */
export function createInstancedAtlasMaterial(
  map: THREE.CanvasTexture,
  options: {
    opacity?: number;
    useInstanceColor?: boolean;
    alphaTest?: number;
  } = {}
): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    opacity: options.opacity ?? 1,
    alphaTest: options.alphaTest ?? 0.04,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 aUvRect;`
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
#ifdef USE_MAP
  vMapUv = uv * aUvRect.zw + aUvRect.xy;
#endif`
      );
  };
  mat.customProgramCacheKey = () => 'instanced-atlas-uv-v1';
  return mat;
}

/**
 * 8×8 Gate Number Atlas (gates 1..64, white glyphs so instanceColor can tint by quadrant / theme).
 * Cell index = gateNum - 1 (col = idx % 8, row = Math.floor(idx / 8)).
 */
export function getGateNumberAtlasTexture(): THREE.CanvasTexture {
  const key = 'gate-number-atlas-8x8-white';
  const cached = ATLAS_CACHE.get(key);
  if (cached) return cached;

  const cell = 128;
  const cols = 8;
  const rows = 8;
  const canvas = document.createElement('canvas');
  canvas.width = cell * cols;
  canvas.height = cell * rows;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 72px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
    for (let g = 1; g <= 64; g++) {
      const idx = g - 1;
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      ctx.fillText(String(g), col * cell + cell / 2, row * cell + cell * 0.54);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  ATLAS_CACHE.set(key, tex);
  return tex;
}

export function getGateAtlasUvRect(gateNum: number): [number, number, number, number] {
  const idx = Math.max(0, Math.min(63, gateNum - 1));
  const col = idx % 8;
  const row = Math.floor(idx / 8);
  // CanvasTexture flipY = true -> row 0 is at top (v = 1 - 1/8 = 0.875)
  const scale = 1 / 8;
  return [col * scale, 1 - (row + 1) * scale, scale, scale];
}

/**
 * 4×1 DNA Base Letter Atlas ('A', 'C', 'G', 'U'), white glyphs tinted via vertex/instance color.
 */
const DNA_LETTERS = ['A', 'C', 'G', 'U'] as const;

export function getDnaBaseAtlasTexture(): THREE.CanvasTexture {
  const key = 'dna-base-atlas-4x1';
  const cached = ATLAS_CACHE.get(key);
  if (cached) return cached;

  const cell = 128;
  const canvas = document.createElement('canvas');
  canvas.width = cell * 4;
  canvas.height = cell;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 84px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
    DNA_LETTERS.forEach((ch, i) => {
      ctx.fillText(ch, i * cell + cell / 2, cell * 0.54);
    });
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  ATLAS_CACHE.set(key, tex);
  return tex;
}

export function getDnaBaseUvRect(ch: string): [number, number, number, number] {
  const idx = DNA_LETTERS.indexOf(ch.toUpperCase() as (typeof DNA_LETTERS)[number]);
  const safe = idx >= 0 ? idx : 0;
  return [safe * 0.25, 0, 0.25, 1];
}

/**
 * 9×1 Outer Center Side Label Atlas (for all 9 Human Design centers).
 */
export const CENTER_ID_LIST: CenterId[] = CENTERS.map((c) => c.id);

export function getCenterSideLabelAtlasTexture(): THREE.CanvasTexture {
  const key = 'center-side-label-atlas-9x1';
  const cached = ATLAS_CACHE.get(key);
  if (cached) return cached;

  const cellW = 256;
  const cellH = 96;
  const canvas = document.createElement('canvas');
  canvas.width = cellW;
  canvas.height = cellH * CENTERS.length;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 54px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
    CENTERS.forEach((c, idx) => {
      const cy = idx * cellH + cellH * 0.54;
      ctx.lineWidth = 10;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
      ctx.lineJoin = 'round';
      ctx.strokeText(c.name, cellW / 2, cy);
      ctx.fillStyle = '#0f172a';
      ctx.fillText(c.name, cellW / 2, cy);
    });
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  ATLAS_CACHE.set(key, tex);
  return tex;
}

export function getCenterSideLabelUvRect(centerId: CenterId): [number, number, number, number] {
  const idx = Math.max(0, CENTER_ID_LIST.indexOf(centerId));
  const vScale = 1 / CENTERS.length;
  return [0, 1 - (idx + 1) * vScale, 1, vScale];
}

/**
 * 5×4 Planet & Angle Glyph Atlas (all 19 CelestialBodyKey entries in white, tinted via instanceColor).
 */
export function getPlanetGlyphAtlasTexture(): THREE.CanvasTexture {
  const key = 'planet-glyph-atlas-5x4';
  const cached = ATLAS_CACHE.get(key);
  if (cached) return cached;

  const cell = 160;
  const cols = 5;
  const rows = 4;
  const canvas = document.createElement('canvas');
  canvas.width = cell * cols;
  canvas.height = cell * rows;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';

    PLANET_ORDER_ALL.forEach((body, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const ox = col * cell;
      const oy = row * cell;
      const angleParts = ANGLE_SUP_PARTS[body];
      if (angleParts) {
        const [mainChar, supText] = angleParts;
        const mainFont = '700 76px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
        const supFont = '700 44px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
        ctx.font = mainFont;
        const mainW = ctx.measureText(mainChar).width;
        ctx.font = supFont;
        const supW = ctx.measureText(supText).width;
        const totalW = mainW + supW + 2;
        const startX = ox + (cell - totalW) / 2;
        ctx.textAlign = 'left';
        ctx.font = mainFont;
        ctx.fillText(mainChar, startX, oy + cell * 0.56);
        ctx.font = supFont;
        ctx.fillText(supText, startX + mainW + 2, oy + cell * 0.42);
      } else {
        ctx.textAlign = 'center';
        ctx.font =
          '700 104px "Segoe UI Symbol", "Apple Symbols", "Noto Sans Symbols 2", "Noto Sans TC", "Microsoft JhengHei", sans-serif';
        ctx.fillText(PLANET_SYMBOLS[body], ox + cell / 2, oy + cell * 0.52);
      }
    });
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  ATLAS_CACHE.set(key, tex);
  return tex;
}

export function getPlanetAtlasUvRect(body: CelestialBodyKey): [number, number, number, number] {
  const idx = Math.max(0, PLANET_ORDER_ALL.indexOf(body));
  const col = idx % 5;
  const row = Math.floor(idx / 5);
  return [col / 5, 1 - (row + 1) / 4, 1 / 5, 1 / 4];
}

/**
 * Build a SINGLE merged BufferGeometry + SINGLE stacked CanvasTexture for all curved arc labels
 * belonging to one concentric ring (e.g., 4 quadrants, 16 godheads, 12 zodiacs, or 8 trigrams).
 * Reduces 40 draw calls down to 4 draw calls!
 */
export interface ArcLabelSpec {
  text: string;
  rIn: number;
  rOut: number;
  midAngle: number;
  spanAngle: number;
  fontFillRatio: number;
}

export function buildMergedArcRingLabels(
  specs: ArcLabelSpec[],
  color: string
): { geometry: THREE.BufferGeometry; texture: THREE.CanvasTexture } | null {
  if (specs.length === 0) return null;

  const rowH = 96;
  const rowW = 768;
  const canvas = document.createElement('canvas');
  canvas.width = rowW;
  canvas.height = rowH * specs.length;
  const ctx = canvas.getContext('2d');

  const positions: number[] = [];
  const uvs: number[] = [];
  const vStep = 1 / specs.length;

  specs.forEach((spec, idx) => {
    const rMid = (spec.rIn + spec.rOut) / 2;
    const bandH = Math.max(0.5, spec.rOut - spec.rIn);
    const arcLen = Math.max(1, rMid * spec.spanAngle);
    const segments = Math.max(12, Math.min(40, Math.round((spec.spanAngle / (Math.PI * 2)) * 128)));

    if (ctx) {
      const cy = idx * rowH + rowH * 0.53;
      const baseFontPx = Math.round(rowH * spec.fontFillRatio);
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${baseFontPx}px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", "Segoe UI Symbol", sans-serif`;
      const measured = ctx.measureText(spec.text).width;
      // Preserve aspect ratio between arcLen and bandH so text is never stretched
      const virtualW = Math.max(rowH, (arcLen / bandH) * rowH);
      const scaleX = rowW / virtualW;
      const maxAllowedW = virtualW * 0.92;
      const fitScale = measured > maxAllowedW ? maxAllowedW / measured : 1;

      ctx.save();
      ctx.translate(rowW / 2, cy);
      ctx.scale(scaleX * fitScale, fitScale);
      ctx.fillText(spec.text, 0, 0);
      ctx.restore();
    }

    const vTop = 1 - idx * vStep;
    const vBot = 1 - (idx + 1) * vStep;
    const aStart = spec.midAngle - spec.spanAngle / 2;
    const aEnd = spec.midAngle + spec.spanAngle / 2;

    for (let i = 0; i < segments; i++) {
      const u0 = i / segments;
      const u1 = (i + 1) / segments;
      const a0 = aStart + (aEnd - aStart) * u0;
      const a1 = aStart + (aEnd - aStart) * u1;

      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);

      const x0i = c0 * spec.rIn, z0i = s0 * spec.rIn;
      const x0o = c0 * spec.rOut, z0o = s0 * spec.rOut;
      const x1i = c1 * spec.rIn, z1i = s1 * spec.rIn;
      const x1o = c1 * spec.rOut, z1o = s1 * spec.rOut;

      positions.push(x0i, 0, z0i, x0o, 0, z0o, x1o, 0, z1o);
      uvs.push(u0, vBot, u0, vTop, u1, vTop);

      positions.push(x0i, 0, z0i, x1o, 0, z1o, x1i, 0, z1i);
      uvs.push(u0, vBot, u1, vTop, u1, vBot);
    }
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;

  return { geometry, texture };
}
