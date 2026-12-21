import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  KeyRound,
  Lock,
  PlusCircle,
  Share2,
  ShieldCheck,
  Sliders,
  Users,
} from 'lucide-react';
import {
  ARENA_MAP_PRESETS,
  SUPPORTED_TEAM_SIZES,
  type CreateRoomRequest,
  type GameModeId,
} from '@wve/shared';
import { apiClient, ApiError } from '../lib/api';
import { withSessionRetry } from '../lib/sessionRecovery';
import { useAuthStore } from '../store/useAuthStore';
import { useRoomStore } from '../store/useRoomStore';
import { audioManager } from '../audio/AudioManager';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { QrCodeCard } from '../components/ui/QrCodeCard';

interface CreateRoomScreenProps {
  initialMode?: GameModeId;
  onOpenRoomPath: (path: string) => void;
}

const MISSION_OPTIONS: ReadonlyArray<{
  id: CreateRoomRequest['missionType'];
  label: string;
  unit: string;
  presets: readonly number[];
}> = [
  { id: 'eliminations', label: 'Kills Milestone', unit: 'Kills', presets: [5, 7, 10, 20, 35] },
  { id: 'points_target', label: 'Points Target', unit: 'PTS', presets: [300, 500, 1000, 1800, 2500] },
  { id: 'headshot_bounty', label: 'Headshot Bounty', unit: 'Headshots', presets: [3, 5, 8, 12] },
];

