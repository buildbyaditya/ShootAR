import { useEffect, useRef } from 'react';
import { syncCanvasDpr } from '../vision/CoordinateMapper';
import { VISION_CONFIG, type CameraFacingMode, type TrackedTarget, type VisionMetrics } from '../vision/types';

export interface VisionDebugOverlayProps {
  debugMode: boolean;
  targetsRef: React.MutableRefObject<TrackedTarget[]>;
  metricsRef: React.MutableRefObject<VisionMetrics>;
  facingMode: CameraFacingMode;
  activeWeaponName?: string;
  nozzleDebugActive?: boolean;
}

/**
 * 60-FPS Transparent Debug Canvas Overlay (`pointer-events: none`).
 * Reads `targetsRef.current` & `metricsRef.current` directly inside `requestAnimationFrame`
 * (ZERO React re-renders!) when `debugMode === true`.
 *
 * Draws:
 *  - Red Box (#EF4444, 2.5px) on `headBox` + `HEAD [FACE]` / `HEAD [POSE]`
 *  - Green Box (#22C55E, 2px) on `bodyBox` + `BODY`
 *  - Blue Outline (#3B82F6) on `fullBox` + `ID #X | HP X/200 | POSTURE | CONF%`
 *  - Faint Cyan Boxes on `limbBoxes`
 *  - Yellow Velocity Vector Arrow (#FACC15, 3px + arrowhead) labeled LEFT / RIGHT / STILL + px/s
 *  - Muzzle Aim-Convergence Crosshair guide
 *  - Top-Left Live Telemetry Panel (FPS, inference ms, GPU/CPU delegate, facing mode, target count, nozzle status)
 */
