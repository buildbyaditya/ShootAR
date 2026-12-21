import type { WeaponId } from '@wve/shared';

export type CombatSynthKind =
  | 'weapon_fire'           // 5.56mm AR-15 Assault Rifle
  | 'rifle_762_ak'          // 7.62×39mm AK-47 Heavy Bark
  | 'rifle_762_scar'        // 7.62 NATO SCAR-H Heavy Battle Rifle
  | 'weapon_fire_suppressed'// 9mm Tactical Pistol (AR-PM1)
  | 'energy_fire'           // 9mm HK MP5 Rapid Compact SMG
  | 'shotgun_fire'          // 12-Gauge Concussive Pump Shotgun
  | 'marksman_fire'         // Suppressed Precision Marksman (pressurized gas puff + bolt)
  | 'heavy_cannon_fire'     // Heavy High-Caliber Cannon
  | 'charged_fire'
  | 'sniper_fire'           // .338 Lapua Bolt-Action AWP Sniper
  | 'weapon_fire_tail'
  | 'projectile_pass'
  | 'hit_player'
  | 'human_flesh_impact'
  | 'drone_spark_hit'
  | 'drone_explosion_boom'
  | 'hit_shield'
  | 'shield_break'
  | 'critical_hit'
  | 'headshot_blast'
  | 'elimination'
  | 'reload_start'
  | 'reload_action'
  | 'reload_insert'
  | 'reload_complete'
  | 'reload_cancel'
  | 'safety_click'
  | 'mag_release'
  | 'mag_out'
  | 'mag_in'
  | 'bolt_slap'
  | 'charging_pull'
  | 'charging_release'
  | 'hand_slap'
  | 'empty_weapon'
  | 'scope_enter'
  | 'scope_exit'
  | 'scope_ready'
  | 'weapon_switch'
  | 'weapon_equip'
  | 'surface_hit'
  | 'metal_hit'
  | 'wall_hit'
  | 'ground_hit'
  | 'heal_complete'
  | 'shield_restore'
  | 'incoming_damage';

export interface SynthPlayParams {
  kind: CombatSynthKind;
  weaponId?: WeaponId;
  gain?: number;
  pan?: number; // -1..1 stereo position
  distanceMeters?: number; // >0 applies outdoor atmospheric low-pass rolloff
  reducedStimulation?: boolean;
}

/**
 * ShootAR Studio Multi-Layer Ballistic & Mechanical Audio Engine (Web Audio API DSP).
 * Rebuilt from first principles — ZERO raw square/sawtooth laser beeps or musical chimes!
 * Every weapon class combines 4 realistic acoustic layers:
 *   1) Sub-bass chest thump (fast pitch-drop sine/triangle pressure wave)
 *   2) Shaped propellant crack (multi-band filtered white/pink noise impulse + soft saturation)
 *   3) Metallic bolt/slide action transient (short high-Q bandpass metallic scrape/clack)
 *   4) Outdoor stereo reflection tail + per-shot ±4% pitch & gain micro-variation
 */
export class CombatSoundSynth {
  private whiteNoiseCache = new WeakMap<AudioContext, AudioBuffer>();
  private pinkNoiseCache = new WeakMap<AudioContext, AudioBuffer>();
  private softClipCurve: Float32Array<ArrayBuffer>;

