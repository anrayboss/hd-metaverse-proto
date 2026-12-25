import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { getGateWorldPosition, MANDALA_GATES } from '../data/mandalaData';
import { ENABLE_INTERIOR_MODE, useWorldStore } from '../store/useWorldStore';
import { useStageStore } from '../store/useStageStore';
import { getIcebergOuterRadius, useViewStore } from '../store/useViewStore';
import { useSceneConfigStore } from '../store/useSceneConfigStore';
import { avatarState } from './avatarState';
import {
  bodyGraphPhysics,
  detectTopEntryCenter,
  getCenterSpawnWorldPos,
  MacroSpaceLocation,
  resolveExternalBodyGraphCollision,
  solveMacroInteriorMovement,
} from './bodyGraphPhysics';
import { MANDALA_3D_ANGLE_OFFSET } from './MandalaRing3D';
import { getMandalaCenterZ } from './WorldMapPreview3D';

type RigMode = 'overview' | 'corridor' | 'interior' | 'free-roam';
const WORLD_UP = new THREE.Vector3(0, 1, 0);

/**
 * 計算鏡頭在水平 XZ 平面上的「前方 (W)」與「右方 (D)」單位向量：
 * - 一般視角使用 camera.getWorldDirection 投影至 XZ 平面
 * - 接近正上方俯視（polar ≈ 0，前向投影趨近零）時，改以相機本地 +Y（螢幕正上方）投影至 XZ 平面，
 *   徹底避免退化回固定世界北向 (-Z / Gate 10-11)，讓全角度 WASD 手感 100% 連續一致
 */
function getCameraPlanarBasis(
  camera: THREE.Camera,
  forwardOut: THREE.Vector3,
  rightOut: THREE.Vector3
) {
  camera.getWorldDirection(forwardOut);
  forwardOut.y = 0;
  if (forwardOut.lengthSq() < 1e-4) {
    forwardOut.set(0, 1, 0).applyQuaternion(camera.quaternion);
    forwardOut.y = 0;
  }
  if (forwardOut.lengthSq() < 1e-6) {
    forwardOut.set(0, 0, -1);
  } else {
    forwardOut.normalize();
  }
  rightOut.crossVectors(forwardOut, WORLD_UP).normalize();
}

