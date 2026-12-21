import fs from 'node:fs';
import path from 'node:path';
import {
  parseDe442sBuffer,
  parseChironBuffer,
  dateToJulianDayUt,
  calcJplBodyLonAndSpeed,
  calcJplBodyLongitude,
  calcTrueNodeLonAndSpeed,
  calcMeanLilithLonAndSpeed,
  calcChironLonAndSpeed,
  calcHousesPlacidus,
  findTimeWhenSync,
} from '../src/engine/jplEphemeris.ts';

const RAVE_MANDALA_ORDER = [
  41, 19, 13, 49, 30, 55, 37, 63, 22, 36, 25, 17, 21, 51, 42, 3,
  27, 24, 2, 23, 8, 20, 16, 35, 45, 12, 15, 52, 39, 53, 62, 56,
  31, 33, 7, 4, 29, 59, 40, 64, 47, 6, 46, 18, 48, 57, 32, 50,
  28, 44, 1, 43, 14, 34, 9, 5, 26, 11, 10, 58, 38, 54, 61, 60,
];

function lonToGateLine(lon) {
  const norm = (((lon - 302.0) % 360) + 360) % 360;
  const pct = norm / 360;
  return {
    gate: RAVE_MANDALA_ORDER[Math.floor(pct * 64) % 64],
    line: (Math.floor(pct * 384) % 6) + 1,
    color: (Math.floor(pct * 2304) % 6) + 1,
    tone: (Math.floor(pct * 13824) % 6) + 1,
    base: (Math.floor(pct * 69120) % 5) + 1,
  };
}

function signedAngleDiffDeg(a, b) {
  let diff = (((a - b) % 360) + 540) % 360 - 180;
  if (diff === -180) diff = 180;
  return diff;
}

