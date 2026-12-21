import { describe, expect, it } from 'vitest';
import { applyArenaIntent, type ArenaSessionState } from '@wve/shared';
import { onRequestPost as createSession } from '../../functions/api/auth/session';
import { onRequestPost as createRoom } from '../../functions/api/rooms/index';
import { onRequestGet as listMine } from '../../functions/api/rooms/mine';
import { onRequestPost as resolveInvite } from '../../functions/api/rooms/resolve';
import { onRequestPost as joinByCode } from '../../functions/api/rooms/join-by-code';
import { onRequestPost as joinRoom } from '../../functions/api/rooms/[id]/join';
import {
  onRequestDelete as deleteRoom,
  onRequestGet as getRoom,
} from '../../functions/api/rooms/[id]/index';
import { onRequestPost as revokeInvite } from '../../functions/api/rooms/[id]/revoke';
import { onRequestPost as regenerateInvite } from '../../functions/api/rooms/[id]/regenerate';
import { onRequestPost as hostAction } from '../../functions/api/rooms/[id]/host-action';
import { onRequestPost as createArenaSession } from '../../functions/api/arenas/session';
import type { PagesEnv } from '../../functions/_lib/edge';
import { VisionTracker } from '../vision/VisionTracker';
import { createBoundingBox, pointInHeadCore } from '../vision/CoordinateMapper';
import type { TrackedTarget } from '../vision/types';

const BASE = 'https://shootar.pages.dev';
let ipCounter = 1;

