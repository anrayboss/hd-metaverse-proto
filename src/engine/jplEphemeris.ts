/**
 * Pure TypeScript NASA JPL DE442s + Horizons Chiron Ephemeris Engine
 *
 * Commercial-safe, zero-GPL, zero-WASM implementation using:
 * - NASA JPL DE442s SPK Type 2 Chebyshev data (1899–2101, US Gov Public Domain)
 * - NASA JPL Horizons 2060 Chiron apparent ecliptic table (1899–2101, US Gov Public Domain)
 * - IAU 2006 Fukushima-Williams precession (Capitaine et al. 2003)
 * - IAU 2000B truncated lunisolar nutation
 * - NASA GSFC Espenak & Meeus Delta-T polynomials
 * - Chapront / Meeus mean lunar apogee (Black Moon Lilith)
 */

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const ARCSEC2RAD = Math.PI / (180 * 3600);
const C_KM_PER_SEC = 299792.458;
const J2000_JD = 2451545.0;
const SEC_PER_DAY = 86400;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface StateVec {
  pos: Vec3;
  vel: Vec3;
}

interface SpkSegment {
  target: number;
  center: number;
  t0Sec: number;
  intlenSec: number;
  nrec: number;
  ncoeff: number;
  dataOffset: number;
  axisBytes: number;
  recBytes: number;
}

interface De442sData {
  dv: DataView;
  emrat: number;
  segments: Map<number, SpkSegment>;
}

interface ChironData {
  jdStart: number;
  stepDays: number;
  count: number;
  values: Int32Array;
}

export interface JplEphemerisEngine {
  de442s: De442sData;
  chiron: ChironData;
}

function normDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export function dateToJulianDayUt(utcDate: Date): number {
  return utcDate.getTime() / 86400000 + 2440587.5;
}

/**
 * Delta-T (TT - UT1) in seconds, NASA GSFC Espenak & Meeus polynomials (Public Domain).
 */
export function deltaTSeconds(jdUt: number): number {
  const y = 2000.0 + (jdUt - J2000_JD) / 365.25;
  if (y < 1900) {
    const t = (y - 1860) / 100;
    return 7.62 + 57.37 * t - 2517.54 * t * t + 16806.68 * t ** 3 - 44736.24 * t ** 4;
  }
  if (y < 1920) {
    const t = y - 1900;
    return -2.79 + 1.494119 * t - 0.0598939 * t ** 2 + 0.0061966 * t ** 3 - 0.000197 * t ** 4;
  }
  if (y < 1941) {
    const t = y - 1920;
    return 21.20 + 0.84493 * t - 0.076100 * t ** 2 + 0.0020936 * t ** 3;
  }
  if (y < 1961) {
    const t = y - 1950;
    return 29.07 + 0.407 * t - t ** 2 / 233 + t ** 3 / 2547;
  }
  if (y < 1986) {
    const t = y - 1975;
    return 45.45 + 1.067 * t - t ** 2 / 260 - t ** 3 / 718;
  }
  if (y < 2005) {
    const t = y - 2000;
    return (
      63.86 +
      0.3345 * t -
      0.060374 * t ** 2 +
      0.0017275 * t ** 3 +
      0.000651814 * t ** 4 +
      0.00002373599 * t ** 5
    );
  }
  // USNO / IERS observed Delta-T (2005–2026, Public Domain) with piecewise linear interpolation
  if (y <= 2027) {
    const pts: readonly [number, number][] = [
      [2005, 64.69],
      [2010, 66.07],
      [2015, 67.64],
      [2018, 68.97],
      [2020, 69.36],
      [2023, 69.18],
      [2026, 69.25],
      [2027, 69.35],
    ];
    for (let i = 0; i < pts.length - 1; i++) {
      if (y <= pts[i + 1][0]) {
        const f = (y - pts[i][0]) / (pts[i + 1][0] - pts[i][0]);
        return pts[i][1] + f * (pts[i + 1][1] - pts[i][1]);
      }
    }
  }
  if (y < 2050) {
    // Smooth continuation from 2027 (69.35s) toward ~78s at 2050
    const t = y - 2027;
    return 69.35 + 0.30 * t + 0.0035 * t * t;
  }
  const t = (y - 1820) / 100;
  return -20 + 32 * t * t - 0.5628 * (2150 - y);
}

/**
 * Parse compact de442s-1900-2100.bin (magic "HDJP")
 */
