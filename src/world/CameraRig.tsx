import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { CENTERS, CHANNELS, getGateWorldPosition, MANDALA_GATES } from '../data/mandalaData';
import { ENABLE_INTERIOR_MODE, useWorldStore } from '../store/useWorldStore';
import { useSceneConfigStore } from '../store/useSceneConfigStore';
import { avatarState } from './avatarState';
import {
  bodyGraphCenterBounds,
  ensureRevolvingDoor,
  interiorTransitionState,
  pushRevolvingDoor,
  revolvingDoorState,
  setNearbyRevolvingDoor,
} from './bodyGraphBounds';
import { MANDALA_3D_ANGLE_OFFSET } from './MandalaRing3D';
import {
  getCenterChannelPortals,
  getCenterRevolvingDoors,
  isOutsideCenterPolygon,
} from './TardisInteriorScene';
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
  const portalCooldownUntilRef = useRef(0);
  const wasInTardisRef = useRef(false);
  const prevModeRef = useRef<RigMode>('overview');
  const prevCorridorDirRef = useRef<'in' | 'out'>('in');
  const prevFreeRoamTickRef = useRef(0);
  const prevFreeRRef = useRef<number | null>(null);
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
        setNearbyRevolvingDoor(null);
        state.exitInteriorSpace();
        return;
      }

      // 距尖角閘門旋轉門 <= 1m 時按 E 互動：推動旋轉門切換選定通道（避免重複連發）
      if (e.code === 'KeyE' && !e.repeat && state.interiorSpace?.type === 'center') {
        const nearby = revolvingDoorState.nearbyDoor;
        if (nearby && nearby.centerId === state.interiorSpace.centerId) {
          e.preventDefault();
          pushRevolvingDoor(nearby.centerId, nearby.gate, nearby.channelIds.length);
          return;
        }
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

  const forward = useMemo(() => new THREE.Vector3(), []);
  const right = useMemo(() => new THREE.Vector3(), []);
  const moveDelta = useMemo(() => new THREE.Vector3(), []);
  const nextAvatarPos = useMemo(() => new THREE.Vector3(), []);
  const deltaAvatar = useMemo(() => new THREE.Vector3(), []);
  const desiredCamVec = useMemo(() => new THREE.Vector3(), []);
  const channelStartVec = useMemo(() => new THREE.Vector3(), []);
  const channelEndVec = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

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

    // 1. TARDIS 1:1 獨立室內空間（第一人稱視角：中心開放進出＋實心防穿地板；通道 360° 實心碰撞管壁＋僅兩端通往中心）
    const isTardisNow =
      currentMode === 'interior' &&
      interiorSpace !== null &&
      (interiorSpace.type === 'center' || interiorSpace.type === 'channel');

    if (wasInTardisRef.current && !isTardisNow) {
      wasInTardisRef.current = false;
      enteredCenterIdRef.current = null;
      setNearbyRevolvingDoor(null);
      interiorTransitionState.exitCooldownUntilMs = performance.now() + 1600;
      const ret = interiorTransitionState.returnWorldPos;
      // 安全防呆：確保返回座標一定在曼陀羅人體圖附近（絕不會被丟到 out of nowhere）
      const isValidReturn =
        Number.isFinite(ret.x) &&
        Number.isFinite(ret.y) &&
        Number.isFinite(ret.z) &&
        Math.hypot(ret.x, ret.z - mandalaCenterZ) < 40;
      if (isValidReturn) {
        avatarState.position.copy(ret);
      } else {
        avatarState.position.set(0, 5.2, mandalaCenterZ + 2.8);
      }
      avatarState.velocity.set(0, 0, 0);
      camera.position.set(
        avatarState.position.x,
        avatarState.position.y + 3.4,
        avatarState.position.z + 7.2
      );
      controls.target.copy(avatarState.position);
      isBirdEyeActiveRef.current = false;
      resumingFlightRef.current = false;
      freeRoamGlideRef.current = false;
      prevFreeRRef.current = null;
      controls.update();
    }

    if (isTardisNow && interiorSpace) {
      wasInTardisRef.current = true;
      const entryKey =
        interiorSpace.type === 'center'
          ? `center:${interiorSpace.centerId}:${interiorSpace.fromChannelId ?? 'ext'}`
          : `channel:${interiorSpace.channelId}:${interiorSpace.enterFromEnd ?? 'start'}`;

      if (enteredCenterIdRef.current !== entryKey) {
        const lookDir = new THREE.Vector3(0, 0, -1);
        if (interiorSpace.type === 'center') {
          const roomR = config.tardisRoomRadius;
          const portals = getCenterChannelPortals(interiorSpace.centerId, roomR);
          const revDoors = getCenterRevolvingDoors(interiorSpace.centerId, roomR);
          const fromPortal = interiorSpace.fromChannelId
            ? portals.find((p) => p.channel.id === interiorSpace.fromChannelId)
            : undefined;
          const fromRevDoor =
            !fromPortal && interiorSpace.fromChannelId
              ? revDoors.find((d) =>
                  d.portals.some((p) => p.channel.id === interiorSpace.fromChannelId)
                )
              : undefined;

          if (fromPortal) {
            nextAvatarPos.set(
              fromPortal.x + fromPortal.inwardX * 3.4,
              2.2,
              fromPortal.z + fromPortal.inwardZ * 3.4
            );
            lookDir.set(fromPortal.inwardX, 0, fromPortal.inwardZ).normalize();
          } else if (fromRevDoor) {
            const idx = fromRevDoor.portals.findIndex(
              (p) => p.channel.id === interiorSpace.fromChannelId
            );
            const rt = ensureRevolvingDoor(
              interiorSpace.centerId,
              fromRevDoor.gate,
              fromRevDoor.portals.length
            );
            if (idx >= 0) rt.activeIndex = idx;
            const spawnDist = fromRevDoor.radius + 2.4;
            nextAvatarPos.set(
              fromRevDoor.x + fromRevDoor.inwardX * spawnDist,
              2.2,
              fromRevDoor.z + fromRevDoor.inwardZ * spawnDist
            );
            lookDir.set(fromRevDoor.inwardX, 0, fromRevDoor.inwardZ).normalize();
          } else {
            nextAvatarPos.set(0, 2.2, 0);
            lookDir.set(0, 0, -1);
          }
          // 更新離場時回到室外人體圖對應中心上方的世界座標
          const b = bodyGraphCenterBounds[interiorSpace.centerId];
          if (b) {
            interiorTransitionState.returnWorldPos.set(
              b.center.x,
              Math.max(b.max.y + 2.8, config.floorY + 4.5),
              b.center.z + 2.8
            );
          }
        } else {
          const halfLen = config.tardisTunnelLength * 0.5;
          const tunnelR = config.tardisTunnelRadius;
          if (interiorSpace.enterFromEnd === 'end') {
            nextAvatarPos.set(0, tunnelR, halfLen - 2.6);
            lookDir.set(0, 0, -1);
          } else {
            nextAvatarPos.set(0, tunnelR, -halfLen + 2.6);
            lookDir.set(0, 0, 1);
          }
        }

        avatarState.position.copy(nextAvatarPos);
        avatarState.velocity.set(0, 0, 0);
        camera.position.copy(nextAvatarPos);
        controls.target.copy(nextAvatarPos).addScaledVector(lookDir, 0.25);
        controls.update();
        enteredCenterIdRef.current = entryKey;
        portalCooldownUntilRef.current = performance.now() + 900;
        prevModeRef.current = currentMode;
        return;
      }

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

      // 當玩家位於尖角旋轉門 1m 互動範圍內時，E 鍵保留給推動旋轉門，不觸發上升飛行
      const suppressEUp =
        interiorSpace.type === 'center' && revolvingDoorState.nearbyDoor !== null;
      const verticalDelta =
        (((keys['KeyE'] && !suppressEUp) ? 1 : 0) - (keys['KeyQ'] ? 1 : 0)) * speed;

      nextAvatarPos.copy(avatarState.position).add(moveDelta);
      nextAvatarPos.y += verticalDelta;

      const nowMs = performance.now();

      if (interiorSpace.type === 'center') {
        const roomR = config.tardisRoomRadius;
        const roomH = config.tardisRoomHeight;

        // 1) 實心地板碰撞：禁止從地板穿出
        if (nextAvatarPos.y < 1.25) {
          nextAvatarPos.y = 1.25;
        }

        // 2a) 尖角旋轉門：偵測 1m 互動提示範圍，以及走入旋轉門進入目前選定通道
        const revDoors = getCenterRevolvingDoors(interiorSpace.centerId, roomR);
        let closestDoor: (typeof revDoors)[number] | null = null;
        let closestEdgeDist = Infinity;
        for (const d of revDoors) {
          const distCenter = Math.hypot(nextAvatarPos.x - d.x, nextAvatarPos.z - d.z);
          const distEdge = distCenter - d.radius;
          if (distEdge <= 1.0 && nextAvatarPos.y < 4.8 && distEdge < closestEdgeDist) {
            closestEdgeDist = distEdge;
            closestDoor = d;
          }
          if (
            nowMs > portalCooldownUntilRef.current &&
            distCenter < d.radius * 0.78 &&
            nextAvatarPos.y < 4.6
          ) {
            const rt = ensureRevolvingDoor(
              interiorSpace.centerId,
              d.gate,
              d.portals.length
            );
            const chosen = d.portals[rt.activeIndex % d.portals.length];
            setNearbyRevolvingDoor(null);
            useWorldStore
              .getState()
              .enterChannelInterior(
                chosen.channel.id,
                chosen.channel.name,
                [0, 0, 0],
                [0, 0, 0],
                chosen.enterFromEnd
              );
            prevModeRef.current = currentMode;
            return;
          }
        }
        if (closestDoor) {
          const rt = ensureRevolvingDoor(
            interiorSpace.centerId,
            closestDoor.gate,
            closestDoor.portals.length
          );
          setNearbyRevolvingDoor({
            centerId: interiorSpace.centerId,
            gate: closestDoor.gate,
            channelIds: closestDoor.portals.map((p) => p.channel.id),
            channelNames: closestDoor.portals.map((p) => p.channel.name),
            toCenterNames: closestDoor.portals.map(
              (p) => CENTERS.find((c) => c.id === p.toCenter)?.name ?? p.toCenter
            ),
            activeIndex: rt.activeIndex % closestDoor.portals.length,
          });
        } else {
          setNearbyRevolvingDoor(null);
        }

        // 2b) 走入平牆面任一閘門開口傳送門 → 進入該通道 1:1 獨立管壁空間
        if (nowMs > portalCooldownUntilRef.current) {
          const portals = getCenterChannelPortals(interiorSpace.centerId, roomR);
          for (const p of portals) {
            const distToPortal = Math.hypot(nextAvatarPos.x - p.x, nextAvatarPos.z - p.z);
            const triggerRadius = Math.max(1.25, Math.min(2.0, p.bayWidth * 0.52));
            if (distToPortal < triggerRadius && nextAvatarPos.y < 4.5) {
              setNearbyRevolvingDoor(null);
              useWorldStore
                .getState()
                .enterChannelInterior(
                  p.channel.id,
                  p.channel.name,
                  [0, 0, 0],
                  [0, 0, 0],
                  p.enterFromEnd
                );
              prevModeRef.current = currentMode;
              return;
            }
          }
        }

        // 3) 除地板外其餘方向（上方飛過 roomH 或穿出該中心多邊形牆外）皆可自由飛出回到室外人體圖
        if (
          nextAvatarPos.y > roomH ||
          isOutsideCenterPolygon(nextAvatarPos.x, nextAvatarPos.z, interiorSpace.centerId, roomR, 2.4)
        ) {
          setNearbyRevolvingDoor(null);
          interiorTransitionState.exitCooldownUntilMs = nowMs + 1600;
          useWorldStore.getState().exitInteriorSpace();
          prevModeRef.current = currentMode;
          return;
        }
      } else {
        setNearbyRevolvingDoor(null);
        // 通道：360° 實心圓柱管壁碰撞（撞牆後沿管壁平滑滑動，無法穿出）
        const tunnelR = config.tardisTunnelRadius;
        const halfLen = config.tardisTunnelLength * 0.5;
        const maxR = Math.max(0.35, tunnelR - 0.48);
        const dy = nextAvatarPos.y - tunnelR;
        const radial = Math.hypot(nextAvatarPos.x, dy);
        if (radial > maxR) {
          const clampScale = maxR / radial;
          nextAvatarPos.x *= clampScale;
          nextAvatarPos.y = tunnelR + dy * clampScale;
        }

        // 僅兩端出口連接對應中心
        const ch = CHANNELS.find((c) => c.id === interiorSpace.channelId);
        if (nowMs > portalCooldownUntilRef.current && ch) {
          if (nextAvatarPos.z <= -halfLen + 0.95) {
            const targetCenter = ch.centers[0];
            useWorldStore.getState().enterCenterInterior(targetCenter, [0, 0, 0], ch.id);
            prevModeRef.current = currentMode;
            return;
          }
          if (nextAvatarPos.z >= halfLen - 0.95) {
            const targetCenter = ch.centers[1];
            useWorldStore.getState().enterCenterInterior(targetCenter, [0, 0, 0], ch.id);
            prevModeRef.current = currentMode;
            return;
          }
        }
        // 冷卻期間避免穿出端點封口
        nextAvatarPos.z = THREE.MathUtils.clamp(nextAvatarPos.z, -halfLen + 0.45, halfLen - 0.45);
      }

      deltaAvatar.subVectors(nextAvatarPos, avatarState.position);
      if (deltaAvatar.lengthSq() > 1e-8) {
        avatarState.position.copy(nextAvatarPos);
        camera.position.add(deltaAvatar);
        controls.target.add(deltaAvatar);
        avatarState.velocity.copy(deltaAvatar).divideScalar(Math.max(delta, 0.001));
        avatarState.heading = Math.atan2(deltaAvatar.x, deltaAvatar.z);
      } else {
        avatarState.velocity.multiplyScalar(0.8);
      }

      controls.update();
      // 保持化身位置與第一人稱鏡頭同步
      avatarState.position.copy(camera.position);
      prevModeRef.current = currentMode;
      return;
    }

    // 1.5 舊版自由人體圖內部模式（保留相容）
    if (currentMode === 'interior' && interiorSpace) {
      const entryKey = 'free';
      enteredCenterIdRef.current = entryKey;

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

      if (moveDelta.lengthSq() > 0) {
        avatarState.position.add(moveDelta);
        camera.position.add(moveDelta);
        controls.target.add(moveDelta);
        avatarState.velocity.copy(moveDelta).divideScalar(Math.max(delta, 0.001));
        avatarState.heading = Math.atan2(moveDelta.x, moveDelta.z);
      } else {
        avatarState.velocity.multiplyScalar(0.8);
      }

      if (verticalDelta !== 0) {
        const clampedAvatarY = Math.max(minAvatarY, avatarState.position.y + verticalDelta);
        const actualDy = clampedAvatarY - avatarState.position.y;
        avatarState.position.y = clampedAvatarY;
        camera.position.y = Math.max(minCamY, camera.position.y + actualDy);
        controls.target.y = clampedAvatarY;
      }

      const xzAlpha = 1 - Math.exp(-delta * 14);
      controls.target.x = THREE.MathUtils.lerp(controls.target.x, avatarState.position.x, xzAlpha);
      controls.target.z = THREE.MathUtils.lerp(controls.target.z, avatarState.position.z, xzAlpha);
      if (verticalDelta === 0) {
        controls.target.y = THREE.MathUtils.lerp(controls.target.y, avatarState.position.y, xzAlpha);
      }
      if (camera.position.y < minCamY) camera.position.y = minCamY;

      controls.update();
      prevModeRef.current = currentMode;
      return;
    }

    enteredCenterIdRef.current = null;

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

      // 走廊內口無縫進人體圖：走到 R <= 23.2 且朝內時直接走進人體圖中庭內部（保持第三人稱距離）
      if (ENABLE_INTERIOR_MODE && nextR <= 23.2 && corridorDirection === 'in') {
        const entryR = 20.6;
        const entryY = Math.max(0.9, config.bodyGraphFlatY + 1.15);
        avatarState.position.set(Math.cos(a) * entryR, entryY, mandalaCenterZ + Math.sin(a) * entryR);
        controls.target.copy(avatarState.position);
        camera.position.set(
          Math.cos(a) * (entryR + 4.4),
          entryY + 1.4,
          mandalaCenterZ + Math.sin(a) * (entryR + 4.4)
        );
        controls.update();
        useWorldStore
          .getState()
          .enterBodyGraphInteriorAuto(MANDALA_GATES[activeCorridorIndex].gate);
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
    }

    if (cameraFocusTarget && !isUserInteracting.current) {
      isBirdEyeActiveRef.current = false;
      resumingFlightRef.current = false;
      const lerpAlpha = 1 - Math.exp(-delta * 3.5);
      avatarState.position.lerp(desiredTarget, lerpAlpha);
      camera.position.lerp(desiredPos, lerpAlpha);
      controls.target.lerp(avatarState.position, lerpAlpha);
      if (camera.position.distanceTo(desiredPos) < 0.5) {
        useWorldStore.setState({ cameraFocusTarget: null });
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

    // 室外 → 九中心 TARDIS 室內自動進入偵測（金探子從地板以外任意方向飛入中心包圍盒即切入第一人稱 1:1 室內）
    if (!freeRoamGlideRef.current && !isBirdEyeActiveRef.current) {
      const freeR = Math.hypot(avatarState.position.x, avatarState.position.z - mandalaCenterZ);
      const freeY = avatarState.position.y;
      if (
        ENABLE_INTERIOR_MODE &&
        performance.now() > interiorTransitionState.exitCooldownUntilMs &&
        freeR < 25
      ) {
        for (const b of Object.values(bodyGraphCenterBounds)) {
          if (
            avatarState.position.x >= b.min.x - 0.35 &&
            avatarState.position.x <= b.max.x + 0.35 &&
            avatarState.position.z >= b.min.z - 0.35 &&
            avatarState.position.z <= b.max.z + 0.35 &&
            freeY >= Math.max(config.floorY + 0.1, b.min.y - 0.1) &&
            freeY <= b.max.y + 0.45
          ) {
            interiorTransitionState.returnWorldPos.set(
              b.center.x,
              Math.max(b.max.y + 2.8, config.floorY + 4.5),
              b.center.z + 2.8
            );
            useWorldStore
              .getState()
              .enterCenterInterior(b.centerId, [b.center.x, b.center.y, b.center.z]);
            prevModeRef.current = currentMode;
            return;
          }
        }
      }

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
    }

    controls.update();
    prevModeRef.current = currentMode;
  });

  const inInterior = interiorSpace !== null;
  const isTardisInterior =
    interiorSpace?.type === 'center' || interiorSpace?.type === 'channel';

  return (
    <OrbitControls
      ref={controlsRef}
      enabled={!isDraggingGateDigit}
      enableDamping
      dampingFactor={0.07}
      enableRotate={!editGateDigits}
      enablePan={isTardisInterior ? false : editGateDigits || stage === 'free-roam' || inInterior}
      enableZoom={
        isTardisInterior
          ? false
          : editGateDigits ||
            stage === 'free-roam' ||
            stage === 'bodygraph' ||
            stage === 'intro' ||
            stage === 'corridor' ||
            stage === 'black-sun' ||
            inInterior
      }
      minDistance={isTardisInterior ? 0.22 : 1.5}
      maxDistance={isTardisInterior ? 0.28 : 2400}
      minPolarAngle={isTardisInterior ? 0.1 : 0}
      maxPolarAngle={isTardisInterior ? Math.PI - 0.1 : Math.PI / 2}
      onStart={() => {
        isUserInteracting.current = true;
      }}
      onEnd={() => {
        isUserInteracting.current = false;
      }}
    />
  );
}
