/**
 * 01 市面人類圖 3D 水平地板排版（桌機橫向 / 手機直向自適應，僅 3 Draw Calls）
 *
 * - 全部採用市面版傳統術語（顯示者／生產者／顯示生產者／投射者／反映者、一分人／二分人、情緒型權威等）
 * - 主屬性表下方完整呈現截圖中的「四箭頭詳細資料」表（箭頭1 養、箭頭2 居、箭頭3 觀、箭頭4 念）
 * - 3D 人體圖上方四箭頭於 01 層級強制只顯示純箭頭（由 BodyGraph3D 連動）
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
  VariableArrow,
} from '../engine/hdCalculator';

/** 市面人類圖傳統術語對照表 */
const MARKET_TERM_MAP: Record<string, string> = {
  Manifestor: '顯示者',
  Generator: '生產者',
  'Manifesting Generator': '顯示生產者',
  Projector: '投射者',
  Reflector: '反映者',
  'No Definition': '無定義',
  'Single Definition': '一分人',
  'Split Definition': '二分人',
  'Triple Split Definition': '三分人',
  'Quadruple Split Definition': '四分人',
  'Emotional - Solar Plexus': '情緒型權威',
  Sacral: '薦骨型權威',
  Splenic: '直覺型權威',
  Ego: '意志力型權威',
  'Self Projected': '自我投射型權威',
  Mental: '環境型權威',
  Lunar: '月亮型權威',
  None: '無內在權威',
  'To Inform': '告知',
  'To Respond - Generator': '等待回應',
  'To Respond - Manifesting Generator': '等待回應並告知',
  'Wait for the Invitation': '等待被邀請',
  'Wait a Lunar Cycle': '等待一個月亮週期',
};

const MARKET_NOT_SELF_MAP: Record<string, string> = {
  Manifestor: '憤怒',
  Generator: '挫敗',
  'Manifesting Generator': '挫敗',
  Projector: '苦澀',
  Reflector: '失望',
};

function toMarketCrossName(crossZh: string): string {
  return crossZh
    .replace(/^個人主題之/, '右角度交叉之')
    .replace(/^固定主題之/, '並列交叉之')
    .replace(/^人際主題之/, '左角度交叉之');
}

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

    ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.96)' : 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = isLight ? '#cbd5e1' : '#334155';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(8, 8, w - 16, h - 16, 22);
    ctx.fill();
    ctx.stroke();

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
  variables: VariableArrow[];
  isLight: boolean;
}): THREE.CanvasTexture {
  const w = 1024;
  const h = 1220;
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

    ctx.fillStyle = bgCard;
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(12, 12, w - 24, h - 24, 18);
    ctx.fill();
    ctx.stroke();

    // 頂部標題
    ctx.fillStyle = textMain;
    ctx.font = '700 44px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(params.title, w / 2, 70);

    const x0 = 36;
    const tblW = w - 72;
    const col3W = tblW / 3;

    const drawHeaderRow = (y: number, rowH: number, labels: string[]) => {
      ctx.fillStyle = bgHeader;
      ctx.fillRect(x0, y, tblW, rowH);
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 2;
      ctx.strokeRect(x0, y, tblW, rowH);
      ctx.fillStyle = textMain;
      ctx.font = '700 29px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (labels.length === 1) {
        ctx.fillText(labels[0], x0 + tblW / 2, y + rowH / 2);
      } else {
        const cw = tblW / labels.length;
        labels.forEach((lbl, i) => {
          ctx.fillText(lbl, x0 + cw * i + cw / 2, y + rowH / 2);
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
      ctx.font = '600 28px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
      if (values.length === 1) {
        ctx.fillText(values[0], x0 + tblW / 2, y + rowH / 2, tblW - 36);
      } else {
        const cw = tblW / values.length;
        values.forEach((val, i) => {
          ctx.fillText(val, x0 + cw * i + cw / 2, y + rowH / 2, cw - 20);
        });
      }
    };

    // 主屬性表（市面版術語）
    drawHeaderRow(122, 68, ['類型', '人生角色', '定義']);
    drawValueRow(190, 96, [params.typeText, params.profileText, params.defText]);

    drawHeaderRow(286, 68, ['內在權威', '策略', '非自己主題']);
    drawValueRow(354, 96, [params.authText, params.strategyText, params.notSelfText]);

    drawHeaderRow(450, 68, ['輪迴交叉']);
    drawValueRow(518, 108, [params.crossText]);

    // 四箭頭詳細資料表（箭頭1 養、箭頭2 居、箭頭3 觀、箭頭4 念）
    const byPos = new Map(params.variables.map((v) => [v.position, v]));
    const arrowSpecs: Array<{ pos: VariableArrow['position']; label: string; code: string }> = [
      { pos: 'tl', label: '箭頭1', code: '養' },
      { pos: 'bl', label: '箭頭2', code: '居' },
      { pos: 'br', label: '箭頭3', code: '觀' },
      { pos: 'tr', label: '箭頭4', code: '念' },
    ];

    const vTop = 666;
    drawHeaderRow(vTop, 68, ['四箭頭詳細資料']);
    drawHeaderRow(vTop + 68, 66, ['箭頭位置', '代號', '顏色', '調性', '基準']);

    // 畫 5 欄垂直線＋4 列數值
    arrowSpecs.forEach((spec, i) => {
      const v = byPos.get(spec.pos);
      const ry = vTop + 134 + i * 94;
      drawValueRow(ry, 94, [
        spec.label,
        spec.code,
        v ? String(v.color) : '—',
        v ? String(v.tone) : '—',
        v ? String(v.base) : '—',
      ]);
    });

    // 補齊主表 3 欄細隔線（讓表頭與數值列看起來更像官方表格）
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 1.5;
    for (let c = 1; c < 3; c++) {
      const lx = x0 + col3W * c;
      ctx.beginPath();
      ctx.moveTo(lx, 122);
      ctx.lineTo(lx, 450);
      ctx.stroke();
    }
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
      typeText: MARKET_TERM_MAP[derived.Type] || derived.Type,
      profileText: derived.Profile.replace(/\s+/g, ''),
      defText: MARKET_TERM_MAP[derived.Definition] || derived.Definition,
      authText: MARKET_TERM_MAP[derived.Authority] || derived.Authority,
      strategyText: MARKET_TERM_MAP[derived.Strategy] || derived.Strategy,
      notSelfText: MARKET_NOT_SELF_MAP[derived.Type] || '—',
      crossText: toMarketCrossName(derived.CrossChinese),
      variables: derived.variables,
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

  const infoW = (isPortrait ? 31.0 : 27.5) * s;
  const infoH = infoW * (1220 / 1024);
  const infoPos: [number, number, number] = isPortrait
    ? [0, y, 31.5 * s]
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

      {/* 市面主屬性表格＋四箭頭詳細資料表（桌機在右側、手機在下方，壓在水平地板上） */}
      {infoTex && (
        <mesh position={infoPos} rotation={[-Math.PI / 2, 0, 0]} renderOrder={5}>
          <planeGeometry args={[infoW, infoH]} />
          <meshBasicMaterial map={infoTex} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}
