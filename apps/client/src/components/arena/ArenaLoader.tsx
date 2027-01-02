import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Compass,
  Crosshair,
  Eye,
  EyeOff,
  Home,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  RotateCw,
  ShieldAlert,
  SwitchCamera,
  Target,
  Trophy,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import {
  applyArenaIntent,
  createInitialPlayerRuntime,
  generateDeterministicArenaMap,
  getUnlockedWeaponsForPoints,
  getWeaponSkinById,
  ALL_WEAPON_IDS,
  WEAPONS,
  type ArenaIntentRequest,
  type ArenaMode,
  type ArenaSessionState,
  type MatchResultsSummary,
  type WeaponId,
  type WeaponState,
} from '@wve/shared';
import { apiClient, ApiError } from '../../lib/api';
import { runTimedEffect } from '../../lib/effectPipeline';
import {
  enterBrowserFullscreenSync,
  exitBrowserFullscreen,
  isBrowserFullscreen,
  lockMobileFullscreenViewport,
} from '../../lib/fullscreen';
import { detectArCapabilities, type ArCapabilities } from '../../lib/capabilities';
import { useCameraStream } from '../../hooks/useCameraStream';
import { useDeviceGyro } from '../../hooks/useDeviceGyro';
import { useVisionTracker } from '../../hooks/useVisionTracker';
import { useArCalibration } from '../../ar/arCalibration';
import { useAuthStore } from '../../store/useAuthStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useHudLayoutStore } from '../../store/useHudLayoutStore';
import { useSafetyStore } from '../../store/useSafetyStore';
import { useDebugStore } from '../../store/useDebugStore';
import { useMatchResultsStore } from '../../store/useMatchResultsStore';
import { BLASTER_SKINS, useProgressionStore } from '../../store/useProgressionStore';
import { audioManager } from '../../audio/AudioManager';
import { killAnnouncerAudio } from '../../audio/KillAnnouncerAudio';
import { preloadWeaponAndHandGlbs } from '../../engine/weaponModels';
import { TargetCombatManager } from '../../vision/TargetCombatManager';
import { syncCanvasDpr } from '../../vision/CoordinateMapper';
import {
  resolveKillStreakTier,
  type DamageOutcome,
  type HitResult,
  type WeaponCombatProfile,
} from '../../vision/types';
import { BloodVfxSystem } from '../../vfx/BloodVfxSystem';
import { ImmunityShineRenderer } from '../../vfx/ImmunityShineRenderer';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { GlassButton, GlassIconButton, GlassPanel } from '../glass/LiquidGlass';
import { DeveloperDebugPanel } from '../debug/DeveloperDebugPanel';
import { VisionDebugOverlay } from '../VisionDebugOverlay';
import {
  LightWarsCanvas3D,
  type ActiveArDrone,
  type AimedTargetReadout,
} from './LightWarsCanvas3D';

type LoaderPhase =
  | 'loading_arena'
  | 'connecting_room'
  | 'loading_map'
  | 'preparing_camera'
  | 'camera_prompt'
  | 'calibrating'
  | 'playing'
  | 'error';

export interface ArenaLoaderProps {
  mode: ArenaMode;
  roomId?: string | null;
  seedOverride?: string | null;
  forceTabletop?: boolean;
  onNavigatePath: (path: string) => void;
}

const MODE_TITLES: Record<ArenaMode, { title: string; requiresCameraFirst: boolean }> = {
  solo: { title: 'SHOOTAR SOLO', requiresCameraFirst: false },
  shooting: { title: 'SHOOTAR RANGE', requiresCameraFirst: false },
  battle_royale: { title: 'SHOOTAR ROYALE', requiresCameraFirst: false },
  ar_camera: { title: 'SHOOTAR AR DUEL', requiresCameraFirst: true },
};

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return runTimedEffect(() => promise, ms, label);
}