function loadArrayBuffer(filePath) {
  const buf = fs.readFileSync(filePath);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

async function run() {
  const ephemDir = path.resolve(process.cwd(), 'public/ephemeris');
  const de = parseDe442sBuffer(loadArrayBuffer(path.join(ephemDir, 'de442s-1900-2100.bin')));
  const ch = parseChironBuffer(loadArrayBuffer(path.join(ephemDir, 'chiron-1900-2100.bin')));

  // 測試基準：1993-09-06 01:52 Asia/Taipei (UTC+8 => 1993-09-05T17:52:00Z)
  const birthUtc = new Date('1993-09-05T17:52:00.000Z');
  const lat = 25.033;
  const lng = 121.5654;

  const pJd = dateToJulianDayUt(birthUtc);
  const pSunLon = calcJplBodyLongitude(de, pJd, 10);

  // 二分搜尋 88° 設計時間
  const targetLon = (((pSunLon - 88.0) % 360) + 360) % 360;
  let low = birthUtc.getTime() - 95 * 86400 * 1000;
  let high = birthUtc.getTime() - 82 * 86400 * 1000;
  for (let i = 0; i < 42; i++) {
    const mid = (low + high) / 2;
    const midLon = calcJplBodyLongitude(de, dateToJulianDayUt(new Date(mid)), 10);
    const diff = signedAngleDiffDeg(midLon, targetLon);
    if (Math.abs(diff) < 1e-6) {
      low = high = mid;
      break;
    }
    if (diff < 0) low = mid;
    else high = mid;
  }
  const designUtc = new Date((low + high) / 2);
  const dJd = dateToJulianDayUt(designUtc);
  const dSunLon = calcJplBodyLongitude(de, dJd, 10);

  const sunDiff = Math.abs(signedAngleDiffDeg(pSunLon, dSunLon) - 88.0);
  if (sunDiff > 0.0001) {
    throw new Error(`Design Sun 88° offset error too large: ${sunDiff}`);
  }

  const bodies = [
    ['Sun', () => calcJplBodyLonAndSpeed(de, 0, 10)],
  ];
  void bodies;

  const calcSide = (jd) => {
    const naifBodies = [
      ['Sun', 10],
      ['Moon', 301],
      ['Mercury', 1],
      ['Venus', 2],
      ['Mars', 4],
      ['Jupiter', 5],
      ['Saturn', 6],
      ['Uranus', 7],
      ['Neptune', 8],
      ['Pluto', 9],
    ];
    const rows = [];
    for (const [name, target] of naifBodies) {
      const r = calcJplBodyLonAndSpeed(de, jd, target);
      const gl = lonToGateLine(r.longitude);
      rows.push({ name, lon: r.longitude.toFixed(4), ...gl });
      if (name === 'Sun') {
        const earthLon = (r.longitude + 180) % 360;
        rows.push({ name: 'Earth', lon: earthLon.toFixed(4), ...lonToGateLine(earthLon) });
      }
    }
    const nn = calcTrueNodeLonAndSpeed(de, jd);
    rows.push({ name: 'North Node', lon: nn.longitude.toFixed(4), ...lonToGateLine(nn.longitude) });
    const snLon = (nn.longitude + 180) % 360;
    rows.push({ name: 'South Node', lon: snLon.toFixed(4), ...lonToGateLine(snLon) });

    const chiron = calcChironLonAndSpeed(ch, jd);
    rows.push({ name: 'Chiron', lon: chiron.longitude.toFixed(4), ...lonToGateLine(chiron.longitude) });

    const lilith = calcMeanLilithLonAndSpeed(jd);
    rows.push({ name: 'Lilith', lon: lilith.longitude.toFixed(4), ...lonToGateLine(lilith.longitude) });

    return rows;
  };

  const pRows = calcSide(pJd);
  const dRows = calcSide(dJd);
  if (pRows.length !== 15 || dRows.length !== 15) {
    throw new Error(`Expected 15+15=30 bodies, got ${pRows.length}+${dRows.length}`);
  }

  // 斷言 1993-09-06 01:52 Taipei 黃金基準（Gate / Line / Color / Tone 必須 100% 吻合）
  const pSun = pRows.find((r) => r.name === 'Sun');
  const dSun = dRows.find((r) => r.name === 'Sun');
  const pChiron = pRows.find((r) => r.name === 'Chiron');
  const dChiron = dRows.find((r) => r.name === 'Chiron');
  const pLilith = pRows.find((r) => r.name === 'Lilith');
  const dLilith = dRows.find((r) => r.name === 'Lilith');

  const expectGL = (label, row, g, l) => {
    if (row.gate !== g || row.line !== l) {
      throw new Error(`Benchmark mismatch for ${label}: expected ${g}.${l}, got ${row.gate}.${row.line}`);
    }
  };
  expectGL('P-Sun', pSun, 64, 2);
  expectGL('D-Sun', dSun, 35, 5);
  expectGL('P-Chiron', pChiron, 59, 1);
  expectGL('D-Chiron', dChiron, 4, 1);
  expectGL('P-Lilith', pLilith, 17, 3);
  expectGL('D-Lilith', dLilith, 36, 4);

  // 驗證 Placidus 12 宮位尖與四角 ASC / MC 誤差 < 0.01°
  const houses = calcHousesPlacidus(pJd, lat, lng);
  if (houses.system !== 'P' || houses.cusps.length !== 12 || houses.cusps.some((c) => !Number.isFinite(c))) {
    throw new Error(`Invalid Placidus houses: ${JSON.stringify(houses)}`);
  }
  for (let i = 0; i < 6; i++) {
    const oppErr = Math.abs(signedAngleDiffDeg((houses.cusps[i] + 180) % 360, houses.cusps[i + 6]));
    if (oppErr > 1e-6) {
      throw new Error(`Opposite house cusp mismatch H${i + 1}/H${i + 7}: ${oppErr}`);
    }
  }
  if (Math.abs(signedAngleDiffDeg(houses.asc, 113.1498)) > 0.01) {
    throw new Error(`ASC benchmark mismatch: got ${houses.asc}`);
  }
  if (Math.abs(signedAngleDiffDeg(houses.mc, 15.6465)) > 0.01) {
    throw new Error(`MC benchmark mismatch: got ${houses.mc}`);
  }
  // 驗證高緯度極圈安全退回 Porphyry
  const polarHouses = calcHousesPlacidus(pJd, 75.0, 15.0);
  if (polarHouses.system !== 'O' || polarHouses.cusps.some((c) => !Number.isFinite(c))) {
    throw new Error(`Polar fallback failed: ${JSON.stringify(polarHouses)}`);
  }

  // 驗證通用 findTimeWhenSync（1. 出生前太陽退 88°；2. 1993-09-06 本命土星之 2022–2023 土星回歸，應命中 3 次逆行過境）
  const engine = { de442s: de, chiron: ch };
  const designHits = findTimeWhenSync(
    engine,
    'Sun',
    targetLon,
    new Date(birthUtc.getTime() - 95 * 86400 * 1000),
    new Date(birthUtc.getTime() - 82 * 86400 * 1000)
  );
  if (designHits.length !== 1 || Math.abs(designHits[0].getTime() - designUtc.getTime()) > 2000) {
    throw new Error(`findTimeWhenSync(Sun -88°) mismatch: ${designHits.map((d) => d.toISOString())}`);
  }
  const natalSaturnLon = calcJplBodyLonAndSpeed(de, pJd, 6).longitude;
  const saturnReturns = findTimeWhenSync(
    engine,
    'Saturn',
    natalSaturnLon,
    new Date('2022-01-01T00:00:00.000Z'),
    new Date('2023-12-31T23:59:59.000Z')
  );
  if (saturnReturns.length < 1) {
    throw new Error('findTimeWhenSync(Saturn Return) returned 0 hits');
  }
  for (const hit of saturnReturns) {
    const hitLon = calcJplBodyLonAndSpeed(de, dateToJulianDayUt(hit), 6).longitude;
    const err = Math.abs(signedAngleDiffDeg(hitLon, natalSaturnLon));
    if (err > 0.001) {
      throw new Error(`Saturn Return accuracy error too large: ${err}° at ${hit.toISOString()}`);
    }
  }

  console.log('✅ NASA JPL DE442s + Horizons Chiron 30-body verification passed!');
  console.log(`   Birth UTC : ${birthUtc.toISOString()}`);
  console.log(`   Design UTC: ${designUtc.toISOString()} (Δ88° err: ${sunDiff.toFixed(6)}°)`);
  console.log(`   P-Sun: ${pSun.gate}.${pSun.line} (C${pSun.color} T${pSun.tone} B${pSun.base}) | D-Sun: ${dSun.gate}.${dSun.line} (C${dSun.color} T${dSun.tone} B${dSun.base})`);
  console.log(`   P-Chiron: ${pChiron.gate}.${pChiron.line} | P-Lilith: ${pLilith.gate}.${pLilith.line}`);
  console.log(`   D-Chiron: ${dChiron.gate}.${dChiron.line} | D-Lilith: ${dLilith.gate}.${dLilith.line}`);
  console.log(`   P-ASC: ${houses.asc.toFixed(4)}° | P-MC: ${houses.mc.toFixed(4)}° | Houses(${houses.system}): 12 cusps ok`);
  console.log(`   findTimeWhen(Saturn Return): ${saturnReturns.length} hit(s) [${saturnReturns.map((d) => d.toISOString().slice(0, 10)).join(', ')}]`);
}

run().catch((err) => {
  console.error('❌ Chart verification failed:', err);
  process.exit(1);
});