export function parseDe442sBuffer(buffer: ArrayBuffer): De442sData {
  const dv = new DataView(buffer);
  const magic =
    String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== 'HDJP') {
    throw new Error(`Invalid DE442s binary magic: ${magic}`);
  }
  const version = dv.getUint32(4, true);
  if (version !== 1) {
    throw new Error(`Unsupported DE442s binary version: ${version}`);
  }
  const segCount = dv.getUint32(8, true);
  const emrat = dv.getFloat64(16, true);
  const segments = new Map<number, SpkSegment>();

  let off = 24;
  for (let i = 0; i < segCount; i++) {
    const target = dv.getInt32(off, true);
    const center = dv.getInt32(off + 4, true);
    const t0Sec = dv.getFloat64(off + 8, true);
    const intlenSec = dv.getFloat64(off + 16, true);
    const nrec = dv.getUint32(off + 24, true);
    const ncoeff = dv.getUint32(off + 28, true);
    const dataOffset = dv.getUint32(off + 32, true);
    const axisBytes = 8 + (ncoeff - 1) * 4;
    segments.set(target, {
      target,
      center,
      t0Sec,
      intlenSec,
      nrec,
      ncoeff,
      dataOffset,
      axisBytes,
      recBytes: axisBytes * 3,
    });
    off += 36;
  }

  return { dv, emrat, segments };
}

/**
 * Parse compact chiron-1900-2100.bin (magic "HDCH")
 */
export function parseChironBuffer(buffer: ArrayBuffer): ChironData {
  const dv = new DataView(buffer);
  const magic =
    String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== 'HDCH') {
    throw new Error(`Invalid Chiron binary magic: ${magic}`);
  }
  const jdStart = dv.getFloat64(8, true);
  const stepDays = dv.getFloat32(16, true);
  const count = dv.getUint32(20, true);
  const values = new Int32Array(buffer, 24, count);
  return { jdStart, stepDays, count, values };
}

/**
 * Evaluate Chebyshev position (km) and velocity (km/s) for a segment at ET seconds past J2000.
 */
function evalSegment(de: De442sData, target: number, etSec: number): StateVec {
  const seg = de.segments.get(target);
  if (!seg) throw new Error(`Missing JPL DE442s segment for target ${target}`);

  let idx = Math.floor((etSec - seg.t0Sec) / seg.intlenSec);
  if (idx < 0) idx = 0;
  else if (idx >= seg.nrec) idx = seg.nrec - 1;

  const recStartSec = seg.t0Sec + idx * seg.intlenSec;
  const tau = (2 * (etSec - recStartSec)) / seg.intlenSec - 1;
  const velScale = 2 / seg.intlenSec;
  const n = seg.ncoeff;

  // Chebyshev basis T_k(tau) and derivative U_k(tau) = dT_k/dtau
  const T = new Float64Array(n);
  const U = new Float64Array(n);
  T[0] = 1;
  U[0] = 0;
  if (n > 1) {
    T[1] = tau;
    U[1] = 1;
  }
  for (let k = 2; k < n; k++) {
    T[k] = 2 * tau * T[k - 1] - T[k - 2];
    U[k] = 2 * tau * U[k - 1] - U[k - 2] + 2 * T[k - 1];
  }

  const dv = de.dv;
  const recBase = seg.dataOffset + idx * seg.recBytes;
  const pos = [0, 0, 0];
  const vel = [0, 0, 0];

  for (let axis = 0; axis < 3; axis++) {
    let off = recBase + axis * seg.axisBytes;
    const c0 = dv.getFloat64(off, true);
    off += 8;
    let p = c0;
    let v = 0;
    for (let k = 1; k < n; k++) {
      const ck = dv.getFloat32(off, true);
      off += 4;
      p += ck * T[k];
      v += ck * U[k];
    }
    pos[axis] = p;
    vel[axis] = v * velScale;
  }

  return {
    pos: { x: pos[0], y: pos[1], z: pos[2] },
    vel: { x: vel[0], y: vel[1], z: vel[2] },
  };
}

/**
 * Earth SSB state and Moon-wrt-Earth state from EMB (3) and Moon-wrt-EMB (301).
 */
function getEarthAndMoonStates(de: De442sData, etSec: number): {
  earthSsb: StateVec;
  moonGeo: StateVec;
} {
  const emb = evalSegment(de, 3, etSec);
  const moonEmb = evalSegment(de, 301, etSec);
  const invEmrat = 1 / de.emrat;
  const geoScale = 1 + invEmrat;

  return {
    earthSsb: {
      pos: {
        x: emb.pos.x - moonEmb.pos.x * invEmrat,
        y: emb.pos.y - moonEmb.pos.y * invEmrat,
        z: emb.pos.z - moonEmb.pos.z * invEmrat,
      },
      vel: {
        x: emb.vel.x - moonEmb.vel.x * invEmrat,
        y: emb.vel.y - moonEmb.vel.y * invEmrat,
        z: emb.vel.z - moonEmb.vel.z * invEmrat,
      },
    },
    moonGeo: {
      pos: {
        x: moonEmb.pos.x * geoScale,
        y: moonEmb.pos.y * geoScale,
        z: moonEmb.pos.z * geoScale,
      },
      vel: {
        x: moonEmb.vel.x * geoScale,
        y: moonEmb.vel.y * geoScale,
        z: moonEmb.vel.z * geoScale,
      },
    },
  };
}

