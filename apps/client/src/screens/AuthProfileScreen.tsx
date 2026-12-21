import { useState, type FormEvent } from 'react';
import { ShieldCheck, UserCheck } from 'lucide-react';
import {
  NON_PHOTO_AVATARS,
  type AvatarId,
  type CreateSessionRequest,
} from '@wve/shared';
import { apiClient, ApiError } from '../lib/api';
import { useAuthStore } from '../store/useAuthStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { NonPhotoAvatar } from '../components/icons/Avatars';
import { EagleCrestIcon, WolfCrestIcon } from '../components/icons/TeamBadges';

interface AuthProfileScreenProps {
  onSignedIn: () => void;
  onBackToSafety: () => void;
}

export function AuthProfileScreen({ onSignedIn, onBackToSafety }: AuthProfileScreenProps) {
  const setSession = useAuthStore((s) => s.setSession);
  const replaceSettings = useSettingsStore((s) => s.replaceSettings);

  const [displayName, setDisplayName] = useState('');
  const [avatarId, setAvatarId] = useState<AvatarId>('wolf-crest');
  const [preferredTeam, setPreferredTeam] =
    useState<CreateSessionRequest['preferredTeam']>('any');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const session = await apiClient.createSession({
        displayName: displayName.trim(),
        avatarId,
        preferredTeam,
        safetyBriefingAccepted: true,
        safetyVersion: '1.0.0',
      });
      setSession(session.token, session.expiresAt, session.profile);

      try {
        const res = await apiClient.getSettings(session.token);
        replaceSettings(res.settings);
      } catch {
        // Keep local settings if initial fetch fails
      }

      onSignedIn();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Could not reach ShootAR server. Make sure the backend server is running.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <Card>
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="font-hero text-3xl font-bold leading-none text-white">Player Profile</h1>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200">
            <ShieldCheck className="h-3.5 w-3.5" /> Safety Verified
          </span>
        </div>

        {/* Display Name */}
        <div className="mt-5">
          <label htmlFor="displayName" className="block text-sm font-semibold text-slate-100">
            Callsign / Display Name
          </label>
          <input
            id="displayName"
            type="text"
            required
            minLength={2}
            maxLength={24}
            placeholder="e.g. NovaWolf"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="mt-1.5 w-full min-h-[48px] rounded-xl border border-sky-300/35 bg-slate-950/85 px-3.5 text-base text-white placeholder:text-slate-500 focus:border-cyan-300 focus:outline-none"
          />
        </div>

        {/* Non-Photo Avatar Gallery */}
        <div className="mt-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-100">
              Non-Photo Emblem Avatar
            </span>
            <span className="text-[11px] font-medium text-cyan-300">Vector-only · Privacy safe</span>
          </div>
          <div className="mt-2.5 grid grid-cols-4 gap-2.5">
            {NON_PHOTO_AVATARS.map((av) => {
              const selected = avatarId === av.id;
              return (
                <button
                  key={av.id}
                  type="button"
                  onClick={() => setAvatarId(av.id)}
                  aria-pressed={selected}
                  className={`flex flex-col items-center gap-1.5 rounded-xl border p-2 text-center transition ${
                    selected
                      ? 'border-cyan-300 bg-cyan-400/20 ring-2 ring-cyan-300/60'
                      : 'border-sky-300/20 bg-slate-950/60 hover:border-sky-300/50'
                  }`}
                >
                  <NonPhotoAvatar avatarId={av.id} size={46} />
                  <span className="text-[11px] font-medium text-slate-200 leading-tight">
                    {av.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Team Preference */}
        <div className="mt-5">
          <span className="block text-sm font-semibold text-slate-100">
            Preferred Team Emblem
          </span>
          <div className="mt-2 grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setPreferredTeam('wolves')}
              aria-pressed={preferredTeam === 'wolves'}
              className={`flex min-h-[52px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-bold transition ${
                preferredTeam === 'wolves'
                  ? 'border-[var(--team-wolves)] bg-[var(--team-wolves-bg)] text-white'
                  : 'border-sky-300/20 bg-slate-950/60 text-slate-300'
              }`}
            >
              <WolfCrestIcon size={20} />
              <span>Team A</span>
            </button>

            <button
              type="button"
              onClick={() => setPreferredTeam('eagles')}
              aria-pressed={preferredTeam === 'eagles'}
              className={`flex min-h-[52px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-bold transition ${
                preferredTeam === 'eagles'
                  ? 'border-[var(--team-eagles)] bg-[var(--team-eagles-bg)] text-white'
                  : 'border-sky-300/20 bg-slate-950/60 text-slate-300'
              }`}
            >
              <EagleCrestIcon size={20} />
              <span>Team B</span>
            </button>

            <button
              type="button"
              onClick={() => setPreferredTeam('any')}
              aria-pressed={preferredTeam === 'any'}
              className={`flex min-h-[52px] items-center justify-center rounded-xl border px-3 text-xs font-bold transition ${
                preferredTeam === 'any'
                  ? 'border-cyan-300 bg-cyan-400/20 text-white'
                  : 'border-sky-300/20 bg-slate-950/60 text-slate-300'
              }`}
            >
              Auto-Balance
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-400/60 bg-rose-500/15 px-3.5 py-2.5 text-xs font-medium text-rose-100"
          >
            {error}
          </div>
        )}

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
          <Button type="button" variant="secondary" onClick={onBackToSafety}>
            Back to Safety Briefing
          </Button>
          <Button type="submit" fullWidth disabled={submitting || displayName.trim().length < 2}>
            <UserCheck className="h-5 w-5" />
            <span>{submitting ? 'Signing In...' : 'Enter ShootAR'}</span>
          </Button>
        </div>
      </Card>
    </form>
  );
}
