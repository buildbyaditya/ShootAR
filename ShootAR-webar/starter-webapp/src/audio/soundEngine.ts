export interface SafetySettings {
  hideBrightFlashes: boolean;
  disableHaptics: boolean;
}

/**
 * Zero-asset procedural Web Audio SFX engine with iOS unlock & SAFETY haptic gating.
 * Swap or layer with `maximilianfeix/plinkfx` or `goldfire/howler.js` for production.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private safety: SafetySettings;

  constructor(safety: SafetySettings) {
    this.safety = safety;
  }

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  playLaser(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.09);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.095);
    this.vibrate(16);
  }

  playHit(isCrit = false): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isCrit ? 1480 : 880, now);
    osc.frequency.exponentialRampToValueAtTime(isCrit ? 2200 : 1200, now + 0.06);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  private vibrate(ms: number): void {
    if (!this.safety.disableHaptics && 'vibrate' in navigator) {
      navigator.vibrate(ms);
    }
  }
}
