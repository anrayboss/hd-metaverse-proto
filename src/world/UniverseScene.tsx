import { Canvas } from '@react-three/fiber';
import { NeutrinoField } from './NeutrinoField';
import { MandalaRing3D } from './MandalaRing3D';
import { PhysiologyCorridors3D } from './PhysiologyCorridors3D';
import { BodyGraph3D } from './BodyGraph3D';
import { CameraRig } from './CameraRig';
import { PlayerAvatar } from './PlayerAvatar';
import { RulerOverlay } from './RulerOverlay';
import { getMandalaCenterZ, WorldMapPreview3D } from './WorldMapPreview3D';
import { TardisInteriorScene } from './TardisInteriorScene';
import { useWorldStore } from '../store/useWorldStore';
import { useSceneConfigStore } from '../store/useSceneConfigStore';

export function UniverseScene() {
  const clearSelection = useWorldStore((s) => s.clearSelection);
  const theme = useWorldStore((s) => s.theme);
  const interiorSpace = useWorldStore((s) => s.interiorSpace);
  const config = useSceneConfigStore((s) => s.config);
  const isInTardisInterior =
    interiorSpace?.type === 'center' || interiorSpace?.type === 'channel';
  const isLight = theme === 'light';
  const bg = isInTardisInterior ? '#0b1120' : isLight ? '#f4f7fb' : '#05070e';
  const mandalaCenterZ = getMandalaCenterZ(config.worldMapRadius);

  return (
    <div className="canvas-wrapper">
      <Canvas
        camera={{ position: [0, config.birdEyeHeight, mandalaCenterZ + 0.1], fov: 48, near: 0.05, far: 5000 }}
        gl={{ antialias: true, logarithmicDepthBuffer: true }}
        dpr={[1, 2]}
        onPointerMissed={() => clearSelection()}
      >
        <color attach="background" args={[bg]} />
        {!isInTardisInterior && (
          <fogExp2 attach="fog" args={[bg, isLight ? config.fogDensity : config.fogDensity * 2.5]} />
        )}

        {isInTardisInterior ? (
          <TardisInteriorScene />
        ) : (
          <>
            <ambientLight intensity={isLight ? config.ambientIntensity : config.ambientIntensity * 0.45} />
            <directionalLight
              position={[45, 130, mandalaCenterZ + 55]}
              intensity={isLight ? config.directionalIntensity : config.directionalIntensity * 0.85}
              color={isLight ? '#ffffff' : '#dbeafe'}
            />

            {/* 開放世界 1.5–2.0 km 地圖地面預覽線（世界原點 0,0,0 為中央自性廣場） */}
            <WorldMapPreview3D />

            {/* 3D 終極曼陀羅與人體圖（位於地圖六點鐘 +Z 方向，距地圖邊緣約 10 單位） */}
            <group position={[0, 0, mandalaCenterZ]}>
              <pointLight
                position={[0, 14, 0]}
                intensity={isLight ? config.centerPointLightIntensity : config.centerPointLightIntensity * 2.4}
                distance={58}
                color="#fde68a"
              />
              <NeutrinoField />
              <MandalaRing3D />
              <PhysiologyCorridors3D />
              <BodyGraph3D />
            </group>

            <PlayerAvatar />
          </>
        )}

        <RulerOverlay />
        <CameraRig />
      </Canvas>
    </div>
  );
}
