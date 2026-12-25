/**
 * 01 市面人類圖 3D 水平地板排版（桌機橫向 / 手機直向自適應，僅 3 Draw Calls）
 *
 * - 桌機版（width >= height）：[Design 左欄] | [中央 3D 人體圖] | [Personality 右欄] | [主屬性表]
 * - 手機版（width < height）：上方 [Design | 中央 3D 人體圖 | Personality]，下方 [主屬性表]
 * - 全部以高解析 CanvasTexture 壓貼在水平地板上（無四箭頭、零 DOM 裸露），滑向 02 Zen HD 即自動收起
 */
import { useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useChartsStore } from '../store/useChartsStore';
import { useViewStore } from '../store/useViewStore';
import { useDisplayDerived } from '../store/chartSelectors';
import { useSceneConfigStore } from '../store/useSceneConfigStore';
import {
  PLANET_ORDER_CORE,
  PLANET_SYMBOLS,
  PlanetaryActivation,
  TERM_MAP,
} from '../engine/hdCalculator';

const NOT_SELF_BY_TYPE: Record<string, string> = {
  Manifestor: '憤怒',
  Generator: '挫敗',
  'Manifesting Generator': '挫敗',
  Projector: '苦澀',
  Reflector: '失望',
};

function getFixingMark(state: PlanetaryActivation['fixingState']): string {
  if (state === 'Exalted') return '▲';
  if (state === 'Detriment') return '▼';
  if (state === 'Both') return '★';
  return '';
}

