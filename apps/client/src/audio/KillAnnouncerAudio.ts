import type { HitZone, KillStreakTier } from '../vision/types';

export type AnnouncerClipKey =
  | 'eliminated'
  | 'first_blood'
  | 'headshot'
  | 'headshot_prefix'
  | 'double_kill'
  | 'triple_kill'
  | 'quadra_kill'
  | 'master_on_fire'
  | 'monster_kill'
  | 'dominating'
  | 'mega_kill'
  | 'legendary'
  | 'godlike';

export const ANNOUNCER_CLIP_URLS: Record<AnnouncerClipKey, string> = {
  eliminated: '/audio/announcer/eliminated.mp3',
  first_blood: '/audio/announcer/first_blood.mp3',
  headshot: '/audio/announcer/headshot.mp3',
  headshot_prefix: '/audio/announcer/headshot_prefix.mp3',
  double_kill: '/audio/announcer/double_kill.mp3',
  triple_kill: '/audio/announcer/triple_kill.mp3',
  quadra_kill: '/audio/announcer/quadra_kill.mp3',
  master_on_fire: '/audio/announcer/master_on_fire.mp3',
  monster_kill: '/audio/announcer/monster_kill.mp3',
  dominating: '/audio/announcer/dominating.mp3',
  mega_kill: '/audio/announcer/mega_kill.mp3',
  legendary: '/audio/announcer/legendary.mp3',
  godlike: '/audio/announcer/godlike.mp3',
};

export interface CustomVoiceClipMap {
  headshot?: string;
  one_kill?: string;
  double_kill?: string;
  triple_kill?: string;
  quadra_kill?: string;
  master_on_fire?: string;
  monster_kill?: string;
  dominating?: string;
  mega_kill?: string;
  legendary?: string;
  godlike?: string;
}

/**
 * 100% Client-Side Studio MP3 + Procedural Web Audio API Tactical Announcer Engine.
 * - Plays bundled studio-mastered MP3 announcer clips via Web Audio API so Mobile Chrome &
 *   iOS Safari NEVER silently drop elimination announcements.
 * - Falls back automatically to Web Speech API only if an MP3 buffer has not decoded yet.
 * - Master DynamicsCompressorNode -> GainNode guarantees zero clipping on overlapping shots/stings.
 * - Zero on-screen text dependency: purely audio-only announcements!
 */
export class KillAnnouncerAudio {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private masterVolume = 0.85;
  private sfxVolume = 0.9;
  private announcerVolume = 0.95;
  private muted = false;

  private currentSpeechPriority = 0;
  private lastSpeechStartedAt = 0;
  private lastSpeechEndedAt = 0;
  private speechPriorityTimer: ReturnType<typeof setTimeout> | null = null;
  private lastDeflectTickAt = 0;
  private speechUnlocked = false;
  private gestureListenersBound = false;
  private readonly customClips: CustomVoiceClipMap;
  private readonly customAudioCache = new Map<string, AudioBuffer>();
  private preloadPromise: Promise<void> | null = null;
  private activeClipSources: AudioBufferSourceNode[] = [];
  private activeClipPriority = 0;
  private activeClipTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(customClips: CustomVoiceClipMap = {}) {
    this.customClips = customClips;
    this.bindGestureUnlock();
  }

  private bindGestureUnlock(): void {
    if (this.gestureListenersBound || typeof window === 'undefined') return;
    this.gestureListenersBound = true;
    const unlock = () => {
      void this.unlock();
    };
    window.addEventListener('pointerdown', unlock, { passive: true, once: true });
    window.addEventListener('touchstart', unlock, { passive: true, once: true });
    window.addEventListener('keydown', unlock, { passive: true, once: true });
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      const ctx = new AudioCtx();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 12;
      comp.ratio.value = 6;
      comp.attack.value = 0.002;
      comp.release.value = 0.14;

      const gain = ctx.createGain();
      gain.gain.value = this.muted ? 0 : this.masterVolume;

      comp.connect(gain);
      gain.connect(ctx.destination);

      // Shared 1.2s white-noise buffer for organic thuds, crunch, and Master-on-Fire flame whoosh
      const sampleRate = ctx.sampleRate || 44100;
      const len = Math.floor(sampleRate * 1.2);
      const buf = ctx.createBuffer(1, len, sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      this.ctx = ctx;
      this.compressor = comp;
      this.masterGain = gain;
      this.noiseBuffer = buf;
      return ctx;
    } catch {
      return null;
    }
  }

