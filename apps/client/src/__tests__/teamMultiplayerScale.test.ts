import { describe, expect, it } from 'vitest';
import { onRequestPost as createSession } from '../../functions/api/auth/session';
import { onRequestPost as createRoom } from '../../functions/api/rooms/index';
import { onRequestPost as joinByCode } from '../../functions/api/rooms/join-by-code';
import { onRequestPost as joinRoom } from '../../functions/api/rooms/[id]/join';
import { onRequestPost as hostAction } from '../../functions/api/rooms/[id]/host-action';
import { onRequestPost as createArenaSession } from '../../functions/api/arenas/session';
import { onRequestPost as sendArenaIntent } from '../../functions/api/arenas/[mapId]/intent';
import {
  onRequestGet as getLeaderboards,
  onRequestPost as postLeaderboards,
} from '../../functions/api/leaderboards';
import type { PagesEnv } from '../../functions/_lib/edge';
import type { ArenaSessionState } from '@wve/shared';

function makeEnv(): PagesEnv {
  const store = new Map<string, string>();
  return {
    APP_BASE_URL: 'https://shootar.pages.dev',
    SESSION_SECRET: 'shootar-scale-test-session-secret-123456',
    INVITE_SIGNING_SECRET: 'shootar-scale-test-invite-secret-123456',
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

let nextClientIp = 1;

function postJson(url: string, body: unknown, token?: string, clientIp?: string): Request {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'CF-Connecting-IP': clientIp ?? `10.10.0.${(nextClientIp++ % 250) + 1}`,
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return new Request(url, { method: 'POST', headers, body: JSON.stringify(body) });
}

async function createPlayer(env: PagesEnv, displayName: string, preferredTeam: 'wolves' | 'eagles' = 'wolves') {
  const res = await createSession({
    request: postJson('https://shootar.pages.dev/api/auth/session', {
      displayName,
      avatarId: preferredTeam === 'wolves' ? 'wolf-crest' : 'eagle-crest',
      preferredTeam,
      safetyBriefingAccepted: true,
    }),
    env,
  });
  expect(res.status).toBe(201);
  return (await res.json()) as { token: string; profile: { id: string; displayName: string } };
}

describe('ShootAR Scalable Team Multiplayer (1v1, 2v2, 4v4, 8v8), Host Auth & Leaderboards', () => {
  for (const teamSize of [1, 2, 4, 8] as const) {
    it(`executes complete ${teamSize}v${teamSize} (${teamSize * 2} human players) match with zero AI drones, live combat, winner & leaderboard update`, async () => {
      const env = makeEnv();
      const totalPlayers = teamSize * 2;
      const host = await createPlayer(env, `Host_${teamSize}v${teamSize}`, 'wolves');

      // 1. Host creates room for teamSize v teamSize
      const crRes = await createRoom({
        request: postJson(
          'https://shootar.pages.dev/api/rooms',
          {
            roomName: `ShootAR ${teamSize}v${teamSize} Arena`,
            mode: teamSize === 1 ? 'duel_1v1' : 'squad_clash',
            teamSize,
            mapId: 'orbital_deck',
            scoreLimit: 1,
            hostConfirmedSafeVenue: true,
          },
          host.token,
        ),
        env,
      });
      expect(crRes.status).toBe(201);
      const created = (await crRes.json()) as {
        room: { id: string; teamSize: number; maxPlayers: number; mapId: string };
        invite: { token: string; visibleCode: string; inviteUrl: string };
      };
      expect(created.room.teamSize).toBe(teamSize);
      expect(created.room.maxPlayers).toBe(totalPlayers);
      expect(created.room.mapId).toBe('orbital_deck');

      // 2. All remaining human players join (first player tests manual room code WITHOUT passcode!)
      const players = [host];
      for (let i = 1; i < totalPlayers; i++) {
        const p = await createPlayer(env, `P${i}_${teamSize}v${teamSize}`, i % 2 === 0 ? 'wolves' : 'eagles');
        players.push(p);

        let tokenToUse = created.invite.token;
        if (i === 1) {
          const codeRes = await joinByCode({
            request: postJson(
              'https://shootar.pages.dev/api/rooms/join-by-code',
              { visibleCode: created.invite.visibleCode },
              p.token,
            ),
            env,
          });
          expect(codeRes.status).toBe(200);
          const codeJson = (await codeRes.json()) as { inviteToken: string };
          tokenToUse = codeJson.inviteToken;
        }

        const jr = await joinRoom({
          request: postJson(
            `https://shootar.pages.dev/api/rooms/${created.room.id}/join`,
            { inviteToken: tokenToUse, team: 'auto', ready: true },
            p.token,
          ),
          env,
          params: { id: created.room.id },
        });
        expect(jr.status).toBe(200);
      }

      // 3. Overflow player (totalPlayers + 1) MUST be rejected with 409 ROOM_FULL
      const overflowPlayer = await createPlayer(env, 'OverflowPlayer', 'eagles');
      const fullRes = await joinRoom({
        request: postJson(
          `https://shootar.pages.dev/api/rooms/${created.room.id}/join`,
          { inviteToken: created.invite.token, team: 'auto' },
          overflowPlayer.token,
        ),
        env,
        params: { id: created.room.id },
      });
      expect(fullRes.status).toBe(409);

      // 4. Non-host player CANNOT start match or edit settings (403 HOST_ONLY)
      const nonHost = players[1]!;
      const unauthStart = await hostAction({
        request: postJson(
          `https://shootar.pages.dev/api/rooms/${created.room.id}/host-action`,
          { action: 'start_match' },
          nonHost.token,
        ),
        env,
        params: { id: created.room.id },
      });
      expect(unauthStart.status).toBe(403);

      const unauthSettings = await hostAction({
        request: postJson(
          `https://shootar.pages.dev/api/rooms/${created.room.id}/host-action`,
          { action: 'update_settings', settings: { scoreLimit: 99 } },
          nonHost.token,
        ),
        env,
        params: { id: created.room.id },
      });
      expect(unauthSettings.status).toBe(403);

      // 5. Host starts match -> verify ALL human players in arena with ZERO AI drones!
      const startRes = await hostAction({
        request: postJson(
          `https://shootar.pages.dev/api/rooms/${created.room.id}/host-action`,
          { action: 'start_match' },
          host.token,
        ),
        env,
        params: { id: created.room.id },
      });
      expect(startRes.status).toBe(200);

      const arenaRes = await createArenaSession({
        request: postJson(
          'https://shootar.pages.dev/api/arenas/session',
          { mode: 'ar_camera', roomId: created.room.id },
          host.token,
        ),
        env,
      });
      const { session } = (await arenaRes.json()) as { session: ArenaSessionState };
      const allArenaPlayers = Object.values(session.players);
      const teamAPlayers = allArenaPlayers.filter((p) => p.team === 'wolves');
      const teamBPlayers = allArenaPlayers.filter((p) => p.team === 'eagles');

      expect(allArenaPlayers).toHaveLength(totalPlayers);
      expect(teamAPlayers).toHaveLength(teamSize);
      expect(teamBPlayers).toHaveLength(teamSize);
      expect(session.aiEnabled).toBe(false);
      expect(session.arenaMap.drones).toHaveLength(0);
      expect(session.arenaMap.targets).toHaveLength(0);

      const mapId = session.arenaMap.id;
      const shooterA = players.find((p) => session.players[p.profile.id]!.team === 'wolves')!;
      const victimB = players.find((p) => session.players[p.profile.id]!.team === 'eagles')!;

      // 6. Both teams exchange live authoritative fire until victimB reaches 0 HP -> TEAM A WINS!
      await sendArenaIntent({
        request: postJson(
          `https://shootar.pages.dev/api/arenas/${mapId}/intent`,
          { type: 'weaponSwitchIntent', weaponId: 'ranger_dmr', seq: 1 },
          shooterA.token,
        ),
        env,
        params: { mapId },
      });

      // Victim B shoots back at Shooter A first
      const retFire = await sendArenaIntent({
        request: postJson(
          `https://shootar.pages.dev/api/arenas/${mapId}/intent`,
          { type: 'fireIntent', targetId: shooterA.profile.id, seq: 1 },
          victimB.token,
        ),
        env,
        params: { mapId },
      });
      expect(retFire.status).toBe(200);

      // Shooter A eliminates Victim B across 3 scoped sniper body shots (pure 200 HP vs 3 * 70 = 210 dmg)
      let finalJson: { event: string; session: ArenaSessionState } | null = null;
      for (let shot = 1; shot <= 3; shot++) {
        await new Promise((r) => setTimeout(r, 245));
        const res = await sendArenaIntent({
          request: postJson(
            `https://shootar.pages.dev/api/arenas/${mapId}/intent`,
            { type: 'fireIntent', targetId: victimB.profile.id, scoped: true, hitZone: 'body', seq: shot + 1 },
            shooterA.token,
          ),
          env,
          params: { mapId },
        });
        expect(res.status).toBe(200);
        finalJson = (await res.json()) as { event: string; session: ArenaSessionState };
      }

      expect(finalJson!.event).toBe('player.eliminated');
      expect(finalJson!.session.matchState).toBe('results');
      expect(finalJson!.session.winnerTeam).toBe('wolves');
      expect(finalJson!.session.scores.wolves).toBe(1);
      expect(finalJson!.session.teamStats.wolves.kills).toBe(1);
      expect(finalJson!.session.teamStats.wolves.damage).toBeGreaterThanOrEqual(200);
      expect(finalJson!.session.players[shooterA.profile.id]!.hits).toBe(3);
      expect(finalJson!.session.players[victimB.profile.id]!.deaths).toBe(1);
      expect(finalJson!.session.leaderboardRecorded).toBe(true);
      expect(finalJson!.session.arenaMap.drones).toHaveLength(0);

      // 7. Verify authoritative server Leaderboard updated automatically & rejects client score forging!
      const lbRes = await getLeaderboards({
        request: new Request('https://shootar.pages.dev/api/leaderboards?scope=weekly'),
        env,
      });
      const lb = (await lbRes.json()) as {
        entries: Array<{ playerId: string; wins: number; eliminations: number; damage: number }>;
      };
      const winnerEntry = lb.entries.find((e) => e.playerId === shooterA.profile.id);
      expect(winnerEntry).toBeDefined();
      expect(winnerEntry!.wins).toBe(1);
      expect(winnerEntry!.eliminations).toBe(1);
      expect(winnerEntry!.damage).toBeGreaterThanOrEqual(200);

      const forgeRes = await postLeaderboards();
      expect(forgeRes.status).toBe(403);
    });
  }

  it('strictly prevents uneven team overflow (5 vs 3 in 4v4) and supports host update_settings + auto_balance', async () => {
    const env = makeEnv();
    const host = await createPlayer(env, 'Host4v4', 'wolves');
    const crRes = await createRoom({
      request: postJson(
        'https://shootar.pages.dev/api/rooms',
        {
          roomName: 'Strict 4v4 Cap Test',
          mode: 'squad_clash',
          teamSize: 4,
          hostConfirmedSafeVenue: true,
        },
        host.token,
      ),
      env,
    });
    const created = (await crRes.json()) as { room: { id: string }; invite: { token: string } };

    // Fill remaining 3 slots on Team A (wolves -> total 4/4)
    for (let i = 2; i <= 4; i++) {
      const p = await createPlayer(env, `TeamA_${i}`, 'wolves');
      const jr = await joinRoom({
        request: postJson(
          `https://shootar.pages.dev/api/rooms/${created.room.id}/join`,
          { inviteToken: created.invite.token, team: 'wolves' },
          p.token,
        ),
        env,
        params: { id: created.room.id },
      });
      expect(jr.status).toBe(200);
    }

    // 5th player explicitly trying to join Team A MUST get 409 TEAM_FULL!
    const fifthA = await createPlayer(env, 'TeamA_Overflow', 'wolves');
    const overflowTeamRes = await joinRoom({
      request: postJson(
        `https://shootar.pages.dev/api/rooms/${created.room.id}/join`,
        { inviteToken: created.invite.token, team: 'wolves' },
        fifthA.token,
      ),
      env,
      params: { id: created.room.id },
    });
    expect(overflowTeamRes.status).toBe(409);

    // Same 5th player joining Team B succeeds!
    const validTeamBRes = await joinRoom({
      request: postJson(
        `https://shootar.pages.dev/api/rooms/${created.room.id}/join`,
        { inviteToken: created.invite.token, team: 'eagles' },
        fifthA.token,
      ),
      env,
      params: { id: created.room.id },
    });
    expect(validTeamBRes.status).toBe(200);

    // Host triggers auto_balance -> 5 players balanced cleanly 3 vs 2!
    const balRes = await hostAction({
      request: postJson(
        `https://shootar.pages.dev/api/rooms/${created.room.id}/host-action`,
        { action: 'auto_balance' },
        host.token,
      ),
      env,
      params: { id: created.room.id },
    });
    expect(balRes.status).toBe(200);
    const balJson = (await balRes.json()) as { players: Array<{ team: string }> };
    const aCount = balJson.players.filter((p) => p.team === 'wolves').length;
    const bCount = balJson.players.filter((p) => p.team === 'eagles').length;
    expect(aCount).toBe(3);
    expect(bCount).toBe(2);

    // Host upgrades match size to 8v8 (16 max players) live!
    const resizeRes = await hostAction({
      request: postJson(
        `https://shootar.pages.dev/api/rooms/${created.room.id}/host-action`,
        { action: 'update_settings', settings: { teamSize: 8, scoreLimit: 50, mapId: 'wilds_compound' } },
        host.token,
      ),
      env,
      params: { id: created.room.id },
    });
    expect(resizeRes.status).toBe(200);
    const resized = (await resizeRes.json()) as {
      room: { teamSize: number; maxPlayers: number; scoreLimit: number; mapId: string };
    };
    expect(resized.room.teamSize).toBe(8);
    expect(resized.room.maxPlayers).toBe(16);
    expect(resized.room.scoreLimit).toBe(50);
    expect(resized.room.mapId).toBe('wilds_compound');
  });
});
