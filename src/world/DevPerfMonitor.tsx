import { useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Perf } from 'r3f-perf';
import * as THREE from 'three';
import { avatarState } from './avatarState';
import { getCenterZoneLabel, resolveWorldZoneAt } from './worldZones';
import { useSceneConfigStore } from '../store/useSceneConfigStore';
import { useStageStore } from '../store/useStageStore';
import {
  devPerfMetrics,
  getR3fPerfEnabled,
  getR3fPerfPos,
  IS_DEV_SERVER,
  subscribeR3fPerf,
  subscribeR3fPerfPos,
} from '../utils/appMode';

const _camDir = new THREE.Vector3();

const R3F_METRIC_TIPS: Record<string, string> = {
  GPU: 'GPU（顯示卡單幀渲染耗時，毫秒 ms）：越低越順，理想 < 10ms（60 FPS 預算約 16.6ms）',
  CPU: 'CPU（主執行緒單幀腳本耗時，毫秒 ms）：含 React 與物理計算，過高會導致互動卡頓',
  FPS: 'FPS（Frames Per Second，每秒影格數）：畫面流暢度，60 為滿幀順暢',
  CALLS: 'Calls（Draw Calls，繪製呼叫次數）：每幀送給 GPU 的指令數，目標壓低至 < 100',
  TRIANGLES: 'Triangles（三角面數）：每幀渲染的 3D 三角形總數',
  GEOMETRIES: 'Geometries（幾何體數量）：目前常駐於顯存的 BufferGeometry 總數（若只增不減代表忘記 dispose）',
  TEXTURES: 'Textures（貼圖數量）：目前常駐於顯存的貼圖總數（CanvasTexture / 圖片）',
  SHADERS: 'Shaders / Programs（著色器數量）：編譯中的 WebGL 材質程式數',
  PROGRAMS: 'Programs（WebGL 著色器程式數）：材質種類越多數值越高',
  LINES: 'Lines（線段數）：每幀繪製的 3D 線條數',
  POINTS: 'Points（粒子點數）：每幀繪製的點雲／微中子粒子數',
  MEMORY: 'Memory（JS 堆積記憶體，MB）：瀏覽器分頁使用的記憶體量',
};

/**
 * 開發者專用 3D 效能採樣器與 r3f-perf 掛載點（僅於 IS_DEV_SERVER 啟用）
 * - 修正 r3f-perf 卸載時未還原 gl.info.autoReset = true 導致 Draw Calls / Tris 無限累加破百萬的問題
 * - 支援外部拖曳定位並自動為 r3f-perf 內部數值加上白話 hover 說明
 */
