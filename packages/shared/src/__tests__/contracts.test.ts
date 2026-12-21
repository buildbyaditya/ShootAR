import { describe, expect, it } from 'vitest';
import {
  COMBAT_RULES,
  CreateRoomRequestSchema,
  CreateSessionRequestSchema,
  DEFAULT_PLAYER_SETTINGS,
  PlayerSettingsSchema,
  WEAPONS,
  CoverVolumeSchema,
  ClientIntentSchemas,
} from '../index.js';

describe('@wve/shared contracts', () => {
  it('enforces core combat and privacy invariants', () => {
    expect(COMBAT_RULES.BASE_HP).toBe(200);
    expect(COMBAT_RULES.STARTING_SHIELD).toBe(0);
    expect(COMBAT_RULES.MAX_SHIELD).toBe(50);
    expect(COMBAT_RULES.ALLOW_HEAD_TARGETING).toBe(true);
    expect(COMBAT_RULES.HIT_REGION).toBe('body_and_head');
    expect(COMBAT_RULES.BASE_KILL_POINTS).toBe(100);
    expect(COMBAT_RULES.HEADSHOT_BONUS_MULTIPLIER).toBe(1.3);
    expect(COMBAT_RULES.RESPAWN_DELAY_MS).toBe(5000);
    expect(COMBAT_RULES.SPAWN_PROTECTION_MS).toBe(3000);
    expect(COMBAT_RULES.PICKUP_HOLD_MS).toBe(700);
  });

  it('defines all five fictional pulse weapons with exact MVP parameters', () => {
    expect(WEAPONS.pulse_carbine).toMatchObject({
      damagePerHit: 22,
      magazineCells: 30,
      rechargeReloadMs: 2200,
    });
    expect(WEAPONS.arc_smg).toMatchObject({
      damagePerHit: 15,
      magazineCells: 36,
      rechargeReloadMs: 2000,
    });
    expect(WEAPONS.ranger_dmr).toMatchObject({
      damagePerHit: 55,
      magazineCells: 10,
      rechargeReloadMs: 2500,
    });
    expect(WEAPONS.scatter_pulse).toMatchObject({
      damagePerHit: 60,
      magazineCells: 8,
      rechargeReloadMs: 2800,
    });
    expect(WEAPONS.sidearm).toMatchObject({
      damagePerHit: 26,
      magazineCells: 12,
      rechargeReloadMs: 1600,
    });
  });

  it('rejects session creation if safety briefing is not accepted', () => {
    const res = CreateSessionRequestSchema.safeParse({
      displayName: 'NovaWolf',
      avatarId: 'wolf-crest',
      safetyBriefingAccepted: false,
    });
    expect(res.success).toBe(false);
  });

  it('enforces room passcode requirement and mode team size constraints', () => {
    const missingPasscode = CreateRoomRequestSchema.safeParse({
      roomName: 'Backyard Arena',
      mode: 'duel_1v1',
      teamSize: 1,
      requirePasscode: true,
      hostConfirmedSafeVenue: true,
    });
    expect(missingPasscode.success).toBe(false);

    const invalidDuelSize = CreateRoomRequestSchema.safeParse({
      roomName: 'Backyard Arena',
      mode: 'duel_1v1',
      teamSize: 3,
      hostConfirmedSafeVenue: true,
    });
    expect(invalidDuelSize.success).toBe(false);

    const validSquad = CreateRoomRequestSchema.safeParse({
      roomName: 'Wildlands Park Squad',
      mode: 'squad_clash',
      teamSize: 3,
      matchDurationSec: 480,
      scoreLimit: 25,
      coverMode: 'manual_anchors',
      requirePasscode: true,
      passcode: 'WOLF99',
      hostConfirmedSafeVenue: true,
    });
    expect(validSquad.success).toBe(true);
  });

  it('requires safetyApproved=true on all CoverVolume definitions', () => {
    const badCover = CoverVolumeSchema.safeParse({
      id: 'cov-1',
      type: 'box',
      position: { x: 1, y: 0, z: 2 },
      rotation: { x: 0, y: 0, z: 0 },
      dimensions: { width: 2, height: 1.5, depth: 1 },
      safetyApproved: false,
    });
    expect(badCover.success).toBe(false);
  });

  it('validates default accessibility settings and fireIntent schema', () => {
    expect(PlayerSettingsSchema.parse(DEFAULT_PLAYER_SETTINGS).aimAssistStrength).toBe(0);

    const fire = ClientIntentSchemas.fireIntent.safeParse({
      seq: 1,
      clientTs: Date.now(),
      weaponId: 'pulse_carbine',
      origin: { x: 0, y: 1.5, z: 0 },
      direction: { x: 0, y: 0, z: -1 },
    });
    expect(fire.success).toBe(true);
  });
});