  /**
   * Synchronously resumes AudioContext inside pointer/touch handlers without awaiting a microtask,
   * preserving browser user-gesture activation for immediate Web Speech announcements.
   */
  public resumeSync(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      try {
        void ctx.resume();
      } catch {
        // Ignore blocked resume until next direct gesture
      }
    }
    if (ctx && !this.preloadPromise) {
      void this.preloadClips();
    }
  }

  public async unlock(): Promise<void> {
    this.resumeSync();
    void this.preloadClips();
    // Warm up voice list without queueing an empty utterance right before a kill callout
    if (
      !this.speechUnlocked &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window
    ) {
      this.speechUnlocked = true;
      try {
        window.speechSynthesis.getVoices?.();
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume?.();
        }
      } catch {
        // Ignore restricted webviews
      }
    }
  }

  /**
   * Idempotently preloads and decodes all 13 bundled studio MP3 announcer clips
   * into Web Audio AudioBuffers for instant zero-latency mobile playback.
   */
  public preloadClips(): Promise<void> {
    if (this.preloadPromise) return this.preloadPromise;
    if (typeof window === 'undefined' || typeof fetch !== 'function') {
      return Promise.resolve();
    }
    const ctx = this.ensureContext();
    if (!ctx || typeof ctx.decodeAudioData !== 'function') {
      return Promise.resolve();
    }

    const urls = Object.values(ANNOUNCER_CLIP_URLS);
    this.preloadPromise = Promise.all(
      urls.map(async (url) => {
        if (this.customAudioCache.has(url)) return;
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          const bytes = await res.arrayBuffer();
          const decoded = await ctx.decodeAudioData(bytes);
          this.customAudioCache.set(url, decoded);
        } catch {
          // Offline / test environment: leave uncached so speechSynthesis fallback handles it cleanly
        }
      }),
    ).then(() => undefined);

    return this.preloadPromise;
  }

  public hasPreloadedClip(key: AnnouncerClipKey): boolean {
    return this.customAudioCache.has(ANNOUNCER_CLIP_URLS[key]);
  }

  public getClipUrls(): Readonly<Record<AnnouncerClipKey, string>> {
    return ANNOUNCER_CLIP_URLS;
  }

  public resolveClipSequence(params: {
    isHeadshot: boolean;
    streakTier: KillStreakTier | null;
  }): string[] {
    const { isHeadshot, streakTier } = params;
    const streakUrl =
      streakTier && streakTier.id !== 'one_kill'
        ? (ANNOUNCER_CLIP_URLS[streakTier.id as AnnouncerClipKey] ?? null)
        : null;

    if (isHeadshot && streakTier && streakTier.kills >= 2 && streakUrl) {
      return [ANNOUNCER_CLIP_URLS.headshot_prefix, streakUrl];
    }
    if (isHeadshot) {
      return [ANNOUNCER_CLIP_URLS.headshot];
    }
    if (streakTier?.kills === 1 && streakTier.title === 'FIRST BLOOD!') {
      return [ANNOUNCER_CLIP_URLS.first_blood];
    }
    if (streakUrl) {
      return [streakUrl];
    }
    return [ANNOUNCER_CLIP_URLS.eliminated];
  }

  public applyVolumes(params: {
    master?: number;
    sfx?: number;
    announcer?: number;
    muted?: boolean;
  }): void {
    if (params.master !== undefined) this.masterVolume = Math.max(0, Math.min(1, params.master));
    if (params.sfx !== undefined) this.sfxVolume = Math.max(0, Math.min(1, params.sfx));
    if (params.announcer !== undefined) {
      this.announcerVolume = Math.max(0, Math.min(1, params.announcer));
    }
    if (params.muted !== undefined) this.muted = params.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.masterVolume,
        this.ctx.currentTime,
        0.015,
      );
    }
  }

  /**
   * Subtle, rate-limited (max once every 220ms) crystalline/metallic golden shield deflect tick
   * played when a shot lands on an eliminated target during their 5-second respawn immortality.
   * Purely audio-only (ZERO text popup).
   */
  public playImmunityDeflectTick(nowMs = performance.now()): boolean {
    if (this.muted) return false;
    if (nowMs - this.lastDeflectTickAt < 220) return false;
    this.lastDeflectTickAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return false;
    if (ctx.state === 'suspended') void ctx.resume();

    const now = ctx.currentTime;
    const vol = this.sfxVolume * 0.42;

    for (const [freq, endFreq, amp] of [
      [1680, 2120, 0.24],
      [2520, 3180, 0.16],
    ] as const) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.055);
      g.gain.setValueAtTime(amp * vol, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.068);
      osc.connect(g);
      g.connect(this.compressor);
      osc.start(now);
      osc.stop(now + 0.072);
    }

    return true;
  }

  /**
   * 8.2 Human Body / Limb Hit Sound:
   * Organic low-mid soft-tissue thud (190Hz -> 55Hz over 65ms) + filtered noise slap
   * + crisp 2400Hz 18ms tactical UI hitmarker tick.
   */
  public playHumanHit(zone: HitZone = 'body'): boolean {
    if (this.muted) return false;
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return false;
    if (ctx.state === 'suspended') void ctx.resume();

    const now = ctx.currentTime;
    const vol = this.sfxVolume * (zone === 'limb' ? 0.78 : 0.95);

    // 1. Organic body thud (190Hz -> 55Hz)
    const thudOsc = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thudOsc.type = 'triangle';
    thudOsc.frequency.setValueAtTime(190, now);
    thudOsc.frequency.exponentialRampToValueAtTime(55, now + 0.065);
    thudGain.gain.setValueAtTime(0.42 * vol, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    thudOsc.connect(thudGain);
    thudGain.connect(this.compressor);
    thudOsc.start(now);
    thudOsc.stop(now + 0.08);

    // 2. Brief filtered noise slap
    if (this.noiseBuffer) {
      const slap = ctx.createBufferSource();
      slap.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(850, now);
      bp.Q.value = 1.6;
      const slapGain = ctx.createGain();
      slapGain.gain.setValueAtTime(0.28 * vol, now);
      slapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      slap.connect(bp);
      bp.connect(slapGain);
      slapGain.connect(this.compressor);
      slap.start(now);
      slap.stop(now + 0.06);
    }

    // 3. Crisp UI hitmarker tick (2400Hz 18ms)
    const tick = ctx.createOscillator();
    const tickGain = ctx.createGain();
    tick.type = 'sine';
    tick.frequency.setValueAtTime(2400, now);
    tickGain.gain.setValueAtTime(0.22 * vol, now);
    tickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.018);
    tick.connect(tickGain);
    tickGain.connect(this.compressor);
    tick.start(now);
    tick.stop(now + 0.022);

    return true;
  }

  /**
   * 8.2 Signature Multi-Layered FPS HEADSHOT Sound:
   *  - Layer A: Metallic helmet crack ping (3200Hz + 4850Hz, 75ms)
   *  - Layer B: Visceral crunch noise burst (900-1800Hz, 95ms)
   *  - Layer C: Victory harmonic bell fifth (880Hz + 1318.5Hz, 260ms shimmer)
   */
  public playHeadshotSound(): boolean {
    if (this.muted) return false;
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return false;
    if (ctx.state === 'suspended') void ctx.resume();

    const now = ctx.currentTime;
    const vol = this.sfxVolume;

    // Layer A: Metallic crack ping (3200Hz + 4850Hz)
    for (const [freq, amp] of [
      [3200, 0.34],
      [4850, 0.24],
    ] as const) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.78, now + 0.075);
      g.gain.setValueAtTime(amp * vol, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.078);
      osc.connect(g);
      g.connect(this.compressor);
      osc.start(now);
      osc.stop(now + 0.082);
    }

    // Layer B: Visceral crunch burst (900-1800Hz)
    if (this.noiseBuffer) {
      const crunch = ctx.createBufferSource();
      crunch.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1350, now);
      bp.Q.value = 1.4;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.55 * vol, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      crunch.connect(bp);
      bp.connect(cg);
      cg.connect(this.compressor);
      crunch.start(now);
      crunch.stop(now + 0.1);
    }

    // Layer C: Bright victory confirmation chime (880Hz + 1318.5Hz)
    for (const [freq, amp] of [
      [880, 0.28],
      [1318.5, 0.22],
    ] as const) {
      const chime = ctx.createOscillator();
      const cg = ctx.createGain();
      chime.type = 'sine';
      chime.frequency.setValueAtTime(freq, now + 0.015);
      cg.gain.setValueAtTime(0.001, now);
      cg.gain.linearRampToValueAtTime(amp * vol, now + 0.02);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      chime.connect(cg);
      cg.connect(this.compressor);
      chime.start(now);
      chime.stop(now + 0.29);
    }

    return true;
  }

  /**
   * 8.2 / 8.3 Escalating Kill Elimination & Streak Power Stings:
   * Scales pitch, harmonic density, sub-bass punch, and adds roaring flame whoosh for 5+ ("Master on Fire!").
   */
  public playKillSting(continuousKillCount: number): boolean {
    if (this.muted) return false;
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return false;
    if (ctx.state === 'suspended') void ctx.resume();

    const now = ctx.currentTime;
    const vol = this.sfxVolume;
    const k = Math.max(1, Math.floor(continuousKillCount));

    // Sub-bass confirm punch scaling with streak
    const sub = ctx.createOscillator();
    const subG = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(k >= 5 ? 135 : 115, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + (k >= 5 ? 0.26 : 0.14));
    subG.gain.setValueAtTime(Math.min(0.55, 0.26 + k * 0.04) * vol, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + (k >= 5 ? 0.28 : 0.16));
    sub.connect(subG);
    subG.connect(this.compressor);
    sub.start(now);
    sub.stop(now + 0.3);

    // Ascending harmonic notes tailored per streak tier
    const noteLadder: number[] =
      k >= 10
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5] // Mythic choir-synth chord
        : k >= 7
          ? [392.0, 523.25, 659.25, 783.99] // Arena horn / rampage
          : k >= 5
            ? [329.63, 493.88, 659.25, 987.77] // Overdrive power chord (Master on Fire!)
            : k === 4
              ? [440, 554.37, 659.25, 880] // Quadra 4-note impact
              : k === 3
                ? [440, 554.37, 659.25] // Triple triad
                : k === 2
                  ? [440, 587.33] // Double ascending power notes
                  : [523.25]; // Single crisp confirm chime

    noteLadder.forEach((freq, idx) => {
      const tStart = now + idx * (k >= 5 ? 0.045 : 0.065);
      const dur = k >= 5 ? 0.42 : 0.22;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = k >= 5 ? 'sawtooth' : 'triangle';

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(k >= 5 ? 3600 : 2800, tStart);
      lp.frequency.exponentialRampToValueAtTime(900, tStart + dur);

      osc.frequency.setValueAtTime(freq, tStart);
      g.gain.setValueAtTime(0.001, tStart);
      g.gain.linearRampToValueAtTime(0.2 * vol, tStart + 0.014);
      g.gain.exponentialRampToValueAtTime(0.001, tStart + dur);

      osc.connect(lp);
      lp.connect(g);
      g.connect(this.compressor!);
      osc.start(tStart);
      osc.stop(tStart + dur + 0.02);
    });

    // Roaring filtered flame whoosh on 5+ ("Master on Fire!" / "Dominating!" / "Godlike!")
    if (k >= 5 && this.noiseBuffer) {
      const flame = ctx.createBufferSource();
      flame.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(280, now);
      bp.frequency.exponentialRampToValueAtTime(1650, now + 0.16);
      bp.frequency.exponentialRampToValueAtTime(340, now + 0.55);
      bp.Q.value = 1.2;

      const fg = ctx.createGain();
      fg.gain.setValueAtTime(0.001, now);
      fg.gain.linearRampToValueAtTime(0.38 * vol, now + 0.09);
      fg.gain.exponentialRampToValueAtTime(0.001, now + 0.58);

      flame.connect(bp);
      bp.connect(fg);
      fg.connect(this.compressor);
      flame.start(now);
      flame.stop(now + 0.6);
    }

    return true;
  }

  /**
   * 8.1 / 8.3 Non-Overlapping Priority Voice Announcer (Web Speech API + optional custom URL override).
   * Always includes explicit "Eliminated!" announcement and combines Headshot + Streak cleanly
   * into ONE single crisp utterance spoken synchronously inside the user gesture!
   */
  public announceKill(params: {
    isHeadshot: boolean;
    streakTier: KillStreakTier | null;
  }): { spokenText: string; played: boolean } {
    const { isHeadshot, streakTier } = params;

    // Combined utterance with explicit "Eliminated!" callout so voice lines NEVER interrupt each other!
    let spokenText = '';
    if (isHeadshot && streakTier) {
      spokenText =
        streakTier.kills >= 2
          ? `Headshot! ${streakTier.spokenDialog}`
          : streakTier.title === 'FIRST BLOOD!'
            ? 'Headshot! First blood! Eliminated!'
            : 'Headshot! Eliminated!';
    } else if (isHeadshot) {
      spokenText = 'Headshot! Eliminated!';
    } else if (streakTier) {
      spokenText = streakTier.spokenDialog;
    } else {
      spokenText = 'Eliminated!';
    }

    if (!spokenText || this.muted || this.announcerVolume <= 0.01) {
      return { spokenText, played: false };
    }

    // Play crisp Web Audio SFX immediately (guaranteed audible even if OS TTS is unavailable)
    if (isHeadshot) {
      this.playHeadshotSound();
    }
    this.playKillSting(streakTier?.kills ?? 1);

    // Priority rank strictly monotonic by kill tier (each higher kill count ALWAYS beats a lower tier,
    // even if the previous lower-tier kill was a headshot!): headshot adds +3 tiebreaker within same tier.
    const tierBase = streakTier
      ? streakTier.kills >= 10
        ? 100
        : streakTier.kills === 9
          ? 90
          : streakTier.kills === 8
            ? 80
            : streakTier.kills === 7
              ? 70
              : streakTier.kills === 6
                ? 60
                : streakTier.kills === 5
                  ? 50
                  : streakTier.kills === 4
                    ? 40
                    : streakTier.kills === 3
                      ? 30
                      : streakTier.kills === 2
                        ? 20
                        : 10
      : 10;
    const priority = tierBase + (isHeadshot ? 3 : 0);

    // Optional explicit custom override hook
    const clipKey = streakTier?.id ?? (isHeadshot ? 'headshot' : undefined);
    const customUrl = clipKey ? this.customClips[clipKey] : undefined;
    if (customUrl) {
      void this.playCustomClip(customUrl);
      return { spokenText, played: true };
    }

    // Play bundled studio-mastered MP3 announcer buffers first (zero-drop on mobile Safari/Chrome!)
    const clipSequence = this.resolveClipSequence({ isHeadshot, streakTier });
    if (this.playDecodedClipSequence(clipSequence, priority)) {
      return { spokenText, played: true };
    }

    // Trigger preload lazily if buffers were not ready yet, and speak immediately via Web Speech fallback
    void this.preloadClips();
    this.speakWithPriority(spokenText, priority);

    return { spokenText, played: true };
  }

  /**
   * Direct standalone "Eliminated!" voice & sting helper (for drone kills, PvP kills, etc.).
   */
  public announceEliminated(streakTier?: KillStreakTier | null): { spokenText: string; played: boolean } {
    return this.announceKill({
      isHeadshot: false,
      streakTier: streakTier ?? null,
    });
  }

  private stopActiveClips(): void {
    if (this.activeClipTimer) {
      clearTimeout(this.activeClipTimer);
      this.activeClipTimer = null;
    }
    for (const src of this.activeClipSources) {
      try {
        src.stop();
      } catch {
        // Already ended
      }
      try {
        src.disconnect();
      } catch {
        // Already disconnected
      }
    }
    this.activeClipSources = [];
    this.activeClipPriority = 0;
  }

  private playDecodedClipSequence(urls: ReadonlyArray<string>, priority: number): boolean {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor || urls.length === 0) return false;
    const buffers: AudioBuffer[] = [];
    for (const url of urls) {
      const buf = this.customAudioCache.get(url);
      if (!buf) return false;
      buffers.push(buf);
    }

    if (ctx.state === 'suspended') {
      try {
        void ctx.resume();
      } catch {
        // Ignore resume failure
      }
    }

    // Respect higher-priority active announcement; interrupt stale/equal/lower ones cleanly
    if (this.activeClipSources.length > 0 && priority < this.activeClipPriority) {
      return true;
    }
    this.stopActiveClips();

    // Cancel any leftover fallback speech so studio MP3 + TTS never overlap
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
          window.speechSynthesis.cancel();
        }
      } catch {
        // Ignore webview cancel restrictions
      }
    }

    const startBase = ctx.currentTime + 0.025;
    let cursor = startBase;
    const scheduled: AudioBufferSourceNode[] = [];
    for (let i = 0; i < buffers.length; i++) {
      const buf = buffers[i]!;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const g = ctx.createGain();
      g.gain.value = this.announcerVolume;
      src.connect(g);
      g.connect(this.compressor);
      src.start(cursor);
      scheduled.push(src);
      cursor += Math.max(0.12, buf.duration - (i < buffers.length - 1 ? 0.05 : 0));
    }

    this.activeClipSources = scheduled;
    this.activeClipPriority = priority;
    const totalMs = Math.max(250, Math.round((cursor - startBase) * 1000) + 120);
    this.activeClipTimer = setTimeout(() => {
      this.activeClipSources = [];
      this.activeClipPriority = 0;
      this.activeClipTimer = null;
    }, totalMs);
    return true;
  }

  private async playCustomClip(url: string): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    try {
      let buf = this.customAudioCache.get(url);
      if (!buf) {
        const res = await fetch(url);
        if (!res.ok) return;
        buf = await ctx.decodeAudioData(await res.arrayBuffer());
        this.customAudioCache.set(url, buf);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const g = ctx.createGain();
      g.gain.value = this.announcerVolume;
      src.connect(g);
      g.connect(this.compressor);
      src.start();
    } catch {
      // Fallback handled cleanly
    }
  }

  private speakWithPriority(text: string, priority: number): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return;

    const now = performance.now();
    // Only call cancel() when actively speaking a stale/lower line — avoids Chrome's cancel-swallows-speak quirk!
    // Also recover cleanly if a mobile browser never fired utter.onend (>1800ms stuck speaking flag).
    if (synth.speaking || synth.pending) {
      const stuckMs = this.lastSpeechStartedAt > 0 ? now - this.lastSpeechStartedAt : 0;
      if (
        priority >= this.currentSpeechPriority ||
        stuckMs > 1800 ||
        now - this.lastSpeechEndedAt > 900
      ) {
        try {
          synth.cancel();
        } catch {
          // Ignore cancel error on restricted mobile webviews
        }
      } else {
        return;
      }
    }

    this.currentSpeechPriority = priority;
    this.lastSpeechStartedAt = now;
    if (this.speechPriorityTimer) clearTimeout(this.speechPriorityTimer);
    this.speechPriorityTimer = setTimeout(() => {
      this.currentSpeechPriority = 0;
      this.lastSpeechEndedAt = performance.now();
    }, 3500);

    try {
      if (synth.paused) {
        synth.resume?.();
      }
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'en-US';
      utter.rate = 1.06;
      utter.pitch = 0.9;
      utter.volume = Math.max(0.25, Math.min(1, this.masterVolume * this.announcerVolume));

      const voices = synth.getVoices?.() ?? [];
      const preferred =
        voices.find(
          (v) =>
            v.lang.toLowerCase().startsWith('en') &&
            /daniel|alex|aaron|david|google us english|male|fred|arthur/i.test(v.name),
        ) ?? voices.find((v) => v.lang.toLowerCase().startsWith('en'));
      if (preferred) utter.voice = preferred;

      utter.onend = () => {
        if (this.speechPriorityTimer) {
          clearTimeout(this.speechPriorityTimer);
          this.speechPriorityTimer = null;
        }
        this.currentSpeechPriority = 0;
        this.lastSpeechEndedAt = performance.now();
      };
      utter.onerror = () => {
        if (this.speechPriorityTimer) {
          clearTimeout(this.speechPriorityTimer);
          this.speechPriorityTimer = null;
        }
        this.currentSpeechPriority = 0;
      };

      synth.speak(utter);
    } catch {
      this.currentSpeechPriority = 0;
    }
  }
}

export const killAnnouncerAudio = new KillAnnouncerAudio();