export function DevPerfMonitor() {
  const { gl, camera } = useThree();
  const birdEyeHeight = useSceneConfigStore((s) => s.config.birdEyeHeight);
  const worldMapRadius = useSceneConfigStore((s) => s.config.worldMapRadius);
  const [showR3fPerf, setShowR3fPerf] = useState(getR3fPerfEnabled);
  const [r3fPos, setR3fPos] = useState(getR3fPerfPos);

  const frameCountRef = useRef(0);
  const lastSampleTimeRef = useRef(performance.now());
  const prevCallsRef = useRef(0);
  const prevTrisRef = useRef(0);

  useEffect(() => subscribeR3fPerf(setShowR3fPerf), []);
  useEffect(() => subscribeR3fPerfPos(setR3fPos), []);

  // 關鍵修復：r3f-perf 內部會關閉 gl.info.autoReset 且卸載時不還原，關閉面板時強制恢復並歸零
  useEffect(() => {
    if (!showR3fPerf) {
      gl.info.autoReset = true;
      gl.info.reset();
      prevCallsRef.current = 0;
      prevTrisRef.current = 0;
    }
    return () => {
      gl.info.autoReset = true;
      gl.info.reset();
    };
  }, [gl, showR3fPerf]);

  // 為 r3f-perf 渲染出來的 DOM 欄位自動掛上 hover 白話解釋
  useEffect(() => {
    if (!IS_DEV_SERVER || !showR3fPerf) return;
    const attachTips = () => {
      const root = document.querySelector('.dev-r3f-perf-panel');
      if (!root) return;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const key = (node.textContent || '').trim().toUpperCase();
        const tip = R3F_METRIC_TIPS[key];
        const parent = node.parentElement;
        if (tip && parent && !parent.getAttribute('title')) {
          parent.setAttribute('title', tip);
          parent.style.cursor = 'help';
          if (parent.parentElement && !parent.parentElement.getAttribute('title')) {
            parent.parentElement.setAttribute('title', tip);
          }
        }
      }
    };
    const timer = window.setTimeout(attachTips, 150);
    const interval = window.setInterval(attachTips, 1000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, [showR3fPerf]);

  useFrame(() => {
    if (!IS_DEV_SERVER) return;
    frameCountRef.current += 1;
    const now = performance.now();
    const elapsed = now - lastSampleTimeRef.current;
    if (elapsed < 200) return;

    const frames = frameCountRef.current;
    const fps = Math.round((frames * 1000) / elapsed);
    frameCountRef.current = 0;
    lastSampleTimeRef.current = now;

    // 若 r3f-perf 未開啟但 autoReset 仍為 false，強制恢復
    if (!showR3fPerf && !gl.info.autoReset) {
      gl.info.autoReset = true;
      gl.info.reset();
    }

    const info = gl.info.render;
    let calls = info.calls;
    let tris = info.triangles;

    // 防護：當 autoReset === false 且數值跨幀累加（跳升 > 1.8x）時，自動換算回單幀平均值
    if (!gl.info.autoReset && prevCallsRef.current > 0 && calls > prevCallsRef.current * 1.8) {
      calls = Math.max(1, Math.round((calls - prevCallsRef.current) / frames));
      tris = Math.max(0, Math.round((tris - prevTrisRef.current) / frames));
    }
    prevCallsRef.current = info.calls;
    prevTrisRef.current = info.triangles;

    const isPersp = (camera as THREE.PerspectiveCamera).isPerspectiveCamera;
    const fov = isPersp ? (camera as THREE.PerspectiveCamera).fov : 0;
    const baseHeight = Math.max(10, birdEyeHeight);
    const camHeight = Math.max(2, Math.abs(camera.position.y));
    const fovFactor = fov > 0 ? 48 / fov : 1;
    const zoomPct = Math.round((baseHeight / camHeight) * fovFactor * 100);

    camera.getWorldDirection(_camDir);
    const camPitchDeg = Math.asin(Math.max(-1, Math.min(1, _camDir.y))) * (180 / Math.PI);

    // 壹-6：計算鏡頭所在版塊（室內優先，室外依 worldZones.ts 判定並附區域座標）
    const stageState = useStageStore.getState();
    const interior = stageState.interiorSpace;
    let camZoneId: string;
    let camZoneLabel: string;
    let camLocalX = 0;
    let camLocalZ = 0;
    if (interior?.type === 'center') {
      camZoneId = 'macro-center';
      camZoneLabel = getCenterZoneLabel(interior.centerId);
      camLocalX = camera.position.x - interior.position[0];
      camLocalZ = camera.position.z - interior.position[2];
    } else if (interior?.type === 'channel') {
      camZoneId = 'macro-channel';
      camZoneLabel = `通道·${interior.channelId}`;
    } else if (stageState.stage === 'corridor' || stageState.stage === 'black-sun') {
      camZoneId = 'gate-corridor';
      camZoneLabel = '閘門走廊';
      const resolved = resolveWorldZoneAt(camera.position.x, camera.position.z, worldMapRadius);
      camLocalX = resolved.localX;
      camLocalZ = resolved.localZ;
    } else {
      const resolved = resolveWorldZoneAt(camera.position.x, camera.position.z, worldMapRadius);
      camZoneId = resolved.zoneId;
      camZoneLabel = resolved.label;
      camLocalX = resolved.localX;
      camLocalZ = resolved.localZ;
    }
    if (stageState.activeCameraZoneId !== camZoneId) {
      stageState.setActiveCameraZoneId(camZoneId as typeof stageState.activeCameraZoneId);
    }

    devPerfMetrics.fps = fps;
    devPerfMetrics.drawCalls = calls;
    devPerfMetrics.triangles = tris;
    devPerfMetrics.fov = fov;
    devPerfMetrics.zoomPct = zoomPct;
    devPerfMetrics.camX = camera.position.x;
    devPerfMetrics.camY = camera.position.y;
    devPerfMetrics.camZ = camera.position.z;
    devPerfMetrics.camPitchDeg = camPitchDeg;
    devPerfMetrics.camZoneId = camZoneId;
    devPerfMetrics.camZoneLabel = camZoneLabel;
    devPerfMetrics.camLocalX = camLocalX;
    devPerfMetrics.camLocalZ = camLocalZ;
    devPerfMetrics.posX = avatarState.position.x;
    devPerfMetrics.posY = avatarState.position.y;
    devPerfMetrics.posZ = avatarState.position.z;
    devPerfMetrics.modeLabel = '3D';
  });

  if (!IS_DEV_SERVER) return null;

  return showR3fPerf ? (
    <Perf
      className="dev-r3f-perf-panel"
      position="top-left"
      style={{
        left: `${r3fPos.x}px`,
        top: `${r3fPos.y}px`,
        right: 'auto',
        bottom: 'auto',
      }}
      minimal={false}
    />
  ) : null;
}
