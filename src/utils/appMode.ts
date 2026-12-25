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
  /** 鏡頭視線與水平面（XZ 平面）夾角（度）：0° 平視、-90° 正上方俯瞰、+90° 仰望 */
  camPitchDeg: number;
  /** 鏡頭目前所在版塊 ID 與中文名稱（壹-6 ZoneId） */
  camZoneId: string;
  camZoneLabel: string;
  /** 鏡頭相對於目前所在版塊原點的區域 XZ 座標 */
  camLocalX: number;
  camLocalZ: number;
  posX: number;
  posY: number;
  posZ: number;
  modeLabel: string;
}

export interface PanelPos {
  x: number;
  y: number;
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
  camPitchDeg: 0,
  camZoneId: 'mandala',
  camZoneLabel: '曼陀羅版塊',
  camLocalX: 0,
  camLocalZ: 0,
  posX: 0,
  posY: 0,
  posZ: 0,
  modeLabel: '3D',
};

const R3F_POS_STORAGE_KEY = 'hd_r3f_perf_pos_v1';
export const DEFAULT_R3F_POS: PanelPos = { x: 14, y: 96 };

function loadR3fPos(): PanelPos {
  try {
    const raw = window.localStorage.getItem(R3F_POS_STORAGE_KEY);
    if (!raw) return DEFAULT_R3F_POS;
    const parsed = JSON.parse(raw) as Partial<PanelPos>;
    if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
      return { x: parsed.x, y: parsed.y };
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_R3F_POS;
}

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

const r3fPosListeners = new Set<(pos: PanelPos) => void>();
let r3fPerfPos: PanelPos = typeof window !== 'undefined' ? loadR3fPos() : DEFAULT_R3F_POS;

export function getR3fPerfPos(): PanelPos {
  return r3fPerfPos;
}

export function setR3fPerfPos(next: PanelPos, persist = false): void {
  r3fPerfPos = next;
  if (persist) {
    try {
      window.localStorage.setItem(R3F_POS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }
  r3fPosListeners.forEach((fn) => fn(next));
}

export function resetR3fPerfPos(): void {
  r3fPerfPos = DEFAULT_R3F_POS;
  try {
    window.localStorage.removeItem(R3F_POS_STORAGE_KEY);
  } catch {
    // ignore
  }
  r3fPosListeners.forEach((fn) => fn(DEFAULT_R3F_POS));
}

export function subscribeR3fPerfPos(fn: (pos: PanelPos) => void): () => void {
  r3fPosListeners.add(fn);
  return () => {
    r3fPosListeners.delete(fn);
  };
}
