import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

export interface ArMotionPose {
  enabled: boolean;
  supported: boolean;
  /** Full 3-axis AR/VR quaternion directly from mobile gyroscope/IMU (null until sensor fires) */
  quaternionRef: React.MutableRefObject<THREE.Quaternion | null>;
  /** Smooth vertical stride / hand parallax offset from mobile accelerometer */
  parallaxPosRef: React.MutableRefObject<THREE.Vector3>;
  /** Real-time world-space movement delta accumulated from accelerometer + camera direction */
  consumeWorldMoveDelta: () => { dx: number; dz: number };
  yawOffsetRad: number;
  pitchOffsetRad: number;
  requestGyroPermission: () => Promise<boolean>;
  recenterGyro: () => void;
}

const ZEE = new THREE.Vector3(0, 0, 1);
const EULER = new THREE.Euler();
const Q0 = new THREE.Quaternion();
const Q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); // -PI/2 around X for upright rear-camera hold

/**
 * Full 360° Mobile AR/VR Camera Orientation + Real-Time Accelerometer Navigation Engine.
 * - Uses full spherical 3-axis DeviceOrientation quaternion compensated for portrait/landscape.
 * - Integrates DeviceMotion linear acceleration + vertical stride step impulses projected
 *   along the camera's live facing vector so physically walking & turning moves your AR position
 *   in real time with ZERO virtual joystick.
 */
