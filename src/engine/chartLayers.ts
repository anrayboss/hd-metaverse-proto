/**
 * Multi-Layer Chart Model (ActivationLayer[]) & Canonical / Display Analysis Separation
 *
 * - Unifies natal, transit, composite/connection, solar/saturn return, and dream charts
 *   under a single N-layer `ActivationLayer[]` abstraction.
 * - Tracks per-gate `gateHits` across layers/owners to derive composite channel relations
 *   (electromagnetic, companionship, compromise, dominance).
 * - Strictly separates Canonical analysis (immutable standard 13-body × 2 rules for storage,
 *   stats, RAG, RPG radar, and sharing) from Display analysis (UI viewMode & planetToggles).
 */
import { CenterId, CHANNELS, ChannelInfo } from '../data/mandalaData';
import {
  ActivationSide,
  analyzeBodygraph,
  CelestialBodyKey,
  DerivedBodygraphProps,
  GateActivationStatus,
  getBodygraphPlanetList,
  getModeByType,
  getStrategyByType,
  PlanetaryActivation,
  PlanetToggles,
  ViewMode,
} from './hdCalculator';
import type { HousesData } from './jplEphemeris';

export type LayerKind =
  | 'natal-design'
  | 'natal-personality'
  | 'transit'
  | 'return'
  | 'dream'
  | 'partner-design'
  | 'partner-personality';

export interface ActivationLayer {
  id: string;
  label: string;
  kind: LayerKind;
  side: ActivationSide;
  /** Logical owner identifier for composite / connection analysis (e.g. 'primary', 'partner-1', 'transit') */
  ownerId: string;
  utcIso: string;
  visible: boolean;
  activations: Record<CelestialBodyKey, PlanetaryActivation>;
  houses?: HousesData | null;
}

export interface GateHit {
  layerId: string;
  ownerId: string;
  kind: LayerKind;
  side: ActivationSide;
  body: CelestialBodyKey;
  line: number;
  color: number;
  tone: number;
  base: number;
}

export type ChannelRelationKind =
  | 'single'
  | 'electromagnetic'
  | 'companionship'
  | 'compromise'
  | 'dominance';

export interface ActiveChannelDetail {
  channel: ChannelInfo;
  relation: ChannelRelationKind;
  /** Owners contributing at least one gate to this channel */
  owners: string[];
}

export interface MultiLayerAnalysisResult {
  gateHits: Record<number, GateHit[]>;
  gateStatus: Record<number, GateActivationStatus>;
  activeGates: number[];
  activeChannels: ChannelInfo[];
  channelDetails: ActiveChannelDetail[];
  definedCenters: CenterId[];
  Type: string;
  Authority: string;
  Definition: string;
  Strategy: string;
  Mode: string;
}

/**
 * Immutable Canonical planet toggle rules:
 * Standard Human Design 13 core bodies (Sun..Pluto + True Nodes), excluding Chiron, Lilith, Angles.
 * NEVER affected by UI display switches.
 */
export const CANONICAL_PLANET_TOGGLES: Readonly<PlanetToggles> = Object.freeze({
  nodes: true,
  chiron: false,
  lilith: false,
  angles: false,
});

const MOTORS: CenterId[] = ['root', 'sacral', 'solar', 'ego'];

function checkMotorToThroat(
  definedCenters: Set<CenterId>,
  pairs: Array<[CenterId, CenterId]>
): boolean {
  if (!definedCenters.has('throat')) return false;
  const adj: Partial<Record<CenterId, CenterId[]>> = {};
  for (const [c1, c2] of pairs) {
    if (!adj[c1]) adj[c1] = [];
    if (!adj[c2]) adj[c2] = [];
    adj[c1]!.push(c2);
    adj[c2]!.push(c1);
  }
  const queue: CenterId[] = ['throat'];
  const visited = new Set<CenterId>(['throat']);
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (MOTORS.includes(curr)) return true;
    for (const next of adj[curr] || []) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return false;
}

