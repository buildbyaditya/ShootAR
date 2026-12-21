import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Ban,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  LogOut,
  Play,
  QrCode,
  RefreshCw,
  Save,
  Scale,
  Settings,
  Share2,
  ShieldAlert,
  Sliders,
  Trash2,
  Unlock,
  UserMinus,
  Users,
} from 'lucide-react';
import {
  ARENA_MAP_PRESETS,
  GAME_MODES,
  INVALID_ROOM_LINK_MESSAGE,
  NON_PHOTO_AVATARS,
  SUPPORTED_TEAM_SIZES,
  type AvatarId,
  type CreateRoomRequest,
  type HostRoomSettingsPatch,
  type ResolveInviteResponse,
  type RoomLobbyResponse,
} from '@wve/shared';
import { apiClient, ApiError } from '../lib/api';
import { isAuthExpiredError, recoverExpiredSession, withSessionRetry } from '../lib/sessionRecovery';
import { useAuthStore } from '../store/useAuthStore';
import { useRoomStore } from '../store/useRoomStore';
import { audioManager } from '../audio/AudioManager';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { QrCodeCard } from '../components/ui/QrCodeCard';
import { NonPhotoAvatar } from '../components/icons/Avatars';
import { EagleCrestIcon, TeamBadge, WolfCrestIcon } from '../components/icons/TeamBadges';

interface RoomLobbyScreenProps {
  inviteToken: string;
  onNavigatePath: (path: string) => void;
}

const MISSION_OPTIONS: ReadonlyArray<{
  id: CreateRoomRequest['missionType'];
  label: string;
}> = [
  { id: 'eliminations', label: 'Kills Milestone' },
  { id: 'points_target', label: 'Points Target' },
  { id: 'headshot_bounty', label: 'Headshot Bounty' },
];

