/**
 * Memoized Derived Chart Selectors (壹-1 & 壹-2)
 *
 * - Display-derived bodygraph analysis is NEVER stored mutably inside Zustand state.
 * - Derived purely from `(chart, viewMode, planetToggles)` with reference-stable memoization.
 * - Exposes both Canonical (immutable 13-body standard) and Display (UI toggle driven) results,
 *   plus a boolean flag `isDisplayDivergedFromCanonical` so UI can alert users if toggling
 *   planet switches changed the displayed Type / Authority / Definition.
 */
import { useMemo } from 'react';
import type { CenterId } from '../data/mandalaData';
import {
  ActivationLayer,
  analyzeDisplayBodygraph,
  analyzeLayers,
  MultiLayerAnalysisResult,
} from '../engine/chartLayers';
import type { DerivedBodygraphProps, PlanetToggles, ViewMode } from '../engine/hdCalculator';
import type { ChartData } from '../engine/hdChart';
import { useChartsStore } from './useChartsStore';
import { useViewStore } from './useViewStore';

export interface DisplayDerivedBundle {
  derived: DerivedBodygraphProps | null;
  canonicalDerived: DerivedBodygraphProps | null;
  activeGates: number[];
  definedCenters: CenterId[];
  /** True when current UI planetToggles (while in full 본命 viewMode=1) produce a different Type/Authority/Definition than Canonical */
  isDisplayDivergedFromCanonical: boolean;
}

// Lightweight single-entry memo cache for non-React callers (e.g. useWorldStore bridge)
let lastKey: {
  chart: ChartData | null;
  viewMode: ViewMode;
  nodes: boolean;
  chiron: boolean;
  lilith: boolean;
  angles: boolean;
} = {
  chart: null,
  viewMode: 1,
  nodes: true,
  chiron: false,
  lilith: false,
  angles: false,
};
let lastResult: DisplayDerivedBundle | null = null;

export function selectDisplayDerived(
  chart: ChartData,
  viewMode: ViewMode,
  toggles: PlanetToggles
): DisplayDerivedBundle {
  if (
    lastResult &&
    lastKey.chart === chart &&
    lastKey.viewMode === viewMode &&
    lastKey.nodes === toggles.nodes &&
    lastKey.chiron === toggles.chiron &&
    lastKey.lilith === toggles.lilith &&
    lastKey.angles === toggles.angles
  ) {
    return lastResult;
  }

  let derived: DerivedBodygraphProps | null = null;
  if (chart.design && chart.personality) {
    derived = analyzeDisplayBodygraph(chart.design, chart.personality, viewMode, toggles);
  }
  const canonicalDerived = chart.canonicalDerived ?? chart.derived;

  const isDisplayDivergedFromCanonical = Boolean(
    viewMode === 1 &&
      derived &&
      canonicalDerived &&
      (derived.Type !== canonicalDerived.Type ||
        derived.Authority !== canonicalDerived.Authority ||
        derived.Definition !== canonicalDerived.Definition)
  );

  const bundle: DisplayDerivedBundle = {
    derived,
    canonicalDerived,
    activeGates: derived ? derived.activeGates : chart.activeGates,
    definedCenters: derived ? derived.definedCenters : chart.definedCenters,
    isDisplayDivergedFromCanonical,
  };

  lastKey = {
    chart,
    viewMode,
    nodes: toggles.nodes,
    chiron: toggles.chiron,
    lilith: toggles.lilith,
    angles: toggles.angles,
  };
  lastResult = bundle;
  return bundle;
}

/**
 * React hook: subscribe to memoized Display + Canonical derived chart analysis.
 */
export function useDisplayDerived(): DisplayDerivedBundle {
  const chart = useChartsStore((s) => s.chart);
  const viewMode = useViewStore((s) => s.viewMode);
  const planetToggles = useViewStore((s) => s.planetToggles);

  return useMemo(
    () => selectDisplayDerived(chart, viewMode, planetToggles),
    [chart, viewMode, planetToggles]
  );
}

/**
 * React hook: read the immutable Canonical derived analysis (standard 13-body × 2).
 */
export function useCanonicalDerived(): DerivedBodygraphProps | null {
  return useChartsStore((s) => s.chart.canonicalDerived ?? s.chart.derived);
}

/**
 * React hook: combine primary chart layers (filtered by viewMode) + overlayLayers
 * into a unified N-layer stack and analyze composite gateHits / channel relations.
 */
export function useMultiLayerAnalysis(): {
  layers: ActivationLayer[];
  analysis: MultiLayerAnalysisResult | null;
} {
  const chartLayers = useChartsStore((s) => s.chart.layers);
  const overlayLayers = useChartsStore((s) => s.overlayLayers);
  const viewMode = useViewStore((s) => s.viewMode);
  const planetToggles = useViewStore((s) => s.planetToggles);

  return useMemo(() => {
    const primaryFiltered = chartLayers.map((l) => ({
      ...l,
      visible:
        l.visible &&
        (viewMode === 1 ||
          (viewMode === 0 && l.side === 'design') ||
          (viewMode === 2 && l.side === 'personality')),
    }));
    const layers = [...primaryFiltered, ...overlayLayers];
    if (layers.length === 0) return { layers, analysis: null };
    return {
      layers,
      analysis: analyzeLayers(layers, planetToggles),
    };
  }, [chartLayers, overlayLayers, viewMode, planetToggles]);
}
