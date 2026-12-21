/**
 * Build compact commercial-safe binary ephemeris files (1899–2101) from:
 * 1. NASA JPL DE442s SPK kernel (de442s.bsp, US Gov Public Domain)
 * 2. NASA JPL Horizons 2060 Chiron apparent ecliptic-of-date table (US Gov Public Domain)
 *
 * Output:
 * - public/ephemeris/de442s-1900-2100.bin
 * - public/ephemeris/chiron-1900-2100.bin
 *
 * Binary format for de442s-1900-2100.bin (little-endian):
 *   Header (24 bytes):
 *     [0..4]   magic "HDJP"
 *     [4..8]   uint32 version = 1
 *     [8..12]  uint32 segmentCount
 *     [12..16] uint32 reserved = 0
 *     [16..24] float64 emrat = 81.3005682214972154
 *   Segment Table (segmentCount * 36 bytes):
 *     [0..4]   int32  target (NAIF ID: 1..10, 301)
 *     [4..8]   int32  center (NAIF ID: 0 or 3)
 *     [8..16]  float64 t0Sec (ET seconds past J2000 of first kept granule)
 *     [16..24] float64 intlenSec (granule duration in seconds)
 *     [24..28] uint32 nrec (number of granules)
 *     [28..32] uint32 ncoeff (Chebyshev coefficients per axis, including c0)
 *     [32..36] uint32 dataOffsetBytes (byte offset from start of file)
 *   Segment Data (for each granule, 3 axes X, Y, Z):
 *     c0: float64 (8 bytes)
 *     c1..c_{ncoeff-1}: float32 ((ncoeff - 1) * 4 bytes)
 *
 * Binary format for chiron-1900-2100.bin (little-endian):
 *   Header (24 bytes):
 *     [0..4]   magic "HDCH"
 *     [4..8]   uint32 version = 1
 *     [8..16]  float64 jdStart (UT Julian Day of sample 0)
 *     [16..20] float32 stepDays (5.0)
 *     [20..24] uint32 count
 *   Data (count * 4 bytes):
 *     int32 unwrapped apparent ecliptic longitude in micro-degrees (1e-6 deg)
 */

import fs from 'node:fs';
import path from 'node:path';

const SCRATCH_DIR =
  process.env.EPHEM_SRC_DIR ||
  'C:/Users/anray/.gemini/antigravity/brain/421c027c-f66e-4346-84aa-081186f84797/scratch';
const OUT_DIR = path.resolve(process.cwd(), 'public/ephemeris');

// Slice window: 1899-01-01 to 2101-01-01 (covers 1900–2100 including 88° pre-birth Design)
const JD_START = 2414655.5; // 1899-01-01 00:00 TDB
const JD_END = 2488435.5;   // 2101-01-01 00:00 TDB
const T0_SEC = (JD_START - 2451545.0) * 86400;
const T1_SEC = (JD_END - 2451545.0) * 86400;

// Exact DE442 Earth/Moon mass ratio (from JPL DE442 header)
const EMRAT = 81.3005682214972154;

// Targets to keep and max kept Chebyshev coefficients per axis (c0..c_{n-1}).
// 399 (Earth wrt EMB) is omitted because r_399 = -r_301 / EMRAT exactly.
const KEEP_TARGETS = new Map([
  [1, 11],   // Mercury (8d, orig 14 -> 11 gives < 0.0005")
  [2, 9],    // Venus (16d, orig 10 -> 9)
  [3, 10],   // Earth-Moon Barycenter (16d, orig 13 -> 10)
  [4, 9],    // Mars (32d, orig 11 -> 9)
  [5, 7],    // Jupiter (32d, orig 8 -> 7)
  [6, 6],    // Saturn (32d, orig 7 -> 6)
  [7, 5],    // Uranus (32d, orig 6 -> 5)
  [8, 5],    // Neptune (32d, orig 6 -> 5)
  [9, 5],    // Pluto (32d, orig 6 -> 5)
  [10, 9],   // Sun wrt SSB (16d, orig 11 -> 9)
  [301, 10], // Moon wrt EMB (4d, orig 13 -> 10)
]);

