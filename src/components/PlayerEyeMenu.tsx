/**
 * 左上角元宇宙玩家「眼睛 👁️ icon」互斥選單
 *
 * - 與開發者服左上齒輪（🔧）按鈕互斥（由 useViewStore.activeTopLeftMenu 控制）
 * - 內部兩個資料夾互斥展開（開一個自動關另一個）：
 *   1. 📁 檢視與分層：視角切換、行星切換、四箭頭切換、立體中心環切換(checkbox)、人類設計冰山 01→08 滾軸（含 ☰ 漢堡拖曳改層次排序）
 *   2. 📁 前端調色盤：核心配色與九中心（名稱完全對齊中央人體圖中心房間名稱）＋一鍵重設
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildIcebergStepList,
  IcebergLevel,
  useViewStore,
  VariableDetailLevel,
} from '../store/useViewStore';
import { SceneConfig, useSceneConfigStore } from '../store/useSceneConfigStore';
import { PlanetToggles, ViewMode } from '../engine/hdCalculator';

type EyeFolder = 'view' | 'palette' | null;

const VIEW_MODES: Array<{ mode: ViewMode; label: string }> = [
  { mode: 0, label: '無意識' },
  { mode: 1, label: '本命圖' },
  { mode: 2, label: '意識' },
];

const PLANET_TOGGLE_ITEMS: Array<{ key: keyof PlanetToggles; label: string }> = [
  { key: 'nodes', label: '南北交' },
  { key: 'chiron', label: '凱龍' },
  { key: 'lilith', label: '莉莉絲' },
  { key: 'angles', label: '四大尖軸' },
];

const VARIABLE_LEVELS: Array<{ level: VariableDetailLevel; label: string }> = [
  { level: 0, label: '隱藏' },
  { level: 1, label: '純箭頭' },
  { level: 2, label: 'CT' },
  { level: 3, label: 'CTB' },
];

/** 九中心名稱完全對齊中央人體圖中心房間名稱（src/data/mandalaData.ts CENTERS） */
const QUICK_PALETTE_ITEMS: Array<{ key: keyof SceneConfig; label: string }> = [
  { key: 'colorDesign', label: '無意識紅' },
  { key: 'colorPersonality', label: '意識黑' },
  { key: 'colorBoth', label: '雙定義色' },
  { key: 'colorActiveGateBg', label: '定義閘門底' },
  { key: 'colorFloorLight', label: '淺色底盤' },
  { key: 'colorIceberg', label: '冰山滾軸色' },
  { key: 'colorChannelActive', label: '定義通道' },
  { key: 'colorChannelInactive', label: '未定義通道' },
  { key: 'colorCenterHead', label: '頭頂中心' },
  { key: 'colorCenterAjna', label: '心智中心' },
  { key: 'colorCenterThroat', label: '喉嚨中心' },
  { key: 'colorCenterG', label: '自性中心' },
  { key: 'colorCenterEgo', label: '心臟中心' },
  { key: 'colorCenterSpleen', label: '脾臟中心' },
  { key: 'colorCenterSacral', label: '薦骨中心' },
  { key: 'colorCenterSolar', label: '情緒中心' },
  { key: 'colorCenterRoot', label: '根中心' },
];

