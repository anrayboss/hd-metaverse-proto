import { useEffect, useState } from 'react';
import { useWorldStore } from '../store/useWorldStore';
import {
  devPerfMetrics,
  DevPerfSnapshot,
  getR3fPerfEnabled,
  IS_DEV_SERVER,
  setR3fPerfEnabled,
  subscribeR3fPerf,
} from '../utils/appMode';

function formatTriangles(tris: number): string {
  if (tris >= 1_000_000) return `${(tris / 1_000_000).toFixed(2)}M`;
  if (tris >= 1_000) return `${(tris / 1_000).toFixed(1)}k`;
  return String(tris);
}

/**
 * 開發者常駐效能與定位監控條（僅於開發者 server 顯示；玩家 server 完全不掛載）
 * 顯示：FPS、Draw Calls、Tris、FoV / 縮放%、鏡頭與角色座標 (x, y, z)，並可一鍵切換 r3f-perf 進階面板
 */
export function DevPerfHud() {
  const displayMode = useWorldStore((s) => s.displayMode);
  const [snap, setSnap] = useState<DevPerfSnapshot>(() => ({ ...devPerfMetrics }));
  const [r3fPerfOn, setR3fPerfOn] = useState(getR3fPerfEnabled);

  useEffect(() => subscribeR3fPerf(setR3fPerfOn), []);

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

  if (!IS_DEV_SERVER) return null;

  const is3D = displayMode === 'universe-3d';
  const fpsTone = snap.fps >= 50 ? 'ok' : snap.fps >= 30 ? 'warn' : 'bad';
  const dcTone = snap.drawCalls <= 120 ? 'ok' : snap.drawCalls <= 400 ? 'warn' : 'bad';

  return (
    <div className="dev-perf-hud" role="status" aria-label="開發者效能與定位監控">
      <span className="dev-perf-hud__badge">DEV · {is3D ? '3D' : snap.modeLabel}</span>

      <span className={`dev-perf-hud__item dev-perf-hud__item--${fpsTone}`}>
        FPS <b>{snap.fps}</b>
      </span>

      {is3D && (
        <>
          <span className={`dev-perf-hud__item dev-perf-hud__item--${dcTone}`}>
            DC <b>{snap.drawCalls}</b>
          </span>
          <span className="dev-perf-hud__item">
            Tris <b>{formatTriangles(snap.triangles)}</b>
          </span>
          <span className="dev-perf-hud__item">
            FoV <b>{snap.fov.toFixed(0)}°</b> ({snap.zoomPct}%)
          </span>
          <span className="dev-perf-hud__item dev-perf-hud__coords" title="鏡頭座標 (X, Y, Z)">
            Cam <b>{snap.camX.toFixed(1)}, {snap.camY.toFixed(1)}, {snap.camZ.toFixed(1)}</b>
          </span>
          <span className="dev-perf-hud__item dev-perf-hud__coords" title="金探子座標 (X, Y, Z)">
            Pos <b>{snap.posX.toFixed(1)}, {snap.posY.toFixed(1)}, {snap.posZ.toFixed(1)}</b>
          </span>
          <button
            type="button"
            className={`dev-perf-hud__btn ${r3fPerfOn ? 'dev-perf-hud__btn--active' : ''}`}
            onClick={() => setR3fPerfEnabled(!r3fPerfOn)}
            title="切換 r3f-perf 進階 GPU/CPU 圖表"
          >
            📊 r3f-perf
          </button>
        </>
      )}
    </div>
  );
}
