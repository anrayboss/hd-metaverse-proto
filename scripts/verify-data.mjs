import fs from 'node:fs';
import path from 'node:path';

const dataPath = path.resolve(process.cwd(), 'src/data/mandalaData.ts');
const content = fs.readFileSync(dataPath, 'utf8');

const orderMatch = content.match(/export const RAVE_MANDALA_ORDER: number\[\] = \[([\s\S]*?)\];/);
if (!orderMatch) {
  console.error('FAIL: RAVE_MANDALA_ORDER not found');
  process.exit(1);
}

const gates = orderMatch[1]
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
  .map(Number);

const unique = new Set(gates);
if (gates.length !== 64 || unique.size !== 64) {
  console.error(`FAIL: Expected 64 unique gates, got length=${gates.length}, unique=${unique.size}`);
  process.exit(1);
}

for (let i = 1; i <= 64; i++) {
  if (!unique.has(i)) {
    console.error(`FAIL: Missing gate ${i} in RAVE_MANDALA_ORDER`);
    process.exit(1);
  }
  const metaRegex = new RegExp(`\\b${i}:\\s*\\[`);
  if (!metaRegex.test(content)) {
    console.error(`FAIL: Missing metadata for gate ${i}`);
    process.exit(1);
  }
}

console.log('PASS: All 64 Rave Mandala gates and metadata verified.');

// Verify all 192 Incarnation Crosses in crossNames.json match exact 4-gate tuples
const crossPath = path.resolve(process.cwd(), 'src/data/crossNames.json');
const crossNames = JSON.parse(fs.readFileSync(crossPath, 'utf8'));
const crossEntries = Object.entries(crossNames);
if (crossEntries.length !== 192) {
  console.error(`FAIL: Expected 192 Incarnation Crosses in crossNames.json, got ${crossEntries.length}`);
  process.exit(1);
}

let exactCount = 0;
const failures = [];
for (let i = 0; i < 64; i++) {
  const pSun = gates[i];
  const pEarth = gates[(i + 32) % 64];
  // 88° ≈ 15.644 gates: Right Angle (lines 1-4) spans -16 gates; Juxtaposition (4/1) & Left Angle (5-6) span -15 gates
  const dSunRA = gates[(i - 16 + 64) % 64];
  const dEarthRA = gates[(i - 16 + 32 + 64) % 64];
  const dSunLA = gates[(i - 15 + 64) % 64];
  const dEarthLA = gates[(i - 15 + 32 + 64) % 64];

  const cases = [
    ['Right Angle Cross', pSun, pEarth, dSunRA, dEarthRA],
    ['Juxtaposition Cross', pSun, pEarth, dSunLA, dEarthLA],
    ['Left Angle Cross', pSun, pEarth, dSunLA, dEarthLA],
  ];
  for (const [prefix, ps, pe, ds, de] of cases) {
    const needle = `(${ps}/${pe} | ${ds}/${de})`;
    const hit = crossEntries.find(([en]) => en.startsWith(prefix) && en.includes(needle));
    if (!hit) {
      failures.push(`${prefix} ${needle}`);
    } else {
      exactCount++;
    }
  }
}

if (failures.length > 0 || exactCount !== 192) {
  console.error(`FAIL: ${failures.length} Incarnation Crosses did not match exact:`, failures);
  process.exit(1);
}

console.log('PASS: All 192 Incarnation Crosses verified exact (192/192).');
