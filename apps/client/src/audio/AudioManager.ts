import {
  AUDIO_BUSES,
  DEFAULT_PLAYER_SETTINGS,
  SERVER_CONFIRMED_ONLY_AUDIO_EVENTS,
  WEAPONS,
  type AudioBusId,
  type AudioManifest,
  type AudioManifestEntry,
  type PlayerSettings,
  type WeaponId,
  type WeaponSpec,
} from '@wve/shared';
import { useAudioCueStore } from '../store/useAudioCueStore';
import { CombatSoundSynth, type CombatSynthKind } from './CombatSoundSynth';

export interface PlayOptions {
  /** Must be true for hit confirmations, eliminations, objectives, score & team VO */
  serverConfirmed?: boolean;
  /** Override weapon family when triggering generic events like `weapon.fire` */
  weaponId?: WeaponId;
  /** Custom subtitle override */
  subtitleOverride?: string;
  /** Gain multiplier (0..1) */
  volumeScale?: number;
  /** Stereo pan (-1 left .. 1 right) */
  pan?: number;
  /** Distance in meters for spatial outdoor attenuation & air-absorption EQ */
  distanceMeters?: number;
  /** Bypass cooldown throttling for critical alerts */
  bypassThrottle?: boolean;
}

export interface PlayResult {
  played: boolean;
  assetId?: string;
  event: string;
  subtitle?: string | null;
  reason?:
    | 'requires_server_confirmation'
    | 'throttled'
    | 'reduced_stimulation_filtered'
    | 'low_health_disabled'
    | 'voice_capped'
    | 'manifest_missing'
    | 'muted'
    | 'awaiting_user_gesture';
}

interface ActiveLoop {
  stop: () => void;
  bus: AudioBusId;
  event: string;
  intense?: boolean;
}

const INTENSE_LOOP_EVENTS = new Set([
  'player.low_health',
  'weapon.fire.arc_smg.sustained',
  'music.contested_layer',
  'music.overtime_layer',
]);

const BUS_VOICE_CAPS: Record<AudioBusId, number> = {
  master: 32,
  music: 3,
  weapon_sfx: 18, // Generous polyphony so rapid full-auto bursts overlap cleanly with zero dropouts!
  world_sfx: 12,
  ui_sfx: 4,
  announcer_voice: 1,
  player_feedback: 6,
  voice_chat: 2,
  ambient_safety: 1,
};

const EVENT_MIN_INTERVAL_MS: Partial<Record<string, number>> = {
  'weapon.fire': 55,
  'weapon.fire.arc_smg': 45,
  'weapon.fire.pulse_carbine': 65,
  'weapon.fire.ak47': 70,
  'weapon.fire.scar_h': 75,
  'weapon.fire.plasma_marksman': 120,
  'weapon.fire.ranger_dmr': 160,
  'weapon.fire.scatter_pulse': 180,
  'weapon.fire.energy_cannon': 240,
  'weapon.fire.sidearm': 75,
  'ui.click': 45,
  'ui.settings_adjust': 45,
  'loot.pickup': 90,
};

const AUDIO_PROFILE_TO_SYNTH: Record<WeaponSpec['audioProfile'], { kind: CombatSynthKind; durationMs: number }> = {
  rifle: { kind: 'weapon_fire', durationMs: 240 },
  rifle_ak: { kind: 'rifle_762_ak', durationMs: 290 },
  rifle_scar: { kind: 'rifle_762_scar', durationMs: 310 },
  smg: { kind: 'energy_fire', durationMs: 145 },
  shotgun: { kind: 'shotgun_fire', durationMs: 390 },
  marksman: { kind: 'marksman_fire', durationMs: 180 },
  sniper: { kind: 'sniper_fire', durationMs: 580 },
  cannon: { kind: 'heavy_cannon_fire', durationMs: 520 },
  sidearm: { kind: 'weapon_fire_suppressed', durationMs: 165 },
};

const WEAPON_EVENT_MAP: Record<WeaponId, Partial<Record<string, string>>> = {
  pulse_carbine: {
    'weapon.fire': 'weapon.fire',
    'weapon.fire_tail': 'weapon.fire_tail',
    'weapon.empty': 'weapon.empty',
    'weapon.reload_start': 'weapon.reload_start',
    'weapon.reload_action': 'weapon.reload_action',
    'weapon.reload_complete': 'weapon.reload_complete',
    'weapon.swap': 'weapon.swap',
  },
  ak47: {
    'weapon.fire': 'weapon.fire.ak47',
    'weapon.fire_tail': 'weapon.fire_tail',
    'weapon.empty': 'weapon.empty',
    'weapon.reload_start': 'weapon.reload_start',
    'weapon.reload_action': 'weapon.reload_action',
    'weapon.reload_complete': 'weapon.reload_complete',
    'weapon.swap': 'weapon.swap',
  },
  scar_h: {
    'weapon.fire': 'weapon.fire.scar_h',
    'weapon.fire_tail': 'weapon.fire_tail',
    'weapon.empty': 'weapon.empty',
    'weapon.reload_start': 'weapon.reload_start',
    'weapon.reload_action': 'weapon.reload_action',
    'weapon.reload_complete': 'weapon.reload_complete',
    'weapon.swap': 'weapon.swap',
  },
  arc_smg: {
    'weapon.fire': 'weapon.fire.arc_smg',
    'weapon.fire_tail': 'weapon.fire_tail',
    'weapon.empty': 'weapon.empty.arc_smg',
    'weapon.reload_start': 'weapon.reload.arc_smg',
    'weapon.reload_action': 'weapon.reload_action',
    'weapon.reload_complete': 'weapon.reload_complete.arc_smg',
  },
  scatter_pulse: {
    'weapon.fire': 'weapon.fire.scatter_pulse',
    'weapon.fire_tail': 'weapon.fire_tail',
    'weapon.empty': 'weapon.empty.scatter_pulse',
    'weapon.reload_start': 'weapon.reload.scatter_pulse',
    'weapon.reload_action': 'weapon.reload_action',
    'weapon.reload_complete': 'weapon.reload_complete.scatter_pulse',
  },
  plasma_marksman: {
    'weapon.fire': 'weapon.fire.plasma_marksman',
    'weapon.fire_tail': 'weapon.fire_tail',
    'weapon.empty': 'weapon.empty.plasma_marksman',
    'weapon.reload_start': 'weapon.reload.plasma_marksman',
    'weapon.reload_action': 'weapon.reload_action',
    'weapon.reload_complete': 'weapon.reload_complete.plasma_marksman',
  },
  ranger_dmr: {
    'weapon.fire': 'weapon.fire.ranger_dmr',
    'weapon.fire_tail': 'weapon.fire_tail',
    'weapon.empty': 'weapon.empty.ranger_dmr',
    'weapon.reload_start': 'weapon.reload.ranger_dmr',
    'weapon.reload_action': 'weapon.reload_action',
    'weapon.reload_complete': 'weapon.reload_complete.ranger_dmr',
  },
  energy_cannon: {
    'weapon.fire': 'weapon.fire.energy_cannon',
    'weapon.fire_tail': 'weapon.fire_tail',
    'weapon.empty': 'weapon.empty.energy_cannon',
    'weapon.reload_start': 'weapon.reload.energy_cannon',
    'weapon.reload_action': 'weapon.reload_action',
    'weapon.reload_complete': 'weapon.reload_complete.energy_cannon',
  },
  sidearm: {
    'weapon.fire': 'weapon.fire.sidearm',
    'weapon.fire_tail': 'weapon.fire_tail',
    'weapon.empty': 'weapon.empty.sidearm',
    'weapon.reload_start': 'weapon.reload.sidearm',
    'weapon.reload_action': 'weapon.reload_action',
    'weapon.reload_complete': 'weapon.reload_complete.sidearm',
    'weapon.swap': 'weapon.swap.sidearm',
  },
};

