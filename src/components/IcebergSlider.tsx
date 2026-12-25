/**
 * 左側「人類設計冰山」縱向滾軸 ＋ 01 市面人類圖雙側星體表
 *
 * - 頂部（最淺）= 01 市面人類圖 → 底部（最深）= 07 終極曼陀羅
 * - 簡潔無邊框：小標「人類設計冰山」＋倒三角冰山輪廓＋可拖曳／點擊／滾輪控制球
 * - 控制球右側懸浮半透明圓角矩形標籤顯示當前冰山層級
 * - 停留於 01 市面人類圖時，於畫面左右兩側呈現仿官方跑圖雙側星體表（無四箭頭）
 */
import { useEffect, useRef, useState } from 'react';
import { ICEBERG_LEVELS, IcebergLevel, useViewStore } from '../store/useViewStore';
import { useChartsStore } from '../store/useChartsStore';
import { useStageStore } from '../store/useStageStore';
import {
  PLANET_LABELS_ZH,
  PLANET_ORDER_CORE,
  PLANET_SYMBOLS,
} from '../engine/hdCalculator';

const VISIBLE_LEVELS = ICEBERG_LEVELS.filter((m) => m.level >= 1);

export function IcebergSlider() {
  const displayMode = useViewStore((s) => s.displayMode);
  const icebergLevel = useViewStore((s) => s.icebergLevel);
  const setIcebergLevel = useViewStore((s) => s.setIcebergLevel);
  const stepIcebergLevel = useViewStore((s) => s.stepIcebergLevel);
  const viewMode = useViewStore((s) => s.viewMode);
  const interiorSpace = useStageStore((s) => s.interiorSpace);
  const chart = useChartsStore((s) => s.chart);

  const trackRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  // 支援直接在冰山滾軸上用滑鼠滾輪上下滑動
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    let lastAt = 0;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const now = performance.now();
      if (now - lastAt < 130) return;
      lastAt = now;
      // 往下滾（deltaY > 0）往深海潛入（層級 +1），往上滾浮出水面（層級 -1）
      stepIcebergLevel(e.deltaY > 0 ? 1 : -1);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [stepIcebergLevel]);

  if (displayMode !== 'universe-3d' || interiorSpace) return null;

  const activeLevel = Math.max(1, Math.min(7, icebergLevel)) as IcebergLevel;
  const activeMeta = VISIBLE_LEVELS.find((m) => m.level === activeLevel) ?? VISIBLE_LEVELS[0];
  const ratio = (activeLevel - 1) / (VISIBLE_LEVELS.length - 1); // 0 = top (01), 1 = bottom (07)

  const updateFromClientY = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const t = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    const idx = Math.round(t * (VISIBLE_LEVELS.length - 1));
    const target = VISIBLE_LEVELS[idx];
    if (target && target.level !== activeLevel) {
      setIcebergLevel(target.level);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    setDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    updateFromClientY(e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    e.stopPropagation();
    updateFromClientY(e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const showMarketTables = activeLevel === 1 && chart.design && chart.personality;
  const showDesign = viewMode === 0 || viewMode === 1;
  const showPersonality = viewMode === 1 || viewMode === 2;

  return (
    <>
      {/* 01 市面人類圖：左右雙側標準星體表格（無四箭頭），滑向 02 Zen HD 自動收起 */}
      {showMarketTables && (
        <>
          {showDesign && chart.design && (
            <div className="market-planet-table market-planet-table--left" aria-label="無意識星體表">
              <div className="market-planet-table__head market-planet-table__head--design">無意識</div>
              {PLANET_ORDER_CORE.map((body) => {
                const act = chart.design![body];
                if (!act) return null;
                return (
                  <div key={`m-d-${body}`} className="market-planet-table__row" title={PLANET_LABELS_ZH[body]}>
                    <span className="market-planet-table__sym">{PLANET_SYMBOLS[body]}</span>
                    <span className="market-planet-table__val">
                      {act.gate}.{act.line}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {showPersonality && chart.personality && (
            <div className="market-planet-table market-planet-table--right" aria-label="意識星體表">
              <div className="market-planet-table__head market-planet-table__head--personality">意識</div>
              {PLANET_ORDER_CORE.map((body) => {
                const act = chart.personality![body];
                if (!act) return null;
                return (
                  <div key={`m-p-${body}`} className="market-planet-table__row" title={PLANET_LABELS_ZH[body]}>
                    <span className="market-planet-table__sym">{PLANET_SYMBOLS[body]}</span>
                    <span className="market-planet-table__val">
                      {act.gate}.{act.line}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* 左側極簡「人類設計冰山」縱向滾軸 */}
      <div
        ref={wrapRef}
        className="iceberg-slider"
        role="slider"
        aria-label="人類設計冰山層級"
        aria-valuemin={1}
        aria-valuemax={7}
        aria-valuenow={activeLevel}
        aria-valuetext={`${activeMeta.code} ${activeMeta.label}`}
      >
        <div className="iceberg-slider__title">人類設計冰山</div>

        <div
          ref={trackRef}
          className={`iceberg-slider__track ${dragging ? 'iceberg-slider__track--dragging' : ''}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          {/* 倒三角冰山意象（無邊框，上淺下深） */}
          <svg
            className="iceberg-slider__triangle"
            viewBox="0 0 44 210"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="icebergGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="rgba(186, 230, 253, 0.65)" />
                <stop offset="22%" stopColor="rgba(56, 189, 248, 0.35)" />
                <stop offset="100%" stopColor="rgba(15, 23, 42, 0.55)" />
              </linearGradient>
            </defs>
            <polygon points="22,4 40,204 4,204" fill="url(#icebergGrad)" />
          </svg>

          {/* 7 個層級刻度微點 */}
          {VISIBLE_LEVELS.map((m, idx) => {
            const topPct = (idx / (VISIBLE_LEVELS.length - 1)) * 100;
            const passed = m.level <= activeLevel;
            return (
              <span
                key={m.level}
                className={`iceberg-slider__dot ${passed ? 'iceberg-slider__dot--active' : ''}`}
                style={{ top: `${topPct}%` }}
                title={`${m.code} ${m.label}：${m.summary}`}
              />
            );
          })}

          {/* 控制球＋右側懸浮半透明圓角矩形標籤 */}
          <div className="iceberg-slider__thumb-wrap" style={{ top: `${ratio * 100}%` }}>
            <div className="iceberg-slider__thumb" />
            <div className="iceberg-slider__pill">
              <span className="iceberg-slider__pill-code">{activeMeta.code}</span>
              <span>{activeMeta.label}</span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