/**
 * IAU 2000B main lunisolar nutation terms (in 0.0001 arcsec, accurate to < 0.02").
 * Format: [l, l', F, D, Om, sinPsi0, sinPsiT, cosEps0, cosEpsT]
 */
const NUTATION_TERMS: readonly [
  number, number, number, number, number,
  number, number, number, number
][] = [
  [0, 0, 0, 0, 1, -172064.161, -174.666, 92052.331, 9.086],
  [0, 0, 2, -2, 2, -13170.906, -1.675, 5730.336, -3.015],
  [0, 0, 2, 0, 2, -2276.413, -0.234, 978.459, -0.485],
  [0, 0, 0, 0, 2, 2074.554, 0.207, -897.492, 0.470],
  [0, 1, 0, 0, 0, 1475.877, -3.633, 73.871, -0.184],
  [0, 1, 2, -2, 2, -516.821, 1.226, 224.386, -0.677],
  [1, 0, 0, 0, 0, 711.159, 0.073, -6.750, 0.0],
  [0, 0, 2, 0, 1, -387.298, -0.367, 200.728, 0.018],
  [1, 0, 2, 0, 2, -301.461, -0.036, 129.025, -0.063],
  [0, -1, 2, -2, 2, 215.829, -0.494, -95.929, 0.299],
  [0, 0, 2, -2, 1, 128.227, 0.137, -68.982, -0.009],
  [-1, 0, 2, 0, 2, 123.457, 0.011, -53.311, 0.032],
  [-1, 0, 0, 2, 0, 156.994, 0.010, -1.235, 0.0],
  [1, 0, 0, 0, 1, 63.110, 0.063, -33.228, 0.0],
  [-1, 0, 0, 0, 1, -57.976, -0.063, 31.429, 0.0],
  [-1, 0, 2, 2, 2, -59.641, -0.011, 25.543, -0.011],
  [1, 0, 2, 0, 1, -51.613, -0.042, 26.366, 0.0],
  [-2, 0, 2, 0, 1, 45.893, 0.050, -24.236, -0.010],
  [0, 0, 0, 2, 0, 63.384, 0.011, -1.220, 0.0],
  [0, 0, 2, 2, 2, -38.571, -0.001, 16.452, -0.011],
  [0, -2, 2, -2, 2, 32.481, 0.0, -13.870, 0.0],
  [-2, 0, 0, 2, 0, -47.722, 0.0, 0.477, 0.0],
  [2, 0, 2, 0, 2, -31.046, -0.001, 13.238, -0.011],
  [1, 0, 2, -2, 2, 28.593, 0.0, -12.338, 0.010],
  [-1, 0, 2, 0, 1, 20.441, 0.021, -10.758, 0.0],
  [2, 0, 0, 0, 0, 29.243, 0.0, -0.609, 0.0],
  [0, 0, 2, 0, 0, 25.887, 0.0, -0.550, 0.0],
  [0, 1, 0, 0, 1, -14.053, -0.025, 8.551, -0.002],
  [-1, 0, 0, 2, 1, 15.164, 0.010, -8.001, 0.0],
  [0, 2, 2, -2, 2, -15.794, 0.072, 6.850, -0.042],
  [0, 0, -2, 2, 0, 21.783, 0.0, -0.167, 0.0],
  [1, 0, 0, -2, 1, -12.873, -0.010, 6.953, 0.0],
  [0, -1, 0, 0, 1, -12.654, 0.011, 6.415, 0.0],
  [-1, 0, 2, 2, 1, -10.204, 0.0, 5.222, 0.0],
  [0, 2, 0, 0, 0, 16.707, -0.085, 0.168, -0.001],
];

/**
 * Compute IAU 2000B nutation (dPsi, dEps) in radians at Julian centuries T from J2000 (TDB).
 */
export function computeNutationRad(T: number): { dPsi: number; dEps: number } {
  const T2 = T * T;
  const T3 = T2 * T;
  // Fundamental Delaunay arguments (arcsec -> rad)
  const l = ((485868.249036 + 1717915923.2178 * T + 31.8792 * T2 + 0.051635 * T3) % 1296000) * ARCSEC2RAD;
  const lp = ((1287104.79305 + 129596581.0481 * T - 0.5532 * T2 + 0.000136 * T3) % 1296000) * ARCSEC2RAD;
  const F = ((335779.526232 + 1739527262.8478 * T - 12.7512 * T2 - 0.001037 * T3) % 1296000) * ARCSEC2RAD;
  const D = ((1072260.70369 + 1602961601.2090 * T - 6.3706 * T2 + 0.006593 * T3) % 1296000) * ARCSEC2RAD;
  const Om = ((450160.398036 - 6962890.5431 * T + 7.4722 * T2 + 0.007702 * T3) % 1296000) * ARCSEC2RAD;

  let dPsi = 0;
  let dEps = 0;
  for (let i = 0; i < NUTATION_TERMS.length; i++) {
    const t = NUTATION_TERMS[i];
    const arg = t[0] * l + t[1] * lp + t[2] * F + t[3] * D + t[4] * Om;
    dPsi += (t[5] + t[6] * T) * Math.sin(arg);
    dEps += (t[7] + t[8] * T) * Math.cos(arg);
  }
  // Convert from 0.0001 arcsec to radians
  return {
    dPsi: dPsi * 1e-4 * ARCSEC2RAD,
    dEps: dEps * 1e-4 * ARCSEC2RAD,
  };
}

