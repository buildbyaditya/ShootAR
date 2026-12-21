import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyArenaIntent,
  COMBAT_RULES,
  createInitialPlayerRuntime,
  generateDeterministicArenaMap,
  getSkinsForWeapon,
  getUnlockedWeaponsForPoints,
  WEAPON_UNLOCK_POINTS,
  type ArenaSessionState,
} from '@wve/shared';
import {
  buildHumanHitboxesFromHead,
  buildPoseHitboxesFromLandmarks,
  hitTestOpenCvTargets,
  mapVideoNormToViewportNorm,
} from '../cv/hitTest';
import type { DetectedHumanTarget } from '../cv/cvTypes';
import { useProgressionStore } from '../store/useProgressionStore';
import { WildlandsAudioManager } from '../audio/AudioManager';
import { onRequestPost as createSession } from '../../functions/api/auth/session';
import { onRequestPost as createRoom } from '../../functions/api/rooms/index';
import { onRequestPost as joinRoom } from '../../functions/api/rooms/[id]/join';
import { onRequestPost as hostAction } from '../../functions/api/rooms/[id]/host-action';
import { onRequestPost as createArenaSession } from '../../functions/api/arenas/session';
import { onRequestPost as sendArenaIntent } from '../../functions/api/arenas/[mapId]/intent';
import { onRequestGet as getLeaderboards } from '../../functions/api/leaderboards';
import type { PagesEnv } from '../../functions/_lib/edge';

function makeKvEnv(): PagesEnv {
  const store = new Map<string, string>();
  return {
    APP_BASE_URL: 'https://shootar.pages.dev',
    SESSION_SECRET: 'opencv-test-session-secret-1234567890',
    INVITE_SIGNING_SECRET: 'opencv-test-invite-secret-1234567890',
    ROOMS_KV: {
      get: async (k) => store.get(k) ?? null,
      put: async (k, v) => {
        store.set(k, v);
      },
      delete: async (k) => {
        store.delete(k);
      },
    },
  };
}

let testIp = 1;
function postJson(url: string, body: unknown, token?: string): Request {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'CF-Connecting-IP': `10.20.0.${(testIp++ % 240) + 1}`,
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return new Request(url, { method: 'POST', headers, body: JSON.stringify(body) });
}

async function createAuthPlayer(env: PagesEnv, displayName: string, team: 'wolves' | 'eagles' = 'wolves') {
  const res = await createSession({
    request: postJson('https://shootar.pages.dev/api/auth/session', {
      displayName,
      avatarId: team === 'wolves' ? 'wolf-crest' : 'eagle-crest',
      preferredTeam: team,
      safetyBriefingAccepted: true,
    }),
    env,
  });
  expect(res.status).toBe(201);
  return (await res.json()) as { token: string; profile: { id: string; displayName: string } };
}

