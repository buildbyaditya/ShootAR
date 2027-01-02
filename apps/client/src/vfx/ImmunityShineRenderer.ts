import type { TrackedTarget } from '../vision/types';

interface GoldenSparkle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
  isWhiteCore: boolean;
}

interface BlockedShotRipple {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
}

interface TargetShineState {
  flashBoost: number; // +0.35 decaying over 140ms on blocked shot
  sparkleAccum: number;
}

const SPARKLE_POOL_SIZE = 56;
const RIPPLE_POOL_SIZE = 12;

/**
 * Computes exact dynamic golden glow alpha & pulse across the 5.0-second (`5000ms`) immortality window:
 *  - `0..250ms`: bright entrance golden burst peaking at 1.0
 *  - `250..4000ms`: smooth rhythmic breathing shine (`0.78 + 0.22 * sin(elapsed * 0.008)`)
 *  - `4000..5000ms`: faster gentle ending shimmer (`sin(elapsed * 0.024)`) smoothly fading to 0.0
 *    over the final 350ms (purely visual — ZERO countdown text or ugly polygon boxes!).
 */
export function computeImmunityAlpha(
  nowMs: number,
  immuneStartedAt: number,
  immuneUntil: number,
): number {
  const elapsed = nowMs - immuneStartedAt;
  const remaining = immuneUntil - nowMs;
  if (elapsed < 0 || remaining <= 0) return 0;

  if (elapsed < 250) {
    const t = elapsed / 250;
    return Math.min(1, 0.55 + Math.sin(t * Math.PI * 0.5) * 0.45);
  }

  if (remaining <= 1000) {
    const shimmer = 0.62 + 0.38 * Math.sin(elapsed * 0.024);
    const fadeOut = remaining < 350 ? Math.max(0, remaining / 350) : 1;
    return shimmer * fadeOut;
  }

  return 0.78 + 0.22 * Math.sin(elapsed * 0.008);
}

/**
 * Sleek, Pure-Visual 60-FPS Golden/Yellow Respawn Immunity Shine Aura Renderer.
 * ZERO ugly polygon hulls, ZERO boxy outlines, ZERO text, ZERO React re-renders!
 *
 * Instead of a jagged polygon outline, renders an unmistakable AAA golden shield radiance
 * hugging ONLY the actual killed player's head, shoulders, and torso:
 *  1. Soft radiant liquid-gold aura glow centered on the head & chest core.
 *  2. Sweeping vertical golden-white shimmer beam gliding upward through the body.
 *  3. Subtle glowing golden halo shimmer over the head crown.
 *  4. Rising golden-white sparkle motes floating off the shoulders & torso.
 *  5. Expanding golden deflect ripple ring at the exact impact point when shot during immunity.
 */
export class ImmunityShineRenderer {
  private readonly sparkles: GoldenSparkle[];
  private readonly ripples: BlockedShotRipple[];
  private readonly stateByTarget = new Map<number, TargetShineState>();

  private sparkleCursor = 0;
  private rippleCursor = 0;

  constructor() {
    this.sparkles = Array.from({ length: SPARKLE_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: -26,
      radius: 2,
      life: 0,
      maxLife: 0.55,
      isWhiteCore: false,
    }));