export function ArenaLoader({
  mode,
  roomId = null,
  seedOverride = null,
  forceTabletop = false,
  onNavigatePath,
}: ArenaLoaderProps) {
  const { token, profile, setSession: setAuthSession } = useAuthStore();
  const settings = useSettingsStore((s) => s.settings);
  const hudLayout = useHudLayoutStore((s) => s.layout);
  const {
    equippedWeapon,
    equippedSkinId,
    points,
    awardKillPoints,
    awardMatchProgress,
    getEquippedWeaponSkinId,
  } = useProgressionStore();
  const {
    matchPaused,
    labelsHidden,
    triggerSafetyPause,
    resumeFromSafetyPause,
    toggleHideLabels,
    stopCameraImmediate,
  } = useSafetyStore();
  const { setDebug, panelOpen: debugOpen } = useDebugStore();
  const setLastResults = useMatchResultsStore((s) => s.setLastResults);

  const camera = useCameraStream(settings.cameraQuality);
  const gyro = useDeviceGyro(settings.gyroEnabled, settings.gyroScale);
  const calibration = useArCalibration();
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const activeSkin = useMemo(
    () => BLASTER_SKINS.find((s) => s.id === equippedSkinId) ?? BLASTER_SKINS[0]!,
    [equippedSkinId],
  );

  const [phase, setPhase] = useState<LoaderPhase>('loading_arena');
  const [statusLabel, setStatusLabel] = useState('Loading…');
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<ArCapabilities | null>(null);
  const [renderMode, setRenderMode] = useState<'webxr' | 'camera_overlay' | 'tabletop'>(
    forceTabletop || settings.preferredArMode === 'tabletop'
      ? 'tabletop'
      : mode === 'ar_camera'
        ? 'camera_overlay'
        : settings.preferredArMode,
  );
  const [session, setSession] = useState<ArenaSessionState | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [offlineLocalMode, setOfflineLocalMode] = useState(false);

  const [connectionState, setConnectionState] = useState<'connected' | 'reconnecting'>('connected');
  const [pingMs, setPingMs] = useState<number>(24);
  const [trackingLost, setTrackingLost] = useState(false);
  const [calibrationConfirmed, setCalibrationConfirmed] = useState(false);
  const [outsidePlayArea, setOutsidePlayArea] = useState(false);

  const [isLandscape, setIsLandscape] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > window.innerHeight : false,
  );

  // Desktop touch-pan fallback look orientation (on mobile, gyro.quaternionRef + accelerometer drive full 3D AR/VR motion!)
  const [yawRad, setYawRad] = useState(0);
  const [pitchRad, setPitchRad] = useState(0);
  const [weaponState, setWeaponState] = useState<WeaponState>('idle');
  const [fireFlashTick, setFireFlashTick] = useState(0);
  const [reloadTriggerTick, setReloadTriggerTick] = useState(0);
  const [reloadKind, setReloadKind] = useState<'tactical' | 'empty'>('tactical');
  const [sniperHoldingScope, setSniperHoldingScope] = useState(false);
  const [manualScopeHeld, setManualScopeHeld] = useState(false);
  const [damageVignette, setDamageVignette] = useState(false);
  const [hitFlash, setHitFlash] = useState(false);
  const [cameraSwitchedToOwned, setCameraSwitchedToOwned] = useState(false);

  // Zero-rerender 60-FPS refs for MediaPipe combat, 5s golden immunity outline shine,
  // object-pooled Blood VFX (ZERO text), and per-gun nozzle aim convergence
  const vfxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bloodVfxRef = useRef<BloodVfxSystem>(new BloodVfxSystem());
  const immunityShineRef = useRef<ImmunityShineRenderer>(new ImmunityShineRenderer());
  const combatManagerRef = useRef<TargetCombatManager>(new TargetCombatManager());
  const fireAimContextRef = useRef<{ humanHit: HitResult | null; burstIndex: number }>({
    humanHit: null,
    burstIndex: 0,
  });
  const lastShotMsRef = useRef<number>(0);
  // Monotonic match kill counter + unified performance streak across ALL targets (Live Humans + Drones + PvP Peers)
  const [matchKills, setMatchKills] = useState(0);
  const matchKillsRef = useRef(0);
  const lastKnownDeathsRef = useRef(0);
  const handleFireRef = useRef<((opts?: { scoped?: boolean }) => Promise<void>) | null>(null);
  const manualScopeHeldRef = useRef(false);
  manualScopeHeldRef.current = manualScopeHeld;
  const unifiedStreakRef = useRef<{
    multiKillCount: number;
    spreeCount: number;
    lastKillTs: number;
    totalKills: number;
  }>({
    multiKillCount: 0,
    spreeCount: 0,
    lastKillTs: 0,
    totalKills: 0,
  });

  const recordAndAnnounceUnifiedKill = useCallback(
    (params: { isHeadshot: boolean; nowMs?: number }) => {
      const ts = params.nowMs ?? performance.now();
      const st = unifiedStreakRef.current;
      const isFirstBlood = st.totalKills === 0;
      st.multiKillCount =
        st.lastKillTs > 0 && ts - st.lastKillTs <= 15_000 ? st.multiKillCount + 1 : 1;
      st.spreeCount += 1;
      st.lastKillTs = ts;
      st.totalKills += 1;

      matchKillsRef.current += 1;
      setMatchKills(matchKillsRef.current);

      const rank = Math.max(st.multiKillCount, st.spreeCount);
      const tier = resolveKillStreakTier(rank, isFirstBlood);
      killAnnouncerAudio.announceKill({
        isHeadshot: params.isHeadshot,
        streakTier: tier,
      });
      return tier;
    },
    [],
  );

  const handleVisionFrameSync = useCallback(
    (targets: import('../../vision/types').TrackedTarget[], nowMs: number, dtSec: number) => {
      combatManagerRef.current.syncTargets(targets, nowMs, dtSec);
    },
    [],
  );

  const vision = useVisionTracker({
    videoRef,
    initialFacingMode: 'environment',
    // Pre-warm MediaPipe Pose + FaceDetector right during calibration so live human detection is 100% READY on frame 1!
    autoStart:
      (phase === 'calibrating' || phase === 'playing') &&
      renderMode !== 'tabletop' &&
      (camera.active || cameraSwitchedToOwned),
    externalStream: cameraSwitchedToOwned ? null : camera.stream,
    onTargetsUpdated: handleVisionFrameSync,
  });

  // Preload studio-mastered MP3 elimination/streak announcer clips as soon as arena mounts
  useEffect(() => {
    if (phase === 'camera_prompt' || phase === 'calibrating' || phase === 'playing') {
      void killAnnouncerAudio.preloadClips();
    }
  }, [phase]);

  // Sync procedural audio-only kill/headshot/streak announcer volumes with player settings
  useEffect(() => {
    killAnnouncerAudio.applyVolumes({
      master: settings.audioMasterVolume,
      sfx: settings.audioSfxVolume,
      announcer: settings.audioAnnouncerVolume,
      muted: settings.audioMuted,
    });
  }, [
    settings.audioMasterVolume,
    settings.audioSfxVolume,
    settings.audioAnnouncerVolume,
    settings.audioMuted,
  ]);

  // Dedicated 60-FPS Canvas 2D loop: 5-second golden immunity outline shine + object-pooled
  // Blood VFX, Bloody Blast, Drone Sparks & Crosshair Hitmarker (ZERO text, ZERO React re-renders!)
  useEffect(() => {
    if (phase !== 'playing') return;
    const canvas = vfxCanvasRef.current;
    if (!canvas) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      return;
    }
    if (!ctx) return;

    let rafId = 0;
    let prevMs = performance.now();
    let wasDirty = true;

    const frame = (nowMs: number) => {
      rafId = requestAnimationFrame(frame);
      const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - prevMs) / 1000));
      prevMs = nowMs;

      const targets = vision.targetsRef.current;
      const hasWork =
        immunityShineRef.current.hasActiveEffects(targets, nowMs) ||
        bloodVfxRef.current.hasActiveEffects();

      // Skip full-screen clear/draw completely when idle (0.0ms Canvas2D overhead!)
      if (!hasWork && !wasDirty) return;

      const { viewW, viewH } = syncCanvasDpr(canvas, ctx!, 1.5);
      ctx!.clearRect(0, 0, viewW, viewH);
      if (hasWork) {
        immunityShineRef.current.render(ctx!, dtSec, targets, nowMs);
        bloodVfxRef.current.render(ctx!, dtSec, viewW, viewH, targets, nowMs);
        wasDirty = true;
      } else {
        wasDirty = false;
      }
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [phase, vision.targetsRef]);

  const [dronesDefeatedCount, setDronesDefeatedCount] = useState(0);
  const [bossDefeated, setBossDefeated] = useState(false);
  const lastSeenDamageTsRef = useRef<number>(0);
  const lastSeenCombatEventSeqRef = useRef<number>(0);
  const scopeReadyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [hitImpactEvent, setHitImpactEvent] = useState<{
    id: string;
    tick: number;
    position: { x: number; y: number; z: number };
    color: number;
  } | null>(null);
  const [explosionEvent, setExplosionEvent] = useState<{
    id: string;
    tick: number;
    position: { x: number; y: number; z: number };
    color: number;
  } | null>(null);

  const [aimedTarget, setAimedTarget] = useState<AimedTargetReadout | null>(null);
  const [scoreboardOpen, setScoreboardOpen] = useState(false);

  const dragRef = useRef<{ active: boolean; pointerId: number | null; x: number; y: number }>({
    active: false,
    pointerId: null,
    x: 0,
    y: 0,
  });
  const effectiveYaw = yawRad + gyro.yawOffsetRad;
  const effectivePitch = Math.max(-0.68, Math.min(0.68, pitchRad + gyro.pitchOffsetRad));
  const yawRef = useRef(effectiveYaw);
  yawRef.current = effectiveYaw;

  const fireHoldTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const seqRef = useRef(0);
  const loadAttemptRef = useRef(0);
  const lastMoveSyncRef = useRef(0);

  useEffect(() => {
    const updateOrient = () => setIsLandscape(window.innerWidth > window.innerHeight);
    window.addEventListener('resize', updateOrient);
    window.addEventListener('orientationchange', updateOrient);
    return () => {
      window.removeEventListener('resize', updateOrient);
      window.removeEventListener('orientationchange', updateOrient);
    };
  }, []);

  // Attach live rear camera stream behind HUD
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (camera.stream) {
      vid.muted = true;
      vid.playsInline = true;
      vid.setAttribute('playsinline', 'true');
      vid.srcObject = camera.stream;
      const playRes = vid.play?.();
      if (playRes && typeof playRes.catch === 'function') {
        void playRes.catch(() => {});
      }
    } else {
      vid.srcObject = null;
    }
  }, [camera.stream, phase, renderMode]);

  // Lock root mobile viewport while calibrating/playing so browser URL bar & tabs stay hidden
  useEffect(() => {
    const active = phase === 'calibrating' || phase === 'playing';
    lockMobileFullscreenViewport(active);
    if (active) {
      enterBrowserFullscreenSync();
    }
    return () => {
      lockMobileFullscreenViewport(false);
    };
  }, [phase]);

  useEffect(() => {
    return () => {
      lockMobileFullscreenViewport(false);
      void exitBrowserFullscreen();
    };
  }, []);

  // Real-time Physical Movement Loop: driven strictly by Device Accelerometer + Camera Orientation (NO JOYSTICK!)
  useEffect(() => {
    if (phase !== 'playing' || matchPaused) return;

    const motionTick = setInterval(() => {
      const { dx, dz } = gyro.consumeWorldMoveDelta();
      if (Math.hypot(dx, dz) < 0.004) return;

      setSession((prev) => {
        if (!prev || !playerId || !prev.players[playerId]) return prev;
        const p = prev.players[playerId]!;
        const nx = p.position.x + dx;
        const nz = p.position.z + dz;
        const hardMaxR = prev.arenaMap.boundary.radiusMeters + 1.5;
        const dist = Math.hypot(nx, nz);
        const clampedX = dist > hardMaxR ? (nx / dist) * hardMaxR : nx;
        const clampedZ = dist > hardMaxR ? (nz / dist) * hardMaxR : nz;

        setOutsidePlayArea(
          Math.hypot(clampedX, clampedZ) > prev.arenaMap.boundary.safeZoneCurrentRadiusMeters,
        );

        return {
          ...prev,
          players: {
            ...prev.players,
            [playerId]: {
              ...p,
              position: { x: Number(clampedX.toFixed(2)), y: 0, z: Number(clampedZ.toFixed(2)) },
              headingYawRad: Number(yawRef.current.toFixed(3)),
            },
          },
        };
      });
    }, 33);

    return () => clearInterval(motionTick);
  }, [phase, matchPaused, playerId, gyro]);

  const player = session && playerId ? session.players[playerId] ?? null : null;
  const map = session?.arenaMap ?? null;
  const isPrivatePvp =
    Boolean(roomId) ||
    session?.matchMode === 'PRIVATE_1V1' ||
    session?.matchMode === 'PRIVATE_SQUAD' ||
    session?.matchMode === 'TEAM_PVP' ||
    session?.matchMode === 'FREE_FOR_ALL' ||
    session?.aiEnabled === false ||
    map?.aiEnabled === false;

  // STRICT RULE: ZERO AI DRONES in PRIVATE_1V1 / PRIVATE_SQUAD or whenever server sets aiEnabled=false!
  const activeDrones: ActiveArDrone[] = useMemo(() => {
    if (isPrivatePvp || !map?.drones || map.drones.length === 0) return [];
    return map.drones.map((d) => ({
      id: d.id,
      kind: d.kind,
      name: d.name,
      hp: d.hp,
      maxHp: d.maxHp,
      shield: d.shield,
      maxShield: d.maxShield,
      orbitAngle: d.orbitAngle,
      orbitRadius: d.orbitRadius,
      orbitSpeed: d.orbitSpeed,
      heightY: d.heightY,
      attackCharge: d.movementState === 'engage' ? 0.65 : 0.15,
      stunnedUntilTs: d.movementState === 'stunned' ? Date.now() + 2000 : 0,
      eliminated: d.movementState === 'despawned' || d.respawnAtTs !== null || d.hp <= 0,
    }));
  }, [isPrivatePvp, map?.drones]);

  const peerPlayers = useMemo(() => {
    if (!session || !playerId) return [];
    return Object.values(session.players).filter((p) => p.playerId !== playerId);
  }, [session, playerId]);

  // Populate all 15 Developer Debug Panel telemetry fields (skipped entirely unless panel is open!)
  useEffect(() => {
    if (!debugOpen && !settings.developerDebugEnabled) return;
    const availLoot = map ? map.lootItems.filter((l) => !l.collectedAtTs).length : 0;
    const liveDrones = activeDrones.filter((d) => !d.eliminated).length;
    const totalObjects = map
      ? map.spawnPoints.length +
        map.coverVolumes.length +
        map.lootItems.length +
        map.checkpoints.length +
        map.objectives.length +
        (map.drones?.length ?? 0)
      : 0;
    const routeSlug =
      mode === 'battle_royale'
        ? 'battle-royale'
        : mode === 'ar_camera'
          ? 'ar-camera'
          : mode === 'solo'
            ? 'solo'
            : 'shooting';
    const trackingQuality =
      renderMode === 'tabletop'
        ? 'tabletop_sim'
        : trackingLost
          ? 'lost'
          : gyro.enabled
            ? 'good (360° accel+gyro)'
            : camera.active
              ? 'fair (touch look)'
              : 'uncalibrated';

    setDebug({
      routeStatus: `active (/arena/${routeSlug})`,
      roomStatus: roomId ? `room (${roomId.slice(0, 8)})` : `solo/${mode}`,
      cameraPermission: camera.permission,
      cameraStreamState: camera.active ? 'live' : renderMode === 'tabletop' ? 'tabletop_sim' : 'stopped',
      webxrSupport: capabilities
        ? capabilities.webxrImmersiveArSupported
          ? 'immersive-ar'
          : capabilities.hasGetUserMedia
            ? 'camera+imu'
            : 'tabletop'
        : 'checking',
      arCalibrationStatus:
        renderMode === 'tabletop'
          ? 'tabletop'
          : `${calibration.state}${calibration.origin ? ` (conf ${Math.round(calibration.origin.confidence * 100)}%)` : ''}`,
      trackingQuality,
      arenaMapStatus: map
        ? `seed ${map.seed} · vision:${vision.isReady ? vision.metricsRef.current.activeDelegate : vision.isLoading ? 'loading' : 'idle'}`
        : phase,
      objectCount: `${vision.targetsRef.current.length} live humans · ${totalObjects} objs`,
      lootObjectiveCount: map
        ? `${availLoot} loot · ${vision.metricsRef.current.inferenceMs.toFixed(0)}ms CV`
        : '0',
      droneCount: `${liveDrones}/${activeDrones.length}`,
      wsConnectionState: offlineLocalMode ? 'local' : connectionState,
      pingMs: offlineLocalMode ? '0 ms' : `${pingMs} ms`,
      playerState: player ? `HP ${player.hp} · ${player.points} PTS` : 'unloaded',
      lastError: errorDetail ?? camera.errorMessage ?? vision.error,
    });
  }, [
    mode,
    roomId,
    map,
    activeDrones,
    renderMode,
    trackingLost,
    gyro.enabled,
    camera.active,
    camera.permission,
    camera.errorMessage,
    vision.isReady,
    vision.isLoading,
    vision.error,
    vision.targetsRef,
    vision.metricsRef,
    capabilities,
    calibrationConfirmed,
    phase,
    offlineLocalMode,
    connectionState,
    pingMs,
    player,
    errorDetail,
    setDebug,
    debugOpen,
    settings.developerDebugEnabled,
  ]);

  const buildLocalFallbackSession = useCallback(
    (activeProfile: { id: string; displayName: string; preferredTeam: 'wolves' | 'eagles' | 'any' }) => {
      const seed = seedOverride ?? (mode === 'solo' ? 'shootar-free-roam-v1' : `local-${mode}-seed`);
      const isRoomMatch = Boolean(roomId);
      const matchMode = isRoomMatch
        ? ('PRIVATE_1V1' as const)
        : mode === 'battle_royale'
          ? ('BATTLE_ROYALE' as const)
          : ('SOLO_TRAINING' as const);
      const generatedMap = generateDeterministicArenaMap({
        id: isRoomMatch
          ? `room-${roomId}`
          : mode === 'solo'
            ? 'public-free-roam-shootar'
            : `local-${mode}-${seed}`,
        mode,
        seed,
        roomId,
        matchMode,
        aiEnabled: !isRoomMatch,
      });
      const now = Date.now();
      const basePlayer = createInitialPlayerRuntime({
        playerId: activeProfile.id,
        displayName: activeProfile.displayName,
        team: activeProfile.preferredTeam === 'eagles' ? 'eagles' : 'wolves',
        map: generatedMap,
      });
      const unlocked = getUnlockedWeaponsForPoints(useProgressionStore.getState().points);
      const startLoadout = Array.from(
        new Set<WeaponId>(
          mode === 'shooting'
            ? [...ALL_WEAPON_IDS]
            : [...unlocked, ...(unlocked.includes(equippedWeapon) ? [] : [equippedWeapon])],
        ),
      );
      basePlayer.loadout = startLoadout;
      basePlayer.activeWeapon = startLoadout.includes(equippedWeapon)
        ? equippedWeapon
        : startLoadout[0] ?? 'sidearm';
      basePlayer.ammoInMag = WEAPONS[basePlayer.activeWeapon].magazineCells;
      const missionTarget = mode === 'battle_royale' || mode === 'solo' ? 25 : 7;
      return {
        arenaMap: generatedMap,
        matchMode,
        missionType: 'eliminations',
        missionTarget,
        aiEnabled: !isRoomMatch,
        teamSize: isRoomMatch ? 1 : 4,
        maxPlayers: isRoomMatch ? 2 : 16,
        playerCombat: true,
        scores: { wolves: 0, eagles: 0, scoreLimit: missionTarget },
        teamStats: {
          wolves: { kills: 0, headshots: 0, damage: 0, objectives: 0, score: 0 },
          eagles: { kills: 0, headshots: 0, damage: 0, objectives: 0, score: 0 },
        },
        winnerTeam: null,
        winnerPlayerId: null,
        winnerDisplayName: null,
        leaderboardRecorded: false,
        matchState: 'active' as ArenaSessionState['matchState'],
        startedAtTs: now,
        endsAtTs: now + 600_000,
        players: {
          [activeProfile.id]: basePlayer,
        },
        cvTargets: {},
        lastCombatEvent: null,
      };
    },
    [mode, roomId, seedOverride, equippedWeapon],
  );

  const runLoadSequence = useCallback(async () => {
    const attempt = ++loadAttemptRef.current;
    setErrorDetail(null);
    setTrackingLost(false);
    setCalibrationConfirmed(false);
    setOfflineLocalMode(false);
    matchKillsRef.current = 0;
    setMatchKills(0);
    lastKnownDeathsRef.current = 0;
    unifiedStreakRef.current = {
      multiKillCount: 0,
      spreeCount: 0,
      lastKillTs: 0,
      totalKills: 0,
    };
    combatManagerRef.current.reset();
    setPhase('loading_arena');
    setStatusLabel('Loading…');

    try {
      let activeToken = token;
      let activeProfile = profile;
      if (!activeToken || !activeProfile) {
        try {
          const guest = await withTimeout(
            apiClient.createSession({
              displayName: `Agent${Math.floor(10 + Math.random() * 89)}`,
              avatarId: 'wolf-crest',
              preferredTeam: 'wolves',
              safetyBriefingAccepted: true,
              safetyVersion: '1.0.0',
            }),
            6000,
            'Session',
          );
          if (attempt !== loadAttemptRef.current) return;
          setAuthSession(guest.token, guest.expiresAt, guest.profile);
          activeToken = guest.token;
          activeProfile = guest.profile;
        } catch {
          const localId = `guest-${Math.random().toString(36).slice(2, 10)}`;
          activeProfile = {
            id: localId,
            displayName: 'Agent',
            avatarId: 'wolf-crest',
            preferredTeam: 'wolves',
            safetyAcceptedAt: new Date().toISOString(),
            safetyVersion: '1.0.0',
            createdAt: new Date().toISOString(),
          };
          setOfflineLocalMode(true);
        }
      }

      if (roomId) {
        setPhase('connecting_room');
        setStatusLabel('Connecting…');
      }

      setPhase('loading_map');
      setStatusLabel('Loading arena…');

      let loadedSession: ArenaSessionState;
      let loadedPlayerId = activeProfile.id;

      if (activeToken) {
        try {
          const tStart = performance.now();
          const res = await withTimeout(
            apiClient.createOrJoinArenaSession(activeToken, {
              mode,
              roomId: roomId ?? undefined,
              seed: seedOverride ?? undefined,
              team: mode === 'solo' ? undefined : activeProfile.preferredTeam === 'eagles' ? 'eagles' : 'wolves',
            }),
            8000,
            'Arena map',
          );
          setPingMs(Math.max(8, Math.round(performance.now() - tStart)));
          loadedSession = res.session;
          loadedPlayerId = res.playerId;
        } catch (apiErr) {
          if (apiErr instanceof ApiError && apiErr.status === 401) {
            try {
              const refreshed = await withTimeout(
                apiClient.createSession({
                  displayName: activeProfile.displayName || 'Agent',
                  avatarId: activeProfile.avatarId || 'wolf-crest',
                  preferredTeam: activeProfile.preferredTeam || 'wolves',
                  safetyBriefingAccepted: true,
                  safetyVersion: '1.0.0',
                }),
                5000,
                'Session refresh',
              );
              setAuthSession(refreshed.token, refreshed.expiresAt, refreshed.profile);
              const retryRes = await withTimeout(
                apiClient.createOrJoinArenaSession(refreshed.token, {
                  mode,
                  roomId: roomId ?? undefined,
                  seed: seedOverride ?? undefined,
                }),
                6000,
                'Arena retry',
              );
              loadedSession = retryRes.session;
              loadedPlayerId = retryRes.playerId;
            } catch {
              setOfflineLocalMode(true);
              loadedSession = buildLocalFallbackSession(activeProfile);
            }
          } else if (apiErr instanceof ApiError && (apiErr.status === 403 || apiErr.status === 404)) {
            throw apiErr;
          } else {
            setOfflineLocalMode(true);
            loadedSession = buildLocalFallbackSession(activeProfile);
          }
        }
      } else {
        loadedSession = buildLocalFallbackSession(activeProfile);
      }

      if (attempt !== loadAttemptRef.current) return;

      if (!loadedSession.arenaMap || loadedSession.arenaMap.spawnPoints.length === 0) {
        throw new Error('Arena failed validation.');
      }

      // STRICT SERVER-AUTHORITATIVE AI RULE: NEVER inject drones when aiEnabled === false or in Team PvP / Free-for-All!
      const serverDisablesAi =
        Boolean(roomId) ||
        loadedSession.aiEnabled === false ||
        loadedSession.matchMode === 'PRIVATE_1V1' ||
        loadedSession.matchMode === 'PRIVATE_SQUAD' ||
        loadedSession.matchMode === 'TEAM_PVP' ||
        loadedSession.matchMode === 'FREE_FOR_ALL' ||
        loadedSession.arenaMap.aiEnabled === false;

      if (serverDisablesAi) {
        loadedSession.aiEnabled = false;
        loadedSession.arenaMap.aiEnabled = false;
        loadedSession.arenaMap.drones = [];
        loadedSession.arenaMap.targets = [];
      }

      const myRuntime = loadedSession.players[loadedPlayerId];
      let pendingWeaponSync: WeaponId | null = null;
      if (myRuntime) {
        const serverInitialWeapon = myRuntime.activeWeapon;
        setYawRad(myRuntime.headingYawRad ?? 0);
        const urlWeaponParam =
          typeof window !== 'undefined'
            ? (new URLSearchParams(window.location.search).get('weapon') as WeaponId | null)
            : null;
        const unlockedWeapons = getUnlockedWeaponsForPoints(useProgressionStore.getState().points);
        const allowedLoadout = Array.from(
          new Set<WeaponId>(
            mode === 'shooting'
              ? [...ALL_WEAPON_IDS]
              : [
                  ...unlockedWeapons,
                  ...(urlWeaponParam && ALL_WEAPON_IDS.includes(urlWeaponParam)
                    ? [urlWeaponParam]
                    : []),
                ],
          ),
        );
        myRuntime.loadout = allowedLoadout;
        const preferredStartWeapon: WeaponId =
          urlWeaponParam && ALL_WEAPON_IDS.includes(urlWeaponParam)
            ? urlWeaponParam
            : allowedLoadout.includes(equippedWeapon)
              ? equippedWeapon
              : allowedLoadout[0] ?? 'sidearm';
        myRuntime.activeWeapon = preferredStartWeapon;
        myRuntime.ammoInMag = WEAPONS[preferredStartWeapon].magazineCells;
        if (preferredStartWeapon !== serverInitialWeapon) {
          pendingWeaponSync = preferredStartWeapon;
        }
      }

      setSession(loadedSession);
      setPlayerId(loadedPlayerId);

      // Keep server-authoritative weapon aligned with ?weapon= / equipped loadout so syncTick never reverts it
      if (pendingWeaponSync && activeToken && loadedSession.arenaMap.id && !loadedSession.arenaMap.id.startsWith('local-')) {
        seqRef.current += 1;
        void apiClient
          .sendArenaIntent(activeToken, loadedSession.arenaMap.id, {
            type: 'weaponSwitchIntent',
            weaponId: pendingWeaponSync,
            seq: seqRef.current,
            clientTs: Date.now(),
          })
          .catch(() => {
            // Non-blocking: local viewmodel already reflects preferredStartWeapon
          });
      }

      setPhase('preparing_camera');
      const caps = await detectArCapabilities();
      if (attempt !== loadAttemptRef.current) return;
      setCapabilities(caps);

      const wantsTabletop =
        forceTabletop ||
        settings.preferredArMode === 'tabletop' ||
        (!MODE_TITLES[mode].requiresCameraFirst && caps.recommendedMode === 'tabletop');

      if (wantsTabletop) {
        setRenderMode('tabletop');
        setCalibrationConfirmed(true);
        setPhase('playing');
      } else {
        setRenderMode(
          caps.webxrImmersiveArSupported && settings.preferredArMode === 'webxr'
            ? 'webxr'
            : 'camera_overlay',
        );
        setPhase('camera_prompt');
      }
    } catch (err) {
      if (attempt !== loadAttemptRef.current) return;
      setErrorDetail(err instanceof Error ? err.message : 'Unable to load arena.');
      setPhase('error');
    }
  }, [
    token,
    profile,
    setAuthSession,
    mode,
    roomId,
    seedOverride,
    forceTabletop,
    settings.preferredArMode,
    equippedWeapon,
    buildLocalFallbackSession,
  ]);

  useEffect(() => {
    void runLoadSequence();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, roomId, seedOverride]);

  const sendIntent = useCallback(
    async (intent: Omit<ArenaIntentRequest, 'seq' | 'clientTs'>) => {
      if (!session || !playerId) return null;
      if (
        (connectionState === 'reconnecting' || trackingLost || outsidePlayArea) &&
        (intent.type === 'fireIntent' || intent.type === 'pickupIntent')
      ) {
        return null;
      }

      seqRef.current += 1;
      const curPos = session.players[playerId]?.position;
      const fullIntent: ArenaIntentRequest = {
        ...intent,
        playerPosition: intent.playerPosition ?? curPos,
        headingYawRad: Number(yawRef.current.toFixed(3)),
        seq: seqRef.current,
        clientTs: Date.now(),
      };

      if (!offlineLocalMode && token) {
        try {
          const t0 = performance.now();
          const res = await apiClient.sendArenaIntent(token, session.arenaMap.id, fullIntent);
          setPingMs(Math.max(8, Math.round(performance.now() - t0)));
          setSession(res.session);
          return res;
        } catch (err) {
          if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
            return null;
          }
          setConnectionState('reconnecting');
          audioManager.playEvent('system.reconnecting');
          return null;
        }
      }

      const cloned: ArenaSessionState = JSON.parse(JSON.stringify(session)) as ArenaSessionState;
      const outcome = applyArenaIntent(cloned, playerId, fullIntent);
      setSession(cloned);
      return {
        ok: outcome.ok,
        event: outcome.event,
        message: outcome.message,
        details: outcome.details,
        session: cloned,
        playerId,
      };
    },
    [session, playerId, connectionState, trackingLost, outsidePlayArea, offlineLocalMode, token],
  );

  const finalizeAndOpenResults = useCallback(
    (finalSession: ArenaSessionState, reason: MatchResultsSummary['endedReason']) => {
      vision.stop();
      camera.stopCamera();
      setCameraSwitchedToOwned(false);
      void exitBrowserFullscreen();
      const earnedLootBox = awardMatchProgress({
        dronesDefeated: dronesDefeatedCount,
        waveReached: Math.max(1, Math.floor(dronesDefeatedCount / 3) + 1),
        bossDefeated,
      });
      const xpEarned =
        dronesDefeatedCount * 40 +
        (playerId ? (finalSession.players[playerId]?.eliminations ?? 0) * 120 : 0) +
        (bossDefeated ? 350 : 80);

      const summary: MatchResultsSummary = {
        mapId: finalSession.arenaMap.id,
        mode: finalSession.arenaMap.mode,
        matchMode: finalSession.matchMode,
        missionType: finalSession.missionType,
        missionTarget: finalSession.missionTarget ?? finalSession.scores.scoreLimit,
        winningTeam:
          finalSession.winnerTeam ??
          (finalSession.scores.wolves > finalSession.scores.eagles
            ? 'wolves'
            : finalSession.scores.eagles > finalSession.scores.wolves
              ? 'eagles'
              : 'draw'),
        winnerPlayerId: finalSession.winnerPlayerId ?? null,
        winnerDisplayName: finalSession.winnerDisplayName ?? null,
        wolvesScore: finalSession.scores.wolves,
        eaglesScore: finalSession.scores.eagles,
        endedReason: reason,
        players: Object.values(finalSession.players).map((p) =>
          p.playerId === playerId
            ? { ...p, eliminations: Math.max(p.eliminations, matchKillsRef.current) }
            : p,
        ),
        finishedAt: new Date().toISOString(),
      };
      setLastResults(summary, {
        waveReached: Math.max(1, Math.floor(dronesDefeatedCount / 3) + 1),
        dronesDefeated: dronesDefeatedCount,
        bossDefeated,
        xpEarned,
        earnedLootBox,
      });
      onNavigatePath('/results');
    },
    [vision, camera, awardMatchProgress, dronesDefeatedCount, bossDefeated, playerId, setLastResults, onNavigatePath],
  );

  // Realtime multiplayer sync loop (450ms fast sync in Private 1v1 / Squad, 1800ms in Solo)
  useEffect(() => {
    if (phase !== 'playing' || offlineLocalMode || !token || !session) return;
    let active = true;
    const pollIntervalMs = isPrivatePvp ? 450 : 1800;

    const syncTick = async () => {
      try {
        const t0 = performance.now();
        const now = Date.now();
        if (now - lastMoveSyncRef.current > (isPrivatePvp ? 900 : 2400) && playerId && session.players[playerId]) {
          lastMoveSyncRef.current = now;
          await sendIntent({ type: 'moveIntent' });
        }
        const res = await apiClient.getArenaSession(token, session.arenaMap.id);
        if (!active) return;
        setPingMs(Math.max(8, Math.round(performance.now() - t0)));

        // Network-synchronized combat audio: play spatial distance-attenuated remote firing
        // whenever another human player fires (whether hit or miss), and play server-confirmed
        // hit/shield/elimination feedback when THIS player is hit!
        const incomingMe = playerId ? res.session.players[playerId] : undefined;
        const remoteEvt = res.session.lastCombatEvent;
        if (remoteEvt && remoteEvt.seq > lastSeenCombatEventSeqRef.current) {
          lastSeenCombatEventSeqRef.current = remoteEvt.seq;
          if (
            remoteEvt.actorId !== playerId &&
            remoteEvt.weaponId &&
            (remoteEvt.type === 'fire' ||
              remoteEvt.type === 'hit' ||
              remoteEvt.type === 'shield_break' ||
              remoteEvt.type === 'elimination')
          ) {
            const actorPos =
              remoteEvt.origin ?? res.session.players[remoteEvt.actorId]?.position ?? { x: 0, y: 1.5, z: 0 };
            const myPos = incomingMe?.position ?? { x: 0, y: 0, z: 0 };
            const dx = actorPos.x - myPos.x;
            const dz = actorPos.z - myPos.z;
            const dist = Math.hypot(dx, dz);
            const rightX = Math.cos(yawRef.current);
            const rightZ = -Math.sin(yawRef.current);
            const pan = dist > 0.1 ? Math.max(-1, Math.min(1, (dx / dist) * rightX + (dz / dist) * rightZ)) : 0;
            audioManager.playRemoteWeaponFire(remoteEvt.weaponId, dist, pan);
          }
        }

        if (incomingMe && (incomingMe.deaths ?? 0) > lastKnownDeathsRef.current) {
          lastKnownDeathsRef.current = incomingMe.deaths ?? 0;
          unifiedStreakRef.current.spreeCount = 0;
          unifiedStreakRef.current.multiKillCount = 0;
          combatManagerRef.current.resetSpree();
        }
        if (incomingMe && incomingMe.eliminations > matchKillsRef.current) {
          matchKillsRef.current = incomingMe.eliminations;
          setMatchKills(incomingMe.eliminations);
        }

        if (
          incomingMe?.lastDamagedAtTs &&
          incomingMe.lastDamagedAtTs > lastSeenDamageTsRef.current
        ) {
          lastSeenDamageTsRef.current = incomingMe.lastDamagedAtTs;
          setDamageVignette(true);
          setTimeout(() => setDamageVignette(false), 320);
          if (remoteEvt?.targetId === playerId && remoteEvt.headshot) {
            audioManager.playHeadshotAnnouncement();
          } else if (remoteEvt?.targetId === playerId && remoteEvt.type === 'elimination') {
            audioManager.playServerConfirmed('player.eliminated');
          } else if (remoteEvt?.targetId === playerId && remoteEvt.type === 'shield_break') {
            audioManager.playServerConfirmed('shield.break');
          } else {
            audioManager.playServerConfirmed('player.damage');
          }
        }

        // If authoritative match completed active mission / milestone, transition ALL players to /results!
        if (res.session.matchState === 'results') {
          finalizeAndOpenResults(res.session, 'mission_completed');
          return;
        }

        setSession((prev) => {
          if (!prev || !playerId || !prev.players[playerId] || !res.session.players[playerId]) {
            return res.session;
          }
          return {
            ...res.session,
            players: {
              ...res.session.players,
              [playerId]: {
                ...res.session.players[playerId],
                position: prev.players[playerId]!.position,
              },
            },
          };
        });
        if (connectionState === 'reconnecting') {
          setConnectionState('connected');
          audioManager.playEvent('system.connection_restored');
        }
      } catch {
        if (!active) return;
        if (connectionState !== 'reconnecting') {
          setConnectionState('reconnecting');
          audioManager.playEvent('system.reconnecting');
        }
      }
    };
    const interval = setInterval(() => void syncTick(), pollIntervalMs);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [
    phase,
    offlineLocalMode,
    token,
    session?.arenaMap.id,
    playerId,
    isPrivatePvp,
    connectionState,
    sendIntent,
    finalizeAndOpenResults,
  ]);

  // Camera start -> Fullscreen (SYNCHRONOUS FIRST!) + Accelerometer/Gyro permission -> CALIBRATE AREA
  const handleStartCameraClick = async () => {
    // MUST run synchronously before ANY await so Android Chrome hides URL bar & tabs!
    enterBrowserFullscreenSync();
    lockMobileFullscreenViewport(true);
    await audioManager.unlockFromUserGesture();
    void killAnnouncerAudio.unlock();
    calibration.beginRequest();
    void gyro.requestGyroPermission();

    const ok = await camera.startCamera();
    if (ok) {
      audioManager.playEvent('ui.camera_granted');
      gyro.recenterGyro();
      calibration.beginScanning();
      setTimeout(() => calibration.markStable(gyro.enabled ? 0.96 : 0.85), 250);
      await sendIntent({ type: 'startCamera' });
      setPhase('calibrating');
    } else {
      calibration.resetCalibration();
      audioManager.playEvent('ui.camera_denied');
      setPhase('camera_prompt');
    }
  };

  const handleConfirmCalibration = async () => {
    enterBrowserFullscreenSync();
    lockMobileFullscreenViewport(true);
    await audioManager.unlockFromUserGesture();
    void killAnnouncerAudio.unlock();
    gyro.recenterGyro();
    calibration.confirmOrigin(yawRef.current, gyro.enabled ? 0.97 : 0.88);
    setTrackingLost(false);
    setCalibrationConfirmed(true);
    await sendIntent({ type: 'calibrationComplete', trackingMode: renderMode });
    audioManager.playEvent('system.calibration_success');
    setPhase('playing');
  };

  const handleSwitchToTabletop = async () => {
    enterBrowserFullscreenSync();
    lockMobileFullscreenViewport(true);
    await audioManager.unlockFromUserGesture();
    void killAnnouncerAudio.unlock();
    camera.stopCamera();
    setRenderMode('tabletop');
    setTrackingLost(false);
    setCalibrationConfirmed(true);
    setPhase('playing');
    audioManager.playEvent('ui.ready');
  };

  const handleReload = useCallback(async () => {
    if (!player || matchPaused) return;
    await audioManager.unlockFromUserGesture();
    const spec = WEAPONS[player.activeWeapon];
    const kind: 'tactical' | 'empty' = player.ammoInMag <= 0 ? 'empty' : 'tactical';
    audioManager.preloadWeaponAudio(player.activeWeapon);
    setReloadKind(kind);
    setReloadTriggerTick((t) => t + 1);
    setWeaponState('reload');
    // Note: All 4 reload audio stages (mag_release -> mag_out -> mag_in -> bolt_slap / charging_pull+release -> hand_slap)
    // are emitted with frame-exact timing directly by FirstPersonAnimController so reload SFX never overlap or desync.
    const completeDelayMs = Math.round(
      kind === 'empty' ? Math.min(1850, spec.rechargeReloadMs * 0.85) : Math.min(1400, spec.rechargeReloadMs * 0.65),
    );
    await sendIntent({ type: 'reloadIntent', weaponId: player.activeWeapon });
    setTimeout(() => {
      setWeaponState('idle');
    }, completeDelayMs);
  }, [player, matchPaused, sendIntent]);

  const handleFire = useCallback(
    async (opts: { scoped?: boolean } = {}) => {
      if (!player || !session || !playerId || matchPaused || trackingLost || outsidePlayArea || connectionState === 'reconnecting') {
        return;
      }
      // Resume audio SYNCHRONOUSLY (no await!) so browser user-gesture activation stays intact
      // for immediate Web Speech kill announcements on iOS Safari & Chrome Mobile!
      void audioManager.unlockFromUserGesture();
      killAnnouncerAudio.resumeSync();

      if (player.ammoInMag <= 0) {
        setWeaponState('empty');
        audioManager.playEvent('weapon.empty', { weaponId: player.activeWeapon });
        void handleReload();
        return;
      }

      const nowMs = performance.now();
      const burstIndex = nowMs - lastShotMsRef.current < 340 ? fireAimContextRef.current.burstIndex + 1 : 0;
      lastShotMsRef.current = nowMs;

      const viewW = Math.max(1, videoRef.current?.clientWidth || window.innerWidth || 960);
      const viewH = Math.max(1, videoRef.current?.clientHeight || window.innerHeight || 540);
      const aimScreenX = viewW * 0.5;
      const aimScreenY = viewH * 0.5;
      // Room rule: BODY-ONLY rooms (small spaces) downgrade precise head hits to body hits
      const allowHeadshots = session.hitZoneMode !== 'body_only';

      // 1. LIVE CAMERA HUMAN HIT REGISTRATION (100% client-side MediaPipe Pose + FaceDetector!)
      // Priority: HEADSHOT (+headshotPriorityBoostPx) -> BODY -> LIMB -> MISS
      // Strictly enforces 5.0-second respawn immortality (ZERO damage/blood/audio/points during immunity!)
      let humanHit: HitResult | null = null;
      let humanOutcome: DamageOutcome | null = null;
      let blockedByImmunityHit: HitResult | null = null;
      const activeWeaponSpec = WEAPONS[player.activeWeapon];
      const weaponCombatProfile: WeaponCombatProfile = {
        weaponId: player.activeWeapon,
        weaponName: activeWeaponSpec.name,
        isShotgun: player.activeWeapon === 'scatter_pulse',
        pelletCount: player.activeWeapon === 'scatter_pulse' ? 5 : 1,
      };

      if (renderMode !== 'tabletop') {
        if (weaponCombatProfile.isShotgun) {
          const pelletOffsets: ReadonlyArray<readonly [number, number]> = [
            [0, 0],
            [-14, -8],
            [14, -8],
            [-10, 12],
            [10, 12],
          ];
          const pelletHits = pelletOffsets.map(([ox, oy]) =>
            vision.checkHit(aimScreenX + ox, aimScreenY + oy, undefined, false, allowHeadshots),
          );
          humanHit = pelletHits.find((h) => h.hit) ?? pelletHits[0]!;
          if (pelletHits.some((h) => h.hit)) {
            humanOutcome = combatManagerRef.current.applyShotgunPellets(
              pelletHits,
              weaponCombatProfile,
              nowMs,
            );
          }
        } else {
          humanHit = vision.checkHit(aimScreenX, aimScreenY, undefined, false, allowHeadshots);
          if (humanHit.hit) {
            humanOutcome = combatManagerRef.current.applyHit(humanHit, weaponCombatProfile, nowMs);
          }
        }

        // If no alive target was struck, check if the shot landed on an immortal 5-second golden target
        if (!humanHit?.hit) {
          const immuneProbe = vision.checkHit(aimScreenX, aimScreenY, undefined, true, allowHeadshots);
          if (
            immuneProbe.hit &&
            immuneProbe.target &&
            immuneProbe.target.lifeState === 'immune_respawn' &&
            nowMs < immuneProbe.target.immuneUntil
          ) {
            blockedByImmunityHit = immuneProbe;
          }
        }
      }

      // Pass exact live-human hit depth + burst shot index to BallisticsEngine BEFORE triggering shot!
      fireAimContextRef.current = {
        humanHit: humanHit?.hit ? humanHit : blockedByImmunityHit,
        burstIndex,
      };

      const shotScoped = Boolean(opts.scoped || manualScopeHeld || sniperHoldingScope);
      setWeaponState('fire');
      setFireFlashTick((t) => t + 1);
      audioManager.playLocalWeaponFire(player.activeWeapon);
      setTimeout(() => setWeaponState('idle'), 115);

      // 2A. BLOCKED SHOT ON 5-SECOND IMMORTAL GOLDEN TARGET:
      // ZERO damage, ZERO blood VFX, ZERO kill/streak audio, ZERO points, ZERO text —
      // only subtle rate-limited crystalline deflect tick + brief golden outline ripple!
      if (blockedByImmunityHit?.targetId !== null && blockedByImmunityHit) {
        killAnnouncerAudio.playImmunityDeflectTick(nowMs);
        immunityShineRef.current.triggerBlockedShotRipple(
          blockedByImmunityHit.targetId!,
          blockedByImmunityHit.hitX,
          blockedByImmunityHit.hitY,
        );
      }

      // 2B. IMMEDIATE CLIENT-SIDE 200-HP BLOOD VFX, CRISP DAMAGE NUMBERS, AUDIO-ONLY STREAK VOICE & SILENT POINT GAIN!
      if (humanOutcome?.hit) {
        setHitFlash(true);
        setTimeout(() => setHitFlash(false), 150);

        if (humanOutcome.isHeadshot) {
          bloodVfxRef.current.spawnHeadshotBloodyBlast(
            humanOutcome.effectCenterX,
            humanOutcome.effectCenterY,
            humanOutcome.headSizePx,
          );
          bloodVfxRef.current.spawnDamageNumber(
            humanOutcome.effectCenterX,
            humanOutcome.effectCenterY - 12,
            humanOutcome.damageApplied,
            true,
            '#FF2442',
          );
          bloodVfxRef.current.triggerHitmarker(true);
        } else {
          bloodVfxRef.current.spawnBodyBlood(
            humanOutcome.effectCenterX,
            humanOutcome.effectCenterY,
            humanOutcome.zone === 'body' ? 1.05 : 0.78,
          );
          bloodVfxRef.current.spawnDamageNumber(
            humanOutcome.hitX,
            humanOutcome.hitY,
            humanOutcome.damageApplied,
            false,
            '#FFFFFF',
          );
          bloodVfxRef.current.triggerHitmarker(humanOutcome.isEliminated);
          killAnnouncerAudio.playHumanHit(humanOutcome.zone);
        }

        if (humanOutcome.isEliminated) {
          // 100% Synchronous Audio-Only Announcement + Unified Performance Streak + Monotonic Kill Count!
          const tier = recordAndAnnounceUnifiedKill({
            isHeadshot: humanOutcome.isHeadshot,
            nowMs,
          });
          const totalRewardPts = Math.max(
            humanOutcome.pointsAwarded,
            100 + (humanOutcome.isHeadshot ? 50 : 0) + tier.bonusPoints,
          );

          // Silent point & unlock progression update behind the scenes
          const prog = awardKillPoints({
            isSniperHeadshot: humanOutcome.isHeadshot,
            customPoints: totalRewardPts,
          });
          if (prog.newlyUnlockedWeapons.length > 0) {
            setSession((prev) => {
              if (!prev || !prev.players[playerId]) return prev;
              const me = prev.players[playerId]!;
              const merged = Array.from(new Set([...me.loadout, ...prog.newlyUnlockedWeapons]));
              return {
                ...prev,
                players: {
                  ...prev.players,
                  [playerId]: { ...me, loadout: merged },
                },
              };
            });
          }
        }
      }

      // 3. Synchronize weapon ammo + multiplayer peer / mechanical 3D drone hits with room session
      let targetId: string | undefined;
      let cvTargetId: string | undefined;
      let hitZone: 'head' | 'body' | 'limbs' | undefined;
      let impactScreen: { x: number; y: number } = { x: 0.5, y: 0.5 };
      let targetWorldPos: { x: number; y: number; z: number } | null = null;

      if (humanHit?.hit && humanHit.targetId !== null) {
        hitZone =
          humanHit.zone === 'headshot' ? 'head' : humanHit.zone === 'limb' ? 'limbs' : 'body';
        impactScreen = {
          x: Math.max(0, Math.min(1, humanHit.hitX / viewW)),
          y: Math.max(0, Math.min(1, humanHit.hitY / viewH)),
        };

        const eligiblePeers =
          session.matchMode === 'FREE_FOR_ALL'
            ? peerPlayers.filter((p) => p.hp > 0)
            : peerPlayers.filter((p) => p.team !== player.team && p.hp > 0);

        if (eligiblePeers.length === 1) {
          targetId = eligiblePeers[0]!.playerId;
          targetWorldPos = {
            x: eligiblePeers[0]!.position.x,
            y: hitZone === 'head' ? 1.62 : 1.15,
            z: eligiblePeers[0]!.position.z,
          };
        } else if (eligiblePeers.length > 1) {
          const fx = -Math.sin(effectiveYaw);
          const fz = -Math.cos(effectiveYaw);
          let bestPeer = eligiblePeers[0]!;
          let bestDot = -Infinity;
          for (const peer of eligiblePeers) {
            const dx = peer.position.x - player.position.x;
            const dz = peer.position.z - player.position.z;
            const dist = Math.max(0.01, Math.hypot(dx, dz));
            const dot = (dx / dist) * fx + (dz / dist) * fz;
            if (dot > bestDot) {
              bestDot = dot;
              bestPeer = peer;
            }
          }
          targetId = bestPeer.playerId;
          targetWorldPos = {
            x: bestPeer.position.x,
            y: hitZone === 'head' ? 1.62 : 1.15,
            z: bestPeer.position.z,
          };
        } else {
          cvTargetId = `human_${humanHit.targetId}`;
        }
      } else if (aimedTarget && !isPrivatePvp) {
        // Strict center Raycaster hit against active 3D mechanical drone (ZERO blood!)
        targetId = aimedTarget.id;
        hitZone = 'body';
        impactScreen = { x: 0.5, y: 0.5 };
        if (aimedTarget.hitWorldPos) {
          targetWorldPos = aimedTarget.hitWorldPos;
        } else {
          const matchedDrone = activeDrones.find((d) => d.id === aimedTarget.id);
          if (matchedDrone) {
            targetWorldPos = {
              x: player.position.x + Math.sin(matchedDrone.orbitAngle) * matchedDrone.orbitRadius,
              y: matchedDrone.heightY,
              z: player.position.z - Math.cos(matchedDrone.orbitAngle) * matchedDrone.orbitRadius,
            };
          }
        }
      }

      const res = await sendIntent({
        type: 'fireIntent',
        weaponId: player.activeWeapon,
        scoped: shotScoped,
        origin: { x: player.position.x, y: 1.55, z: player.position.z },
        direction: { x: -Math.sin(effectiveYaw), y: Math.sin(effectivePitch), z: -Math.cos(effectiveYaw) },
        targetId,
        cvTargetId,
        hitZone,
        impactScreen,
      });

      // Handle MECHANICAL DRONE hits & eliminations (STRICTLY SPARKS + FIERY EXPLOSION, ZERO BLOOD!)
      if (
        res?.ok &&
        (res.event === 'hitConfirmed' || res.event === 'shield.break' || res.event === 'player.eliminated')
      ) {
        const isDroneTarget =
          res.details?.targetType === 'DRONE' ||
          res.details?.targetKind === 'drone' ||
          res.details?.targetKind === 'boss';
        const dmgVal = Number(res.details?.damageApplied ?? activeWeaponSpec.damagePerHit);
        const ptsAwarded = Number(res.details?.pointsAwarded ?? 0);
        const eliminated = res.event === 'player.eliminated';

        if (isDroneTarget) {
          setHitFlash(true);
          setTimeout(() => setHitFlash(false), 150);

          // Mechanical drone 2D sparks + crisp amber damage number — NEVER blood!
          bloodVfxRef.current.spawnDroneSparks(aimScreenX, aimScreenY, eliminated);
          bloodVfxRef.current.spawnDamageNumber(aimScreenX, aimScreenY - 10, dmgVal, false, '#FDE047');
          bloodVfxRef.current.triggerHitmarker(eliminated);

          if (eliminated) {
            audioManager.playEvent('combat.drone_explosion', { bypassThrottle: true });
            // Unified Kill Count + Escalating Performance Streak Announcement on drone kills too!
            const droneTier = recordAndAnnounceUnifiedKill({
              isHeadshot: false,
              nowMs: performance.now(),
            });

            setDronesDefeatedCount((c) => c + 1);
            if (res.details?.targetKind === 'boss') setBossDefeated(true);
            if (targetWorldPos) {
              setExplosionEvent({
                id: targetId ?? 'drone-elim',
                tick: Date.now(),
                position: targetWorldPos,
                color: 0xff6a00,
              });
            }
            const prog = awardKillPoints({
              isSniperHeadshot: false,
              customPoints:
                ptsAwarded > 0 ? ptsAwarded + droneTier.bonusPoints : 100 + droneTier.bonusPoints,
            });
            if (prog.newlyUnlockedWeapons.length > 0) {
              setSession((prev) => {
                if (!prev || !prev.players[playerId]) return prev;
                const me = prev.players[playerId]!;
                const merged = Array.from(new Set([...me.loadout, ...prog.newlyUnlockedWeapons]));
                return {
                  ...prev,
                  players: {
                    ...prev.players,
                    [playerId]: { ...me, loadout: merged },
                  },
                };
              });
            }
          } else {
            audioManager.playEvent('combat.drone_spark_hit', { bypassThrottle: true });
            if (targetWorldPos) {
              setHitImpactEvent({
                id: targetId ?? 'drone-hit',
                tick: Date.now(),
                position: targetWorldPos,
                color: 0xffb703,
              });
            }
          }
        } else if (
          eliminated &&
          !humanOutcome?.isEliminated &&
          res.details?.targetKind !== 'cv_human'
        ) {
          // Server-confirmed PvP peer elimination (e.g. Tabletop / 3D match where local camera hit didn't already count it!)
          const serverHs = Boolean(res.details?.headshot);
          const pvpTier = recordAndAnnounceUnifiedKill({
            isHeadshot: serverHs,
            nowMs: performance.now(),
          });
          awardKillPoints({
            isSniperHeadshot: serverHs,
            customPoints:
              ptsAwarded > 0 ? ptsAwarded + pvpTier.bonusPoints : 100 + pvpTier.bonusPoints,
          });
        }

        if (eliminated && res.details?.matchEnded && res.session) {
          setTimeout(() => finalizeAndOpenResults(res.session, 'mission_completed'), 700);
        }
      }
    },
    [
      player,
      session,
      playerId,
      matchPaused,
      trackingLost,
      outsidePlayArea,
      connectionState,
      manualScopeHeld,
      sniperHoldingScope,
      renderMode,
      vision,
      aimedTarget,
      peerPlayers,
      isPrivatePvp,
      activeDrones,
      effectiveYaw,
      effectivePitch,
      sendIntent,
      handleReload,
      awardKillPoints,
      recordAndAnnounceUnifiedKill,
      finalizeAndOpenResults,
    ],
  );
  handleFireRef.current = handleFire;

  const stopAutoFire = () => {
    if (fireHoldTimerRef.current) {
      clearInterval(fireHoldTimerRef.current);
      fireHoldTimerRef.current = null;
    }
  };

  useEffect(() => () => stopAutoFire(), []);

  const handleCycleNextWeapon = async () => {
    if (!player || player.loadout.length < 2) return;
    await audioManager.unlockFromUserGesture();
    setSniperHoldingScope(false);
    setManualScopeHeld(false);
    const idx = player.loadout.indexOf(player.activeWeapon);
    const next = player.loadout[(idx + 1) % player.loadout.length]!;
    audioManager.preloadWeaponAudio(next);
    preloadWeaponAndHandGlbs(next, getEquippedWeaponSkinId(next));
    setWeaponState('swap');
    audioManager.playEvent('weapon.swap', { weaponId: next });
    await sendIntent({ type: 'weaponSwitchIntent', weaponId: next });
    setTimeout(() => setWeaponState('idle'), 200);
  };

  const handleEndMatch = async () => {
    stopAutoFire();
    setSniperHoldingScope(false);
    setManualScopeHeld(false);
    if (session) {
      await sendIntent({ type: 'leaveMatch' });
      finalizeAndOpenResults(session, bossDefeated ? 'score_limit' : 'player_exited');
    } else {
      vision.stop();
      camera.stopCamera();
      setCameraSwitchedToOwned(false);
      void exitBrowserFullscreen();
      onNavigatePath('/');
    }
  };

  // ---- LOADING ----
  if (
    phase === 'loading_arena' ||
    phase === 'connecting_room' ||
    phase === 'loading_map' ||
    phase === 'preparing_camera'
  ) {
    return (
      <div className="arena-grid-bg flex min-h-dvh items-center justify-center p-4">
        <Card className="w-full max-w-sm space-y-4 py-6 text-center" data-testid="arena-loading-card">
          <RefreshCw className="mx-auto h-8 w-8 animate-spin text-amber-400" />
          <h1 className="font-hero text-3xl font-bold leading-none text-white">
            {MODE_TITLES[mode].title}
          </h1>
          <p className="text-xs font-semibold text-cyan-200" role="status">
            {statusLabel}
          </p>
          <div className="flex justify-center gap-2">
            <Button variant="secondary" onClick={() => void handleSwitchToTabletop()} disabled={!session}>
              Use Tabletop Mode
            </Button>
            <Button variant="ghost" onClick={() => onNavigatePath('/')}>
              Return Home
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  // ---- ERROR ----
  if (phase === 'error' || !session || !player || !map) {
    return (
      <div className="arena-grid-bg flex min-h-dvh items-center justify-center p-4">
        <Card className="w-full max-w-sm space-y-4 border-rose-400/60" data-testid="arena-error-card">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-rose-300" />
            <div>
              <h1 className="font-display text-lg font-bold text-white">Unable to load arena</h1>
              <p className="mt-1 text-xs text-rose-100">{errorDetail ?? 'Connection failed.'}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => void runLoadSequence()}>
              <RefreshCw className="h-4 w-4" />
              <span>Retry</span>
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                const fallbackProfile = profile ?? {
                  id: 'local-tabletop-player',
                  displayName: 'Agent',
                  preferredTeam: 'wolves' as const,
                };
                setOfflineLocalMode(true);
                const fb = buildLocalFallbackSession(fallbackProfile);
                setSession(fb);
                setPlayerId(fallbackProfile.id);
                setRenderMode('tabletop');
                setCalibrationConfirmed(true);
                setErrorDetail(null);
                setPhase('playing');
              }}
            >
              Use Tabletop Mode
            </Button>
            <Button variant="ghost" onClick={() => onNavigatePath('/')}>
              <Home className="h-4 w-4" />
              <span>Return Home</span>
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  // ---- CAMERA LAUNCH GATE ----
  if (phase === 'camera_prompt') {
    const webxrMissing = capabilities && !capabilities.webxrImmersiveArSupported;
    return (
      <div className="arena-grid-bg flex min-h-dvh items-center justify-center p-4">
        <Card
          accent="gold"
          className="w-full max-w-sm space-y-4 text-center"
          data-testid="camera-permission-screen"
        >
          <Camera className="mx-auto h-10 w-10 text-amber-400" />
          <h1 className="font-hero text-4xl font-bold leading-none text-white">
            {MODE_TITLES[mode].title}
          </h1>

          {webxrMissing && (
            <div className="rounded-xl border border-amber-300/40 bg-amber-400/10 px-3 py-1 text-[11px] font-semibold text-amber-200">
              AR is unavailable — use Camera Overlay mode
            </div>
          )}

          {camera.errorMessage && (
            <div
              role="alert"
              data-testid="camera-error-alert"
              className="rounded-xl border border-rose-400/60 bg-rose-500/15 p-2.5 text-xs text-rose-100"
            >
              {camera.errorMessage}
            </div>
          )}

          <div className="space-y-2">
            <Button
              variant="primary"
              fullWidth
              onClick={() => void handleStartCameraClick()}
              disabled={camera.permission === 'requesting'}
              data-testid="start-camera-btn"
            >
              <Camera className="h-4 w-4" />
              <span>
                {camera.permission === 'requesting'
                  ? 'Starting…'
                  : camera.errorMessage
                    ? 'Retry Camera'
                    : 'Start AR'}
              </span>
            </Button>

            <Button
              variant="secondary"
              fullWidth
              onClick={() => void handleSwitchToTabletop()}
              data-testid="use-tabletop-btn"
            >
              <Compass className="h-4 w-4" />
              <span>Use Tabletop Mode</span>
            </Button>
          </div>

          <button
            type="button"
            onClick={() => onNavigatePath('/')}
            className="text-xs font-semibold text-slate-400 hover:text-white"
          >
            Return Home
          </button>
        </Card>
      </div>
    );
  }

  // ---- MINIMAL CALIBRATE AREA OVERLAY ----
  if (phase === 'calibrating') {
    const trackingQualityText = gyro.enabled ? 'Good' : 'Ready';
    return (
      <div
        className="fixed inset-0 z-50 flex flex-col justify-between bg-black"
        data-testid="calibration-stage"
      >
        {camera.active && (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}

        <div className="pointer-events-none relative z-10 flex flex-1 flex-col items-center justify-center">
          <div className="h-32 w-32 rounded-3xl border-2 border-dashed border-cyan-300 bg-cyan-400/10" />
        </div>

        <div
          className="relative z-10 p-4"
          style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
        >
          <GlassPanel className="mx-auto max-w-sm space-y-3 p-4 text-center">
            <div className="flex items-center justify-between">
              <h1 className="font-hero text-2xl font-bold leading-none text-white">CALIBRATE AREA</h1>
              <span className="font-mono text-[10px] font-bold text-emerald-300">
                Tracking quality: {trackingQualityText}
              </span>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <GlassButton
                tone="accent"
                onClick={() => void handleConfirmCalibration()}
                data-testid="confirm-calibration-btn"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Confirm</span>
              </GlassButton>
              <GlassButton onClick={() => gyro.recenterGyro()}>Recalibrate</GlassButton>
              <GlassButton onClick={() => void handleSwitchToTabletop()}>Tabletop</GlassButton>
            </div>
          </GlassPanel>
        </div>
      </div>
    );
  }

  // ---- CLEAN MINIMALIST CAMERA SHOOTER HUD (ZERO OVER-TEXT · ZERO AR BLOCKS · ON-HIT VFX ONLY) ----
  const activeWeaponSpec = WEAPONS[player.activeWeapon];
  const urlSkinParam =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('skin') : null;
  const activeWeaponSkinId = urlSkinParam
    ? getWeaponSkinById(urlSkinParam, player.activeWeapon).id
    : getEquippedWeaponSkinId(player.activeWeapon);
  const isSniperWeapon = activeWeaponSpec.scopeMode === 'sniper_hold_release';
  const isSniperScoped = isSniperWeapon && (sniperHoldingScope || manualScopeHeld);
  const isAimingAds = manualScopeHeld || sniperHoldingScope;
  const weaponAccent =
    activeSkin.id === BLASTER_SKINS[0]!.id ? activeWeaponSpec.vfx.beamColor : activeSkin.beamHex;

  const liveCrosshairZone: 'head' | 'body' | 'limbs' | null = aimedTarget?.hitZone ?? null;
  const activeDebugVision = debugOpen || settings.developerDebugEnabled || vision.debugMode;
  const isFfaMatch = session.matchMode === 'FREE_FOR_ALL';
  const missionTarget = session.missionTarget ?? session.scores.scoreLimit;
  const displayKills = Math.max(matchKills, player.eliminations);
  const myMissionProgress =
    session.missionType === 'points_target'
      ? player.points
      : session.missionType === 'headshot_bounty'
        ? player.headshots
        : displayKills;

  const ctrlScale = hudLayout.hudScale;
  const ctrlOpacity = hudLayout.opacity;
  const fireCtrl = hudLayout.controls.fire;
  const reloadCtrl = hudLayout.controls.reload;
  const swapCtrl = hudLayout.controls.weaponSwitch;

  return (
    <div
      data-testid={`arena-active-${mode}`}
      data-orientation={isLandscape ? 'landscape' : 'portrait'}
      className="fixed inset-0 z-50 h-dvh w-screen touch-none select-none overflow-hidden bg-black"
      onPointerDown={(e) => {
        if (!matchPaused && !isBrowserFullscreen()) {
          enterBrowserFullscreenSync();
        }
        dragRef.current = { active: true, pointerId: e.pointerId, x: e.clientX, y: e.clientY };
      }}
      onPointerMove={(e) => {
        if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) return;
        const dx = e.clientX - dragRef.current.x;
        const dy = e.clientY - dragRef.current.y;
        dragRef.current.x = e.clientX;
        dragRef.current.y = e.clientY;
        setYawRad((y) => y - dx * 0.0055 * settings.horizontalSensitivity);
        setPitchRad((p) =>
          Math.max(-0.68, Math.min(0.68, p - dy * 0.0045 * settings.verticalSensitivity)),
        );
      }}
      onPointerUp={(e) => {
        if (dragRef.current.pointerId === e.pointerId) {
          dragRef.current.active = false;
          dragRef.current.pointerId = null;
        }
      }}
      onPointerCancel={() => {
        dragRef.current.active = false;
        dragRef.current.pointerId = null;
      }}
    >
      {/* LAYER 1: Live Camera Feed (Mirrored strictly when facingMode === "user" to match CoordinateMapper 100%) */}
      {renderMode !== 'tabletop' && (camera.active || cameraSwitchedToOwned) && (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          data-testid="live-camera-video"
          style={{
            transform: vision.facingMode === 'user' ? 'scaleX(-1)' : undefined,
          }}
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}

      {/* LAYER 2: Fullscreen 3D PBR Hands, Per-Gun Calibrated Nozzle Weapons & Flying Drones */}
      <div className="absolute inset-0">
        <LightWarsCanvas3D
          map={map}
          player={player}
          peerPlayers={peerPlayers}
          drones={activeDrones}
          settings={settings}
          renderMode={renderMode}
          yawRad={effectiveYaw}
          pitchRad={effectivePitch}
          imuQuaternionRef={gyro.quaternionRef}
          parallaxPosRef={gyro.parallaxPosRef}
          isAiming={isAimingAds}
          sniperScoped={isSniperScoped}
          heatRatio={0}
          overheated={false}
          beamHex={weaponAccent}
          activeWeaponSkinId={activeWeaponSkinId}
          weaponState={weaponState}
          fireFlashTick={fireFlashTick}
          fireAimContextRef={fireAimContextRef}
          nozzleDebugMode={activeDebugVision}
          reloadTriggerTick={reloadTriggerTick}
          reloadKind={reloadKind}
          hitImpactEvent={hitImpactEvent}
          explosionEvent={explosionEvent}
          labelsHidden={labelsHidden}
          onAimChange={(aimed) => {
            setAimedTarget(aimed);
          }}
        />
      </div>

      {/* LAYER 3: Zero-GC 60-FPS Blood VFX, Bloody Blast, Drone Sparks & Floating HP/200 Bars */}
      <canvas
        ref={vfxCanvasRef}
        data-testid="hit-feedback-canvas"
        className="pointer-events-none fixed inset-0 z-15 h-full w-full"
      />

      {/* LAYER 4: 60-FPS MediaPipe Vision Debug Overlay (strictly OFF by default; dev-toggle only) */}
      <VisionDebugOverlay
        debugMode={activeDebugVision}
        targetsRef={vision.targetsRef}
        metricsRef={vision.metricsRef}
        facingMode={vision.facingMode}
        activeWeaponName={activeWeaponSpec.name}
        nozzleDebugActive={activeDebugVision}
      />

      {/* SNIPER OPTICAL SCOPE OVERLAY (Hold FIRE to scope in, Release FIRE to shoot!) */}
      {isSniperScoped && (
        <div
          data-testid="sniper-scope-overlay"
          className="pointer-events-none absolute inset-0 z-15 flex items-center justify-center"
          style={{
            background:
              'radial-gradient(circle at center, transparent 28%, rgba(2, 6, 14, 0.72) 42%, rgba(2, 6, 14, 0.96) 58%)',
          }}
        >
          <div className="relative flex h-[74vmin] w-[74vmin] items-center justify-center rounded-full border-2 border-cyan-300/75 shadow-[0_0_40px_rgba(0,194,255,0.28)]">
            <div className="absolute inset-x-0 top-1/2 h-[1.5px] -translate-y-1/2 bg-cyan-200/70" />
            <div className="absolute inset-y-0 left-1/2 w-[1.5px] -translate-x-1/2 bg-cyan-200/70" />
            <div
              className={`h-2.5 w-2.5 rounded-full transition-transform ${
                liveCrosshairZone === 'head'
                  ? 'scale-125 bg-red-500 shadow-[0_0_16px_#ff1e42]'
                  : 'bg-rose-500 shadow-[0_0_10px_#ff3b5c]'
              }`}
            />
          </div>
        </div>
      )}

      {/* Damage Edge Vignette */}
      <div
        className={`pointer-events-none absolute inset-0 z-10 transition-opacity duration-200 ${
          damageVignette ? 'opacity-100' : 'opacity-0'
        }`}
        style={{ boxShadow: 'inset 0 0 72px 14px rgba(239, 68, 68, 0.55)' }}
      />

      {/* Clean Precision Crosshair Only (ZERO combat text banners or unlock popups) */}
      <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center">
        <div
          data-testid="precision-crosshair"
          data-zone={liveCrosshairZone ?? 'none'}
          style={{
            transform: `scale(${settings.reticleSize * (hitFlash ? 1.18 : 1)})`,
            borderColor: hitFlash
              ? '#00E676'
              : liveCrosshairZone === 'head'
                ? '#FF2442'
                : liveCrosshairZone === 'body' || liveCrosshairZone === 'limbs'
                  ? '#FFB800'
                  : 'rgba(255,255,255,0.88)',
          }}
          className="flex h-10 w-10 items-center justify-center rounded-full border-2 transition-transform duration-75"
        >
          <Crosshair
            className="h-4 w-4"
            style={{
              color: hitFlash
                ? '#00E676'
                : liveCrosshairZone === 'head'
                  ? '#FF2442'
                  : liveCrosshairZone === 'body' || liveCrosshairZone === 'limbs'
                    ? '#FFB800'
                    : '#FFFFFF',
            }}
          />
        </div>
      </div>

      {/* MINIMALIST TOP EDGE: Pure 200 HP + Compact Mission/Score Pill + Scoreboard & Pause Icons */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 px-3"
        style={{
          paddingTop: 'max(0.65rem, env(safe-area-inset-top))',
          paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
          paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
        }}
      >
        <GlassPanel
          data-testid="edge-health-hud"
          className="flex items-center gap-2.5 rounded-full px-3 py-1.5"
        >
          <span className="font-mono text-xs font-bold text-emerald-300 tabular-nums">
            HP {player.hp}
          </span>
          <span
            data-testid="hud-kills-pill"
            className="font-mono text-[11px] font-bold text-rose-300 tabular-nums"
          >
            K {displayKills}
          </span>
          {isFfaMatch ? (
            <span className="font-mono text-[11px] font-bold text-amber-300 tabular-nums">
              {myMissionProgress}/{missionTarget}
            </span>
          ) : isPrivatePvp ? (
            <span className="font-mono text-[11px] font-bold text-slate-200 tabular-nums">
              <span className="text-orange-300">{session.scores.wolves}</span>
              <span className="mx-1 text-slate-500">:</span>
              <span className="text-cyan-300">{session.scores.eagles}</span>
            </span>
          ) : null}
          <span
            data-testid="hud-points-pill"
            className="font-mono text-[11px] font-bold text-amber-200 tabular-nums"
          >
            {points} PTS
          </span>
        </GlassPanel>

        <div className="pointer-events-auto flex items-center gap-2" onPointerDown={(e) => e.stopPropagation()}>
          <GlassIconButton
            diameterPx={40}
            tone={scoreboardOpen ? 'cyan' : 'default'}
            icon={<Trophy className="h-4 w-4 text-amber-300" />}
            aria-label="Live Scoreboard"
            data-testid="scoreboard-toggle-btn"
            onClick={() => setScoreboardOpen((v) => !v)}
          />
          <GlassIconButton
            diameterPx={40}
            tone={matchPaused ? 'accent' : 'default'}
            icon={matchPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
            aria-label="Safety Pause"
            data-testid="match-menu-btn"
            onClick={() => {
              if (matchPaused) {
                resumeFromSafetyPause();
                audioManager.setSafetyPause(false);
                void sendIntent({ type: 'safetyPause', paused: false });
              } else {
                triggerSafetyPause();
                audioManager.setSafetyPause(true);
                void sendIntent({ type: 'safetyPause', paused: true });
              }
            }}
          />
        </div>
      </div>

      {/* EXPANDABLE REAL-TIME SCOREBOARD (Supports Free-for-All & Squad vs. Squad) */}
      {scoreboardOpen && (
        <div
          data-testid="live-scoreboard-overlay"
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto absolute left-1/2 top-16 z-30 w-[92vw] max-w-lg -translate-x-1/2"
        >
          <GlassPanel className="max-h-[65dvh] overflow-y-auto p-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <div className="flex items-center gap-3 font-mono text-xs font-bold">
                {isFfaMatch ? (
                  <span className="text-amber-300">
                    FREE-FOR-ALL · GOAL {missionTarget} ({session.missionType.replace('_', ' ')})
                  </span>
                ) : (
                  <>
                    <span className="text-orange-400">
                      SQUAD A: {session.scores.wolves}
                    </span>
                    <span className="text-slate-500">VS</span>
                    <span className="text-cyan-300">
                      SQUAD B: {session.scores.eagles}
                    </span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setScoreboardOpen(false)}
                className="rounded-lg p-1 text-slate-300 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <table className="mt-2 w-full text-left font-mono text-[11px]">
              <thead>
                <tr className="text-[10px] uppercase text-slate-400">
                  <th className="py-1">Player</th>
                  {!isFfaMatch && <th className="px-1 py-1">Squad</th>}
                  <th className="px-1 py-1 text-right">HP</th>
                  <th className="px-1 py-1 text-right">K/D</th>
                  <th className="px-1 py-1 text-right">HS</th>
                  <th className="py-1 text-right">PTS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {Object.values(session.players)
                  .sort((a, b) => (b.points ?? 0) - (a.points ?? 0) || b.eliminations - a.eliminations)
                  .map((p) => (
                    <tr key={p.playerId} className={p.playerId === playerId ? 'text-amber-200' : 'text-slate-100'}>
                      <td className="py-1 font-sans font-bold">
                        {p.displayName} {!p.connected && <span className="text-[9px] text-amber-300">(RC)</span>}
                      </td>
                      {!isFfaMatch && (
                        <td className={`px-1 py-1 font-bold ${p.team === 'wolves' ? 'text-orange-400' : 'text-cyan-300'}`}>
                          {p.team === 'wolves' ? 'A' : 'B'}
                        </td>
                      )}
                      <td className="px-1 py-1 text-right">{p.hp}</td>
                      <td className="px-1 py-1 text-right">
                        {p.playerId === playerId ? Math.max(p.eliminations, displayKills) : p.eliminations}/{p.deaths ?? 0}
                      </td>
                      <td className="px-1 py-1 text-right text-rose-300">{p.headshots ?? 0}</td>
                      <td className="py-1 text-right text-amber-300">{p.points ?? 0}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </GlassPanel>
        </div>
      )}

      {outsidePlayArea && (
        <div
          aria-hidden="true"
          data-testid="boundary-warning-vignette"
          className="pointer-events-none absolute inset-0 z-20"
          style={{ boxShadow: 'inset 0 0 56px 10px rgba(255, 184, 0, 0.42)' }}
        />
      )}

      {connectionState === 'reconnecting' && (
        <button
          type="button"
          aria-label="Retry connection"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setConnectionState('connected')}
          className="liquid-glass-accent pointer-events-auto absolute right-3 top-16 z-30 flex h-9 w-9 items-center justify-center rounded-full text-white"
        >
          <WifiOff className="h-4 w-4" />
        </button>
      )}

      {/* Developer-Only Debug Panel (strictly hidden from normal users) */}
      {(debugOpen || settings.developerDebugEnabled) && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto absolute left-3 top-16 z-30 max-w-md"
        >
          <DeveloperDebugPanel />
        </div>
      )}

      {/* TRACKING LOST */}
      {trackingLost && (
        <div
          role="alert"
          data-testid="tracking-lost-overlay"
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute inset-0 z-30 flex items-center justify-center bg-black/55 p-6 backdrop-blur-sm"
        >
          <GlassPanel className="w-full max-w-xs space-y-3 p-5 text-center">
            <ShieldAlert className="mx-auto h-8 w-8 text-amber-300" />
            <h2 className="font-display text-lg font-bold uppercase text-white">
              PAUSED — TRACKING LOST
            </h2>
            <p className="text-xs text-slate-200">Move camera slowly.</p>
            <div className="flex flex-col gap-2">
              <GlassButton tone="accent" onClick={() => setPhase('calibrating')}>
                Recalibrate
              </GlassButton>
              <GlassButton onClick={() => void handleSwitchToTabletop()}>Tabletop</GlassButton>
            </div>
          </GlassPanel>
        </div>
      )}

      {/* SAFETY PAUSE (Keeps Real-World Camera Visible!) */}
      {matchPaused && (
        <div
          role="dialog"
          aria-label="Match Paused"
          data-testid="safety-pause-dialog"
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute inset-0 z-30 flex items-center justify-center bg-black/35 p-6"
        >
          <GlassPanel className="w-full max-w-xs space-y-2.5 p-5 text-center">
            <h2 className="font-hero text-3xl font-bold leading-none text-white">MATCH PAUSED</h2>
            <p className="text-xs text-slate-200">Look around and check your surroundings.</p>
            <div className="flex flex-col gap-2 pt-1">
              <GlassButton
                tone="accent"
                onClick={() => {
                  resumeFromSafetyPause();
                  audioManager.setSafetyPause(false);
                }}
              >
                <Play className="h-4 w-4" />
                <span>Resume</span>
              </GlassButton>

              {renderMode !== 'tabletop' && (
                <>
                  <GlassButton
                    data-testid="switch-camera-btn"
                    onClick={() => {
                      camera.stopCamera();
                      setCameraSwitchedToOwned(true);
                      void vision.switchCamera();
                      resumeFromSafetyPause();
                    }}
                  >
                    <SwitchCamera className="h-4 w-4" />
                    <span>
                      Switch to {vision.facingMode === 'environment' ? 'Front' : 'Rear'} Camera
                    </span>
                  </GlassButton>

                  <GlassButton
                    data-testid="toggle-vision-debug-btn"
                    onClick={() => {
                      vision.setDebugMode((d) => !d);
                      resumeFromSafetyPause();
                    }}
                  >
                    <Crosshair className="h-4 w-4" />
                    <span>{activeDebugVision ? 'Hide Vision Debug' : 'Show Vision Debug'}</span>
                  </GlassButton>

                  <GlassButton
                    onClick={() => {
                      vision.stop();
                      camera.stopCamera();
                      setCameraSwitchedToOwned(false);
                      stopCameraImmediate();
                      setRenderMode('tabletop');
                      resumeFromSafetyPause();
                    }}
                  >
                    <CameraOff className="h-4 w-4" />
                    <span>Stop Camera</span>
                  </GlassButton>
                </>
              )}

              <GlassButton onClick={() => setPhase('calibrating')}>
                <Compass className="h-4 w-4" />
                <span>Calibrate</span>
              </GlassButton>

              <GlassButton onClick={toggleHideLabels}>
                {labelsHidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                <span>{labelsHidden ? 'Show Bars' : 'Hide Bars'}</span>
              </GlassButton>

              <GlassButton tone="danger" onClick={() => void handleEndMatch()}>
                <X className="h-4 w-4" />
                <span>Exit Match</span>
              </GlassButton>
            </div>
          </GlassPanel>
        </div>
      )}

      {/* MINIMAL AMMO + MEDKIT PILL & LIQUID GLASS COMBAT CONTROLS */}
      <GlassPanel
        style={{ opacity: ctrlOpacity }}
        className="pointer-events-none absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full px-3 py-1"
      >
        <span
          data-testid="active-weapon-name"
          className="font-display text-[11px] font-bold uppercase tracking-wider text-white"
        >
          {activeWeaponSpec.name}
        </span>
        <span
          data-testid="weapon-ammo-display"
          className="font-mono text-xs font-bold tabular-nums text-cyan-200"
        >
          {player.ammoInMag} / {player.reserveAmmo}
        </span>
      </GlassPanel>

      {/* HOLD-TO-SCOPE BUTTON (clean minimal left thumb control — zero clutter) */}
      <div
        style={{
          left: '10%',
          bottom: 'max(1.25rem, env(safe-area-inset-bottom))',
          opacity: ctrlOpacity,
        }}
        className="pointer-events-auto absolute z-20 flex items-center"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <GlassIconButton
          diameterPx={54}
          tone={manualScopeHeld || sniperHoldingScope ? 'cyan' : 'default'}
          icon={<Target className="h-4 w-4 text-cyan-300" />}
          label="SCOPE"
          disabled={matchPaused}
          onPointerDown={(e) => {
            e.stopPropagation();
            void audioManager.unlockFromUserGesture();
            setManualScopeHeld(true);
            audioManager.playEvent('weapon.scope_enter');
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            setManualScopeHeld(false);
            audioManager.playEvent('weapon.scope_exit');
          }}
          onPointerLeave={() => {
            if (manualScopeHeld) {
              setManualScopeHeld(false);
              audioManager.playEvent('weapon.scope_exit');
            }
          }}
          onPointerCancel={() => setManualScopeHeld(false)}
          data-testid="scope-hold-btn"
          aria-label="Hold to Scope"
        />
      </div>

      {/* WEAPON Switch */}
      <div
        style={{
          left: `${swapCtrl.xPct}%`,
          top: `${swapCtrl.yPct}%`,
          opacity: ctrlOpacity,
          transform: `translate(-50%, -50%) scale(${swapCtrl.scale * ctrlScale})`,
        }}
        className="pointer-events-auto absolute z-20"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <GlassIconButton
          diameterPx={54}
          icon={<Repeat className="h-4 w-4 text-cyan-300" />}
          label="WEAPON"
          disabled={matchPaused || player.loadout.length < 2}
          onClick={() => void handleCycleNextWeapon()}
          data-testid="weapon-switch-btn"
          aria-label="Switch Weapon"
        />
      </div>

      {/* RELOAD */}
      <div
        style={{
          left: `${reloadCtrl.xPct}%`,
          top: `${reloadCtrl.yPct}%`,
          opacity: ctrlOpacity,
          transform: `translate(-50%, -50%) scale(${reloadCtrl.scale * ctrlScale})`,
        }}
        className="pointer-events-auto absolute z-20"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <GlassIconButton
          diameterPx={54}
          tone={weaponState === 'reload' ? 'cyan' : 'default'}
          icon={<RotateCw className={`h-4 w-4 ${weaponState === 'reload' ? 'animate-spin' : ''}`} />}
          label="RELOAD"
          disabled={matchPaused}
          onClick={() => void handleReload()}
          data-testid="reload-btn"
          aria-label="Reload"
        />
      </div>

      {/* PRIMARY FIRE (On Rail Lance Sniper: HOLD to open 2.6x Scope, RELEASE to Fire!) */}
      <div
        style={{
          left: `${fireCtrl.xPct}%`,
          top: `${fireCtrl.yPct}%`,
          opacity: ctrlOpacity,
          transform: `translate(-50%, -50%) scale(${fireCtrl.scale * ctrlScale})`,
        }}
        className="pointer-events-auto absolute z-20"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <GlassIconButton
          diameterPx={isLandscape ? 78 : 88}
          tone={sniperHoldingScope ? 'cyan' : 'accent'}
          icon={
            isSniperWeapon ? (
              <Target className="h-6 w-6 text-cyan-200" />
            ) : (
              <Zap className="h-6 w-6 text-amber-200" />
            )
          }
          label={isSniperWeapon ? (sniperHoldingScope ? 'RELEASE' : 'HOLD AIM') : 'FIRE'}
          disabled={matchPaused || trackingLost || outsidePlayArea || connectionState === 'reconnecting'}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (isSniperWeapon && !manualScopeHeld) {
              void audioManager.unlockFromUserGesture();
              setSniperHoldingScope(true);
              audioManager.playEvent('weapon.scope_enter');
              if (scopeReadyTimerRef.current) clearTimeout(scopeReadyTimerRef.current);
              scopeReadyTimerRef.current = setTimeout(() => {
                audioManager.playEvent('weapon.scope_ready');
              }, 140);
              return;
            }
            void handleFire({ scoped: manualScopeHeld });
            stopAutoFire();
            if (WEAPONS[player.activeWeapon].automatic) {
              fireHoldTimerRef.current = setInterval(() => {
                // Always call the latest closure so auto-fire never sends stale ammo/kill state!
                void handleFireRef.current?.({ scoped: manualScopeHeldRef.current });
              }, WEAPONS[player.activeWeapon].fireIntervalMs + 55);
            }
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            if (isSniperWeapon && sniperHoldingScope) {
              if (scopeReadyTimerRef.current) clearTimeout(scopeReadyTimerRef.current);
              setSniperHoldingScope(false);
              void handleFire({ scoped: true });
              audioManager.playEvent('weapon.scope_exit');
              return;
            }
            stopAutoFire();
          }}
          onPointerLeave={() => {
            stopAutoFire();
          }}
          onPointerCancel={() => {
            if (scopeReadyTimerRef.current) clearTimeout(scopeReadyTimerRef.current);
            setSniperHoldingScope(false);
            stopAutoFire();
          }}
          data-testid="fire-blaster-btn"
          aria-label="Fire"
        />
      </div>
    </div>
  );
}
