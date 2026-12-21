import { CenterId, GATE_BY_NUMBER, GateInfo, RAVE_MANDALA_ORDER } from '../data/mandalaData';
import { DEFAULT_CITY, localDateTimeToUtc } from '../data/cities';
import { computeEphemeris30 } from './ephemeris';
import type { HousesData } from './jplEphemeris';
import {
  ActivationLayer,
  analyzeCanonicalBodygraph,
  analyzeDisplayBodygraph,
  buildNatalLayers,
} from './chartLayers';
import {
  CelestialBodyKey,
  DerivedBodygraphProps,
  PLANET_ORDER_ALL,
  PlanetaryActivation,
  PlanetToggles,
  ViewMode,
} from './hdCalculator';
import { buildRecordId, ChartRecordEntry, SavedActivationItem } from './chartRecords';

export interface SunActivation {
  gate: number;
  line: number;
  longitudeDeg: number;
  gateInfo: GateInfo;
}

export interface BirthInput {
  name?: string;
  birthDate: string; // YYYY-MM-DD
  birthTime: string; // HH:mm
  locationLabel?: string;
  timezone?: string; // IANA timezone, e.g. 'Asia/Taipei'
  lat?: number;
  lng?: number;
}

export interface ChartData {
  name: string;
  birthDate: string; // YYYY-MM-DD
  birthTime: string; // HH:mm
  locationLabel: string;
  timezone: string;
  lat: number;
  lng: number;
  timezoneOffsetHours: number;
  timezoneOffsetMinutes: number;
  birthUtcIso: string;
  designUtcIso: string;
  blackSun: SunActivation; // 個性太陽（意識／出生當下）
  redSun: SunActivation; // 設計太陽（無意識／出生前太陽退 88°）
  personality: Record<CelestialBodyKey, PlanetaryActivation> | null;
  design: Record<CelestialBodyKey, PlanetaryActivation> | null;
  /** 意識（出生當下）占星 12 宮位尖 */
  houses: HousesData | null;
  /** 無意識（設計時間）占星 12 宮位尖 */
  designHouses: HousesData | null;
  activations30: PlanetaryActivation[];
  /** N 層星體啟動模型（本命預設為 [natal-design, natal-personality]，可疊加流日/合盤/回歸/夢圖） */
  layers: ActivationLayer[];
  /** 不可變 Canonical 標準分析（固定 13 星體×2、不受 UI 開關影響，供存檔／統計／RAG／RPG 雷達使用） */
  canonicalDerived: DerivedBodygraphProps | null;
  /** 舊版相容欄位（建議 UI 改由 useDisplayDerived selector 衍生，勿直接覆寫） */
  derived: DerivedBodygraphProps | null;
  definedCenters: CenterId[];
  activeGates: number[];
  isFullEphemeris: boolean;
  ephemerisNote: string;
}

/**
 * 同步版簡化太陽黃經計算（僅作為 WASM 初始化完成前的即時首屏佔位）
 */
function calcSolarLongitudeDegFallback(utcDate: Date): number {
  const jd = utcDate.getTime() / 86400000 + 2440587.5;
  const n = jd - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const gDeg = (357.528 + 0.9856003 * n) % 360;
  const gRad = (gDeg * Math.PI) / 180;
  const lambda = L + 1.915 * Math.sin(gRad) + 0.02 * Math.sin(2 * gRad);
  return ((lambda % 360) + 360) % 360;
}

function longitudeToSunActivation(longitudeDeg: number): SunActivation {
  const offsetFromGate41 = (((longitudeDeg - 302.0) % 360) + 360) % 360;
  const gateIndex = Math.floor(offsetFromGate41 / 5.625) % 64;
  const withinGateDeg = offsetFromGate41 - gateIndex * 5.625;
  const line = Math.min(6, Math.floor(withinGateDeg / 0.9375) + 1);
  const gate = RAVE_MANDALA_ORDER[gateIndex];
  return {
    gate,
    line,
    longitudeDeg,
    gateInfo: GATE_BY_NUMBER[gate],
  };
}

/**
 * 同步版快速初算（首屏零阻塞用；完整 30 星體請呼叫 calculateFullChartAsync）
 */
