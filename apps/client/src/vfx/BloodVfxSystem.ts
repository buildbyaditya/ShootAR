import { BLOOD_VFX_CONFIG, type TrackedTarget } from '../vision/types';

interface BloodParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
  gravity: number;
  drag: number;
  kind: 'droplet' | 'mist' | 'speck' | 'streak';
  color: string;
}

interface BloodRing {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  jagged: boolean;
  color: string;
  coreFlash: boolean;
}

interface DamageFloatNumber {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  isHeadshot: boolean;
  life: number;
  maxLife: number;
}

interface DroneSparkParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
}

const BLOOD_PALETTE = ['#8B0000', '#B80F1A', '#DC143C', '#5A040A'] as const;
const SPARK_PALETTE = ['#FFD166', '#FFB703', '#FB8500', '#BAE6FD'] as const;

/**
 * High-FPS Zero-GC Object-Pooled Canvas 2D Combat VFX Renderer (60 FPS, ZERO React re-renders).
 *
 * STRICT ENTITY SEPARATION:
 *  - Live Camera Human Targets (`HUMAN_PVP`) -> `spawnBodyBlood` / `spawnHeadshotBloodyBlast`
 *  - Mechanical Drones (`DRONE`) -> `spawnDroneSparks` ONLY (ZERO blood ever!)
 *
 * Renders directional blood, 4-layer Headshot Bloody Blast, mechanical drone sparks,
 * crisp floating damage numbers (`-40`, `-50`, `-200`), crosshair hitmarker X, and crimson vignette.
 */
export class BloodVfxSystem {
  private readonly particles: BloodParticle[];
  private readonly rings: BloodRing[];
  private readonly damageNumbers: DamageFloatNumber[];
  private readonly sparks: DroneSparkParticle[];

  private particleCursor = 0;
  private ringCursor = 0;
  private damageCursor = 0;
  private sparkCursor = 0;

  private vignetteLife = 0;
  private vignetteMaxLife = BLOOD_VFX_CONFIG.vignetteDurationMs / 1000;

  private hitmarkerLife = 0;
  private hitmarkerMaxLife = 0.14;
  private hitmarkerCritical = false;

  private screenShakeAmp = 0;
  private screenShakeX = 0;
  private screenShakeY = 0;
  private mistSprite: HTMLCanvasElement | null = null;

  private ensureMistSprite(): HTMLCanvasElement | null {
    if (this.mistSprite) return this.mistSprite;
    if (typeof document === 'undefined') return null;
    try {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const gctx = c.getContext('2d');
      if (!gctx) return null;
      const grad = gctx.createRadialGradient(32, 32, 1, 32, 32, 31);
      grad.addColorStop(0, 'rgba(165, 10, 22, 0.92)');
      grad.addColorStop(0.55, 'rgba(120, 6, 16, 0.45)');
      grad.addColorStop(1, 'rgba(90, 0, 10, 0)');
      gctx.fillStyle = grad;
      gctx.fillRect(0, 0, 64, 64);
      this.mistSprite = c;
      return c;
    } catch {
      return null;
    }
  }

  public hasActiveEffects(): boolean {
    if (this.hitmarkerLife > 0 || this.vignetteLife > 0 || this.screenShakeAmp > 0.05) {
      return true;
    }
    for (const p of this.particles) if (p.active) return true;
    for (const r of this.rings) if (r.active) return true;
    for (const sp of this.sparks) if (sp.active) return true;
    for (const d of this.damageNumbers) if (d.active) return true;
    return false;
  }