/**
 * IAU 2006 Fukushima-Williams precession + frame bias + nutation matrix
 * transforming ICRF Cartesian vector directly into True Ecliptic & True Equinox of Date:
 *   M = R_z(-(psib + dPsi)) * R_x(phib) * R_z(gamb)
 */
interface EclipticFrame {
  m00: number; m01: number; m02: number;
  m10: number; m11: number; m12: number;
  m20: number; m21: number; m22: number;
  dPsi: number;
  dEps: number;
  epsTrue: number;
}

function buildTrueEclipticFrame(T: number): EclipticFrame {
  const T2 = T * T;
  const T3 = T2 * T;
  const T4 = T3 * T;

  // IAU 2006 Fukushima-Williams angles (Capitaine et al. 2003, SOFA iauPfw06) in radians
  const gamb =
    (-0.052928 + 10.556378 * T + 0.4932044 * T2 - 0.00031238 * T3 - 0.000002788 * T4) *
    ARCSEC2RAD;
  const phib =
    (84381.412819 - 46.811016 * T + 0.0511268 * T2 + 0.00053289 * T3 - 0.000000440 * T4) *
    ARCSEC2RAD;
  const psib =
    (-0.041775 + 5038.481484 * T + 1.5584175 * T2 - 0.00018522 * T3 - 0.000026452 * T4) *
    ARCSEC2RAD;
  const epsA =
    (84381.406 - 46.836769 * T - 0.0001831 * T2 + 0.00200340 * T3 - 0.000000576 * T4) *
    ARCSEC2RAD;

  const { dPsi, dEps } = computeNutationRad(T);
  const psiTrue = psib + dPsi;

  // M = R_z(-psiTrue) * R_x(phib) * R_z(gamb)
  // Recall R_z(a) rotates frame by +a: [cos a, sin a, 0; -sin a, cos a, 0; 0, 0, 1]
  // R_x(a) rotates frame by +a: [1, 0, 0; 0, cos a, sin a; 0, -sin a, cos a]
  const cg = Math.cos(gamb), sg = Math.sin(gamb);
  const cf = Math.cos(phib), sf = Math.sin(phib);
  const cp = Math.cos(-psiTrue), sp = Math.sin(-psiTrue);

  // First A = R_x(phib) * R_z(gamb)
  const a00 = cg,       a01 = sg,       a02 = 0;
  const a10 = -cf * sg, a11 = cf * cg,  a12 = sf;
  const a20 = sf * sg,  a21 = -sf * cg, a22 = cf;

  // Then M = R_z(-psiTrue) * A
  return {
    m00: cp * a00 + sp * a10,
    m01: cp * a01 + sp * a11,
    m02: cp * a02 + sp * a12,
    m10: -sp * a00 + cp * a10,
    m11: -sp * a01 + cp * a11,
    m12: -sp * a02 + cp * a12,
    m20: a20,
    m21: a21,
    m22: a22,
    dPsi,
    dEps,
    epsTrue: epsA + dEps,
  };
}

function rotateVec(f: EclipticFrame, v: Vec3): Vec3 {
  return {
    x: f.m00 * v.x + f.m01 * v.y + f.m02 * v.z,
    y: f.m10 * v.x + f.m11 * v.y + f.m12 * v.z,
    z: f.m20 * v.x + f.m21 * v.y + f.m22 * v.z,
  };
}

/**
 * Relativistic annual aberration for a unit direction vector u and observer velocity v (km/s).
 */
function applyAberration(u: Vec3, earthVelKmPerSec: Vec3): Vec3 {
  const vx = earthVelKmPerSec.x / C_KM_PER_SEC;
  const vy = earthVelKmPerSec.y / C_KM_PER_SEC;
  const vz = earthVelKmPerSec.z / C_KM_PER_SEC;
  const v2 = vx * vx + vy * vy + vz * vz;
  const invGamma = Math.sqrt(1 - v2);
  const uv = u.x * vx + u.y * vy + u.z * vz;
  const factor = uv / (1 + invGamma);
  const denom = 1 + uv;
  return {
    x: (u.x * invGamma + vx + factor * vx) / denom,
    y: (u.y * invGamma + vy + factor * vy) / denom,
    z: (u.z * invGamma + vz + factor * vz) / denom,
  };
}

/**
 * Compute apparent geocentric tropical ecliptic longitude (deg, [0, 360))
 * for NAIF target (1..10, or 301 for Moon) at Julian Day UT.
 */
