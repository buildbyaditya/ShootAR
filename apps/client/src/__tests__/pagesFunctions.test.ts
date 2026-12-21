import { describe, expect, it } from 'vitest';
import { INVALID_ROOM_LINK_MESSAGE } from '@wve/shared';
import { onRequestGet as healthGet } from '../../functions/api/health';
import { onRequestPost as sessionPost } from '../../functions/api/auth/session';
import { onRequestPost as roomsCreate } from '../../functions/api/rooms/index';
import { onRequestPost as roomsResolve } from '../../functions/api/rooms/resolve';
import { onRequestPost as roomsJoinByCode } from '../../functions/api/rooms/join-by-code';
import { onRequestPost as roomJoin } from '../../functions/api/rooms/[id]/join';
import { onRequestPost as roomRevoke } from '../../functions/api/rooms/[id]/revoke';
import { onRequestPost as roomRegenerate } from '../../functions/api/rooms/[id]/regenerate';
import { onRequestPost as roomHostAction } from '../../functions/api/rooms/[id]/host-action';
import { onRequestPost as arenaSessionPost } from '../../functions/api/arenas/session';
import { onRequestGet as arenaSessionGet } from '../../functions/api/arenas/[mapId]/index';
import { onRequestPost as arenaIntentPost } from '../../functions/api/arenas/[mapId]/intent';
import type { PagesEnv } from '../../functions/_lib/edge';

