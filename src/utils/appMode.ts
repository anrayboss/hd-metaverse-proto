export type AppServerMode = 'dev' | 'player';

/**
 * 切分開發者 server（npm run dev / dev:dev，port 5178）與玩家 server（npm run dev:player，port 5179）。
 * 正式建置預設為 player 模式；若透過 --mode player 啟動 dev server 亦強制為 player 模式。
 */
export const APP_MODE: AppServerMode =
  import.meta.env.VITE_APP_MODE === 'player'
    ? 'player'
    : import.meta.env.VITE_APP_MODE === 'dev'
      ? 'dev'
      : import.meta.env.DEV
        ? 'dev'
        : 'player';

export const IS_DEV_SERVER = APP_MODE === 'dev';

export interface DevPerfSnapshot {
  fps: number;
  drawCalls: number;
  triangles: number;
  fov: number;
  zoomPct: number;
  camX: number;
  camY: number;
  camZ: number;
  posX: number;
  posY: number;
  posZ: number;
  modeLabel: string;
}

/**
 * 零 React 重繪的高頻監控資料匯流排（由 3D DevPerfMonitor 或 2D rAF 寫入，DevPerfHud 低頻輪詢讀取）
 */
export const devPerfMetrics: DevPerfSnapshot = {
  fps: 0,
  drawCalls: 0,
  triangles: 0,
  fov: 48,
  zoomPct: 100,
  camX: 0,
  camY: 0,
  camZ: 0,
  posX: 0,
  posY: 0,
  posZ: 0,
  modeLabel: '3D',
};

const r3fPerfListeners = new Set<(enabled: boolean) => void>();
let r3fPerfEnabled = false;

export function getR3fPerfEnabled(): boolean {
  return r3fPerfEnabled;
}

export function setR3fPerfEnabled(next: boolean): void {
  if (r3fPerfEnabled === next) return;
  r3fPerfEnabled = next;
  r3fPerfListeners.forEach((fn) => fn(next));
}

export function subscribeR3fPerf(fn: (enabled: boolean) => void): () => void {
  r3fPerfListeners.add(fn);
  return () => {
    r3fPerfListeners.delete(fn);
  };
}
