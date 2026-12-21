import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { INVALID_ROOM_LINK_MESSAGE } from '@wve/shared';
import { buildApp } from '../app.js';
import { loadConfig } from '../config.js';

describe('Foundation & Private Room URL API', () => {
  let app: FastifyInstance | null = null;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = null;
    }
  });

  async function createTestApp(overrides: Partial<NodeJS.ProcessEnv> = {}) {
    const config = loadConfig({
      NODE_ENV: 'test',
      STORE_DRIVER: 'memory',
      REQUIRE_HTTPS: 'false',
      APP_BASE_URL: 'https://shootar.pages.dev',
      ...overrides,
    });
    app = await buildApp({ config });
    return { app, config };
  }

  it('serves health with explicit on-device privacy guarantees', async () => {
    const { app } = await createTestApp();
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.status).toBe('ok');
    expect(body.privacyPolicy).toEqual({
      cameraFramesOnDeviceOnly: true,
      noFacialRecognition: true,
      unknownBystandersExcluded: true,
    });
  });

  it('requires safety briefing consent before issuing session and syncs full audio/a11y settings', async () => {
    const { app } = await createTestApp();

    const rejected = await app.inject({
      method: 'POST',
      url: '/api/auth/session',
      payload: {
        displayName: 'SkyTalon',
        avatarId: 'eagle-crest',
        safetyBriefingAccepted: false,
      },
    });
    expect(rejected.statusCode).toBe(400);

    const created = await app.inject({
      method: 'POST',
      url: '/api/auth/session',
      payload: {
        displayName: 'SkyTalon',
        avatarId: 'eagle-crest',
        preferredTeam: 'eagles',
        safetyBriefingAccepted: true,
      },
    });
    expect(created.statusCode).toBe(201);
    const { token, profile } = created.json();
    expect(profile.displayName).toBe('SkyTalon');

    const updateSettings = await app.inject({
      method: 'PUT',
      url: '/api/settings',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        sensitivity: 1.4,
        gyroEnabled: false,
        gyroScale: 0.9,
        handedness: 'left',
        hapticsEnabled: true,
        audioMasterVolume: 0.65,
        audioMusicVolume: 0.35,
        audioSfxVolume: 0.8,
        audioUiVolume: 0.5,
        audioAnnouncerVolume: 0.95,
        audioVoiceChatVolume: 0.7,
        audioMuted: false,
        audioReducedStimulation: true,
        audioMonoOutput: true,
        audioSubtitlesEnabled: true,
        audioLowHealthPulseEnabled: false,
        voiceChatPushToTalkEnabled: false,
        reducedMotion: true,
        highContrast: true,
        colorBlindMode: 'deuteranopia',
        reticleSize: 1.25,
        reticleStyle: 'chevron_pulse',
        aimAssistStrength: 50,
        showIconBadgesAlways: true,
      },
    });
    expect(updateSettings.statusCode).toBe(200);

    const fetched = await app.inject({
      method: 'GET',
      url: '/api/settings',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(fetched.statusCode).toBe(200);
    expect(fetched.json().settings.audioMonoOutput).toBe(true);
    expect(fetched.json().settings.audioReducedStimulation).toBe(true);
    expect(fetched.json().settings.colorBlindMode).toBe('deuteranopia');
  });

  it('creates private online rooms with 128-bit /room/<token> URLs, visible codes, join, host controls, regenerate & revoke', async () => {
    const { app } = await createTestApp();

    const hostAuth = await app.inject({
      method: 'POST',
      url: '/api/auth/session',
      payload: {
        displayName: 'AlphaWolf',
        avatarId: 'wolf-crest',
        preferredTeam: 'wolves',
        safetyBriefingAccepted: true,
      },
    });
    const hostToken = hostAuth.json().token as string;

    const guestAuth = await app.inject({
      method: 'POST',
      url: '/api/auth/session',
      payload: {
        displayName: 'CobaltWing',
        avatarId: 'aero-chevron',
        preferredTeam: 'eagles',
        safetyBriefingAccepted: true,
      },
    });
    const guestToken = guestAuth.json().token as string;

    const createdRoom = await app.inject({
      method: 'POST',
      url: '/api/rooms',
      headers: { authorization: `Bearer ${hostToken}` },
      payload: {
        roomName: 'Meadow Cover Clash',
        mode: 'cover_control',
        teamSize: 2,
        matchDurationSec: 480,
        scoreLimit: 100,
        lootDensity: 'standard',
        missionType: 'uplink_capture',
        coverMode: 'manual_anchors',
        arenaSafeRadiusMeters: 25,
        requirePasscode: true,
        passcode: 'CLAW24',
        inviteTtlMinutes: 15,
        hostConfirmedSafeVenue: true,
      },
    });
    expect(createdRoom.statusCode).toBe(201);
    const { room, invite } = createdRoom.json();
    expect(room.hasPasscode).toBe(true);
    expect(room.passcodeHash).toBeUndefined();
    expect(room.lootSeed).toBeUndefined();
    expect(invite.token.length).toBeGreaterThanOrEqual(20);
    expect(invite.inviteUrl).toBe(`https://shootar.pages.dev/room/${invite.token}`);
    expect(invite.visibleCode).toMatch(/^WOLF-[A-Z0-9]{4}-EAGLE$/);

    // Resolve without passcode prompts for passcode & hides player identities
    const withoutPass = await app.inject({
      method: 'POST',
      url: '/api/rooms/resolve',
      payload: { token: invite.token },
    });
    expect(withoutPass.statusCode).toBe(200);
    expect(withoutPass.json().requiresPasscode).toBe(true);
    expect(withoutPass.json().passcodeVerified).toBe(false);
    expect(withoutPass.json().players).toBeUndefined();

    // Wrong passcode rejected
    const wrongPass = await app.inject({
      method: 'POST',
      url: '/api/rooms/resolve',
      payload: { token: invite.token, passcode: 'WRONG1' },
    });
    expect(wrongPass.statusCode).toBe(403);

    // Guest joins via /api/rooms/:id/join
    const joined = await app.inject({
      method: 'POST',
      url: `/api/rooms/${room.id}/join`,
      headers: { authorization: `Bearer ${guestToken}` },
      payload: { inviteToken: invite.token, passcode: 'claw24', team: 'eagles', ready: true },
    });
    expect(joined.statusCode).toBe(200);
    expect(joined.json().players.length).toBe(2);

    // Non-host cannot revoke or regenerate
    const nonHostRevoke = await app.inject({
      method: 'POST',
      url: `/api/rooms/${room.id}/revoke`,
      headers: { authorization: `Bearer ${guestToken}` },
      payload: {},
    });
    expect(nonHostRevoke.statusCode).toBe(403);

    // Host regenerates invite -> old token immediately rejected with exact message
    const regenerated = await app.inject({
      method: 'POST',
      url: `/api/rooms/${room.id}/regenerate`,
      headers: { authorization: `Bearer ${hostToken}` },
      payload: { inviteTtlMinutes: 10 },
    });
    expect(regenerated.statusCode).toBe(201);
    const newToken = regenerated.json().invite.token as string;
    expect(newToken).not.toBe(invite.token);

    const oldRejected = await app.inject({
      method: 'POST',
      url: '/api/rooms/resolve',
      payload: { token: invite.token },
    });
    expect(oldRejected.statusCode).toBe(404);
    expect(oldRejected.json().message).toBe(INVALID_ROOM_LINK_MESSAGE);

    // Host revokes active invite
    const revoked = await app.inject({
      method: 'POST',
      url: `/api/rooms/${room.id}/revoke`,
      headers: { authorization: `Bearer ${hostToken}` },
      payload: {},
    });
    expect(revoked.statusCode).toBe(200);

    const newRejected = await app.inject({
      method: 'POST',
      url: '/api/rooms/resolve',
      payload: { token: newToken },
    });
    expect(newRejected.statusCode).toBe(404);
    expect(newRejected.json().message).toBe(INVALID_ROOM_LINK_MESSAGE);
  });

  it('enforces HTTPS when REQUIRE_HTTPS=true and rejects oversized bodies (>64KB)', async () => {
    const { app } = await createTestApp({ REQUIRE_HTTPS: 'true' });

    const httpAttempt = await app.inject({ method: 'GET', url: '/api/health' });
    expect(httpAttempt.statusCode).toBe(426);

    const httpsAttempt = await app.inject({
      method: 'GET',
      url: '/api/health',
      headers: { 'x-forwarded-proto': 'https' },
    });
    expect(httpsAttempt.statusCode).toBe(200);
    expect(httpsAttempt.headers['strict-transport-security']).toBeDefined();

    const oversized = await app.inject({
      method: 'POST',
      url: '/api/auth/session',
      headers: { 'x-forwarded-proto': 'https', 'content-type': 'application/json' },
      payload: JSON.stringify({ fakeCameraBlob: 'A'.repeat(80_000) }),
    });
    expect(oversized.statusCode).toBe(413);
  });
});