export function useDeviceGyro(wantEnabled: boolean, sensitivityScale = 1.0): ArMotionPose {
  const [supported, setSupported] = useState(
    () => typeof window !== 'undefined' && 'DeviceOrientationEvent' in window,
  );
  const [permitted, setPermitted] = useState(false);
  const [offsets, setOffsets] = useState({ yaw: 0, pitch: 0 });

  const quaternionRef = useRef<THREE.Quaternion | null>(null);
  const parallaxPosRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 0, 0));
  const worldDeltaRef = useRef<{ dx: number; dz: number }>({ dx: 0, dz: 0 });
  const velRef = useRef<{ vx: number; vz: number }>({ vx: 0, vz: 0 });
  const gravRef = useRef<{ x: number; y: number; z: number }>({ x: 0, y: 9.81, z: 0 });
  const lastStepTsRef = useRef<number>(0);

  const zeroYawRef = useRef<number | null>(null);
  const latestAlphaRef = useRef<number | null>(null);
  const currentYawRef = useRef<number>(0);
  const lastOffsetEmitMsRef = useRef<number>(0);
  const lastEmittedRef = useRef<{ yaw: number; pitch: number }>({ yaw: 0, pitch: 0 });
  const targetQuatRef = useRef<THREE.Quaternion>(new THREE.Quaternion());
  const smoothQuatRef = useRef<THREE.Quaternion>(new THREE.Quaternion());
  const hasSmoothedRef = useRef(false);

  const consumeWorldMoveDelta = useCallback(() => {
    const out = { dx: worldDeltaRef.current.dx, dz: worldDeltaRef.current.dz };
    worldDeltaRef.current.dx = 0;
    worldDeltaRef.current.dz = 0;
    return out;
  }, []);

  const recenterGyro = useCallback(() => {
    if (latestAlphaRef.current !== null) {
      zeroYawRef.current = latestAlphaRef.current;
    } else {
      zeroYawRef.current = null;
    }
    parallaxPosRef.current.set(0, 0, 0);
    worldDeltaRef.current = { dx: 0, dz: 0 };
    velRef.current = { vx: 0, vz: 0 };
    setOffsets({ yaw: 0, pitch: 0 });
  }, []);

  const requestGyroPermission = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      setSupported(false);
      return false;
    }
    setSupported(true);

    const DevOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    const DevMotion = window.DeviceMotionEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };

    try {
      if (typeof DevOrient.requestPermission === 'function') {
        const res = await DevOrient.requestPermission();
        if (typeof DevMotion?.requestPermission === 'function') {
          await DevMotion.requestPermission().catch(() => 'denied');
        }
        const ok = res === 'granted';
        setPermitted(ok);
        return ok;
      }
      setPermitted(true);
      return true;
    } catch {
      setPermitted(false);
      return false;
    }
  }, []);

  // Auto-enable on Android Chrome where DeviceOrientation does not require iOS requestPermission
  useEffect(() => {
    if (!wantEnabled || typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return;
    const DevOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof DevOrient.requestPermission !== 'function') {
      setPermitted(true);
    }
  }, [wantEnabled]);

  useEffect(() => {
    if (!wantEnabled || !permitted || typeof window === 'undefined') return;

    const getScreenOrientRad = () => {
      const angle =
        typeof screen !== 'undefined' && screen.orientation && typeof screen.orientation.angle === 'number'
          ? screen.orientation.angle
          : typeof window.orientation === 'number'
            ? Number(window.orientation)
            : 0;
      return THREE.MathUtils.degToRad(angle);
    };

    const onOrientation = (e: DeviceOrientationEvent) => {
      if (typeof e.alpha !== 'number' || typeof e.beta !== 'number' || typeof e.gamma !== 'number') {
        return;
      }
      latestAlphaRef.current = e.alpha;
      if (zeroYawRef.current === null) {
        zeroYawRef.current = e.alpha;
      }

      const relAlphaDeg = (e.alpha - zeroYawRef.current) * sensitivityScale;
      const alpha = THREE.MathUtils.degToRad(relAlphaDeg);
      const beta = THREE.MathUtils.degToRad(e.beta);
      const gamma = THREE.MathUtils.degToRad(e.gamma);
      const orient = getScreenOrientRad();

      EULER.set(beta, alpha, -gamma, 'YXZ');
      targetQuatRef.current.setFromEuler(EULER);
      targetQuatRef.current.multiply(Q1);
      targetQuatRef.current.multiply(Q0.setFromAxisAngle(ZEE, -orient));

      if (!hasSmoothedRef.current) {
        smoothQuatRef.current.copy(targetQuatRef.current);
        hasSmoothedRef.current = true;
      } else {
        // Adaptive anti-jitter SLERP: silky rock-steady when holding aim steady, responsive on fast turns
        const angDelta = smoothQuatRef.current.angleTo(targetQuatRef.current);
        const tSpeed = THREE.MathUtils.clamp(angDelta / 0.22, 0, 1);
        const slerpAlpha = 0.09 + 0.17 * tSpeed;
        smoothQuatRef.current.slerp(targetQuatRef.current, slerpAlpha);
      }

      quaternionRef.current = smoothQuatRef.current;

      const outEuler = new THREE.Euler().setFromQuaternion(smoothQuatRef.current, 'YXZ');
      currentYawRef.current = outEuler.y;
      // Throttle React state updates to avoid 60Hz re-renders inside ArenaLoader (3D canvas reads quaternionRef directly!)
      const nowMs = performance.now();
      if (
        nowMs - lastOffsetEmitMsRef.current >= 75 &&
        (Math.abs(outEuler.y - lastEmittedRef.current.yaw) > 0.014 ||
          Math.abs(outEuler.x - lastEmittedRef.current.pitch) > 0.014)
      ) {
        lastOffsetEmitMsRef.current = nowMs;
        lastEmittedRef.current = { yaw: outEuler.y, pitch: outEuler.x };
        setOffsets({ yaw: outEuler.y, pitch: outEuler.x });
      }
    };

    // Real-time accelerometer navigation: linear motion + walking step detection projected along camera heading
    const onMotion = (e: DeviceMotionEvent) => {
      const dt = Math.min(0.05, Math.max(0.008, (e.interval || 16) / 1000));
      let ax = 0;
      let ay = 0;
      let az = 0;

      if (e.acceleration && typeof e.acceleration.x === 'number') {
        ax = e.acceleration.x || 0;
        ay = e.acceleration.y || 0;
        az = e.acceleration.z || 0;
      } else if (e.accelerationIncludingGravity && typeof e.accelerationIncludingGravity.x === 'number') {
        // High-pass filter to isolate linear motion from gravity
        const gx = e.accelerationIncludingGravity.x || 0;
        const gy = e.accelerationIncludingGravity.y || 0;
        const gz = e.accelerationIncludingGravity.z || 0;
        gravRef.current.x = gravRef.current.x * 0.85 + gx * 0.15;
        gravRef.current.y = gravRef.current.y * 0.85 + gy * 0.15;
        gravRef.current.z = gravRef.current.z * 0.85 + gz * 0.15;
        ax = gx - gravRef.current.x;
        ay = gy - gravRef.current.y;
        az = gz - gravRef.current.z;
      } else {
        return;
      }

      const yaw = currentYawRef.current;
      const fwdX = -Math.sin(yaw);
      const fwdZ = -Math.cos(yaw);
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);

      // 1. Direct lateral / forward accelerometer impulse with noise deadzone
      const latAcc = Math.abs(ax) > 0.45 && Math.abs(ax) < 16 ? ax : 0;
      const fwdAcc = Math.abs(az) > 0.45 && Math.abs(az) < 16 ? -az : 0;
      velRef.current.vx += (rightX * latAcc + fwdX * fwdAcc) * dt * 1.4;
      velRef.current.vz += (rightZ * latAcc + fwdZ * fwdAcc) * dt * 1.4;

      // 2. Real-time physical walking stride step impulse along live camera direction
      const now = performance.now();
      if (Math.abs(ay) > 1.75 && Math.abs(ay) < 18 && now - lastStepTsRef.current > 360) {
        lastStepTsRef.current = now;
        const stepSpeed = 1.65;
        velRef.current.vx += fwdX * stepSpeed;
        velRef.current.vz += fwdZ * stepSpeed;
      }

      // Apply velocity damping & speed cap (max 5.5 m/s) to prevent drift/teleportation
      velRef.current.vx *= 0.88;
      velRef.current.vz *= 0.88;
      const speed = Math.hypot(velRef.current.vx, velRef.current.vz);
      if (speed > 5.5) {
        velRef.current.vx = (velRef.current.vx / speed) * 5.5;
        velRef.current.vz = (velRef.current.vz / speed) * 5.5;
      }

      if (speed > 0.04) {
        worldDeltaRef.current.dx += velRef.current.vx * dt;
        worldDeltaRef.current.dz += velRef.current.vz * dt;
      }

      // Subtle vertical hand-bob parallax
      if (Math.abs(ay) > 0.3 && Math.abs(ay) < 16) {
        parallaxPosRef.current.y = THREE.MathUtils.clamp(
          parallaxPosRef.current.y + ay * 0.006,
          -0.25,
          0.25,
        );
      }
      parallaxPosRef.current.y *= 0.94;
    };

    window.addEventListener('deviceorientation', onOrientation, true);
    window.addEventListener('devicemotion', onMotion, true);
    return () => {
      window.removeEventListener('deviceorientation', onOrientation, true);
      window.removeEventListener('devicemotion', onMotion, true);
    };
  }, [wantEnabled, permitted, sensitivityScale]);

  return {
    enabled: wantEnabled && permitted,
    supported,
    quaternionRef,
    parallaxPosRef,
    consumeWorldMoveDelta,
    yawOffsetRad: offsets.yaw,
    pitchOffsetRad: offsets.pitch,
    requestGyroPermission,
    recenterGyro,
  };
}