export function calcJplBodyLongitude(
  de: De442sData,
  jdUt: number,
  naifTarget: number
): number {
  const dt = deltaTSeconds(jdUt);
  const jdTdb = jdUt + dt / SEC_PER_DAY;
  const etSec = (jdTdb - J2000_JD) * SEC_PER_DAY;
  const T = (jdTdb - J2000_JD) / 36525.0;
  const frame = buildTrueEclipticFrame(T);

  const { earthSsb, moonGeo } = getEarthAndMoonStates(de, etSec);

  let dirIcrf: Vec3;
  if (naifTarget === 301) {
    // Moon: geocentric light-time correction (Earth & Moon co-move around SSB)
    const dist = Math.hypot(moonGeo.pos.x, moonGeo.pos.y, moonGeo.pos.z);
    const tau = dist / C_KM_PER_SEC;
    dirIcrf = getEarthAndMoonStates(de, etSec - tau).moonGeo.pos;
  } else {
    // Sun (10) and Planets (1,2,4,5,6,7,8,9): 2-step light-time + annual aberration
    let tau = 0;
    let dx = 0, dy = 0, dz = 0;
    for (let iter = 0; iter < 3; iter++) {
      const targetPos = evalSegment(de, naifTarget, etSec - tau).pos;
      dx = targetPos.x - earthSsb.pos.x;
      dy = targetPos.y - earthSsb.pos.y;
      dz = targetPos.z - earthSsb.pos.z;
      const dist = Math.hypot(dx, dy, dz);
      tau = dist / C_KM_PER_SEC;
    }
    const dist = Math.hypot(dx, dy, dz);
    const unit: Vec3 = { x: dx / dist, y: dy / dist, z: dz / dist };
    dirIcrf = applyAberration(unit, earthSsb.vel);
  }

  const ecl = rotateVec(frame, dirIcrf);
  return normDeg(Math.atan2(ecl.y, ecl.x) * RAD2DEG);
}

/**
 * Compute apparent geocentric tropical ecliptic longitude and speed (deg/day)
 * via central finite difference (dt = 0.01 day).
 */
export function calcJplBodyLonAndSpeed(
  de: De442sData,
  jdUt: number,
  naifTarget: number
): { longitude: number; speed: number } {
  const dt = 0.01;
  const lon = calcJplBodyLongitude(de, jdUt, naifTarget);
  const lonPrev = calcJplBodyLongitude(de, jdUt - dt, naifTarget);
  const lonNext = calcJplBodyLongitude(de, jdUt + dt, naifTarget);
  let diff = lonNext - lonPrev;
  if (diff > 180) diff -= 360;
  else if (diff < -180) diff += 360;
  return {
    longitude: lon,
    speed: diff / (2 * dt),
  };
}

/**
 * Compute True Lunar Ascending Node (osculating geocentric orbital node on true ecliptic of date).
 * Matches Swiss Ephemeris SE_TRUE_NODE.
 */
export function calcTrueNodeLongitude(de: De442sData, jdUt: number): number {
  const dt = deltaTSeconds(jdUt);
  const jdTdb = jdUt + dt / SEC_PER_DAY;
  const etSec = (jdTdb - J2000_JD) * SEC_PER_DAY;
  const T = (jdTdb - J2000_JD) / 36525.0;
  const frame = buildTrueEclipticFrame(T);

  const { moonGeo } = getEarthAndMoonStates(de, etSec);
  const r = rotateVec(frame, moonGeo.pos);
  const v = rotateVec(frame, moonGeo.vel);

  // Orbital angular momentum h = r x v
  const hx = r.y * v.z - r.z * v.y;
  const hy = r.z * v.x - r.x * v.z;
  // Ascending node vector n = z_hat x h = (-hy, hx, 0)
  return normDeg(Math.atan2(hx, -hy) * RAD2DEG);
}

export function calcTrueNodeLonAndSpeed(
  de: De442sData,
  jdUt: number
): { longitude: number; speed: number } {
  const dt = 0.01;
  const lon = calcTrueNodeLongitude(de, jdUt);
  const lonPrev = calcTrueNodeLongitude(de, jdUt - dt);
  const lonNext = calcTrueNodeLongitude(de, jdUt + dt);
  let diff = lonNext - lonPrev;
  if (diff > 180) diff -= 360;
  else if (diff < -180) diff += 360;
  return { longitude: lon, speed: diff / (2 * dt) };
}

/**
 * Compute Mean Lunar Apogee (Black Moon Lilith, matching Swiss Ephemeris SE_MEAN_APOG).
 * Uses Chapront ELP2000-82B / Meeus mean lunar perigee + 180° + nutation in longitude.
 */