  constructor() {
    const samples = 1024;
    const curve = new Float32Array(new ArrayBuffer(samples * 4));
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      // Warm analog tape/gunshot soft-clip saturation without harsh digital aliasing
      curve[i] = Math.tanh(x * 2.15);
    }
    this.softClipCurve = curve;
  }

  private getWhiteNoise(ctx: AudioContext): AudioBuffer {
    const cached = this.whiteNoiseCache.get(ctx);
    if (cached) return cached;
    const len = Math.floor(ctx.sampleRate * 1.4);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.whiteNoiseCache.set(ctx, buffer);
    return buffer;
  }

  private getPinkNoise(ctx: AudioContext): AudioBuffer {
    const cached = this.pinkNoiseCache.get(ctx);
    if (cached) return cached;
    const len = Math.floor(ctx.sampleRate * 1.4);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.13));
      b6 = w * 0.115926;
    }
    this.pinkNoiseCache.set(ctx, buffer);
    return buffer;
  }

  private routeOutput(ctx: AudioContext, dest: AudioNode, pan = 0, distanceMeters = 0): AudioNode {
    let target: AudioNode = dest;
    if (typeof ctx.createStereoPanner === 'function' && Math.abs(pan) > 0.01) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      panner.connect(target);
      target = panner;
    }
    if (distanceMeters > 3) {
      const airLpf = ctx.createBiquadFilter();
      airLpf.type = 'lowpass';
      airLpf.frequency.value = Math.max(780, 9200 / (1 + distanceMeters / 11));
      airLpf.Q.value = 0.65;
      airLpf.connect(target);
      target = airLpf;
    }
    return target;
  }

  private createSaturation(ctx: AudioContext): WaveShaperNode {
    const shaper = ctx.createWaveShaper();
    shaper.curve = this.softClipCurve;
    shaper.oversample = '2x';
    return shaper;
  }

  private noiseBurst(
    ctx: AudioContext,
    out: AudioNode,
    opts: {
      delay?: number;
      duration: number;
      gain: number;
      filterType: BiquadFilterType;
      freqStart: number;
      freqEnd?: number;
      q?: number;
      attack?: number;
      saturate?: boolean;
      pink?: boolean;
    },
  ): void {
    const now = ctx.currentTime + (opts.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = opts.pink ? this.getPinkNoise(ctx) : this.getWhiteNoise(ctx);
    const offset = Math.random() * 0.55;

    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType;
    filter.Q.value = opts.q ?? 1.0;
    filter.frequency.setValueAtTime(Math.max(25, opts.freqStart), now);
    if (opts.freqEnd && opts.freqEnd !== opts.freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(25, opts.freqEnd), now + opts.duration);
    }

    const g = ctx.createGain();
    const atk = opts.attack ?? 0.002;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, opts.gain), now + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

    src.connect(filter);
    if (opts.saturate) {
      const sat = this.createSaturation(ctx);
      filter.connect(sat);
      sat.connect(g);
    } else {
      filter.connect(g);
    }
    g.connect(out);

    src.start(now, offset, opts.duration + 0.025);
    src.stop(now + opts.duration + 0.03);
  }

  private subThump(
    ctx: AudioContext,
    out: AudioNode,
    opts: {
      delay?: number;
      duration: number;
      freqStart: number;
      freqEnd: number;
      gain: number;
      type?: 'sine' | 'triangle';
      attack?: number;
    },
  ): void {
    const now = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(Math.max(18, opts.freqStart), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(18, opts.freqEnd), now + opts.duration);

    const g = ctx.createGain();
    const atk = opts.attack ?? 0.002;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, opts.gain), now + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + opts.duration + 0.02);
  }

  /** Realistic mechanical metal click/clack built purely from high-Q resonant filtered noise (zero oscillator beeps!) */
  private metalClick(
    ctx: AudioContext,
    out: AudioNode,
    opts: { delay?: number; freq: number; duration?: number; gain: number; q?: number },
  ): void {
    const dur = opts.duration ?? 0.024;
    this.noiseBurst(ctx, out, {
      delay: opts.delay ?? 0,
      duration: dur,
      gain: opts.gain,
      filterType: 'bandpass',
      freqStart: opts.freq,
      freqEnd: opts.freq * 0.72,
      q: opts.q ?? 5.5,
      attack: 0.001,
    });
    this.noiseBurst(ctx, out, {
      delay: (opts.delay ?? 0) + 0.002,
      duration: dur * 0.75,
      gain: opts.gain * 0.55,
      filterType: 'highpass',
      freqStart: opts.freq * 1.35,
      q: 1.4,
      attack: 0.001,
    });
  }

  public play(ctx: AudioContext, dest: AudioNode, params: SynthPlayParams): void {
    const gainVar = params.reducedStimulation ? 1 : 0.95 + Math.random() * 0.1;
    const vol = (params.gain ?? 1) * gainVar * (params.reducedStimulation ? 0.74 : 1);
    const out = this.routeOutput(ctx, dest, params.pan ?? 0, params.distanceMeters ?? 0);
    // Natural ±4% pitch randomization so full-auto fire never sounds robotic
    const jitter = params.reducedStimulation ? 1 : 0.96 + Math.random() * 0.08;
    const wId = params.weaponId;

    switch (params.kind) {
      case 'weapon_fire_suppressed': {
        // 9mm Tactical Pistol (AR-PM1): sharp snappy high-mid crack + compact punch + crisp metal slide cycle
        this.subThump(ctx, out, { duration: 0.058, freqStart: 172 * jitter, freqEnd: 48, gain: 0.56 * vol });
        this.noiseBurst(ctx, out, {
          duration: 0.036,
          gain: 0.82 * vol,
          filterType: 'bandpass',
          freqStart: 2850 * jitter,
          freqEnd: 920 * jitter,
          q: 0.85,
          saturate: true,
        });
        this.noiseBurst(ctx, out, {
          duration: 0.022,
          gain: 0.52 * vol,
          filterType: 'highpass',
          freqStart: 3600 * jitter,
        });
        this.metalClick(ctx, out, { delay: 0.018, freq: 3400 * jitter, duration: 0.02, gain: 0.24 * vol });
        // Brief outdoor slapback tail
        this.noiseBurst(ctx, out, {
          delay: 0.015,
          duration: 0.14,
          gain: 0.22 * vol,
          filterType: 'lowpass',
          freqStart: 1450 * jitter,
          freqEnd: 320,
          pink: true,
        });
        break;
      }

      case 'energy_fire': {
        // 9mm HK MP5 SMG: fast, dry, tight high-cadence pop + rapid mechanical bolt chatter
        this.subThump(ctx, out, { duration: 0.048, freqStart: 192 * jitter, freqEnd: 56, gain: 0.48 * vol });
        this.noiseBurst(ctx, out, {
          duration: 0.028,
          gain: 0.72 * vol,
          filterType: 'bandpass',
          freqStart: 3150 * jitter,
          freqEnd: 1180 * jitter,
          q: 1.05,
          saturate: true,
        });
        this.metalClick(ctx, out, { delay: 0.014, freq: 2950 * jitter, duration: 0.018, gain: 0.28 * vol, q: 4.5 });
        this.noiseBurst(ctx, out, {
          delay: 0.012,
          duration: 0.11,
          gain: 0.19 * vol,
          filterType: 'lowpass',
          freqStart: 1600 * jitter,
          freqEnd: 380,
          pink: true,
        });
        break;
      }

      case 'weapon_fire': {
        // 5.56mm AR-15 Assault Rifle: tight supersonic crack + punchy mid-low bark + buffer spring bolt snap
        this.subThump(ctx, out, { duration: 0.082, freqStart: 148 * jitter, freqEnd: 42, gain: 0.68 * vol, type: 'triangle' });
        this.noiseBurst(ctx, out, {
          duration: 0.044,
          gain: 0.9 * vol,
          filterType: 'bandpass',
          freqStart: 2550 * jitter,
          freqEnd: 680 * jitter,
          q: 0.75,
          saturate: true,
        });
        this.noiseBurst(ctx, out, {
          duration: 0.024,
          gain: 0.56 * vol,
          filterType: 'highpass',
          freqStart: 3200 * jitter,
          saturate: true,
        });
        this.metalClick(ctx, out, { delay: 0.022, freq: 2650 * jitter, duration: 0.024, gain: 0.24 * vol });
        this.noiseBurst(ctx, out, {
          delay: 0.018,
          duration: 0.22,
          gain: 0.29 * vol,
          filterType: 'lowpass',
          freqStart: 1420 * jitter,
          freqEnd: 240,
          pink: true,
        });
        break;
      }

      case 'rifle_762_ak': {
        // 7.62×39mm AK-47: deeper throatier chest bark + heavy steel gas-piston clank + wider boom tail
        this.subThump(ctx, out, { duration: 0.115, freqStart: 118 * jitter, freqEnd: 32, gain: 0.84 * vol, type: 'triangle' });
        this.noiseBurst(ctx, out, {
          duration: 0.058,
          gain: 0.92 * vol,
          filterType: 'bandpass',
          freqStart: 1950 * jitter,
          freqEnd: 460 * jitter,
          q: 0.72,
          saturate: true,
          pink: true,
        });
        this.noiseBurst(ctx, out, {
          duration: 0.032,
          gain: 0.52 * vol,
          filterType: 'highpass',
          freqStart: 2700 * jitter,
        });
        // Audible AK steel piston + carrier clank
        this.metalClick(ctx, out, { delay: 0.026, freq: 2150 * jitter, duration: 0.03, gain: 0.34 * vol, q: 4.8 });
        this.noiseBurst(ctx, out, {
          delay: 0.022,
          duration: 0.27,
          gain: 0.34 * vol,
          filterType: 'lowpass',
          freqStart: 1220 * jitter,
          freqEnd: 190,
          pink: true,
        });
        break;
      }

      case 'rifle_762_scar': {
        // 7.62 NATO SCAR-H: heavy authoritative battle-rifle punch + crisp supersonic crack + solid carrier cycle
        this.subThump(ctx, out, { duration: 0.105, freqStart: 126 * jitter, freqEnd: 34, gain: 0.86 * vol });
        this.noiseBurst(ctx, out, {
          duration: 0.052,
          gain: 0.94 * vol,
          filterType: 'bandpass',
          freqStart: 2350 * jitter,
          freqEnd: 540 * jitter,
          q: 0.78,
          saturate: true,
        });
        this.noiseBurst(ctx, out, {
          duration: 0.028,
          gain: 0.6 * vol,
          filterType: 'highpass',
          freqStart: 3100 * jitter,
          saturate: true,
        });
        this.metalClick(ctx, out, { delay: 0.025, freq: 2400 * jitter, duration: 0.028, gain: 0.3 * vol, q: 5.2 });
        this.noiseBurst(ctx, out, {
          delay: 0.02,
          duration: 0.29,
          gain: 0.35 * vol,
          filterType: 'lowpass',
          freqStart: 1380 * jitter,
          freqEnd: 210,
          pink: true,
        });
        break;
      }

      case 'shotgun_fire':
      case 'charged_fire': {
        // 12-Gauge Predator Shotgun: deep concussive boom + wide spread + unmistakable heavy pump-action rack!
        this.subThump(ctx, out, { duration: 0.19, freqStart: 98 * jitter, freqEnd: 24, gain: 0.95 * vol, type: 'triangle' });
        for (let i = 0; i < 3; i++) {
          this.noiseBurst(ctx, out, {
            delay: i * 0.005,
            duration: 0.088,
            gain: (0.8 - i * 0.1) * vol,
            filterType: 'bandpass',
            freqStart: (1520 + i * 340) * jitter,
            freqEnd: 280,
            q: 0.7,
            saturate: true,
            pink: i === 0,
          });
        }
        this.noiseBurst(ctx, out, {
          delay: 0.022,
          duration: 0.34,
          gain: 0.42 * vol,
          filterType: 'lowpass',
          freqStart: 1050 * jitter,
          freqEnd: 170,
          pink: true,
        });
        // Heavy mechanical pump-action CHICK-CHACK (+200ms pull back, +300ms slam forward)
        this.noiseBurst(ctx, out, {
          delay: 0.2,
          duration: 0.068,
          gain: 0.34 * vol,
          filterType: 'bandpass',
          freqStart: 1650 * jitter,
          freqEnd: 2400 * jitter,
          q: 3.0,
        });
        this.metalClick(ctx, out, { delay: 0.25, freq: 1850 * jitter, duration: 0.025, gain: 0.28 * vol });
        this.noiseBurst(ctx, out, {
          delay: 0.305,
          duration: 0.06,
          gain: 0.38 * vol,
          filterType: 'bandpass',
          freqStart: 2250 * jitter,
          freqEnd: 1180 * jitter,
          q: 2.8,
        });
        this.metalClick(ctx, out, { delay: 0.345, freq: 2450 * jitter, duration: 0.028, gain: 0.34 * vol });
        break;
      }

      case 'marksman_fire': {
        // Suppressed Precision Marksman: muffled pressurized gas puff + tight sub thump + prominent metallic action click!
        this.subThump(ctx, out, { duration: 0.062, freqStart: 132 * jitter, freqEnd: 46, gain: 0.46 * vol });
        // Pressurized suppressor baffle gas puff
        this.noiseBurst(ctx, out, {
          duration: 0.072,
          gain: 0.62 * vol,
          filterType: 'bandpass',
          freqStart: 2200 * jitter,
          freqEnd: 4200 * jitter,
          q: 1.6,
          attack: 0.004,
        });
        this.noiseBurst(ctx, out, {
          delay: 0.008,
          duration: 0.09,
          gain: 0.32 * vol,
          filterType: 'highpass',
          freqStart: 3400 * jitter,
        });
        // Prominent close mechanical bolt action click
        this.metalClick(ctx, out, { delay: 0.016, freq: 3100 * jitter, duration: 0.026, gain: 0.42 * vol, q: 5.8 });
        this.metalClick(ctx, out, { delay: 0.052, freq: 2350 * jitter, duration: 0.022, gain: 0.26 * vol, q: 4.5 });
        break;
      }

      case 'sniper_fire': {
        // .338 Lapua AWP Bolt-Action Sniper: massive shockwave + supersonic crack + long outdoor echo + crisp bolt cycle!
        this.subThump(ctx, out, { duration: 0.24, freqStart: 92 * jitter, freqEnd: 22, gain: 0.96 * vol });
        this.noiseBurst(ctx, out, {
          duration: 0.072,
          gain: 1.0 * vol,
          filterType: 'bandpass',
          freqStart: 2950 * jitter,
          freqEnd: 420 * jitter,
          q: 0.65,
          saturate: true,
        });
        this.noiseBurst(ctx, out, {
          duration: 0.036,
          gain: 0.72 * vol,
          filterType: 'highpass',
          freqStart: 3500 * jitter,
          saturate: true,
        });
        // Long realistic outdoor valley reflection tail
        this.noiseBurst(ctx, out, {
          delay: 0.028,
          duration: 0.58,
          gain: 0.44 * vol,
          filterType: 'lowpass',
          freqStart: 1550 * jitter,
          freqEnd: 165,
          pink: true,
        });
        // Crisp 2-stage metallic bolt-action lift/pull + forward lock (+240ms / +360ms)
        this.metalClick(ctx, out, { delay: 0.24, freq: 2600 * jitter, duration: 0.028, gain: 0.32 * vol });
        this.noiseBurst(ctx, out, {
          delay: 0.26,
          duration: 0.075,
          gain: 0.26 * vol,
          filterType: 'bandpass',
          freqStart: 1950 * jitter,
          freqEnd: 2800 * jitter,
          q: 3.5,
        });
        this.metalClick(ctx, out, { delay: 0.36, freq: 2200 * jitter, duration: 0.03, gain: 0.34 * vol });
        break;
      }

      case 'heavy_cannon_fire': {
        this.subThump(ctx, out, { duration: 0.26, freqStart: 88 * jitter, freqEnd: 20, gain: 0.96 * vol, type: 'triangle' });
        this.noiseBurst(ctx, out, {
          duration: 0.11,
          gain: 0.95 * vol,
          filterType: 'lowpass',
          freqStart: 1450 * jitter,
          freqEnd: 210,
          saturate: true,
          pink: true,
        });
        this.noiseBurst(ctx, out, {
          delay: 0.03,
          duration: 0.45,
          gain: 0.42 * vol,
          filterType: 'lowpass',
          freqStart: 880,
          freqEnd: 160,
          pink: true,
        });
        break;
      }

      case 'weapon_fire_tail': {
        this.noiseBurst(ctx, out, {
          duration: 0.28,
          gain: 0.28 * vol,
          filterType: 'lowpass',
          freqStart: 1200 * jitter,
          freqEnd: 200,
          pink: true,
        });
        break;
      }

      case 'projectile_pass': {
        this.noiseBurst(ctx, out, {
          duration: 0.16,
          gain: 0.3 * vol,
          filterType: 'bandpass',
          freqStart: 2700 * jitter,
          freqEnd: 540 * jitter,
          q: 6.5,
        });
        break;
      }

      // ---- REALISTIC MULTI-STAGE RELOAD & HANDLING SFX (ZERO OSCILLATOR BEEPS!) ----
      case 'safety_click': {
        this.metalClick(ctx, out, { freq: 3650 * jitter, duration: 0.016, gain: 0.22 * vol, q: 6.5 });
        break;
      }

      case 'mag_release': {
        // Stage 1: Mag release button click / AK paddle rock detent
        const isRockLock = wId === 'ak47' || wId === 'arc_smg';
        this.metalClick(ctx, out, {
          freq: (isRockLock ? 2150 : 3200) * jitter,
          duration: isRockLock ? 0.028 : 0.02,
          gain: 0.36 * vol,
          q: 5.5,
        });
        if (isRockLock) {
          this.subThump(ctx, out, { duration: 0.032, freqStart: 220, freqEnd: 95, gain: 0.22 * vol });
        }
        break;
      }

      case 'mag_out':
      case 'reload_start': {
        // Stage 2: Realistic polymer/steel magazine sliding down out of magwell
        const isHeavyMag = wId === 'ak47' || wId === 'scar_h' || wId === 'ranger_dmr';
        this.metalClick(ctx, out, { freq: (isHeavyMag ? 1850 : 2550) * jitter, duration: 0.022, gain: 0.26 * vol });
        this.noiseBurst(ctx, out, {
          delay: 0.016,
          duration: isHeavyMag ? 0.135 : 0.1,
          gain: 0.34 * vol,
          filterType: 'bandpass',
          freqStart: (isHeavyMag ? 1350 : 1780) * jitter,
          freqEnd: 520,
          q: 2.2,
          pink: true,
        });
        break;
      }

      case 'mag_in':
      case 'reload_action':
      case 'reload_insert': {
        // Stage 3: Fresh magazine insertion slide + hard crisp mechanical lock-in clack
        const isHeavyMag = wId === 'ak47' || wId === 'scar_h' || wId === 'ranger_dmr';
        this.noiseBurst(ctx, out, {
          duration: 0.055,
          gain: 0.26 * vol,
          filterType: 'bandpass',
          freqStart: 920 * jitter,
          freqEnd: 1650 * jitter,
          q: 2.4,
        });
        // Hard mechanical lock-in seating thump + metallic latch click
        this.subThump(ctx, out, {
          delay: 0.032,
          duration: 0.062,
          freqStart: (isHeavyMag ? 190 : 235) * jitter,
          freqEnd: 58,
          gain: 0.48 * vol,
          type: 'triangle',
        });
        this.metalClick(ctx, out, {
          delay: 0.036,
          freq: (isHeavyMag ? 2300 : 2950) * jitter,
          duration: 0.028,
          gain: 0.44 * vol,
          q: 5.2,
        });
        break;
      }

      case 'bolt_slap':
      case 'reload_complete': {
        // Stage 4A: AR/SCAR palm bolt-catch slap + steel bolt carrier forward slam (or pistol slide release)
        const isPistol = wId === 'sidearm';
        if (!isPistol) {
          // Gloved palm slap against receiver paddle
          this.subThump(ctx, out, { duration: 0.048, freqStart: 165, freqEnd: 55, gain: 0.38 * vol });
          this.noiseBurst(ctx, out, {
            duration: 0.038,
            gain: 0.34 * vol,
            filterType: 'lowpass',
            freqStart: 920,
            freqEnd: 240,
            pink: true,
          });
        }
        // Sharp metallic bolt carrier / slide slam forward
        const d = isPistol ? 0.01 : 0.034;
        this.metalClick(ctx, out, { delay: d, freq: (isPistol ? 3200 : 2450) * jitter, duration: 0.032, gain: 0.48 * vol, q: 4.8 });
        this.noiseBurst(ctx, out, {
          delay: d + 0.008,
          duration: 0.055,
          gain: 0.36 * vol,
          filterType: 'bandpass',
          freqStart: 2100 * jitter,
          freqEnd: 980,
          q: 2.6,
        });
        break;
      }

      case 'charging_pull': {
        // Stage 4B (Part 1): AK / MP5 / Shotgun / Sniper charging handle pull rearward under spring tension
        const isHeavy = wId === 'ak47' || wId === 'scatter_pulse' || wId === 'ranger_dmr';
        this.metalClick(ctx, out, { freq: (isHeavy ? 1950 : 2650) * jitter, duration: 0.022, gain: 0.3 * vol });
        this.noiseBurst(ctx, out, {
          delay: 0.014,
          duration: isHeavy ? 0.13 : 0.095,
          gain: 0.36 * vol,
          filterType: 'bandpass',
          freqStart: 1550 * jitter,
          freqEnd: 2750 * jitter,
          q: 3.1,
        });
        break;
      }

      case 'charging_release': {
        // Stage 4B (Part 2): Spring-loaded steel bolt / pump snap forward into battery
        const isHeavy = wId === 'ak47' || wId === 'scatter_pulse' || wId === 'ranger_dmr';
        this.subThump(ctx, out, { duration: 0.058, freqStart: isHeavy ? 175 : 220, freqEnd: 52, gain: 0.44 * vol, type: 'triangle' });
        this.metalClick(ctx, out, { freq: (isHeavy ? 2150 : 2850) * jitter, duration: 0.034, gain: 0.5 * vol, q: 4.6 });
        this.noiseBurst(ctx, out, {
          delay: 0.01,
          duration: 0.055,
          gain: 0.34 * vol,
          filterType: 'highpass',
          freqStart: 1850,
        });
        break;
      }

      case 'hand_slap': {
        // Phase 5: Tactile gloved palm re-grip impact against handguard
        this.subThump(ctx, out, { duration: 0.045, freqStart: 155 * jitter, freqEnd: 54, gain: 0.28 * vol });
        this.noiseBurst(ctx, out, {
          duration: 0.036,
          gain: 0.22 * vol,
          filterType: 'lowpass',
          freqStart: 780,
          freqEnd: 220,
          pink: true,
        });
        break;
      }

      case 'reload_cancel': {
        this.noiseBurst(ctx, out, { duration: 0.045, gain: 0.22 * vol, filterType: 'bandpass', freqStart: 1100, freqEnd: 550, q: 2.0 });
        break;
      }

      case 'empty_weapon': {
        // Authentic dry-fire hammer / firing pin click
        this.metalClick(ctx, out, { freq: 3450 * jitter, duration: 0.02, gain: 0.42 * vol, q: 6.2 });
        break;
      }

      // ---- ENTITY-SPECIFIC IMPACT & DESTRUCTION SFX (DRONE vs. HUMAN) ----
      case 'drone_spark_hit':
      case 'metal_hit': {
        // Sharp metallic hull clank + high-voltage electric arc crackle (DRONES ONLY)
        this.metalClick(ctx, out, { freq: 2750 * jitter, duration: 0.045, gain: 0.56 * vol, q: 6.0 });
        this.subThump(ctx, out, { duration: 0.065, freqStart: 340 * jitter, freqEnd: 115, gain: 0.34 * vol, type: 'triangle' });
        this.noiseBurst(ctx, out, {
          delay: 0.012,
          duration: 0.09,
          gain: 0.36 * vol,
          filterType: 'highpass',
          freqStart: 3800 * jitter,
        });
        break;
      }

      case 'drone_explosion_boom': {
        // Multi-layered fiery drone destruction explosion boom!
        this.subThump(ctx, out, { duration: 0.42, freqStart: 92 * jitter, freqEnd: 18, gain: 1.0 * vol, type: 'sine' });
        this.noiseBurst(ctx, out, {
          duration: 0.14,
          gain: 0.96 * vol,
          filterType: 'bandpass',
          freqStart: 1650 * jitter,
          freqEnd: 220,
          q: 0.65,
          saturate: true,
          pink: true,
        });
        this.noiseBurst(ctx, out, {
          delay: 0.03,
          duration: 0.68,
          gain: 0.56 * vol,
          filterType: 'lowpass',
          freqStart: 980,
          freqEnd: 120,
          pink: true,
          saturate: true,
        });
        // Metallic shrapnel & crackling fire embers tail
        this.metalClick(ctx, out, { delay: 0.08, freq: 2200 * jitter, duration: 0.04, gain: 0.36 * vol });
        this.noiseBurst(ctx, out, {
          delay: 0.12,
          duration: 0.35,
          gain: 0.24 * vol,
          filterType: 'highpass',
          freqStart: 2800,
        });
        break;
      }

      case 'human_flesh_impact':
      case 'hit_player': {
        // Crisp tactical FPS hitmarker tick + subtle organic impact thud (HUMAN_PVP ONLY)
        this.subThump(ctx, out, { duration: 0.055, freqStart: 175 * jitter, freqEnd: 58, gain: 0.44 * vol });
        this.noiseBurst(ctx, out, {
          duration: 0.026,
          gain: 0.54 * vol,
          filterType: 'bandpass',
          freqStart: 2450 * jitter,
          freqEnd: 1100,
          q: 2.2,
          saturate: true,
        });
        break;
      }

      case 'headshot_blast': {
        // Visceral Sniper Headshot crunch + decisive metallic kill confirmation
        this.noiseBurst(ctx, out, {
          duration: 0.06,
          gain: 0.88 * vol,
          filterType: 'bandpass',
          freqStart: 2200,
          freqEnd: 520,
          q: 1.4,
          saturate: true,
        });
        this.subThump(ctx, out, { duration: 0.16, freqStart: 220, freqEnd: 42, gain: 0.82 * vol, type: 'triangle' });
        this.metalClick(ctx, out, { delay: 0.015, freq: 3100, duration: 0.06, gain: 0.52 * vol, q: 7.5 });
        break;
      }

      case 'hit_shield': {
        this.noiseBurst(ctx, out, { duration: 0.065, gain: 0.34 * vol, filterType: 'highpass', freqStart: 2800, freqEnd: 1400, q: 2.0 });
        this.subThump(ctx, out, { duration: 0.09, freqStart: 920 * jitter, freqEnd: 460, gain: 0.34 * vol });
        break;
      }

      case 'shield_break': {
        this.noiseBurst(ctx, out, { duration: 0.2, gain: 0.58 * vol, filterType: 'highpass', freqStart: 3800, freqEnd: 920, q: 1.5, saturate: true });
        this.subThump(ctx, out, { duration: 0.18, freqStart: 620, freqEnd: 140, gain: 0.42 * vol, type: 'triangle' });
        break;
      }

      case 'critical_hit': {
        this.noiseBurst(ctx, out, { duration: 0.03, gain: 0.56 * vol, filterType: 'bandpass', freqStart: 3100, freqEnd: 1350, q: 2.0, saturate: true });
        this.metalClick(ctx, out, { delay: 0.01, freq: 2950, duration: 0.055, gain: 0.48 * vol, q: 7.0 });
        break;
      }

      case 'elimination': {
        this.subThump(ctx, out, { duration: 0.2, freqStart: 155, freqEnd: 44, gain: 0.68 * vol, type: 'triangle' });
        this.subThump(ctx, out, { delay: 0.03, duration: 0.13, freqStart: 880, freqEnd: 880, gain: 0.32 * vol });
        this.subThump(ctx, out, { delay: 0.11, duration: 0.2, freqStart: 1320, freqEnd: 1320, gain: 0.36 * vol });
        break;
      }

      case 'scope_enter': {
        this.metalClick(ctx, out, { freq: 2450, duration: 0.025, gain: 0.24 * vol });
        this.noiseBurst(ctx, out, { duration: 0.05, gain: 0.16 * vol, filterType: 'lowpass', freqStart: 1200, freqEnd: 420, pink: true });
        break;
      }

      case 'scope_ready': {
        this.metalClick(ctx, out, { freq: 3100, duration: 0.018, gain: 0.16 * vol, q: 6.5 });
        break;
      }

      case 'scope_exit': {
        this.noiseBurst(ctx, out, { duration: 0.045, gain: 0.16 * vol, filterType: 'lowpass', freqStart: 900, freqEnd: 320, pink: true });
        break;
      }

      case 'weapon_switch':
      case 'weapon_equip': {
        // Tactile weapon sling / cloth draw + metallic stock settle (no square beep!)
        this.noiseBurst(ctx, out, {
          duration: 0.095,
          gain: 0.26 * vol,
          filterType: 'bandpass',
          freqStart: 880,
          freqEnd: 1650,
          q: 1.5,
          pink: true,
        });
        this.metalClick(ctx, out, { delay: 0.05, freq: 2350 * jitter, duration: 0.024, gain: 0.24 * vol });
        break;
      }

      case 'wall_hit':
      case 'ground_hit':
      case 'surface_hit': {
        this.subThump(ctx, out, { duration: 0.08, freqStart: 185 * jitter, freqEnd: 52, gain: 0.44 * vol, type: 'triangle' });
        this.noiseBurst(ctx, out, { duration: 0.08, gain: 0.34 * vol, filterType: 'lowpass', freqStart: 1150, freqEnd: 280, pink: true });
        break;
      }

      case 'heal_complete': {
        this.subThump(ctx, out, { duration: 0.12, freqStart: 523, freqEnd: 523, gain: 0.3 * vol });
        this.subThump(ctx, out, { delay: 0.09, duration: 0.12, freqStart: 659, freqEnd: 659, gain: 0.32 * vol });
        this.subThump(ctx, out, { delay: 0.18, duration: 0.2, freqStart: 784, freqEnd: 1046, gain: 0.34 * vol });
        break;
      }

      case 'shield_restore': {
        this.subThump(ctx, out, { duration: 0.2, freqStart: 480, freqEnd: 1240, gain: 0.3 * vol });
        break;
      }

      case 'incoming_damage': {
        this.subThump(ctx, out, { duration: 0.11, freqStart: 180, freqEnd: 54, gain: 0.56 * vol, type: 'triangle' });
        this.noiseBurst(ctx, out, { duration: 0.07, gain: 0.42 * vol, filterType: 'bandpass', freqStart: 1200, freqEnd: 420, q: 1.4, pink: true });
        break;
      }
    }
  }
}