/** 內嵌於眼睛選單內的「人類設計冰山」01→10 倒三角滾軸＋編輯排序（👁️ 顯示切換 + ☰ 漢堡拖曳） */
function EmbeddedIcebergSlider() {
  const icebergLevel = useViewStore((s) => s.icebergLevel);
  const mandalaLayerOrder = useViewStore((s) => s.mandalaLayerOrder);
  const hiddenMandalaLayers = useViewStore((s) => s.hiddenMandalaLayers);
  const setIcebergLevel = useViewStore((s) => s.setIcebergLevel);
  const stepIcebergLevel = useViewStore((s) => s.stepIcebergLevel);
  const reorderMandalaLayers = useViewStore((s) => s.reorderMandalaLayers);
  const toggleMandalaLayerVisibility = useViewStore((s) => s.toggleMandalaLayerVisibility);
  const resetIcebergDefaults = useViewStore((s) => s.resetIcebergDefaults);
  const colorIceberg = useSceneConfigStore((s) => s.config.colorIceberg);

  const steps = useMemo(() => buildIcebergStepList(mandalaLayerOrder), [mandalaLayerOrder]);
  const trackRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [draggingTrack, setDraggingTrack] = useState(false);
  const [draggingOrderIdx, setDraggingOrderIdx] = useState<number | null>(null);
  const [isEditingLayers, setIsEditingLayers] = useState(false);
  const dragOrderIdxRef = useRef<number | null>(null);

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
      stepIcebergLevel(e.deltaY > 0 ? 1 : -1);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [stepIcebergLevel]);

  const activeLevel = Math.max(1, Math.min(11, icebergLevel)) as IcebergLevel;
  const activeMeta = steps.find((m) => m.level === activeLevel) ?? steps[0];
  const ratio = (activeLevel - 1) / (steps.length - 1);

  const updateFromClientY = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const t = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    const idx = Math.round(t * (steps.length - 1));
    const target = steps[idx];
    if (target && target.level !== activeLevel) {
      setIcebergLevel(target.level);
    }
  };

  // ☰ 漢堡拖曳排序（僅對 03～08 曼陀羅層生效，即時由內向外重排 3D 環）
  const handleHamburgerDown = (e: React.PointerEvent<HTMLSpanElement>, orderIdx: number) => {
    e.stopPropagation();
    e.preventDefault();
    dragOrderIdxRef.current = orderIdx;
    setDraggingOrderIdx(orderIdx);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleHamburgerMove = (e: React.PointerEvent<HTMLSpanElement>) => {
    const curOrderIdx = dragOrderIdxRef.current;
    if (curOrderIdx === null) return;
    e.stopPropagation();
    const y = e.clientY;
    // 掃描 03..08 對應列（row index = orderIdx + 2）
    for (let oi = 0; oi < mandalaLayerOrder.length; oi++) {
      const rowEl = rowRefs.current[oi + 2];
      if (!rowEl) continue;
      const rect = rowEl.getBoundingClientRect();
      if (y >= rect.top && y <= rect.bottom && oi !== curOrderIdx) {
        reorderMandalaLayers(curOrderIdx, oi);
        dragOrderIdxRef.current = oi;
        setDraggingOrderIdx(oi);
        break;
      }
    }
  };

  const handleHamburgerUp = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (dragOrderIdxRef.current === null) return;
    dragOrderIdxRef.current = null;
    setDraggingOrderIdx(null);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  return (
    <div ref={wrapRef} className="eye-iceberg-box">
      <div className="eye-section__label">
        <span>人類設計冰山</span>
        <b>
          {activeMeta.code} {activeMeta.shortLabel}
        </b>
      </div>
      <div className="eye-iceberg-row">
        <div
          ref={trackRef}
          className={`iceberg-slider__track iceberg-slider__track--compact ${
            draggingTrack ? 'iceberg-slider__track--dragging' : ''
          }`}
          role="slider"
          aria-label="人類設計冰山層級"
          aria-valuemin={1}
          aria-valuemax={11}
          aria-valuenow={activeLevel}
          aria-valuetext={`${activeMeta.code} ${activeMeta.label}`}
          onPointerDown={(e) => {
            e.stopPropagation();
            setDraggingTrack(true);
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            updateFromClientY(e.clientY);
          }}
          onPointerMove={(e) => {
            if (!draggingTrack) return;
            e.stopPropagation();
            updateFromClientY(e.clientY);
          }}
          onPointerUp={(e) => {
            if (!draggingTrack) return;
            setDraggingTrack(false);
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // ignore
            }
          }}
          onPointerCancel={() => setDraggingTrack(false)}
        >
          <svg
            className="iceberg-slider__triangle"
            viewBox="0 0 44 204"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <polygon points="22,4 40,200 4,200" fill={colorIceberg} fillOpacity={0.78} />
          </svg>

          {steps.map((m, idx) => {
            const topPct = (idx / (steps.length - 1)) * 100;
            const isActiveDot = m.level <= activeLevel;
            return (
              <span
                key={m.code}
                className={`iceberg-slider__dot ${isActiveDot ? 'iceberg-slider__dot--active' : ''}`}
                style={{
                  top: `${topPct}%`,
                  ...(isActiveDot ? { backgroundColor: colorIceberg } : {}),
                }}
              />
            );
          })}

          <div className="iceberg-slider__thumb-wrap" style={{ top: `${ratio * 100}%` }}>
            <div className="iceberg-slider__thumb" style={{ borderColor: colorIceberg }} />
          </div>
        </div>

        {/* 右側層級刻度文字框（編輯模式才於 03～10 顯示 👁️ 獨立顯隱與 ☰ 漢堡拖曳把手；01、02 不顯示） */}
        <div className="eye-iceberg-ticks">
          {steps.map((m, rowIdx) => {
            const orderIdx = rowIdx >= 2 ? rowIdx - 2 : -1;
            const isDraggingThis = orderIdx >= 0 && draggingOrderIdx === orderIdx;
            const isHidden = Boolean(m.layerKey && hiddenMandalaLayers.includes(m.layerKey));
            return (
              <div
                key={m.layerKey ?? m.code}
                ref={(el) => {
                  rowRefs.current[rowIdx] = el;
                }}
                className={`eye-iceberg-tick ${m.level === activeLevel ? 'eye-iceberg-tick--active' : ''} ${
                  isDraggingThis ? 'eye-iceberg-tick--dragging' : ''
                } ${isHidden ? 'eye-iceberg-tick--hidden' : ''}`}
                onClick={() => setIcebergLevel(m.level)}
              >
                <span className="eye-iceberg-tick__code">{m.code}</span>
                <span className="eye-iceberg-tick__label">{m.label}</span>
                {isEditingLayers && orderIdx >= 0 && m.layerKey && (
                  <span className="eye-iceberg-tick__tools">
                    <button
                      type="button"
                      className={`eye-iceberg-tick__eye ${isHidden ? 'eye-iceberg-tick__eye--off' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleMandalaLayerVisibility(m.layerKey!);
                      }}
                      aria-label={isHidden ? `顯示${m.label}` : `隱藏${m.label}`}
                    >
                      {isHidden ? '🙈' : '👁️'}
                    </button>
                    <span
                      className="eye-iceberg-tick__grip"
                      onPointerDown={(e) => handleHamburgerDown(e, orderIdx)}
                      onPointerMove={handleHamburgerMove}
                      onPointerUp={handleHamburgerUp}
                      onPointerCancel={handleHamburgerUp}
                      onClick={(e) => e.stopPropagation()}
                    >
                      ☰
                    </span>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 冰山底部操作列：恢復預設 ／ 編輯排序（ZygoteBody 風格） */}
      <div className="eye-iceberg-actions">
        <button
          type="button"
          className="eye-iceberg-action-btn"
          onClick={() => {
            resetIcebergDefaults();
            setIsEditingLayers(false);
          }}
        >
          ↩️ 恢復預設
        </button>
        <button
          type="button"
          className={`eye-iceberg-action-btn ${isEditingLayers ? 'eye-iceberg-action-btn--active' : ''}`}
          onClick={() => setIsEditingLayers((v) => !v)}
        >
          {isEditingLayers ? '✓ 完成編輯' : '✏️ 編輯排序'}
        </button>
      </div>
    </div>
  );
}

export function PlayerEyeMenu() {
  const open = useViewStore((s) => s.activeTopLeftMenu === 'eye');
  const toggleTopLeftMenu = useViewStore((s) => s.toggleTopLeftMenu);
  const [activeFolder, setActiveFolder] = useState<EyeFolder>('view');

  const viewMode = useViewStore((s) => s.viewMode);
  const setViewMode = useViewStore((s) => s.setViewMode);
  const planetToggles = useViewStore((s) => s.planetToggles);
  const togglePlanet = useViewStore((s) => s.togglePlanet);
  const variableDetailLevel = useViewStore((s) => s.variableDetailLevel);
  const setVariableDetailLevel = useViewStore((s) => s.setVariableDetailLevel);

  const config = useSceneConfigStore((s) => s.config);
  const setConfig = useSceneConfigStore((s) => s.setConfig);
  const resetPalette = useSceneConfigStore((s) => s.resetPalette);

  const toggleFolder = (folder: 'view' | 'palette') => {
    setActiveFolder((prev) => (prev === folder ? null : folder));
  };

  return (
    <div className="player-eye-menu">
      <button
        type="button"
        className={`player-icon-btn ${open ? 'player-icon-btn--active' : ''}`}
        onClick={() => toggleTopLeftMenu('eye')}
        aria-label="檢視與視覺控制"
        aria-expanded={open}
      >
        👁️
      </button>

      {open && (
        <div className="player-eye-panel" onClick={(e) => e.stopPropagation()}>
          {/* 📁 1. 檢視與分層控制（互斥展開） */}
          <div className="eye-folder">
            <button
              type="button"
              className={`eye-folder__head ${activeFolder === 'view' ? 'eye-folder__head--open' : ''}`}
              onClick={() => toggleFolder('view')}
            >
              <span>📁 檢視與分層</span>
              <span>{activeFolder === 'view' ? '▾' : '▸'}</span>
            </button>

            {activeFolder === 'view' && (
              <div className="eye-folder__body">
                {/* 視角切換 */}
                <div className="eye-section">
                  <div className="eye-section__label">視角切換</div>
                  <div className="eye-btn-row">
                    {VIEW_MODES.map((vm) => (
                      <button
                        key={vm.mode}
                        type="button"
                        className={`eye-chip ${viewMode === vm.mode ? 'eye-chip--active' : ''}`}
                        onClick={() => setViewMode(vm.mode)}
                      >
                        {vm.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 行星切換 */}
                <div className="eye-section">
                  <div className="eye-section__label">行星切換</div>
                  <div className="eye-btn-row eye-btn-row--wrap">
                    {PLANET_TOGGLE_ITEMS.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        className={`eye-chip ${planetToggles[item.key] ? 'eye-chip--active' : ''}`}
                        onClick={() => togglePlanet(item.key)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 四箭頭切換 */}
                <div className="eye-section">
                  <div className="eye-section__label">四箭頭顯示</div>
                  <div className="eye-btn-row">
                    {VARIABLE_LEVELS.map((v) => (
                      <button
                        key={v.level}
                        type="button"
                        className={`eye-chip ${variableDetailLevel === v.level ? 'eye-chip--active' : ''}`}
                        onClick={() => setVariableDetailLevel(v.level)}
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 人類設計冰山 01→10 縱向滾軸＋☰ 漢堡拖曳排序 */}
                <EmbeddedIcebergSlider />
              </div>
            )}
          </div>

          {/* 📁 2. 前端調色盤（互斥展開） */}
          <div className="eye-folder">
            <button
              type="button"
              className={`eye-folder__head ${activeFolder === 'palette' ? 'eye-folder__head--open' : ''}`}
              onClick={() => toggleFolder('palette')}
            >
              <span>📁 前端調色盤</span>
              <span>{activeFolder === 'palette' ? '▾' : '▸'}</span>
            </button>

            {activeFolder === 'palette' && (
              <div className="eye-folder__body">
                <div className="eye-palette-grid">
                  {QUICK_PALETTE_ITEMS.map((item) => {
                    const val = String(config[item.key] ?? '#ffffff');
                    return (
                      <label key={item.key} className="eye-color-item">
                        <input
                          type="color"
                          value={val}
                          onChange={(e) =>
                            setConfig({ [item.key]: e.target.value } as Partial<SceneConfig>)
                          }
                        />
                        <span>{item.label}</span>
                      </label>
                    );
                  })}
                </div>
                <button type="button" className="eye-reset-btn" onClick={resetPalette}>
                  ↩️ 重設預設配色
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
