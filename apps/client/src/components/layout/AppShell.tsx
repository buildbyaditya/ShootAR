import { useEffect, useState, type ReactNode } from 'react';
import {
  Crosshair,
  Download,
  Home,
  Package,
  ShieldAlert,
  Sliders,
  Swords,
  Trophy,
  WifiOff,
} from 'lucide-react';
import { useSafetyStore } from '../../store/useSafetyStore';
import type { RouteMatch } from '../../lib/router';
import { SafetyControlBar } from '../ui/SafetyControlBar';
import { SubtitleOverlay } from '../ui/SubtitleOverlay';
import { EagleCrestIcon, WolfCrestIcon } from '../icons/TeamBadges';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface AppShellProps {
  route: RouteMatch;
  onNavigatePath: (path: string) => void;
  children: ReactNode;
}

export function AppShell({ route, onNavigatePath, children }: AppShellProps) {
  const matchPaused = useSafetyStore((s) => s.matchPaused);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  const isArenaRoute =
    route.name === 'arena-solo' ||
    route.name === 'arena-shooting' ||
    route.name === 'arena-battle-royale' ||
    route.name === 'arena-ar-camera';

  return (
    <div className="arena-grid-bg flex min-h-dvh flex-col">
      {/* Battle Royale Tactical Esports Header Bar */}
      <header className="safe-top sticky top-0 z-30 border-b border-amber-400/25 bg-[#06080E]/92 px-3 pb-2.5 backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onNavigatePath('/')}
            className="flex items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-amber-300"
          >
            <div className="flex items-center -space-x-1.5">
              <WolfCrestIcon size={26} />
              <EagleCrestIcon size={26} />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-hero text-2xl font-bold leading-none tracking-wider text-white">
                  SHOOT<span className="text-amber-400">AR</span>
                </span>
                <span className="br-tag bg-amber-400 px-1.5 py-0.5 text-[10px] text-slate-950">
                  <span>LIVE</span>
                </span>
              </div>
              <div className="text-[9px] font-bold uppercase tracking-[0.22em] text-amber-300/90">
                1v1 Duel · Battle Royale
              </div>
            </div>
          </button>

          <div className="flex items-center gap-2">
            {installPrompt && (
              <button
                type="button"
                onClick={() => void handleInstallPwa()}
                className="br-btn inline-flex h-9 items-center gap-1 bg-cyan-400/15 px-3 text-[11px] text-cyan-200 border border-cyan-400/40"
                title="Install App"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">App</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSafetyOpen((v) => !v)}
              aria-expanded={safetyOpen}
              className={`br-btn inline-flex h-9 items-center gap-1.5 px-3 text-[11px] ${
                matchPaused
                  ? 'bg-amber-400 text-slate-950'
                  : 'border border-amber-400/45 bg-amber-500/15 text-amber-200'
              }`}
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>{matchPaused ? 'Paused' : 'Safety'}</span>
            </button>
          </div>
        </div>

        {!isOnline && (
          <div className="mx-auto mt-2 flex max-w-2xl items-center gap-2 border-l-2 border-amber-400 bg-amber-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-200">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span>Offline · Local Arena Ready</span>
          </div>
        )}
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-3.5 py-4">
        <SafetyControlBar open={safetyOpen} onClose={() => setSafetyOpen(false)} />
        {children}
      </main>

      <SubtitleOverlay />

      {/* Battle Royale Tactical Bottom Dock */}
      <nav
        aria-label="Primary navigation"
        className="safe-bottom sticky bottom-0 z-20 border-t border-amber-400/20 bg-[#06080E]/96 px-2 pt-1.5 backdrop-blur-md"
      >
        <div className="mx-auto grid max-w-2xl grid-cols-6 gap-1">
          <button
            type="button"
            onClick={() => onNavigatePath('/')}
            aria-current={route.name === 'home' ? 'page' : undefined}
            className={`relative flex min-h-[48px] flex-col items-center justify-center font-display text-[10px] font-bold uppercase tracking-wider transition ${
              route.name === 'home'
                ? 'bg-amber-400/15 text-amber-300'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {route.name === 'home' && (
              <span className="absolute inset-x-2 top-0 h-0.5 bg-amber-400 shadow-[0_0_8px_#FFB800]" />
            )}
            <Home className="mb-0.5 h-4 w-4" />
            <span>Lobby</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigatePath('/play')}
            aria-current={
              route.name === 'play' ||
              route.name === 'create-room' ||
              route.name === 'manage-rooms' ||
              route.name === 'join' ||
              route.name === 'room'
                ? 'page'
                : undefined
            }
            className={`relative flex min-h-[48px] flex-col items-center justify-center font-display text-[10px] font-bold uppercase tracking-wider transition ${
              route.name === 'play' ||
              route.name === 'create-room' ||
              route.name === 'manage-rooms' ||
              route.name === 'join' ||
              route.name === 'room'
                ? 'bg-orange-500/15 text-orange-300'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {(route.name === 'play' ||
              route.name === 'create-room' ||
              route.name === 'manage-rooms' ||
              route.name === 'join' ||
              route.name === 'room') && (
              <span className="absolute inset-x-2 top-0 h-0.5 bg-orange-400 shadow-[0_0_8px_#FF4D1C]" />
            )}
            <Swords className="mb-0.5 h-4 w-4" />
            <span>Modes</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigatePath('/arena/solo')}
            aria-current={isArenaRoute ? 'page' : undefined}
            className={`br-btn flex min-h-[48px] flex-col items-center justify-center text-[10px] ${
              isArenaRoute
                ? 'bg-amber-400 text-slate-950'
                : 'bg-gradient-to-b from-amber-400/90 to-amber-500/90 text-slate-950'
            }`}
          >
            <Crosshair className="mb-0.5 h-4 w-4" />
            <span>Deploy</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigatePath('/loadout')}
            aria-current={route.name === 'loadout' ? 'page' : undefined}
            className={`relative flex min-h-[48px] flex-col items-center justify-center font-display text-[10px] font-bold uppercase tracking-wider transition ${
              route.name === 'loadout'
                ? 'bg-cyan-400/15 text-cyan-300'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {route.name === 'loadout' && (
              <span className="absolute inset-x-2 top-0 h-0.5 bg-cyan-400 shadow-[0_0_8px_#00E5FF]" />
            )}
            <Package className="mb-0.5 h-4 w-4" />
            <span>Armory</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigatePath('/leaderboards')}
            aria-current={route.name === 'leaderboards' ? 'page' : undefined}
            className={`relative flex min-h-[48px] flex-col items-center justify-center font-display text-[10px] font-bold uppercase tracking-wider transition ${
              route.name === 'leaderboards'
                ? 'bg-amber-400/15 text-amber-300'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {route.name === 'leaderboards' && (
              <span className="absolute inset-x-2 top-0 h-0.5 bg-amber-400 shadow-[0_0_8px_#FFB800]" />
            )}
            <Trophy className="mb-0.5 h-4 w-4" />
            <span>Ranks</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigatePath('/settings')}
            aria-current={route.name === 'settings' ? 'page' : undefined}
            className={`relative flex min-h-[48px] flex-col items-center justify-center font-display text-[10px] font-bold uppercase tracking-wider transition ${
              route.name === 'settings'
                ? 'bg-cyan-400/15 text-cyan-300'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {route.name === 'settings' && (
              <span className="absolute inset-x-2 top-0 h-0.5 bg-cyan-400 shadow-[0_0_8px_#00E5FF]" />
            )}
            <Sliders className="mb-0.5 h-4 w-4" />
            <span>Settings</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
