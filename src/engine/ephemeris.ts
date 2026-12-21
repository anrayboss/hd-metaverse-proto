/**
 * Public Ephemeris Facade
 *
 * - In browsers supporting Web Workers: routes all NASA JPL DE442s + Chiron binary loading,
 *   30-body natal calculations, single-timestamp transit snapshots, and generic `findTimeWhen()`
 *   queries through a dedicated off-main-thread Web Worker (`ephemeris.worker.ts`) so 3D scenes
 *   and time-scrubbing sliders never drop frames.
 * - In Node.js / environments without Worker: falls back transparently to direct execution.
 */
import {
  computeEphemeris30Direct,
  computeTransitAtDirect,
  findTimeWhenDirect,
  initEphemerisFromBuffers,
  type Ephemeris30Result,
  type TransitSnapshot,
} from './ephemerisCore';
import type { EphemerisWorkerRequest, EphemerisWorkerResponse } from './ephemeris.worker';
import type { FindTimeWhenOptions, SolvableBodyKey } from './jplEphemeris';

export { initEphemerisFromBuffers };
export type { Ephemeris30Result, TransitSnapshot, FindTimeWhenOptions, SolvableBodyKey };

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
}

let workerInstance: Worker | null = null;
let workerFailed = false;
let nextRequestId = 1;
const pendingCalls = new Map<number, PendingCall>();

function getWorker(): Worker | null {
  if (workerFailed || typeof Worker === 'undefined') return null;
  if (workerInstance) return workerInstance;
  try {
    const w = new Worker(new URL('./ephemeris.worker.ts', import.meta.url), {
      type: 'module',
    });
    w.onmessage = (event: MessageEvent<EphemerisWorkerResponse>) => {
      const resp = event.data;
      const pending = pendingCalls.get(resp.id);
      if (!pending) return;
      pendingCalls.delete(resp.id);
      if (resp.ok) {
        pending.resolve(resp.result);
      } else {
        pending.reject(new Error(resp.error));
      }
    };
    w.onerror = (err) => {
      workerFailed = true;
      workerInstance = null;
      const message = err instanceof ErrorEvent ? err.message : 'Ephemeris worker error';
      for (const [, pending] of pendingCalls) {
        pending.reject(new Error(message));
      }
      pendingCalls.clear();
    };
    workerInstance = w;
    return w;
  } catch {
    workerFailed = true;
    return null;
  }
}

function callWorker<T>(
  payload:
    | Omit<Extract<EphemerisWorkerRequest, { type: 'computeEphemeris30' }>, 'id'>
    | Omit<Extract<EphemerisWorkerRequest, { type: 'computeTransitAt' }>, 'id'>
    | Omit<Extract<EphemerisWorkerRequest, { type: 'findTimeWhen' }>, 'id'>
): Promise<T> | null {
  const w = getWorker();
  if (!w) return null;
  const id = nextRequestId++;
  return new Promise<T>((resolve, reject) => {
    pendingCalls.set(id, {
      resolve: resolve as (value: unknown) => void,
      reject,
    });
    w.postMessage({ id, ...payload } as EphemerisWorkerRequest);
  });
}

/**
 * 計算意識（出生當下）與無意識（太陽退 88°）共 30 筆天體＋四大尖軸與 12 宮位尖。
 * 瀏覽器端自動透過 Web Worker 非同步執行，不阻塞主執行緒。
 */
export async function computeEphemeris30(
  birthUtc: Date,
  lat = 25.033,
  lng = 121.5654
): Promise<Ephemeris30Result> {
  const workerPromise = callWorker<Ephemeris30Result>({
    type: 'computeEphemeris30',
    birthUtcMs: birthUtc.getTime(),
    lat,
    lng,
  });
  if (workerPromise) {
    try {
      return await workerPromise;
    } catch {
      // 若 Worker 啟動或執行受環境限制，安全退回主執行緒直接計算
    }
  }
  return computeEphemeris30Direct(birthUtc, lat, lng);
}

/**
 * 計算任意指定時間的單點流日天象（Transit Snapshot），供時間軸拖曳與流日合盤使用。
 */
export async function computeTransitAt(
  utcDate: Date,
  lat = 25.033,
  lng = 121.5654
): Promise<TransitSnapshot> {
  const workerPromise = callWorker<TransitSnapshot>({
    type: 'computeTransitAt',
    utcMs: utcDate.getTime(),
    lat,
    lng,
  });
  if (workerPromise) {
    try {
      return await workerPromise;
    } catch {
      // fallback
    }
  }
  return computeTransitAtDirect(utcDate, lat, lng);
}

/**
 * 通用時間求解器：在 [windowStartUtc, windowEndUtc] 區間內，找出指定天體精確通過
 * `targetLonDeg` 黃經的所有 UTC 時間點（支援逆行三度過境多解，如土星回歸、太陽回歸、退 88°、過門時刻）。
 */
export async function findTimeWhen(
  body: SolvableBodyKey,
  targetLonDeg: number,
  windowStartUtc: Date,
  windowEndUtc: Date,
  options?: FindTimeWhenOptions
): Promise<Date[]> {
  const workerPromise = callWorker<number[]>({
    type: 'findTimeWhen',
    body,
    targetLonDeg,
    startUtcMs: windowStartUtc.getTime(),
    endUtcMs: windowEndUtc.getTime(),
    options,
  });
  if (workerPromise) {
    try {
      const timestamps = await workerPromise;
      return timestamps.map((ms) => new Date(ms));
    } catch {
      // fallback
    }
  }
  return findTimeWhenDirect(body, targetLonDeg, windowStartUtc, windowEndUtc, options);
}