const SYNTH_COMBAT_EVENT_MAP: Record<
  string,
  { kind: CombatSynthKind; bus: AudioBusId; priority: number; durationMs: number; subtitle?: string }
> = {
  'weapon.fire': { kind: 'weapon_fire', bus: 'weapon_sfx', priority: 4, durationMs: 240 },
  'weapon.fire.pulse_carbine': { kind: 'weapon_fire', bus: 'weapon_sfx', priority: 4, durationMs: 240 },
  'weapon.fire.ak47': { kind: 'rifle_762_ak', bus: 'weapon_sfx', priority: 4, durationMs: 290 },
  'weapon.fire.scar_h': { kind: 'rifle_762_scar', bus: 'weapon_sfx', priority: 4, durationMs: 310 },
  'weapon.fire.arc_smg': { kind: 'energy_fire', bus: 'weapon_sfx', priority: 4, durationMs: 145 },
  'weapon.fire.scatter_pulse': { kind: 'shotgun_fire', bus: 'weapon_sfx', priority: 4, durationMs: 390 },
  'weapon.fire.plasma_marksman': { kind: 'marksman_fire', bus: 'weapon_sfx', priority: 4, durationMs: 180 },
  'weapon.fire.ranger_dmr': { kind: 'sniper_fire', bus: 'weapon_sfx', priority: 4, durationMs: 580 },
  'weapon.fire.energy_cannon': { kind: 'heavy_cannon_fire', bus: 'weapon_sfx', priority: 4, durationMs: 520 },
  'weapon.fire.sidearm': { kind: 'weapon_fire_suppressed', bus: 'weapon_sfx', priority: 4, durationMs: 165 },
  'weapon.fire_tail': { kind: 'weapon_fire_tail', bus: 'world_sfx', priority: 4, durationMs: 280 },
  'projectile.pass': { kind: 'projectile_pass', bus: 'world_sfx', priority: 4, durationMs: 190 },
  'weapon.empty': { kind: 'empty_weapon', bus: 'weapon_sfx', priority: 4, durationMs: 95 },
  'weapon.empty.arc_smg': { kind: 'empty_weapon', bus: 'weapon_sfx', priority: 4, durationMs: 95 },
  'weapon.empty.scatter_pulse': { kind: 'empty_weapon', bus: 'weapon_sfx', priority: 4, durationMs: 95 },
  'weapon.empty.plasma_marksman': { kind: 'empty_weapon', bus: 'weapon_sfx', priority: 4, durationMs: 95 },
  'weapon.empty.ranger_dmr': { kind: 'empty_weapon', bus: 'weapon_sfx', priority: 4, durationMs: 95 },
  'weapon.empty.energy_cannon': { kind: 'empty_weapon', bus: 'weapon_sfx', priority: 4, durationMs: 95 },
  'weapon.empty.sidearm': { kind: 'empty_weapon', bus: 'weapon_sfx', priority: 4, durationMs: 95 },
  'weapon.reload_start': { kind: 'reload_start', bus: 'weapon_sfx', priority: 4, durationMs: 140 },
  'weapon.reload.arc_smg': { kind: 'reload_start', bus: 'weapon_sfx', priority: 4, durationMs: 140 },
  'weapon.reload.plasma_marksman': { kind: 'reload_start', bus: 'weapon_sfx', priority: 4, durationMs: 140 },
  'weapon.reload.ranger_dmr': { kind: 'reload_start', bus: 'weapon_sfx', priority: 4, durationMs: 140 },
  'weapon.reload.scatter_pulse': { kind: 'reload_start', bus: 'weapon_sfx', priority: 4, durationMs: 140 },
  'weapon.reload.energy_cannon': { kind: 'reload_start', bus: 'weapon_sfx', priority: 4, durationMs: 140 },
  'weapon.reload.sidearm': { kind: 'reload_start', bus: 'weapon_sfx', priority: 4, durationMs: 140 },
  'weapon.reload_action': { kind: 'reload_action', bus: 'weapon_sfx', priority: 4, durationMs: 250 },
  'weapon.reload_insert': { kind: 'reload_insert', bus: 'weapon_sfx', priority: 4, durationMs: 250 },
  'weapon.reload_complete': { kind: 'reload_complete', bus: 'player_feedback', priority: 2, durationMs: 220 },
  'weapon.reload_complete.arc_smg': { kind: 'reload_complete', bus: 'player_feedback', priority: 2, durationMs: 220 },
  'weapon.reload_complete.plasma_marksman': { kind: 'reload_complete', bus: 'player_feedback', priority: 2, durationMs: 220 },
  'weapon.reload_complete.ranger_dmr': { kind: 'reload_complete', bus: 'player_feedback', priority: 2, durationMs: 220 },
  'weapon.reload_complete.scatter_pulse': { kind: 'reload_complete', bus: 'player_feedback', priority: 2, durationMs: 220 },
  'weapon.reload_complete.energy_cannon': { kind: 'reload_complete', bus: 'player_feedback', priority: 2, durationMs: 220 },
  'weapon.reload_complete.sidearm': { kind: 'reload_complete', bus: 'player_feedback', priority: 2, durationMs: 220 },
  'weapon.reload_cancel': { kind: 'reload_cancel', bus: 'weapon_sfx', priority: 4, durationMs: 85 },
  'weapon.anim.safety_click': { kind: 'safety_click', bus: 'weapon_sfx', priority: 4, durationMs: 40 },
  'weapon.anim.mag_release': { kind: 'mag_release', bus: 'weapon_sfx', priority: 4, durationMs: 55 },
  'weapon.anim.mag_out': { kind: 'mag_out', bus: 'weapon_sfx', priority: 4, durationMs: 150 },
  'weapon.anim.mag_in': { kind: 'mag_in', bus: 'weapon_sfx', priority: 4, durationMs: 130 },
  'weapon.anim.bolt_slap': { kind: 'bolt_slap', bus: 'weapon_sfx', priority: 4, durationMs: 135 },
  'weapon.anim.charging_pull': { kind: 'charging_pull', bus: 'weapon_sfx', priority: 4, durationMs: 160 },
  'weapon.anim.charging_release': { kind: 'charging_release', bus: 'weapon_sfx', priority: 4, durationMs: 120 },
  'weapon.anim.hand_slap': { kind: 'hand_slap', bus: 'weapon_sfx', priority: 4, durationMs: 75 },
  'weapon.scope_enter': { kind: 'scope_enter', bus: 'weapon_sfx', priority: 4, durationMs: 120 },
  'weapon.scope_ready': { kind: 'scope_ready', bus: 'weapon_sfx', priority: 4, durationMs: 70 },
  'weapon.scope_exit': { kind: 'scope_exit', bus: 'weapon_sfx', priority: 4, durationMs: 95 },
  'weapon.swap': { kind: 'weapon_switch', bus: 'weapon_sfx', priority: 4, durationMs: 140 },
  'weapon.swap.sidearm': { kind: 'weapon_switch', bus: 'weapon_sfx', priority: 4, durationMs: 140 },
  'weapon.equip': { kind: 'weapon_equip', bus: 'weapon_sfx', priority: 4, durationMs: 140 },
  'combat.hit_player': { kind: 'human_flesh_impact', bus: 'player_feedback', priority: 2, durationMs: 95 },
  'combat.human_impact': { kind: 'human_flesh_impact', bus: 'player_feedback', priority: 2, durationMs: 95 },
  'combat.drone_spark_hit': { kind: 'drone_spark_hit', bus: 'world_sfx', priority: 3, durationMs: 120 },
  'combat.drone_explosion': { kind: 'drone_explosion_boom', bus: 'world_sfx', priority: 2, durationMs: 680 },
  'combat.critical_hit': { kind: 'critical_hit', bus: 'player_feedback', priority: 2, durationMs: 195 },
  'combat.headshot': { kind: 'headshot_blast', bus: 'player_feedback', priority: 2, durationMs: 340, subtitle: 'HEADSHOT' },
  'weapon.hit_confirm.ranger_dmr': { kind: 'hit_player', bus: 'player_feedback', priority: 2, durationMs: 95 },
  'shield.hit': { kind: 'hit_shield', bus: 'player_feedback', priority: 2, durationMs: 140 },
  'shield.break': { kind: 'shield_break', bus: 'player_feedback', priority: 2, durationMs: 280, subtitle: 'Shield broken' },
  'player.eliminated': { kind: 'elimination', bus: 'player_feedback', priority: 2, durationMs: 380, subtitle: 'Opponent eliminated' },
  'player.damage': { kind: 'incoming_damage', bus: 'player_feedback', priority: 2, durationMs: 150 },
  'impact.metal': { kind: 'metal_hit', bus: 'world_sfx', priority: 4, durationMs: 210 },
  'impact.wall': { kind: 'wall_hit', bus: 'world_sfx', priority: 4, durationMs: 130 },
  'impact.ground': { kind: 'ground_hit', bus: 'world_sfx', priority: 4, durationMs: 130 },
  'impact.surface': { kind: 'surface_hit', bus: 'world_sfx', priority: 4, durationMs: 130 },
  'heal.complete': { kind: 'heal_complete', bus: 'player_feedback', priority: 3, durationMs: 380, subtitle: 'Health restored' },
  'shield.restore': { kind: 'shield_restore', bus: 'player_feedback', priority: 3, durationMs: 240, subtitle: 'Shield restored' },
};