export function calcMeanLilithLonAndSpeed(jdUt: number): { longitude: number; speed: number } {
  const evalLon = (jd: number) => {
    const dt = deltaTSeconds(jd);
    const jdTdb = jd + dt / SEC_PER_DAY;
    const T = (jdTdb - J2000_JD) / 36525.0;
    const T2 = T * T;
    const T3 = T2 * T;
    const T4 = T3 * T;
    // Mean longitude of lunar perigee (varpi = Omega + omega) and ascending node (Omega)
    // Chapront / Simon et al. 1994 (ELP2000-82B)
    const perigee =
      83.3532430 +
      4069.0137111 * T -
      0.0103238 * T2 -
      T3 / 80053.0 +
      T4 / 18999000.0;
    const omegaNode =
      125.0445550 -
      1934.1361849 * T +
      0.0020762 * T2 +
      T3 / 467410.0 -
      T4 / 60616000.0;
    // Reduce mean apogee from inclined lunar orbit (i = 5.145396 deg) to ecliptic
    const argApogeeRad = (perigee + 180.0 - omegaNode) * DEG2RAD;
    const cosI = Math.cos(5.145396 * DEG2RAD);
    const eclApogee =
      omegaNode + Math.atan2(Math.sin(argApogeeRad) * cosI, Math.cos(argApogeeRad)) * RAD2DEG;
    const { dPsi } = computeNutationRad(T);
    return normDeg(eclApogee + dPsi * RAD2DEG);
  };
  const dt = 0.05;
  const lon = evalLon(jdUt);
  const prev = evalLon(jdUt - dt);
  const next = evalLon(jdUt + dt);
  let diff = next - prev;
  if (diff > 180) diff -= 360;
  else if (diff < -180) diff += 360;
  return { longitude: lon, speed: diff / (2 * dt) };
}

/**
 * Evaluate 2060 Chiron apparent ecliptic-of-date longitude & speed (deg/day)
 * from the static 1899–2101 NASA JPL Horizons table using 4-point cubic Lagrange interpolation.
 */
export function calcChironLonAndSpeed(
  chiron: ChironData,
  jdUt: number
): { longitude: number; speed: number } {
  const u = (jdUt - chiron.jdStart) / chiron.stepDays;
  const maxIdx = chiron.count - 1;
  let i1 = Math.floor(u);
  if (i1 < 1) i1 = 1;
  if (i1 > maxIdx - 2) i1 = maxIdx - 2;

  const s = u - i1; // typically in [0, 1]
  const y0 = chiron.values[i1 - 1] * 1e-6;
  const y1 = chiron.values[i1] * 1e-6;
  const y2 = chiron.values[i1 + 1] * 1e-6;
  const y3 = chiron.values[i1 + 2] * 1e-6;

  // 4-point Lagrange basis at nodes -1, 0, 1, 2
  const l0 = (-s * (s - 1) * (s - 2)) / 6;
  const l1 = ((s + 1) * (s - 1) * (s - 2)) / 2;
  const l2 = (-(s + 1) * s * (s - 2)) / 2;
  const l3 = ((s + 1) * s * (s - 1)) / 6;

  const lon = normDeg(l0 * y0 + l1 * y1 + l2 * y2 + l3 * y3);

  // Derivative wrt s
  const dl0 = -(3 * s * s - 6 * s + 2) / 6;
  const dl1 = (3 * s * s - 4 * s - 1) / 2;
  const dl2 = -(3 * s * s - 2 * s - 2) / 2;
  const dl3 = (3 * s * s - 1) / 6;
  const speed = (dl0 * y0 + dl1 * y1 + dl2 * y2 + dl3 * y3) / chiron.stepDays;

  return { longitude: lon, speed };
}

export interface HousesData {
  /** 'P' = Placidus, 'O' = Porphyry (fallback near polar circles) */
  system: 'P' | 'O';
  /** 12 house cusps in tropical ecliptic degrees [H1..H12] (0-indexed: cusps[0] = H1 = ASC, cusps[9] = H10 = MC) */
  cusps: number[];
  asc: number;
  mc: number;
}

/**
 * Compute Astrological Ascendant (ASC), Midheaven (MC), and 12 Placidus house cusps
 * in tropical ecliptic degrees from UT Julian Day and observer geographic latitude/longitude.
 * Falls back to Porphyry ('O') near polar circles where Placidus is mathematically undefined.
 */