export function calculateChart(
  birthDate: string,
  birthTime: string,
  timezoneOffsetHours = 8,
  name = '當下流日'
): ChartData {
  const [year, month, day] = birthDate.split('-').map(Number);
  const [hour, minute] = birthTime.split(':').map(Number);

  const utcMs =
    Date.UTC(year || 1993, (month || 9) - 1, day || 6, hour || 1, minute || 52) -
    timezoneOffsetHours * 3600 * 1000;
  const utcDate = new Date(utcMs);

  const blackLon = calcSolarLongitudeDegFallback(utcDate);
  const redLon = (((blackLon - 88.0) % 360) + 360) % 360;

  const blackSun = longitudeToSunActivation(blackLon);
  const redSun = longitudeToSunActivation(redLon);

  const blackEarthGate = RAVE_MANDALA_ORDER[(blackSun.gateInfo.wheelIndex + 32) % 64];
  const redEarthGate = RAVE_MANDALA_ORDER[(redSun.gateInfo.wheelIndex + 32) % 64];

  const activeGates = Array.from(
    new Set([blackSun.gate, redSun.gate, blackEarthGate, redEarthGate])
  );

  return {
    name,
    birthDate,
    birthTime,
    locationLabel: DEFAULT_CITY.label,
    timezone: DEFAULT_CITY.timezone,
    lat: DEFAULT_CITY.lat,
    lng: DEFAULT_CITY.lng,
    timezoneOffsetHours,
    timezoneOffsetMinutes: timezoneOffsetHours * 60,
    birthUtcIso: utcDate.toISOString(),
    designUtcIso: new Date(utcMs - 88.5 * 86400 * 1000).toISOString(),
    blackSun,
    redSun,
    personality: null,
    design: null,
    houses: null,
    designHouses: null,
    activations30: [],
    layers: [],
    canonicalDerived: null,
    derived: null,
    definedCenters: [blackSun.gateInfo.centerId, redSun.gateInfo.centerId],
    activeGates,
    isFullEphemeris: false,
    ephemerisNote: '正在載入 NASA JPL DE442s 星曆資料計算完整 30 筆天體…',
  };
}

/**
 * 完整 30 星體非同步算圖（NASA JPL DE442s + Horizons 凱龍靜態表 + IANA 歷史時區 DST + 88° 二分搜尋反推）
 */
export async function calculateFullChartAsync(
  input: BirthInput,
  viewMode: ViewMode = 1,
  toggles: PlanetToggles = { nodes: true, chiron: false, lilith: false, angles: false }
): Promise<ChartData> {
  const name = input.name?.trim() || '無名';
  const timezone = input.timezone || DEFAULT_CITY.timezone;
  const locationLabel = input.locationLabel || DEFAULT_CITY.label;
  const lat = input.lat ?? DEFAULT_CITY.lat;
  const lng = input.lng ?? DEFAULT_CITY.lng;

  const { utcDate, offsetMinutes } = localDateTimeToUtc(
    input.birthDate,
    input.birthTime,
    timezone
  );

  const ephem = await computeEphemeris30(utcDate, lat, lng);
  const canonicalDerived = analyzeCanonicalBodygraph(ephem.design, ephem.personality);
  const derived = analyzeDisplayBodygraph(ephem.design, ephem.personality, viewMode, toggles);
  const layers = buildNatalLayers({
    design: ephem.design,
    personality: ephem.personality,
    designUtcIso: ephem.designUtcIso,
    birthUtcIso: ephem.birthUtcIso,
    houses: ephem.personalityHouses,
    designHouses: ephem.designHouses,
    ownerId: 'primary',
    labelPrefix: name,
  });

  const blackSun: SunActivation = {
    gate: ephem.personality.Sun.gate,
    line: ephem.personality.Sun.line,
    longitudeDeg: ephem.personality.Sun.longitudeDeg,
    gateInfo: ephem.personality.Sun.gateInfo,
  };
  const redSun: SunActivation = {
    gate: ephem.design.Sun.gate,
    line: ephem.design.Sun.line,
    longitudeDeg: ephem.design.Sun.longitudeDeg,
    gateInfo: ephem.design.Sun.gateInfo,
  };

  return {
    name,
    birthDate: input.birthDate,
    birthTime: input.birthTime,
    locationLabel,
    timezone,
    lat,
    lng,
    timezoneOffsetHours: Number((offsetMinutes / 60).toFixed(2)),
    timezoneOffsetMinutes: offsetMinutes,
    birthUtcIso: ephem.birthUtcIso,
    designUtcIso: ephem.designUtcIso,
    blackSun,
    redSun,
    personality: ephem.personality,
    design: ephem.design,
    houses: ephem.personalityHouses,
    designHouses: ephem.designHouses,
    activations30: ephem.activations30,
    layers,
    canonicalDerived,
    derived,
    definedCenters: derived.definedCenters,
    activeGates: derived.activeGates,
    isFullEphemeris: true,
    ephemerisNote:
      'NASA JPL DE442s 星曆＋Horizons 凱龍表（公有領域）完整 30 筆天體，紅太陽以二分搜尋精確退 88°。',
  };
}