export class WildlandsAudioManager {
  private ctx: AudioContext | null = null;
  private busGains = new Map<AudioBusId, GainNode>();
  private monoMixer: GainNode | null = null;
  private synth = new CombatSoundSynth();
  private manifest: AudioManifest | null = null;
  private entriesByEvent = new Map<string, AudioManifestEntry[]>();
  private entriesById = new Map<string, AudioManifestEntry>();
  private bufferCache = new Map<string, AudioBuffer>();
  private urlBufferCache = new Map<string, AudioBuffer>();
  private urlBufferLoading = new Set<string>();
  private settings: PlayerSettings = { ...DEFAULT_PLAYER_SETTINGS };

  private unlocked = false;
  private safetyPaused = false;
  private lastPlayedAt = new Map<string, number>();
  private lastVariationIndex = new Map<string, number>();
  private activeVoicesByBus = new Map<AudioBusId, number>();
  private activeLoops = new Map<string, ActiveLoop>();
  private announcerQueue: Array<{ entry: AudioManifestEntry; options: PlayOptions }> = [];
  private announcerBusy = false;
  private duckReleaseTimer: ReturnType<typeof setTimeout> | null = null;
  private pttStream: MediaStream | null = null;

  constructor(initialManifest?: AudioManifest) {
    for (const bus of AUDIO_BUSES) {
      this.activeVoicesByBus.set(bus, 0);
    }
    if (initialManifest) {
      this.loadManifestObject(initialManifest);
    }
  }

