import type { CSSProperties } from 'react';
import { UniverseScene } from './world/UniverseScene';
import { FlatChartStage } from './components/FlatChartStage';
import { HudOverlay } from './components/HudOverlay';
import { SceneStudioPanel } from './components/SceneStudioPanel';
import { IcebergSlider } from './components/IcebergSlider';
import { PlayerEyeMenu } from './components/PlayerEyeMenu';
import { IdleCinematicOverlay } from './components/IdleCinematicOverlay';
import { DevPerfHud } from './components/DevPerfHud';
import { IS_DEV_SERVER } from './utils/appMode';
import { useWorldStore } from './store/useWorldStore';
import { useSceneConfigStore } from './store/useSceneConfigStore';

export function App() {
  const theme = useWorldStore((s) => s.theme);
  const displayMode = useWorldStore((s) => s.displayMode);
  const isIdleCinematic = useWorldStore((s) => s.isIdleCinematic);
  const chartPanelFontSize = useSceneConfigStore((s) => s.config.chartPanelFontSize);

  const shellStyle = {
    '--chart-panel-zoom': (chartPanelFontSize / 13).toFixed(3),
  } as CSSProperties;

  return (
    <main
      className="app-shell"
      data-theme={theme}
      data-idle-cinematic={isIdleCinematic ? 'true' : 'false'}
      style={shellStyle}
    >
      {displayMode === 'universe-3d' ? <UniverseScene /> : <FlatChartStage />}
      <HudOverlay />
      <PlayerEyeMenu />
      <IcebergSlider />
      <SceneStudioPanel />
      {IS_DEV_SERVER && <DevPerfHud />}
      <IdleCinematicOverlay />
    </main>
  );
}

export default App;