  constructor() {
    this.particles = Array.from({ length: BLOOD_VFX_CONFIG.particlePoolSize }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 2,
      life: 0,
      maxLife: 0.4,
      gravity: 980,
      drag: 0.94,
      kind: 'droplet',
      color: '#B80F1A',
    }));

    this.rings = Array.from({ length: BLOOD_VFX_CONFIG.ringPoolSize }, () => ({
      active: false,
      x: 0,
      y: 0,
      radius: 8,
      maxRadius: 60,
      life: 0,
      maxLife: 0.25,
      jagged: false,
      color: '#DC143C',
      coreFlash: false,
    }));

    this.damageNumbers = Array.from({ length: BLOOD_VFX_CONFIG.floatTextPoolSize }, () => ({
      active: false,
      x: 0,
      y: 0,
      vy: -56,
      text: '',
      color: '#FFFFFF',
      isHeadshot: false,
      life: 0,
      maxLife: 0.65,
    }));

    this.sparks = Array.from({ length: BLOOD_VFX_CONFIG.sparkPoolSize }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 0.28,
      color: '#FFB703',
    }));
  }

  private allocParticle(): BloodParticle {
    const p = this.particles[this.particleCursor]!;
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;
    return p;
  }

  private allocRing(): BloodRing {
    const r = this.rings[this.ringCursor]!;
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;
    return r;
  }

  private allocDamageNumber(): DamageFloatNumber {
    const d = this.damageNumbers[this.damageCursor]!;
    this.damageCursor = (this.damageCursor + 1) % this.damageNumbers.length;
    return d;
  }

  private allocSpark(): DroneSparkParticle {
    const s = this.sparks[this.sparkCursor]!;
    this.sparkCursor = (this.sparkCursor + 1) % this.sparks.length;
    return s;
  }

  /**
   * 7.1 Standard Human Body / Limb Hit — Directional Blood Mist & Arterial Droplet Spray.
   */
  public spawnBodyBlood(x: number, y: number, intensity = 1.0): void {
    const scale = Math.max(0.6, Math.min(1.6, intensity));

    // 1. Brief 90ms deep crimson radial core glow
    const core = this.allocRing();
    core.active = true;
    core.x = x;
    core.y = y;
    core.radius = 6;
    core.maxRadius = 16 + Math.random() * 6 * scale;
    core.life = 0.095;
    core.maxLife = 0.095;
    core.jagged = false;
    core.coreFlash = true;
    core.color = 'rgba(185, 10, 24,';

    // 2. 3-5 soft radial-gradient dark-crimson mist clouds
    const mistCount =
      BLOOD_VFX_CONFIG.bodyMistCountMin +
      Math.floor(
        Math.random() * (BLOOD_VFX_CONFIG.bodyMistCountMax - BLOOD_VFX_CONFIG.bodyMistCountMin + 1),
      );
    for (let i = 0; i < mistCount; i++) {
      const p = this.allocParticle();
      const angle = Math.random() * Math.PI * 2;
      const spd = 24 + Math.random() * 65 * scale;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 10;
      p.y = y + (Math.random() - 0.5) * 10;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd - 14;
      p.radius = (14 + Math.random() * 14) * scale;
      p.maxLife = 0.32 + Math.random() * 0.16;
      p.life = p.maxLife;
      p.gravity = 45;
      p.drag = 0.9;
      p.kind = 'mist';
      p.color = 'rgba(155, 8, 18,';
    }

    // 3. 16-26 elongated velocity-aligned arterial droplets
    const dropletCount = Math.round(
      (BLOOD_VFX_CONFIG.bodyDropletCountMin +
        Math.floor(
          Math.random() *
            (BLOOD_VFX_CONFIG.bodyDropletCountMax - BLOOD_VFX_CONFIG.bodyDropletCountMin + 1),
        )) *
        scale,
    );
    const directionalBias = (Math.random() - 0.5) * 0.85;
    for (let i = 0; i < dropletCount; i++) {
      const p = this.allocParticle();
      const angle =
        i < dropletCount * 0.65
          ? directionalBias + (Math.random() - 0.5) * 1.4 + (i % 2 === 0 ? 0 : Math.PI)
          : Math.random() * Math.PI * 2;
      const spd = (120 + Math.random() * 300) * scale;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 6;
      p.y = y + (Math.random() - 0.5) * 6;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd - 48;
      p.radius = 2.0 + Math.random() * 2.8;
      p.maxLife = 0.34 + Math.random() * 0.24;
      p.life = p.maxLife;
      p.gravity = BLOOD_VFX_CONFIG.bodyGravityPxSec2;
      p.drag = 0.94;
      p.kind = 'droplet';
      p.color = BLOOD_PALETTE[i % BLOOD_PALETTE.length]!;
    }

    // 4. 6-10 crisp high-speed micro-splatter specks
    const speckCount =
      BLOOD_VFX_CONFIG.bodyMicroSpecksMin +
      Math.floor(
        Math.random() *
          (BLOOD_VFX_CONFIG.bodyMicroSpecksMax - BLOOD_VFX_CONFIG.bodyMicroSpecksMin + 1),
      );
    for (let i = 0; i < speckCount; i++) {
      const p = this.allocParticle();
      const angle = Math.random() * Math.PI * 2;
      const spd = 210 + Math.random() * 340;
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd - 35;
      p.radius = 1.1 + Math.random() * 1.1;
      p.maxLife = 0.24 + Math.random() * 0.16;
      p.life = p.maxLife;
      p.gravity = 720;
      p.drag = 0.95;
      p.kind = 'speck';
      p.color = '#DC143C';
    }
  }

  /**
   * 7.2 Headshot Elimination — Dramatic 4-Layer Headshot Bloody Blast centered on headBox!
   */
  public spawnHeadshotBloodyBlast(x: number, y: number, headSize = 56): void {
    const clampedHead = Math.max(36, Math.min(96, headSize));

    // Layer 1A: Intense bright-red + dark-scarlet core flash
    const flash = this.allocRing();
    flash.active = true;
    flash.x = x;
    flash.y = y;
    flash.radius = 12;
    flash.maxRadius = Math.max(36, Math.min(90, clampedHead * 0.95));
    flash.life = 0.24;
    flash.maxLife = 0.24;
    flash.jagged = false;
    flash.coreFlash = true;
    flash.color = 'rgba(235, 16, 36,';

    // Layer 1B: Rapidly expanding jagged crimson shockwave ring
    const shock = this.allocRing();
    shock.active = true;
    shock.x = x;
    shock.y = y;
    shock.radius = 10;
    shock.maxRadius = clampedHead * 1.9;
    shock.life = 0.28;
    shock.maxLife = 0.28;
    shock.jagged = true;
    shock.coreFlash = false;
    shock.color = '#EF4444';

    // Layer 2: 55-85 high-velocity 360-degree upward-biased bloody streaks & globules
    const blastCount =
      BLOOD_VFX_CONFIG.headshotParticleCountMin +
      Math.floor(
        Math.random() *
          (BLOOD_VFX_CONFIG.headshotParticleCountMax - BLOOD_VFX_CONFIG.headshotParticleCountMin + 1),
      );
    for (let i = 0; i < blastCount; i++) {
      const p = this.allocParticle();
      const angle = (i / blastCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.22;
      const spd = 220 + Math.random() * 560;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 14;
      p.y = y + (Math.random() - 0.5) * 14;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd - (95 + Math.random() * 140); // Upward explosive bias
      p.radius = i % 4 === 0 ? 3.4 + Math.random() * 3.2 : 1.9 + Math.random() * 2.5;
      p.maxLife = 0.42 + Math.random() * 0.44;
      p.life = p.maxLife;
      p.gravity = BLOOD_VFX_CONFIG.headshotGravityPxSec2;
      p.drag = 0.95;
      p.kind = i % 2 === 0 ? 'streak' : 'droplet';
      p.color = BLOOD_PALETTE[i % BLOOD_PALETTE.length]!;
    }

    // Layer 3: 10-14 billowing crimson mist plume clouds (650-950ms)
    const mistCount =
      BLOOD_VFX_CONFIG.headshotMistCountMin +
      Math.floor(
        Math.random() *
          (BLOOD_VFX_CONFIG.headshotMistCountMax - BLOOD_VFX_CONFIG.headshotMistCountMin + 1),
      );
    for (let i = 0; i < mistCount; i++) {
      const p = this.allocParticle();
      const angle = Math.random() * Math.PI * 2;
      const spd = 35 + Math.random() * 110;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 20;
      p.y = y + (Math.random() - 0.5) * 20;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd - 30;
      p.radius = 22 + Math.random() * 28;
      p.maxLife = 0.65 + Math.random() * 0.3;
      p.life = p.maxLife;
      p.gravity = 22;
      p.drag = 0.91;
      p.kind = 'mist';
      p.color = i % 2 === 0 ? 'rgba(175, 10, 24,' : 'rgba(115, 4, 14,';
    }

    // Layer 4: Outer-8% crimson edge vignette pulse + crisp 5px micro-shake
    this.vignetteMaxLife = BLOOD_VFX_CONFIG.vignetteDurationMs / 1000;
    this.vignetteLife = this.vignetteMaxLife;
    this.screenShakeAmp = Math.min(7, this.screenShakeAmp + 5.5);
  }

  /**
   * Mechanical Drone Hit / Destruction 2D Sparks — STRICTLY ZERO BLOOD EVER!
   */
  public spawnDroneSparks(x: number, y: number, eliminated: boolean): void {
    const count = eliminated ? 24 : 12;
    for (let i = 0; i < count; i++) {
      const sp = this.allocSpark();
      const angle = Math.random() * Math.PI * 2;
      const spd = eliminated ? 150 + Math.random() * 310 : 95 + Math.random() * 210;
      sp.active = true;
      sp.x = x + (Math.random() - 0.5) * 6;
      sp.y = y + (Math.random() - 0.5) * 6;
      sp.vx = Math.cos(angle) * spd;
      sp.vy = Math.sin(angle) * spd - 45;
      sp.maxLife = 0.24 + Math.random() * 0.24;
      sp.life = sp.maxLife;
      sp.color = SPARK_PALETTE[i % SPARK_PALETTE.length]!;
    }
  }

  /**
   * Spawns a crisp, compact floating damage number (`-50`, `-200`) right at the impact point.
   */
  public spawnDamageNumber(
    x: number,
    y: number,
    damage: number,
    isHeadshot = false,
    colorOverride?: string,
  ): void {
    const d = this.allocDamageNumber();
    d.active = true;
    d.x = x + (Math.random() - 0.5) * 18;
    d.y = y - 10;
    d.vy = isHeadshot ? -68 : -50;
    d.text = `-${Math.round(damage)}`;
    d.color = colorOverride ?? (isHeadshot ? '#FF2442' : '#FFFFFF');
    d.isHeadshot = isHeadshot;
    d.maxLife = isHeadshot ? 0.85 : 0.62;
    d.life = d.maxLife;
  }

  public getActiveDamageNumberCount(): number {
    let count = 0;
    for (const d of this.damageNumbers) if (d.active) count++;
    return count;
  }

  /**
   * Crisp crosshair hitmarker flash (120ms white X on body hit; 220ms crimson double-X on headshot/kill).
   */
  public triggerHitmarker(isHeadshotOrElimination: boolean): void {
    this.hitmarkerCritical = isHeadshotOrElimination;
    this.hitmarkerMaxLife = isHeadshotOrElimination ? 0.22 : 0.12;
    this.hitmarkerLife = this.hitmarkerMaxLife;
  }

  public getActiveParticleCount(): number {
    let count = 0;
    for (const p of this.particles) if (p.active) count++;
    return count;
  }

  public getActiveSparkCount(): number {
    let count = 0;
    for (const s of this.sparks) if (s.active) count++;
    return count;
  }

  /**
   * Renders pure visual combat VFX (blood mist/droplets, Headshot Bloody Blast, drone sparks,
   * crosshair hitmarker, and crimson headshot edge pulse) with ZERO on-screen text or HP labels.
   */
  public render(
    ctx: CanvasRenderingContext2D,
    dtSec: number,
    viewW: number,
    viewH: number,
    _targets?: ReadonlyArray<TrackedTarget>,
    _nowMs?: number,
  ): void {
    const dt = Math.min(0.05, Math.max(0.001, dtSec));

    // Update tactile headshot micro-shake
    if (this.screenShakeAmp > 0.05) {
      this.screenShakeAmp *= Math.pow(0.0008, dt);
      this.screenShakeX = (Math.random() - 0.5) * 2 * this.screenShakeAmp;
      this.screenShakeY = (Math.random() - 0.5) * 2 * this.screenShakeAmp;
    } else {
      this.screenShakeAmp = 0;
      this.screenShakeX = 0;
      this.screenShakeY = 0;
    }

    ctx.save();
    if (this.screenShakeAmp > 0.05) {
      ctx.translate(this.screenShakeX, this.screenShakeY);
    }

    // 1. Expanding Core Flash & Jagged Crimson Shockwave Rings
    for (const r of this.rings) {
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.active = false;
        continue;
      }
      const prog = 1 - r.life / r.maxLife;
      const alpha = Math.max(0, r.life / r.maxLife);
      const curR = r.radius + (r.maxRadius - r.radius) * (1 - Math.pow(1 - prog, 2.2));

      if (r.coreFlash) {
        const grad = ctx.createRadialGradient(r.x, r.y, 1, r.x, r.y, curR);
        grad.addColorStop(0, `${r.color}${(alpha * 0.92).toFixed(2)})`);
        grad.addColorStop(0.55, `rgba(140, 6, 18, ${(alpha * 0.55).toFixed(2)})`);
        grad.addColorStop(1, 'rgba(90, 0, 10, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(r.x, r.y, curR, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.save();
        ctx.globalAlpha = alpha * 0.9;
        ctx.strokeStyle = r.color;
        ctx.lineWidth = Math.max(1.5, 4.2 * alpha);
        ctx.beginPath();
        const segs = r.jagged ? 22 : 28;
        for (let s = 0; s <= segs; s++) {
          const ang = (s / segs) * Math.PI * 2;
          const jitter = r.jagged ? 1 + (s % 2 === 0 ? 0.14 : -0.1) : 1;
          const px = r.x + Math.cos(ang) * curR * jitter;
          const py = r.y + Math.sin(ang) * curR * jitter;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 3. Pooled Blood Mist Clouds, Arterial Droplets, Streaks & Micro-Specks
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      const dragPow = Math.pow(p.drag, dt * 60);
      p.vx *= dragPow;
      p.vy = p.vy * dragPow + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));

      if (p.kind === 'mist') {
        const curR = p.radius * (1 + (1 - alpha) * 1.15);
        const sprite = this.ensureMistSprite();
        if (sprite) {
          ctx.globalAlpha = alpha * 0.72;
          ctx.drawImage(sprite, p.x - curR, p.y - curR, curR * 2, curR * 2);
          ctx.globalAlpha = 1;
        } else {
          ctx.globalAlpha = alpha * 0.45;
          ctx.fillStyle = '#9b0812';
          ctx.beginPath();
          ctx.arc(p.x, p.y, curR, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      } else if (p.kind === 'streak') {
        const speed = Math.hypot(p.vx, p.vy);
        const tailLen = Math.min(24, Math.max(5, speed * 0.032));
        const inv = 1 / Math.max(1, speed);
        ctx.save();
        ctx.globalAlpha = alpha * 0.94;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.4, p.radius * (0.45 + alpha * 0.55));
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * inv * tailLen, p.y - p.vy * inv * tailLen);
        ctx.stroke();
        ctx.restore();
      } else {
        // Velocity-aligned elongated teardrop droplet or micro-speck
        const speed = Math.hypot(p.vx, p.vy);
        ctx.save();
        ctx.globalAlpha = alpha * 0.95;
        ctx.fillStyle = p.color;
        if (p.kind === 'droplet' && speed > 45) {
          ctx.translate(p.x, p.y);
          ctx.rotate(Math.atan2(p.vy, p.vx));
          ctx.beginPath();
          ctx.ellipse(0, 0, p.radius * (1 + Math.min(1.8, speed / 260)), p.radius * 0.75, 0, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // 4. Pooled Mechanical Drone Sparks (ZERO blood!)
    for (const sp of this.sparks) {
      if (!sp.active) continue;
      sp.life -= dt;
      if (sp.life <= 0) {
        sp.active = false;
        continue;
      }
      sp.vy += 520 * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      const alpha = Math.max(0, sp.life / sp.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = sp.color;
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y);
      ctx.lineTo(sp.x - sp.vx * 0.025, sp.y - sp.vy * 0.025);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Floating Compact Damage Numbers (`-50`, `-200`)
    for (const d of this.damageNumbers) {
      if (!d.active) continue;
      d.life -= dt;
      if (d.life <= 0) {
        d.active = false;
        continue;
      }
      d.y += d.vy * dt;
      d.vy *= Math.pow(0.92, dt * 60);
      const prog = 1 - d.life / d.maxLife;
      const alpha = Math.min(1, (d.life / d.maxLife) * 1.5);
      const scale = d.isHeadshot
        ? prog < 0.14
          ? 0.85 + (prog / 0.14) * 0.55
          : 1.4 - Math.min(0.22, (prog - 0.14) * 0.4)
        : 1.0;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(d.x, d.y);
      ctx.scale(scale, scale);
      ctx.textAlign = 'center';
      ctx.font = d.isHeadshot
        ? '900 22px system-ui, -apple-system, sans-serif'
        : '800 17px system-ui, -apple-system, sans-serif';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
      ctx.strokeText(d.text, 0, 0);
      if (d.isHeadshot) {
        // Fast double-pass glow stroke instead of costly software Canvas2D shadowBlur
        ctx.lineWidth = 6.5;
        ctx.strokeStyle = 'rgba(255, 36, 66, 0.36)';
        ctx.strokeText(d.text, 0, 0);
      }
      ctx.fillStyle = d.color;
      ctx.fillText(d.text, 0, 0);
      ctx.restore();
    }

    // 5. Crosshair Hitmarker (Crisp white X on body hit; bold crimson double-X on headshot/kill)
    if (this.hitmarkerLife > 0) {
      this.hitmarkerLife = Math.max(0, this.hitmarkerLife - dt);
      const alpha = this.hitmarkerLife / Math.max(0.001, this.hitmarkerMaxLife);
      const expand = (1 - alpha) * (this.hitmarkerCritical ? 10 : 5);
      const cx = viewW * 0.5;
      const cy = viewH * 0.5;
      const inner = 7 + expand * 0.5;
      const outer = (this.hitmarkerCritical ? 20 : 14) + expand;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = this.hitmarkerCritical ? '#FF2442' : '#FFFFFF';
      ctx.lineWidth = this.hitmarkerCritical ? 3.2 : 2.2;
      ctx.lineCap = 'round';

      const drawX = (rIn: number, rOut: number) => {
        ctx.beginPath();
        ctx.moveTo(cx - rIn, cy - rIn); ctx.lineTo(cx - rOut, cy - rOut);
        ctx.moveTo(cx + rIn, cy - rIn); ctx.lineTo(cx + rOut, cy - rOut);
        ctx.moveTo(cx - rIn, cy + rIn); ctx.lineTo(cx - rOut, cy + rOut);
        ctx.moveTo(cx + rIn, cy + rIn); ctx.lineTo(cx + rOut, cy + rOut);
        ctx.stroke();
      };
      drawX(inner, outer);
      if (this.hitmarkerCritical) {
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 1.6;
        drawX(inner + 4, outer + 5);
      }
      ctx.restore();
    }

    ctx.restore();

    // 7. Headshot Outer-8% Subtle Crimson Edge Vignette Pulse
    if (this.vignetteLife > 0) {
      this.vignetteLife = Math.max(0, this.vignetteLife - dt);
      const alpha = (this.vignetteLife / Math.max(0.001, this.vignetteMaxLife)) * 0.42;
      const outerR = Math.hypot(viewW, viewH) * 0.52;
      const innerR = outerR * 0.78;
      const grad = ctx.createRadialGradient(
        viewW * 0.5,
        viewH * 0.5,
        innerR,
        viewW * 0.5,
        viewH * 0.5,
        outerR,
      );
      grad.addColorStop(0, 'rgba(180, 10, 22, 0)');
      grad.addColorStop(1, `rgba(180, 10, 22, ${alpha.toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, viewW, viewH);
    }
  }
}