export function RoomLobbyScreen({ inviteToken, onNavigatePath }: RoomLobbyScreenProps) {
  const { token: authToken, profile, setSession, signOut } = useAuthStore();
  const { lastCreatedRoom, updateRoomSummary, updateInvite, clearCreatedRoom } = useRoomStore();

  const [loading, setLoading] = useState(true);
  const [resolved, setResolved] = useState<ResolveInviteResponse | null>(null);
  const [lobby, setLobby] = useState<RoomLobbyResponse | null>(null);
  const [passcode, setPasscode] = useState('');
  const [passcodeError, setPasscodeError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  // Quick guest profile creation inside /room/:inviteToken
  const [guestName, setGuestName] = useState('');
  const [guestAvatar, setGuestAvatar] = useState<AvatarId>('eagle-crest');
  const [guestSafetyOk, setGuestSafetyOk] = useState(false);
  const [guestBusy, setGuestBusy] = useState(false);

  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [hostBusy, setHostBusy] = useState(false);
  const [revokedNotice, setRevokedNotice] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Host-only collapsible panels (Invite QR & Full Room Settings)
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showHostSettings, setShowHostSettings] = useState(false);
  const [editRoomName, setEditRoomName] = useState('ShootAR Arena');
  const [editFormat, setEditFormat] = useState<'ffa' | 'squad'>('squad');
  const [editTeamSize, setEditTeamSize] = useState(1);
  const [editMapId, setEditMapId] = useState('outpost_ridge');
  const [editMissionType, setEditMissionType] =
    useState<CreateRoomRequest['missionType']>('eliminations');
  const [editScoreLimit, setEditScoreLimit] = useState(7);
  const [editDurationSec, setEditDurationSec] = useState(300);
  const [editHitZoneMode, setEditHitZoneMode] = useState<'head_and_body' | 'body_only'>(
    'head_and_body',
  );
  const [editAutoBalance, setEditAutoBalance] = useState(false);
  const [editRequirePasscode, setEditRequirePasscode] = useState(false);
  const [editPasscode, setEditPasscode] = useState('');

  // Prevents the guest-join -> setSession double-resolve race condition that caused 409 ROOM_FULL,
  // while still reloading properly when navigating between two different /room/:token URLs!
  const joinedTokenRef = useRef<string | null>(null);
  const joinedRoomIdRef = useRef<string | null>(null);
  const joinedInviteTokenRef = useRef<string | null>(null);
  const activeInviteTokenRef = useRef<string>(inviteToken);
  activeInviteTokenRef.current = inviteToken;

  const syncSettingsFromLobby = useCallback((l: RoomLobbyResponse) => {
    setEditRoomName(l.room.roomName);
    setEditFormat(l.room.mode === 'free_for_all' ? 'ffa' : 'squad');
    setEditTeamSize(l.room.teamSize);
    setEditMapId(l.room.mapId ?? 'outpost_ridge');
    setEditMissionType(
      l.room.missionType === 'points_target' || l.room.missionType === 'headshot_bounty'
        ? l.room.missionType
        : 'eliminations',
    );
    setEditScoreLimit(l.room.scoreLimit);
    setEditDurationSec(l.room.matchDurationSec);
    setEditHitZoneMode(l.room.hitZoneMode === 'body_only' ? 'body_only' : 'head_and_body');
    setEditAutoBalance(Boolean(l.room.autoBalance));
    setEditRequirePasscode(Boolean(l.room.hasPasscode));
    setEditPasscode('');
  }, []);

  const enterLobby = useCallback(
    async (
      sessionToken: string,
      roomId: string,
      opts: { passcode?: string; team?: 'wolves' | 'eagles' | 'auto'; ready?: boolean } = {},
    ): Promise<RoomLobbyResponse> => {
      const attemptJoin = async (tok: string) =>
        apiClient.joinRoom(tok, roomId, {
          inviteToken: activeInviteTokenRef.current,
          passcode: opts.passcode,
          team: opts.team ?? 'auto',
          ready: opts.ready,
        });

      const { result: joined, token: activeTok } = await withSessionRetry(sessionToken, attemptJoin);
      joinedTokenRef.current = activeTok;
      joinedRoomIdRef.current = joined.room.id;
      joinedInviteTokenRef.current = activeInviteTokenRef.current;
      setLobby(joined);
      syncSettingsFromLobby(joined);
      audioManager.playEvent('ui.room_join');
      if (joined.matchInProgress && joined.role === 'player') {
        onNavigatePath(`/arena/ar-camera?room=${encodeURIComponent(joined.room.id)}`);
      }
      return joined;
    },
    [onNavigatePath, syncSettingsFromLobby],
  );

  // Initial invite resolution — runs cleanly once per inviteToken (or manual Retry)
  useEffect(() => {
    let active = true;
    const init = async () => {
      // If we JUST joined this exact inviteToken via handleGuestCreate/unlock, do NOT tear down the lobby!
      if (
        lobby &&
        joinedInviteTokenRef.current === inviteToken &&
        joinedRoomIdRef.current === lobby.room.id &&
        joinedTokenRef.current === authToken &&
        resolved?.roomId === lobby.room.id
      ) {
        setLoading(false);
        return;
      }

      setLoading(true);
      setLobby(null);
      setFatalError(null);
      setPasscodeError(null);
      setActionError(null);

      // Step 1: Resolve invite token (passing optional authToken so existing members/host never hit ROOM_FULL!)
      let currentToken = useAuthStore.getState().token;
      let res: ResolveInviteResponse;
      try {
        res = await apiClient.resolveRoomInvite({ token: inviteToken }, currentToken);
      } catch (err) {
        if (!active) return;
        audioManager.playEvent('ui.invite_expired');
        if (err instanceof ApiError && err.code === 'ROOM_FULL') {
          setFatalError('This room is currently full. Ask the host to raise the squad size or start a new room.');
        } else if (err instanceof ApiError && err.code === 'INVITE_REVOKED') {
          setFatalError('This invite link was revoked by the host. Ask the host for a fresh QR code.');
        } else if (err instanceof ApiError && err.code === 'INVITE_EXPIRED') {
          setFatalError('This invite link has expired. Ask the host to share a new invite link.');
        } else {
          setFatalError(err instanceof ApiError ? err.message : INVALID_ROOM_LINK_MESSAGE);
        }
        setLoading(false);
        return;
      }

      if (!active) return;
      setResolved(res);

      // Step 2: If unlocked & user has a session token, auto-join — with transparent 401 session recovery!
      if (res.passcodeVerified && currentToken) {
        try {
          await enterLobby(currentToken, res.roomId);
        } catch (joinErr) {
          if (!active) return;
          if (isAuthExpiredError(joinErr)) {
            // Stale localStorage session could not be refreshed -> show clean Guest Callsign form instead of "Room Unavailable"!
            signOut();
            setLobby(null);
            setPasscodeError('Session expired — enter your callsign below to join this room.');
          } else if (joinErr instanceof ApiError && joinErr.code === 'ROOM_FULL') {
            setFatalError('This room is currently full.');
          } else if (joinErr instanceof ApiError && joinErr.code === 'INVALID_PASSCODE') {
            setResolved({ ...res, requiresPasscode: true, passcodeVerified: false });
            setPasscodeError('Enter the host passcode to unlock this room.');
          } else {
            // Never trap the user on "Room Unavailable" for a transient join error; show actionable error
            setActionError(
              joinErr instanceof ApiError ? joinErr.message : 'Could not join room. Tap Retry.',
            );
          }
        }
      }

      if (active) setLoading(false);
    };
    void init();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inviteToken, retryTick]);

  // Read-only 1200ms lobby roster & match-start sync (GET /api/rooms/:id — ZERO write races!)
  useEffect(() => {
    if (!authToken || !lobby || lobby.matchInProgress) return;
    let active = true;
    const poll = setInterval(() => {
      const currentTok = useAuthStore.getState().token;
      if (!currentTok) return;
      void apiClient
        .getRoomLobby(currentTok, lobby.room.id)
        .then((updated) => {
          if (!active) return;
          setLobby(updated);
          if (updated.room.state === 'closed') {
            setFatalError('The host closed this ShootAR room.');
            return;
          }
          if (updated.matchInProgress && updated.role === 'player') {
            audioManager.playServerConfirmed('vo.match_starting');
            onNavigatePath(`/arena/ar-camera?room=${encodeURIComponent(updated.room.id)}`);
          }
        })
        .catch((err) => {
          if (!active) return;
          if (err instanceof ApiError && (err.status === 404 || err.code === 'ROOM_NOT_FOUND')) {
            setFatalError('The host closed or deleted this ShootAR room.');
          } else if (isAuthExpiredError(err)) {
            void recoverExpiredSession();
          }
        });
    }, 1200);
    return () => {
      active = false;
      clearInterval(poll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken, lobby?.room.id, lobby?.matchInProgress]);

  const handleUnlockPasscode = async (e: FormEvent) => {
    e.preventDefault();
    setPasscodeError(null);
    try {
      const currentTok = useAuthStore.getState().token;
      const res = await apiClient.resolveRoomInvite(
        {
          token: inviteToken,
          passcode: passcode.trim(),
        },
        currentTok,
      );
      setResolved(res);
      if (res.passcodeVerified && currentTok) {
        await enterLobby(currentTok, res.roomId, { passcode: passcode.trim() });
      }
    } catch (err) {
      audioManager.playEvent('ui.error');
      setPasscodeError(err instanceof ApiError ? err.message : 'Incorrect room passcode.');
    }
  };

  const handleGuestCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!guestSafetyOk || !resolved) return;
    setGuestBusy(true);
    setPasscodeError(null);
    try {
      const sess = await apiClient.createSession({
        displayName: guestName.trim(),
        avatarId: guestAvatar,
        preferredTeam: 'any',
        safetyBriefingAccepted: true,
        safetyVersion: '1.0.0',
      });
      // Mark joined refs BEFORE updating Zustand so any effect sees we are handling the join right here!
      joinedTokenRef.current = sess.token;
      joinedRoomIdRef.current = resolved.roomId;
      joinedInviteTokenRef.current = activeInviteTokenRef.current;
      setSession(sess.token, sess.expiresAt, sess.profile);
      await enterLobby(sess.token, resolved.roomId, {
        passcode: passcode.trim() || undefined,
      });
    } catch (err) {
      joinedTokenRef.current = null;
      joinedRoomIdRef.current = null;
      joinedInviteTokenRef.current = null;
      setPasscodeError(err instanceof ApiError ? err.message : 'Could not join ShootAR room.');
    } finally {
      setGuestBusy(false);
    }
  };

  const handleTeamSwitch = async (team: 'wolves' | 'eagles') => {
    const currentTok = useAuthStore.getState().token;
    if (!currentTok || !lobby || lobby.room.teamsLocked) return;
    setActionError(null);
    await audioManager.unlockFromUserGesture();
    try {
      const { result: updated } = await withSessionRetry(currentTok, (t) =>
        apiClient.joinRoom(t, lobby.room.id, {
          inviteToken: activeInviteTokenRef.current,
          passcode: passcode.trim() || undefined,
          team,
        }),
      );
      setLobby(updated);
      audioManager.playEvent('ui.team_assigned');
    } catch (err) {
      audioManager.playEvent('ui.error');
      setActionError(err instanceof ApiError ? err.message : 'Could not switch teams.');
    }
  };

  const handleToggleReady = async () => {
    const currentTok = useAuthStore.getState().token;
    if (!currentTok || !lobby || !profile) return;
    setActionError(null);
    await audioManager.unlockFromUserGesture();
    const me = lobby.players.find((p) => p.playerId === profile.id);
    try {
      const { result: updated } = await withSessionRetry(currentTok, (t) =>
        apiClient.joinRoom(t, lobby.room.id, {
          inviteToken: activeInviteTokenRef.current,
          passcode: passcode.trim() || undefined,
          team: me?.team ?? 'auto',
          ready: !(me?.ready ?? false),
        }),
      );
      setLobby(updated);
      audioManager.playEvent('ui.ready');
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Could not update ready state.');
    }
  };

  const handleHostAction = async (
    action:
      | 'lock_teams'
      | 'unlock_teams'
      | 'kick_player'
      | 'start_match'
      | 'end_match'
      | 'restart_match'
      | 'close_room'
      | 'delete_room'
      | 'auto_balance'
      | 'update_settings',
    opts: {
      targetPlayerId?: string;
      settings?: HostRoomSettingsPatch;
    } = {},
  ) => {
    const currentTok = useAuthStore.getState().token;
    if (!currentTok || !lobby) return;
    setHostBusy(true);
    setActionError(null);
    setStatusNotice(null);
    try {
      const { result: updated } = await withSessionRetry(currentTok, (t) =>
        apiClient.hostRoomAction(t, lobby.room.id, {
          action,
          targetPlayerId: opts.targetPlayerId,
          settings: opts.settings,
        }),
      );
      if (action === 'close_room' || action === 'delete_room') {
        if (lastCreatedRoom?.id === lobby.room.id) {
          clearCreatedRoom();
        }
        onNavigatePath('/manage-rooms');
        return;
      }
      setLobby(updated);
      syncSettingsFromLobby(updated);
      updateRoomSummary(updated.room);
      if (action === 'start_match' || action === 'restart_match') {
        audioManager.playServerConfirmed('vo.match_starting');
        onNavigatePath(`/arena/ar-camera?room=${encodeURIComponent(updated.room.id)}`);
      } else {
        if (action === 'update_settings') {
          setShowHostSettings(false);
          setStatusNotice('Room settings updated!');
        }
        audioManager.playEvent('ui.click');
      }
    } catch (err) {
      audioManager.playEvent('ui.error');
      setActionError(err instanceof ApiError ? err.message : 'Host action failed.');
    } finally {
      setHostBusy(false);
    }
  };

  const handleRegenerateInvite = async () => {
    const currentTok = useAuthStore.getState().token;
    if (!currentTok || !lobby) return;
    setHostBusy(true);
    setActionError(null);
    try {
      const { result: res } = await withSessionRetry(currentTok, (t) =>
        apiClient.regenerateRoomInvite(t, lobby.room.id, 120),
      );
      activeInviteTokenRef.current = res.invite.token;
      joinedInviteTokenRef.current = res.invite.token;
      setLobby((prev) => (prev ? { ...prev, invite: res.invite } : prev));
      if (lastCreatedRoom?.id === lobby.room.id) {
        updateInvite(res.invite);
      }
      setRevokedNotice(false);
      setStatusNotice('New invite link & QR generated (previous link revoked).');
      window.history.replaceState({}, '', `/room/${encodeURIComponent(res.invite.token)}`);
      audioManager.playEvent('ui.room_create');
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Could not regenerate invite.');
    } finally {
      setHostBusy(false);
    }
  };

  const handleRevokeInvite = async () => {
    const currentTok = useAuthStore.getState().token;
    if (!currentTok || !lobby) return;
    setHostBusy(true);
    setActionError(null);
    try {
      await withSessionRetry(currentTok, (t) => apiClient.revokeRoomInvite(t, lobby.room.id));
      setLobby((prev) => (prev ? { ...prev, invite: null } : prev));
      if (lastCreatedRoom?.id === lobby.room.id) {
        updateInvite(null);
      }
      setRevokedNotice(true);
      setStatusNotice('Invite link revoked. New players cannot join until you generate a fresh link.');
      audioManager.playEvent('ui.invite_expired');
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Could not revoke invite.');
    } finally {
      setHostBusy(false);
    }
  };

  const copyText = async (text: string, kind: 'link' | 'code') => {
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
      // Clipboard blocked
    }
  };

  if (loading) {
    return (
      <Card>
        <div className="py-8 text-center text-sm text-slate-300">
          Validating ShootAR room invitation...
        </div>
      </Card>
    );
  }

  if (fatalError || !resolved) {
    return (
      <Card className="border-rose-400/60">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-rose-300" />
          <div>
            <h1 className="font-display text-lg font-bold text-white">Room Unavailable</h1>
            <p className="mt-1.5 text-sm text-rose-100" data-testid="invalid-room-message">
              {fatalError ?? INVALID_ROOM_LINK_MESSAGE}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="primary" onClick={() => setRetryTick((t) => t + 1)}>
                <RefreshCw className="h-4 w-4" />
                <span>Retry</span>
              </Button>
              <Button variant="secondary" onClick={() => onNavigatePath('/join')}>
                Enter Room Code
              </Button>
              <Button variant="secondary" onClick={() => onNavigatePath('/')}>
                Return Home
              </Button>
            </div>
          </div>
        </div>
      </Card>
    );
  }

  if (resolved.requiresPasscode && !resolved.passcodeVerified) {
    return (
      <Card accent="eagles">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-200">
          <KeyRound className="h-4 w-4" /> Passcode Protected Room
        </div>
        <h1 className="mt-1 font-display text-xl font-bold text-white">{resolved.roomName}</h1>
        <form onSubmit={handleUnlockPasscode} className="mt-4 space-y-3">
          <input
            type="text"
            required
            placeholder="Enter room passcode"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value.toUpperCase())}
            className="w-full min-h-[48px] rounded-xl border border-amber-300/50 bg-slate-950 px-3.5 font-mono text-sm uppercase tracking-widest text-white"
          />
          {passcodeError && (
            <div role="alert" className="text-xs font-semibold text-rose-300">
              {passcodeError}
            </div>
          )}
          <Button type="submit" fullWidth>
            Unlock Room
          </Button>
        </form>
      </Card>
    );
  }

  // Quick Guest Profile + Safety Consent when opening invite link signed out
  if (!authToken || !profile) {
    const isResolvedFfa = resolved.mode === 'free_for_all';
    return (
      <Card accent="gold">
        <h1 className="font-hero text-3xl font-bold leading-none text-white">
          JOIN “{resolved.roomName}”
        </h1>
        <p className="mt-1 text-xs text-slate-300">
          {isResolvedFfa
            ? `Free-for-All ShootAR Match · ${resolved.playerCount}/${resolved.maxPlayers} players`
            : `${resolved.teamSize}v${resolved.teamSize} ShootAR Match · ${resolved.playerCount}/${resolved.maxPlayers} players`}
        </p>

        <form onSubmit={handleGuestCreate} className="mt-4 space-y-4">
          <div>
            <label htmlFor="guestName" className="block text-xs font-semibold text-slate-200">
              Callsign / Display Name
            </label>
            <input
              id="guestName"
              type="text"
              required
              minLength={2}
              maxLength={24}
              placeholder="e.g. StrikerB"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              className="mt-1 w-full min-h-[46px] rounded-xl border border-sky-300/35 bg-slate-950 px-3 text-sm text-white"
            />
          </div>

          <div className="grid grid-cols-4 gap-2">
            {NON_PHOTO_AVATARS.slice(0, 4).map((av) => (
              <button
                key={av.id}
                type="button"
                onClick={() => setGuestAvatar(av.id)}
                className={`flex flex-col items-center rounded-xl border p-2 ${
                  guestAvatar === av.id
                    ? 'border-cyan-300 bg-cyan-400/20'
                    : 'border-sky-300/20 bg-slate-950/60'
                }`}
              >
                <NonPhotoAvatar avatarId={av.id} size={38} />
                <span className="mt-1 text-[10px] text-slate-200">{av.label}</span>
              </button>
            ))}
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-3 text-xs text-emerald-100">
            <input
              type="checkbox"
              checked={guestSafetyOk}
              onChange={(e) => setGuestSafetyOk(e.target.checked)}
              className="mt-0.5 h-5 w-5 accent-emerald-400"
            />
            <span>
              I confirm I am in a safe physical play area and understand camera processing remains strictly on-device.
            </span>
          </label>

          {passcodeError && (
            <div role="alert" className="text-xs font-semibold text-rose-300">
              {passcodeError}
            </div>
          )}

          <Button type="submit" fullWidth disabled={guestBusy || !guestSafetyOk || guestName.trim().length < 2}>
            {guestBusy ? 'Joining Room...' : 'Join ShootAR Room'}
          </Button>
        </form>
      </Card>
    );
  }

  if (!lobby) {
    return (
      <Card className="space-y-3 text-center">
        <div className="py-4 text-sm text-slate-300">
          {actionError ? actionError : 'Connecting to ShootAR room...'}
        </div>
        {actionError && (
          <div className="flex justify-center gap-2">
            <Button variant="primary" onClick={() => setRetryTick((t) => t + 1)}>
              <RefreshCw className="h-4 w-4" />
              <span>Retry Join</span>
            </Button>
            <Button variant="secondary" onClick={() => onNavigatePath('/')}>
              Return Home
            </Button>
          </div>
        )}
      </Card>
    );
  }

  const isFfaRoom = lobby.room.mode === 'free_for_all';
  const teamA = lobby.players.filter((p) => p.team === 'wolves');
  const teamB = lobby.players.filter((p) => p.team === 'eagles');
  const me = lobby.players.find((p) => p.playerId === profile.id);
  const isHost = lobby.role === 'host';
  const activeMapPreset =
    ARENA_MAP_PRESETS.find((m) => m.id === lobby.room.mapId) ?? ARENA_MAP_PRESETS[0]!;
  const missionUnitLabel =
    lobby.room.missionType === 'points_target'
      ? 'Points'
      : lobby.room.missionType === 'headshot_bounty'
        ? 'Headshots'
        : 'Kills';

  return (
    <div className="space-y-4">
      {/* Room Header */}
      <Card accent="gold">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-amber-400/20 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-amber-200">
                {lobby.room.lifecycleState ?? (lobby.matchInProgress ? 'LIVE' : 'WAITING_FOR_PLAYERS')}
              </span>
              <span className="font-mono text-xs font-bold text-cyan-200">
                {lobby.room.code}
              </span>
            </div>
            <h1 className="mt-1 font-hero text-3xl font-bold leading-none text-white">
              {lobby.room.roomName}
            </h1>
            <p className="mt-1 text-xs text-slate-300">
              {isFfaRoom ? 'Free-for-All' : `${lobby.room.teamSize}v${lobby.room.teamSize}`} ·{' '}
              {activeMapPreset.name} · {GAME_MODES[lobby.room.mode].name} · Goal{' '}
              {lobby.room.scoreLimit} {missionUnitLabel} ·{' '}
              {lobby.room.hitZoneMode === 'body_only' ? 'Body Shots Only' : 'Headshot + Body'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div
              data-testid="room-player-count"
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-300/30 bg-slate-950/80 px-3 py-1.5 text-xs font-bold text-white"
            >
              <Users className="h-4 w-4 text-cyan-300" />
              <span>
                {lobby.players.length} / {lobby.room.maxPlayers}
              </span>
            </div>
            {!isHost && (
              <button
                type="button"
                onClick={() => onNavigatePath('/')}
                aria-label="Leave Room"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-rose-400/40 bg-rose-500/15 text-rose-200"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {statusNotice && (
          <div
            role="status"
            className="mt-3 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-100"
          >
            {statusNotice}
          </div>
        )}

        {actionError && (
          <div role="alert" className="mt-3 rounded-xl border border-rose-400/60 bg-rose-500/15 px-3 py-2 text-xs text-rose-100">
            {actionError}
          </div>
        )}
      </Card>

      {/* FREE-FOR-ALL UNIFIED CONTENDERS ROSTER OR SQUAD VS SQUAD TEAM ROSTERS */}
      {isFfaRoom ? (
        <Card accent="gold" className="space-y-3" data-testid="ffa-roster">
          <div className="flex items-center justify-between">
            <span className="font-hero text-xl font-bold text-amber-300">
              FREE-FOR-ALL CONTENDERS
            </span>
            <span className="font-mono text-xs font-bold text-slate-300">
              {lobby.players.length} / {lobby.room.maxPlayers}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {lobby.players.map((p) => (
              <div
                key={p.playerId}
                className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-slate-950/75 p-2.5"
              >
                <div className="flex items-center gap-2.5">
                  <NonPhotoAvatar avatarId={p.avatarId} size={34} />
                  <div>
                    <div className="text-sm font-bold text-white">
                      {p.displayName}{' '}
                      {p.isHost && <span className="text-[10px] text-amber-300">(HOST)</span>}
                    </div>
                    <div className="text-[11px] text-slate-300">
                      {p.ready ? 'Ready' : 'Not ready'}
                    </div>
                  </div>
                </div>
                {isHost && !p.isHost && (
                  <button
                    type="button"
                    disabled={hostBusy}
                    onClick={() => void handleHostAction('kick_player', { targetPlayerId: p.playerId })}
                    className="rounded-lg p-1.5 text-rose-300 hover:bg-rose-500/20"
                    title="Remove player"
                  >
                    <UserMinus className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Card accent="wolves" className="space-y-3" data-testid="team-a-roster">
            <div className="flex items-center justify-between">
              <TeamBadge team="wolves" />
              <span className="font-mono text-xs font-bold text-slate-300">
                {teamA.length} / {lobby.room.teamSize}
              </span>
            </div>

            <div className="space-y-2">
              {teamA.map((p) => (
                <div
                  key={p.playerId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-orange-400/25 bg-slate-950/75 p-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <NonPhotoAvatar avatarId={p.avatarId} size={34} />
                    <div>
                      <div className="text-sm font-bold text-white">
                        {p.displayName} {p.isHost && <span className="text-[10px] text-amber-300">(HOST)</span>}
                      </div>
                      <div className="text-[11px] text-slate-300">
                        {p.ready ? 'Ready' : 'Not ready'}
                      </div>
                    </div>
                  </div>
                  {isHost && !p.isHost && (
                    <button
                      type="button"
                      disabled={hostBusy}
                      onClick={() => void handleHostAction('kick_player', { targetPlayerId: p.playerId })}
                      className="rounded-lg p-1.5 text-rose-300 hover:bg-rose-500/20"
                      title="Remove player"
                    >
                      <UserMinus className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
              {teamA.length === 0 && (
                <div className="rounded-xl border border-dashed border-slate-700 py-4 text-center text-xs text-slate-400">
                  Waiting for Team A...
                </div>
              )}
            </div>

            {me && !lobby.room.teamsLocked && me.team !== 'wolves' && (
              <Button
                variant="wolves"
                fullWidth
                disabled={teamA.length >= lobby.room.teamSize}
                onClick={() => void handleTeamSwitch('wolves')}
                data-testid="join-team-a-btn"
              >
                <WolfCrestIcon size={18} />
                <span>{teamA.length >= lobby.room.teamSize ? 'Team A Full' : 'Join Team A'}</span>
              </Button>
            )}
          </Card>

          <Card accent="eagles" className="space-y-3" data-testid="team-b-roster">
            <div className="flex items-center justify-between">
              <TeamBadge team="eagles" />
              <span className="font-mono text-xs font-bold text-slate-300">
                {teamB.length} / {lobby.room.teamSize}
              </span>
            </div>

            <div className="space-y-2">
              {teamB.map((p) => (
                <div
                  key={p.playerId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-cyan-400/25 bg-slate-950/75 p-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <NonPhotoAvatar avatarId={p.avatarId} size={34} />
                    <div>
                      <div className="text-sm font-bold text-white">
                        {p.displayName} {p.isHost && <span className="text-[10px] text-amber-300">(HOST)</span>}
                      </div>
                      <div className="text-[11px] text-slate-300">
                        {p.ready ? 'Ready' : 'Not ready'}
                      </div>
                    </div>
                  </div>
                  {isHost && !p.isHost && (
                    <button
                      type="button"
                      disabled={hostBusy}
                      onClick={() => void handleHostAction('kick_player', { targetPlayerId: p.playerId })}
                      className="rounded-lg p-1.5 text-rose-300 hover:bg-rose-500/20"
                      title="Remove player"
                    >
                      <UserMinus className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
              {teamB.length === 0 && (
                <div className="rounded-xl border border-dashed border-slate-700 py-4 text-center text-xs text-slate-400">
                  Waiting for Team B...
                </div>
              )}
            </div>

            {me && !lobby.room.teamsLocked && me.team !== 'eagles' && (
              <Button
                variant="eagles"
                fullWidth
                disabled={teamB.length >= lobby.room.teamSize}
                onClick={() => void handleTeamSwitch('eagles')}
                data-testid="join-team-b-btn"
              >
                <EagleCrestIcon size={18} />
                <span>{teamB.length >= lobby.room.teamSize ? 'Team B Full' : 'Join Team B'}</span>
              </Button>
            )}
          </Card>
        </div>
      )}

      {/* NORMAL PLAYER CONTROLS (STRICTLY SIMPLE: READY + WAITING FOR HOST — NO HOST SETTINGS!) */}
      {!isHost && (
        <Card className="space-y-3 text-center" data-testid="player-only-controls">
          {lobby.matchInProgress ? (
            <Button
              variant="primary"
              fullWidth
              onClick={() =>
                onNavigatePath(`/arena/ar-camera?room=${encodeURIComponent(lobby.room.id)}`)
              }
            >
              <Play className="h-4 w-4" />
              <span>Enter Live Match</span>
            </Button>
          ) : (
            <>
              {me && (
                <Button
                  variant={me.ready ? 'secondary' : 'primary'}
                  fullWidth
                  onClick={() => void handleToggleReady()}
                  data-testid="player-ready-btn"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{me.ready ? 'Ready ✓ (Tap to Unready)' : 'Mark Ready'}</span>
                </Button>
              )}
              <p className="text-xs font-semibold text-slate-400">
                Waiting for host to start the{' '}
                {isFfaRoom ? 'Free-for-All' : `${lobby.room.teamSize}v${lobby.room.teamSize}`}{' '}
                match...
              </p>
            </>
          )}
        </Card>
      )}

      {/* HOST-ONLY CONTROLS (SERVER-ENFORCED) */}
      {isHost && (
        <Card className="space-y-4" data-testid="host-only-controls">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-amber-300">
              HOST ROOM MANAGEMENT
            </span>
            <div className="flex flex-wrap gap-1.5">
              <Button
                variant="secondary"
                onClick={() => setShowInviteModal((v) => !v)}
                className="!min-h-[38px] text-xs"
                data-testid="toggle-invite-btn"
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>{showInviteModal ? 'Hide QR' : 'Invite QR'}</span>
              </Button>
              <Button
                variant="secondary"
                onClick={() => setShowHostSettings((v) => !v)}
                className="!min-h-[38px] text-xs"
                data-testid="toggle-host-settings-btn"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>Edit Settings</span>
              </Button>
              <Button
                variant="secondary"
                onClick={() => onNavigatePath('/manage-rooms')}
                className="!min-h-[38px] text-xs"
                data-testid="open-manage-rooms-btn"
              >
                <Sliders className="h-3.5 w-3.5" />
                <span>All Rooms</span>
              </Button>
            </div>
          </div>

          {/* Primary Host START MATCH button */}
          <Button
            variant="primary"
            fullWidth
            disabled={hostBusy}
            onClick={() =>
              void handleHostAction(lobby.matchInProgress ? 'restart_match' : 'start_match')
            }
            data-testid="host-start-match-btn"
            className="!min-h-[54px] text-base tracking-widest"
          >
            <Play className="h-5 w-5" />
            <span>{lobby.matchInProgress ? 'ENTER / RESTART MATCH' : 'START MATCH'}</span>
          </Button>

          <div className="grid grid-cols-3 gap-2">
            {!isFfaRoom ? (
              <Button
                variant="secondary"
                disabled={hostBusy}
                onClick={() => void handleHostAction('auto_balance')}
                className="!min-h-[40px] text-xs"
              >
                <Scale className="h-3.5 w-3.5" />
                <span>Balance</span>
              </Button>
            ) : (
              <Button
                variant="secondary"
                disabled={hostBusy}
                onClick={() => void handleRevokeInvite()}
                className="!min-h-[40px] text-xs"
              >
                <Ban className="h-3.5 w-3.5" />
                <span>Revoke QR</span>
              </Button>
            )}

            <Button
              variant="secondary"
              disabled={hostBusy}
              onClick={() =>
                void handleHostAction(lobby.room.teamsLocked ? 'unlock_teams' : 'lock_teams')
              }
              className="!min-h-[40px] text-xs"
            >
              {lobby.room.teamsLocked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
              <span>{lobby.room.teamsLocked ? 'Unlock' : 'Lock'}</span>
            </Button>

            {!confirmDelete ? (
              <Button
                variant="danger"
                disabled={hostBusy}
                onClick={() => setConfirmDelete(true)}
                className="!min-h-[40px] text-xs"
                data-testid="lobby-delete-room-btn"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </Button>
            ) : (
              <div className="flex gap-1">
                <Button
                  variant="danger"
                  disabled={hostBusy}
                  onClick={() => void handleHostAction('delete_room')}
                  className="!min-h-[40px] flex-1 !px-1.5 text-xs"
                  data-testid="lobby-confirm-delete-btn"
                >
                  <span>Delete!</span>
                </Button>
                <Button
                  variant="secondary"
                  disabled={hostBusy}
                  onClick={() => setConfirmDelete(false)}
                  className="!min-h-[40px] !px-2 text-xs"
                >
                  <span>No</span>
                </Button>
              </div>
            )}
          </div>

          {/* FULL HOST MATCH SETTINGS DRAWER (Name, FFA/VS Mode, 1v1..8v8, Map, Mission, Score, Passcode) */}
          {showHostSettings && (
            <div
              data-testid="host-settings-drawer"
              className="space-y-4 rounded-2xl border border-amber-300/35 bg-slate-950/90 p-4"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-300">Room Name</label>
                <input
                  type="text"
                  minLength={3}
                  maxLength={40}
                  value={editRoomName}
                  onChange={(e) => setEditRoomName(e.target.value)}
                  className="mt-1 w-full min-h-[42px] rounded-xl border border-sky-300/30 bg-slate-900 px-3 text-sm text-white"
                />
              </div>

              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-200">
                  Combat Mode
                </div>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEditFormat('squad')}
                    className={`min-h-[40px] rounded-lg border font-display text-xs font-bold uppercase ${
                      editFormat === 'squad'
                        ? 'border-amber-300 bg-amber-400 text-slate-950'
                        : 'border-sky-300/20 bg-slate-900 text-white'
                    }`}
                  >
                    Squad vs. Squad
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditFormat('ffa')}
                    className={`min-h-[40px] rounded-lg border font-display text-xs font-bold uppercase ${
                      editFormat === 'ffa'
                        ? 'border-rose-400 bg-rose-500 text-white'
                        : 'border-sky-300/20 bg-slate-900 text-white'
                    }`}
                  >
                    Free-for-All
                  </button>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-200">
                  {editFormat === 'ffa' ? 'Max Contenders (2P – 16P)' : 'Match Size (1v1 – 8v8)'}
                </div>
                <div className="mt-2 grid grid-cols-4 gap-1.5">
                  {SUPPORTED_TEAM_SIZES.map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setEditTeamSize(sz)}
                      className={`min-h-[40px] rounded-lg border font-display text-xs font-bold ${
                        editTeamSize === sz
                          ? 'border-amber-300 bg-amber-400 text-slate-950'
                          : 'border-sky-300/20 bg-slate-900 text-white'
                      }`}
                    >
                      {editFormat === 'ffa' ? `${sz * 2}P` : `${sz}v${sz}`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-300">Map</label>
                  <select
                    value={editMapId}
                    onChange={(e) => setEditMapId(e.target.value)}
                    className="mt-1 w-full min-h-[42px] rounded-xl border border-sky-300/30 bg-slate-900 px-3 text-xs text-white"
                  >
                    {ARENA_MAP_PRESETS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300">Mission</label>
                  <select
                    value={editMissionType}
                    onChange={(e) =>
                      setEditMissionType(e.target.value as CreateRoomRequest['missionType'])
                    }
                    className="mt-1 w-full min-h-[42px] rounded-xl border border-sky-300/30 bg-slate-900 px-3 text-xs text-white"
                  >
                    {MISSION_OPTIONS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300">
                    Win Target
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={5000}
                    value={editScoreLimit}
                    onChange={(e) => setEditScoreLimit(Number(e.target.value) || 7)}
                    className="mt-1 w-full min-h-[42px] rounded-xl border border-sky-300/30 bg-slate-900 px-3 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300">
                    Duration (Seconds)
                  </label>
                  <input
                    type="number"
                    min={120}
                    max={1200}
                    step={30}
                    value={editDurationSec}
                    onChange={(e) => setEditDurationSec(Number(e.target.value) || 300)}
                    className="mt-1 w-full min-h-[42px] rounded-xl border border-sky-300/30 bg-slate-900 px-3 font-mono text-xs text-white"
                  />
                </div>
              </div>

              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-200">
                  Hit Zones
                </div>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEditHitZoneMode('head_and_body')}
                    className={`min-h-[40px] rounded-lg border font-display text-xs font-bold uppercase ${
                      editHitZoneMode === 'head_and_body'
                        ? 'border-amber-300 bg-amber-400 text-slate-950'
                        : 'border-sky-300/20 bg-slate-900 text-white'
                    }`}
                  >
                    Headshot + Body
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditHitZoneMode('body_only')}
                    className={`min-h-[40px] rounded-lg border font-display text-xs font-bold uppercase ${
                      editHitZoneMode === 'body_only'
                        ? 'border-cyan-300 bg-cyan-400 text-slate-950'
                        : 'border-sky-300/20 bg-slate-900 text-white'
                    }`}
                  >
                    Body Only
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {editFormat === 'squad' && (
                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-sky-300/20 bg-slate-900/70 p-2.5 text-xs text-slate-200">
                    <input
                      type="checkbox"
                      checked={editAutoBalance}
                      onChange={(e) => setEditAutoBalance(e.target.checked)}
                      className="h-4 w-4 accent-cyan-400"
                    />
                    <span>Auto-balance Teams</span>
                  </label>
                )}
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-amber-300/25 bg-slate-900/70 p-2.5 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={editRequirePasscode}
                    onChange={(e) => setEditRequirePasscode(e.target.checked)}
                    className="h-4 w-4 accent-amber-400"
                  />
                  <KeyRound className="h-3.5 w-3.5 text-amber-300" />
                  <span>Passcode Lock</span>
                </label>
              </div>

              {editRequirePasscode && (
                <div>
                  <label className="block text-xs font-semibold text-amber-200">
                    {lobby.room.hasPasscode
                      ? 'New Passcode (blank keeps current)'
                      : 'Room Passcode (4–12 letters/digits)'}
                  </label>
                  <input
                    type="text"
                    minLength={4}
                    maxLength={12}
                    placeholder="e.g. ARENA99"
                    value={editPasscode}
                    onChange={(e) => setEditPasscode(e.target.value.toUpperCase())}
                    className="mt-1 w-full min-h-[42px] rounded-xl border border-amber-300/40 bg-slate-900 px-3 font-mono text-xs uppercase tracking-widest text-white"
                  />
                </div>
              )}

              <Button
                variant="primary"
                fullWidth
                disabled={hostBusy || editRoomName.trim().length < 3}
                onClick={() =>
                  void handleHostAction('update_settings', {
                    settings: {
                      roomName: editRoomName.trim(),
                      mode:
                        editFormat === 'ffa'
                          ? 'free_for_all'
                          : editTeamSize === 1
                            ? 'duel_1v1'
                            : 'squad_clash',
                      teamSize: editTeamSize,
                      mapId: editMapId,
                      missionType: editMissionType,
                      scoreLimit: editScoreLimit,
                      matchDurationSec: editDurationSec,
                      hitZoneMode: editHitZoneMode,
                      autoBalance: editFormat === 'ffa' ? false : editAutoBalance,
                      requirePasscode: editRequirePasscode,
                      ...(editRequirePasscode && editPasscode.trim().length > 0
                        ? { passcode: editPasscode.trim().toUpperCase() }
                        : {}),
                    },
                  })
                }
                data-testid="save-host-settings-btn"
              >
                <Save className="h-4 w-4" />
                <span>Save Match Settings</span>
              </Button>
            </div>
          )}

          {/* CLEAN INVITE QR & SHARE BOX */}
          {showInviteModal && (
            <div className="space-y-4 rounded-2xl border border-sky-300/25 bg-slate-950/90 p-4 text-center">
              {lobby.invite ? (
                <>
                  <div className="mx-auto flex flex-col items-center gap-1.5">
                    <QrCodeCard value={lobby.invite.inviteUrl} size={196} />
                    <span className="font-mono text-[11px] font-bold uppercase text-cyan-200">
                      Scan to Join · Code: {lobby.invite.visibleCode}
                    </span>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button variant="primary" onClick={() => void copyText(lobby.invite!.inviteUrl, 'link')}>
                      {copiedLink ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                      <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
                    </Button>
                    <Button variant="secondary" onClick={() => void copyText(lobby.invite!.visibleCode, 'code')}>
                      {copiedCode ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                      <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
                    </Button>
                    {typeof navigator !== 'undefined' && 'share' in navigator && (
                      <Button
                        variant="secondary"
                        onClick={() =>
                          void navigator.share({
                            title: `Join ${lobby.room.roomName} · ShootAR`,
                            url: lobby.invite!.inviteUrl,
                          })
                        }
                      >
                        <Share2 className="h-4 w-4" />
                        <span>Share</span>
                      </Button>
                    )}
                    <Button variant="secondary" disabled={hostBusy} onClick={() => void handleRegenerateInvite()}>
                      <RefreshCw className="h-4 w-4" />
                      <span>New Link</span>
                    </Button>
                    <Button variant="danger" disabled={hostBusy} onClick={() => void handleRevokeInvite()}>
                      <Ban className="h-4 w-4" />
                      <span>Revoke</span>
                    </Button>
                  </div>
                </>
              ) : (
                <div className="space-y-3 py-2">
                  <p className="text-xs text-amber-200">
                    Invite link is currently revoked or expired. Generate a new invite to let friends join.
                  </p>
                  <Button variant="primary" disabled={hostBusy} onClick={() => void handleRegenerateInvite()}>
                    <RefreshCw className="h-4 w-4" />
                    <span>Generate Fresh Invite QR</span>
                  </Button>
                </div>
              )}
            </div>
          )}

          {revokedNotice && !lobby.invite && !showInviteModal && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/50 bg-amber-400/15 p-3 text-xs text-amber-100">
              <span>Invite link revoked. Generate a fresh link when ready.</span>
              <Button
                variant="secondary"
                disabled={hostBusy}
                onClick={() => void handleRegenerateInvite()}
                className="!min-h-[34px] text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>New Invite</span>
              </Button>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
