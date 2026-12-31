import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  AUDIO_CHECKLIST_EVENTS,
  AudioManifestSchema,
  DEFAULT_PLAYER_SETTINGS,
  type AudioManifest,
} from '@wve/shared';
import { WildlandsAudioManager } from '../audio/AudioManager';
import { useAudioCueStore } from '../store/useAudioCueStore';

const manifestPath = resolve(import.meta.dirname, '../../public/audio/audio-manifest.json');
const manifest: AudioManifest = AudioManifestSchema.parse(
  JSON.parse(readFileSync(manifestPath, 'utf8')),
);

describe('Sci-Fi Sport Audio System Acceptance Tests', () => {
  beforeEach(() => {
    useAudioCueStore.getState().clearCues();
  });

  it('validates 48kHz/24-bit manifest covers all 49 checklist events, 5 weapon families, and neutral non-violent language', () => {
    expect(manifest.sampleRateHz).toBe(48000);
    expect(manifest.masterBitDepth).toBe(24);
    expect(manifest.assetCount).toBeGreaterThanOrEqual(150);

    const events = new Set(manifest.assets.map((a) => a.event));
    for (const reqEvent of AUDIO_CHECKLIST_EVENTS) {
      expect(events.has(reqEvent), `Missing audio checklist event: ${reqEvent}`).toBe(true);
    }

    // Distinct randomized variations for Pulse Carbine & Arc SMG
    const pulseVariants = manifest.assets.filter((a) =>
      a.id.startsWith('sfx_weapon_pulsecarbine_fire_0'),
    );
    expect(pulseVariants.length).toBeGreaterThanOrEqual(4);

    const arcVariants = manifest.assets.filter((a) => a.id.startsWith('sfx_weapon_arcsmg_fire_0'));
    expect(arcVariants.length).toBeGreaterThanOrEqual(4);

    // Every weapon family has unique firing audio files
    const dmr = manifest.assets.filter((a) => a.id.startsWith('sfx_weapon_rangerdmr_fire_'));
    const scatter = manifest.assets.filter((a) => a.id.startsWith('sfx_weapon_scatterpulse_fire_'));
    const sidearm = manifest.assets.filter((a) => a.id.startsWith('sfx_weapon_sidearm_fire_'));
    expect(dmr.length).toBeGreaterThanOrEqual(3);
    expect(scatter.length).toBeGreaterThanOrEqual(3);
    expect(sidearm.length).toBeGreaterThanOrEqual(3);

    // Non-violent announcer language verification
    const voAssets = manifest.assets.filter((a) => a.bus === 'announcer_voice');
    expect(voAssets.length).toBeGreaterThanOrEqual(25);
    for (const vo of voAssets) {
      const text = (vo.subtitle ?? '').toLowerCase();
      expect(text).not.toContain('kill confirmed');
      expect(text).not.toContain('headshot');
      expect(text).not.toContain('blood');
    }
  });

  it('never plays hit confirmation, elimination, or score VO before server confirmation, while playing local firing immediately', async () => {
    const mgr = new WildlandsAudioManager(manifest);
    await mgr.unlockFromUserGesture();

    // Local weapon fire plays immediately
    const localShot = mgr.playLocalWeaponFire('pulse_carbine');
    expect(localShot.played).toBe(true);
    expect(localShot.assetId).toMatch(/^sfx_weapon_pulsecarbine_fire_0[1-4]$/);

    // Speculative unconfirmed hit/elimination/VO MUST be blocked
    expect(mgr.playEvent('weapon.hit_confirm.ranger_dmr').reason).toBe(
      'requires_server_confirmation',
    );
    expect(mgr.playEvent('player.eliminated').reason).toBe('requires_server_confirmation');
    expect(mgr.playEvent('vo.wolves_lead').reason).toBe('requires_server_confirmation');

    // Confirmed server events play cleanly
    const confirmedHit = mgr.playServerConfirmed('weapon.hit_confirm.ranger_dmr');
    expect(confirmedHit.played).toBe(true);
    expect(confirmedHit.subtitle).toBe('[Target hit confirmed]');
  });

  it('requires user gesture unlock before audio output while still emitting subtitles for accessibility', () => {
    const mgr = new WildlandsAudioManager(manifest);
    expect(mgr.isUnlocked()).toBe(false);

    const res = mgr.playEvent('system.boundary_warning');
    expect(res.played).toBe(false);
    expect(res.reason).toBe('awaiting_user_gesture');
    expect(useAudioCueStore.getState().cues.some((c) => c.text.includes('boundary'))).toBe(true);
  });

  it('throttles rapid repeated sounds and filters intense loops in Reduced-Stimulation mode', async () => {
    const mgr = new WildlandsAudioManager(manifest);
    await mgr.unlockFromUserGesture();

    const first = mgr.playEvent('ui.click');
    const rapidSecond = mgr.playEvent('ui.click');
    expect(first.played).toBe(true);
    expect(rapidSecond.played).toBe(false);
    expect(rapidSecond.reason).toBe('throttled');

    mgr.applySettings({ ...DEFAULT_PLAYER_SETTINGS, audioReducedStimulation: true });
    expect(mgr.playEvent('player.low_health').reason).toBe('reduced_stimulation_filtered');
    expect(mgr.playEvent('music.contested_layer').reason).toBe('reduced_stimulation_filtered');
    expect(mgr.getEffectiveBusGain('ambient_safety')).toBe(0);
  });

  it('immediately lowers non-essential buses during Safety Pause and emits clear subtitle alert', async () => {
    const mgr = new WildlandsAudioManager(manifest);
    await mgr.unlockFromUserGesture();
    mgr.applySettings({ ...DEFAULT_PLAYER_SETTINGS });

    mgr.setSafetyPause(true);
    expect(mgr.isSafetyPaused()).toBe(true);
    expect(mgr.getEffectiveBusGain('music')).toBeLessThanOrEqual(0.05);
    expect(mgr.getEffectiveBusGain('weapon_sfx')).toBeLessThanOrEqual(0.05);
    expect(mgr.getEffectiveBusGain('ambient_safety')).toBeLessThanOrEqual(0.05);
    expect(mgr.getEffectiveBusGain('player_feedback')).toBeGreaterThanOrEqual(0.8);
    expect(
      useAudioCueStore.getState().cues.some((c) => /SAFETY PAUSE/i.test(c.text)),
    ).toBe(true);
  });

  it('never enables raw microphone capture unless Push-to-Talk voice chat is explicitly enabled', async () => {
    const mgr = new WildlandsAudioManager(manifest);
    mgr.applySettings({ ...DEFAULT_PLAYER_SETTINGS, voiceChatPushToTalkEnabled: false });
    const stream = await mgr.requestPushToTalkMic();
    expect(stream).toBeNull();
    expect(mgr.hasActiveMicStream()).toBe(false);
    expect(mgr.getEffectiveBusGain('voice_chat')).toBe(0);
  });

  it('emits subtitles and visual alerts even when Mute-All is active', async () => {
    const mgr = new WildlandsAudioManager(manifest);
    await mgr.unlockFromUserGesture();
    mgr.applySettings({ ...DEFAULT_PLAYER_SETTINGS, audioMuted: true, audioSubtitlesEnabled: true });

    const res = mgr.playEvent('system.boundary_warning');
    expect(res.played).toBe(false);
    expect(res.reason).toBe('muted');
    expect(useAudioCueStore.getState().cues.length).toBeGreaterThan(0);
  });

  it('never stacks audio notification cues — always retains at most the single latest cue', () => {
    const store = useAudioCueStore.getState();
    store.pushCue({ event: 'e1', text: 'First notice', priority: 3, bus: 'ui_sfx' });
    store.pushCue({ event: 'e2', text: 'Second notice', priority: 3, bus: 'ui_sfx' });
    store.pushCue({ event: 'e3', text: 'Third notice', priority: 2, bus: 'player_feedback' });

    const cues = useAudioCueStore.getState().cues;
    expect(cues).toHaveLength(1);
    expect(cues[0]!.text).toBe('Third notice');
  });
});
