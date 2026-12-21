import { useState, type FormEvent } from 'react';
import { KeyRound, Link2, ShieldCheck } from 'lucide-react';
import { apiClient, ApiError } from '../lib/api';
import { withSessionRetry } from '../lib/sessionRecovery';
import { useAuthStore } from '../store/useAuthStore';
import { audioManager } from '../audio/AudioManager';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';

function parseDirectRoomToken(raw: string): string | null {
  const trimmed = raw.trim();
  try {
    const url = new URL(trimmed);
    const match = url.pathname.match(/\/room\/([^/]+)/);
    if (match?.[1]) return decodeURIComponent(match[1]);
    const q = url.searchParams.get('join') ?? url.searchParams.get('token');
    if (q) return q.trim();
  } catch {
    if (trimmed.startsWith('/room/')) {
      return decodeURIComponent(trimmed.slice('/room/'.length).split('/')[0] ?? '');
    }
  }
  return null;
}

interface JoinInviteScreenProps {
  onNavigatePath: (path: string) => void;
}

export function JoinInviteScreen({ onNavigatePath }: JoinInviteScreenProps) {
  const authToken = useAuthStore((s) => s.token);

  const [roomLinkInput, setRoomLinkInput] = useState('');
  const [visibleCode, setVisibleCode] = useState('');
  const [passcode, setPasscode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleOpenLink = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const extracted = parseDirectRoomToken(roomLinkInput) ?? roomLinkInput.trim();
    if (extracted.length < 4) {
      setError('Paste a valid ShootAR invite URL (/room/<token>), invite token, or room code.');
      audioManager.playEvent('ui.error');
      return;
    }
    audioManager.playEvent('ui.click');
    onNavigatePath(`/room/${encodeURIComponent(extracted)}`);
  };

  const handleJoinByCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setError(null);
    setLoading(true);
    try {
      const { result: res } = await withSessionRetry(authToken, (activeTok) =>
        apiClient.joinByVisibleCode(activeTok, {
          visibleCode: visibleCode.trim().toUpperCase(),
          passcode: passcode.trim() ? passcode.trim().toUpperCase() : undefined,
        }),
      );
      audioManager.playEvent('ui.invite_accepted');
      onNavigatePath(res.roomPath);
    } catch (err) {
      audioManager.playEvent('ui.error');
      setError(
        err instanceof ApiError
          ? err.message
          : 'This room code is invalid, expired, full, or requires a passcode.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Option 1: Manual Room Code (Primary quick entry when QR cannot be scanned) */}
      <Card accent="gold">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
          <KeyRound className="h-4 w-4" /> Enter Room Code
        </div>
        <h1 className="mt-1 font-hero text-3xl font-bold leading-none text-white">JOIN MATCH</h1>

        <form onSubmit={handleJoinByCode} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="visibleCode" className="block text-xs font-semibold text-slate-200">
                Room Code
              </label>
              <input
                id="visibleCode"
                type="text"
                required
                placeholder="SHAR-7K9P-DUEL"
                value={visibleCode}
                onChange={(e) => setVisibleCode(e.target.value.toUpperCase())}
                className="mt-1 w-full min-h-[48px] rounded-xl border border-amber-300/45 bg-slate-950 px-3 font-mono text-sm uppercase tracking-wider text-white"
              />
            </div>

            <div>
              <label htmlFor="manualPasscode" className="block text-xs font-semibold text-slate-200">
                Passcode (Only if host set one)
              </label>
              <input
                id="manualPasscode"
                type="text"
                placeholder="Optional"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value.toUpperCase())}
                className="mt-1 w-full min-h-[48px] rounded-xl border border-sky-300/30 bg-slate-950 px-3 font-mono text-sm uppercase tracking-widest text-white"
              />
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-400/60 bg-rose-500/15 px-3.5 py-2.5 text-xs font-medium text-rose-100"
            >
              {error}
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            fullWidth
            disabled={loading || !visibleCode.trim()}
            data-testid="join-by-code-btn"
          >
            <span>{loading ? 'Joining Room...' : 'Join with Room Code'}</span>
          </Button>
        </form>
      </Card>

      {/* Option 2: Direct Invite URL */}
      <Card accent="eagles">
        <h2 className="font-display text-lg font-bold text-white">Join via Invite Link</h2>
        <form onSubmit={handleOpenLink} className="mt-3 space-y-3">
          <input
            id="roomLinkInput"
            type="text"
            required
            placeholder="https://shootar.pages.dev/room/<inviteToken>"
            value={roomLinkInput}
            onChange={(e) => setRoomLinkInput(e.target.value)}
            className="w-full min-h-[46px] rounded-xl border border-sky-300/35 bg-slate-950/85 px-3 font-mono text-xs text-white placeholder:text-slate-500"
          />
          <Button type="submit" variant="secondary" fullWidth disabled={!roomLinkInput.trim()}>
            <Link2 className="h-4 w-4" />
            <span>Open Invite Link</span>
          </Button>
        </form>
      </Card>

      <div className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-100">
        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-300" />
        <span>All invite links and room codes are validated and rate-limited server-side.</span>
      </div>
    </div>
  );
}