function makeRequest(url: string, method = 'GET', body?: unknown, token?: string): Request {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  return new Request(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe('Cloudflare Pages Functions — Private Room URL System & Security', () => {
  const baseEnv: PagesEnv = {
    APP_BASE_URL: 'https://shootar.pages.dev',
    SESSION_SECRET: 'test-session-secret-32-chars-minimum-001',
    INVITE_SIGNING_SECRET: 'test-invite-secret-32-chars-minimum-001',
  };

  it('generates shootar.pages.dev and fallback playshootar.pages.dev room URLs with >=96-bit opaque tokens', async () => {
    const h = await healthGet({ request: makeRequest('https://shootar.pages.dev/api/health'), env: baseEnv });
    expect(h.status).toBe(200);
    expect((await h.json()).appBaseUrl).toBe('https://shootar.pages.dev');

    const hostSessRes = await sessionPost({
      request: makeRequest('https://shootar.pages.dev/api/auth/session', 'POST', {
        displayName: 'AlphaWolf',
        avatarId: 'wolf-crest',
        preferredTeam: 'wolves',
        safetyBriefingAccepted: true,
      }),
      env: baseEnv,
    });
    expect(hostSessRes.status).toBe(201);
    const { token: hostToken } = await hostSessRes.json();

    const createRes = await roomsCreate({
      request: makeRequest(
        'https://shootar.pages.dev/api/rooms',
        'POST',
        {
          roomName: 'Wildlands Duel',
          mode: 'duel_1v1',
          teamSize: 1,
          matchDurationSec: 300,
          scoreLimit: 7,
          requirePasscode: true,
          passcode: 'WOLF77',
          inviteTtlMinutes: 15,
          hostConfirmedSafeVenue: true,
        },
        hostToken,
      ),
      env: baseEnv,
    });
    expect(createRes.status).toBe(201);
    const created = await createRes.json();

    // 128-bit base64url opaque token (>= 22 chars), exact URL format, visible code format
    expect(created.invite.token.length).toBeGreaterThanOrEqual(20);
    expect(created.invite.inviteUrl).toBe(
      `https://shootar.pages.dev/room/${created.invite.token}`,
    );
    expect(created.invite.visibleCode).toMatch(/^SHAR-[A-Z0-9]{4}-DUEL$/);

    // Fallback domain test (playshootar.pages.dev)
    const fallbackEnv: PagesEnv = {
      ...baseEnv,
      APP_BASE_URL: 'https://playshootar.pages.dev',
    };
    const regenFallback = await roomRegenerate({
      request: makeRequest(
        `https://playshootar.pages.dev/api/rooms/${created.room.id}/regenerate`,
        'POST',
        { inviteTtlMinutes: 10 },
        hostToken,
      ),
      env: fallbackEnv,
      params: { id: created.room.id },
    });
    expect(regenFallback.status).toBe(201);
    const regenerated = await regenFallback.json();
    expect(regenerated.invite.inviteUrl).toMatch(/^https:\/\/playshootar\.pages\.dev\/room\//);

    // Old token MUST now be rejected with exact required error message
    const oldCheck = await roomsResolve({
      request: makeRequest('https://playshootar.pages.dev/api/rooms/resolve', 'POST', {
        token: created.invite.token,
      }),
      env: fallbackEnv,
    });
    expect(oldCheck.status).toBe(404);
    expect((await oldCheck.json()).message).toBe(INVALID_ROOM_LINK_MESSAGE);

    // Guest joins via new link + passcode, switches teams, and host locks teams / revokes link
    const guestSessRes = await sessionPost({
      request: makeRequest('https://playshootar.pages.dev/api/auth/session', 'POST', {
        displayName: 'SkyTalon',
        avatarId: 'eagle-crest',
        preferredTeam: 'eagles',
        safetyBriefingAccepted: true,
      }),
      env: fallbackEnv,
    });
    const { token: guestToken, profile: guestProfile } = await guestSessRes.json();

    // Visible room code WITHOUT passcode cannot expose room state
    const codeNoPass = await roomsJoinByCode({
      request: makeRequest(
        'https://playshootar.pages.dev/api/rooms/join-by-code',
        'POST',
        { visibleCode: created.invite.visibleCode, passcode: '' },
        guestToken,
      ),
      env: fallbackEnv,
    });
    expect(codeNoPass.status).toBe(400);

    // Visible room code WITH valid passcode resolves roomPath cleanly
    const codeWithPass = await roomsJoinByCode({
      request: makeRequest(
        'https://playshootar.pages.dev/api/rooms/join-by-code',
        'POST',
        { visibleCode: created.invite.visibleCode, passcode: 'WOLF77' },
        guestToken,
      ),
      env: fallbackEnv,
    });
    expect(codeWithPass.status).toBe(200);
    expect((await codeWithPass.json()).inviteToken).toBe(regenerated.invite.token);

    // Guest joins room via /api/rooms/:id/join
    const joinedRes = await roomJoin({
      request: makeRequest(
        `https://playshootar.pages.dev/api/rooms/${created.room.id}/join`,
        'POST',
        { inviteToken: regenerated.invite.token, passcode: 'WOLF77', team: 'eagles', ready: true },
        guestToken,
      ),
      env: fallbackEnv,
      params: { id: created.room.id },
    });
    expect(joinedRes.status).toBe(200);
    const lobby = await joinedRes.json();
    expect(lobby.players.length).toBe(2);
    expect(lobby.role).toBe('player');

    // Non-host CANNOT revoke invite or lock teams (403)
    const guestRevoke = await roomRevoke({
      request: makeRequest(
        `https://playshootar.pages.dev/api/rooms/${created.room.id}/revoke`,
        'POST',
        {},
        guestToken,
      ),
      env: fallbackEnv,
      params: { id: created.room.id },
    });
    expect(guestRevoke.status).toBe(403);

    // Host locks teams & kicks guest, then revokes invite
    const lockedRes = await roomHostAction({
      request: makeRequest(
        `https://playshootar.pages.dev/api/rooms/${created.room.id}/host-action`,
        'POST',
        { action: 'lock_teams' },
        hostToken,
      ),
      env: fallbackEnv,
      params: { id: created.room.id },
    });
    expect((await lockedRes.json()).room.teamsLocked).toBe(true);

    const kickedRes = await roomHostAction({
      request: makeRequest(
        `https://playshootar.pages.dev/api/rooms/${created.room.id}/host-action`,
        'POST',
        { action: 'kick_player', targetPlayerId: guestProfile.id },
        hostToken,
      ),
      env: fallbackEnv,
      params: { id: created.room.id },
    });
    expect((await kickedRes.json()).players.length).toBe(1);

    const hostRevoke = await roomRevoke({
      request: makeRequest(
        `https://playshootar.pages.dev/api/rooms/${created.room.id}/revoke`,
        'POST',
        {},
        hostToken,
      ),
      env: fallbackEnv,
      params: { id: created.room.id },
    });
    expect(hostRevoke.status).toBe(200);

    const afterRevoke = await roomsResolve({
      request: makeRequest('https://playshootar.pages.dev/api/rooms/resolve', 'POST', {
        token: regenerated.invite.token,
      }),
      env: fallbackEnv,
    });
    expect(afterRevoke.status).toBe(404);
    expect((await afterRevoke.json()).message).toBe(INVALID_ROOM_LINK_MESSAGE);
  });

  it('shares one deterministic ArenaMap across two clients, syncs checkpoints, and prevents duplicate loot pickup', async () => {
    const p1Sess = await (
      await sessionPost({
        request: makeRequest('https://shootar.pages.dev/api/auth/session', 'POST', {
          displayName: 'WolfOne',
          avatarId: 'wolf-crest',
          preferredTeam: 'wolves',
          safetyBriefingAccepted: true,
        }),
        env: baseEnv,
      })
    ).json();

    const p2Sess = await (
      await sessionPost({
        request: makeRequest('https://shootar.pages.dev/api/auth/session', 'POST', {
          displayName: 'EagleTwo',
          avatarId: 'eagle-crest',
          preferredTeam: 'eagles',
          safetyBriefingAccepted: true,
        }),
        env: baseEnv,
      })
    ).json();

    // Both clients load the same arena seed
    const s1 = await (
      await arenaSessionPost({
        request: makeRequest(
          'https://shootar.pages.dev/api/arenas/session',
          'POST',
          { mode: 'battle_royale', seed: 'shared-match-seed-99' },
          p1Sess.token,
        ),
        env: baseEnv,
      })
    ).json();

    const s2 = await (
      await arenaSessionPost({
        request: makeRequest(
          'https://shootar.pages.dev/api/arenas/session',
          'POST',
          { mode: 'battle_royale', seed: 'shared-match-seed-99' },
          p2Sess.token,
        ),
        env: baseEnv,
      })
    ).json();

    // Identical ArenaMap ID, seed, loot items, and checkpoints across both clients
    expect(s1.session.arenaMap.id).toBe(s2.session.arenaMap.id);
    expect(s1.session.arenaMap.seed).toBe(s2.session.arenaMap.seed);
    expect(s1.session.arenaMap.lootItems.map((l: { id: string }) => l.id)).toEqual(
      s2.session.arenaMap.lootItems.map((l: { id: string }) => l.id),
    );

    const mapId = s1.session.arenaMap.id as string;
    const medkitId = 'loot-wolves-med-small';

    // Client 1 picks up small medkit -> 200 OK
    const pickup1 = await arenaIntentPost({
      request: makeRequest(
        `https://shootar.pages.dev/api/arenas/${mapId}/intent`,
        'POST',
        { type: 'pickupIntent', lootId: medkitId },
        p1Sess.token,
      ),
      env: baseEnv,
      params: { mapId },
    });
    expect(pickup1.status).toBe(200);

    // Client 2 attempts to pick up the SAME medkit -> 409 PICKUP DENIED (cannot be collected twice!)
    const pickup2 = await arenaIntentPost({
      request: makeRequest(
        `https://shootar.pages.dev/api/arenas/${mapId}/intent`,
        'POST',
        { type: 'pickupIntent', lootId: medkitId },
        p2Sess.token,
      ),
      env: baseEnv,
      params: { mapId },
    });
    expect(pickup2.status).toBe(409);
    expect((await pickup2.json()).event).toBe('loot.denied');

    // Client 1 captures checkpoint Alpha -> Client 2 observes exact updated checkpoint state
    await arenaIntentPost({
      request: makeRequest(
        `https://shootar.pages.dev/api/arenas/${mapId}/intent`,
        'POST',
        { type: 'objectiveInteractIntent', checkpointId: 'cp-alpha' },
        p1Sess.token,
      ),
      env: baseEnv,
      params: { mapId },
    });
    await arenaIntentPost({
      request: makeRequest(
        `https://shootar.pages.dev/api/arenas/${mapId}/intent`,
        'POST',
        { type: 'objectiveInteractIntent', checkpointId: 'cp-alpha' },
        p1Sess.token,
      ),
      env: baseEnv,
      params: { mapId },
    });

    const syncedForP2 = await (
      await arenaSessionGet({
        request: makeRequest(
          `https://shootar.pages.dev/api/arenas/${mapId}`,
          'GET',
          undefined,
          p2Sess.token,
        ),
        env: baseEnv,
        params: { mapId },
      })
    ).json();

    const cpAlpha = syncedForP2.session.arenaMap.checkpoints.find(
      (c: { id: string }) => c.id === 'cp-alpha',
    );
    expect(cpAlpha.controllingTeam).toBe('wolves');
    const collectedMed = syncedForP2.session.arenaMap.lootItems.find(
      (l: { id: string }) => l.id === medkitId,
    );
    expect(collectedMed.ownerPlayerId).toBe(p1Sess.profile.id);
  });

  it('allows two solo players to drop into Free Roam without a private room, auto-balances teams, and applies server-authoritative combat', async () => {
    const solo1 = await (
      await sessionPost({
        request: makeRequest('https://shootar.pages.dev/api/auth/session', 'POST', {
          displayName: 'RoamWolf',
          avatarId: 'wolf-crest',
          preferredTeam: 'any',
          safetyBriefingAccepted: true,
        }),
        env: baseEnv,
      })
    ).json();

    const solo2 = await (
      await sessionPost({
        request: makeRequest('https://shootar.pages.dev/api/auth/session', 'POST', {
          displayName: 'RoamEagle',
          avatarId: 'eagle-crest',
          preferredTeam: 'any',
          safetyBriefingAccepted: true,
        }),
        env: baseEnv,
      })
    ).json();

    const r1 = await (
      await arenaSessionPost({
        request: makeRequest(
          'https://shootar.pages.dev/api/arenas/session',
          'POST',
          { mode: 'solo' },
          solo1.token,
        ),
        env: baseEnv,
      })
    ).json();

    const r2 = await (
      await arenaSessionPost({
        request: makeRequest(
          'https://shootar.pages.dev/api/arenas/session',
          'POST',
          { mode: 'solo' },
          solo2.token,
        ),
        env: baseEnv,
      })
    ).json();

    expect(r1.session.arenaMap.id).toBe('public-free-roam-shootar');
    expect(r2.session.arenaMap.id).toBe('public-free-roam-shootar');
    expect(Object.keys(r2.session.players).length).toBeGreaterThanOrEqual(2);

    const p1 = r2.session.players[solo1.profile.id];
    const p2 = r2.session.players[solo2.profile.id];
    expect(p1.team).not.toBe(p2.team);
    expect(p1.loadout).toEqual([
      'sidearm',
      'arc_smg',
      'pulse_carbine',
      'scatter_pulse',
      'ak47',
      'scar_h',
      'plasma_marksman',
      'ranger_dmr',
    ]);

    // Server-authoritative fireIntent from solo1 against solo2's explicit in-game avatar
    const fireRes = await arenaIntentPost({
      request: makeRequest(
        'https://shootar.pages.dev/api/arenas/public-free-roam-wildlands/intent',
        'POST',
        {
          type: 'fireIntent',
          weaponId: 'pulse_carbine',
          origin: { x: p2.position.x, y: 1.5, z: p2.position.z + 2 },
          targetId: solo2.profile.id,
        },
        solo1.token,
      ),
      env: baseEnv,
      params: { mapId: 'public-free-roam-shootar' },
    });
    expect(fireRes.status).toBe(200);
    const fireJson = await fireRes.json();
    expect(fireJson.event).toBe('hitConfirmed');
    expect(fireJson.session.players[solo2.profile.id].hp).toBe(178); // Pure 200 HP - 22 pulse carbine damage!
  });
});
