import { useEffect, useRef } from 'react';
import type { DetectedHumanTarget, HitZone, TargetEntityType } from '../../cv/cvTypes';
import { pointInRect } from '../../cv/hitTest';

export interface OnHitVfxEvent {
  id: number;
  /** Strict entity classification: DRONE = sparks only (ZERO BLOOD), HUMAN_PVP = directional blood VFX */
  targetType: TargetEntityType;
  /** Normalized viewport coords [0..1] anchored to exact hit point */
  x: number;
  y: number;
  damage: number;
  zone: HitZone;
  headshot: boolean;
  eliminated: boolean;
  pointsAwarded?: number;
  trackId?: string;
}

interface HitFeedbackCanvasProps {
  hitEvents: OnHitVfxEvent[];
  cvTargets: DetectedHumanTarget[];
  showDebugBoxes?: boolean;
}

interface ImpactParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
  gravity: number;
  isStreak: boolean;
  /** 'blood' strictly for HUMAN_PVP; 'spark' strictly for DRONE */
  kind: 'blood' | 'spark';
  color: string;
}

interface AnchorBloodDrip {
  trackId?: string;
  relX: number;
  relY: number;
  screenX: number;
  screenY: number;
  life: number;
  maxLife: number;
  isHeadshot: boolean;
}

