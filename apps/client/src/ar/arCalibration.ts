import { useCallback, useState } from 'react';

/**
 * Blueprint AR Calibration State Machine (light-wars-ar-blueprint/ar/AR.md):
 * Happy path: idle -> requesting -> scanning -> stable -> calibrated -> tracking
 * Failure path: tracking -> lost -> paused -> recalibrating
 */
export type ArCalibrationState =
  | 'idle'
  | 'requesting'
  | 'scanning'
  | 'stable'
  | 'calibrated'
  | 'tracking'
  | 'lost'
  | 'paused'
  | 'recalibrating';

export interface ArOriginTransform {
  position: [number, number, number];
  rotationY: number;
  scale: number;
  calibratedAtTs: number;
  confidence: number; // 0..1
}

export interface ArCalibrationController {
  state: ArCalibrationState;
  origin: ArOriginTransform | null;
  beginRequest: () => void;
  beginScanning: () => void;
  markStable: (confidence?: number) => void;
  confirmOrigin: (headingYawRad: number, confidence?: number) => ArOriginTransform;
  reportTrackingLost: () => void;
  beginRecalibrating: () => void;
  resetCalibration: () => void;
}

export function useArCalibration(): ArCalibrationController {
  const [state, setState] = useState<ArCalibrationState>('idle');
  const [origin, setOrigin] = useState<ArOriginTransform | null>(null);

  const beginRequest = useCallback(() => setState('requesting'), []);
  const beginScanning = useCallback(() => setState('scanning'), []);

  const markStable = useCallback((confidence = 0.92) => {
    setState('stable');
    setOrigin((prev) =>
      prev
        ? { ...prev, confidence }
        : { position: [0, 0, 0], rotationY: 0, scale: 1, calibratedAtTs: Date.now(), confidence },
    );
  }, []);

  const confirmOrigin = useCallback(
    (headingYawRad: number, confidence = 0.96): ArOriginTransform => {
      const nextOrigin: ArOriginTransform = {
        position: [0, 0, 0],
        rotationY: Number(headingYawRad.toFixed(3)),
        scale: 1,
        calibratedAtTs: Date.now(),
        confidence,
      };
      setOrigin(nextOrigin);
      setState('calibrated');
      // Immediately transition into active tracking state after origin lock
      queueMicrotask(() => setState('tracking'));
      return nextOrigin;
    },
    [],
  );

  const reportTrackingLost = useCallback(() => {
    setState('lost');
    queueMicrotask(() => setState('paused'));
  }, []);

  const beginRecalibrating = useCallback(() => {
    setState('recalibrating');
  }, []);

  const resetCalibration = useCallback(() => {
    setState('idle');
    setOrigin(null);
  }, []);

  return {
    state,
    origin,
    beginRequest,
    beginScanning,
    markStable,
    confirmOrigin,
    reportTrackingLost,
    beginRecalibrating,
    resetCalibration,
  };
}