function makeEnv(): PagesEnv {
  const store = new Map<string, string>();
  return {
    APP_BASE_URL: BASE,
    SESSION_SECRET: 'room-mgmt-test-session-secret-0123456789',
    INVITE_SIGNING_SECRET: 'room-mgmt-test-invite-secret-0123456789',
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

function req(url: string, method: string, body?: unknown, token?: string): Request {
  const headers: Record<string, string> = {
    'CF-Connecting-IP': `10.20.0.${(ipCounter++ % 250) + 1}`,
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  return new Request(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

async function player(env: PagesEnv, name: string) {
  const res = await createSession({
    request: req(`${BASE}/api/auth/session`, 'POST', {
      displayName: name,
      avatarId: 'wolf-crest',
      preferredTeam: 'any',
      safetyBriefingAccepted: true,
    }),
    env,
  });
  expect(res.status).toBe(201);
  return (await res.json()) as { token: string; profile: { id: string } };
}

async function makeRoom(
  env: PagesEnv,
  token: string,
  body: Record<string, unknown>,
): Promise<{
  room: { id: string; code: string; mode: string; hitZoneMode: string };
  invite: { token: string; inviteUrl: string; visibleCode: string };
}> {
  const res = await createRoom({
    request: req(
      `${BASE}/api/rooms`,
      'POST',
      { roomName: 'Invite Test Room', hostConfirmedSafeVenue: true, ...body },
      token,
    ),
    env,
  });
  expect(res.status).toBe(201);
  return res.json();
}

describe('ShootAR QR invites, FFA/VS joining & Room Management', () => {
  for (const variant of [
    { label: 'Free-for-All', mode: 'free_for_all', teamSize: 4 },
    { label: '1v1 VS', mode: 'duel_1v1', teamSize: 1 },
    { label: '3v3 Squad VS', mode: 'squad_clash', teamSize: 3 },
  ] as const) {
    it(`invited friend resolves the QR link and joins a ${variant.label} room`, async () => {
      const env = makeEnv();
      const host = await player(env, 'HostQR');
      const guest = await player(env, 'GuestQR');
      const created = await makeRoom(env, host.token, {
        mode: variant.mode,
        teamSize: variant.teamSize,
      });
      expect(created.invite.inviteUrl).toBe(`${BASE}/room/${created.invite.token}`);

      // Signed-out scan of QR code (no auth header)
      const resolved = await resolveInvite({
        request: req(`${BASE}/api/rooms/resolve`, 'POST', { token: created.invite.token }),
        env,
      });
      expect(resolved.status).toBe(200);

      // Stale/garbage auth token on the scanning phone MUST NOT break resolution
      const staleResolve = await resolveInvite({
        request: req(
          `${BASE}/api/rooms/resolve`,
          'POST',
          { token: created.invite.token },
          'wve1.stale.token',
        ),
        env,
      });
      expect(staleResolve.status).toBe(200);

      const joined = await joinRoom({
        request: req(
          `${BASE}/api/rooms/${created.room.id}/join`,
          'POST',
          { inviteToken: created.invite.token, team: 'auto' },
          guest.token,
        ),
        env,
        params: { id: created.room.id },
      });
      expect(joined.status).toBe(200);
      const lobby = (await joined.json()) as {
        players: Array<{ playerId: string; team: string }>;
        role: string;
      };
      expect(lobby.role).toBe('player');
      expect(lobby.players).toHaveLength(2);
      if (variant.mode === 'duel_1v1') {
        expect(lobby.players[0]!.team).not.toBe(lobby.players[1]!.team);
      }

      // Joined friend re-resolves the SAME link even when the 1v1 room is now full
      const memberResolve = await resolveInvite({
        request: req(
          `${BASE}/api/rooms/resolve`,
          'POST',
          { token: created.invite.token },
          guest.token,
        ),
        env,
      });
      expect(memberResolve.status).toBe(200);

      // Read-only lobby poll returns roster without writes
      const polled = await getRoom({
        request: req(`${BASE}/api/rooms/${created.room.id}`, 'GET', undefined, guest.token),
        env,
        params: { id: created.room.id },
      });
      expect(polled.status).toBe(200);
      expect(((await polled.json()) as { players: unknown[] }).players).toHaveLength(2);

      // Manual room code also works
      const byCode = await joinByCode({
        request: req(
          `${BASE}/api/rooms/join-by-code`,
          'POST',
          { visibleCode: created.invite.visibleCode.toLowerCase() },
          guest.token,
        ),
        env,
      });
      expect(byCode.status).toBe(200);
    });
  }

  it('host lists, edits, revokes, regenerates and deletes rooms; non-hosts are rejected', async () => {
    const env = makeEnv();
    const host = await player(env, 'HostMgr');
    const outsider = await player(env, 'Outsider');
    const created = await makeRoom(env, host.token, { mode: 'squad_clash', teamSize: 2 });
    const roomId = created.room.id;

    const mine = await listMine({
      request: req(`${BASE}/api/rooms/mine`, 'GET', undefined, host.token),
      env,
    });
    const mineJson = (await mine.json()) as {
      managed: Array<{ room: { id: string }; inviteStatus: string }>;
    };
    expect(mineJson.managed.map((m) => m.room.id)).toContain(roomId);
    expect(mineJson.managed[0]!.inviteStatus).toBe('active');

    // Non-host cannot edit or delete
    const forbiddenEdit = await hostAction({
      request: req(
        `${BASE}/api/rooms/${roomId}/host-action`,
        'POST',
        { action: 'update_settings', settings: { roomName: 'Hijacked' } },
        outsider.token,
      ),
      env,
      params: { id: roomId },
    });
    expect(forbiddenEdit.status).toBe(403);
    const forbiddenDelete = await deleteRoom({
      request: req(`${BASE}/api/rooms/${roomId}`, 'DELETE', undefined, outsider.token),
      env,
      params: { id: roomId },
    });
    expect(forbiddenDelete.status).toBe(403);

    // Host edits name, switches VS -> FFA, sets passcode & body-only hit zones
    const edited = await hostAction({
      request: req(
        `${BASE}/api/rooms/${roomId}/host-action`,
        'POST',
        {
          action: 'update_settings',
          settings: {
            roomName: 'Renamed Arena',
            mode: 'free_for_all',
            teamSize: 3,
            scoreLimit: 15,
            hitZoneMode: 'body_only',
            requirePasscode: true,
            passcode: 'ARENA9',
          },
        },
        host.token,
      ),
      env,
      params: { id: roomId },
    });
    expect(edited.status).toBe(200);
    const editedJson = (await edited.json()) as {
      room: {
        roomName: string;
        mode: string;
        maxPlayers: number;
        scoreLimit: number;
        hasPasscode: boolean;
        hitZoneMode: string;
      };
    };
    expect(editedJson.room).toMatchObject({
      roomName: 'Renamed Arena',
      mode: 'free_for_all',
      maxPlayers: 6,
      scoreLimit: 15,
      hasPasscode: true,
      hitZoneMode: 'body_only',
    });

    // Revoke -> old link dies
    expect(
      (
        await revokeInvite({
          request: req(`${BASE}/api/rooms/${roomId}/revoke`, 'POST', {}, host.token),
          env,
          params: { id: roomId },
        })
      ).status,
    ).toBe(200);
    const dead = await resolveInvite({
      request: req(`${BASE}/api/rooms/resolve`, 'POST', { token: created.invite.token }),
      env,
    });
    expect(dead.status).toBe(404);

    // Host can still reopen their own lobby by room id after revoking
    const hostReopen = await resolveInvite({
      request: req(`${BASE}/api/rooms/resolve`, 'POST', { token: roomId }, host.token),
      env,
    });
    expect(hostReopen.status).toBe(200);

    // Regenerate -> new link resolves (passcode-gated now)
    const regen = await regenerateInvite({
      request: req(`${BASE}/api/rooms/${roomId}/regenerate`, 'POST', {}, host.token),
      env,
      params: { id: roomId },
    });
    expect(regen.status).toBe(201);
    const { invite } = (await regen.json()) as { invite: { token: string } };
    const fresh = await resolveInvite({
      request: req(`${BASE}/api/rooms/resolve`, 'POST', { token: invite.token }),
      env,
    });
    expect(fresh.status).toBe(200);
    expect(((await fresh.json()) as { requiresPasscode: boolean }).requiresPasscode).toBe(true);

    // Delete -> everything 404 and removed from Manage Rooms
    const del = await deleteRoom({
      request: req(`${BASE}/api/rooms/${roomId}`, 'DELETE', undefined, host.token),
      env,
      params: { id: roomId },
    });
    expect(del.status).toBe(200);
    const afterDelete = await resolveInvite({
      request: req(`${BASE}/api/rooms/resolve`, 'POST', { token: invite.token }),
      env,
    });
    expect(afterDelete.status).toBe(404);
    const mineAfter = (await (
      await listMine({
        request: req(`${BASE}/api/rooms/mine`, 'GET', undefined, host.token),
        env,
      })
    ).json()) as { managed: unknown[] };
    expect(mineAfter.managed).toHaveLength(0);
  });

  it('body-only rooms downgrade head hits to body damage server-side', async () => {
    const env = makeEnv();
    const host = await player(env, 'HostBody');
    const guest = await player(env, 'GuestBody');
    const created = await makeRoom(env, host.token, {
      mode: 'duel_1v1',
      teamSize: 1,
      hitZoneMode: 'body_only',
    });
    expect(created.room.hitZoneMode).toBe('body_only');
    await joinRoom({
      request: req(
        `${BASE}/api/rooms/${created.room.id}/join`,
        'POST',
        { inviteToken: created.invite.token },
        guest.token,
      ),
      env,
      params: { id: created.room.id },
    });
    await hostAction({
      request: req(
        `${BASE}/api/rooms/${created.room.id}/host-action`,
        'POST',
        { action: 'start_match' },
        host.token,
      ),
      env,
      params: { id: created.room.id },
    });
    const arena = (await (
      await createArenaSession({
        request: req(
          `${BASE}/api/arenas/session`,
          'POST',
          { mode: 'ar_camera', roomId: created.room.id },
          host.token,
        ),
        env,
      })
    ).json()) as { session: ArenaSessionState };
    expect(arena.session.hitZoneMode).toBe('body_only');

    const session = arena.session;
    applyArenaIntent(session, host.profile.id, {
      type: 'weaponSwitchIntent',
      weaponId: 'ranger_dmr',
      seq: 1,
      clientTs: Date.now(),
    });
    session.players[host.profile.id]!.lastFireAtTs = 0;
    const outcome = applyArenaIntent(session, host.profile.id, {
      type: 'fireIntent',
      targetId: guest.profile.id,
      hitZone: 'head',
      seq: 2,
      clientTs: Date.now(),
    });
    expect(outcome.ok).toBe(true);
    expect(outcome.event).not.toBe('player.eliminated');
    expect(session.players[guest.profile.id]!.hp).toBeGreaterThan(0);
  });
});

describe('Precise small-head hit detection', () => {
  function fakeTarget(): TrackedTarget {
    const headBox = createBoundingBox(480, 100, 40, 50); // centre (500, 125)
    const bodyBox = createBoundingBox(440, 150, 120, 200);
    return {
      id: 7,
      fullBox: createBoundingBox(440, 100, 120, 250),
      headBox,
      bodyBox,
      limbBoxes: [],
      poseScreenPoints: [],
      velocity: { vx: 0, vy: 0, speed: 0 },
      direction: 'still',
      posture: 'standing',
      confidence: 0.9,
      headSource: 'face_detector',
      lastSeenTimestamp: 0,
      hp: 200,
      maxHp: 200,
      lifeState: 'alive',
      immuneStartedAt: 0,
      immuneUntil: 0,
      eliminatedUntil: 0,
      lastDamagedAt: 0,
    };
  }

  it('only the inner head ellipse registers headshots', () => {
    const head = fakeTarget().headBox;
    expect(pointInHeadCore(500, 125, head, 0.72, 2)).toBe(true);
    // Corner and outer margin of head box are outside the tight precision ellipse
    expect(pointInHeadCore(482, 102, head, 0.72, 2)).toBe(false);
    expect(pointInHeadCore(519, 125, head, 0.72, 2)).toBe(false);
    // 15px beside the head is never a headshot
    expect(pointInHeadCore(535, 125, head, 0.72, 2)).toBe(false);
  });

  it('rejects low-confidence and tiny background blobs in close-up face-only synthesis', () => {
    const tracker = new VisionTracker();
    const res = tracker.processRawDetections(
      [],
      [
        { originX: 100, originY: 100, width: 80, height: 90, score: 0.38 }, // below 0.45 confidence
        { originX: 300, originY: 100, width: 14, height: 14, score: 0.9 }, // too tiny (<20px)
        { originX: 500, originY: 100, width: 80, height: 96, score: 0.88 }, // valid close-up face
      ],
      1000,
      600,
      1000,
      600,
      'environment',
      1000,
    );
    expect(res).toHaveLength(1);
    expect(res[0]!.headBox.centerX).toBeCloseTo(540, 0);
  });

  it('near-miss beside the head is a body hit or miss, never a headshot; body-only rooms convert head hits', () => {
    const tracker = new VisionTracker();
    (tracker as unknown as { cachedTargets: TrackedTarget[] }).cachedTargets = [fakeTarget()];

    expect(tracker.checkHit(500, 125).zone).toBe('headshot');
    expect(tracker.checkHit(530, 108).zone).not.toBe('headshot');
    expect(tracker.checkHit(500, 250).zone).toBe('body');
    expect(tracker.checkHit(500, 125, undefined, false, false).zone).toBe('body');
  });
});
