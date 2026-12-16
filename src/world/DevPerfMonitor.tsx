import { useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Perf } from 'r3f-perf';
import * as THREE from 'three';
import { avatarState } from './avatarState';
import { useSceneConfigStore } from '../store/useSceneConfigStore';
import {
  devPerfMetrics,
  getR3fPerfEnabled,
  IS_DEV_SERVER,
  subscribeR3fPerf,
} from '../utils/appMode';

/**
 * 開發者專用 3D 效能採樣器與 r3f-perf 掛載點（僅於 IS_DEV_SERVER 啟用）
 * 採 200ms 批次採樣寫入 devPerfMetrics，避免觸發 React 重繪影響量測精度
 */
export function DevPerfMonitor() {
  const { gl, camera } = useThree();
  const birdEyeHeight = useSceneConfigStore((s) => s.config.birdEyeHeight);
  const [showR3fPerf, setShowR3fPerf] = useState(getR3fPerfEnabled);

  const frameCountRef = useRef(0);
  const lastSampleTimeRef = useRef(performance.now());

  useEffect(() => subscribeR3fPerf(setShowR3fPerf), []);

  useFrame(() => {
    if (!IS_DEV_SERVER) return;
    frameCountRef.current += 1;
    const now = performance.now();
    const elapsed = now - lastSampleTimeRef.current;
    if (elapsed < 200) return;

    const fps = Math.round((frameCountRef.current * 1000) / elapsed);
    frameCountRef.current = 0;
    lastSampleTimeRef.current = now;

    const info = gl.info.render;
    const isPersp = (camera as THREE.PerspectiveCamera).isPerspectiveCamera;
    const fov = isPersp ? (camera as THREE.PerspectiveCamera).fov : 0;
    const baseHeight = Math.max(10, birdEyeHeight);
    const camHeight = Math.max(2, Math.abs(camera.position.y));
    // 視角縮放%：以預設鳥瞰高度與 FoV=48° 為 100% 基準
    const fovFactor = fov > 0 ? 48 / fov : 1;
    const zoomPct = Math.round((baseHeight / camHeight) * fovFactor * 100);

    devPerfMetrics.fps = fps;
    devPerfMetrics.drawCalls = info.calls;
    devPerfMetrics.triangles = info.triangles;
    devPerfMetrics.fov = fov;
    devPerfMetrics.zoomPct = zoomPct;
    devPerfMetrics.camX = camera.position.x;
    devPerfMetrics.camY = camera.position.y;
    devPerfMetrics.camZ = camera.position.z;
    devPerfMetrics.posX = avatarState.position.x;
    devPerfMetrics.posY = avatarState.position.y;
    devPerfMetrics.posZ = avatarState.position.z;
    devPerfMetrics.modeLabel = '3D';
  });

  if (!IS_DEV_SERVER) return null;

  return showR3fPerf ? (
    <Perf position="top-left" style={{ top: '64px', left: '14px' }} minimal={false} />
  ) : null;
}
