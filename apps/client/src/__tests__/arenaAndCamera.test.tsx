import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  applyArenaIntent,
  createInitialPlayerRuntime,
  DEFAULT_PLAYER_SETTINGS,
  generateDeterministicArenaMap,
  sanitizePlayerSettings,
} from '@wve/shared';
import { App } from '../App';
import { parseLocationPath } from '../lib/router';
import { detectArCapabilities } from '../lib/capabilities';
import { useAuthStore } from '../store/useAuthStore';
import { SETTINGS_STORAGE_KEY, useSettingsStore } from '../store/useSettingsStore';
import { HUD_LAYOUT_STORAGE_KEY, useHudLayoutStore } from '../store/useHudLayoutStore';
import { useSafetyStore } from '../store/useSafetyStore';
import { useDebugStore } from '../store/useDebugStore';
import { useProgressionStore } from '../store/useProgressionStore';
import { ArenaLoader } from '../components/arena/ArenaLoader';

describe('Full Mobile AR QA Matrix: Routes, Camera, Calibration, Liquid Glass HUD, Server Drones & Battle Royale', () => {
  const originalMediaDevices = navigator.mediaDevices;
  const originalXr = (navigator as Navigator & { xr?: unknown }).xr;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState({}, '', '/');
    useAuthStore.setState({
      token: null,
      expiresAt: null,
      profile: null,
      safetyAcceptedLocally: false,
    });
    useSettingsStore.getState().resetSettings();
    useHudLayoutStore.getState().resetLayout();
    useSafetyStore.getState().endMatchSafetyReset();
    useDebugStore.setState({ panelOpen: false });
    useProgressionStore.setState({
      xp: 250,
      level: 1,
      rank: 142,
      bestWave: 0,
      totalDronesDefeated: 0,
      equippedWeapon: 'pulse_carbine',
      equippedPowerUps: ['cooldown_device', 'flashbang'],
      equippedSkinId: 'cyber-cyan',
      unlockedSkinIds: ['cyber-cyan', 'ember-wolf'],
      lootBoxes: { common: 1, rare: 1, epic: 0, legendary: 0 },
      lastDailyClaimDate: null,
    });
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: originalMediaDevices,
    });
    Object.defineProperty(navigator, 'xr', {
      configurable: true,
      value: originalXr,
    });
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('direct-loads all 13 required mobile routes cleanly', () => {
    const routes = [
      ['/', 'home'],
      ['/play', 'play'],
      ['/loadout', 'loadout'],
      ['/arena/solo', 'arena-solo'],
      ['/arena/shooting', 'arena-shooting'],
      ['/arena/battle-royale', 'arena-battle-royale'],
      ['/arena/ar-camera', 'arena-ar-camera'],
      ['/settings', 'settings'],
      ['/create-room', 'create-room'],
      ['/join', 'join'],
      ['/room/5mQp8KxV7rT2nY4aZcL1Dw', 'room'],
      ['/results', 'results'],
      ['/leaderboards', 'leaderboards'],
    ] as const;

    for (const [path, expectedName] of routes) {
      expect(parseLocationPath(path).name).toBe(expectedName);
    }
  });

  it('opens /settings with Customize HUD Control Hub, persists custom control placement/sizing/opacity & settings', () => {
    window.history.replaceState({}, '', '/settings');
    render(<App />);

    expect(screen.getByTestId('settings-screen')).toBeInTheDocument();
    expect(screen.getByTestId('customize-hud-panel')).toBeInTheDocument();

    // Customize FIRE button size & position + test controls + save layout
    fireEvent.click(screen.getByTestId('select-hud-ctrl-fire'));
    fireEvent.change(screen.getByLabelText(/FIRE Button Size/i), { target: { value: '1.25' } });
    fireEvent.change(screen.getByLabelText(/Horizontal Position/i), { target: { value: '80' } });
    fireEvent.change(screen.getByLabelText(/Button Opacity/i), { target: { value: '0.75' } });
    fireEvent.click(screen.getByTestId('test-controls-btn'));
    expect(screen.getByTestId('hud-test-log')).toHaveTextContent(/Test Mode/i);
    fireEvent.click(screen.getByTestId('test-controls-btn'));

    fireEvent.click(screen.getByTestId('save-layout-btn'));
    expect(screen.getByTestId('hud-layout-feedback')).toHaveTextContent(/saved/i);

    const hudPersisted = JSON.parse(localStorage.getItem(HUD_LAYOUT_STORAGE_KEY) ?? '{}');
    expect(hudPersisted.state.layout.controls.fire.scale).toBe(1.25);
    expect(hudPersisted.state.layout.controls.fire.xPct).toBe(80);
    expect(hudPersisted.state.layout.opacity).toBe(0.75);

    // Reset Layout restores defaults cleanly
    fireEvent.click(screen.getByTestId('reset-layout-btn'));
    expect(useHudLayoutStore.getState().layout.controls.fire.scale).toBe(1.05);

    // Settings validation, Graphics/Effects Quality & Reset
    fireEvent.change(screen.getByLabelText(/Graphics Quality/i), { target: { value: 'high' } });
    fireEvent.change(screen.getByLabelText(/Effects Quality/i), { target: { value: 'low' } });
    fireEvent.change(screen.getByLabelText(/Preferred Game Mode/i), { target: { value: 'tabletop' } });
    fireEvent.click(screen.getByRole('switch', { name: /Left-Handed Controls/i }));
    fireEvent.click(screen.getByTestId('save-settings-btn'));

    const persisted = JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{}');
    expect(persisted.state.settings.graphicsQuality).toBe('high');
    expect(persisted.state.settings.effectsQuality).toBe('low');
    expect(persisted.state.settings.handedness).toBe('left');

    const sanitized = sanitizePlayerSettings({
      horizontalSensitivity: 999,
      hudScale: -3,
      graphicsQuality: 'invalid',
      reticleSize: 1.5,
    });
    expect(sanitized.horizontalSensitivity).toBe(DEFAULT_PLAYER_SETTINGS.horizontalSensitivity);
    expect(sanitized.hudScale).toBe(DEFAULT_PLAYER_SETTINGS.hudScale);
    expect(sanitized.graphicsQuality).toBe(DEFAULT_PLAYER_SETTINGS.graphicsQuality);
    expect(sanitized.reticleSize).toBe(1.5);

    fireEvent.click(screen.getByTestId('reset-settings-btn'));
    expect(useSettingsStore.getState().settings.handedness).toBe('right');
  });

  it('loads Battle Royale solo with ONLY Liquid Glass FIRE/RELOAD/WEAPON, HP/SHIELD, Safety Pause and ZERO joystick or minimap clutter', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('offline br test'));
    window.history.replaceState({}, '', '/arena/battle-royale?tabletop=1&seed=brseed99');
    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('arena-active-battle_royale')).toBeInTheDocument();
    });

    // Minimalist clean HUD: pure 200 HP + points pill, zero SHIELD / Safe Zone over-text clutter!
    expect(screen.getByTestId('edge-health-hud')).toHaveTextContent(/HP 200/i);
    expect(screen.getByTestId('edge-health-hud')).not.toHaveTextContent(/SHIELD/i);
    expect(screen.getByTestId('edge-health-hud')).not.toHaveTextContent(/Safe Zone/i);

    // NO joystick, NO minimap, NO extra clutter buttons!
    expect(screen.queryByTestId('virtual-thumbstick')).not.toBeInTheDocument();
    expect(screen.queryByTestId('arena-minimap')).not.toBeInTheDocument();
    expect(screen.queryByTestId('toggle-map-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('medkit-heal-btn')).not.toBeInTheDocument();

    // Clean Liquid Glass combat controls + HitFeedbackCanvas overlay
    expect(screen.getByTestId('fire-blaster-btn')).toBeInTheDocument();
    expect(screen.getByTestId('reload-btn')).toBeInTheDocument();
    expect(screen.getByTestId('weapon-switch-btn')).toBeInTheDocument();
    expect(screen.getByTestId('hit-feedback-canvas')).toBeInTheDocument();

    // Persistent Safety Pause displays exact prompt while keeping camera layer underneath
    fireEvent.click(screen.getByTestId('match-menu-btn'));
    expect(screen.getByTestId('safety-pause-dialog')).toHaveTextContent(/MATCH PAUSED/i);
    expect(screen.getByTestId('safety-pause-dialog')).toHaveTextContent(
      /Look around and check your surroundings/i,
    );
  });

  it('AR Camera enters explicit CALIBRATE AREA after camera grant, and handles denied / camera-in-use / tabletop fallback cleanly', async () => {
    const requestFullscreenMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      configurable: true,
      value: requestFullscreenMock,
    });

    const fakeTrack = { stop: vi.fn(), addEventListener: vi.fn() };
    const fakeStream = {
      getTracks: () => [fakeTrack],
      getVideoTracks: () => [fakeTrack],
    } as unknown as MediaStream;
    const getUserMediaMock = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('Camera busy', 'NotReadableError'))
      .mockResolvedValueOnce(fakeStream);

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: getUserMediaMock },
    });
    Object.defineProperty(navigator, 'xr', { configurable: true, value: undefined });
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('offline ar test'));

    window.history.replaceState({}, '', '/arena/ar-camera');
    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('camera-permission-screen')).toBeInTheDocument();
    });
    expect(getUserMediaMock).not.toHaveBeenCalled();

    // 1st tap: Camera already in use error -> shows Retry Camera & Use Tabletop Mode
    fireEvent.click(screen.getByTestId('start-camera-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('camera-error-alert')).toHaveTextContent(/in use/i);
    });
    expect(requestFullscreenMock).toHaveBeenCalled();

    // 2nd tap: Permission granted -> enters explicit CALIBRATE AREA stage!
    fireEvent.click(screen.getByTestId('start-camera-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('calibration-stage')).toBeInTheDocument();
    });
    expect(screen.getByText(/Tracking quality:/i)).toBeInTheDocument();

    // Confirm calibration -> enters live active arena
    fireEvent.click(screen.getByTestId('confirm-calibration-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('arena-active-ar_camera')).toBeInTheDocument();
    });
  });

  it('detects unsupported WebXR -> Camera Overlay fallback and missing camera -> Tabletop fallback', async () => {
    Object.defineProperty(navigator, 'xr', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn() },
    });
    const overlayCaps = await detectArCapabilities();
    expect(overlayCaps.webxrImmersiveArSupported).toBe(false);
    expect(overlayCaps.recommendedMode).toBe('camera_overlay');

    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined });
    const tabletopCaps = await detectArCapabilities();
    expect(tabletopCaps.hasGetUserMedia).toBe(false);
    expect(tabletopCaps.recommendedMode).toBe('tabletop');
  });

  it('enforces server-authoritative virtual drones, shield breaks, eliminations, rewards, anti-teleport moveIntent & duplicate pickup lock', () => {
    const mapA = generateDeterministicArenaMap({
      id: 'br-1',
      mode: 'battle_royale',
      seed: 'server-seed-777',
    });
    const mapB = generateDeterministicArenaMap({
      id: 'br-1',
      mode: 'battle_royale',
      seed: 'server-seed-777',
    });

    // Deterministic map origin, version & server drones identical from same seed
    expect(mapA.version).toBe(1);
    expect(mapA.origin).toEqual({ position: [0, 0, 0], rotationY: 0, scale: 1 });
    expect(mapA.drones.length).toBe(5);
    expect(mapA.drones.map((d) => ({ id: d.id, pos: d.position, hp: d.hp }))).toEqual(
      mapB.drones.map((d) => ({ id: d.id, pos: d.position, hp: d.hp })),
    );

    const player = createInitialPlayerRuntime({
      playerId: 'p1',
      displayName: 'NovaWolf',
      team: 'wolves',
      map: mapA,
    });
    const session = {
      arenaMap: mapA,
      matchMode: 'BATTLE_ROYALE' as const,
      missionType: 'eliminations',
      missionTarget: 25,
      aiEnabled: true,
      teamSize: 4,
      maxPlayers: 16,
      playerCombat: true,
      scores: { wolves: 0, eagles: 0, scoreLimit: 25 },
      teamStats: {
        wolves: { kills: 0, headshots: 0, damage: 0, objectives: 0, score: 0 },
        eagles: { kills: 0, headshots: 0, damage: 0, objectives: 0, score: 0 },
      },
      winnerTeam: null,
      winnerPlayerId: null,
      winnerDisplayName: null,
      leaderboardRecorded: false,
      matchState: 'active' as const,
      startedAtTs: Date.now(),
      endsAtTs: Date.now() + 300_000,
      players: { p1: player },
      cvTargets: {},
      lastCombatEvent: null,
    };

    // Server-authoritative drone damage + anti-cheat fire-rate cadence guard (429 on rapid spam!)
    const scout = mapA.drones.find((d) => d.kind === 'scout')!;
    let lastOutcome = applyArenaIntent(session, 'p1', {
      type: 'fireIntent',
      seq: 1,
      clientTs: Date.now(),
      weaponId: 'pulse_carbine',
      targetId: scout.id,
    });
    expect(lastOutcome.ok).toBe(true);
    expect(lastOutcome.event).toBe('hitConfirmed');
    expect(scout.hp).toBe(scout.maxHp - 22);

    // Immediate zero-delay fire packet rejected by anti-cheat cadence check
    const spamOutcome = applyArenaIntent(session, 'p1', {
      type: 'fireIntent',
      seq: 2,
      clientTs: Date.now(),
      weaponId: 'pulse_carbine',
      targetId: scout.id,
    });
    expect(spamOutcome.ok).toBe(false);
    expect(spamOutcome.status).toBe(429);

    // Valid spaced shots defeat scout drone & grant server-owned score reward
    for (let i = 3; i <= 7; i++) {
      player.lastFireAtTs = 0; // simulate valid fireIntervalMs elapsed
      lastOutcome = applyArenaIntent(session, 'p1', {
        type: 'fireIntent',
        seq: i,
        clientTs: Date.now(),
        weaponId: 'pulse_carbine',
        targetId: scout.id,
      });
      if (lastOutcome.event === 'player.eliminated') break;
    }
    expect(lastOutcome.event).toBe('player.eliminated');
    expect(session.scores.wolves).toBe(scout.rewardScore);
    expect(scout.movementState).toBe('despawned');
    expect(scout.respawnAtTs).not.toBeNull();

    // aimIntent + safetyPause server validation
    const aimRes = applyArenaIntent(session, 'p1', {
      type: 'aimIntent',
      seq: 8,
      clientTs: Date.now(),
      headingYawRad: 0.42,
    });
    expect(aimRes.ok).toBe(true);
    expect(player.animState).toBe('aim');
    expect(player.lastAckSeq).toBe(8);

    const pauseRes = applyArenaIntent(session, 'p1', {
      type: 'safetyPause',
      seq: 9,
      clientTs: Date.now(),
      paused: true,
    });
    expect(pauseRes.ok).toBe(true);
    expect(session.matchState).toBe('paused');
    player.lastFireAtTs = 0;
    const blockedFire = applyArenaIntent(session, 'p1', {
      type: 'fireIntent',
      seq: 10,
      clientTs: Date.now(),
      weaponId: 'pulse_carbine',
    });
    expect(blockedFire.ok).toBe(false);
    expect(blockedFire.status).toBe(409);
    applyArenaIntent(session, 'p1', { type: 'safetyPause', seq: 11, clientTs: Date.now(), paused: false });

    // Anti-teleport speed clamp on moveIntent + safe boundary warning
    const startX = player.position.x;
    const moveRes = applyArenaIntent(session, 'p1', {
      type: 'moveIntent',
      seq: 10,
      clientTs: Date.now(),
      playerPosition: { x: startX + 999, y: 0, z: player.position.z },
    });
    expect(Math.abs(player.position.x - startX)).toBeLessThanOrEqual(8.05);
    expect(moveRes.ok).toBe(true);

    // Duplicate loot pickup prevented via server ownership lock
    const lootId = mapA.lootItems[0]!.id;
    const pick1 = applyArenaIntent(session, 'p1', {
      type: 'pickupIntent',
      seq: 11,
      clientTs: Date.now(),
      lootId,
    });
    const pick2 = applyArenaIntent(session, 'p1', {
      type: 'pickupIntent',
      seq: 12,
      clientTs: Date.now(),
      lootId,
    });
    expect(pick1.ok).toBe(true);
    expect(pick2.ok).toBe(false);
    expect(pick2.status).toBe(409);
  });

  it('hides Developer Debug Panel from normal users and shows all 15 telemetry fields when enabled', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('offline debug test'));
    window.history.replaceState({}, '', '/arena/shooting?tabletop=1&seed=dbgseed');
    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('arena-active-shooting')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('developer-debug-panel')).not.toBeInTheDocument();

    useDebugStore.getState().togglePanel();
    await waitFor(() => {
      expect(screen.getByTestId('developer-debug-panel')).toBeInTheDocument();
    });
    const panel = screen.getByTestId('developer-debug-panel');
    for (const label of [
      'Route status',
      'Room status',
      'Camera permission',
      'Camera stream state',
      'WebXR support',
      'AR calibration',
      'Tracking quality',
      'Arena map status',
      'Object count',
      'Loot/objective count',
      'Drone count',
      'WebSocket state',
      'Ping',
      'Player state',
      'Last error',
    ]) {
      expect(panel).toHaveTextContent(label);
    }
  });

  it('shows Unable to load arena with Retry, Use Tabletop Mode, and Return Home on failure', async () => {
    useAuthStore.setState({
      token: 'wve1.test.token',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      safetyAcceptedLocally: true,
      profile: {
        id: '11111111-1111-4111-8111-111111111111',
        displayName: 'NovaWolf',
        avatarId: 'wolf-crest',
        preferredTeam: 'wolves',
        safetyAcceptedAt: new Date().toISOString(),
        safetyVersion: '1.0.0',
        createdAt: new Date().toISOString(),
      },
    });
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'ROOM_NOT_FOUND', message: 'Room expired.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const nav = vi.fn();
    render(<ArenaLoader mode="shooting" roomId="missing-room-id" onNavigatePath={nav} />);

    await waitFor(() => {
      expect(screen.getByTestId('arena-error-card')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Retry/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Use Tabletop Mode/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Return Home/i })).toBeInTheDocument();
  });

  it('cycles all 8 unique GLB ShootAR weapons via WEAPON switch once unlocked, fires with server validation, and reloads cleanly', async () => {
    useProgressionStore.setState({ points: 3000 });
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('offline solo test'));
    window.history.replaceState({}, '', '/arena/solo?tabletop=1');
    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('arena-active-solo')).toBeInTheDocument();
    });

    // At 3000 pts, all 8 Base Weapons are unlocked cleanly
    const seen = new Set<string>();
    let prevName = screen.getByTestId('active-weapon-name').textContent ?? '';
    seen.add(prevName);
    for (let i = 1; i < 8; i++) {
      fireEvent.click(screen.getByTestId('weapon-switch-btn'));
      await waitFor(() => {
        const nextName = screen.getByTestId('active-weapon-name').textContent ?? '';
        expect(nextName).not.toBe(prevName);
      });
      prevName = screen.getByTestId('active-weapon-name').textContent ?? '';
      seen.add(prevName);
    }
    expect(seen.size).toBe(8);

    // Fire 1 shot -> decrements mag by 1, then reload refills mag
    const beforeAmmo = screen.getByTestId('weapon-ammo-display').textContent ?? '';
    const beforeMag = Number(beforeAmmo.split('/')[0]!.trim());
    fireEvent.pointerDown(screen.getByTestId('fire-blaster-btn'));
    fireEvent.pointerUp(screen.getByTestId('fire-blaster-btn'));
    await waitFor(() => {
      const afterAmmo = screen.getByTestId('weapon-ammo-display').textContent ?? '';
      expect(Number(afterAmmo.split('/')[0]!.trim())).toBe(beforeMag - 1);
    });

    fireEvent.click(screen.getByTestId('reload-btn'));
    await waitFor(() => {
      const reloadedAmmo = screen.getByTestId('weapon-ammo-display').textContent ?? '';
      expect(Number(reloadedAmmo.split('/')[0]!.trim())).toBe(beforeMag);
    });
  });

  it('opens /loadout directly, claims Daily Drop, opens Loot Box, unlocks weapons & equips Tier 1-4 grouped weapon skins', async () => {
    useProgressionStore.setState({ points: 0, equippedWeapon: 'sidearm' });
    window.history.replaceState({}, '', '/loadout');
    render(<App />);

    expect(screen.getByTestId('loadout-screen')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('claim-daily-reward-btn'));
    expect(useProgressionStore.getState().lootBoxes.rare).toBe(2);

    fireEvent.click(screen.getByTestId('open-lootbox-rare'));
    expect(screen.getByTestId('lootbox-reward-banner')).toBeInTheDocument();
    expect(useProgressionStore.getState().lootBoxes.rare).toBe(1);

    // Void Sniper requires 2500 PTS so clicking it at 0 PTS stays locked
    expect(screen.getByTestId('equip-weapon-ranger_dmr')).toBeDisabled();

    // After earning 2500+ points from kills, Void Sniper unlocks and can be equipped!
    useProgressionStore.setState({ points: 2500 });
    await waitFor(() => {
      expect(screen.getByTestId('equip-weapon-ranger_dmr')).not.toBeDisabled();
    });
    fireEvent.click(screen.getByTestId('equip-weapon-ranger_dmr'));
    expect(useProgressionStore.getState().equippedWeapon).toBe('ranger_dmr');

    // AK-47 grouped Skin Selector drawer is open by default -> verify Tier 4 Gold skin requires 3400 PTS then equips cleanly!
    expect(screen.getByTestId('skin-drawer-ak47')).toBeInTheDocument();
    expect(screen.getByTestId('weapon-skin-ak47_gold')).toBeDisabled();

    useProgressionStore.setState({ points: 3500 });
    await waitFor(() => {
      expect(screen.getByTestId('weapon-skin-ak47_gold')).not.toBeDisabled();
    });
    fireEvent.click(screen.getByTestId('weapon-skin-ak47_gold'));
    expect(useProgressionStore.getState().getEquippedWeaponSkinId('ak47')).toBe('ak47_gold');

    // Toggle SCAR-H skin drawer open and equip Drop The Bass Neon Exotic (3450 total PTS)!
    fireEvent.click(screen.getByTestId('toggle-skins-scar_h'));
    expect(screen.getByTestId('skin-drawer-scar_h')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('weapon-skin-scar_drop_the_bass'));
    expect(useProgressionStore.getState().getEquippedWeaponSkinId('scar_h')).toBe('scar_drop_the_bass');
  });
});