export function VisionDebugOverlay({
  debugMode,
  targetsRef,
  metricsRef,
  facingMode,
  activeWeaponName = 'Weapon',
  nozzleDebugActive = true,
}: VisionDebugOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ facingMode, activeWeaponName, nozzleDebugActive });
  propsRef.current = { facingMode, activeWeaponName, nozzleDebugActive };

  useEffect(() => {
    if (!debugMode) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      return;
    }
    if (!ctx) return;

    let rafId = 0;

    const drawArrow = (
      c: CanvasRenderingContext2D,
      x1: number,
      y1: number,
      x2: number,
      y2: number,
    ) => {
      const headLen = 10;
      const angle = Math.atan2(y2 - y1, x2 - x1);
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
      c.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
      c.moveTo(x2, y2);
      c.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
      c.stroke();
    };

    const drawTag = (
      c: CanvasRenderingContext2D,
      text: string,
      x: number,
      y: number,
      bg: string,
      fg = '#FFFFFF',
    ) => {
      c.font = '700 10px ui-monospace, SFMono-Regular, monospace';
      const w = c.measureText(text).width + 8;
      const h = 15;
      const ty = Math.max(2, y - h);
      c.fillStyle = bg;
      c.fillRect(x, ty, w, h);
      c.fillStyle = fg;
      c.textAlign = 'left';
      c.fillText(text, x + 4, ty + 11);
    };

    const renderFrame = () => {
      rafId = requestAnimationFrame(renderFrame);
      const { viewW, viewH } = syncCanvasDpr(canvas, ctx!, 2);
      ctx!.clearRect(0, 0, viewW, viewH);

      const targets = targetsRef.current;
      const metrics = metricsRef.current;
      const p = propsRef.current;

      // 1. Render every tracked human target's hitboxes & velocity vector
      for (const t of targets) {
        const isImmune = t.lifeState === 'immune_respawn';

        // Faint Cyan Limb Boxes
        ctx!.strokeStyle = 'rgba(34, 211, 238, 0.45)';
        ctx!.lineWidth = 1.25;
        for (const lb of t.limbBoxes) {
          ctx!.strokeRect(lb.x, lb.y, lb.width, lb.height);
        }

        // Blue Full Enemy Outline (#3B82F6; Gold when 5s immune)
        ctx!.save();
        ctx!.strokeStyle = isImmune ? '#FACC15' : '#3B82F6';
        ctx!.lineWidth = 2;
        ctx!.setLineDash([6, 4]);
        ctx!.strokeRect(t.fullBox.x, t.fullBox.y, t.fullBox.width, t.fullBox.height);
        ctx!.restore();

        drawTag(
          ctx!,
          `ID #${t.id} | HP ${Math.ceil(t.hp)}/${t.maxHp} | ${t.posture.toUpperCase()} | ${Math.round(t.confidence * 100)}%${isImmune ? ' [IMMUNE]' : ''}`,
          t.fullBox.x,
          t.fullBox.y - 2,
          isImmune ? 'rgba(180, 130, 0, 0.92)' : 'rgba(37, 99, 235, 0.88)',
        );

        // Green Body Box (#22C55E, 2px)
        ctx!.fillStyle = 'rgba(34, 197, 94, 0.08)';
        ctx!.fillRect(t.bodyBox.x, t.bodyBox.y, t.bodyBox.width, t.bodyBox.height);
        ctx!.strokeStyle = '#22C55E';
        ctx!.lineWidth = 2;
        ctx!.strokeRect(t.bodyBox.x, t.bodyBox.y, t.bodyBox.width, t.bodyBox.height);
        drawTag(ctx!, 'BODY', t.bodyBox.x, t.bodyBox.y + 15, 'rgba(22, 163, 74, 0.85)');

        // Red Headshot Box (#EF4444) + exact inner precision headshot ellipse
        ctx!.strokeStyle = 'rgba(239, 68, 68, 0.55)';
        ctx!.lineWidth = 1.25;
        ctx!.strokeRect(t.headBox.x, t.headBox.y, t.headBox.width, t.headBox.height);
        const rx = Math.max(2, t.headBox.width * VISION_CONFIG.headCoreScale * 0.5 + VISION_CONFIG.headPrecisionRadiusPx);
        const ry = Math.max(2, t.headBox.height * VISION_CONFIG.headCoreScale * 0.5 + VISION_CONFIG.headPrecisionRadiusPx);
        ctx!.fillStyle = 'rgba(239, 68, 68, 0.22)';
        ctx!.strokeStyle = '#EF4444';
        ctx!.lineWidth = 2.2;
        ctx!.beginPath();
        ctx!.ellipse(t.headBox.centerX, t.headBox.centerY, rx, ry, 0, 0, Math.PI * 2);
        ctx!.fill();
        ctx!.stroke();
        const headLabel =
          t.headSource === 'face_detector'
            ? 'HEAD [FACE]'
            : t.headSource === 'object_fallback'
              ? 'HEAD [BODY-EST]'
              : 'HEAD [POSE]';
        drawTag(ctx!, headLabel, t.headBox.x, t.headBox.y - 1, 'rgba(220, 38, 38, 0.92)');

        // Yellow Velocity Vector Arrow (#FACC15, 3px + arrowhead)
        const vecX = Math.max(-130, Math.min(130, t.velocity.vx * 0.25));
        const vecY = Math.max(-130, Math.min(130, t.velocity.vy * 0.25));
        const startX = t.bodyBox.centerX;
        const startY = t.bodyBox.centerY;
        const endX = startX + vecX;
        const endY = startY + vecY;

        ctx!.strokeStyle = '#FACC15';
        ctx!.lineWidth = 3;
        if (Math.hypot(vecX, vecY) > 6) {
          drawArrow(ctx!, startX, startY, endX, endY);
        }
        drawTag(
          ctx!,
          `${t.direction.toUpperCase()} ${Math.round(t.velocity.speed)} px/s`,
          startX - 38,
          startY + 22,
          'rgba(15, 23, 42, 0.84)',
          '#FACC15',
        );
      }

      // 2. Muzzle Aim-Convergence Crosshair Guide (viewport center)
      const cx = viewW * 0.5;
      const cy = viewH * 0.5;
      ctx!.strokeStyle = 'rgba(0, 255, 255, 0.65)';
      ctx!.lineWidth = 1.2;
      ctx!.beginPath();
      ctx!.arc(cx, cy, 14, 0, Math.PI * 2);
      ctx!.moveTo(cx - 22, cy); ctx!.lineTo(cx - 8, cy);
      ctx!.moveTo(cx + 8, cy); ctx!.lineTo(cx + 22, cy);
      ctx!.moveTo(cx, cy - 22); ctx!.lineTo(cx, cy - 8);
      ctx!.moveTo(cx, cy + 8); ctx!.lineTo(cx, cy + 22);
      ctx!.stroke();

      // 3. Top-Left Live Telemetry Panel
      const panelX = 12;
      const panelY = 64;
      const panelW = 248;
      const panelH = 108;
      ctx!.fillStyle = 'rgba(5, 11, 20, 0.82)';
      ctx!.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx!.lineWidth = 1.25;
      ctx!.beginPath();
      ctx!.roundRect(panelX, panelY, panelW, panelH, 10);
      ctx!.fill();
      ctx!.stroke();

      const lines = [
        `VISION DEBUG · FPS: ${metrics.fps} | LATENCY: ${metrics.inferenceMs.toFixed(1)} ms`,
        `MODELS: ${metrics.activeModels ?? metrics.activeDelegate} | CAM: ${p.facingMode.toUpperCase()}`,
        `HUMANS DETECTED: ${targets.length} (MAX 3)`,
        `WEAPON: ${p.activeWeaponName}`,
        `NOZZLE GIZMO: ${p.nozzleDebugActive ? '3D BORE LOCK ACTIVE' : 'OFF'}`,
      ];
      ctx!.font = '700 10.5px ui-monospace, SFMono-Regular, monospace';
      ctx!.textAlign = 'left';
      lines.forEach((line, idx) => {
        ctx!.fillStyle = idx === 0 ? '#38BDF8' : idx === 4 ? '#F0ABFC' : '#E2E8F0';
        ctx!.fillText(line, panelX + 10, panelY + 20 + idx * 18);
      });
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [debugMode, targetsRef, metricsRef]);

  if (!debugMode) return null;

  return (
    <canvas
      ref={canvasRef}
      data-testid="vision-debug-overlay"
      className="pointer-events-none fixed inset-0 z-25 h-full w-full"
    />
  );
}