/** 將 ChartData 轉為可持久化的 30 筆歷史紀錄物件 */
export function chartDataToRecordEntry(chart: ChartData): ChartRecordEntry {
  const activations30: SavedActivationItem[] = chart.activations30.map((a) => ({
    side: a.side,
    body: a.body,
    gate: a.gate,
    line: a.line,
    color: a.color,
    tone: a.tone,
    base: a.base,
    longitudeDeg: a.longitudeDeg,
    speedDegPerDay: a.speedDegPerDay,
    isRetrograde: a.isRetrograde,
    fixingState: a.fixingState,
  }));

  // 存檔摘要一律採用不可變 Canonical 分析，不受 UI 視角或星體開關（如關閉南北交點）干擾
  const canonical = chart.canonicalDerived ?? chart.derived;

  return {
    id: buildRecordId(chart.name, chart.birthDate, chart.birthTime, chart.timezone),
    name: chart.name,
    birthDate: chart.birthDate,
    birthTime: chart.birthTime,
    locationLabel: chart.locationLabel,
    timezone: chart.timezone,
    lat: chart.lat,
    lng: chart.lng,
    timezoneOffsetMinutes: chart.timezoneOffsetMinutes,
    birthUtcIso: chart.birthUtcIso,
    designUtcIso: chart.designUtcIso,
    savedAt: new Date().toISOString(),
    summary: {
      Type: canonical?.Type || '-',
      Authority: canonical?.Authority || '-',
      Definition: canonical?.Definition || '-',
      Mode: canonical?.Mode || '-',
      Profile: canonical?.Profile || '-',
      CrossChinese: canonical?.CrossChinese || '-',
    },
    activations30,
    houses: chart.houses ?? undefined,
    designHouses: chart.designHouses ?? undefined,
  };
}

/** 從已存檔的 ChartRecordEntry 快速還原為完整 ChartData（免重跑星曆） */
export function recordEntryToChartData(
  record: ChartRecordEntry,
  viewMode: ViewMode = 1,
  toggles: PlanetToggles = { nodes: true, chiron: false, lilith: false, angles: false }
): ChartData {
  const personality = {} as Record<CelestialBodyKey, PlanetaryActivation>;
  const design = {} as Record<CelestialBodyKey, PlanetaryActivation>;

  for (const item of record.activations30) {
    const speed =
      typeof item.speedDegPerDay === 'number' && Number.isFinite(item.speedDegPerDay)
        ? item.speedDegPerDay
        : item.isRetrograde
          ? -0.1
          : 0.1;
    const full: PlanetaryActivation = {
      ...item,
      speedDegPerDay: speed,
      isRetrograde: speed < 0,
      gateInfo: GATE_BY_NUMBER[item.gate],
    };
    if (item.side === 'personality') {
      personality[item.body] = full;
    } else {
      design[item.body] = full;
    }
  }

  const activations30: PlanetaryActivation[] = [
    ...PLANET_ORDER_ALL.map((k) => personality[k]).filter(Boolean),
    ...PLANET_ORDER_ALL.map((k) => design[k]).filter(Boolean),
  ];

  const canonicalDerived = analyzeCanonicalBodygraph(design, personality);
  const derived = analyzeDisplayBodygraph(design, personality, viewMode, toggles);
  const layers = buildNatalLayers({
    design,
    personality,
    designUtcIso: record.designUtcIso,
    birthUtcIso: record.birthUtcIso,
    houses: record.houses ?? null,
    designHouses: record.designHouses ?? null,
    ownerId: 'primary',
    labelPrefix: record.name,
  });

  return {
    name: record.name,
    birthDate: record.birthDate,
    birthTime: record.birthTime,
    locationLabel: record.locationLabel,
    timezone: record.timezone,
    lat: record.lat,
    lng: record.lng,
    timezoneOffsetHours: Number((record.timezoneOffsetMinutes / 60).toFixed(2)),
    timezoneOffsetMinutes: record.timezoneOffsetMinutes,
    birthUtcIso: record.birthUtcIso,
    designUtcIso: record.designUtcIso,
    blackSun: {
      gate: personality.Sun.gate,
      line: personality.Sun.line,
      longitudeDeg: personality.Sun.longitudeDeg,
      gateInfo: personality.Sun.gateInfo,
    },
    redSun: {
      gate: design.Sun.gate,
      line: design.Sun.line,
      longitudeDeg: design.Sun.longitudeDeg,
      gateInfo: design.Sun.gateInfo,
    },
    personality,
    design,
    houses: record.houses ?? null,
    designHouses: record.designHouses ?? null,
    activations30,
    layers,
    canonicalDerived,
    derived,
    definedCenters: derived.definedCenters,
    activeGates: derived.activeGates,
    isFullEphemeris: true,
    ephemerisNote: '自已存檔的 NASA JPL 星曆 30 筆紀錄還原。',
  };
}