function buildDe442s() {
  const bspPath = path.join(SCRATCH_DIR, 'de442s.bsp');
  const buf = fs.readFileSync(bspPath);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

  const nd = dv.getInt32(8, true);
  const ni = dv.getInt32(12, true);
  const fward = dv.getInt32(76, true);
  const recordSize = 1024;
  const summaryDoubles = nd + Math.ceil(ni / 2);

  const segments = [];
  let rec = fward;
  while (rec !== 0) {
    const base = (rec - 1) * recordSize;
    const next = dv.getFloat64(base, true);
    const nsum = dv.getFloat64(base + 16, true);
    for (let i = 0; i < nsum; i++) {
      const off = base + 24 + i * summaryDoubles * 8;
      const target = dv.getInt32(off + 16, true);
      const center = dv.getInt32(off + 20, true);
      const spkType = dv.getInt32(off + 28, true);
      const startAddr = dv.getInt32(off + 32, true);
      const endAddr = dv.getInt32(off + 36, true);

      if (spkType !== 2 || !KEEP_TARGETS.has(target)) continue;

      const metaBase = (endAddr - 4) * 8;
      const init = dv.getFloat64(metaBase, true);
      const intlen = dv.getFloat64(metaBase + 8, true);
      const rsize = dv.getFloat64(metaBase + 16, true);
      const nrecTotal = dv.getFloat64(metaBase + 24, true);
      const origNcoeff = (rsize - 2) / 3;
      const keptNcoeff = Math.min(origNcoeff, KEEP_TARGETS.get(target));

      const firstIdx = Math.max(0, Math.floor((T0_SEC - init) / intlen));
      const lastIdx = Math.min(nrecTotal - 1, Math.ceil((T1_SEC - init) / intlen));
      const nrecKept = lastIdx - firstIdx + 1;
      const segT0 = init + firstIdx * intlen;

      // Measure max dropped tail sum (worst-case position residual in km)
      let maxTruncKm = 0;
      const axisBytes = 8 + (keptNcoeff - 1) * 4;
      const segBuf = Buffer.alloc(nrecKept * 3 * axisBytes);
      const segDv = new DataView(segBuf.buffer, segBuf.byteOffset, segBuf.byteLength);

      let writeOff = 0;
      for (let r = firstIdx; r <= lastIdx; r++) {
        const recDoubleStart = (startAddr - 1) + r * rsize;
        for (let axis = 0; axis < 3; axis++) {
          const coeffStart = (recDoubleStart + 2 + axis * origNcoeff) * 8;
          const c0 = dv.getFloat64(coeffStart, true);
          segDv.setFloat64(writeOff, c0, true);
          writeOff += 8;
          for (let k = 1; k < keptNcoeff; k++) {
            const ck = dv.getFloat64(coeffStart + k * 8, true);
            segDv.setFloat32(writeOff, ck, true);
            writeOff += 4;
          }
          let truncSum = 0;
          for (let k = keptNcoeff; k < origNcoeff; k++) {
            truncSum += Math.abs(dv.getFloat64(coeffStart + k * 8, true));
          }
          if (truncSum > maxTruncKm) maxTruncKm = truncSum;
        }
      }

      console.log(
        `  target=${String(target).padStart(3)} center=${center} nrec=${String(nrecKept).padStart(5)} ` +
        `ncoeff=${keptNcoeff}/${origNcoeff} size=${(segBuf.length / 1024).toFixed(1).padStart(6)} KB ` +
        `maxTrunc=${maxTruncKm.toFixed(4)} km`
      );

      segments.push({
        target,
        center,
        t0Sec: segT0,
        intlenSec: intlen,
        nrec: nrecKept,
        ncoeff: keptNcoeff,
        data: segBuf,
      });
    }
    rec = next;
  }

  // Sort segments by target ID for deterministic output
  segments.sort((a, b) => a.target - b.target);

  const headerSize = 24;
  const tableSize = segments.length * 36;
  // Align data start to 8 bytes
  const dataStart = Math.ceil((headerSize + tableSize) / 8) * 8;
  let totalSize = dataStart;
  for (const s of segments) {
    s.offset = totalSize;
    totalSize += s.data.length;
  }

  const out = Buffer.alloc(totalSize);
  const odv = new DataView(out.buffer, out.byteOffset, out.byteLength);
  out.write('HDJP', 0, 'ascii');
  odv.setUint32(4, 1, true);
  odv.setUint32(8, segments.length, true);
  odv.setUint32(12, 0, true);
  odv.setFloat64(16, EMRAT, true);

  let tblOff = headerSize;
  for (const s of segments) {
    odv.setInt32(tblOff, s.target, true);
    odv.setInt32(tblOff + 4, s.center, true);
    odv.setFloat64(tblOff + 8, s.t0Sec, true);
    odv.setFloat64(tblOff + 16, s.intlenSec, true);
    odv.setUint32(tblOff + 24, s.nrec, true);
    odv.setUint32(tblOff + 28, s.ncoeff, true);
    odv.setUint32(tblOff + 32, s.offset, true);
    tblOff += 36;
    s.data.copy(out, s.offset);
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const outPath = path.join(OUT_DIR, 'de442s-1900-2100.bin');
  fs.writeFileSync(outPath, out);
  console.log(`✅ Wrote ${outPath} (${(out.length / 1024 / 1024).toFixed(2)} MB)`);
}

function buildChiron() {
  const raw = JSON.parse(fs.readFileSync(path.join(SCRATCH_DIR, 'chiron-raw.json'), 'utf8'));
  const { stepDays, lons } = raw;
  const jdStart = 2414655.5; // 1899-01-01 00:00 UT

  // Unwrap longitude monotonically so cubic interpolation never crosses 360->0 jump
  const unwrapped = new Array(lons.length);
  unwrapped[0] = lons[0];
  for (let i = 1; i < lons.length; i++) {
    let diff = lons[i] - lons[i - 1];
    if (diff > 180) diff -= 360;
    else if (diff < -180) diff += 360;
    unwrapped[i] = unwrapped[i - 1] + diff;
  }

  const out = Buffer.alloc(24 + unwrapped.length * 4);
  const odv = new DataView(out.buffer, out.byteOffset, out.byteLength);
  out.write('HDCH', 0, 'ascii');
  odv.setUint32(4, 1, true);
  odv.setFloat64(8, jdStart, true);
  odv.setFloat32(16, stepDays, true);
  odv.setUint32(20, unwrapped.length, true);
  for (let i = 0; i < unwrapped.length; i++) {
    odv.setInt32(24 + i * 4, Math.round(unwrapped[i] * 1e6), true);
  }

  const outPath = path.join(OUT_DIR, 'chiron-1900-2100.bin');
  fs.writeFileSync(outPath, out);
  console.log(`✅ Wrote ${outPath} (${(out.length / 1024).toFixed(1)} KB, ${unwrapped.length} samples)`);
}

console.log('Building NASA JPL DE442s (1899–2101) binary...');
buildDe442s();
console.log('Building NASA JPL Horizons Chiron (1899–2101) binary...');
buildChiron();