function calculateDefinition(
  definedCenters: Set<CenterId>,
  pairs: Array<[CenterId, CenterId]>
): string {
  if (definedCenters.size === 0) return 'No Definition';
  const adj: Partial<Record<CenterId, CenterId[]>> = {};
  definedCenters.forEach((c) => {
    adj[c] = [];
  });
  for (const [c1, c2] of pairs) {
    adj[c1]?.push(c2);
    adj[c2]?.push(c1);
  }
  const visited = new Set<CenterId>();
  let clusters = 0;
  for (const center of definedCenters) {
    if (!visited.has(center)) {
      clusters++;
      const q: CenterId[] = [center];
      visited.add(center);
      while (q.length > 0) {
        const u = q.shift()!;
        for (const v of adj[u] || []) {
          if (!visited.has(v)) {
            visited.add(v);
            q.push(v);
          }
        }
      }
    }
  }
  if (clusters === 1) return 'Single Definition';
  if (clusters === 2) return 'Split Definition';
  if (clusters === 3) return 'Triple Split Definition';
  if (clusters >= 4) return 'Quadruple Split Definition';
  return 'Single Definition';
}

function determineType(definedCenters: Set<CenterId>, hasMotorToThroat: boolean): string {
  if (definedCenters.size === 0) return 'Reflector';
  if (definedCenters.has('sacral')) {
    return hasMotorToThroat ? 'Manifesting Generator' : 'Generator';
  }
  return hasMotorToThroat ? 'Manifestor' : 'Projector';
}

function determineAuthority(definedCenters: Set<CenterId>): string {
  if (definedCenters.has('solar')) return 'Emotional - Solar Plexus';
  if (definedCenters.has('sacral')) return 'Sacral';
  if (definedCenters.has('spleen')) return 'Splenic';
  if (definedCenters.has('ego')) return 'Ego';
  if (definedCenters.has('g')) return 'Self Projected';
  if (definedCenters.size > 0) return 'Mental';
  return 'Lunar';
}

/**
 * Derive composite channel relation type from the distinct owners activating gates g1 & g2.
 */
function classifyChannelRelation(
  g1Owners: Set<string>,
  g2Owners: Set<string>,
  allOwners: Set<string>
): ChannelRelationKind {
  if (allOwners.size <= 1) return 'single';

  const ownerList = Array.from(allOwners);
  // Two-party (or primary vs overlay) relation classification
  let bothFull = 0;
  let oneFull = 0;
  let partialCount = 0;
  for (const owner of ownerList) {
    const has1 = g1Owners.has(owner);
    const has2 = g2Owners.has(owner);
    if (has1 && has2) {
      bothFull++;
      oneFull++;
    } else if (has1 || has2) {
      partialCount++;
    }
  }
  if (bothFull >= 2) return 'companionship';
  if (oneFull === 1 && partialCount >= 1) return 'compromise';
  if (oneFull === 1 && partialCount === 0) return 'dominance';
  return 'electromagnetic';
}

/**
 * Build standard 2-layer [natal-design, natal-personality] ActivationLayer[] from a natal chart.
 */
export function buildNatalLayers(params: {
  design: Record<CelestialBodyKey, PlanetaryActivation>;
  personality: Record<CelestialBodyKey, PlanetaryActivation>;
  designUtcIso: string;
  birthUtcIso: string;
  houses?: HousesData | null;
  designHouses?: HousesData | null;
  ownerId?: string;
  labelPrefix?: string;
}): ActivationLayer[] {
  const ownerId = params.ownerId ?? 'primary';
  const prefix = params.labelPrefix ? `${params.labelPrefix} ` : '';
  return [
    {
      id: `${ownerId}:design`,
      label: `${prefix}無意識 (Design)`,
      kind: ownerId === 'primary' ? 'natal-design' : 'partner-design',
      side: 'design',
      ownerId,
      utcIso: params.designUtcIso,
      visible: true,
      activations: params.design,
      houses: params.designHouses ?? null,
    },
    {
      id: `${ownerId}:personality`,
      label: `${prefix}意識 (Personality)`,
      kind: ownerId === 'primary' ? 'natal-personality' : 'partner-personality',
      side: 'personality',
      ownerId,
      utcIso: params.birthUtcIso,
      visible: true,
      activations: params.personality,
      houses: params.houses ?? null,
    },
  ];
}

/**
 * Analyze an arbitrary N-layer `ActivationLayer[]` stack (natal, transit composite,
 * 2-person connection, family/BG5, return, dream) into unified `gateHits`,
 * channel relation types, defined centers, Type, Authority, and Definition.
 */