describe('ShootAR OpenCV Manual Aim, 200 HP, Sniper Headshot, Weapon Unlocks & FFA/Squad Missions', () => {
  beforeEach(() => {
    useProgressionStore.setState({
      points: 0,
      totalKills: 0,
      totalHeadshots: 0,
      xp: 0,
      level: 1,
      equippedWeapon: 'pulse_carbine',
    });
  });

  it('separates OpenCV headBox vs bodyBox strictly and registers off-target crosshair as null miss', () => {
    const boxes = buildHumanHitboxesFromHead({ x: 0.45, y: 0.2, w: 0.1, h: 0.14 });
    const target: DetectedHumanTarget = {
      trackId: 'human-1',
      headBox: boxes.headBox,
      bodyBox: boxes.bodyBox,
      limbBoxes: [],
      fullBox: boxes.fullBox,
      confidence: 0.94,
      lastSeenTs: Date.now(),
    };

    // Aiming directly at head center -> head hit with exact screen coords
    const headHit = hitTestOpenCvTargets([target], 0.5, 0.27);
    expect(headHit).not.toBeNull();
    expect(headHit!.zone).toBe('head');
    expect(headHit!.trackId).toBe('human-1');
    expect(headHit!.impactX).toBe(0.5);
    expect(headHit!.impactY).toBe(0.27);

    // Aiming directly at torso center -> body hit with exact screen coords
    const bodyHit = hitTestOpenCvTargets([target], 0.5, 0.52);
    expect(bodyHit).not.toBeNull();
    expect(bodyHit!.zone).toBe('body');
    expect(bodyHit!.impactX).toBe(0.5);
    expect(bodyHit!.impactY).toBe(0.52);

    // Aiming off-target (outside head & body boxes) -> strict null miss (zero auto-aim!)
    const missLeft = hitTestOpenCvTargets([target], 0.12, 0.5);
    const missAbove = hitTestOpenCvTargets([target], 0.5, 0.05);
    expect(missLeft).toBeNull();
    expect(missAbove).toBeNull();
  });

  it('enforces strict manual off-target misses (zero drone auto-aim) and 200 total damage OpenCV elimination', () => {
    const map = generateDeterministicArenaMap({
      id: 'manual-aim-solo',
      mode: 'solo',
      seed: 'strict-aim-1',
      matchMode: 'SOLO_TRAINING',
      aiEnabled: true,
    });
    const shooter = createInitialPlayerRuntime({
      playerId: 'p1',
      displayName: 'SharpEye',
      team: 'wolves',
      map,
    });
    expect(shooter.hp).toBe(200);
    expect(shooter.shield).toBe(0);

    const session: ArenaSessionState = {
      arenaMap: map,
      matchMode: 'SOLO_TRAINING',
      missionType: 'eliminations',
      missionTarget: 10,
      aiEnabled: true,
      teamSize: 1,
      maxPlayers: 16,
      playerCombat: true,
      scores: { wolves: 0, eagles: 0, scoreLimit: 10 },
      teamStats: {
        wolves: { kills: 0, headshots: 0, damage: 0, objectives: 0, score: 0 },
        eagles: { kills: 0, headshots: 0, damage: 0, objectives: 0, score: 0 },
      },
      winnerTeam: null,
      winnerPlayerId: null,
      winnerDisplayName: null,
      leaderboardRecorded: false,
      matchState: 'active',
      startedAtTs: Date.now(),
      endsAtTs: Date.now() + 300_000,
      players: { p1: shooter },
      cvTargets: {},
      lastCombatEvent: null,
    };

    // 1. Firing without crosshair target (miss) deals ZERO damage to any drone!
    const initialDroneHp = map.drones.map((d) => d.hp);
    const missOutcome = applyArenaIntent(session, 'p1', {
      type: 'fireIntent',
      weaponId: 'pulse_carbine',
      seq: 1,
      clientTs: Date.now(),
    });
    expect(missOutcome.ok).toBe(true);
    expect(missOutcome.event).toBe('weapon.fire');
    expect(map.drones.map((d) => d.hp)).toEqual(initialDroneHp);

    // 2. Dealing 200 total damage to an OpenCV detected human target eliminates them & awards 100 pts!
    let outcome = missOutcome;
    let totalApplied = 0;
    for (let i = 2; i <= 15; i++) {
      shooter.lastFireAtTs = 0;
      outcome = applyArenaIntent(session, 'p1', {
        type: 'fireIntent',
        weaponId: 'pulse_carbine',
        cvTargetId: 'cv-human-7',
        hitZone: 'body',
        impactScreen: { x: 0.5, y: 0.5 },
        seq: i,
        clientTs: Date.now(),
      });
      totalApplied += Number(outcome.details?.damageApplied ?? 0);
      if (outcome.event === 'player.eliminated') break;
    }

    expect(outcome.event).toBe('player.eliminated');
    expect(totalApplied).toBeGreaterThanOrEqual(200);
    expect(shooter.eliminations).toBe(1);
    expect(shooter.points).toBe(COMBAT_RULES.BASE_KILL_POINTS); // 100 pts
    expect(outcome.details?.headshot).toBe(false);
  });

  it('triggers instant 1-shot Sniper Headshot elimination +30% bonus points (130 pts) + Headshot audio cue', async () => {
    const map = generateDeterministicArenaMap({
      id: 'sniper-hs-arena',
      mode: 'ar_camera',
      seed: 'hs-seed-1',
      matchMode: 'PRIVATE_1V1',
      aiEnabled: false,
      teamSize: 1,
    });
    const sniper = createInitialPlayerRuntime({ playerId: 'sniper1', displayName: 'Ghost', team: 'wolves', map });
    const victim = createInitialPlayerRuntime({ playerId: 'victim1', displayName: 'Viper', team: 'eagles', map });
    sniper.activeWeapon = 'ranger_dmr';
    sniper.ammoInMag = 10;

    const session: ArenaSessionState = {
      arenaMap: map,
      matchMode: 'PRIVATE_1V1',
      missionType: 'eliminations',
      missionTarget: 5,
      aiEnabled: false,
      teamSize: 1,
      maxPlayers: 2,
      playerCombat: true,
      scores: { wolves: 0, eagles: 0, scoreLimit: 5 },
      teamStats: {
        wolves: { kills: 0, headshots: 0, damage: 0, objectives: 0, score: 0 },
        eagles: { kills: 0, headshots: 0, damage: 0, objectives: 0, score: 0 },
      },
      winnerTeam: null,
      winnerPlayerId: null,
      winnerDisplayName: null,
      leaderboardRecorded: false,
      matchState: 'active',
      startedAtTs: Date.now(),
      endsAtTs: Date.now() + 300_000,
      players: { sniper1: sniper, victim1: victim },
      cvTargets: {},
      lastCombatEvent: null,
    };

    expect(victim.hp).toBe(200);
    const hsOutcome = applyArenaIntent(session, 'sniper1', {
      type: 'fireIntent',
      weaponId: 'ranger_dmr',
      targetId: 'victim1',
      hitZone: 'head',
      impactScreen: { x: 0.5, y: 0.28 },
      scoped: true,
      seq: 1,
      clientTs: Date.now(),
    });

    expect(hsOutcome.ok).toBe(true);
    expect(hsOutcome.event).toBe('player.eliminated');
    expect(hsOutcome.details?.headshot).toBe(true);
    expect(hsOutcome.details?.damageApplied).toBe(200);
    expect(hsOutcome.details?.pointsAwarded).toBe(130); // +30% bonus on 100 pts
    expect(sniper.eliminations).toBe(1);
    expect(sniper.headshots).toBe(1);
    expect(sniper.points).toBe(130);
    expect(session.lastCombatEvent?.headshot).toBe(true);
    expect(session.lastCombatEvent?.impactScreen).toEqual({ x: 0.5, y: 0.28 });

    // Verify headshot audio cue plays cleanly
    const audio = new WildlandsAudioManager();
    await audio.unlockFromUserGesture();
    const audioRes = audio.playHeadshotAnnouncement();
    expect(audioRes.played).toBe(true);
  });

  it('projects MediaPipe Pose 33 landmarks through CSS object-cover math into head, torso, and limbs hitboxes & isolates DRONE vs HUMAN_PVP targets', () => {
    // Portrait phone (390x844) displaying a 16:9 landscape rear camera (1280x720) with CSS object-cover:
    // Center maps to exact center, while x=0.25 stretches horizontally to account for cropped sides!
    const center = mapVideoNormToViewportNorm(0.5, 0.5, 1280, 720, 390, 844);
    expect(center.x).toBeCloseTo(0.5, 4);
    expect(center.y).toBeCloseTo(0.5, 4);
    const leftInner = mapVideoNormToViewportNorm(0.4, 0.5, 1280, 720, 390, 844);
    expect(leftInner.x).toBeLessThan(0.2);

    // Build realistic 33-point BlazePose standing person in 1:1 viewport
    const lms = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.1 }));
    lms[0] = { x: 0.5, y: 0.18, visibility: 0.98 }; // nose
    lms[7] = { x: 0.47, y: 0.18, visibility: 0.95 }; // left ear
    lms[8] = { x: 0.53, y: 0.18, visibility: 0.95 }; // right ear
    lms[11] = { x: 0.42, y: 0.3, visibility: 0.97 }; // left shoulder
    lms[12] = { x: 0.58, y: 0.3, visibility: 0.97 }; // right shoulder
    lms[13] = { x: 0.34, y: 0.45, visibility: 0.94 }; // left elbow
    lms[14] = { x: 0.66, y: 0.45, visibility: 0.94 }; // right elbow
    lms[15] = { x: 0.3, y: 0.58, visibility: 0.9 }; // left wrist
    lms[16] = { x: 0.7, y: 0.58, visibility: 0.9 }; // right wrist
    lms[23] = { x: 0.44, y: 0.56, visibility: 0.96 }; // left hip
    lms[24] = { x: 0.56, y: 0.56, visibility: 0.96 }; // right hip
    lms[25] = { x: 0.43, y: 0.75, visibility: 0.92 }; // left knee
    lms[26] = { x: 0.57, y: 0.75, visibility: 0.92 }; // right knee
    lms[27] = { x: 0.43, y: 0.92, visibility: 0.9 }; // left ankle
    lms[28] = { x: 0.57, y: 0.92, visibility: 0.9 }; // right ankle

    const pose = buildPoseHitboxesFromLandmarks(lms, 640, 640, 640, 640);
    expect(pose).not.toBeNull();
    expect(pose!.limbBoxes.length).toBeGreaterThanOrEqual(4);

    const target: DetectedHumanTarget = {
      trackId: 'pose-1',
      ...pose!,
      lastSeenTs: Date.now(),
    };

    expect(hitTestOpenCvTargets([target], 0.5, 0.18)?.zone).toBe('head');
    expect(hitTestOpenCvTargets([target], 0.5, 0.42)?.zone).toBe('body');
    expect(hitTestOpenCvTargets([target], 0.32, 0.52)?.zone).toBe('limbs');
    expect(hitTestOpenCvTargets([target], 0.05, 0.5)).toBeNull();

    // Verify ZERO legacy AR virtual boxed dolls (map.targets === []) and strict DRONE vs HUMAN_PVP entity typing!
    const map = generateDeterministicArenaMap({
      id: 'entity-vfx-split',
      mode: 'solo',
      seed: 'vfx-split-1',
      matchMode: 'SOLO_TRAINING',
      aiEnabled: true,
    });
    expect(map.targets).toHaveLength(0);
    const shooter = createInitialPlayerRuntime({ playerId: 'p1', displayName: 'Hunter', team: 'wolves', map });
    shooter.activeWeapon = 'ranger_dmr';
    shooter.ammoInMag = 10;

    const session: ArenaSessionState = {
      arenaMap: map,
      matchMode: 'SOLO_TRAINING',
      missionType: 'eliminations',
      missionTarget: 10,
      aiEnabled: true,
      teamSize: 1,
      maxPlayers: 16,
      playerCombat: true,
      scores: { wolves: 0, eagles: 0, scoreLimit: 10 },
      teamStats: {
        wolves: { kills: 0, headshots: 0, damage: 0, objectives: 0, score: 0 },
        eagles: { kills: 0, headshots: 0, damage: 0, objectives: 0, score: 0 },
      },
      winnerTeam: null,
      winnerPlayerId: null,
      winnerDisplayName: null,
      leaderboardRecorded: false,
      matchState: 'active',
      startedAtTs: Date.now(),
      endsAtTs: Date.now() + 300_000,
      players: { p1: shooter },
      cvTargets: {},
      lastCombatEvent: null,
    };

    // Shooting a drone with sniper even if hitZone='head' MUST stay targetType='DRONE' & headshot=false (ZERO BLOOD!)
    const drone = map.drones[0]!;
    const droneHit = applyArenaIntent(session, 'p1', {
      type: 'fireIntent',
      weaponId: 'ranger_dmr',
      targetId: drone.id,
      hitZone: 'head',
      scoped: true,
      seq: 1,
      clientTs: Date.now(),
    });
    expect(droneHit.ok).toBe(true);
    expect(droneHit.details?.targetType).toBe('DRONE');
    expect(droneHit.details?.headshot).toBe(false);

    // Shooting a live camera human limb deals 0.65x limb damage with targetType='HUMAN_PVP'
    shooter.lastFireAtTs = 0;
    shooter.activeWeapon = 'ak47';
    shooter.ammoInMag = 30;
    const limbHit = applyArenaIntent(session, 'p1', {
      type: 'fireIntent',
      weaponId: 'ak47',
      cvTargetId: 'pose-1',
      hitZone: 'limbs',
      seq: 2,
      clientTs: Date.now(),
    });
    expect(limbHit.ok).toBe(true);
    expect(limbHit.details?.targetType).toBe('HUMAN_PVP');
    expect(limbHit.details?.damageApplied).toBe(Math.round(34 * 0.65));
  });

  it('unlocks progressively stronger Base Weapons and Tier 1-4 grouped Skins as player accumulates points', () => {
    expect(getUnlockedWeaponsForPoints(0)).toEqual(['sidearm']);
    expect(WEAPON_UNLOCK_POINTS.sidearm).toBe(0);
    expect(WEAPON_UNLOCK_POINTS.arc_smg).toBe(250);
    expect(WEAPON_UNLOCK_POINTS.pulse_carbine).toBe(500);
    expect(WEAPON_UNLOCK_POINTS.scatter_pulse).toBe(850);
    expect(WEAPON_UNLOCK_POINTS.ak47).toBe(1200);
    expect(WEAPON_UNLOCK_POINTS.scar_h).toBe(1600);
    expect(WEAPON_UNLOCK_POINTS.plasma_marksman).toBe(2000);
    expect(WEAPON_UNLOCK_POINTS.ranger_dmr).toBe(2500);

    // Verify AK-47 & SCAR-H skins scale strictly upward in point cost across visual tiers!
    const akSkins = getSkinsForWeapon('ak47');
    expect(akSkins.map((s) => s.unlockPoints)).toEqual([0, 450, 900, 1500, 2200]);
    expect(akSkins.map((s) => WEAPON_UNLOCK_POINTS.ak47 + s.unlockPoints)).toEqual([
      1200, 1650, 2100, 2700, 3400,
    ]);
    const scarSkins = getSkinsForWeapon('scar_h');
    expect(scarSkins.map((s) => s.unlockPoints)).toEqual([0, 950, 1850]);
    expect(scarSkins.map((s) => WEAPON_UNLOCK_POINTS.scar_h + s.unlockPoints)).toEqual([
      1600, 2550, 3450,
    ]);

    // 3 standard kills -> 300 pts -> unlocks Photon SMG (arc_smg, 250 pts)
    useProgressionStore.getState().awardKillPoints({ isSniperHeadshot: false });
    useProgressionStore.getState().awardKillPoints({ isSniperHeadshot: false });
    const third = useProgressionStore.getState().awardKillPoints({ isSniperHeadshot: false });
    expect(third.totalPoints).toBe(300);
    expect(third.newlyUnlockedWeapons).toContain('arc_smg');

    // Sniper headshot awards 130 pts (+30%) and increments headshot counter
    const hs = useProgressionStore.getState().awardKillPoints({ isSniperHeadshot: true });
    expect(hs.pointsAwarded).toBe(130);
    expect(hs.totalPoints).toBe(430);
    expect(useProgressionStore.getState().totalHeadshots).toBe(1);

    // Reaching 2500+ pts unlocks Void Sniper (ranger_dmr)
    const big = useProgressionStore.getState().awardKillPoints({
      isSniperHeadshot: false,
      customPoints: 2100,
    });
    expect(big.totalPoints).toBe(2530);
    expect(big.newlyUnlockedWeapons).toContain('ranger_dmr');
    expect(useProgressionStore.getState().isWeaponUnlocked('ranger_dmr')).toBe(true);
  });

  it('runs a 3-player Free-for-All private room with custom points milestone and declares individual winner immediately on completion', async () => {
    const env = makeKvEnv();
    const p1 = await createAuthPlayer(env, 'AlphaFFA', 'wolves');
    const p2 = await createAuthPlayer(env, 'BravoFFA', 'wolves');
    const p3 = await createAuthPlayer(env, 'CharlieFFA', 'wolves');

    // Host creates Free-for-All room with custom mission: first to 230 PTS wins!
    const crRes = await createRoom({
      request: postJson(
        'https://shootar.pages.dev/api/rooms',
        {
          roomName: 'FFA Points Sprint',
          mode: 'free_for_all',
          teamSize: 2, // 4 max players
          missionType: 'points_target',
          scoreLimit: 230,
          hostConfirmedSafeVenue: true,
        },
        p1.token,
      ),
      env,
    });
    expect(crRes.status).toBe(201);
    const created = (await crRes.json()) as { room: { id: string; mode: string }; invite: { token: string } };
    expect(created.room.mode).toBe('free_for_all');

    // Both p2 and p3 join FFA room cleanly
    for (const joiner of [p2, p3]) {
      const jr = await joinRoom({
        request: postJson(
          `https://shootar.pages.dev/api/rooms/${created.room.id}/join`,
          { inviteToken: created.invite.token, ready: true },
          joiner.token,
        ),
        env,
        params: { id: created.room.id },
      });
      expect(jr.status).toBe(200);
    }

    // Host starts match
    const startRes = await hostAction({
      request: postJson(
        `https://shootar.pages.dev/api/rooms/${created.room.id}/host-action`,
        { action: 'start_match' },
        p1.token,
      ),
      env,
      params: { id: created.room.id },
    });
    expect(startRes.status).toBe(200);

    const arenaRes = await createArenaSession({
      request: postJson(
        'https://shootar.pages.dev/api/arenas/session',
        { mode: 'ar_camera', roomId: created.room.id },
        p1.token,
      ),
      env,
    });
    const { session } = (await arenaRes.json()) as { session: ArenaSessionState };
    expect(session.matchMode).toBe('FREE_FOR_ALL');
    expect(session.missionType).toBe('points_target');
    expect(session.missionTarget).toBe(230);
    expect(session.arenaMap.drones).toHaveLength(0);

    const mapId = session.arenaMap.id;

    // p1 switches to sniper & scores 1-shot headshot on p2 (+130 PTS) -> still active (130 < 230)
    await sendArenaIntent({
      request: postJson(
        `https://shootar.pages.dev/api/arenas/${mapId}/intent`,
        { type: 'weaponSwitchIntent', weaponId: 'ranger_dmr', seq: 1 },
        p1.token,
      ),
      env,
      params: { mapId },
    });
    const kill1Res = await sendArenaIntent({
      request: postJson(
        `https://shootar.pages.dev/api/arenas/${mapId}/intent`,
        { type: 'fireIntent', targetId: p2.profile.id, hitZone: 'head', scoped: true, seq: 2 },
        p1.token,
      ),
      env,
      params: { mapId },
    });
    const kill1 = (await kill1Res.json()) as { event: string; session: ArenaSessionState };
    expect(kill1.event).toBe('player.eliminated');
    expect(kill1.session.matchState).toBe('active');
    expect(kill1.session.players[p1.profile.id]!.points).toBe(130);

    // Wait fire interval & p1 scores 1-shot headshot on p3 (+130 PTS -> 260 >= 230) -> IMMEDIATE FFA WIN!
    await new Promise((r) => setTimeout(r, 245));
    const kill2Res = await sendArenaIntent({
      request: postJson(
        `https://shootar.pages.dev/api/arenas/${mapId}/intent`,
        { type: 'fireIntent', targetId: p3.profile.id, hitZone: 'head', scoped: true, seq: 3 },
        p1.token,
      ),
      env,
      params: { mapId },
    });
    const kill2 = (await kill2Res.json()) as { event: string; session: ArenaSessionState };
    expect(kill2.event).toBe('player.eliminated');
    expect(kill2.session.matchState).toBe('results');
    expect(kill2.session.winnerPlayerId).toBe(p1.profile.id);
    expect(kill2.session.winnerDisplayName).toBe('AlphaFFA');

    // Leaderboard awards win strictly to AlphaFFA (NOT to BravoFFA / CharlieFFA!)
    const lbRes = await getLeaderboards({
      request: new Request('https://shootar.pages.dev/api/leaderboards?scope=weekly'),
      env,
    });
    const lb = (await lbRes.json()) as { entries: Array<{ playerId: string; wins: number }> };
    expect(lb.entries.find((e) => e.playerId === p1.profile.id)?.wins).toBe(1);
    expect(lb.entries.find((e) => e.playerId === p2.profile.id)?.wins).toBe(0);
    expect(lb.entries.find((e) => e.playerId === p3.profile.id)?.wins).toBe(0);
  });

  it('blocks friendly fire in Squad vs. Squad and ends immediately when squad completes Headshot Bounty mission', async () => {
    const env = makeKvEnv();
    const a1 = await createAuthPlayer(env, 'SquadA_1', 'wolves');
    const a2 = await createAuthPlayer(env, 'SquadA_2', 'wolves');
    const b1 = await createAuthPlayer(env, 'SquadB_1', 'eagles');
    const b2 = await createAuthPlayer(env, 'SquadB_2', 'eagles');

    const crRes = await createRoom({
      request: postJson(
        'https://shootar.pages.dev/api/rooms',
        {
          roomName: 'Squad Headshot Bounty',
          mode: 'squad_clash',
          teamSize: 2,
          missionType: 'headshot_bounty',
          scoreLimit: 1,
          hostConfirmedSafeVenue: true,
        },
        a1.token,
      ),
      env,
    });
    const created = (await crRes.json()) as { room: { id: string }; invite: { token: string } };

    for (const [p, team] of [
      [a2, 'wolves'],
      [b1, 'eagles'],
      [b2, 'eagles'],
    ] as const) {
      await joinRoom({
        request: postJson(
          `https://shootar.pages.dev/api/rooms/${created.room.id}/join`,
          { inviteToken: created.invite.token, team, ready: true },
          p.token,
        ),
        env,
        params: { id: created.room.id },
      });
    }

    await hostAction({
      request: postJson(
        `https://shootar.pages.dev/api/rooms/${created.room.id}/host-action`,
        { action: 'start_match' },
        a1.token,
      ),
      env,
      params: { id: created.room.id },
    });

    const arenaRes = await createArenaSession({
      request: postJson(
        'https://shootar.pages.dev/api/arenas/session',
        { mode: 'ar_camera', roomId: created.room.id },
        a1.token,
      ),
      env,
    });
    const { session } = (await arenaRes.json()) as { session: ArenaSessionState };
    const mapId = session.arenaMap.id;

    // Friendly fire (Squad A shooting Squad A teammate) MUST deal zero damage!
    const ffRes = await sendArenaIntent({
      request: postJson(
        `https://shootar.pages.dev/api/arenas/${mapId}/intent`,
        { type: 'fireIntent', targetId: a2.profile.id, hitZone: 'body', seq: 1 },
        a1.token,
      ),
      env,
      params: { mapId },
    });
    const ffJson = (await ffRes.json()) as { event: string; session: ArenaSessionState };
    expect(ffJson.event).toBe('weapon.fire');
    expect(ffJson.session.players[a2.profile.id]!.hp).toBe(200);

    // Squad A scores 1 sniper headshot on Squad B -> completes Headshot Bounty (1/1) -> Squad A wins immediately!
    await sendArenaIntent({
      request: postJson(
        `https://shootar.pages.dev/api/arenas/${mapId}/intent`,
        { type: 'weaponSwitchIntent', weaponId: 'ranger_dmr', seq: 2 },
        a1.token,
      ),
      env,
      params: { mapId },
    });
    await new Promise((r) => setTimeout(r, 245));
    const winRes = await sendArenaIntent({
      request: postJson(
        `https://shootar.pages.dev/api/arenas/${mapId}/intent`,
        { type: 'fireIntent', targetId: b1.profile.id, hitZone: 'head', scoped: true, seq: 3 },
        a1.token,
      ),
      env,
      params: { mapId },
    });
    const winJson = (await winRes.json()) as { event: string; session: ArenaSessionState };
    expect(winJson.event).toBe('player.eliminated');
    expect(winJson.session.matchState).toBe('results');
    expect(winJson.session.winnerTeam).toBe('wolves');
    expect(winJson.session.teamStats.wolves.headshots).toBe(1);
  });
});