interface FloatingDamagePop {
  x: number;
  y: number;
  text: string;
  subText?: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

/**
 * High-FPS transparent 2D HUD VFX overlay layered cleanly over the live rear camera feed.
 * Strictly separates Entity VFX by `targetType`:
 *  - `HUMAN_PVP`: Directional crimson blood mist burst, fine droplets/splatter, wound bleed drip,
 *                 enhanced headshot crimson blood-blast anchored to exact live Pose hit coords.
 *  - `DRONE`:     ZERO BLOOD EVER! Crisp amber-gold metallic spark streaks + floating damage numbers only
 *                 (3D metallic sparks, electric arc flash, smoke, & fiery fireball render in Three.js).
 *  - Also draws ultra-minimal tactical corner lock brackets over real detected humans (never virtual dolls!).
 */
export function HitFeedbackCanvas({
  hitEvents,
  cvTargets,
  showDebugBoxes = false,
}: HitFeedbackCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<ImpactParticle[]>([]);
  const dripsRef = useRef<AnchorBloodDrip[]>([]);
  const popsRef = useRef<FloatingDamagePop[]>([]);
  const seenIdsRef = useRef<Set<number>>(new Set());
  const targetsRef = useRef<DetectedHumanTarget[]>(cvTargets);
  const debugRef = useRef(showDebugBoxes);
  targetsRef.current = cvTargets;
  debugRef.current = showDebugBoxes;

  useEffect(() => {
    const canvas = canvasRef.current;
    const w = canvas?.clientWidth || window.innerWidth || 960;
    const h = canvas?.clientHeight || window.innerHeight || 540;

    for (const ev of hitEvents) {
      if (seenIdsRef.current.has(ev.id)) continue;
      seenIdsRef.current.add(ev.id);
      if (seenIdsRef.current.size > 60) {
        const first = seenIdsRef.current.values().next().value;
        if (first !== undefined) seenIdsRef.current.delete(first);
      }

      const px = ev.x * w;
      const py = ev.y * h;

      if (ev.targetType === 'HUMAN_PVP') {
        // HUMAN / LIVE CAMERA PvP: Directional crimson blood mist + fine splatter spray!
        const count = ev.headshot ? 46 : ev.eliminated ? 30 : 18;
        const sprayBiasAngle = (Math.random() - 0.5) * 0.9;
        for (let i = 0; i < count; i++) {
          const angle =
            i < count * 0.65
              ? sprayBiasAngle + (Math.random() - 0.5) * 1.35 + (Math.random() < 0.5 ? 0 : Math.PI)
              : Math.random() * Math.PI * 2;
          const speed = ev.headshot ? 130 + Math.random() * 340 : 55 + Math.random() * 190;
          const maxLife = ev.headshot ? 0.55 + Math.random() * 0.45 : 0.4 + Math.random() * 0.32;
          particlesRef.current.push({
            x: px + (Math.random() - 0.5) * 8,
            y: py + (Math.random() - 0.5) * 8,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - (ev.headshot ? 65 : 28),
            radius: ev.headshot ? 2.4 + Math.random() * 4.8 : 1.7 + Math.random() * 3.1,
            life: maxLife,
            maxLife,
            gravity: ev.headshot ? 430 : 340,
            isStreak: ev.headshot && i % 2 === 0,
            kind: 'blood',
            color: i % 3 === 0 ? 'rgba(220, 20, 42,' : 'rgba(155, 8, 22,',
          });
        }

        // Anchored crimson wound mist & drip ONLY on HUMAN_PVP targets
        const matchedTarget = ev.trackId
          ? targetsRef.current.find((t) => t.trackId === ev.trackId)
          : undefined;
        const refBox = matchedTarget
          ? ev.zone === 'head'
            ? matchedTarget.headBox
            : matchedTarget.bodyBox
          : null;
        dripsRef.current.push({
          trackId: ev.trackId,
          relX: refBox && refBox.w > 0 ? (ev.x - refBox.x) / refBox.w : 0.5,
          relY: refBox && refBox.h > 0 ? (ev.y - refBox.y) / refBox.h : 0.5,
          screenX: ev.x,
          screenY: ev.y,
          life: ev.headshot ? 1.1 : 0.8,
          maxLife: ev.headshot ? 1.1 : 0.8,
          isHeadshot: ev.headshot,
        });

        popsRef.current.push({
          x: px,
          y: py - 10,
          text: ev.headshot ? `HEADSHOT -${ev.damage}` : `-${ev.damage}`,
          subText: ev.pointsAwarded && ev.pointsAwarded > 0 ? `+${ev.pointsAwarded} PTS` : undefined,
          color: ev.headshot ? '#FF2442' : ev.eliminated ? '#FFB800' : '#FFFFFF',
          scale: ev.headshot ? 1.35 : 1.0,
          life: ev.headshot ? 1.05 : 0.72,
          maxLife: ev.headshot ? 1.05 : 0.72,
        });
      } else {
        // DRONE TARGET: ZERO BLOOD EVER! Bright metallic sparks & crisp amber damage pop only!
        const sparkCount = ev.eliminated ? 24 : 12;
        for (let i = 0; i < sparkCount; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = ev.eliminated ? 140 + Math.random() * 290 : 90 + Math.random() * 210;
          const maxLife = 0.25 + Math.random() * 0.28;
          particlesRef.current.push({
            x: px + (Math.random() - 0.5) * 6,
            y: py + (Math.random() - 0.5) * 6,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 40,
            radius: 1.5 + Math.random() * 2.2,
            life: maxLife,
            maxLife,
            gravity: 460,
            isStreak: true,
            kind: 'spark',
            color: i % 4 === 0 ? 'rgba(186, 230, 253,' : 'rgba(255, 184, 28,',
          });
        }

        popsRef.current.push({
          x: px,
          y: py - 12,
          text: ev.eliminated ? `DESTROYED` : `-${ev.damage}`,
          subText: ev.pointsAwarded && ev.pointsAwarded > 0 ? `+${ev.pointsAwarded} PTS` : undefined,
          color: ev.eliminated ? '#FF8C00' : '#FDE047',
          scale: ev.eliminated ? 1.15 : 0.96,
          life: 0.75,
          maxLife: 0.75,
        });
      }
    }
  }, [hitEvents]);

  useEffect(() => {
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
    let lastTs = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || window.innerWidth;
      const h = canvas.clientHeight || window.innerHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const drawCornerBrackets = (
      c: CanvasRenderingContext2D,
      rx: number,
      ry: number,
      rw: number,
      rh: number,
      stroke: string,
      len = 10,
    ) => {
      const l = Math.min(len, rw * 0.28, rh * 0.28);
      c.strokeStyle = stroke;
      c.lineWidth = 1.8;
      c.beginPath();
      // Top-left
      c.moveTo(rx, ry + l); c.lineTo(rx, ry); c.lineTo(rx + l, ry);
      // Top-right
      c.moveTo(rx + rw - l, ry); c.lineTo(rx + rw, ry); c.lineTo(rx + rw, ry + l);
      // Bottom-left
      c.moveTo(rx, ry + rh - l); c.lineTo(rx, ry + rh); c.lineTo(rx + l, ry + rh);
      // Bottom-right
      c.moveTo(rx + rw - l, ry + rh); c.lineTo(rx + rw, ry + rh); c.lineTo(rx + rw, ry + rh - l);
      c.stroke();
    };

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const w = canvas.clientWidth || window.innerWidth;
      const h = canvas.clientHeight || window.innerHeight;
      ctx!.clearRect(0, 0, w, h);

      // 0. Minimal tactical corner brackets over real live-camera detected humans (never virtual dolls!)
      for (const t of targetsRef.current) {
        const onHead = pointInRect(0.5, 0.5, t.headBox);
        const onBody =
          pointInRect(0.5, 0.5, t.bodyBox) ||
          (t.limbBoxes ?? []).some((lb) => pointInRect(0.5, 0.5, lb));

        if (onHead || onBody || debugRef.current) {
          const bracketColor = onHead
            ? 'rgba(255, 36, 66, 0.88)'
            : onBody
              ? 'rgba(255, 184, 0, 0.78)'
              : 'rgba(255, 255, 255, 0.35)';
          drawCornerBrackets(
            ctx!,
            t.fullBox.x * w,
            t.fullBox.y * h,
            t.fullBox.w * w,
            t.fullBox.h * h,
            bracketColor,
            12,
          );
          if (onHead) {
            drawCornerBrackets(
              ctx!,
              t.headBox.x * w,
              t.headBox.y * h,
              t.headBox.w * w,
              t.headBox.h * h,
              'rgba(255, 36, 66, 0.95)',
              7,
            );
          }
        }

        if (debugRef.current) {
          ctx!.strokeStyle = 'rgba(255, 68, 68, 0.85)';
          ctx!.lineWidth = 1.6;
          ctx!.strokeRect(t.headBox.x * w, t.headBox.y * h, t.headBox.w * w, t.headBox.h * h);
          ctx!.strokeStyle = 'rgba(0, 229, 255, 0.7)';
          ctx!.strokeRect(t.bodyBox.x * w, t.bodyBox.y * h, t.bodyBox.w * w, t.bodyBox.h * h);
          ctx!.strokeStyle = 'rgba(250, 204, 21, 0.55)';
          for (const lb of t.limbBoxes ?? []) {
            ctx!.strokeRect(lb.x * w, lb.y * h, lb.w * w, lb.h * h);
          }
        }
      }

      // 1. Anchored crimson mist & wound drips (HUMAN_PVP ONLY)
      for (let i = dripsRef.current.length - 1; i >= 0; i--) {
        const d = dripsRef.current[i]!;
        d.life -= dt;
        if (d.life <= 0) {
          dripsRef.current.splice(i, 1);
          continue;
        }
        const ratio = d.life / d.maxLife;
        let ax = d.screenX * w;
        let ay = d.screenY * h;
        if (d.trackId) {
          const live = targetsRef.current.find((t) => t.trackId === d.trackId);
          if (live) {
            const box = d.isHeadshot ? live.headBox : live.bodyBox;
            ax = (box.x + box.w * d.relX) * w;
            ay = (box.y + box.h * d.relY) * h;
          }
        }
        const maxR = d.isHeadshot ? 64 : 24;
        const curR = maxR * (1 - ratio * 0.45);
        const grad = ctx!.createRadialGradient(ax, ay, 2, ax, ay, curR);
        grad.addColorStop(0, `rgba(215, 16, 36, ${0.82 * ratio})`);
        grad.addColorStop(0.55, `rgba(145, 8, 22, ${0.44 * ratio})`);
        grad.addColorStop(1, 'rgba(110, 0, 12, 0)');
        ctx!.fillStyle = grad;
        ctx!.beginPath();
        ctx!.arc(ax, ay, curR, 0, Math.PI * 2);
        ctx!.fill();

        const dripDrop = (1 - ratio) * (d.isHeadshot ? 42 : 24);
        ctx!.strokeStyle = `rgba(175, 10, 26, ${0.72 * ratio})`;
        ctx!.lineWidth = d.isHeadshot ? 3.2 : 2.0;
        ctx!.beginPath();
        ctx!.moveTo(ax, ay);
        ctx!.lineTo(ax, ay + dripDrop);
        ctx!.stroke();
      }

      // 2. Entity-typed particles (crimson blood for HUMAN_PVP; hot metallic sparks for DRONE)
      for (let i = particlesRef.current.length - 1; i >= 0; i--) {
        const p = particlesRef.current[i]!;
        p.life -= dt;
        if (p.life <= 0) {
          particlesRef.current.splice(i, 1);
          continue;
        }
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const alpha = Math.max(0, p.life / p.maxLife);

        if (p.isStreak) {
          ctx!.strokeStyle = `${p.color} ${alpha * 0.95})`;
          ctx!.lineWidth = p.kind === 'spark' ? 2.0 : p.radius * 0.72;
          ctx!.beginPath();
          ctx!.moveTo(p.x, p.y);
          ctx!.lineTo(p.x - p.vx * 0.032, p.y - p.vy * 0.032);
          ctx!.stroke();
        } else {
          ctx!.fillStyle = `${p.color} ${alpha * 0.92})`;
          ctx!.beginPath();
          ctx!.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx!.fill();
        }
      }

      // 3. Minimalist floating damage pops
      for (let i = popsRef.current.length - 1; i >= 0; i--) {
        const pop = popsRef.current[i]!;
        pop.life -= dt;
        if (pop.life <= 0) {
          popsRef.current.splice(i, 1);
          continue;
        }
        pop.y -= 44 * dt;
        const alpha = Math.min(1, (pop.life / pop.maxLife) * 1.4);
        ctx!.save();
        ctx!.globalAlpha = alpha;
        ctx!.textAlign = 'center';
        ctx!.font = `900 ${Math.round(18 * pop.scale)}px system-ui, -apple-system, sans-serif`;
        ctx!.lineWidth = 4;
        ctx!.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx!.strokeText(pop.text, pop.x, pop.y);
        ctx!.fillStyle = pop.color;
        ctx!.fillText(pop.text, pop.x, pop.y);
        if (pop.subText) {
          ctx!.font = `800 12px ui-monospace, monospace`;
          ctx!.strokeText(pop.subText, pop.x, pop.y + 16);
          ctx!.fillStyle = '#FDE047';
          ctx!.fillText(pop.subText, pop.x, pop.y + 16);
        }
        ctx!.restore();
      }
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      data-testid="hit-feedback-canvas"
      className="pointer-events-none absolute inset-0 z-12 h-full w-full"
    />
  );
}
