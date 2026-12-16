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
 * 顯示：FPS、Draw Calls、Tris、FoV / 縮放%、鏡頭與角色座標 (X/Y/Z)，
 * 滑鼠 hover 任一數值即可查看全名與白話涵義，並可一鍵切換 r3f-perf 進階面板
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
      <span
        className="dev-perf-hud__badge dev-perf-hud__tip"
        data-tip="開發者 Server（:5178）：含調參、尺規與效能監控；想看純淨玩家畫面請跑 npm run dev:player（:5179）"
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
