import {
  ActivationSide,
  CelestialBodyKey,
  computeFixingState,
  longitudeToActivationParts,
  PLANET_ORDER_ALL,
  PlanetaryActivation,
} from './hdCalculator';
import {
  calcChironLonAndSpeed,
  calcHousesPlacidus,
  calcJplBodyLonAndSpeed,
  calcJplBodyLongitude,
  calcMeanLilithLonAndSpeed,
  calcTrueNodeLonAndSpeed,
  dateToJulianDayUt,
  HousesData,
  JplEphemerisEngine,
  parseChironBuffer,
  parseDe442sBuffer,
} from './jplEphemeris';

let engineInstance: JplEphemerisEngine | null = null;
let engineInitPromise: Promise<JplEphemerisEngine> | null = null;

/**
 * Inject preloaded binary buffers directly (used by Node.js verification scripts or Web Workers).
 */
export function initEphemerisFromBuffers(
  de442sBuffer: ArrayBuffer,
  chironBuffer: ArrayBuffer
): JplEphemerisEngine {
  engineInstance = {
    de442s: parseDe442sBuffer(de442sBuffer),
    chiron: parseChironBuffer(chironBuffer),
  };
  engineInitPromise = Promise.resolve(engineInstance);
  return engineInstance;
}

async function getJplEngine(): Promise<JplEphemerisEngine> {
  if (engineInstance) return engineInstance;
  if (!engineInitPromise) {
    engineInitPromise = (async () => {
      const base =
        (typeof import.meta !== 'undefined' &&
          (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL) ||
        '/';
      const prefix = base.endsWith('/') ? base : `${base}/`;
      const [deRes, chRes] = await Promise.all([
        fetch(`${prefix}ephemeris/de442s-1900-2100.bin`),
        fetch(`${prefix}ephemeris/chiron-1900-2100.bin`),
      ]);
      if (!deRes.ok) {
        throw new Error(`Failed to load NASA JPL DE442s ephemeris (${deRes.status})`);
      }
      if (!chRes.ok) {
        throw new Error(`Failed to load NASA JPL Horizons Chiron ephemeris (${chRes.status})`);
      }
      const [deBuf, chBuf] = await Promise.all([deRes.arrayBuffer(), chRes.arrayBuffer()]);
      engineInstance = {
        de442s: parseDe442sBuffer(deBuf),
        chiron: parseChironBuffer(chBuf),
      };
      return engineInstance;
    })();
  }
  return engineInitPromise;
}

/**
 * 角度差（帶正負號，範圍 [-180, 180)）：(a - b)
 */
function signedAngleDiffDeg(a: number, b: number): number {
  let diff = (((a - b) % 360) + 540) % 360 - 180;
  if (diff === -180) diff = 180;
  return diff;
}

/**
 * 二分搜尋精確反推設計側時間（Design UTC）：
 * 找出出生前太陽黃經精確落於 (birthSunLon - 88°) 的 UTC 時間點（誤差 < 0.000001°）。
 */
function findDesignUtcDate(
  engine: JplEphemerisEngine,
  birthUtc: Date,
  birthSunLon: number
): Date {
  const targetLon = (((birthSunLon - 88.0) % 360) + 360) % 360;
  const DAY_MS = 86400 * 1000;
  // 太陽退 88° 約落在出生前 85 ~ 92 天之間
  let lowMs = birthUtc.getTime() - 95 * DAY_MS;
  let highMs = birthUtc.getTime() - 82 * DAY_MS;

  for (let i = 0; i < 42; i++) {
    const midMs = (lowMs + highMs) / 2;
    const midJd = dateToJulianDayUt(new Date(midMs));
    const midLon = calcJplBodyLongitude(engine.de442s, midJd, 10);
    // 太陽順行：若 midLon 落後 targetLon（diff < 0），代表時間太早，需往後移
    const diff = signedAngleDiffDeg(midLon, targetLon);
    if (Math.abs(diff) < 1e-6) {
      return new Date(midMs);
    }
    if (diff < 0) {
      lowMs = midMs;
    } else {
      highMs = midMs;
    }
  }
  return new Date((lowMs + highMs) / 2);
}

function buildActivation(
  body: CelestialBodyKey,
  side: ActivationSide,
  longitude: number,
  speed: number
): PlanetaryActivation {
  const parts = longitudeToActivationParts(longitude);
  return {
    body,
    side,
    gate: parts.gate,
    line: parts.line,
    color: parts.color,
    tone: parts.tone,
    base: parts.base,
    longitudeDeg: longitude,
    speedDegPerDay: speed,
    isRetrograde: speed < 0,
    fixingState: computeFixingState(body, parts.gate, parts.line),
    gateInfo: parts.gateInfo,
  };
}

function calcAllBodiesAt(
  engine: JplEphemerisEngine,
  utcDate: Date,
  side: ActivationSide,
  lat: number,
  lng: number
): { activations: Record<CelestialBodyKey, PlanetaryActivation>; houses: HousesData } {
  const jdUt = dateToJulianDayUt(utcDate);
  const { de442s, chiron: chironTable } = engine;

  const sun = calcJplBodyLonAndSpeed(de442s, jdUt, 10);
  const earthLon = (sun.longitude + 180) % 360;

  // 人類設計標準採用真交點 (True Lunar Ascending Node)
  const northNode = calcTrueNodeLonAndSpeed(de442s, jdUt);
  const southNodeLon = (northNode.longitude + 180) % 360;

  const moon = calcJplBodyLonAndSpeed(de442s, jdUt, 301);
  const mercury = calcJplBodyLonAndSpeed(de442s, jdUt, 1);
  const venus = calcJplBodyLonAndSpeed(de442s, jdUt, 2);
  const mars = calcJplBodyLonAndSpeed(de442s, jdUt, 4);
  const jupiter = calcJplBodyLonAndSpeed(de442s, jdUt, 5);
  const saturn = calcJplBodyLonAndSpeed(de442s, jdUt, 6);
  const uranus = calcJplBodyLonAndSpeed(de442s, jdUt, 7);
  const neptune = calcJplBodyLonAndSpeed(de442s, jdUt, 8);
  const pluto = calcJplBodyLonAndSpeed(de442s, jdUt, 9);
  const chiron = calcChironLonAndSpeed(chironTable, jdUt);
  // 黑月莉莉絲採用平均遠地點 (Mean Lunar Apogee)
  const lilith = calcMeanLilithLonAndSpeed(jdUt);

  // 占星 12 宮位與四大尖軸（Placidus，高緯極圈自動退回 Porphyry）
  const houses = calcHousesPlacidus(jdUt, lat, lng);
  const ascLon = houses.asc;
  const dscLon = (ascLon + 180) % 360;
  const mcLon = houses.mc;
  const icLon = (mcLon + 180) % 360;

  return {
    houses,
    activations: {
      Sun: buildActivation('Sun', side, sun.longitude, sun.speed),
      Earth: buildActivation('Earth', side, earthLon, sun.speed),
      'North Node': buildActivation('North Node', side, northNode.longitude, northNode.speed),
      'South Node': buildActivation('South Node', side, southNodeLon, northNode.speed),
      Moon: buildActivation('Moon', side, moon.longitude, moon.speed),
      Mercury: buildActivation('Mercury', side, mercury.longitude, mercury.speed),
      Venus: buildActivation('Venus', side, venus.longitude, venus.speed),
      Mars: buildActivation('Mars', side, mars.longitude, mars.speed),
      Jupiter: buildActivation('Jupiter', side, jupiter.longitude, jupiter.speed),
      Saturn: buildActivation('Saturn', side, saturn.longitude, saturn.speed),
      Uranus: buildActivation('Uranus', side, uranus.longitude, uranus.speed),
      Neptune: buildActivation('Neptune', side, neptune.longitude, neptune.speed),
      Pluto: buildActivation('Pluto', side, pluto.longitude, pluto.speed),
      Chiron: buildActivation('Chiron', side, chiron.longitude, chiron.speed),
      Lilith: buildActivation('Lilith', side, lilith.longitude, lilith.speed),
      ASC: buildActivation('ASC', side, ascLon, 0),
      DSC: buildActivation('DSC', side, dscLon, 0),
      MC: buildActivation('MC', side, mcLon, 0),
      IC: buildActivation('IC', side, icLon, 0),
    },
  };
}

export interface Ephemeris30Result {
  birthUtcIso: string;
  designUtcIso: string;
  personality: Record<CelestialBodyKey, PlanetaryActivation>;
  design: Record<CelestialBodyKey, PlanetaryActivation>;
  /** 占星 12 宮位尖（意識／出生當下） */
  personalityHouses: HousesData;
  /** 占星 12 宮位尖（無意識／設計時間） */
  designHouses: HousesData;
  /** 扁平星體＋尖軸陣列（意識 + 無意識） */
  activations30: PlanetaryActivation[];
}

/**
 * 透過 NASA JPL DE442s＋Horizons 凱龍靜態星曆（公有領域）計算意識（出生當下）與無意識（太陽退 88°）
 * 共 30 筆天體＋四大尖軸與 12 宮位尖資料。
 */
export async function computeEphemeris30(
  birthUtc: Date,
  lat = 25.033,
  lng = 121.5654
): Promise<Ephemeris30Result> {
  const engine = await getJplEngine();
  const { activations: personality, houses: personalityHouses } = calcAllBodiesAt(
    engine,
    birthUtc,
    'personality',
    lat,
    lng
  );
  // personality.Sun.longitudeDeg 為 raw double，可直接用於 88° 反推不損精度
  const designUtc = findDesignUtcDate(engine, birthUtc, personality.Sun.longitudeDeg);
  const { activations: design, houses: designHouses } = calcAllBodiesAt(
    engine,
    designUtc,
    'design',
    lat,
    lng
  );

  const activations30: PlanetaryActivation[] = [
    ...PLANET_ORDER_ALL.map((k) => personality[k]),
    ...PLANET_ORDER_ALL.map((k) => design[k]),
  ];

  return {
    birthUtcIso: birthUtc.toISOString(),
    designUtcIso: designUtc.toISOString(),
    personality,
    design,
    personalityHouses,
    designHouses,
    activations30,
  };
}
