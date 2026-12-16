import { useEffect, useRef, useState } from 'react';
import { useWorldStore } from '../store/useWorldStore';
import {
  devPerfMetrics,
  DevPerfSnapshot,
  getR3fPerfEnabled,
  IS_DEV_SERVER,
  setR3fPerfEnabled,
  subscribeR3fPerf,
} from '../utils/appMode';

const HUD_POS_STORAGE_KEY = 'hd_dev_perf_hud_pos_v1';
const LONG_PRESS_MS = 280;

interface HudPos {
  x: number;
  y: number;
}

function loadSavedHudPos(): HudPos | null {
  try {
    const raw = window.localStorage.getItem(HUD_POS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<HudPos>;
    if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
      return { x: parsed.x, y: parsed.y };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function saveHudPos(pos: HudPos | null): void {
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

function clampHudPos(x: number, y: number, width: number, height: number): HudPos {
  const pad = 8;
  const maxX = Math.max(pad, window.innerWidth - width - pad);
  const maxY = Math.max(pad, window.innerHeight - height - pad);
  return {
    x: Math.min(maxX, Math.max(pad, x)),
    y: Math.min(maxY, Math.max(pad, y)),
  };
}

function formatTriangles(tris: number): string {
  if (tris >= 1_000_000) return `${(tris / 1_000_000).toFixed(2)}M`;
  if (tris >= 1_000) return `${(tris / 1_000).toFixed(1)}k`;
  return String(tris);
}

/**
 * 開發者常駐效能與定位監控條（僅於開發者 server 顯示；玩家 server 完全不掛載）
 * - 顯示：FPS、Draw Calls、Tris、FoV / 縮放%、鏡頭與角色座標 (X/Y/Z)
 * - 滑鼠 hover 任一數值即可查看全名與白話涵義
 * - 長按 0.28s 解鎖拖曳移動位置並自動記憶於 localStorage；雙擊 DEV 標籤重設回底部置中
 */
export function DevPerfHud() {
  const displayMode = useWorldStore((s) => s.displayMode);
  const [snap, setSnap] = useState<DevPerfSnapshot>(() => ({ ...devPerfMetrics }));
  const [r3fPerfOn, setR3fPerfOn] = useState(getR3fPerfEnabled);
  const [pos, setPos] = useState<HudPos | null>(() => (IS_DEV_SERVER ? loadSavedHudPos() : null));
  const [isDragging, setIsDragging] = useState(false);

  const hudRef = useRef<HTMLDivElement>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    offsetX: number;
    offsetY: number;
    latestPos: HudPos | null;
  }>({
    active: false,
    pointerId: -1,
    startClientX: 0,
    startClientY: 0,
    offsetX: 0,
    offsetY: 0,
    latestPos: null,
  });

  useEffect(() => subscribeR3fPerf(setR3fPerfOn), []);

  // 視窗縮放時確保記憶位置不會跑出螢幕外
  useEffect(() => {
    if (!IS_DEV_SERVER) return;
    const onResize = () => {
      setPos((prev) => {
        if (!prev || !hudRef.current) return prev;
        const rect = hudRef.current.getBoundingClientRect();
        const clamped = clampHudPos(prev.x, prev.y, rect.width, rect.height);
        saveHudPos(clamped);
        return clamped;
      });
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

  // 清理未完成之長按計時器
  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    // 點擊內部按鈕不觸發拖曳
    if ((e.target as HTMLElement).closest('button')) return;

    const el = hudRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;

    dragStateRef.current = {
      active: false,
      pointerId,
      startClientX: startX,
      startClientY: startY,
      offsetX: startX - rect.left,
      offsetY: startY - rect.top,
      latestPos: { x: rect.left, y: rect.top },
    };

    clearLongPressTimer();
    longPressTimerRef.current = window.setTimeout(() => {
      dragStateRef.current.active = true;
      setIsDragging(true);
      try {
        el.setPointerCapture(pointerId);
      } catch {
        // ignore if pointer already released
      }
    }, LONG_PRESS_MS);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (st.pointerId !== e.pointerId) return;

    if (!st.active) {
      // 尚未達長按門檻前就大幅移動，視為一般滑過取消長按
      const moved = Math.hypot(e.clientX - st.startClientX, e.clientY - st.startClientY);
      if (moved > 8) {
        clearLongPressTimer();
      }
      return;
    }

    const el = hudRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const next = clampHudPos(
      e.clientX - st.offsetX,
      e.clientY - st.offsetY,
      rect.width,
      rect.height
    );
    st.latestPos = next;
    setPos(next);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    clearLongPressTimer();
    const st = dragStateRef.current;
    if (st.pointerId !== e.pointerId) return;
    if (st.active) {
      if (st.latestPos) {
        saveHudPos(st.latestPos);
      }
      try {
        hudRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      setIsDragging(false);
    }
    st.active = false;
    st.pointerId = -1;
  };

  const handleResetPos = () => {
    setPos(null);
    saveHudPos(null);
  };

  if (!IS_DEV_SERVER) return null;

  const is3D = displayMode === 'universe-3d';
  const fpsTone = snap.fps >= 50 ? 'ok' : snap.fps >= 30 ? 'warn' : 'bad';
  const dcTone = snap.drawCalls <= 120 ? 'ok' : snap.drawCalls <= 400 ? 'warn' : 'bad';
  const tooltipBelow = pos !== null && pos.y < 140;

  return (
    <div
      ref={hudRef}
      className={`dev-perf-hud ${isDragging ? 'dev-perf-hud--dragging' : ''} ${
        tooltipBelow ? 'dev-perf-hud--top' : ''
      }`}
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
      <span
        className="dev-perf-hud__badge dev-perf-hud__tip"
        data-tip="開發者 Server（:5178）｜長按本條 0.3 秒可拖曳移動並記憶位置；雙擊此標籤重設回底部置中"
        onDoubleClick={handleResetPos}
      >
        DEV · {is3D ? '3D' : snap.modeLabel}
      </span>

      <span
        className={`dev-perf-hud__item dev-perf-hud__item--${fpsTone} dev-perf-hud__tip`}
        data-tip="FPS（Frames Per Second，每秒影格數）：畫面流暢度。綠 ≥50 順暢、黃 30–49 微卡、紅 <30 明顯卡頓"
      >
        FPS <b>{snap.fps}</b>
      </span>

      {is3D && (
        <>
          <span
            className={`dev-perf-hud__item dev-perf-hud__item--${dcTone} dev-perf-hud__tip`}
            data-tip="DC（Draw Calls，繪製呼叫次數）：CPU 每幀送給 GPU 的繪圖指令數，越低越順。綠 ≤120 優秀、黃 121–400 偏高、紅 >400 過載（手機易卡）"
          >
            DC <b>{snap.drawCalls}</b>
          </span>
          <span
            className="dev-perf-hud__item dev-perf-hud__tip"
            data-tip="Tris（Triangles，三角面數）：GPU 每幀正在繪製的 3D 三角形總數，越高越吃顯卡算力"
          >
            Tris <b>{formatTriangles(snap.triangles)}</b>
          </span>
          <span
            className="dev-perf-hud__item dev-perf-hud__tip"
            data-tip="FoV（Field of View，視野角度）與相對鳥瞰基準縮放%：角度越小越像望遠鏡拉近、越大越廣角"
          >
            FoV <b>{snap.fov.toFixed(0)}°</b> ({snap.zoomPct}%)
          </span>
          <span
            className="dev-perf-hud__item dev-perf-hud__coords dev-perf-hud__tip"
            data-tip="Cam（Camera Position，鏡頭世界座標，單位：公尺）：X=左右、Y=高度、Z=前後"
          >
            Cam{' '}
            <b>
              X {snap.camX.toFixed(1)} · Y {snap.camY.toFixed(1)} · Z {snap.camZ.toFixed(1)}
            </b>
          </span>
          <span
            className="dev-perf-hud__item dev-perf-hud__coords dev-perf-hud__tip"
            data-tip="Pos（Player Avatar Position，金探子世界座標，單位：公尺）：X=左右、Y=高度、Z=前後"
          >
            Pos{' '}
            <b>
              X {snap.posX.toFixed(1)} · Y {snap.posY.toFixed(1)} · Z {snap.posZ.toFixed(1)}
            </b>
          </span>
          <button
            type="button"
            className={`dev-perf-hud__btn dev-perf-hud__tip ${r3fPerfOn ? 'dev-perf-hud__btn--active' : ''}`}
            data-tip="r3f-perf：展開／收合進階 GPU/CPU 耗時、幾何體與貼圖記憶體即時圖表"
            onClick={() => setR3fPerfEnabled(!r3fPerfOn)}
          >
            📊 r3f-perf
          </button>
        </>
      )}
    </div>
  );
}
