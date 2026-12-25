import { useEffect, useRef, useState } from 'react';
import { useWorldStore } from '../store/useWorldStore';
import { useViewStore } from '../store/useViewStore';
import { useStageStore } from '../store/useStageStore';
import {
  devPerfMetrics,
  DevPerfSnapshot,
  getR3fPerfEnabled,
  getR3fPerfPos,
  IS_DEV_SERVER,
  PanelPos,
  resetR3fPerfPos,
  setR3fPerfEnabled,
  setR3fPerfPos,
  subscribeR3fPerf,
  subscribeR3fPerfPos,
} from '../utils/appMode';

const HUD_POS_STORAGE_KEY = 'hd_dev_perf_hud_pos_v1';

function loadSavedHudPos(): PanelPos | null {
  try {
    const raw = window.localStorage.getItem(HUD_POS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PanelPos>;
    if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
      return { x: parsed.x, y: parsed.y };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function saveHudPos(pos: PanelPos | null): void {
  try {
    if (!pos) {
      window.localStorage.removeItem(HUD_POS_STORAGE_KEY);
    } else {
      window.localStorage.setItem(HUD_POS_STORAGE_KEY, JSON.stringify(pos));
    }
  } catch {
    // ignore storage errors
  }
}

function clampPos(x: number, y: number, width: number, height: number, minTop = 8): PanelPos {
  const pad = 8;
  const maxX = Math.max(pad, window.innerWidth - width - pad);
  const maxY = Math.max(minTop, window.innerHeight - height - pad);
  return {
    x: Math.min(maxX, Math.max(pad, x)),
    y: Math.min(maxY, Math.max(minTop, y)),
  };
}

function formatTriangles(tris: number): string {
  if (tris >= 1_000_000) return `${(tris / 1_000_000).toFixed(2)}M`;
  if (tris >= 1_000) return `${(tris / 1_000).toFixed(1)}k`;
  return String(tris);
}

const R3F_LEGEND_ITEMS: Array<{ label: string; tip: string }> = [
  { label: 'GPU', tip: 'GPU 單幀渲染耗時（ms）：越低越順，理想 < 10ms（60 FPS 總預算 16.6ms）' },
  { label: 'CPU', tip: 'CPU 主執行緒單幀耗時（ms）：含 React、物理碰撞與 JS 計算' },
  { label: 'Calls', tip: 'Draw Calls（繪製呼叫次數）：每幀送給 GPU 的指令數，目標壓至 < 100' },
  { label: 'Geom', tip: 'Geometries（常駐幾何體數）：若只增不減代表有幾何體忘記 dispose' },
  { label: 'Tex', tip: 'Textures（常駐貼圖數）：包含圖片與 CanvasTexture，過多會吃爆手機顯存' },
];

/**
 * 開發者常駐效能與定位監控方框（寬:高 ≈ 4:3，僅於開發者 server 顯示）
 * - 第一列：FPS / DC / Tris / FoV（含縮放%）
 * - 第二列：Cam 鏡頭世界座標 (X / Y / Z) 與水平面夾角 (∠°)
 * - 第三列：Pos 金探子世界座標 (X / Y / Z)
 * - 按住空白處即可直接拖曳移動並記憶於 localStorage；點左上角 DEV 按鈕摺疊收合（右鍵重設位置）
 * - 開啟 r3f-perf 時同步附掛可拖曳標頭列與白話數值圖例
 */
export function DevPerfHud() {
  const displayMode = useWorldStore((s) => s.displayMode);
  const icebergLevel = useViewStore((s) => s.icebergLevel);
  const activeCameraZoneId = useStageStore((s) => s.activeCameraZoneId);
  const [snap, setSnap] = useState<DevPerfSnapshot>(() => ({ ...devPerfMetrics }));
  const [r3fPerfOn, setR3fPerfOn] = useState(getR3fPerfEnabled);
  const [pos, setPos] = useState<PanelPos | null>(() => (IS_DEV_SERVER ? loadSavedHudPos() : null));
  const [r3fPos, setR3fPosState] = useState<PanelPos>(getR3fPerfPos);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isDraggingR3f, setIsDraggingR3f] = useState(false);

  const hudRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    offsetX: number;
    offsetY: number;
    latestPos: PanelPos | null;
  }>({
    active: false,
    moved: false,
    pointerId: -1,
    startClientX: 0,
    startClientY: 0,
    offsetX: 0,
    offsetY: 0,
    latestPos: null,
  });

  const r3fDragRef = useRef<{
    active: boolean;
    pointerId: number;
    offsetX: number;
    offsetY: number;
    latestPos: PanelPos;
  }>({
    active: false,
    pointerId: -1,
    offsetX: 0,
    offsetY: 0,
    latestPos: getR3fPerfPos(),
  });

  useEffect(() => subscribeR3fPerf(setR3fPerfOn), []);
  useEffect(() => subscribeR3fPerfPos(setR3fPosState), []);

  // 視窗縮放時確保記憶位置不會跑出螢幕外
  useEffect(() => {
    if (!IS_DEV_SERVER) return;
    const onResize = () => {
      setPos((prev) => {
        if (!prev || !hudRef.current) return prev;
        const rect = hudRef.current.getBoundingClientRect();
        const clamped = clampPos(prev.x, prev.y, rect.width, rect.height);
        saveHudPos(clamped);
        return clamped;
      });
      const curR3f = getR3fPerfPos();
      const clampedR3f = clampPos(curR3f.x, curR3f.y, 340, 180, 44);
      setR3fPerfPos(clampedR3f, true);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // 2D 視角下透過輕量 rAF 持續量測瀏覽器 FPS
  useEffect(() => {
    if (!IS_DEV_SERVER || displayMode === 'universe-3d') return;
    let rafId = 0;
    let frames = 0;
    let last = performance.now();

    const tick = () => {
      frames += 1;
      const now = performance.now();
      const dt = now - last;
      if (dt >= 250) {
        devPerfMetrics.fps = Math.round((frames * 1000) / dt);
        devPerfMetrics.drawCalls = 0;
        devPerfMetrics.triangles = 0;
        devPerfMetrics.modeLabel = displayMode === 'bodygraph-2d' ? '2D圖' : '2D曼';
        frames = 0;
        last = now;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [displayMode]);

  // 每 250ms 刷新一次 HUD 顯示
  useEffect(() => {
    if (!IS_DEV_SERVER) return;
    const timer = window.setInterval(() => {
      setSnap({ ...devPerfMetrics });
    }, 250);
    return () => window.clearInterval(timer);
  }, []);

  // --- HUD 本體按住空白處即時拖曳 ---
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if ((e.target as HTMLElement).closest('button')) return;

    const el = hudRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;

    dragStateRef.current = {
      active: true,
      moved: false,
      pointerId,
      startClientX: startX,
      startClientY: startY,
      offsetX: startX - rect.left,
      offsetY: startY - rect.top,
      latestPos: { x: rect.left, y: rect.top },
    };

    setIsDragging(true);
    try {
      el.setPointerCapture(pointerId);
    } catch {
      // ignore
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;

    if (!st.moved && Math.hypot(e.clientX - st.startClientX, e.clientY - st.startClientY) > 2) {
      st.moved = true;
    }

    const el = hudRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const next = clampPos(e.clientX - st.offsetX, e.clientY - st.offsetY, rect.width, rect.height);
    st.latestPos = next;
    setPos(next);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (st.pointerId !== e.pointerId) return;
    if (st.active) {
      if (st.moved && st.latestPos) saveHudPos(st.latestPos);
      try {
        hudRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      setIsDragging(false);
    }
    st.active = false;
    st.moved = false;
    st.pointerId = -1;
  };

  // --- r3f-perf 動態圖附掛拖曳列 ---
  const handleR3fDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if ((e.target as HTMLElement).closest('button')) return;
    const cur = getR3fPerfPos();
    r3fDragRef.current = {
      active: true,
      pointerId: e.pointerId,
      offsetX: e.clientX - cur.x,
      offsetY: e.clientY - cur.y,
      latestPos: cur,
    };
    setIsDraggingR3f(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleR3fMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = r3fDragRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    const next = clampPos(e.clientX - st.offsetX, e.clientY - st.offsetY, 340, 180, 44);
    st.latestPos = next;
    setR3fPerfPos(next, false);
  };

  const finishR3fDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = r3fDragRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    setR3fPerfPos(st.latestPos, true);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    st.active = false;
    st.pointerId = -1;
    setIsDraggingR3f(false);
  };

  const handleResetPos = () => {
    setPos(null);
    saveHudPos(null);
  };

  if (!IS_DEV_SERVER) return null;

  const isFlatIceberg =
    displayMode === 'universe-3d' &&
    activeCameraZoneId === 'mandala' &&
    (icebergLevel === 1 || icebergLevel === 2);
  const is3D = displayMode === 'universe-3d' && !isFlatIceberg;
  const zoneDisplayLabel = isFlatIceberg ? '曼陀羅版塊' : snap.camZoneLabel || '曼陀羅版塊';
  const fpsTone = snap.fps >= 50 ? 'ok' : snap.fps >= 30 ? 'warn' : 'bad';
  const dcTone = snap.drawCalls <= 120 ? 'ok' : snap.drawCalls <= 400 ? 'warn' : 'bad';
  const tooltipBelow = pos !== null && pos.y < 140;
  const r3fTipBelow = r3fPos.y < 150;

  return (
    <>
      <div
        ref={hudRef}
        className={`dev-perf-hud ${isCollapsed ? 'dev-perf-hud--collapsed' : ''} ${
          isDragging ? 'dev-perf-hud--dragging' : ''
        } ${tooltipBelow ? 'dev-perf-hud--top' : ''}`}
        style={
          pos
            ? { left: `${pos.x}px`, top: `${pos.y}px`, bottom: 'auto', transform: 'none' }
            : undefined
        }
        role="status"
        aria-label="開發者效能與定位監控"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
      >
        {/* 頂部標頭：DEV 狀態摺疊按鈕與 r3f-perf 切換 */}
        <div className="dev-perf-hud__header">
          <button
            type="button"
            className="dev-perf-hud__badge dev-perf-hud__tip"
            data-tip="點擊摺疊／展開開發者面板；按住面板空白處即可拖曳移動；右鍵重設回底部置中"
            onClick={() => setIsCollapsed((v) => !v)}
            onContextMenu={(e) => {
              e.preventDefault();
              handleResetPos();
            }}
          >
            DEV · {is3D ? '3D' : snap.modeLabel} {isCollapsed ? '▸' : '▾'}
          </button>
          {is3D && (
            <button
              type="button"
              className={`dev-perf-hud__btn dev-perf-hud__tip ${r3fPerfOn ? 'dev-perf-hud__btn--active' : ''}`}
              data-tip="r3f-perf：展開／收合進階 GPU/CPU 動態圖表（展開後可拖曳標頭移動並 hover 查看各項說明）"
              onClick={() => setR3fPerfEnabled(!r3fPerfOn)}
            >
              📊 r3f-perf
            </button>
          )}
        </div>

        {!isCollapsed && (
          <>
            {/* 第一列：FPS / DC / Tris / FoV 四格數值 */}
            <div className="dev-perf-hud__metrics">
              <div
                className={`dev-perf-hud__cell dev-perf-hud__item--${fpsTone} dev-perf-hud__tip`}
                data-tip="FPS（Frames Per Second，每秒影格數）：畫面流暢度。綠 ≥50 順暢、黃 30–49 微卡、紅 <30 明顯卡頓"
              >
                <span className="dev-perf-hud__label">FPS</span>
                <b className="dev-perf-hud__val">{snap.fps}</b>
              </div>

              <div
                className={`dev-perf-hud__cell dev-perf-hud__item--${is3D ? dcTone : 'ok'} dev-perf-hud__tip`}
                data-tip="DC（Draw Calls，繪製呼叫次數）：CPU 每幀送給 GPU 的繪圖指令數，越低越順。綠 ≤120 優秀、黃 121–400 偏高、紅 >400 過載"
              >
                <span className="dev-perf-hud__label">DC</span>
                <b className="dev-perf-hud__val">{is3D ? snap.drawCalls : '—'}</b>
              </div>

              <div
                className="dev-perf-hud__cell dev-perf-hud__tip"
                data-tip="Tris（Triangles，三角面數）：GPU 每幀正在繪製的 3D 三角形總數，越高越吃顯卡算力"
              >
                <span className="dev-perf-hud__label">Tris</span>
                <b className="dev-perf-hud__val">{is3D ? formatTriangles(snap.triangles) : '—'}</b>
              </div>

              <div
                className="dev-perf-hud__cell dev-perf-hud__tip"
                data-tip="FoV（Field of View，視野角度）與相對鳥瞰基準縮放%：角度越小越像望遠鏡拉近、越大越廣角"
              >
                <span className="dev-perf-hud__label">FoV</span>
                <b className="dev-perf-hud__val">
                  {is3D ? `${snap.fov.toFixed(0)}°` : '—'}
                  {is3D && <small className="dev-perf-hud__sub">{snap.zoomPct}%</small>}
                </b>
              </div>
            </div>

            {/* 第二列：Cam 鏡頭座標、所在版塊與水平面夾角 */}
            <div
              className="dev-perf-hud__row dev-perf-hud__row--cam dev-perf-hud__tip"
              data-tip={`Cam（世界座標／公尺）｜所在版塊：${zoneDisplayLabel}（區域座標 X ${snap.camLocalX.toFixed(1)}, Z ${snap.camLocalZ.toFixed(1)}）｜∠ 水平面夾角：0° 平視、-90° 正上方俯瞰`}
            >
              <div className="dev-perf-hud__cam-top">
                <span className="dev-perf-hud__row-tag">Cam</span>
                <span className="dev-perf-hud__zone-pill">{zoneDisplayLabel}</span>
                {is3D && (
                  <span className="dev-perf-hud__angle">
                    ∠ <b>{snap.camPitchDeg.toFixed(1)}°</b>
                  </span>
                )}
              </div>
              <span className="dev-perf-hud__row-vals">
                {is3D ? (
                  <>
                    <span>X <b>{snap.camX.toFixed(1)}</b></span>
                    <span>Y <b>{snap.camY.toFixed(1)}</b></span>
                    <span>Z <b>{snap.camZ.toFixed(1)}</b></span>
                  </>
                ) : (
                  <span className="dev-perf-hud__muted">
                    {isFlatIceberg ? `2D 冰山 0${icebergLevel}（綁定曼陀羅版塊）` : '2D 視角無 3D 鏡頭'}
                  </span>
                )}
              </span>
            </div>

            {/* 第三列：Pos 金探子座標 */}
            <div
              className="dev-perf-hud__row dev-perf-hud__tip"
              data-tip="Pos（Player Avatar Position，金探子世界座標，單位：公尺）：X=左右、Y=高度、Z=前後"
            >
              <span className="dev-perf-hud__row-tag">Pos</span>
              <span className="dev-perf-hud__row-vals">
                {is3D ? (
                  <>
                    <span>X <b>{snap.posX.toFixed(1)}</b></span>
                    <span>Y <b>{snap.posY.toFixed(1)}</b></span>
                    <span>Z <b>{snap.posZ.toFixed(1)}</b></span>
                  </>
                ) : (
                  <span className="dev-perf-hud__muted">2D 視角無 3D 角色</span>
                )}
              </span>
            </div>
          </>
        )}
      </div>

      {/* r3f-perf 動態圖附掛拖曳標頭與白話數值圖例 */}
      {is3D && r3fPerfOn && (
        <div
          className={`dev-r3f-handle ${isDraggingR3f ? 'dev-r3f-handle--dragging' : ''} ${
            r3fTipBelow ? 'dev-perf-hud--top' : ''
          }`}
          style={{
            left: `${r3fPos.x}px`,
            top: `${Math.max(8, r3fPos.y - 30)}px`,
          }}
          onPointerDown={handleR3fDown}
          onPointerMove={handleR3fMove}
          onPointerUp={finishR3fDrag}
          onPointerCancel={finishR3fDrag}
        >
          <span
            className="dev-r3f-handle__drag dev-perf-hud__tip"
            data-tip="拖曳此列可移動 r3f-perf 動態圖並自動記憶位置；雙擊重設回預設位置"
            onDoubleClick={resetR3fPerfPos}
          >
            ⠿ r3f-perf
          </span>
          <div className="dev-r3f-handle__legend">
            {R3F_LEGEND_ITEMS.map((item) => (
              <span key={item.label} className="dev-r3f-handle__pill dev-perf-hud__tip" data-tip={item.tip}>
                {item.label}
              </span>
            ))}
          </div>
          <button
            type="button"
            className="dev-r3f-handle__close"
            title="關閉 r3f-perf"
            onClick={() => setR3fPerfEnabled(false)}
          >
            ✕
          </button>
        </div>
      )}
    </>
  );
}