  public loadManifestObject(manifest: AudioManifest): void {
    this.manifest = manifest;
    this.entriesByEvent.clear();
    this.entriesById.clear();
    for (const entry of manifest.assets) {
      this.entriesById.set(entry.id, entry);
      const list = this.entriesByEvent.get(entry.event) ?? [];
      list.push(entry);
      this.entriesByEvent.set(entry.event, list);
    }
  }

  public async loadManifest(url = '/audio/audio-manifest.json'): Promise<AudioManifest | null> {
    if (this.manifest) return this.manifest;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = (await res.json()) as AudioManifest;
      this.loadManifestObject(data);
      return data;
    } catch {
      return null;
    }
  }

  public getManifest(): AudioManifest | null {
    return this.manifest;
  }

  public isUnlocked(): boolean {
    return this.unlocked;
  }

  public isSafetyPaused(): boolean {
    return this.safetyPaused;
  }

  public getActiveAnnouncerQueueLength(): number {
    return this.announcerQueue.length + (this.announcerBusy ? 1 : 0);
  }

  /**
   * Must be invoked inside a user gesture handler (click/pointerdown/keydown).
   */
  public async unlockFromUserGesture(): Promise<boolean> {
    if (!this.manifest) {
      void this.loadManifest();
    }

    if (typeof window === 'undefined') {
      return false;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

    if (!AudioCtx) {
      this.unlocked = true;
      useAudioCueStore.getState().setUnlocked(true);
      return true;
    }

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.buildMixGraph(this.ctx);
    }

    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // Ignore resume rejection if invoked outside strict gesture
      }
    }

    this.unlocked = true;
    this.applyBusVolumes();
    useAudioCueStore.getState().setUnlocked(true);
    return true;
  }

  private buildMixGraph(ctx: AudioContext): void {
    const master = ctx.createGain();
    const monoMixer = ctx.createGain();
    monoMixer.channelCountMode = this.settings.audioMonoOutput ? 'explicit' : 'max';
    monoMixer.channelCount = this.settings.audioMonoOutput ? 1 : 2;
    monoMixer.channelInterpretation = 'speakers';

    monoMixer.connect(master);
    if (typeof ctx.createDynamicsCompressor === 'function') {
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -8;
      limiter.knee.value = 6;
      limiter.ratio.value = 10;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.09;
      master.connect(limiter);
      limiter.connect(ctx.destination);
    } else {
      master.connect(ctx.destination);
    }

    this.monoMixer = monoMixer;
    this.busGains.set('master', master);

    for (const bus of AUDIO_BUSES) {
      if (bus === 'master') continue;
      const g = ctx.createGain();
      g.connect(monoMixer);
      this.busGains.set(bus, g);
    }

    this.applyBusVolumes();
  }

  public applySettings(next: PlayerSettings): void {
    this.settings = { ...next };

    if (this.monoMixer) {
      this.monoMixer.channelCountMode = next.audioMonoOutput ? 'explicit' : 'max';
      this.monoMixer.channelCount = next.audioMonoOutput ? 1 : 2;
    }

    if (next.audioReducedStimulation) {
      for (const [key, loop] of this.activeLoops.entries()) {
        if (loop.intense || INTENSE_LOOP_EVENTS.has(loop.event)) {
          loop.stop();
          this.activeLoops.delete(key);
        }
      }
    }

    if (!next.audioLowHealthPulseEnabled) {
      this.stopLoop('player.low_health');
    }

    if (!next.voiceChatPushToTalkEnabled && this.pttStream) {
      this.releasePushToTalkMic();
    }

    this.applyBusVolumes();
  }

  public getEffectiveBusGain(bus: AudioBusId): number {
    if (this.settings.audioMuted) return 0;

    const stimScale = this.settings.audioReducedStimulation ? 0.72 : 1.0;

    if (bus === 'master') {
      return this.settings.audioMasterVolume;
    }
    if (this.safetyPaused) {
      if (bus === 'player_feedback' || bus === 'announcer_voice') {
        return bus === 'announcer_voice'
          ? this.settings.audioAnnouncerVolume
          : Math.max(0.8, this.settings.audioSfxVolume);
      }
      if (bus === 'ui_sfx') return this.settings.audioUiVolume * 0.5;
      return 0.04; // Immediately silence/lower music, weapons, world, ambience during Safety Pause
    }

    switch (bus) {
      case 'music':
        return this.settings.audioMusicVolume * (this.settings.audioReducedStimulation ? 0.45 : 1);
      case 'weapon_sfx':
        return this.settings.audioSfxVolume * stimScale;
      case 'world_sfx':
        return this.settings.audioSfxVolume * stimScale;
      case 'player_feedback':
        return Math.min(1, this.settings.audioSfxVolume * 1.05);
      case 'ui_sfx':
        return this.settings.audioUiVolume;
      case 'announcer_voice':
        return this.settings.audioAnnouncerVolume;
      case 'voice_chat':
        return this.settings.voiceChatPushToTalkEnabled ? this.settings.audioVoiceChatVolume : 0;
      case 'ambient_safety':
        return this.settings.audioReducedStimulation
          ? 0
          : Math.min(0.28, this.settings.audioMusicVolume * 0.5);
    }
  }

  private applyBusVolumes(duckLevel: 'none' | 'normal' | 'safety' = 'none'): void {
    const now = this.ctx?.currentTime ?? 0;
    for (const bus of AUDIO_BUSES) {
      const node = this.busGains.get(bus);
      if (!node) continue;
      let target = this.getEffectiveBusGain(bus);
      if (duckLevel === 'normal') {
        if (bus === 'music') target *= 0.28;
        if (bus === 'ambient_safety') target *= 0.15;
      } else if (duckLevel === 'safety') {
        if (bus === 'music' || bus === 'ambient_safety') target = 0;
        if (bus === 'weapon_sfx' || bus === 'world_sfx') target *= 0.15;
      }
      if (this.ctx) {
        node.gain.setTargetAtTime(target, now, 0.04);
      } else {
        node.gain.value = target;
      }
    }
  }

  private triggerDucking(priority: number, durationMs: number): void {
    if (priority > 3) return;
    const mode = priority === 1 ? 'safety' : 'normal';
    this.applyBusVolumes(mode);
    if (this.duckReleaseTimer) {
      clearTimeout(this.duckReleaseTimer);
    }
    this.duckReleaseTimer = setTimeout(() => {
      this.applyBusVolumes('none');
      this.duckReleaseTimer = null;
    }, Math.max(350, durationMs + 150));
  }

  /**
   * Safety Pause immediately stops intense/ambient loops, ducks non-essential buses,
   * plays the safety alert, and emits high-visibility subtitles.
   */
  public setSafetyPause(paused: boolean): void {
    this.safetyPaused = paused;
    useAudioCueStore.getState().setSafetyPaused(paused);

    if (paused) {
      for (const [key, loop] of this.activeLoops.entries()) {
        if (loop.bus === 'music' || loop.bus === 'ambient_safety' || loop.bus === 'weapon_sfx') {
          loop.stop();
          this.activeLoops.delete(key);
        }
      }
      this.announcerQueue = [];
      this.applyBusVolumes('safety');
      void this.playEvent('system.safety_pause', { bypassThrottle: true });
      void this.playEvent('vo.safety_pause', { bypassThrottle: true });
    } else {
      this.applyBusVolumes('none');
    }
  }

  /**
   * Optional Push-to-Talk microphone request.
   * Refuses microphone access unless player explicitly opted into PTT in Settings.
   */
  public async requestPushToTalkMic(): Promise<MediaStream | null> {
    if (!this.settings.voiceChatPushToTalkEnabled) {
      return null;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return null;
    }
    if (!this.pttStream) {
      this.pttStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: false,
      });
    }
    return this.pttStream;
  }

  public releasePushToTalkMic(): void {
    if (this.pttStream) {
      for (const track of this.pttStream.getTracks()) {
        track.stop();
      }
      this.pttStream = null;
    }
  }

  public hasActiveMicStream(): boolean {
    return this.pttStream !== null;
  }

  private resolveEventKey(event: string, weaponId?: WeaponId): string {
    if (weaponId) {
      const mapped = WEAPON_EVENT_MAP[weaponId]?.[event];
      if (mapped) return mapped;
    }
    return event;
  }

  private pickVariation(eventKey: string, list: AudioManifestEntry[]): AudioManifestEntry {
    if (list.length <= 1) return list[0]!;
    const prev = this.lastVariationIndex.get(eventKey) ?? -1;
    let next = Math.floor(Math.random() * list.length);
    if (next === prev) {
      next = (next + 1) % list.length;
    }
    this.lastVariationIndex.set(eventKey, next);
    return list[next]!;
  }

  private triggerHaptic(priority: number, bus: AudioBusId): void {
    if (!this.settings.hapticsEnabled || typeof navigator === 'undefined' || !navigator.vibrate) {
      return;
    }
    try {
      if (priority === 1) {
        navigator.vibrate([40, 40, 60]);
      } else if (bus === 'weapon_sfx') {
        navigator.vibrate(14);
      } else if (priority === 2) {
        navigator.vibrate([22, 24, 22]);
      }
    } catch {
      // Haptics unsupported
    }
  }

  /**
   * Plays an audio event by semantic checklist name (e.g. 'weapon.fire', 'system.safety_pause').
   * Enforces server-confirmation gating, throttling, reduced-stimulation filters,
   * announcer serialization, subtitles, and visual alternatives.
   */
  public playEvent(event: string, options: PlayOptions = {}): PlayResult {
    const resolvedEvent = this.resolveEventKey(event, options.weaponId);

    // 1. Strict server-confirmation gate for combat hits, eliminations, score & team VO
    if (SERVER_CONFIRMED_ONLY_AUDIO_EVENTS.has(resolvedEvent) && !options.serverConfirmed) {
      return {
        played: false,
        event: resolvedEvent,
        reason: 'requires_server_confirmation',
      };
    }

    // 2. Respect low-health pulse opt-out setting
    if (resolvedEvent === 'player.low_health' && !this.settings.audioLowHealthPulseEnabled) {
      return {
        played: false,
        event: resolvedEvent,
        reason: 'low_health_disabled',
      };
    }

    // 3. Reduced-stimulation preset filters out intense loops & rapid strobing layers
    if (this.settings.audioReducedStimulation && INTENSE_LOOP_EVENTS.has(resolvedEvent)) {
      return {
        played: false,
        event: resolvedEvent,
        reason: 'reduced_stimulation_filtered',
      };
    }

    const candidates = this.entriesByEvent.get(resolvedEvent);
    const synthSpec = SYNTH_COMBAT_EVENT_MAP[resolvedEvent];
    if ((!candidates || candidates.length === 0) && !synthSpec) {
      return {
        played: false,
        event: resolvedEvent,
        reason: 'manifest_missing',
      };
    }

    const entry: AudioManifestEntry =
      candidates && candidates.length > 0
        ? this.pickVariation(resolvedEvent, candidates)
        : {
            id: `synth_${resolvedEvent.replace(/\./g, '_')}`,
            event: resolvedEvent,
            fileName: `${resolvedEvent}.synth`,
            masterFile: 'procedural-dsp',
            webFile: 'procedural-dsp',
            format: { master: 'WebAudio 48kHz DSP', web: 'WebAudio Realtime DSP' },
            durationMs: synthSpec!.durationMs,
            loop: false,
            bus: synthSpec!.bus,
            priority: synthSpec!.priority,
            volume: 0.92,
            subtitle: synthSpec!.subtitle ?? null,
            layers: [],
            sourceOwnership: 'Original ShootAR procedural Web Audio DSP synthesis.',
          };

    // 4. Cooldown throttling to prevent clutter / audio overload
    const now = Date.now();
    const baseCooldown = EVENT_MIN_INTERVAL_MS[resolvedEvent] ?? (entry.bus === 'ui_sfx' ? 40 : 0);
    const effectiveCooldown = this.settings.audioReducedStimulation
      ? Math.max(baseCooldown * 2, entry.bus === 'weapon_sfx' ? 160 : baseCooldown)
      : baseCooldown;

    if (!options.bypassThrottle && effectiveCooldown > 0) {
      const prevAt = this.lastPlayedAt.get(resolvedEvent) ?? 0;
      if (now - prevAt < effectiveCooldown) {
        return {
          played: false,
          assetId: entry.id,
          event: resolvedEvent,
          reason: 'throttled',
        };
      }
    }
    this.lastPlayedAt.set(resolvedEvent, now);

    // 5. Always emit subtitle / visual cue for critical or subtitled events (even if muted!)
    const subtitleText = options.subtitleOverride ?? entry.subtitle ?? null;
    if (subtitleText && (this.settings.audioSubtitlesEnabled || entry.priority <= 2)) {
      useAudioCueStore.getState().pushCue(
        {
          event: resolvedEvent,
          text: subtitleText,
          priority: entry.priority,
          bus: entry.bus,
        },
        Math.max(2400, entry.durationMs + 1600),
      );
    }

    this.triggerHaptic(entry.priority, entry.bus);

    if (this.settings.audioMuted) {
      return {
        played: false,
        assetId: entry.id,
        event: resolvedEvent,
        subtitle: subtitleText,
        reason: 'muted',
      };
    }

    // 6. Announcer serialization queue (never overlap announcer voice lines)
    if (entry.bus === 'announcer_voice') {
      if (entry.priority === 1) {
        // Preempt lower-priority queued lines for Safety Pause / Boundary Warning
        this.announcerQueue = this.announcerQueue.filter((item) => item.entry.priority === 1);
      } else if (this.announcerQueue.length >= 2) {
        // Avoid audio overload by capping non-critical announcer backlog
        this.announcerQueue.shift();
      }
      this.announcerQueue.push({ entry, options });
      void this.drainAnnouncerQueue();
      return {
        played: true,
        assetId: entry.id,
        event: resolvedEvent,
        subtitle: subtitleText,
      };
    }

    // 7. Polyphony cap per bus
    const activeCount = this.activeVoicesByBus.get(entry.bus) ?? 0;
    const cap = BUS_VOICE_CAPS[entry.bus] ?? 4;
    if (activeCount >= cap && entry.priority > 2) {
      return {
        played: false,
        assetId: entry.id,
        event: resolvedEvent,
        subtitle: subtitleText,
        reason: 'voice_capped',
      };
    }

    if (!this.unlocked) {
      return {
        played: false,
        assetId: entry.id,
        event: resolvedEvent,
        subtitle: subtitleText,
        reason: 'awaiting_user_gesture',
      };
    }

    void this.dispatchEntry(entry, options);
    return {
      played: true,
      assetId: entry.id,
      event: resolvedEvent,
      subtitle: subtitleText,
    };
  }

  /**
   * Data-driven non-repeating fire variation picker reading WEAPONS[weaponId].fireSfx (fire_01..fire_04).
   */
  public pickWeaponFireUrl(weaponId: WeaponId): string {
    const list = WEAPONS[weaponId].fireSfx;
    if (list.length <= 1) return list[0]!;
    const key = `fire_url:${weaponId}`;
    const prev = this.lastVariationIndex.get(key) ?? -1;
    let next = Math.floor(Math.random() * list.length);
    if (next === prev) next = (next + 1) % list.length;
    this.lastVariationIndex.set(key, next);
    return list[next]!;
  }

  private resolveWeaponAssetUrl(event: string, _weaponId?: WeaponId): string | null {
    // Route ALL firearm ballistic shots, reloads, & drone/human impact acoustics directly through
    // the calibrated multi-layer CombatSoundSynth so Shot #1 and Shot #100 sound identical, punchy,
    // realistic, and strictly matched to caliber & reload phase (never overridden by stale sci-fi MP3s!).
    if (
      event.startsWith('weapon.') ||
      event.startsWith('combat.') ||
      event.startsWith('impact.') ||
      event === 'projectile.pass'
    ) {
      return null;
    }
    return null;
  }

  private warmUrlBuffer(url: string): void {
    if (!this.ctx || this.urlBufferCache.has(url) || this.urlBufferLoading.has(url)) return;
    this.urlBufferLoading.add(url);
    void fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((arr) => (arr && this.ctx ? this.ctx.decodeAudioData(arr) : null))
      .then((decoded) => {
        if (decoded) this.urlBufferCache.set(url, decoded);
      })
      .catch(() => {})
      .finally(() => {
        this.urlBufferLoading.delete(url);
      });
  }

  public preloadWeaponAudio(weaponId: WeaponId): void {
    const spec = WEAPONS[weaponId];
    if (!spec) return;
    for (const u of spec.fireSfx) this.warmUrlBuffer(u);
    this.warmUrlBuffer(spec.fireTailSfx);
    this.warmUrlBuffer(spec.reloadSfx.start);
    this.warmUrlBuffer(spec.reloadSfx.action);
    this.warmUrlBuffer(spec.reloadSfx.complete);
    this.warmUrlBuffer(spec.emptySfx);
    this.warmUrlBuffer(spec.switchSfx);
  }

  public playLocalWeaponFire(weaponId: WeaponId): PlayResult {
    const spec = WEAPONS[weaponId];
    const res = this.playEvent('weapon.fire', { weaponId, serverConfirmed: false });
    if (res.played) {
      // Layer short outdoor tail + supersonic projectile pass-by for sniper / marksman rounds
      if (spec.scopeMode === 'sniper_hold_release' || spec.category === 'marksman') {
        setTimeout(() => {
          this.playEvent('projectile.pass', {
            volumeScale: 0.55,
            pan: (Math.random() - 0.5) * 0.4,
          });
        }, 65);
      }
      if (spec.category === 'sniper' || spec.category === 'heavy' || spec.category === 'shotgun') {
        this.playEvent('weapon.fire_tail', { weaponId, volumeScale: 0.45, bypassThrottle: true });
      }
    }
    return res;
  }

  /**
   * Network-synchronized remote player firing audio (distance-attenuated + stereo-panned).
   * Called when authoritative server `lastCombatEvent` reports another player firing.
   */
  public playRemoteWeaponFire(weaponId: WeaponId, distanceMeters: number, pan = 0): PlayResult {
    const safeDist = Math.max(0, distanceMeters);
    const attenuation = Math.max(0.14, Math.min(0.88, 1 / (1 + safeDist / 14)));
    const clampedPan = Math.max(-1, Math.min(1, pan));
    const res = this.playEvent('weapon.fire', {
      weaponId,
      volumeScale: attenuation,
      pan: clampedPan,
      distanceMeters: safeDist,
      bypassThrottle: true,
    });
    if (res.played) {
      this.playEvent('weapon.fire_tail', {
        weaponId,
        volumeScale: attenuation * 0.55,
        pan: clampedPan,
        distanceMeters: safeDist,
        bypassThrottle: true,
      });
      if (safeDist <= 24) {
        setTimeout(() => {
          this.playEvent('projectile.pass', {
            volumeScale: attenuation * 0.72,
            pan: clampedPan,
            distanceMeters: safeDist,
            bypassThrottle: true,
          });
        }, 45);
      }
    }
    return res;
  }

  public playCombatSynth(
    kind: CombatSynthKind,
    opts: { bus?: AudioBusId; volumeScale?: number; pan?: number } = {},
  ): boolean {
    if (this.settings.audioMuted || !this.unlocked || !this.ctx) return false;
    const bus = opts.bus ?? 'weapon_sfx';
    const busNode = this.busGains.get(bus) ?? this.busGains.get('master');
    if (!busNode) return false;
    this.synth.play(this.ctx, busNode, {
      kind,
      gain: opts.volumeScale ?? 1,
      pan: opts.pan ?? 0,
      reducedStimulation: this.settings.audioReducedStimulation,
    });
    return true;
  }

  public playServerConfirmed(event: string, options: Omit<PlayOptions, 'serverConfirmed'> = {}): PlayResult {
    return this.playEvent(event, { ...options, serverConfirmed: true });
  }

  /**
   * Plays the unmistakable Sniper Headshot crunch + brief spoken "Headshot" announcement.
   */
  public playHeadshotAnnouncement(): PlayResult {
    const res = this.playServerConfirmed('combat.headshot', { bypassThrottle: true });
    if (
      res.played &&
      !this.settings.audioMuted &&
      this.settings.audioAnnouncerVolume > 0.05 &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof SpeechSynthesisUtterance === 'function'
    ) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance('Headshot');
        utter.rate = 1.12;
        utter.pitch = 0.92;
        utter.volume = Math.min(1, this.settings.audioMasterVolume * this.settings.audioAnnouncerVolume);
        window.speechSynthesis.speak(utter);
      } catch {
        // Ignore speechSynthesis errors on unsupported browsers
      }
    }
    return res;
  }

  public setMusicState(
    state: 'none' | 'lobby' | 'calibration' | 'match_active' | 'contested' | 'overtime',
  ): void {
    this.stopLoop('music.primary');
    this.stopLoop('music.layer');
    useAudioCueStore.getState().setActiveMusicState(state === 'none' ? null : state);

    if (state === 'none' || this.safetyPaused || !this.unlocked) return;

    if (state === 'lobby') {
      void this.startLoop('music.primary', 'music.lobby', false);
    } else if (state === 'calibration') {
      void this.startLoop('music.primary', 'music.calibration', false);
    } else if (state === 'match_active') {
      void this.startLoop('music.primary', 'music.match_active', false);
      if (!this.settings.audioReducedStimulation) {
        void this.startLoop('ambient.bed', 'ambient.match_bed', false);
      }
    } else if (state === 'contested') {
      void this.startLoop('music.primary', 'music.match_active', false);
      if (!this.settings.audioReducedStimulation) {
        void this.startLoop('music.layer', 'music.contested_layer', true);
      }
    } else if (state === 'overtime') {
      void this.startLoop('music.primary', 'music.match_active', false);
      if (!this.settings.audioReducedStimulation) {
        void this.startLoop('music.layer', 'music.overtime_layer', true);
      }
    }
  }

  public async startLoop(slotKey: string, event: string, intense = false): Promise<void> {
    this.stopLoop(slotKey);
    if (this.settings.audioReducedStimulation && (intense || INTENSE_LOOP_EVENTS.has(event))) {
      return;
    }
    const candidates = this.entriesByEvent.get(event);
    const entry = candidates?.[0];
    if (!entry || !this.ctx || !this.unlocked) return;

    const buffer = await this.fetchBuffer(entry);
    if (!buffer || !this.ctx) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const gain = this.ctx.createGain();
    gain.gain.value = entry.volume;
    const busNode = this.busGains.get(entry.bus) ?? this.busGains.get('master');
    if (!busNode) return;

    src.connect(gain);
    gain.connect(busNode);
    src.start();

    this.activeLoops.set(slotKey, {
      bus: entry.bus,
      event,
      intense,
      stop: () => {
        try {
          src.stop();
          src.disconnect();
          gain.disconnect();
        } catch {
          // Already stopped
        }
      },
    });
  }

  public stopLoop(slotKey: string): void {
    const existing = this.activeLoops.get(slotKey);
    if (existing) {
      existing.stop();
      this.activeLoops.delete(slotKey);
    }
  }

  private async drainAnnouncerQueue(): Promise<void> {
    if (this.announcerBusy) return;
    this.announcerBusy = true;

    while (this.announcerQueue.length > 0) {
      const next = this.announcerQueue.shift()!;
      if (this.unlocked && !this.settings.audioMuted) {
        await this.dispatchEntry(next.entry, next.options);
      }
      await new Promise((r) => setTimeout(r, Math.min(next.entry.durationMs + 140, 2600)));
    }

    this.announcerBusy = false;
  }

  private async fetchBuffer(entry: AudioManifestEntry): Promise<AudioBuffer | null> {
    const cached = this.bufferCache.get(entry.id);
    if (cached) return cached;
    if (!this.ctx) return null;

    try {
      const res = await fetch(entry.webFile);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const decoded = await this.ctx.decodeAudioData(arr);
      this.bufferCache.set(entry.id, decoded);
      return decoded;
    } catch {
      return null;
    }
  }

  private async dispatchEntry(entry: AudioManifestEntry, options: PlayOptions): Promise<void> {
    this.triggerDucking(entry.priority, entry.durationMs);

    if (!this.ctx) return;

    const busNode = this.busGains.get(entry.bus) ?? this.busGains.get('master');
    if (!busNode) return;

    const currentVoices = this.activeVoicesByBus.get(entry.bus) ?? 0;
    this.activeVoicesByBus.set(entry.bus, currentVoices + 1);

    const releaseVoice = () => {
      const cur = this.activeVoicesByBus.get(entry.bus) ?? 1;
      this.activeVoicesByBus.set(entry.bus, Math.max(0, cur - 1));
    };

    // Data-driven studio MP3 buffer playback (if decoded & ready) with zero-latency
    // real-time CombatSoundSynth fallback so firing NEVER waits on network fetches!
    const synthSpec = SYNTH_COMBAT_EVENT_MAP[entry.event];
    const assetUrl = this.resolveWeaponAssetUrl(entry.event, options.weaponId);
    if (assetUrl) {
      const cachedMp3 = this.urlBufferCache.get(assetUrl);
      if (cachedMp3) {
        const src = this.ctx.createBufferSource();
        src.buffer = cachedMp3;
        if (
          !this.settings.audioReducedStimulation &&
          (entry.bus === 'weapon_sfx' || entry.bus === 'world_sfx')
        ) {
          src.detune.value = (Math.random() - 0.5) * 55; // subtle ±27.5 cents pitch variation
        }

        let node: AudioNode = src;
        if ((options.distanceMeters ?? 0) > 3) {
          const lpf = this.ctx.createBiquadFilter();
          lpf.type = 'lowpass';
          lpf.frequency.value = Math.max(850, 9600 / (1 + (options.distanceMeters ?? 0) / 11));
          node.connect(lpf);
          node = lpf;
        }
        const gain = this.ctx.createGain();
        gain.gain.value = entry.volume * (options.volumeScale ?? 1);
        node.connect(gain);
        node = gain;

        if (typeof this.ctx.createStereoPanner === 'function' && Math.abs(options.pan ?? 0) > 0.01) {
          const panner = this.ctx.createStereoPanner();
          panner.pan.value = Math.max(-1, Math.min(1, options.pan ?? 0));
          node.connect(panner);
          panner.connect(busNode);
        } else {
          node.connect(busNode);
        }

        src.onended = () => {
          releaseVoice();
          src.disconnect();
          gain.disconnect();
        };
        src.start();
        return;
      }
      // Warm asynchronously for the very next shot without blocking this shot
      this.warmUrlBuffer(assetUrl);
    }

    if (synthSpec) {
      const profileOverride =
        entry.event.startsWith('weapon.fire') &&
        !entry.event.startsWith('weapon.fire_tail') &&
        options.weaponId &&
        WEAPONS[options.weaponId]
          ? AUDIO_PROFILE_TO_SYNTH[WEAPONS[options.weaponId].audioProfile]
          : null;
      this.synth.play(this.ctx, busNode, {
        kind: profileOverride?.kind ?? synthSpec.kind,
        weaponId: options.weaponId,
        gain: entry.volume * (options.volumeScale ?? 1),
        pan: options.pan ?? 0,
        distanceMeters: options.distanceMeters ?? 0,
        reducedStimulation: this.settings.audioReducedStimulation,
      });
      setTimeout(releaseVoice, Math.max(85, profileOverride?.durationMs ?? synthSpec.durationMs));
      return;
    }

    const buffer = await this.fetchBuffer(entry);
    if (!buffer || !this.ctx) {
      this.playFallbackTone(entry, busNode);
      setTimeout(releaseVoice, Math.max(120, entry.durationMs));
      return;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = entry.loop;

    // Light pitch randomization for repeated non-VO SFX (disabled in reduced stimulation)
    if (
      !this.settings.audioReducedStimulation &&
      (entry.bus === 'weapon_sfx' || entry.bus === 'world_sfx' || entry.bus === 'ui_sfx')
    ) {
      src.detune.value = (Math.random() - 0.5) * 60; // ±30 cents
    }

    const gain = this.ctx.createGain();
    gain.gain.value = entry.volume * (options.volumeScale ?? 1);
    src.connect(gain);
    gain.connect(busNode);

    src.onended = () => {
      releaseVoice();
      src.disconnect();
      gain.disconnect();
    };
    src.start();
  }

  private playFallbackTone(entry: AudioManifestEntry, busNode: GainNode): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = entry.priority === 1 ? 'triangle' : 'sine';
    const baseFreq = entry.priority === 1 ? 740 : entry.bus === 'weapon_sfx' ? 980 : 620;
    osc.frequency.setValueAtTime(baseFreq, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.5, this.ctx.currentTime + 0.12);
    g.gain.setValueAtTime(0.18 * entry.volume, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.14);
    osc.connect(g);
    g.connect(busNode);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.15);
  }
}

export const audioManager = new WildlandsAudioManager();
