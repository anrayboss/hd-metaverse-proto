import type { CSSProperties } from 'react';
import { UniverseScene } from './world/UniverseScene';
import { FlatChartStage } from './components/FlatChartStage';
import { IcebergFlat2DView } from './components/IcebergFlat2DView';
import { HudOverlay } from './components/HudOverlay';
import { SceneStudioPanel } from './components/SceneStudioPanel';
import { PlayerEyeMenu } from './components/PlayerEyeMenu';
import { IdleCinematicOverlay } from './components/IdleCinematicOverlay';
import { DevPerfHud } from './components/DevPerfHud';
import { IS_DEV_SERVER } from './utils/appMode';
import { useWorldStore } from './store/useWorldStore';
import { useViewStore } from './store/useViewStore';
import { useSceneConfigStore } from './store/useSceneConfigStore';

export function App() {
  const theme = useWorldStore((s) => s.theme);
  const displayMode = useWorldStore((s) => s.displayMode);
  const icebergLevel = useViewStore((s) => s.icebergLevel);
  const isIdleCinematic = useWorldStore((s) => s.isIdleCinematic);
  const chartPanelFontSize = useSceneConfigStore((s) => s.config.chartPanelFontSize);

  const shellStyle = {
    '--chart-panel-zoom': (chartPanelFontSize / 13).toFixed(3),
  } as CSSProperties;

  const isFlatIceberg = displayMode === 'universe-3d' && (icebergLevel === 1 || icebergLevel === 2);

  return (
    <main
      className="app-shell"
      data-theme={theme}
      data-idle-cinematic={isIdleCinematic ? 'true' : 'false'}
      style={shellStyle}
    >
      {displayMode !== 'universe-3d' ? (
        <FlatChartStage />
      ) : isFlatIceberg ? (
        <IcebergFlat2DView />
      ) : (
        <UniverseScene />
      )}
      <HudOverlay />
      <PlayerEyeMenu />
      <SceneStudioPanel />
      {IS_DEV_SERVER && <DevPerfHud />}
      <IdleCinematicOverlay />
    </main>
  );
}

export default App;
