import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { onRequestPost as createSession } from '../../functions/api/auth/session';
import { onRequestPost as createRoom } from '../../functions/api/rooms/index';
import { onRequestPost as resolveInvite } from '../../functions/api/rooms/resolve';
import { onRequestPost as joinRoom } from '../../functions/api/rooms/[id]/join';
import { onRequestPost as hostAction } from '../../functions/api/rooms/[id]/host-action';
import { onRequestPost as createArenaSession } from '../../functions/api/arenas/session';
import { onRequestGet as getArenaSession } from '../../functions/api/arenas/[mapId]/index';
import { onRequestPost as sendArenaIntent } from '../../functions/api/arenas/[mapId]/intent';
import type { PagesEnv } from '../../functions/_lib/edge';
import { applyArenaIntent, type ArenaSessionState } from '@wve/shared';
import { WildlandsAudioManager } from '../audio/AudioManager';
import { ArenaLoader } from '../components/arena/ArenaLoader';
import { useAuthStore } from '../store/useAuthStore';
import { useProgressionStore } from '../store/useProgressionStore';

function makeKvEnv(): PagesEnv {
  const store = new Map<string, string>();
  return {
    APP_BASE_URL: 'https://shootar.pages.dev',
    SESSION_SECRET: 'test-session-secret-1234567890abcdef',
    INVITE_SIGNING_SECRET: 'test-invite-secret-1234567890abcdef',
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

function postJson(url: string, body: unknown, token?: string): Request {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return new Request(url, { method: 'POST', headers, body: JSON.stringify(body) });
}

function getReq(url: string, token: string): Request {
  return new Request(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ShootAR Private 1v1 Multiplayer & Combat Acceptance Suite', () => {
  it('connects Player A and Player B in Private 1v1 with ZERO AI drones, live PvP 200 HP combat, medkits, and match completion', async () => {
    const env = makeKvEnv();

    // 1. Player A & Player B sign in independently
    const sessARes = await createSession({
      request: postJson('https://shootar.pages.dev/api/auth/session', {
        displayName: 'PlayerAlpha',
        avatarId: 'wolf-crest',
        preferredTeam: 'wolves',
        safetyBriefingAccepted: true,
      }),
      env,
    });
    const sessA = (await sessARes.json()) as { token: string; profile: { id: string } };

    const sessBRes = await createSession({
      request: postJson('https://shootar.pages.dev/api/auth/session', {
        displayName: 'PlayerBravo',
        avatarId: 'eagle-crest',
        preferredTeam: 'wolves', // Even if B preferred wolves, Private 1v1 MUST put B on opposite team!
        safetyBriefingAccepted: true,
      }),
      env,
    });
    const sessB = (await sessBRes.json()) as { token: string; profile: { id: string } };

    // 2. Player A creates Private 1v1 room (scoreLimit = 1 so elimination ends match cleanly)
    const createRes = await createRoom({
      request: postJson(
        'https://shootar.pages.dev/api/rooms',
        {
          roomName: 'ShootAR 1v1 Duel',
          mode: 'duel_1v1',
          teamSize: 1,
          scoreLimit: 1,
          hostConfirmedSafeVenue: true,
        },
        sessA.token,
      ),
      env,
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      room: { id: string; maxPlayers: number };
      invite: { token: string; inviteUrl: string };
    };
    expect(created.room.maxPlayers).toBe(2);
    expect(created.invite.inviteUrl).toContain('https://shootar.pages.dev/room/');

    // 3. Player B validates invite token and joins the Private 1v1 room
    const resResolve = await resolveInvite({
      request: postJson('https://shootar.pages.dev/api/rooms/resolve', {
        token: created.invite.token,
      }),
      env,
    });
    expect(resResolve.status).toBe(200);

    const joinRes = await joinRoom({
      request: postJson(
        `https://shootar.pages.dev/api/rooms/${created.room.id}/join`,
        { inviteToken: created.invite.token, ready: true },
        sessB.token,
      ),
      env,
      params: { id: created.room.id },
    });
    expect(joinRes.status).toBe(200);
    const lobbyB = (await joinRes.json()) as {
      players: Array<{ playerId: string; team: string }>;
    };
    expect(lobbyB.players).toHaveLength(2);
    expect(lobbyB.players[0]!.team).not.toBe(lobbyB.players[1]!.team);

    // 4. Host starts the match -> creates authoritative PRIVATE_1V1 session with ZERO drones
    const startRes = await hostAction({
      request: postJson(
        `https://shootar.pages.dev/api/rooms/${created.room.id}/host-action`,
        { action: 'start_match' },
        sessA.token,
      ),
      env,
      params: { id: created.room.id },
    });
    expect(startRes.status).toBe(200);

    // 5. Both Player A and Player B enter the Private 1v1 Arena
    const arenaARes = await createArenaSession({
      request: postJson(
        'https://shootar.pages.dev/api/arenas/session',
        { mode: 'ar_camera', roomId: created.room.id },
        sessA.token,
      ),
      env,
    });
    const arenaA = (await arenaARes.json()) as { session: ArenaSessionState; playerId: string };
    expect(arenaA.session.matchMode).toBe('PRIVATE_1V1');
    expect(arenaA.session.aiEnabled).toBe(false);
    expect(arenaA.session.maxPlayers).toBe(2);
    expect(arenaA.session.arenaMap.drones).toHaveLength(0);
    expect(arenaA.session.arenaMap.targets).toHaveLength(0);
    expect(Object.keys(arenaA.session.players)).toContain(sessA.profile.id);
    expect(Object.keys(arenaA.session.players)).toContain(sessB.profile.id);

    const mapId = arenaA.session.arenaMap.id;

    // 6. Player A swaps to Rail Lance Sniper and fires scoped shot at Player B!
    await sendArenaIntent({
      request: postJson(
        `https://shootar.pages.dev/api/arenas/${mapId}/intent`,
        { type: 'weaponSwitchIntent', weaponId: 'ranger_dmr', seq: 1 },
        sessA.token,
      ),
      env,
      params: { mapId },
    });

    const hit1Res = await sendArenaIntent({
      request: postJson(
        `https://shootar.pages.dev/api/arenas/${mapId}/intent`,
        { type: 'fireIntent', targetId: sessB.profile.id, scoped: true, seq: 2 },
        sessA.token,
      ),
      env,
      params: { mapId },
    });
    const hit1 = (await hit1Res.json()) as {
      ok: boolean;
      event: string;
      details: { damageApplied: number; remainingHp: number; remainingShield: number; critical: boolean };
    };
    expect(hit1.ok).toBe(true);
    expect(hit1.event).toBe('hitConfirmed'); // Pure 200 HP: 70 scoped sniper body dmg -> 130 HP left!
    expect(hit1.details.critical).toBe(true);
    expect(hit1.details.remainingShield).toBe(0);
    expect(hit1.details.remainingHp).toBe(130);

    // 7. Player B polls arena and immediately sees authoritative damage, heals with medkit, and shoots back at A!
    const pollBRes = await getArenaSession({
      request: getReq(`https://shootar.pages.dev/api/arenas/${mapId}`, sessB.token),
      env,
      params: { mapId },
    });
    const pollB = (await pollBRes.json()) as { session: ArenaSessionState };
    expect(pollB.session.players[sessB.profile.id]!.hp).toBe(130);
    expect(pollB.session.arenaMap.drones).toHaveLength(0);

    // Player B uses a medkit (+40 HP -> 170 HP)
    const healBRes = await sendArenaIntent({
      request: postJson(
        `https://shootar.pages.dev/api/arenas/${mapId}/intent`,
        { type: 'healIntent', healItem: 'small_medkit', seq: 1 },
        sessB.token,
      ),
      env,
      params: { mapId },
    });
    const healB = (await healBRes.json()) as { ok: boolean; session: ArenaSessionState };
    expect(healB.ok).toBe(true);
    expect(healB.session.players[sessB.profile.id]!.hp).toBe(170);

    // Player B shoots Player A (200 - 22 = 178 HP)
    const hitARes = await sendArenaIntent({
      request: postJson(
        `https://shootar.pages.dev/api/arenas/${mapId}/intent`,
        { type: 'fireIntent', targetId: sessA.profile.id, seq: 2 },
        sessB.token,
      ),
      env,
      params: { mapId },
    });
    const hitA = (await hitARes.json()) as { ok: boolean; session: ArenaSessionState };
    expect(hitA.ok).toBe(true);
    expect(hitA.session.players[sessA.profile.id]!.hp).toBe(178);

    // 8. Reconnect grace test: Player B disconnects -> NO AI drone spawns; Player B reconnects with state preserved!
    const discRes = await sendArenaIntent({
      request: postJson(
        `https://shootar.pages.dev/api/arenas/${mapId}/intent`,
        { type: 'disconnectIntent', seq: 3 },
        sessB.token,
      ),
      env,
      params: { mapId },
    });
    const disc = (await discRes.json()) as { session: ArenaSessionState };
    expect(disc.session.players[sessB.profile.id]!.connectionState).toBe('RECONNECT_GRACE');
    expect(disc.session.arenaMap.drones).toHaveLength(0);

    const reconRes = await sendArenaIntent({
      request: postJson(
        `https://shootar.pages.dev/api/arenas/${mapId}/intent`,
        { type: 'reconnectIntent', seq: 4 },
        sessB.token,
      ),
      env,
      params: { mapId },
    });
    const recon = (await reconRes.json()) as { session: ArenaSessionState };
    expect(recon.session.players[sessB.profile.id]!.connectionState).toBe('RECONNECTED');
    expect(recon.session.players[sessB.profile.id]!.hp).toBe(170);
    expect(recon.session.arenaMap.drones).toHaveLength(0);

    // 9. Complete elimination & match win (using reducer with reset fire timestamp for synchronous test speed)
    const liveSession = recon.session;
    liveSession.players[sessA.profile.id]!.lastFireAtTs = 0;
    applyArenaIntent(liveSession, sessA.profile.id, {
      type: 'fireIntent',
      targetId: sessB.profile.id,
      scoped: true,
      seq: 10,
      clientTs: Date.now(),
    }); // 170 -> 100
    liveSession.players[sessA.profile.id]!.lastFireAtTs = 0;
    applyArenaIntent(liveSession, sessA.profile.id, {
      type: 'fireIntent',
      targetId: sessB.profile.id,
      scoped: true,
      seq: 11,
      clientTs: Date.now(),
    }); // 100 -> 30
    liveSession.players[sessA.profile.id]!.lastFireAtTs = 0;
    const elimOutcome = applyArenaIntent(liveSession, sessA.profile.id, {
      type: 'fireIntent',
      targetId: sessB.profile.id,
      scoped: true,
      seq: 12,
      clientTs: Date.now(),
    }); // 30 -> 0 -> ELIMINATED +1 point -> results!

    expect(elimOutcome.event).toBe('player.eliminated');
    expect(liveSession.players[sessA.profile.id]!.eliminations).toBe(1);
    expect(liveSession.scores.wolves).toBe(1);
    expect(liveSession.matchState).toBe('results');
    expect(liveSession.arenaMap.drones).toHaveLength(0);
  });

  it('plays all required ShootAR combat, sniper scope, projectile pass, hit, reload, and surface impact sounds', async () => {
    const mgr = new WildlandsAudioManager();
    await mgr.unlockFromUserGesture();

    const requiredEvents = [
      { event: 'weapon.fire', weaponId: 'pulse_carbine' as const },
      { event: 'weapon.fire', weaponId: 'arc_smg' as const },
      { event: 'weapon.fire', weaponId: 'scatter_pulse' as const },
      { event: 'weapon.fire', weaponId: 'plasma_marksman' as const },
      { event: 'weapon.fire', weaponId: 'ranger_dmr' as const },
      { event: 'weapon.fire', weaponId: 'energy_cannon' as const },
      { event: 'weapon.fire', weaponId: 'sidearm' as const },
      { event: 'weapon.fire_tail', weaponId: 'ranger_dmr' as const },
      { event: 'projectile.pass' },
      { event: 'combat.hit_player', serverConfirmed: true },
      { event: 'shield.hit', serverConfirmed: true },
      { event: 'shield.break', serverConfirmed: true },
      { event: 'combat.critical_hit', serverConfirmed: true },
      { event: 'player.eliminated', serverConfirmed: true },
      { event: 'weapon.reload_start', weaponId: 'energy_cannon' as const },
      { event: 'weapon.reload_action', weaponId: 'energy_cannon' as const },
      { event: 'weapon.reload_complete', weaponId: 'energy_cannon' as const },
      { event: 'weapon.empty', weaponId: 'plasma_marksman' as const },
      { event: 'weapon.scope_enter' },
      { event: 'weapon.scope_ready' },
      { event: 'weapon.scope_exit' },
      { event: 'weapon.swap' },
      { event: 'impact.metal' },
      { event: 'impact.wall' },
      { event: 'heal.complete', serverConfirmed: true },
      { event: 'player.damage', serverConfirmed: true },
    ];

    for (const item of requiredEvents) {
      const res = mgr.playEvent(item.event, {
        weaponId: item.weaponId,
        serverConfirmed: item.serverConfirmed,
        bypassThrottle: true,
      });
      expect(res.played, `Expected combat event ${item.event} to play`).toBe(true);
    }
  });

  it('opens sniper 2.6x scope on FIRE pointerDown and fires on FIRE pointerUp (hold-to-scope, release-to-fire)', async () => {
    useAuthStore.setState({
      token: null,
      expiresAt: null,
      safetyAcceptedLocally: true,
      profile: {
        id: 'sniper-tester-1',
        displayName: 'SniperAce',
        avatarId: 'wolf-crest',
        preferredTeam: 'wolves',
        safetyAcceptedAt: new Date().toISOString(),
        safetyVersion: '1.0.0',
        createdAt: new Date().toISOString(),
      },
    });
    useProgressionStore.setState({ points: 1800, equippedWeapon: 'ranger_dmr' });

    render(<ArenaLoader mode="shooting" forceTabletop onNavigatePath={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByTestId('arena-active-shooting')).toBeInTheDocument();
    });

    expect(screen.getByTestId('active-weapon-name')).toHaveTextContent('Void Sniper');
    expect(screen.getByTestId('weapon-ammo-display')).toHaveTextContent('10 /');
    expect(screen.queryByTestId('sniper-scope-overlay')).not.toBeInTheDocument();

    const fireBtn = screen.getByTestId('fire-blaster-btn');

    // Hold FIRE -> opens sniper scope overlay, does NOT fire yet!
    fireEvent.pointerDown(fireBtn);
    await waitFor(() => {
      expect(screen.getByTestId('sniper-scope-overlay')).toBeInTheDocument();
    });
    expect(screen.getByTestId('weapon-ammo-display')).toHaveTextContent('10 /');

    // Release FIRE -> shoots sniper round (ammo 10 -> 9) and exits scope!
    fireEvent.pointerUp(fireBtn);
    await waitFor(() => {
      expect(screen.queryByTestId('sniper-scope-overlay')).not.toBeInTheDocument();
      expect(screen.getByTestId('weapon-ammo-display')).toHaveTextContent('9 /');
    });
  });
});