function buildPlanetColumnTexture(
  side: 'design' | 'personality',
  data: Record<string, PlanetaryActivation>,
  accentColor: string,
  isLight: boolean
): THREE.CanvasTexture {
  const w = 320;
  const h = 1120;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);

    // 卡片底色與細外框
    ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.96)' : 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = isLight ? '#cbd5e1' : '#334155';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(8, 8, w - 16, h - 16, 22);
    ctx.fill();
    ctx.stroke();

    // 頂部標頭色條（Design / Personality）
    const grad = ctx.createLinearGradient(0, 8, 0, 82);
    if (side === 'design') {
      grad.addColorStop(0, isLight ? '#fee2e2' : '#7f1d1d');
      grad.addColorStop(1, isLight ? '#fecaca' : '#450a0a');
    } else {
      grad.addColorStop(0, isLight ? '#e2e8f0' : '#334155');
      grad.addColorStop(1, isLight ? '#cbd5e1' : '#1e293b');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(10, 10, w - 20, 74, [20, 20, 4, 4]);
    ctx.fill();

    ctx.fillStyle = side === 'design' ? (isLight ? '#b91c1c' : '#fecaca') : isLight ? '#0f172a' : '#f8fafc';
    ctx.font = '800 30px "Segoe UI", "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(side === 'design' ? 'Design' : 'Personality', w / 2, 48);

    // 13 顆核心星體列
    const startY = 122;
    const rowH = 74;
    PLANET_ORDER_CORE.forEach((body, idx) => {
      const act = data[body];
      if (!act) return;
      const cy = startY + idx * rowH;
      const fix = getFixingMark(act.fixingState);
      const valText = `${act.gate}.${act.line}`;
      const sym = PLANET_SYMBOLS[body];

      ctx.textBaseline = 'middle';
      if (side === 'design') {
        // 左欄 Design：符號在左、數字在中、▲▼在右
        ctx.fillStyle = '#c27824';
        ctx.font = '700 42px "Segoe UI Symbol", "Noto Sans Symbols 2", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(sym, 66, cy);

        ctx.fillStyle = accentColor;
        ctx.font = '800 36px ui-monospace, Menlo, Consolas, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(valText, 122, cy);

        if (fix) {
          ctx.fillStyle = accentColor;
          ctx.font = '700 24px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(fix, 268, cy);
        }
      } else {
        // 右欄 Personality：▲▼在左、數字在中、符號在右
        if (fix) {
          ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
          ctx.font = '700 24px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(fix, 50, cy);
        }

        ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
        ctx.font = '800 36px ui-monospace, Menlo, Consolas, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(valText, 198, cy);

        ctx.fillStyle = '#c27824';
        ctx.font = '700 42px "Segoe UI Symbol", "Noto Sans Symbols 2", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(sym, 254, cy);
      }
    });
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function buildInfoTableTexture(params: {
  title: string;
  typeText: string;
  profileText: string;
  defText: string;
  authText: string;
  strategyText: string;
  notSelfText: string;
  crossText: string;
  isLight: boolean;
}): THREE.CanvasTexture {
  const w = 1024;
  const h = 760;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const bgCard = params.isLight ? '#ffffff' : '#0f172a';
    const bgHeader = params.isLight ? '#f1f5f9' : '#1e293b';
    const borderCol = params.isLight ? '#e2e8f0' : '#334155';
    const textMain = params.isLight ? '#0f172a' : '#f8fafc';
    const textSub = params.isLight ? '#334155' : '#cbd5e1';

    ctx.clearRect(0, 0, w, h);

    // 卡片底
    ctx.fillStyle = bgCard;
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(12, 12, w - 24, h - 24, 18);
    ctx.fill();
    ctx.stroke();

    // 頂部標題
    ctx.fillStyle = textMain;
    ctx.font = '700 46px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(params.title, w / 2, 74);

    const x0 = 36;
    const tblW = w - 72;
    const colW = tblW / 3;

    const drawHeaderRow = (y: number, rowH: number, labels: string[]) => {
      ctx.fillStyle = bgHeader;
      ctx.fillRect(x0, y, tblW, rowH);
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 2;
      ctx.strokeRect(x0, y, tblW, rowH);
      ctx.fillStyle = textMain;
      ctx.font = '700 30px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (labels.length === 1) {
        ctx.fillText(labels[0], x0 + tblW / 2, y + rowH / 2);
      } else {
        labels.forEach((lbl, i) => {
          ctx.fillText(lbl, x0 + colW * i + colW / 2, y + rowH / 2);
        });
      }
    };

    const drawValueRow = (y: number, rowH: number, values: string[]) => {
      ctx.fillStyle = bgCard;
      ctx.fillRect(x0, y, tblW, rowH);
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 2;
      ctx.strokeRect(x0, y, tblW, rowH);
      ctx.fillStyle = textSub;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (values.length === 1) {
        ctx.font = '600 30px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
        ctx.fillText(values[0], x0 + tblW / 2, y + rowH / 2, tblW - 36);
      } else {
        values.forEach((val, i) => {
          ctx.font = '600 30px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
          ctx.fillText(val, x0 + colW * i + colW / 2, y + rowH / 2, colW - 24);
        });
      }
    };

    // Row 1: 類型 / 人生角色 / 定義
    drawHeaderRow(130, 76, ['類型', '人生角色', '定義']);
    drawValueRow(206, 108, [params.typeText, params.profileText, params.defText]);

    // Row 2: 內在權威 / 策略 / 非自己主題
    drawHeaderRow(314, 76, ['內在權威', '策略', '非自己主題']);
    drawValueRow(390, 108, [params.authText, params.strategyText, params.notSelfText]);

    // Row 3: 輪迴交叉
    drawHeaderRow(498, 76, ['輪迴交叉']);
    drawValueRow(574, 128, [params.crossText]);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export function MarketFloorLayout3D() {
  const icebergLevel = useViewStore((s) => s.icebergLevel);
  const viewMode = useViewStore((s) => s.viewMode);
  const theme = useViewStore((s) => s.theme);
  const chart = useChartsStore((s) => s.chart);
  const { derived } = useDisplayDerived();
  const config = useSceneConfigStore((s) => s.config);
  const { size } = useThree();

  const isPortrait = size.width < size.height;
  const isLight = theme === 'light';
  const active = icebergLevel === 1 && Boolean(chart.design && chart.personality && derived);

  const designTex = useMemo(() => {
    if (!active || !chart.design) return null;
    return buildPlanetColumnTexture('design', chart.design, config.colorDesign, isLight);
  }, [active, chart.design, config.colorDesign, isLight]);

  const personalityTex = useMemo(() => {
    if (!active || !chart.personality) return null;
    return buildPlanetColumnTexture('personality', chart.personality, config.colorPersonality, isLight);
  }, [active, chart.personality, config.colorPersonality, isLight]);

  const infoTex = useMemo(() => {
    if (!active || !derived) return null;
    return buildInfoTableTexture({
      title: chart.name === '當下流日' ? '當下流日' : `${chart.name}的人類圖`,
      typeText: TERM_MAP[derived.Type] || derived.Type,
      profileText: derived.Profile,
      defText: TERM_MAP[derived.Definition] || derived.Definition,
      authText: TERM_MAP[derived.Authority] || derived.Authority,
      strategyText: TERM_MAP[derived.Strategy] || derived.Strategy,
      notSelfText: NOT_SELF_BY_TYPE[derived.Type] || '—',
      crossText: derived.CrossChinese,
      isLight,
    });
  }, [active, derived, chart.name, isLight]);

  useEffect(() => {
    return () => {
      designTex?.dispose();
      personalityTex?.dispose();
      infoTex?.dispose();
    };
  }, [designTex, personalityTex, infoTex]);

  if (!active) return null;

  const s = config.marketTableScale;
  const y = config.floorY + config.marketTableY;
  const colW = 7.4 * s;
  const colH = colW * (1120 / 320); // ~25.9 * s
  const offsetX = config.marketTableOffsetX * s;

  const infoW = (isPortrait ? 31.0 : 28.0) * s;
  const infoH = infoW * (760 / 1024);
  const infoPos: [number, number, number] = isPortrait
    ? [0, y, 25.5 * s]
    : [offsetX + colW * 0.5 + infoW * 0.5 + 2.4 * s, y, 0];

  const showDesign = viewMode === 0 || viewMode === 1;
  const showPersonality = viewMode === 1 || viewMode === 2;

  return (
    <group name="MarketFloorLayout3D">
      {/* 左側 Design 星體表（壓在水平地板上） */}
      {showDesign && designTex && (
        <mesh position={[-offsetX, y, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={5}>
          <planeGeometry args={[colW, colH]} />
          <meshBasicMaterial map={designTex} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      )}

      {/* 右側 Personality 星體表（壓在水平地板上） */}
      {showPersonality && personalityTex && (
        <mesh position={[offsetX, y, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={5}>
          <planeGeometry args={[colW, colH]} />
          <meshBasicMaterial map={personalityTex} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      )}

      {/* 市面主屬性表格（桌機在右側、手機在下方，壓在水平地板上，無四箭頭） */}
      {infoTex && (
        <mesh position={infoPos} rotation={[-Math.PI / 2, 0, 0]} renderOrder={5}>
          <planeGeometry args={[infoW, infoH]} />
          <meshBasicMaterial map={infoTex} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}