export function analyzeLayers(
  layers: ActivationLayer[],
  toggles: PlanetToggles = CANONICAL_PLANET_TOGGLES
): MultiLayerAnalysisResult {
  const activePlanets = getBodygraphPlanetList(toggles);
  const gateHits: Record<number, GateHit[]> = {};
  const gateStatus: Record<number, GateActivationStatus> = {};
  const allOwners = new Set<string>();

  for (const layer of layers) {
    if (!layer.visible) continue;
    allOwners.add(layer.ownerId);
    for (const body of activePlanets) {
      const act = layer.activations[body];
      if (!act) continue;
      if (!gateHits[act.gate]) gateHits[act.gate] = [];
      gateHits[act.gate].push({
        layerId: layer.id,
        ownerId: layer.ownerId,
        kind: layer.kind,
        side: layer.side,
        body,
        line: act.line,
        color: act.color,
        tone: act.tone,
        base: act.base,
      });
      if (!gateStatus[act.gate]) gateStatus[act.gate] = { d: false, p: false };
      if (layer.side === 'design') gateStatus[act.gate].d = true;
      else gateStatus[act.gate].p = true;
    }
  }

  const activeGateSet = new Set<number>(Object.keys(gateHits).map(Number));
  const activeChannels: ChannelInfo[] = [];
  const channelDetails: ActiveChannelDetail[] = [];
  const definedCentersSet = new Set<CenterId>();
  const connectedPairs: Array<[CenterId, CenterId]> = [];

  for (const ch of CHANNELS) {
    const [g1, g2] = ch.gates;
    if (activeGateSet.has(g1) && activeGateSet.has(g2)) {
      activeChannels.push(ch);
      definedCentersSet.add(ch.centers[0]);
      definedCentersSet.add(ch.centers[1]);
      connectedPairs.push(ch.centers);

      const g1Owners = new Set((gateHits[g1] || []).map((h) => h.ownerId));
      const g2Owners = new Set((gateHits[g2] || []).map((h) => h.ownerId));
      const contributingOwners = Array.from(new Set([...g1Owners, ...g2Owners]));
      const relation = classifyChannelRelation(g1Owners, g2Owners, allOwners);
      channelDetails.push({
        channel: ch,
        relation,
        owners: contributingOwners,
      });
    }
  }

  const hasMotorToThroat = checkMotorToThroat(definedCentersSet, connectedPairs);
  const Type = determineType(definedCentersSet, hasMotorToThroat);
  const Authority = determineAuthority(definedCentersSet);
  const Definition = calculateDefinition(definedCentersSet, connectedPairs);

  return {
    gateHits,
    gateStatus,
    activeGates: Array.from(activeGateSet).sort((a, b) => a - b),
    activeChannels,
    channelDetails,
    definedCenters: Array.from(definedCentersSet),
    Type,
    Authority,
    Definition,
    Strategy: getStrategyByType(Type),
    Mode: getModeByType(Type),
  };
}

/**
 * Canonical Bodygraph Analysis (壹-2):
 * Always uses Combined (viewMode = 1) + standard 13 core bodies (CANONICAL_PLANET_TOGGLES).
 * Never mutates when the user toggles UI switches (nodes/chiron/viewMode).
 * Source of truth for saved records, statistics, RAG, RPG radar, and share links.
 */
export function analyzeCanonicalBodygraph(
  design: Record<CelestialBodyKey, PlanetaryActivation>,
  personality: Record<CelestialBodyKey, PlanetaryActivation>
): DerivedBodygraphProps {
  return analyzeBodygraph(design, personality, 1, CANONICAL_PLANET_TOGGLES);
}

/**
 * Display Bodygraph Analysis (壹-2):
 * Pure UI-facing derivation driven by current `viewMode` and `planetToggles`.
 * Intended to be called via memoized selector, never persisted into canonical records.
 */
export function analyzeDisplayBodygraph(
  design: Record<CelestialBodyKey, PlanetaryActivation>,
  personality: Record<CelestialBodyKey, PlanetaryActivation>,
  viewMode: ViewMode,
  toggles: PlanetToggles
): DerivedBodygraphProps {
  return analyzeBodygraph(design, personality, viewMode, toggles);
}