export function CreateRoomScreen({ initialMode, onOpenRoomPath }: CreateRoomScreenProps) {
  const token = useAuthStore((s) => s.token);
  const { lastCreatedRoom, lastCreatedInvite, setCreatedRoom, clearCreatedRoom } =
    useRoomStore();

  const [roomName, setRoomName] = useState('ShootAR Arena');
  const [teamSize, setTeamSize] = useState<number>(1);
  const [mapId, setMapId] = useState<string>('outpost_ridge');
  const [mode, setMode] = useState<CreateRoomRequest['mode']>('duel_1v1');
  const [missionType, setMissionType] = useState<CreateRoomRequest['missionType']>('eliminations');
  const [scoreLimit, setScoreLimit] = useState<number>(7);
  const [hitZoneMode, setHitZoneMode] = useState<'head_and_body' | 'body_only'>('head_and_body');
  const [matchDurationSec, setMatchDurationSec] = useState<number>(300);
  const [autoBalance, setAutoBalance] = useState(false);
  const [requirePasscode, setRequirePasscode] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [hostConfirmedSafeVenue, setHostConfirmedSafeVenue] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isFfa = mode === 'free_for_all';
  const activeMissionSpec =
    MISSION_OPTIONS.find((m) => m.id === missionType) ?? MISSION_OPTIONS[0]!;

  useEffect(() => {
    if (!lastCreatedRoom) return;
    if (lastCreatedInvite && Date.parse(lastCreatedInvite.expiresAt) <= Date.now()) {
      clearCreatedRoom();
      return;
    }
    if (!token) return;
    let active = true;
    void apiClient
      .getRoomLobby(token, lastCreatedRoom.id)
      .then((res) => {
        if (!active) return;
        if (res.room.state === 'closed') clearCreatedRoom();
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && (err.status === 404 || err.code === 'ROOM_NOT_FOUND')) {
          clearCreatedRoom();
        }
      });
    return () => {
      active = false;
    };
    // Validate once on mount/room change so hosts never re-share a deleted or expired QR
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastCreatedRoom?.id, lastCreatedInvite?.token]);

  useEffect(() => {
    if (initialMode === 'free_for_all') {
      setTeamSize(4);
      setMode('free_for_all');
      setScoreLimit(10);
      setMatchDurationSec(420);
    } else if (initialMode === 'squad_clash') {
      setTeamSize(4);
      setMode('squad_clash');
      setScoreLimit(20);
      setMatchDurationSec(480);
    } else if (initialMode === 'duel_1v1') {
      setTeamSize(1);
      setMode('duel_1v1');
      setScoreLimit(7);
      setMatchDurationSec(300);
    }
  }, [initialMode]);

  const handleSelectFormat = (nextFormat: 'ffa' | 'squad') => {
    audioManager.playEvent('ui.click');
    if (nextFormat === 'ffa') {
      setMode('free_for_all');
      if (teamSize < 2) setTeamSize(4);
      if (missionType === 'eliminations') setScoreLimit(10);
    } else {
      setMode(teamSize === 1 ? 'duel_1v1' : 'squad_clash');
      if (missionType === 'eliminations') setScoreLimit(teamSize === 1 ? 7 : 20);
    }
  };

  const handleSelectMissionType = (nextMission: CreateRoomRequest['missionType']) => {
    setMissionType(nextMission);
    const spec = MISSION_OPTIONS.find((m) => m.id === nextMission) ?? MISSION_OPTIONS[0]!;
    setScoreLimit(spec.presets[1] ?? spec.presets[0] ?? 7);
    audioManager.playEvent('ui.click');
  };

  const handleSelectTeamSize = (size: number) => {
    setTeamSize(size);
    if (!isFfa) {
      setMode(size === 1 ? 'duel_1v1' : 'squad_clash');
    }
    if (missionType === 'eliminations') {
      setScoreLimit(size === 1 ? 7 : size <= 2 ? 10 : size <= 4 ? 20 : 35);
    }
    setMatchDurationSec(size === 1 ? 300 : 480);
    audioManager.playEvent('ui.click');
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !hostConfirmedSafeVenue) return;
    await audioManager.unlockFromUserGesture();
    setError(null);
    setSubmitting(true);

    try {
      const selectedMap = ARENA_MAP_PRESETS.find((m) => m.id === mapId) ?? ARENA_MAP_PRESETS[0]!;
      const resolvedMode: CreateRoomRequest['mode'] =
        mode === 'free_for_all'
          ? 'free_for_all'
          : teamSize === 1
            ? 'duel_1v1'
            : mode === 'duel_1v1'
              ? 'squad_clash'
              : mode;
      const { result: res } = await withSessionRetry(token, (activeTok) =>
        apiClient.createRoom(activeTok, {
          roomName:
            roomName.trim() ||
            (resolvedMode === 'free_for_all'
              ? `ShootAR FFA (${teamSize * 2}P)`
              : `ShootAR ${teamSize}v${teamSize}`),
          mode: resolvedMode,
          teamSize,
          mapId: selectedMap.id,
          autoBalance: resolvedMode === 'free_for_all' ? false : autoBalance,
          matchDurationSec,
          scoreLimit,
          lootDensity: 'standard',
          missionType,
          hitZoneMode,
          coverMode: 'manual_anchors',
          arenaSafeRadiusMeters: selectedMap.radiusMeters,
          allowLateSpectator: false,
          requirePasscode,
          passcode: requirePasscode ? passcode.trim() : undefined,
          inviteTtlMinutes: 120,
          hostConfirmedSafeVenue: true,
        }),
      );
      setCreatedRoom(res.room, res.invite);
      audioManager.playEvent('ui.room_create');
    } catch (err) {
      audioManager.playEvent('ui.error');
      setError(err instanceof ApiError ? err.message : 'Could not create ShootAR room.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async (text: string, kind: 'link' | 'code') => {
    try {
      await navigator.clipboard.writeText(text);
      if (kind === 'link') {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 1800);
      } else {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 1800);
      }
      audioManager.playEvent('ui.click');
    } catch {
      setError('Clipboard blocked — copy the code or link directly.');
    }
  };

  const handleShare = async () => {
    if (!lastCreatedInvite || !lastCreatedRoom || !navigator.share) return;
    try {
      const modeLabel =
        lastCreatedRoom.mode === 'free_for_all'
          ? 'Free-for-All'
          : `${lastCreatedRoom.teamSize}v${lastCreatedRoom.teamSize}`;
      await navigator.share({
        title: `Join ${lastCreatedRoom.roomName} · ShootAR`,
        text: `Join my ShootAR ${modeLabel} match! Room Code: ${lastCreatedInvite.visibleCode}`,
        url: lastCreatedInvite.inviteUrl,
      });
    } catch {
      // Dismissed
    }
  };

  // ---- CLEAN, FOCUSED INVITATION PAGE (ONLY QR + SHARE LINK + ROOM CODE + ENTER LOBBY!) ----
  if (lastCreatedRoom && lastCreatedInvite) {
    return (
      <div className="space-y-4">
        <Card accent="gold" className="space-y-5 text-center" data-testid="invite-players-card">
          <div>
            <div className="font-mono text-[11px] font-bold uppercase tracking-[0.22em] text-amber-300">
              {lastCreatedRoom.mode === 'free_for_all'
                ? `FREE-FOR-ALL · MAX ${lastCreatedRoom.maxPlayers} PLAYERS`
                : `${lastCreatedRoom.teamSize}v${lastCreatedRoom.teamSize} · MAX ${lastCreatedRoom.maxPlayers} PLAYERS`}
            </div>
            <h1 className="mt-1 font-hero text-4xl font-bold leading-none text-white">
              INVITE PLAYERS
            </h1>
          </div>

          {/* LARGE SCANNABLE QR CODE */}
          <div className="mx-auto flex flex-col items-center gap-2">
            <QrCodeCard value={lastCreatedInvite.inviteUrl} size={220} />
            <span className="font-display text-xs font-bold uppercase tracking-widest text-cyan-200">
              Scan to Join
            </span>
          </div>

          {/* SHARE LINK ACTIONS */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button
              variant="primary"
              fullWidth
              onClick={() => void handleCopy(lastCreatedInvite.inviteUrl, 'link')}
              data-testid="copy-invite-link-btn"
            >
              {copiedLink ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              <span>{copiedLink ? 'Invite Link Copied' : 'Copy Invite Link'}</span>
            </Button>

            {typeof navigator !== 'undefined' && 'share' in navigator ? (
              <Button variant="secondary" fullWidth onClick={() => void handleShare()}>
                <Share2 className="h-4 w-4" />
                <span>Share</span>
              </Button>
            ) : (
              <Button
                variant="secondary"
                fullWidth
                onClick={() => onOpenRoomPath('/manage-rooms')}
              >
                <Sliders className="h-4 w-4" />
                <span>Manage Room</span>
              </Button>
            )}
          </div>

          {/* MANUAL ROOM CODE */}
          <div className="rounded-2xl border border-sky-300/25 bg-slate-950/85 p-4">
            <div className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
              Room Code
            </div>
            <div
              data-testid="invite-room-code"
              className="mt-1 font-mono text-2xl font-black tracking-[0.2em] text-white select-all"
            >
              {lastCreatedInvite.visibleCode}
            </div>
            <div className="mt-2.5 flex justify-center">
              <Button
                variant="secondary"
                onClick={() => void handleCopy(lastCreatedInvite.visibleCode, 'code')}
                className="!min-h-[38px] text-xs"
              >
                {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedCode ? 'Code Copied' : 'Copy Code'}</span>
              </Button>
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <Button
              variant="wolves"
              fullWidth
              onClick={() => onOpenRoomPath(`/room/${encodeURIComponent(lastCreatedInvite.token)}`)}
              data-testid="open-room-lobby-btn"
              className="!min-h-[54px] text-base"
            >
              <Users className="h-5 w-5" />
              <span>Open Room Lobby</span>
              <ArrowRight className="h-4 w-4" />
            </Button>

            <div className="flex items-center justify-center gap-4 pt-1">
              <button
                type="button"
                onClick={() => onOpenRoomPath('/manage-rooms')}
                className="text-xs font-bold text-amber-300 hover:text-amber-200"
              >
                Manage Rooms
              </button>
              <span className="text-slate-600">·</span>
              <button
                type="button"
                onClick={clearCreatedRoom}
                className="text-xs font-semibold text-slate-400 hover:text-white"
              >
                Create a New Room
              </button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  // ---- HOST ROOM CREATION FORM (SCALABLE 1v1 THROUGH 8v8!) ----
  return (
    <Card accent="gold">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300">
            HOST PRIVATE MATCH
          </div>
          <h1 className="font-hero text-3xl font-bold leading-none text-white">CREATE ROOM</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            onClick={() => onOpenRoomPath('/manage-rooms')}
            className="!min-h-[36px] !px-2.5 text-[11px]"
          >
            <Sliders className="h-3.5 w-3.5" />
            <span>Manage Rooms</span>
          </Button>
          <span className="br-tag border border-cyan-400/40 bg-cyan-400/15 px-2.5 py-1 text-[11px] text-cyan-200">
            <span>
              {isFfa ? `FFA · ${teamSize * 2} MAX` : `${teamSize}v${teamSize} · ${teamSize * 2} MAX`}
            </span>
          </span>
        </div>
      </div>

      <form onSubmit={handleCreate} className="mt-5 space-y-5">
        {/* 0. COMBAT FORMAT: SQUAD VS SQUAD OR FREE-FOR-ALL (VERSUS) */}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-amber-200">
            Combat Mode
          </label>
          <div className="mt-2 grid grid-cols-2 gap-2" data-testid="room-format-selector">
            <button
              type="button"
              data-testid="format-squad-btn"
              onClick={() => handleSelectFormat('squad')}
              className={`min-h-[48px] rounded-xl border px-3 font-display text-sm font-bold uppercase transition ${
                !isFfa
                  ? 'border-amber-300 bg-amber-400 text-slate-950 shadow-[0_0_16px_rgba(255,184,0,0.3)]'
                  : 'border-sky-300/25 bg-slate-950/75 text-white hover:border-cyan-300/60'
              }`}
            >
              Squad vs. Squad
            </button>
            <button
              type="button"
              data-testid="format-ffa-btn"
              onClick={() => handleSelectFormat('ffa')}
              className={`min-h-[48px] rounded-xl border px-3 font-display text-sm font-bold uppercase transition ${
                isFfa
                  ? 'border-rose-400 bg-rose-500 text-white shadow-[0_0_16px_rgba(244,63,94,0.35)]'
                  : 'border-sky-300/25 bg-slate-950/75 text-white hover:border-rose-400/60'
              }`}
            >
              Free-for-All (Versus)
            </button>
          </div>
        </div>

        {/* 1. MATCH SIZE: 1v1 .. 8v8 or Max Players for FFA */}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-amber-200">
            {isFfa ? 'Max Contenders (2 to 16 Players)' : 'Squad Size (1v1 to 8v8)'}
          </label>
          <div className="mt-2 grid grid-cols-4 gap-2" data-testid="team-size-selector">
            {SUPPORTED_TEAM_SIZES.map((sz) => (
              <button
                key={sz}
                type="button"
                data-testid={`team-size-${sz}v${sz}`}
                onClick={() => handleSelectTeamSize(sz)}
                className={`min-h-[46px] rounded-xl border font-display text-sm font-bold transition ${
                  teamSize === sz
                    ? 'border-amber-300 bg-amber-400 text-slate-950 shadow-[0_0_16px_rgba(255,184,0,0.35)]'
                    : 'border-sky-300/25 bg-slate-950/75 text-white hover:border-cyan-300/60'
                }`}
              >
                {isFfa ? `${sz * 2}P` : `${sz}v${sz}`}
              </button>
            ))}
          </div>
        </div>

        {/* 2. ROOM NAME & MAP */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="roomName" className="block text-xs font-semibold text-slate-200">
              Room Name
            </label>
            <input
              id="roomName"
              type="text"
              required
              minLength={3}
              maxLength={40}
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
              className="mt-1 w-full min-h-[46px] rounded-xl border border-sky-300/35 bg-slate-950 px-3 text-sm text-white"
            />
          </div>

          <div>
            <label htmlFor="mapSelect" className="block text-xs font-semibold text-slate-200">
              Arena Map
            </label>
            <select
              id="mapSelect"
              value={mapId}
              onChange={(e) => setMapId(e.target.value)}
              className="mt-1 w-full min-h-[46px] rounded-xl border border-sky-300/35 bg-slate-950 px-3 text-sm text-white"
            >
              {ARENA_MAP_PRESETS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.radiusMeters}m)
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 3. CUSTOM ROOM MISSION & WIN MILESTONE */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="missionSelect" className="block text-xs font-semibold text-slate-200">
              Room Mission / Win Milestone
            </label>
            <select
              id="missionSelect"
              data-testid="room-mission-select"
              value={missionType}
              onChange={(e) =>
                handleSelectMissionType(e.target.value as CreateRoomRequest['missionType'])
              }
              className="mt-1 w-full min-h-[46px] rounded-xl border border-sky-300/35 bg-slate-950 px-3 text-sm text-white"
            >
              {MISSION_OPTIONS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-200">
              Milestone Goal ({activeMissionSpec.unit})
            </label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {activeMissionSpec.presets.map((val) => (
                <button
                  key={val}
                  type="button"
                  data-testid={`milestone-${val}`}
                  onClick={() => setScoreLimit(val)}
                  className={`min-h-[38px] rounded-lg border px-2.5 font-mono text-xs font-bold ${
                    scoreLimit === val
                      ? 'border-cyan-300 bg-cyan-400/25 text-white'
                      : 'border-sky-300/20 bg-slate-950/75 text-slate-300'
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 3B. HIT-ZONE RULE: PRECISE HEADSHOT + BODY (LONG RANGE) OR BODY-ONLY (SMALL SPACE) */}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-amber-200">
            Hit Zones
          </label>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2" data-testid="hit-zone-selector">
            <button
              type="button"
              data-testid="hitzone-head-body-btn"
              onClick={() => {
                setHitZoneMode('head_and_body');
                audioManager.playEvent('ui.click');
              }}
              className={`rounded-xl border p-3 text-left transition ${
                hitZoneMode === 'head_and_body'
                  ? 'border-amber-300 bg-amber-400/20 shadow-[0_0_14px_rgba(255,184,0,0.25)]'
                  : 'border-sky-300/25 bg-slate-950/75 hover:border-amber-300/60'
              }`}
            >
              <div className="font-display text-sm font-bold uppercase text-white">
                Headshot + Body
              </div>
              <div className="mt-0.5 text-[11px] text-slate-300">
                Long-distance / outdoor. Small head zone — precise aim = instant kill.
              </div>
            </button>
            <button
              type="button"
              data-testid="hitzone-body-only-btn"
              onClick={() => {
                setHitZoneMode('body_only');
                audioManager.playEvent('ui.click');
              }}
              className={`rounded-xl border p-3 text-left transition ${
                hitZoneMode === 'body_only'
                  ? 'border-cyan-300 bg-cyan-400/20 shadow-[0_0_14px_rgba(0,229,255,0.25)]'
                  : 'border-sky-300/25 bg-slate-950/75 hover:border-cyan-300/60'
              }`}
            >
              <div className="font-display text-sm font-bold uppercase text-white">
                Body Shots Only
              </div>
              <div className="mt-0.5 text-[11px] text-slate-300">
                Small indoor spaces. No headshots — every hit counts as body damage.
              </div>
            </button>
          </div>
        </div>

        {/* 4. OPTIONAL PASSCODE & AUTO BALANCE */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-sky-300/25 bg-slate-950/70 p-3 text-xs text-slate-200">
            <input
              type="checkbox"
              checked={autoBalance}
              onChange={(e) => setAutoBalance(e.target.checked)}
              className="h-4 w-4 accent-cyan-400"
            />
            <span>Auto-balance Team A & Team B</span>
          </label>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-amber-300/25 bg-slate-950/70 p-3 text-xs text-slate-200">
            <input
              type="checkbox"
              checked={requirePasscode}
              onChange={(e) => setRequirePasscode(e.target.checked)}
              className="h-4 w-4 accent-amber-400"
            />
            <Lock className="h-3.5 w-3.5 text-amber-300" />
            <span>Optional Passcode</span>
          </label>
        </div>

        {requirePasscode && (
          <div>
            <label htmlFor="roomPasscode" className="block text-xs font-semibold text-amber-200">
              Room Passcode (4–12 letters/digits)
            </label>
            <div className="relative mt-1">
              <KeyRound className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-amber-300" />
              <input
                id="roomPasscode"
                type="text"
                required
                minLength={4}
                maxLength={12}
                placeholder="e.g. ARENA99"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value.toUpperCase())}
                className="w-full min-h-[46px] rounded-xl border border-amber-300/45 bg-slate-950 pl-9 pr-3 font-mono text-sm uppercase tracking-widest text-white"
              />
            </div>
          </div>
        )}

        {/* 5. SAFE VENUE CHECK */}
        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-3 text-xs text-emerald-100">
          <input
            type="checkbox"
            checked={hostConfirmedSafeVenue}
            onChange={(e) => setHostConfirmedSafeVenue(e.target.checked)}
            className="mt-0.5 h-5 w-5 accent-emerald-400"
          />
          <span className="flex items-start gap-1.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
            <span>
              I confirm this match takes place in a safe physical play space away from traffic, stairs, or hazards.
            </span>
          </span>
        </label>

        {error && (
          <div role="alert" className="rounded-xl border border-rose-400/60 bg-rose-500/15 p-3 text-xs text-rose-100">
            {error}
          </div>
        )}

        <Button
          type="submit"
          variant="primary"
          fullWidth
          disabled={submitting || !hostConfirmedSafeVenue}
          data-testid="create-room-submit-btn"
          className="!min-h-[52px] text-base"
        >
          <PlusCircle className="h-5 w-5" />
          <span>
            {submitting
              ? 'Creating Room...'
              : isFfa
                ? `Create Free-for-All Room (${teamSize * 2}P)`
                : `Create ${teamSize}v${teamSize} ShootAR Room`}
          </span>
        </Button>
      </form>
    </Card>
  );
}