    this.ripples = Array.from({ length: RIPPLE_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      radius: 6,
      maxRadius: 38,
      life: 0,
      maxLife: 0.24,
    }));
  }

  private allocSparkle(): GoldenSparkle {
    const s = this.sparkles[this.sparkleCursor]!;
    this.sparkleCursor = (this.sparkleCursor + 1) % this.sparkles.length;
    return s;
  }

  private allocRipple(): BlockedShotRipple {
    const r = this.ripples[this.rippleCursor]!;
    this.rippleCursor = (this.rippleCursor + 1) % this.ripples.length;
    return r;
  }

  public triggerBlockedShotRipple(targetId: number, x: number, y: number): void {
    let st = this.stateByTarget.get(targetId);
    if (!st) {
      st = { flashBoost: 0, sparkleAccum: 0 };
      this.stateByTarget.set(targetId, st);
    }
    st.flashBoost = 0.38;

    const r = this.allocRipple();
    r.active = true;
    r.x = x;
    r.y = y;
    r.radius = 6;
    r.maxRadius = 40;
    r.life = 0.24;
    r.maxLife = 0.24;

    for (let i = 0; i < 4; i++) {
      const sp = this.allocSparkle();
      const ang = Math.random() * Math.PI * 2;
      const spd = 50 + Math.random() * 80;
      sp.active = true;
      sp.x = x;
      sp.y = y;
      sp.vx = Math.cos(ang) * spd;
      sp.vy = Math.sin(ang) * spd - 20;
      sp.radius = 1.8 + Math.random() * 1.8;
      sp.maxLife = 0.34 + Math.random() * 0.2;
      sp.life = sp.maxLife;
      sp.isWhiteCore = i % 2 === 0;
    }
  }

  public getActiveSparkleCount(): number {
    let c = 0;
    for (const s of this.sparkles) if (s.active) c++;
    return c;
  }

  public getActiveRippleCount(): number {
    let c = 0;
    for (const r of this.ripples) if (r.active) c++;
    return c;
  }

  public hasActiveEffects(targets: ReadonlyArray<TrackedTarget>, nowMs: number): boolean {
    for (const t of targets) {
      if (t.lifeState === 'immune_respawn' && nowMs < t.immuneUntil) return true;
    }
    for (const s of this.sparkles) if (s.active) return true;
    for (const r of this.ripples) if (r.active) return true;
    return false;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    dtSec: number,
    targets: ReadonlyArray<TrackedTarget>,
    nowMs: number,
  ): void {
    const dt = Math.min(0.05, Math.max(0.001, dtSec));
    const activeImmuneIds = new Set<number>();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const target of targets) {
      if (target.lifeState !== 'immune_respawn' || nowMs >= target.immuneUntil) {
        continue;
      }

      activeImmuneIds.add(target.id);
      const baseAlpha = computeImmunityAlpha(nowMs, target.immuneStartedAt, target.immuneUntil);
      if (baseAlpha <= 0.005) continue;

      let st = this.stateByTarget.get(target.id);
      if (!st) {
        st = { flashBoost: 0, sparkleAccum: 0 };
        this.stateByTarget.set(target.id, st);
      }
      if (st.flashBoost > 0.001) {
        st.flashBoost = Math.max(0, st.flashBoost - (0.38 / 0.14) * dt);
      }

      const alpha = Math.min(1, baseAlpha + st.flashBoost);
      const elapsed = Math.max(0, nowMs - target.immuneStartedAt);
      const hb = target.headBox;
      const bb = target.bodyBox;

      // 1. Soft Radiant Golden Aura centered cleanly on Torso & Head (zero ugly boxy/polygon edges!)
      const torsoR = Math.max(bb.width, bb.height) * 0.72;
      const torsoGrad = ctx.createRadialGradient(
        bb.centerX,
        bb.centerY,
        torsoR * 0.08,
        bb.centerX,
        bb.centerY,
        torsoR,
      );
      torsoGrad.addColorStop(0, `rgba(255, 245, 190, ${(0.34 * alpha).toFixed(3)})`);
      torsoGrad.addColorStop(0.42, `rgba(255, 210, 40, ${(0.24 * alpha).toFixed(3)})`);
      torsoGrad.addColorStop(0.75, `rgba(255, 175, 0, ${(0.1 * alpha).toFixed(3)})`);
      torsoGrad.addColorStop(1, 'rgba(255, 175, 0, 0)');
      ctx.fillStyle = torsoGrad;
      ctx.beginPath();
      ctx.arc(bb.centerX, bb.centerY, torsoR, 0, Math.PI * 2);
      ctx.fill();

      const headR = Math.max(hb.width, hb.height) * 0.92;
      const headGrad = ctx.createRadialGradient(
        hb.centerX,
        hb.centerY,
        headR * 0.1,
        hb.centerX,
        hb.centerY,
        headR,
      );
      headGrad.addColorStop(0, `rgba(255, 251, 235, ${(0.38 * alpha).toFixed(3)})`);
      headGrad.addColorStop(0.5, `rgba(255, 215, 0, ${(0.22 * alpha).toFixed(3)})`);
      headGrad.addColorStop(1, 'rgba(255, 184, 0, 0)');
      ctx.fillStyle = headGrad;
      ctx.beginPath();
      ctx.arc(hb.centerX, hb.centerY, headR, 0, Math.PI * 2);
      ctx.fill();

      // 2. Sweeping Vertical Liquid-Gold Shimmer Wave gliding upward across the body
      const sweepFrac = 1 - ((elapsed * 0.00095) % 1); // Bottom -> Top sweep
      const bandY = hb.y + (bb.y + bb.height - hb.y) * sweepFrac;
      const bandRx = Math.max(bb.width * 0.56, 36);
      const bandRy = Math.max(16, bb.height * 0.12);
      const waveGrad = ctx.createRadialGradient(
        bb.centerX,
        bandY,
        2,
        bb.centerX,
        bandY,
        bandRx,
      );
      waveGrad.addColorStop(0, `rgba(255, 251, 235, ${(0.55 * alpha).toFixed(3)})`);
      waveGrad.addColorStop(0.55, `rgba(255, 215, 0, ${(0.25 * alpha).toFixed(3)})`);
      waveGrad.addColorStop(1, 'rgba(255, 184, 0, 0)');
      ctx.save();
      ctx.translate(bb.centerX, bandY);
      ctx.scale(1, bandRy / Math.max(1, bandRx));
      ctx.fillStyle = waveGrad;
      ctx.beginPath();
      ctx.arc(0, 0, bandRx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 3. Sleek Glowing Golden Respawn Halo Ring hovering gently above the head
      ctx.save();
      ctx.strokeStyle = `rgba(255, 226, 82, ${(0.72 * alpha).toFixed(3)})`;
      ctx.lineWidth = 2.6;
      ctx.shadowColor = '#FFD700';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.ellipse(
        hb.centerX,
        hb.y - 6,
        Math.max(18, hb.width * 0.48),
        Math.max(5, hb.height * 0.14),
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
      ctx.restore();

      // 4. Emit Rising Golden Shimmer Sparkles off shoulders, head & torso
      st.sparkleAccum += dt * (6.5 + st.flashBoost * 12);
      while (st.sparkleAccum >= 1) {
        st.sparkleAccum -= 1;
        const sp = this.allocSparkle();
        sp.active = true;
        sp.x = bb.x + Math.random() * bb.width;
        sp.y = hb.y + Math.random() * (bb.y + bb.height - hb.y);
        sp.vx = (Math.random() - 0.5) * 22;
        sp.vy = -(28 + Math.random() * 36);
        sp.radius = 1.6 + Math.random() * 2.2;
        sp.maxLife = 0.45 + Math.random() * 0.35;
        sp.life = sp.maxLife;
        sp.isWhiteCore = Math.random() < 0.45;
      }
    }

    for (const id of this.stateByTarget.keys()) {
      if (!activeImmuneIds.has(id)) {
        this.stateByTarget.delete(id);
      }
    }

    // Render pooled rising golden shimmer sparkles
    for (const sp of this.sparkles) {
      if (!sp.active) continue;
      sp.life -= dt;
      if (sp.life <= 0) {
        sp.active = false;
        continue;
      }
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      const ratio = Math.max(0, sp.life / sp.maxLife);
      const r = sp.radius * (0.5 + ratio * 0.5);
      // Fast additive concentric glow (eliminates expensive per-particle shadowBlur on mobile!)
      ctx.globalAlpha = ratio * 0.34;
      ctx.fillStyle = '#FFB800';
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r * 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = ratio * 0.94;
      ctx.fillStyle = sp.isWhiteCore ? '#FFFBEB' : '#FFD700';
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Render pooled blocked-shot golden deflect ripples
    for (const r of this.ripples) {
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.active = false;
        continue;
      }
      const prog = 1 - r.life / r.maxLife;
      const alpha = Math.max(0, r.life / r.maxLife);
      const curR = r.radius + (r.maxRadius - r.radius) * (1 - Math.pow(1 - prog, 2));
      ctx.globalAlpha = alpha * 0.32;
      ctx.strokeStyle = '#FFD700';
      ctx.lineWidth = Math.max(3, 8 * alpha);
      ctx.beginPath();
      ctx.arc(r.x, r.y, curR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = alpha * 0.92;
      ctx.strokeStyle = '#FFFBEB';
      ctx.lineWidth = Math.max(1.4, 3.0 * alpha);
      ctx.beginPath();
      ctx.arc(r.x, r.y, curR, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }
}