export function CameraRig() {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const keysPressed = useRef<Record<string, boolean>>({});
  const isUserInteracting = useRef(false);
  const smoothCorridorAngle = useRef<number | null>(null);
  const enteredCenterIdRef = useRef<string | null>(null);
  const prevModeRef = useRef<RigMode>('overview');
  const prevCorridorDirRef = useRef<'in' | 'out'>('in');
  const prevFreeRoamTickRef = useRef(0);
  const prevFreeRRef = useRef<number | null>(null);
  const prevFreePosRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 14, 0));
  const interiorTeleportActiveRef = useRef(false);
  const corridorGlideRef = useRef(false);
  const freeRoamGlideRef = useRef(false);
  // 點擊上方鳥瞰按鈕時紀錄金探子與鏡頭座標（不 reset），待玩家再次操作金探子時平滑還原繼續
  const isBirdEyeActiveRef = useRef(true);
  const resumingFlightRef = useRef(false);
  const savedFlightRef = useRef<{
    hasSaved: boolean;
    avatarPos: THREE.Vector3;
    avatarHeading: number;
    camPos: THREE.Vector3;
    camTarget: THREE.Vector3;
  }>({
    hasSaved: false,
    avatarPos: new THREE.Vector3(0, 14, 0),
    avatarHeading: 0,
    camPos: new THREE.Vector3(0, 26, 28),
    camTarget: new THREE.Vector3(0, 14, 0),
  });
  const idleOrbitRef = useRef<{
    active: boolean;
    elapsed: number;
    azimuth: number;
    basePolar: number;
    baseRadius: number;
    azimuthDir: number;
  }>({
    active: false,
    elapsed: 0,
    azimuth: 0,
    basePolar: Math.PI * 0.36,
    baseRadius: 7.5,
    azimuthDir: 1,
  });

  const stage = useWorldStore((s) => s.stage);
  const chart = useWorldStore((s) => s.chart);
  const icebergLevel = useViewStore((s) => s.icebergLevel);
  const icebergAutoCamera = useViewStore((s) => s.icebergAutoCamera);
  const prevIcebergLevelRef = useRef(icebergLevel);
  const icebergZoomTargetYRef = useRef<number | null>(null);
  const cameraFocusTarget = useWorldStore((s) => s.cameraFocusTarget);
  const freeRoamResetTick = useWorldStore((s) => s.freeRoamResetTick);
  const isIdleCinematic = useWorldStore((s) => s.isIdleCinematic);
  const interiorSpace = useWorldStore((s) => s.interiorSpace);
  const activeCorridorIndex = useWorldStore((s) => s.activeCorridorIndex);
  const corridorRadius = useWorldStore((s) => s.corridorRadius);
  const corridorDirection = useWorldStore((s) => s.corridorDirection);
  const config = useSceneConfigStore((s) => s.config);
  const editGateDigits = useSceneConfigStore((s) => s.editGateDigits);
  const isDraggingGateDigit = useSceneConfigStore((s) => s.isDraggingGateDigit);
  const mandalaCenterZ = getMandalaCenterZ(config.worldMapRadius);

  // 首次掛載時將金探子定位至曼陀羅中庭上空 14m
  const didInitAvatarPosRef = useRef(false);
  useEffect(() => {
    if (!didInitAvatarPosRef.current) {
      didInitAvatarPosRef.current = true;
      avatarState.position.set(0, 14, mandalaCenterZ);
      savedFlightRef.current.avatarPos.set(0, 14, mandalaCenterZ);
      savedFlightRef.current.camPos.set(0, 26, mandalaCenterZ + 28);
      savedFlightRef.current.camTarget.set(0, 14, mandalaCenterZ);
    }
  }, [mandalaCenterZ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      keysPressed.current[e.code] = true;

      const state = useWorldStore.getState();

      if (e.code === 'Escape' && state.interiorSpace) {
        e.preventDefault();
        // 按 ESC 離開巨觀人體圖內：將金探子優雅升至正上方開口外，避免留在牆內
        const topY = Number.isFinite(bodyGraphPhysics.boundsMax.y)
          ? bodyGraphPhysics.boundsMax.y + 0.65
          : avatarState.position.y + 1.8;
        if (avatarState.position.y < topY) {
          avatarState.position.y = topY;
        }
        state.exitInteriorSpace();
        return;
      }

      const inCorridor = state.stage === 'corridor' || state.stage === 'black-sun';
      if (inCorridor) {
        const leftStep: -1 | 1 = state.corridorDirection === 'in' ? -1 : 1;
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
          e.preventDefault();
          state.switchAdjacentCorridor(leftStep);
          return;
        }
        if (e.code === 'ArrowRight' || e.code === 'KeyD') {
          e.preventDefault();
          state.switchAdjacentCorridor((leftStep * -1) as -1 | 1);
          return;
        }
        if (e.code === 'KeyR') {
          e.preventDefault();
          state.toggleCorridorDirection();
          return;
        }
      }

      if (
        e.code === 'Space' &&
        !state.interiorSpace &&
        state.stage !== 'intro' &&
        state.stage !== 'free-roam'
      ) {
        e.preventDefault();
        state.nextStage();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysPressed.current[e.code] = false;
    };
    const onWheel = (e: WheelEvent) => {
      const state = useWorldStore.getState();
      if (state.stage === 'corridor' || state.stage === 'black-sun') {
        // 滾輪往前推（deltaY < 0）沿目前視角方向前進
        const forwardSign = state.corridorDirection === 'in' ? -1 : 1;
        const step = e.deltaY < 0 ? forwardSign * 2.2 : -forwardSign * 2.2;
        state.setCorridorRadius(state.corridorRadius + step);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('wheel', onWheel);
    };
  }, []);

  const { desiredPos, desiredTarget } = useMemo(() => {
    const redPos = new THREE.Vector3(...getGateWorldPosition(chart.redSun.gate));
    const redDir = redPos.clone().normalize();

    if (cameraFocusTarget && stage === 'free-roam') {
      const targetVec = new THREE.Vector3(...cameraFocusTarget);
      const localFromMandala = new THREE.Vector3(
        targetVec.x,
        targetVec.y,
        targetVec.z - mandalaCenterZ
      );
      const outDir =
        localFromMandala.length() > 6
          ? localFromMandala.clone().normalize()
          : new THREE.Vector3(0, 0.15, 1).normalize();
      const avatarFocus = targetVec.clone().add(outDir.clone().multiplyScalar(5.5));
      avatarFocus.y += 1.6;
      const camPos = targetVec.clone().add(outDir.multiplyScalar(17));
      camPos.y += 6.0;
      return { desiredPos: camPos, desiredTarget: avatarFocus };
    }

    switch (stage) {
      case 'intro':
        return {
          desiredPos: new THREE.Vector3(0, config.birdEyeHeight, mandalaCenterZ + 0.1),
          desiredTarget: new THREE.Vector3(0, 0, mandalaCenterZ),
        };
      case 'red-sun':
        return {
          desiredPos: redDir.clone().multiplyScalar(102).add(new THREE.Vector3(0, 8.5, mandalaCenterZ)),
          desiredTarget: redDir.clone().multiplyScalar(82).add(new THREE.Vector3(0, 2, mandalaCenterZ)),
        };
      case 'bodygraph':
        return {
          desiredPos: new THREE.Vector3(0, config.bodyGraphCamY, mandalaCenterZ + config.bodyGraphCamZ),
          desiredTarget: new THREE.Vector3(0, 0.35, mandalaCenterZ),
        };
      case 'free-roam':
      default:
        return {
          desiredPos: new THREE.Vector3(0, config.birdEyeHeight, mandalaCenterZ + 0.1),
          desiredTarget: new THREE.Vector3(0, 0, mandalaCenterZ),
        };
    }
  }, [
    stage,
    chart.redSun.gate,
    cameraFocusTarget,
    config.birdEyeHeight,
    config.bodyGraphCamY,
    config.bodyGraphCamZ,
    mandalaCenterZ,
  ]);

  // 冰山 02→10 層級或推拉倍率變動時，僅於「鏡頭跟隨」模式且處於鳥瞰狀態才自動推拉鏡頭高度；「維持原位」則不移動鏡頭
  const prevZoomRatioRef = useRef(config.icebergZoomRadiusRatio);
  const prevEntryCamYRef = useRef(config.icebergEntryCamY);
  useEffect(() => {
    const prevLevel = prevIcebergLevelRef.current;
    const prevRatio = prevZoomRatioRef.current;
    const prevEntryY = prevEntryCamYRef.current;
    prevIcebergLevelRef.current = icebergLevel;
    prevZoomRatioRef.current = config.icebergZoomRadiusRatio;
    prevEntryCamYRef.current = config.icebergEntryCamY;

    if (!icebergAutoCamera) {
      icebergZoomTargetYRef.current = null;
      return;
    }

    const levelChanged = prevLevel !== icebergLevel;
    const ratioChanged = prevRatio !== config.icebergZoomRadiusRatio;
    const entryYChanged = prevEntryY !== config.icebergEntryCamY;
    if (!levelChanged && !ratioChanged && !entryYChanged) return;

    if (levelChanged && prevLevel <= 1 && icebergLevel >= 2) {
      // 01→02 由 pendingBodyGraphTopDown 直接精準定點於俯視人體圖（y = config.icebergEntryCamY），不觸發外拉
      icebergZoomTargetYRef.current = null;
      return;
    }
    if (icebergLevel >= 2 && isBirdEyeActiveRef.current) {
      if (entryYChanged && icebergLevel === 2) {
        icebergZoomTargetYRef.current = config.icebergEntryCamY;
      } else {
        const outerR = getIcebergOuterRadius(icebergLevel);
        icebergZoomTargetYRef.current = Math.max(
          config.icebergEntryCamY,
          outerR * config.icebergZoomRadiusRatio
        );
      }
    }
  }, [icebergLevel, icebergAutoCamera, config.icebergZoomRadiusRatio, config.icebergEntryCamY]);

  // 掛載時立即把鏡頭與 OrbitControls target 對準曼陀羅版塊中心
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    camera.position.copy(desiredPos);
    controls.target.copy(desiredTarget);
    controls.update();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const forward = useMemo(() => new THREE.Vector3(), []);
  const right = useMemo(() => new THREE.Vector3(), []);
  const moveDelta = useMemo(() => new THREE.Vector3(), []);
  const nextAvatarPos = useMemo(() => new THREE.Vector3(), []);
  const deltaAvatar = useMemo(() => new THREE.Vector3(), []);
  const desiredCamVec = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    // 01 平面 → 02 立體瞬切：在「鏡頭跟隨」模式下立即定於中央人體圖正上方俯視；「維持原位」則保留原本任意鏡頭位置
    if (useStageStore.getState().consumeBodyGraphTopDown()) {
      if (icebergAutoCamera) {
        camera.position.set(0, config.icebergEntryCamY, mandalaCenterZ + 0.05);
        controls.target.set(0, 0, mandalaCenterZ);
        controls.update();
        isBirdEyeActiveRef.current = true;
        freeRoamGlideRef.current = false;
        resumingFlightRef.current = false;
        icebergZoomTargetYRef.current = null;
        prevModeRef.current = 'free-roam';
        if (useStageStore.getState().stage !== 'free-roam') {
          useStageStore.setState({ stage: 'free-roam', interiorSpace: null, cameraFocusTarget: null });
        }
        return;
      }
    }

    const currentMode: RigMode = interiorSpace
      ? 'interior'
      : stage === 'corridor' || stage === 'black-sun'
        ? 'corridor'
        : stage === 'free-roam'
          ? 'free-roam'
          : 'overview';

    const modeChanged = prevModeRef.current !== currentMode;

    const minCamY = Math.max(config.avatarMinY, config.floorY + 0.1);
    const minAvatarY = config.avatarMinY;

    // 0. 待機電影模式（閒置 3 分鐘）：圍繞金探子進行水平＋垂直混搭電影運鏡
    if (isIdleCinematic) {
      const orbit = idleOrbitRef.current;
      if (!orbit.active) {
        // 若停在 overview 尚未將金探子定位到畫面中心，先置於曼陀羅中庭上空 14m
        if (currentMode === 'overview') {
          avatarState.position.set(0, 14, mandalaCenterZ);
        }
        const offset = desiredCamVec.subVectors(camera.position, avatarState.position);
        const currentDist = offset.length();
        orbit.active = true;
        orbit.elapsed = 0;
        orbit.azimuth = currentDist > 0.2 ? Math.atan2(offset.x, offset.z) : 0;
        orbit.basePolar =
          currentDist > 0.2
            ? THREE.MathUtils.clamp(Math.acos(THREE.MathUtils.clamp(offset.y / currentDist, -1, 1)), 0.48, 1.32)
            : 1.08;
        orbit.baseRadius =
          currentMode === 'interior' ? 3.8 : currentMode === 'corridor' ? 5.2 : 7.8;
        orbit.azimuthDir = Math.random() < 0.5 ? 1 : -1;
      }

      orbit.elapsed += delta;
      const t = orbit.elapsed;

      // 水平緩慢公轉（帶微妙速度起伏）＋ 垂直雙諧波起伏 ＋ 距離在 [min, max] 間有機呼吸推拉
      const azimuthSpeed =
        config.idleOrbitSpeed * (1 + Math.sin(t * 0.19) * 0.25) * orbit.azimuthDir;
      orbit.azimuth += azimuthSpeed * delta;

      const vSpeed = config.idleVerticalSpeed;
      const vAmp = config.idleVerticalAmp;
      const targetPolar = THREE.MathUtils.clamp(
        1.05 +
          Math.sin(t * vSpeed) * vAmp +
          Math.sin(t * vSpeed * 0.46 + 1.3) * (vAmp * 0.4),
        0.44,
        1.44
      );

      const minDist = Math.min(config.idleCameraDistMin, config.idleCameraDistMax);
      const maxDist = Math.max(config.idleCameraDistMin, config.idleCameraDistMax);
      const zSpeed = config.idleZoomSpeed;
      // 雙頻平滑波（0..1），避免死板往復，營造自然電影推拉節奏
      const zoomWave =
        0.5 + 0.36 * Math.sin(t * zSpeed + 0.4) + 0.14 * Math.sin(t * zSpeed * 0.43 + 1.9);
      const targetRadius = THREE.MathUtils.lerp(minDist, maxDist, THREE.MathUtils.clamp(zoomWave, 0, 1));

      const sinP = Math.sin(targetPolar);
      desiredCamVec.set(
        avatarState.position.x + Math.sin(orbit.azimuth) * sinP * targetRadius,
        Math.max(minCamY, avatarState.position.y + Math.cos(targetPolar) * targetRadius),
        avatarState.position.z + Math.cos(orbit.azimuth) * sinP * targetRadius
      );

      const smoothAlpha = 1 - Math.exp(-delta * 2.4);
      camera.position.lerp(desiredCamVec, smoothAlpha);
      if (camera.position.y < minCamY) camera.position.y = minCamY;
      controls.target.lerp(avatarState.position, 1 - Math.exp(-delta * 4.5));
      avatarState.velocity.multiplyScalar(0.85);
      controls.update();
      prevModeRef.current = currentMode;
      return;
    } else if (idleOrbitRef.current.active) {
      idleOrbitRef.current.active = false;
    }

    // 0.5 閘門數字拖曳編輯模式：解除金探子跟隨、暫停旋轉，改為自由平移／縮放，退出即自動復原
    if (editGateDigits) {
      const keys = keysPressed.current;
      const panSpeed = (keys['ShiftLeft'] || keys['ShiftRight'] ? 28 : 14) * delta;
      moveDelta.set(0, 0, 0);
      getCameraPlanarBasis(camera, forward, right);

      if (keys['KeyW'] || keys['ArrowUp']) moveDelta.addScaledVector(forward, panSpeed);
      if (keys['KeyS'] || keys['ArrowDown']) moveDelta.addScaledVector(forward, -panSpeed);
      if (keys['KeyD'] || keys['ArrowRight']) moveDelta.addScaledVector(right, panSpeed);
      if (keys['KeyA'] || keys['ArrowLeft']) moveDelta.addScaledVector(right, -panSpeed);

      if (moveDelta.lengthSq() > 0) {
        camera.position.add(moveDelta);
        controls.target.add(moveDelta);
      }
      if (camera.position.y < minCamY) camera.position.y = minCamY;
      controls.update();
      return;
    }

    // 1. 巨觀人體圖物理空間探索（九中心房間四面牆滑行＋實心地板＋正上方出入口＋36 通道管線連通）
    if (currentMode === 'interior' && interiorSpace) {
      isBirdEyeActiveRef.current = false;
      freeRoamGlideRef.current = false;
      resumingFlightRef.current = false;

      const entryKey =
        interiorSpace.type === 'free'
          ? 'free'
          : interiorSpace.type === 'center'
            ? `center:${interiorSpace.centerId}`
            : `channel:${interiorSpace.channelId}`;

      // 點擊 UI 捷徑傳送進入某中心房間：立即傳送金探子至房內地板中央，鏡頭順滑拉近觀察
      if (
        interiorSpace.type === 'center' &&
        interiorSpace.teleport !== false &&
        enteredCenterIdRef.current !== entryKey
      ) {
        const spawn = getCenterSpawnWorldPos(interiorSpace.centerId) ?? interiorSpace.position;
        nextAvatarPos.set(spawn[0], spawn[1], spawn[2]);
        const dist = Math.max(1.6, config.macroCameraDist);
        desiredCamVec.copy(nextAvatarPos).add(new THREE.Vector3(0, dist * 0.72, dist * 0.85));

        if (!interiorTeleportActiveRef.current) {
          avatarState.position.copy(nextAvatarPos);
          avatarState.velocity.set(0, 0, 0);
          interiorTeleportActiveRef.current = true;
        }

        const keys = keysPressed.current;
        const userMoved =
          isUserInteracting.current ||
          Boolean(
            keys['KeyW'] ||
              keys['KeyS'] ||
              keys['KeyA'] ||
              keys['KeyD'] ||
              keys['ArrowUp'] ||
              keys['ArrowDown'] ||
              keys['ArrowLeft'] ||
              keys['ArrowRight'] ||
              keys['KeyQ'] ||
              keys['KeyE']
          );

        const lerpAlpha = 1 - Math.exp(-delta * 7.5);
        camera.position.lerp(desiredCamVec, lerpAlpha);
        controls.target.lerp(avatarState.position, lerpAlpha);
        if (camera.position.distanceTo(desiredCamVec) < 0.16 || userMoved) {
          enteredCenterIdRef.current = entryKey;
          interiorTeleportActiveRef.current = false;
        }
        if (camera.position.y < minCamY) camera.position.y = minCamY;
        controls.update();
        prevModeRef.current = currentMode;
        return;
      }

      enteredCenterIdRef.current = entryKey;
      interiorTeleportActiveRef.current = false;

      const keys = keysPressed.current;
      const speed =
        (keys['ShiftLeft'] || keys['ShiftRight']
          ? config.interiorSprintSpeed
          : config.interiorFlySpeed) * delta;
      moveDelta.set(0, 0, 0);
      getCameraPlanarBasis(camera, forward, right);

      if (keys['KeyW'] || keys['ArrowUp']) moveDelta.addScaledVector(forward, speed);
      if (keys['KeyS'] || keys['ArrowDown']) moveDelta.addScaledVector(forward, -speed);
      if (keys['KeyD'] || keys['ArrowRight']) moveDelta.addScaledVector(right, speed);
      if (keys['KeyA'] || keys['ArrowLeft']) moveDelta.addScaledVector(right, -speed);

      const verticalDelta = ((keys['KeyE'] ? 1 : 0) - (keys['KeyQ'] ? 1 : 0)) * speed;

      // 儲存移動前位置，讓物理引擎解算後以「實際位移」同步推動鏡頭，撞牆時鏡頭不抖動
      nextAvatarPos.copy(avatarState.position);
      if (moveDelta.lengthSq() > 0) {
        avatarState.position.add(moveDelta);
        avatarState.heading = Math.atan2(moveDelta.x, moveDelta.z);
      }
      if (verticalDelta !== 0) {
        avatarState.position.y += verticalDelta;
      }

      const currentLoc: MacroSpaceLocation =
        interiorSpace.type === 'center'
          ? { type: 'center', centerId: interiorSpace.centerId }
          : interiorSpace.type === 'channel'
            ? { type: 'channel', channelId: interiorSpace.channelId, name: interiorSpace.name }
            : null;

      const avatarRadius = Math.max(0.08, config.macroAvatarScale * 0.55);
      const physRes = solveMacroInteriorMovement(avatarState.position, currentLoc, avatarRadius);
      bodyGraphPhysics.currentLocation = physRes.location;

      deltaAvatar.subVectors(avatarState.position, nextAvatarPos);
      if (deltaAvatar.lengthSq() > 1e-10) {
        camera.position.add(deltaAvatar);
        controls.target.add(deltaAvatar);
        avatarState.velocity.copy(deltaAvatar).divideScalar(Math.max(delta, 0.001));
      } else {
        avatarState.velocity.multiplyScalar(0.8);
      }

      const xzAlpha = 1 - Math.exp(-delta * 14);
      controls.target.x = THREE.MathUtils.lerp(controls.target.x, avatarState.position.x, xzAlpha);
      controls.target.z = THREE.MathUtils.lerp(controls.target.z, avatarState.position.z, xzAlpha);
      controls.target.y = THREE.MathUtils.lerp(controls.target.y, avatarState.position.y, xzAlpha);
      if (camera.position.y < minCamY) camera.position.y = minCamY;

      // 從中心房間正上方開口飛出 → 無縫回到外部自由探索
      if (physRes.exitedToExternal) {
        avatarState.position.y += 0.16;
        prevFreePosRef.current.copy(avatarState.position);
        bodyGraphPhysics.currentLocation = null;
        useWorldStore.getState().exitInteriorSpace();
        controls.update();
        prevModeRef.current = currentMode;
        return;
      }

      // 中心 ↔ 通道切換時即時同步 store，讓當前所在空間變半透明並更新 HUD／內牆數字
      if (physRes.location) {
        if (physRes.location.type === 'center') {
          if (
            interiorSpace.type !== 'center' ||
            interiorSpace.centerId !== physRes.location.centerId
          ) {
            enteredCenterIdRef.current = `center:${physRes.location.centerId}`;
            useWorldStore.getState().syncInteriorLocation({
              type: 'center',
              centerId: physRes.location.centerId,
              position: [
                avatarState.position.x,
                avatarState.position.y,
                avatarState.position.z,
              ],
            });
          }
        } else if (
          interiorSpace.type !== 'channel' ||
          interiorSpace.channelId !== physRes.location.channelId
        ) {
          enteredCenterIdRef.current = `channel:${physRes.location.channelId}`;
          useWorldStore.getState().syncInteriorLocation({
            type: 'channel',
            channelId: physRes.location.channelId,
            name: physRes.location.name,
          });
        }
      }

      controls.update();
      prevModeRef.current = currentMode;
      return;
    }

    enteredCenterIdRef.current = null;
    interiorTeleportActiveRef.current = false;
    bodyGraphPhysics.currentLocation = null;

    // 2. 1/64 曼陀羅閘門走廊（第三人稱：鏡頭跟在微中子後方並可 360° 繞轉觀察）
    if (currentMode === 'corridor') {
      const targetAngle = MANDALA_GATES[activeCorridorIndex].angleRad + MANDALA_3D_ANGLE_OFFSET;
      const corridorY = Math.max(1.1, config.corridorCameraY - 0.9);

      if (modeChanged || smoothCorridorAngle.current === null) {
        smoothCorridorAngle.current = targetAngle;
        avatarState.position.set(
          Math.cos(targetAngle) * corridorRadius,
          corridorY,
          mandalaCenterZ + Math.sin(targetAngle) * corridorRadius
        );
        corridorGlideRef.current = true;
      } else {
        let diff = targetAngle - smoothCorridorAngle.current;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        smoothCorridorAngle.current += diff * (1 - Math.exp(-delta * 7.5));
      }

      if (prevCorridorDirRef.current !== corridorDirection) {
        corridorGlideRef.current = true;
        prevCorridorDirRef.current = corridorDirection;
      }

      const keys = keysPressed.current;
      let nextR = corridorRadius;
      const walkSpeed = config.corridorWalkSpeed * delta;
      const forwardSign = corridorDirection === 'in' ? -1 : 1;
      if (keys['KeyW'] || keys['ArrowUp']) nextR += forwardSign * walkSpeed;
      if (keys['KeyS'] || keys['ArrowDown']) nextR -= forwardSign * walkSpeed;

      const a = smoothCorridorAngle.current;

      // 走廊內口走到 R <= 23.2 且朝內時：走出走廊進入人體圖中庭上方自由探索（由九中心正上方進入房間）
      if (nextR <= 23.2 && corridorDirection === 'in') {
        const entryR = 20.6;
        const entryY = Math.max(2.6, config.bodyGraphFlatY + 3.2);
        avatarState.position.set(Math.cos(a) * entryR, entryY, mandalaCenterZ + Math.sin(a) * entryR);
        prevFreePosRef.current.copy(avatarState.position);
        controls.target.copy(avatarState.position);
        camera.position.set(
          Math.cos(a) * (entryR + 5.2),
          entryY + 2.2,
          mandalaCenterZ + Math.sin(a) * (entryR + 5.2)
        );
        controls.update();
        prevFreeRRef.current = entryR;
        useWorldStore.setState({ stage: 'free-roam', interiorSpace: null, cameraFocusTarget: null });
        prevModeRef.current = currentMode;
        return;
      }

      // 走廊外口穿透卦象無縫走出曼陀羅（R >= 89.5 且朝外時進入自由探索）
      if (nextR >= 89.5 && corridorDirection === 'out') {
        const exitR = 91.5;
        avatarState.position.set(Math.cos(a) * exitR, corridorY, mandalaCenterZ + Math.sin(a) * exitR);
        controls.target.copy(avatarState.position);
        camera.position.set(
          Math.cos(a) * (exitR - 6.8),
          corridorY + 1.9,
          mandalaCenterZ + Math.sin(a) * (exitR - 6.8)
        );
        controls.update();
        prevFreeRRef.current = exitR;
        useWorldStore.setState({ stage: 'free-roam', interiorSpace: null, cameraFocusTarget: null });
        prevModeRef.current = currentMode;
        return;
      }

      if (nextR !== corridorRadius) {
        useWorldStore.getState().setCorridorRadius(nextR);
      }

      nextAvatarPos.set(Math.cos(a) * nextR, corridorY, mandalaCenterZ + Math.sin(a) * nextR);
      deltaAvatar.subVectors(nextAvatarPos, avatarState.position);

      avatarState.position.copy(nextAvatarPos);
      avatarState.velocity.copy(deltaAvatar).divideScalar(Math.max(delta, 0.001));
      avatarState.heading = Math.atan2(Math.cos(a) * forwardSign, Math.sin(a) * forwardSign);

      if (isUserInteracting.current) {
        corridorGlideRef.current = false;
      }

      if (corridorGlideRef.current) {
        // 剛進入走廊或按 R 反轉視角時，平滑滑行至化身斜後方（過肩視角）
        const backR = nextR - forwardSign * 6.8;
        desiredCamVec.set(Math.cos(a) * backR, corridorY + 1.9, mandalaCenterZ + Math.sin(a) * backR);
        const lerpAlpha = 1 - Math.exp(-delta * 6.5);
        camera.position.lerp(desiredCamVec, lerpAlpha);
        controls.target.lerp(avatarState.position, lerpAlpha);
        if (camera.position.distanceTo(desiredCamVec) < 0.2) {
          corridorGlideRef.current = false;
        }
      } else {
        // 正常走廊飛行：鏡頭與化身同步平移，滑鼠可隨時 360° 繞轉觀察 8 站立體物件
        camera.position.add(deltaAvatar);
        controls.target.lerp(avatarState.position, 1 - Math.exp(-delta * 14));
      }

      if (camera.position.y < minCamY) camera.position.y = minCamY;
      controls.update();
      prevModeRef.current = currentMode;
      return;
    }

    smoothCorridorAngle.current = null;

    const hasMovementKey = (k: Record<string, boolean>) =>
      Boolean(
        k['KeyW'] ||
          k['KeyS'] ||
          k['KeyA'] ||
          k['KeyD'] ||
          k['ArrowUp'] ||
          k['ArrowDown'] ||
          k['ArrowLeft'] ||
          k['ArrowRight'] ||
          k['KeyQ'] ||
          k['KeyE']
      );

    const saveFlightSnapshot = () => {
      if (isBirdEyeActiveRef.current) return;
      savedFlightRef.current.hasSaved = true;
      savedFlightRef.current.avatarPos.copy(avatarState.position);
      savedFlightRef.current.avatarHeading = avatarState.heading;
      savedFlightRef.current.camPos.copy(camera.position);
      savedFlightRef.current.camTarget.copy(controls.target);
    };

    const resumeFlightFromBirdEye = () => {
      if (!isBirdEyeActiveRef.current) return;
      isBirdEyeActiveRef.current = false;
      freeRoamGlideRef.current = false;
      if (savedFlightRef.current.hasSaved) {
        avatarState.position.copy(savedFlightRef.current.avatarPos);
        avatarState.heading = savedFlightRef.current.avatarHeading;
      } else {
        // 首次尚未操作過金探子時，於曼陀羅中庭上空 14m 起飛並設定平滑飛入目標鏡頭
        avatarState.position.set(0, 14, mandalaCenterZ);
        savedFlightRef.current.avatarPos.set(0, 14, mandalaCenterZ);
        savedFlightRef.current.avatarHeading = 0;
        savedFlightRef.current.camPos.set(0, 26, mandalaCenterZ + 28);
        savedFlightRef.current.camTarget.set(0, 14, mandalaCenterZ);
        savedFlightRef.current.hasSaved = true;
      }
      // 啟動鏡頭平滑過場飛回上次停留的鏡頭與金探子視角（不直接硬切）
      resumingFlightRef.current = true;
    };

    // 3. 導覽／鳥瞰定點階段（intro / red-sun / bodygraph）
    if (currentMode === 'overview') {
      if (modeChanged && stage === 'intro') {
        resumingFlightRef.current = false;
        saveFlightSnapshot();
        isBirdEyeActiveRef.current = true;
      }

      // 在鳥瞰入口若玩家直接按移動鍵操作金探子，立即切回自由探索並還原上次金探子與鏡頭座標
      if (stage === 'intro' && hasMovementKey(keysPressed.current)) {
        resumeFlightFromBirdEye();
        useWorldStore.setState({ stage: 'free-roam', interiorSpace: null, cameraFocusTarget: null });
        prevModeRef.current = 'free-roam';
        return;
      }

      const lerpAlpha = 1 - Math.exp(-delta * 3.0);
      camera.position.lerp(desiredPos, lerpAlpha);
      controls.target.lerp(desiredTarget, lerpAlpha);
      if (camera.position.y < minCamY) camera.position.y = minCamY;
      controls.update();
      prevModeRef.current = currentMode;
      return;
    }

    // 4. 外部自由探索模式（全第三人稱：繞著微中子化身飛翔）
    if (freeRoamResetTick !== prevFreeRoamTickRef.current) {
      prevFreeRoamTickRef.current = freeRoamResetTick;
      // 點擊「鳥瞰自由探索」：紀錄目前金探子與鏡頭座標，不 reset，僅平滑拉高至鳥瞰視角
      resumingFlightRef.current = false;
      saveFlightSnapshot();
      isBirdEyeActiveRef.current = true;
      freeRoamGlideRef.current = true;
    } else if (modeChanged && prevModeRef.current === 'overview') {
      // 從「鳥瞰入口」切到「鳥瞰自由探索」：若剛按鍵觸發平滑還原，保留還原動畫；否則進入鳥瞰
      if (!resumingFlightRef.current) {
        isBirdEyeActiveRef.current = true;
        freeRoamGlideRef.current = true;
      }
    } else if (modeChanged && prevModeRef.current === 'corridor') {
      isBirdEyeActiveRef.current = false;
      freeRoamGlideRef.current = false;
      resumingFlightRef.current = false;
    }

    if (isUserInteracting.current) {
      freeRoamGlideRef.current = false;
      resumingFlightRef.current = false;
      icebergZoomTargetYRef.current = null;
    }

    if (cameraFocusTarget && !isUserInteracting.current) {
      isBirdEyeActiveRef.current = false;
      resumingFlightRef.current = false;
      icebergZoomTargetYRef.current = null;
      const lerpAlpha = 1 - Math.exp(-delta * 3.5);
      avatarState.position.lerp(desiredTarget, lerpAlpha);
      camera.position.lerp(desiredPos, lerpAlpha);
      controls.target.lerp(avatarState.position, lerpAlpha);
      if (camera.position.distanceTo(desiredPos) < 0.5) {
        useWorldStore.setState({ cameraFocusTarget: null });
      }
    } else if (icebergZoomTargetYRef.current !== null && !isUserInteracting.current) {
      const targetY = icebergZoomTargetYRef.current;
      const lerpAlpha = 1 - Math.exp(-delta * 4.5);
      desiredCamVec.set(0, targetY, mandalaCenterZ + 0.1);
      camera.position.lerp(desiredCamVec, lerpAlpha);
      controls.target.lerp(desiredTarget, lerpAlpha);
      if (camera.position.distanceTo(desiredCamVec) < 0.5) {
        icebergZoomTargetYRef.current = null;
      }
    } else if (freeRoamGlideRef.current) {
      const lerpAlpha = 1 - Math.exp(-delta * 3.8);
      camera.position.lerp(desiredPos, lerpAlpha);
      controls.target.lerp(desiredTarget, lerpAlpha);
      if (camera.position.distanceTo(desiredPos) < 0.8) {
        freeRoamGlideRef.current = false;
      }
    } else if (resumingFlightRef.current) {
      // 從鳥瞰平滑拉回上次停留的鏡頭與金探子位置
      const lerpAlpha = 1 - Math.exp(-delta * 5.8);
      camera.position.lerp(savedFlightRef.current.camPos, lerpAlpha);
      controls.target.lerp(savedFlightRef.current.camTarget, lerpAlpha);
      if (
        camera.position.distanceTo(savedFlightRef.current.camPos) < 0.25 &&
        controls.target.distanceTo(savedFlightRef.current.camTarget) < 0.25
      ) {
        camera.position.copy(savedFlightRef.current.camPos);
        controls.target.copy(savedFlightRef.current.camTarget);
        resumingFlightRef.current = false;
      }
    }

    const keys = keysPressed.current;
    if (isBirdEyeActiveRef.current && hasMovementKey(keys)) {
      // 玩家結束鳥瞰、再次操作金探子：從上次停留的金探子與鏡頭座標平滑飛回繼續
      resumeFlightFromBirdEye();
    }

    const speed =
      (keys['ShiftLeft'] || keys['ShiftRight']
        ? config.freeRoamSpeed * config.freeRoamSprintMultiplier
        : config.freeRoamSpeed) * delta;
    moveDelta.set(0, 0, 0);
    getCameraPlanarBasis(camera, forward, right);

    if (keys['KeyW'] || keys['ArrowUp']) moveDelta.addScaledVector(forward, speed);
    if (keys['KeyS'] || keys['ArrowDown']) moveDelta.addScaledVector(forward, -speed);
    if (keys['KeyD'] || keys['ArrowRight']) moveDelta.addScaledVector(right, speed);
    if (keys['KeyA'] || keys['ArrowLeft']) moveDelta.addScaledVector(right, -speed);

    const verticalDelta = ((keys['KeyE'] ? 1 : 0) - (keys['KeyQ'] ? 1 : 0)) * speed;

    if (moveDelta.lengthSq() > 0) {
      freeRoamGlideRef.current = false;
      isBirdEyeActiveRef.current = false;
      useWorldStore.setState({ cameraFocusTarget: null });
      avatarState.position.add(moveDelta);
      if (resumingFlightRef.current) {
        // 平滑還原途中仍允許邊飛邊跟上目標鏡頭
        savedFlightRef.current.camPos.add(moveDelta);
        savedFlightRef.current.camTarget.add(moveDelta);
      } else {
        camera.position.add(moveDelta);
        controls.target.add(moveDelta);
      }
      avatarState.velocity.copy(moveDelta).divideScalar(Math.max(delta, 0.001));
      avatarState.heading = Math.atan2(moveDelta.x, moveDelta.z);
    } else {
      avatarState.velocity.multiplyScalar(0.82);
    }

    if (verticalDelta !== 0) {
      freeRoamGlideRef.current = false;
      isBirdEyeActiveRef.current = false;
      useWorldStore.setState({ cameraFocusTarget: null });
      const clampedAvatarY = Math.max(minAvatarY, avatarState.position.y + verticalDelta);
      const actualDy = clampedAvatarY - avatarState.position.y;
      avatarState.position.y = clampedAvatarY;
      if (resumingFlightRef.current) {
        savedFlightRef.current.camPos.y = Math.max(minCamY, savedFlightRef.current.camPos.y + actualDy);
        savedFlightRef.current.camTarget.y = clampedAvatarY;
      } else {
        camera.position.y = Math.max(minCamY, camera.position.y + actualDy);
        controls.target.y = clampedAvatarY;
      }
    }

    // 鳥瞰或平滑還原過場中不強制搶目標；正常操作金探子時跟隨金探子
    if (!isBirdEyeActiveRef.current && !resumingFlightRef.current) {
      const xzAlpha = 1 - Math.exp(-delta * 14);
      controls.target.x = THREE.MathUtils.lerp(controls.target.x, avatarState.position.x, xzAlpha);
      controls.target.z = THREE.MathUtils.lerp(controls.target.z, avatarState.position.z, xzAlpha);
      if (verticalDelta === 0 && !freeRoamGlideRef.current) {
        controls.target.y = THREE.MathUtils.lerp(controls.target.y, avatarState.position.y, xzAlpha);
      }
    }
    if (camera.position.y < minCamY) camera.position.y = minCamY;

    // 巨觀人體圖正上方進入偵測 ＋ 外牆／通道外壁防穿牆（鳥瞰與重置飛往期間不觸發）
    if (!freeRoamGlideRef.current && !isBirdEyeActiveRef.current) {
      const freeR = Math.hypot(avatarState.position.x, avatarState.position.z - mandalaCenterZ);
      const freeY = avatarState.position.y;

      if (ENABLE_INTERIOR_MODE) {
        const enteredRoom = detectTopEntryCenter(prevFreePosRef.current, avatarState.position);
        if (enteredRoom) {
          // 從正上方開口飛進九中心房間：保留當前座標無縫進入，房間切換半透明並啟動四牆物理
          avatarState.position.y = Math.max(
            enteredRoom.minY + Math.max(0.08, config.macroAvatarScale * 0.55),
            Math.min(avatarState.position.y, enteredRoom.maxY - 0.06)
          );
          enteredCenterIdRef.current = `center:${enteredRoom.centerId}`;
          prevFreePosRef.current.copy(avatarState.position);
          useWorldStore
            .getState()
            .enterCenterInterior(
              enteredRoom.centerId,
              [avatarState.position.x, avatarState.position.y, avatarState.position.z],
              false
            );
          prevModeRef.current = currentMode;
          return;
        }

        // 外部防穿牆：阻擋側面撞進九中心外牆與外部穿入通道管線
        nextAvatarPos.copy(avatarState.position);
        resolveExternalBodyGraphCollision(avatarState.position, 0.24);
        deltaAvatar.subVectors(avatarState.position, nextAvatarPos);
        if (deltaAvatar.lengthSq() > 1e-10) {
          camera.position.add(deltaAvatar);
          controls.target.add(deltaAvatar);
        }
      }

      prevFreePosRef.current.copy(avatarState.position);

      // 從曼陀羅外側向內穿透卦象（R = 88）無縫走進對應 1/64 閘門走廊
      if (
        prevFreeRRef.current !== null &&
        prevFreeRRef.current >= 89.5 &&
        freeR < 89.5 &&
        freeR >= 84.0 &&
        freeY >= minAvatarY &&
        freeY < 6.5
      ) {
        const avatarAngle = Math.atan2(
          avatarState.position.z - mandalaCenterZ,
          avatarState.position.x
        );
        let nearestGate = MANDALA_GATES[0];
        let bestDiff = Infinity;
        for (const g of MANDALA_GATES) {
          let d = Math.abs(g.angleRad + MANDALA_3D_ANGLE_OFFSET - avatarAngle);
          while (d > Math.PI * 2) d -= Math.PI * 2;
          if (d > Math.PI) d = Math.PI * 2 - d;
          if (d < bestDiff) {
            bestDiff = d;
            nearestGate = g;
          }
        }
        prevFreeRRef.current = 85.5;
        useWorldStore.getState().enterCorridorByGate(nearestGate.gate, 'in', 85.5);
        prevModeRef.current = currentMode;
        return;
      }
      prevFreeRRef.current = freeR;
    } else {
      prevFreeRRef.current = null;
      prevFreePosRef.current.copy(avatarState.position);
    }

    controls.update();
    prevModeRef.current = currentMode;
  });

  const inInterior = interiorSpace !== null;

  return (
    <OrbitControls
      ref={controlsRef}
      target={[0, 0, mandalaCenterZ]}
      enabled={!isDraggingGateDigit}
      enableDamping
      dampingFactor={0.07}
      enableRotate={!editGateDigits}
      enablePan={editGateDigits || stage === 'free-roam' || inInterior}
      enableZoom={
        editGateDigits ||
        stage === 'free-roam' ||
        stage === 'bodygraph' ||
        stage === 'intro' ||
        stage === 'corridor' ||
        stage === 'black-sun' ||
        inInterior
      }
      minDistance={inInterior ? 0.8 : 1.5}
      maxDistance={2400}
      maxPolarAngle={Math.PI / 2}
      onStart={() => {
        isUserInteracting.current = true;
      }}
      onEnd={() => {
        isUserInteracting.current = false;
      }}
    />
  );
}
