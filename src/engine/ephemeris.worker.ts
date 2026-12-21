/**
 * Dedicated Web Worker for NASA JPL DE442s + Horizons Chiron ephemeris computations.
 * Keeps binary loading, 30-body calculations, transit scrubbing, and findTimeWhen()
 * root-finding completely off the UI / 3D rendering main thread.
 */
import {
  computeEphemeris30Direct,
  computeTransitAtDirect,
  findTimeWhenDirect,
  type Ephemeris30Result,
  type TransitSnapshot,
} from './ephemerisCore';
import type { FindTimeWhenOptions, SolvableBodyKey } from './jplEphemeris';

export type EphemerisWorkerRequest =
  | { id: number; type: 'computeEphemeris30'; birthUtcMs: number; lat: number; lng: number }
  | { id: number; type: 'computeTransitAt'; utcMs: number; lat: number; lng: number }
  | {
      id: number;
      type: 'findTimeWhen';
      body: SolvableBodyKey;
      targetLonDeg: number;
      startUtcMs: number;
      endUtcMs: number;
      options?: FindTimeWhenOptions;
    };

export type EphemerisWorkerResponse =
  | { id: number; ok: true; result: Ephemeris30Result | TransitSnapshot | number[] }
  | { id: number; ok: false; error: string };

self.onmessage = async (event: MessageEvent<EphemerisWorkerRequest>) => {
  const msg = event.data;
  try {
    let result: Ephemeris30Result | TransitSnapshot | number[];
    if (msg.type === 'computeEphemeris30') {
      result = await computeEphemeris30Direct(new Date(msg.birthUtcMs), msg.lat, msg.lng);
    } else if (msg.type === 'computeTransitAt') {
      result = await computeTransitAtDirect(new Date(msg.utcMs), msg.lat, msg.lng);
    } else if (msg.type === 'findTimeWhen') {
      const dates = await findTimeWhenDirect(
        msg.body,
        msg.targetLonDeg,
        new Date(msg.startUtcMs),
        new Date(msg.endUtcMs),
        msg.options
      );
      result = dates.map((d) => d.getTime());
    } else {
      throw new Error(`Unknown ephemeris worker request: ${JSON.stringify(msg)}`);
    }
    const resp: EphemerisWorkerResponse = { id: msg.id, ok: true, result };
    self.postMessage(resp);
  } catch (err) {
    const resp: EphemerisWorkerResponse = {
      id: msg.id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(resp);
  }
};
