import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Ban,
  Check,
  Copy,
  KeyRound,
  Lock,
  PlusCircle,
  QrCode,
  RefreshCw,
  Save,
  Settings,
  Share2,
  Sliders,
  Trash2,
  Unlock,
  UserMinus,
  Users,
} from 'lucide-react';
import {
  ARENA_MAP_PRESETS,
  GAME_MODES,
  SUPPORTED_TEAM_SIZES,
  type CreateRoomRequest,
  type HostRoomSettingsPatch,
  type ManagedRoomEntry,
} from '@wve/shared';
import { apiClient, ApiError } from '../lib/api';
import { withSessionRetry } from '../lib/sessionRecovery';
import { useAuthStore } from '../store/useAuthStore';
import { useRoomStore } from '../store/useRoomStore';
import { audioManager } from '../audio/AudioManager';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { QrCodeCard } from '../components/ui/QrCodeCard';
import { NonPhotoAvatar } from '../components/icons/Avatars';

interface ManageRoomsScreenProps {
  onNavigatePath: (path: string) => void;
}

const MISSION_OPTIONS: ReadonlyArray<{
  id: CreateRoomRequest['missionType'];
  label: string;
  unit: string;
}> = [
  { id: 'eliminations', label: 'Kills Milestone', unit: 'Kills' },
  { id: 'points_target', label: 'Points Target', unit: 'PTS' },
  { id: 'headshot_bounty', label: 'Headshot Bounty', unit: 'Headshots' },
];

interface RoomEditDraft {
  roomName: string;
  format: 'ffa' | 'squad';
  teamSize: number;
  mapId: string;
  missionType: CreateRoomRequest['missionType'];
  scoreLimit: number;
  matchDurationSec: number;
  hitZoneMode: 'head_and_body' | 'body_only';
  autoBalance: boolean;
  requirePasscode: boolean;
  passcode: string;
}

function buildDraftFromEntry(entry: ManagedRoomEntry): RoomEditDraft {
  const mission =
    entry.room.missionType === 'points_target' || entry.room.missionType === 'headshot_bounty'
      ? entry.room.missionType
      : 'eliminations';
  return {
    roomName: entry.room.roomName,
    format: entry.room.mode === 'free_for_all' ? 'ffa' : 'squad',
    teamSize: entry.room.teamSize,
    mapId: entry.room.mapId ?? 'outpost_ridge',
    missionType: mission,
    scoreLimit: entry.room.scoreLimit,
    matchDurationSec: entry.room.matchDurationSec,
    hitZoneMode: entry.room.hitZoneMode === 'body_only' ? 'body_only' : 'head_and_body',
    autoBalance: Boolean(entry.room.autoBalance),
    requirePasscode: Boolean(entry.room.hasPasscode),
    passcode: '',
  };
}