export function calcHousesPlacidus(
  jdUt: number,
  latDeg: number,
  lngDeg: number
): HousesData {
  const dt = deltaTSeconds(jdUt);
  const jdTdb = jdUt + dt / SEC_PER_DAY;
  const T = (jdTdb - J2000_JD) / 36525.0;
  const frame = buildTrueEclipticFrame(T);

  // Earth Rotation Angle (IAU 2000) -> GMST (IAU 2006 Capitaine et al. 2003)
  const Du = jdUt - J2000_JD;
  const eraDeg = normDeg(360 * (0.779057273264 + 1.00273781191135448 * Du));
  const gmstArcsec =
    0.014506 +
    4612.156534 * T +
    1.3915817 * T * T -
    0.00000044 * T * T * T -
    0.000029956 * T ** 4;
  const gmstDeg = normDeg(eraDeg + gmstArcsec / 3600);

  // Equation of equinoxes: dPsi * cos(epsTrue)
  const eqEquinoxDeg = frame.dPsi * Math.cos(frame.epsTrue) * RAD2DEG;
  const ramcRad = normDeg(gmstDeg + eqEquinoxDeg + lngDeg) * DEG2RAD;
  const eps = frame.epsTrue;
  const latRad = latDeg * DEG2RAD;

  // MC = atan2(sin(RAMC), cos(RAMC) * cos(eps))
  const mc = normDeg(Math.atan2(Math.sin(ramcRad), Math.cos(ramcRad) * Math.cos(eps)) * RAD2DEG);

  // ASC = atan2(cos(RAMC), -(sin(RAMC) * cos(eps) + tan(lat) * sin(eps)))
  const asc = normDeg(
    Math.atan2(
      Math.cos(ramcRad),
      -(Math.sin(ramcRad) * Math.cos(eps) + Math.tan(latRad) * Math.sin(eps))
    ) * RAD2DEG
  );

  const dsc = normDeg(asc + 180);
  const ic = normDeg(mc + 180);

  const tanLatTanEps = Math.tan(latRad) * Math.tan(eps);
  const solvePlacidusCusp = (baseRa: number, frac: number, isDiurnal: boolean): number | null => {
    let ra = baseRa + (isDiurnal ? frac : -frac) * (Math.PI / 2);
    for (let iter = 0; iter < 20; iter++) {
      const sinAd = tanLatTanEps * Math.sin(ra);
      if (Math.abs(sinAd) >= 0.999999) return null;
      const ad = Math.asin(sinAd);
      const semiArc = isDiurnal ? Math.PI / 2 + ad : Math.PI / 2 - ad;
      const nextRa = baseRa + (isDiurnal ? frac * semiArc : -frac * semiArc);
      if (Math.abs(nextRa - ra) < 1e-11) {
        ra = nextRa;
        break;
      }
      ra = nextRa;
    }
    return normDeg(Math.atan2(Math.sin(ra), Math.cos(ra) * Math.cos(eps)) * RAD2DEG);
  };

  const h11 = solvePlacidusCusp(ramcRad, 1 / 3, true);
  const h12 = solvePlacidusCusp(ramcRad, 2 / 3, true);
  const h3 = solvePlacidusCusp(ramcRad + Math.PI, 1 / 3, false);
  const h2 = solvePlacidusCusp(ramcRad + Math.PI, 2 / 3, false);

  if (h11 !== null && h12 !== null && h2 !== null && h3 !== null) {
    return {
      system: 'P',
      cusps: [
        asc,
        h2,
        h3,
        ic,
        normDeg(h11 + 180),
        normDeg(h12 + 180),
        dsc,
        normDeg(h2 + 180),
        normDeg(h3 + 180),
        mc,
        h11,
        h12,
      ],
      asc,
      mc,
    };
  }

  // Polar fallback: Porphyry trisection of quadrants
  const span1 = normDeg(ic - asc);
  const span2 = normDeg(dsc - ic);
  const p2 = normDeg(asc + span1 / 3);
  const p3 = normDeg(asc + (2 * span1) / 3);
  const p5 = normDeg(ic + span2 / 3);
  const p6 = normDeg(ic + (2 * span2) / 3);
  return {
    system: 'O',
    cusps: [
      asc,
      p2,
      p3,
      ic,
      p5,
      p6,
      dsc,
      normDeg(p2 + 180),
      normDeg(p3 + 180),
      mc,
      normDeg(p5 + 180),
      normDeg(p6 + 180),
    ],
    asc,
    mc,
  };
}

/**
 * Compute Astrological Ascendant (ASC) and Midheaven (MC) in tropical ecliptic degrees
 * from UT Julian Day and observer geographic latitude/longitude (degrees, East positive).
 */
export function calcAscAndMc(
  jdUt: number,
  latDeg: number,
  lngDeg: number
): { asc: number; mc: number } {
  const { asc, mc } = calcHousesPlacidus(jdUt, latDeg, lngDeg);
  return { asc, mc };
}

export type SolvableBodyKey =
  | 'Sun'
  | 'Earth'
  | 'North Node'
  | 'South Node'
  | 'Moon'
  | 'Mercury'
  | 'Venus'
  | 'Mars'
  | 'Jupiter'
  | 'Saturn'
  | 'Uranus'
  | 'Neptune'
  | 'Pluto'
  | 'Chiron'
  | 'Lilith';

const DEFAULT_SCAN_STEP_DAYS: Record<SolvableBodyKey, number> = {
  Moon: 0.5,
  Sun: 2,
  Earth: 2,
  Mercury: 1.5,
  Venus: 2,
  Mars: 4,
  'North Node': 3,
  'South Node': 3,
  Lilith: 5,
  Jupiter: 12,
  Saturn: 15,
  Uranus: 25,
  Neptune: 30,
  Pluto: 30,
  Chiron: 15,
};

