import { z } from 'zod';

export const AUDIO_BUSES = [
  'master',
  'music',
  'weapon_sfx',
  'world_sfx',
  'ui_sfx',
  'announcer_voice',
  'player_feedback',
  'voice_chat',
  'ambient_safety',
] as const;

export type AudioBusId = (typeof AUDIO_BUSES)[number];

export const AUDIO_CHECKLIST_EVENTS = [
  'weapon.fire',
  'weapon.empty',
  'weapon.reload_start',
  'weapon.reload_eject',
  'weapon.reload_insert',
  'weapon.reload_charge',
  'weapon.reload_complete',
  'weapon.swap',
  'weapon.pickup',
  'ability.proximity_pulse',
  'ability.proximity_pulse_hit',
  'heal.start',
  'heal.loop',
  'heal.complete',
  'heal.interrupted',
  'shield.restore',
  'shield.hit',
  'shield.break',
  'player.damage',
  'player.low_health',
  'player.eliminated',
  'player.respawn',
  'loot.spawn',
  'loot.pickup',
  'loot.denied',
  'loot.rare_found',
  'objective.discovered',
  'objective.contested',
  'objective.secured',
  'objective.completed',
  'checkpoint.entered',
  'checkpoint.captured',
  'match.countdown',
  'match.overtime',
  'match.sudden_death',
  'match.victory',
  'match.defeat',
  'ui.click',
  'ui.room_join',
  'ui.ready',
  'ui.error',
  'system.calibration_success',
  'system.calibration_failed',
  'system.tracking_lost',
  'system.tracking_restored',
  'system.reconnecting',
  'system.connection_restored',
  'system.safety_pause',
  'system.boundary_warning',
] as const;

export type AudioChecklistEvent = (typeof AUDIO_CHECKLIST_EVENTS)[number];

/**
 * Events that MUST only trigger after authoritative server confirmation
 * (never speculatively on local client prediction).
 */
export const SERVER_CONFIRMED_ONLY_AUDIO_EVENTS: ReadonlySet<string> = new Set([
  'combat.hit_player',
  'combat.critical_hit',
  'shield.hit',
  'shield.break',
  'weapon.hit_confirm.ranger_dmr',
  'weapon.hit_confirm.scatter_pulse',
  'ability.proximity_pulse_hit',
  'player.eliminated',
  'player.respawn',
  'objective.secured',
  'objective.completed',
  'checkpoint.captured',
  'checkpoint.captured.wolves',
  'checkpoint.captured.eagles',
  'match.overtime',
  'match.sudden_death',
  'match.victory',
  'match.defeat',
  'match.draw',
  'vo.wolves_lead',
  'vo.eagles_lead',
  'vo.teams_tied',
  'vo.wolves_win',
  'vo.eagles_win',
  'vo.opponent_deactivated',
  'vo.team_elim_confirmed',
  'vo.assist_confirmed',
]);

export const AudioManifestEntrySchema = z.object({
  id: z.string(),
  event: z.string(),
  fileName: z.string(),
  masterFile: z.string(),
  webFile: z.string(),
  format: z.object({
    master: z.string(),
    web: z.string(),
  }),
  durationMs: z.number().nonnegative(),
  loop: z.boolean(),
  bus: z.enum(AUDIO_BUSES),
  priority: z.number().int().min(1).max(6),
  volume: z.number().min(0).max(1),
  subtitle: z.string().nullable().optional(),
  layers: z.array(z.string()).default([]),
  sourceOwnership: z.string(),
});

export const AudioManifestSchema = z.object({
  version: z.string(),
  project: z.string(),
  sampleRateHz: z.literal(48000),
  masterBitDepth: z.literal(24),
  assetCount: z.number().int().positive(),
  ownershipPolicy: z.string(),
  assets: z.array(AudioManifestEntrySchema),
});

export type AudioManifestEntry = z.infer<typeof AudioManifestEntrySchema>;
export type AudioManifest = z.infer<typeof AudioManifestSchema>;