export function ManageRoomsScreen({ onNavigatePath }: ManageRoomsScreenProps) {
  const authToken = useAuthStore((s) => s.token);
  const { lastCreatedRoom, updateRoomSummary, updateInvite, clearCreatedRoom } = useRoomStore();

  const [rooms, setRooms] = useState<ManagedRoomEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyRoomId, setBusyRoomId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [expandedQrId, setExpandedQrId] = useState<string | null>(null);
  const [editingRoomId, setEditingRoomId] = useState<string | null>(null);
  const [draft, setDraft] = useState<RoomEditDraft | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadRooms = useCallback(async () => {
    const token = useAuthStore.getState().token;
    if (!token) {
      setRooms([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { result } = await withSessionRetry(token, (t) => apiClient.listMyRooms(t));
      const list: ManagedRoomEntry[] =
        result.managed ??
        result.rooms.map((r) => ({
          room: r,
          players: [],
          invite: null,
          inviteStatus: 'none',
          matchInProgress: r.state === 'active',
        }));
      setRooms(list);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load your rooms.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms, authToken]);

  const showSuccess = (msg: string) => {
    setNotice(msg);
    setError(null);
    setTimeout(() => {
      setNotice((cur) => (cur === msg ? null : cur));
    }, 3500);
  };

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
      audioManager.playEvent('ui.click');
    } catch {
      setError('Clipboard unavailable — copy the code or link directly.');
    }
  };

  const handleRevoke = async (entry: ManagedRoomEntry) => {
    const token = useAuthStore.getState().token;
    if (!token) return;
    setBusyRoomId(entry.room.id);
    setError(null);
    try {
      await withSessionRetry(token, (t) => apiClient.revokeRoomInvite(t, entry.room.id));
      setRooms((prev) =>
        prev.map((item) =>
          item.room.id === entry.room.id
            ? { ...item, invite: null, inviteStatus: 'revoked' }
            : item,
        ),
      );
      if (lastCreatedRoom?.id === entry.room.id) {
        updateInvite(null);
      }
      audioManager.playEvent('ui.invite_expired');
      showSuccess(`Invite link revoked for “${entry.room.roomName}”.`);
    } catch (err) {
      audioManager.playEvent('ui.error');
      setError(err instanceof ApiError ? err.message : 'Failed to revoke invite.');
    } finally {
      setBusyRoomId(null);
    }
  };

  const handleRegenerate = async (entry: ManagedRoomEntry) => {
    const token = useAuthStore.getState().token;
    if (!token) return;
    setBusyRoomId(entry.room.id);
    setError(null);
    try {
      const { result } = await withSessionRetry(token, (t) =>
        apiClient.regenerateRoomInvite(t, entry.room.id, 120),
      );
      setRooms((prev) =>
        prev.map((item) =>
          item.room.id === entry.room.id
            ? { ...item, invite: result.invite, inviteStatus: 'active' }
            : item,
        ),
      );
      if (lastCreatedRoom?.id === entry.room.id) {
        updateInvite(result.invite);
      }
      setExpandedQrId(entry.room.id);
      audioManager.playEvent('ui.room_create');
      showSuccess(`Fresh invite link & QR generated for “${entry.room.roomName}”.`);
    } catch (err) {
      audioManager.playEvent('ui.error');
      setError(err instanceof ApiError ? err.message : 'Failed to regenerate invite.');
    } finally {
      setBusyRoomId(null);
    }
  };

  const handleToggleTeamsLock = async (entry: ManagedRoomEntry) => {
    const token = useAuthStore.getState().token;
    if (!token) return;
    setBusyRoomId(entry.room.id);
    setError(null);
    try {
      const action = entry.room.teamsLocked ? 'unlock_teams' : 'lock_teams';
      const { result } = await withSessionRetry(token, (t) =>
        apiClient.hostRoomAction(t, entry.room.id, { action }),
      );
      setRooms((prev) =>
        prev.map((item) =>
          item.room.id === entry.room.id
            ? { ...item, room: result.room, players: result.players }
            : item,
        ),
      );
      updateRoomSummary(result.room);
      audioManager.playEvent('ui.click');
      showSuccess(result.room.teamsLocked ? 'Teams locked.' : 'Teams unlocked.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update team lock.');
    } finally {
      setBusyRoomId(null);
    }
  };

  const handleKickPlayer = async (entry: ManagedRoomEntry, playerId: string) => {
    const token = useAuthStore.getState().token;
    if (!token) return;
    setBusyRoomId(entry.room.id);
    setError(null);
    try {
      const { result } = await withSessionRetry(token, (t) =>
        apiClient.hostRoomAction(t, entry.room.id, {
          action: 'kick_player',
          targetPlayerId: playerId,
        }),
      );
      setRooms((prev) =>
        prev.map((item) =>
          item.room.id === entry.room.id
            ? { ...item, room: result.room, players: result.players }
            : item,
        ),
      );
      updateRoomSummary(result.room);
      showSuccess('Player removed from room.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not remove player.');
    } finally {
      setBusyRoomId(null);
    }
  };

  const handleSaveSettings = async (entry: ManagedRoomEntry) => {
    const token = useAuthStore.getState().token;
    if (!token || !draft) return;
    setBusyRoomId(entry.room.id);
    setError(null);

    const nextMode: HostRoomSettingsPatch['mode'] =
      draft.format === 'ffa'
        ? 'free_for_all'
        : draft.teamSize === 1
          ? 'duel_1v1'
          : 'squad_clash';

    const settingsPayload: HostRoomSettingsPatch = {
      roomName: draft.roomName.trim(),
      mode: nextMode,
      teamSize: draft.teamSize,
      mapId: draft.mapId,
      missionType: draft.missionType,
      scoreLimit: Math.max(1, Math.min(5000, Number(draft.scoreLimit) || 7)),
      matchDurationSec: Math.max(120, Math.min(1200, Number(draft.matchDurationSec) || 300)),
      hitZoneMode: draft.hitZoneMode,
      autoBalance: draft.format === 'ffa' ? false : draft.autoBalance,
      requirePasscode: draft.requirePasscode,
      ...(draft.requirePasscode && draft.passcode.trim().length > 0
        ? { passcode: draft.passcode.trim().toUpperCase() }
        : {}),
    };

    try {
      const { result } = await withSessionRetry(token, (t) =>
        apiClient.hostRoomAction(t, entry.room.id, {
          action: 'update_settings',
          settings: settingsPayload,
        }),
      );
      setRooms((prev) =>
        prev.map((item) =>
          item.room.id === entry.room.id
            ? {
                ...item,
                room: result.room,
                players: result.players,
                invite: result.invite ?? item.invite,
                matchInProgress: result.matchInProgress,
              }
            : item,
        ),
      );
      updateRoomSummary(result.room);
      setEditingRoomId(null);
      setDraft(null);
      audioManager.playEvent('ui.click');
      showSuccess(`Saved room settings for “${result.room.roomName}”.`);
    } catch (err) {
      audioManager.playEvent('ui.error');
      setError(err instanceof ApiError ? err.message : 'Failed to save room settings.');
    } finally {
      setBusyRoomId(null);
    }
  };

  const handleDeleteRoom = async (entry: ManagedRoomEntry) => {
    const token = useAuthStore.getState().token;
    if (!token) return;
    setBusyRoomId(entry.room.id);
    setError(null);
    try {
      await withSessionRetry(token, (t) => apiClient.deleteRoom(t, entry.room.id));
      setRooms((prev) => prev.filter((item) => item.room.id !== entry.room.id));
      if (lastCreatedRoom?.id === entry.room.id) {
        clearCreatedRoom();
      }
      setConfirmDeleteId(null);
      if (editingRoomId === entry.room.id) {
        setEditingRoomId(null);
        setDraft(null);
      }
      audioManager.playEvent('ui.invite_expired');
      showSuccess(`Deleted room “${entry.room.roomName}” and revoked all invites.`);
    } catch (err) {
      audioManager.playEvent('ui.error');
      setError(err instanceof ApiError ? err.message : 'Could not delete room.');
    } finally {
      setBusyRoomId(null);
    }
  };

  return (
    <div className="space-y-4" data-testid="manage-rooms-screen">
      {/* Header Card */}
      <Card accent="gold">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-amber-300">
              HOST ROOM CONTROL
            </div>
            <h1 className="font-hero text-3xl font-bold leading-none text-white">
              MANAGE <span className="text-amber-400">ROOMS</span>
            </h1>
            <p className="mt-1 text-xs text-slate-300">
              Edit FFA &amp; VS match settings, revoke or regenerate QR invites, and delete rooms.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              onClick={() => void loadRooms()}
              disabled={loading}
              className="!min-h-[40px] !px-3 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
            <Button
              variant="primary"
              onClick={() => onNavigatePath('/create-room')}
              className="!min-h-[40px] !px-3 text-xs"
              data-testid="manage-create-room-btn"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              <span>New Room</span>
            </Button>
          </div>
        </div>

        {notice && (
          <div
            role="status"
            data-testid="manage-rooms-notice"
            className="mt-3 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-100"
          >
            {notice}
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-rose-400/60 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-100"
          >
            {error}
          </div>
        )}
      </Card>

      {/* Loading */}
      {loading && (
        <Card>
          <div className="py-8 text-center text-sm text-slate-300">
            Loading your ShootAR rooms...
          </div>
        </Card>
      )}

      {/* Empty State */}
      {!loading && rooms.length === 0 && (
        <Card className="space-y-4 py-8 text-center" data-testid="manage-rooms-empty">
          <Sliders className="mx-auto h-9 w-9 text-amber-300/80" />
          <div>
            <h2 className="font-display text-lg font-bold text-white">No Active Rooms Yet</h2>
            <p className="mt-1 text-xs text-slate-400">
              Host a Free-for-All or Squad vs. Squad private room to manage invites and match settings here.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="primary" onClick={() => onNavigatePath('/create-room')}>
              <PlusCircle className="h-4 w-4" />
              <span>Create a Room</span>
            </Button>
            <Button variant="secondary" onClick={() => onNavigatePath('/join')}>
              <span>Join a Friend&apos;s Room</span>
            </Button>
          </div>
        </Card>
      )}

      {/* Managed Rooms List */}
      {!loading &&
        rooms.map((entry) => {
          const isFfa = entry.room.mode === 'free_for_all';
          const isBusy = busyRoomId === entry.room.id;
          const isQrOpen = expandedQrId === entry.room.id;
          const isEditing = editingRoomId === entry.room.id && draft !== null;
          const isConfirmingDelete = confirmDeleteId === entry.room.id;
          const mapPreset =
            ARENA_MAP_PRESETS.find((m) => m.id === entry.room.mapId) ?? ARENA_MAP_PRESETS[0]!;
          const lobbyRouteToken = entry.invite?.token ?? entry.room.id;

          return (
            <Card
              key={entry.room.id}
              accent={isFfa ? 'wolves' : 'eagles'}
              className="space-y-4"
              data-testid={`managed-room-card-${entry.room.id}`}
            >
              {/* Room Summary Header */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                        isFfa
                          ? 'bg-rose-500/25 text-rose-200 border border-rose-400/40'
                          : 'bg-cyan-400/20 text-cyan-200 border border-cyan-400/40'
                      }`}
                    >
                      {isFfa ? 'FREE-FOR-ALL' : `${entry.room.teamSize}v${entry.room.teamSize} VS`}
                    </span>
                    <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-amber-300">
                      {entry.room.code}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                        entry.inviteStatus === 'active'
                          ? 'bg-emerald-500/20 text-emerald-200'
                          : 'bg-rose-500/20 text-rose-200'
                      }`}
                      data-testid={`invite-status-${entry.room.id}`}
                    >
                      {entry.inviteStatus === 'active'
                        ? 'QR Active'
                        : entry.inviteStatus === 'revoked'
                          ? 'Invite Revoked'
                          : 'Invite Expired'}
                    </span>
                    {entry.room.hasPasscode && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-400/20 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                        <Lock className="h-2.5 w-2.5" /> PASSCODE
                      </span>
                    )}
                  </div>

                  <h2 className="font-hero text-2xl font-bold leading-tight text-white">
                    {entry.room.roomName}
                  </h2>
                  <p className="text-xs text-slate-300">
                    {GAME_MODES[entry.room.mode].name} · {mapPreset.name} · Goal {entry.room.scoreLimit}{' '}
                    · {Math.round(entry.room.matchDurationSec / 60)}m ·{' '}
                    {entry.room.hitZoneMode === 'body_only' ? 'Body Only' : 'Head + Body'} ·{' '}
                    <span className="font-bold text-white">
                      {entry.players.length}/{entry.room.maxPlayers} players
                    </span>
                  </p>
                </div>

                <Button
                  variant="primary"
                  onClick={() => onNavigatePath(`/room/${encodeURIComponent(lobbyRouteToken)}`)}
                  className="!min-h-[40px] !px-3.5 text-xs"
                  data-testid={`open-managed-lobby-${entry.room.id}`}
                >
                  <Users className="h-3.5 w-3.5" />
                  <span>Open Lobby</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>

              {/* Primary Host Management Action Strip */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Button
                  variant="secondary"
                  disabled={isBusy}
                  onClick={() => setExpandedQrId(isQrOpen ? null : entry.room.id)}
                  className="!min-h-[40px] text-xs"
                  data-testid={`toggle-qr-btn-${entry.room.id}`}
                >
                  <QrCode className="h-3.5 w-3.5" />
                  <span>{isQrOpen ? 'Hide QR' : 'QR & Invite'}</span>
                </Button>

                <Button
                  variant="secondary"
                  disabled={isBusy}
                  onClick={() => {
                    if (isEditing) {
                      setEditingRoomId(null);
                      setDraft(null);
                    } else {
                      setEditingRoomId(entry.room.id);
                      setDraft(buildDraftFromEntry(entry));
                    }
                  }}
                  className="!min-h-[40px] text-xs"
                  data-testid={`edit-room-btn-${entry.room.id}`}
                >
                  <Settings className="h-3.5 w-3.5" />
                  <span>{isEditing ? 'Close Edit' : 'Edit Settings'}</span>
                </Button>

                {entry.inviteStatus === 'active' ? (
                  <Button
                    variant="secondary"
                    disabled={isBusy}
                    onClick={() => void handleRevoke(entry)}
                    className="!min-h-[40px] text-xs !border-amber-400/45 !text-amber-200"
                    data-testid={`revoke-invite-btn-${entry.room.id}`}
                  >
                    <Ban className="h-3.5 w-3.5" />
                    <span>Revoke Invite</span>
                  </Button>
                ) : (
                  <Button
                    variant="eagles"
                    disabled={isBusy}
                    onClick={() => void handleRegenerate(entry)}
                    className="!min-h-[40px] text-xs"
                    data-testid={`regen-invite-btn-${entry.room.id}`}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>New Invite</span>
                  </Button>
                )}

                {!isConfirmingDelete ? (
                  <Button
                    variant="danger"
                    disabled={isBusy}
                    onClick={() => setConfirmDeleteId(entry.room.id)}
                    className="!min-h-[40px] text-xs"
                    data-testid={`delete-room-btn-${entry.room.id}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete Room</span>
                  </Button>
                ) : (
                  <div className="flex gap-1">
                    <Button
                      variant="danger"
                      disabled={isBusy}
                      onClick={() => void handleDeleteRoom(entry)}
                      className="!min-h-[40px] flex-1 !px-2 text-xs"
                      data-testid={`confirm-delete-room-btn-${entry.room.id}`}
                    >
                      <span>Confirm</span>
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={isBusy}
                      onClick={() => setConfirmDeleteId(null)}
                      className="!min-h-[40px] !px-2 text-xs"
                    >
                      <span>Cancel</span>
                    </Button>
                  </div>
                )}
              </div>

              {/* QR & INVITE DRAWER */}
              {isQrOpen && (
                <div className="space-y-3 rounded-2xl border border-sky-300/25 bg-slate-950/90 p-4 text-center">
                  {entry.invite ? (
                    <>
                      <div className="mx-auto flex flex-col items-center gap-1.5">
                        <QrCodeCard value={entry.invite.inviteUrl} size={196} />
                        <span className="font-mono text-[11px] font-bold uppercase text-cyan-200">
                          Room Code: {entry.invite.visibleCode}
                        </span>
                      </div>
                      <div className="flex flex-wrap justify-center gap-2">
                        <Button
                          variant="primary"
                          onClick={() =>
                            void handleCopy(entry.invite!.inviteUrl, `link-${entry.room.id}`)
                          }
                          className="!min-h-[40px] text-xs"
                        >
                          {copiedKey === `link-${entry.room.id}` ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {copiedKey === `link-${entry.room.id}` ? 'Copied' : 'Copy Link'}
                          </span>
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() =>
                            void handleCopy(entry.invite!.visibleCode, `code-${entry.room.id}`)
                          }
                          className="!min-h-[40px] text-xs"
                        >
                          {copiedKey === `code-${entry.room.id}` ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {copiedKey === `code-${entry.room.id}` ? 'Copied' : 'Copy Code'}
                          </span>
                        </Button>
                        {typeof navigator !== 'undefined' && 'share' in navigator && (
                          <Button
                            variant="secondary"
                            onClick={() =>
                              void navigator.share({
                                title: `Join ${entry.room.roomName} · ShootAR`,
                                text: `Join my ShootAR room! Code: ${entry.invite!.visibleCode}`,
                                url: entry.invite!.inviteUrl,
                              })
                            }
                            className="!min-h-[40px] text-xs"
                          >
                            <Share2 className="h-3.5 w-3.5" />
                            <span>Share</span>
                          </Button>
                        )}
                        <Button
                          variant="secondary"
                          disabled={isBusy}
                          onClick={() => void handleRegenerate(entry)}
                          className="!min-h-[40px] text-xs"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>Regenerate QR</span>
                        </Button>
                      </div>
                    </>
                  ) : (
                    <div className="space-y-3 py-3">
                      <p className="text-xs text-amber-200">
                        This room&apos;s invite link is currently{' '}
                        <strong>{entry.inviteStatus}</strong>. Generate a new invite to share a fresh QR code.
                      </p>
                      <Button
                        variant="primary"
                        disabled={isBusy}
                        onClick={() => void handleRegenerate(entry)}
                      >
                        <RefreshCw className="h-4 w-4" />
                        <span>Generate Fresh Invite QR</span>
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {/* EDIT SETTINGS DRAWER */}
              {isEditing && draft && (
                <div
                  data-testid={`edit-settings-panel-${entry.room.id}`}
                  className="space-y-4 rounded-2xl border border-amber-300/35 bg-slate-950/90 p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-amber-300">
                      EDIT ROOM SETTINGS
                    </span>
                    <Button
                      variant="secondary"
                      disabled={isBusy}
                      onClick={() => void handleToggleTeamsLock(entry)}
                      className="!min-h-[34px] !px-2.5 text-[11px]"
                    >
                      {entry.room.teamsLocked ? (
                        <Unlock className="h-3 w-3" />
                      ) : (
                        <Lock className="h-3 w-3" />
                      )}
                      <span>{entry.room.teamsLocked ? 'Unlock Teams' : 'Lock Teams'}</span>
                    </Button>
                  </div>

                  {/* Room Name */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-300">Room Name</label>
                    <input
                      type="text"
                      minLength={3}
                      maxLength={40}
                      value={draft.roomName}
                      onChange={(e) => setDraft({ ...draft, roomName: e.target.value })}
                      data-testid={`edit-room-name-${entry.room.id}`}
                      className="mt-1 w-full min-h-[42px] rounded-xl border border-sky-300/30 bg-slate-900 px-3 text-sm text-white"
                    />
                  </div>

                  {/* Mode Switch: VS Squad vs Free-for-All */}
                  <div>
                    <div className="text-xs font-semibold text-slate-300">Combat Mode</div>
                    <div className="mt-1.5 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setDraft({ ...draft, format: 'squad' })}
                        className={`min-h-[42px] rounded-xl border font-display text-xs font-bold uppercase ${
                          draft.format === 'squad'
                            ? 'border-amber-300 bg-amber-400 text-slate-950'
                            : 'border-sky-300/20 bg-slate-900 text-white'
                        }`}
                      >
                        Squad vs. Squad (VS)
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraft({ ...draft, format: 'ffa' })}
                        className={`min-h-[42px] rounded-xl border font-display text-xs font-bold uppercase ${
                          draft.format === 'ffa'
                            ? 'border-rose-400 bg-rose-500 text-white'
                            : 'border-sky-300/20 bg-slate-900 text-white'
                        }`}
                      >
                        Free-for-All
                      </button>
                    </div>
                  </div>

                  {/* Size selector */}
                  <div>
                    <div className="text-xs font-semibold text-slate-300">
                      {draft.format === 'ffa'
                        ? 'Max Contenders (2P – 16P)'
                        : 'Squad Size (1v1 – 8v8)'}
                    </div>
                    <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                      {SUPPORTED_TEAM_SIZES.map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setDraft({ ...draft, teamSize: sz })}
                          className={`min-h-[38px] rounded-lg border font-display text-xs font-bold ${
                            draft.teamSize === sz
                              ? 'border-amber-300 bg-amber-400 text-slate-950'
                              : 'border-sky-300/20 bg-slate-900 text-white'
                          }`}
                        >
                          {draft.format === 'ffa' ? `${sz * 2}P` : `${sz}v${sz}`}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Map, Mission, Score Limit, Duration */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300">Arena Map</label>
                      <select
                        value={draft.mapId}
                        onChange={(e) => setDraft({ ...draft, mapId: e.target.value })}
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
                      <label className="block text-xs font-semibold text-slate-300">
                        Mission Type
                      </label>
                      <select
                        value={draft.missionType}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            missionType: e.target.value as CreateRoomRequest['missionType'],
                          })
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
                        value={draft.scoreLimit}
                        onChange={(e) =>
                          setDraft({ ...draft, scoreLimit: Number(e.target.value) || 1 })
                        }
                        data-testid={`edit-score-limit-${entry.room.id}`}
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
                        value={draft.matchDurationSec}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            matchDurationSec: Number(e.target.value) || 300,
                          })
                        }
                        className="mt-1 w-full min-h-[42px] rounded-xl border border-sky-300/30 bg-slate-900 px-3 font-mono text-xs text-white"
                      />
                    </div>
                  </div>

                  {/* Hit-Zone Rule */}
                  <div>
                    <div className="text-xs font-semibold text-slate-300">Hit Zones</div>
                    <div className="mt-1.5 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setDraft({ ...draft, hitZoneMode: 'head_and_body' })}
                        className={`min-h-[42px] rounded-xl border font-display text-xs font-bold uppercase ${
                          draft.hitZoneMode === 'head_and_body'
                            ? 'border-amber-300 bg-amber-400 text-slate-950'
                            : 'border-sky-300/20 bg-slate-900 text-white'
                        }`}
                      >
                        Headshot + Body
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraft({ ...draft, hitZoneMode: 'body_only' })}
                        className={`min-h-[42px] rounded-xl border font-display text-xs font-bold uppercase ${
                          draft.hitZoneMode === 'body_only'
                            ? 'border-cyan-300 bg-cyan-400 text-slate-950'
                            : 'border-sky-300/20 bg-slate-900 text-white'
                        }`}
                      >
                        Body Only
                      </button>
                    </div>
                  </div>

                  {/* Passcode & Auto-Balance */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {draft.format === 'squad' && (
                      <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-sky-300/20 bg-slate-900/70 p-2.5 text-xs text-slate-200">
                        <input
                          type="checkbox"
                          checked={draft.autoBalance}
                          onChange={(e) => setDraft({ ...draft, autoBalance: e.target.checked })}
                          className="h-4 w-4 accent-cyan-400"
                        />
                        <span>Auto-balance Teams</span>
                      </label>
                    )}

                    <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-amber-300/25 bg-slate-900/70 p-2.5 text-xs text-slate-200">
                      <input
                        type="checkbox"
                        checked={draft.requirePasscode}
                        onChange={(e) =>
                          setDraft({ ...draft, requirePasscode: e.target.checked })
                        }
                        className="h-4 w-4 accent-amber-400"
                      />
                      <KeyRound className="h-3.5 w-3.5 text-amber-300" />
                      <span>Passcode Lock</span>
                    </label>
                  </div>

                  {draft.requirePasscode && (
                    <div>
                      <label className="block text-xs font-semibold text-amber-200">
                        {entry.room.hasPasscode
                          ? 'New Passcode (leave blank to keep current)'
                          : 'Set Room Passcode (4–12 letters/digits)'}
                      </label>
                      <input
                        type="text"
                        minLength={4}
                        maxLength={12}
                        placeholder="e.g. ARENA99"
                        value={draft.passcode}
                        onChange={(e) =>
                          setDraft({ ...draft, passcode: e.target.value.toUpperCase() })
                        }
                        className="mt-1 w-full min-h-[42px] rounded-xl border border-amber-300/40 bg-slate-900 px-3 font-mono text-xs uppercase tracking-widest text-white"
                      />
                    </div>
                  )}

                  {/* Enrolled Players with Kick Controls */}
                  {entry.players.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Players In Room ({entry.players.length}/{entry.room.maxPlayers})
                      </div>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {entry.players.map((p) => (
                          <div
                            key={p.playerId}
                            className="flex items-center justify-between rounded-xl border border-slate-700/70 bg-slate-900/80 px-2.5 py-2"
                          >
                            <div className="flex items-center gap-2">
                              <NonPhotoAvatar avatarId={p.avatarId} size={28} />
                              <div>
                                <div className="text-xs font-bold text-white">
                                  {p.displayName}{' '}
                                  {p.isHost && (
                                    <span className="text-[10px] text-amber-300">(HOST)</span>
                                  )}
                                </div>
                                {!isFfa && (
                                  <div className="text-[10px] text-slate-400">
                                    {p.team === 'wolves' ? 'Team A' : 'Team B'}
                                  </div>
                                )}
                              </div>
                            </div>
                            {!p.isHost && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleKickPlayer(entry, p.playerId)}
                                className="rounded-lg p-1.5 text-rose-300 hover:bg-rose-500/20"
                                title="Kick player"
                              >
                                <UserMinus className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <Button
                    variant="primary"
                    fullWidth
                    disabled={isBusy || draft.roomName.trim().length < 3}
                    onClick={() => void handleSaveSettings(entry)}
                    data-testid={`save-managed-settings-${entry.room.id}`}
                  >
                    <Save className="h-4 w-4" />
                    <span>Save Room Settings</span>
                  </Button>
                </div>
              )}
            </Card>
          );
        })}
    </div>
  );
}