const NAIF_TARGET_BY_BODY: Partial<Record<SolvableBodyKey, number>> = {
  Sun: 10,
  Moon: 301,
  Mercury: 1,
  Venus: 2,
  Mars: 4,
  Jupiter: 5,
  Saturn: 6,
  Uranus: 7,
  Neptune: 8,
  Pluto: 9,
};

/**
 * Signed angular difference (a - b) in degrees within (-180, 180].
 */
export function signedAngleDiffDeg(a: number, b: number): number {
  let diff = (((a - b) % 360) + 540) % 360 - 180;
  if (diff === -180) diff = 180;
  return diff;
}

/**
 * Evaluate tropical ecliptic longitude (deg, [0, 360)) for any solvable celestial body at jdUt.
 */
export function calcBodyLongitudeByKey(
  engine: JplEphemerisEngine,
  jdUt: number,
  body: SolvableBodyKey
): number {
  if (body === 'Earth') {
    return normDeg(calcJplBodyLongitude(engine.de442s, jdUt, 10) + 180);
  }
  if (body === 'North Node') {
    return calcTrueNodeLongitude(engine.de442s, jdUt);
  }
  if (body === 'South Node') {
    return normDeg(calcTrueNodeLongitude(engine.de442s, jdUt) + 180);
  }
  if (body === 'Chiron') {
    return calcChironLonAndSpeed(engine.chiron, jdUt).longitude;
  }
  if (body === 'Lilith') {
    return calcMeanLilithLonAndSpeed(jdUt).longitude;
  }
  const naif = NAIF_TARGET_BY_BODY[body];
  if (naif === undefined) {
    throw new Error(`Unsupported solvable body: ${body}`);
  }
  return calcJplBodyLongitude(engine.de442s, jdUt, naif);
}

export interface FindTimeWhenOptions {
  /** Override scan step in days (default chosen per body speed) */
  stepDays?: number;
  /** Angular convergence tolerance in degrees (default 1e-6 deg ≈ 0.0036") */
  toleranceDeg?: number;
}

/**
 * Generic time-solver: find ALL UTC instants within [windowStartUtc, windowEndUtc]
 * when `body` crosses tropical ecliptic longitude `targetLonDeg`.
 *
 * Naturally supports:
 * - Pre-birth 88° Design Sun (1 hit)
 * - Solar Return (1 hit/year)
 * - Saturn Return / outer-planet transits with retrograde triple-pass (1 or 3 hits)
 * - Gate / Line ingress timing
 */
export function findTimeWhenSync(
  engine: JplEphemerisEngine,
  body: SolvableBodyKey,
  targetLonDeg: number,
  windowStartUtc: Date,
  windowEndUtc: Date,
  options: FindTimeWhenOptions = {}
): Date[] {
  const startMs = windowStartUtc.getTime();
  const endMs = windowEndUtc.getTime();
  if (!(endMs > startMs)) return [];

  const target = normDeg(targetLonDeg);
  const stepMs = (options.stepDays ?? DEFAULT_SCAN_STEP_DAYS[body] ?? 2) * 86400000;
  const tol = options.toleranceDeg ?? 1e-6;

  const evalDiff = (ms: number): number => {
    const jd = ms / 86400000 + 2440587.5;
    return signedAngleDiffDeg(calcBodyLongitudeByKey(engine, jd, body), target);
  };

  const results: Date[] = [];
  let t0 = startMs;
  let d0 = evalDiff(t0);

  if (Math.abs(d0) <= tol) {
    results.push(new Date(t0));
  }

  while (t0 < endMs) {
    const t1 = Math.min(endMs, t0 + stepMs);
    const d1 = evalDiff(t1);

    // Detect sign change while ignoring the ±180° antipodal branch cut
    if (d0 !== 0 && d1 !== 0 && ((d0 < 0 && d1 > 0) || (d0 > 0 && d1 < 0)) && Math.abs(d1 - d0) < 120) {
      let lo = t0;
      let hi = t1;
      let dLo = d0;
      for (let iter = 0; iter < 48; iter++) {
        const mid = (lo + hi) / 2;
        const dMid = evalDiff(mid);
        if (Math.abs(dMid) <= tol || hi - lo < 1) {
          lo = hi = mid;
          break;
        }
        if ((dLo < 0 && dMid < 0) || (dLo > 0 && dMid > 0)) {
          lo = mid;
          dLo = dMid;
        } else {
          hi = mid;
        }
      }
      const hitMs = (lo + hi) / 2;
      if (results.length === 0 || Math.abs(hitMs - results[results.length - 1].getTime()) > 1000) {
        results.push(new Date(hitMs));
      }
    } else if (Math.abs(d1) <= tol) {
      if (results.length === 0 || Math.abs(t1 - results[results.length - 1].getTime()) > 1000) {
        results.push(new Date(t1));
      }
    }

    t0 = t1;
    d0 = d1;
  }

  return results;
}
