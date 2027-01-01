import { lazy, Suspense, useEffect, useState } from 'react';
import type { GameModeId } from '@wve/shared';
import { AppShell } from './components/layout/AppShell';
import { navigateToPath, parseLocationPath, type RouteMatch } from './lib/router';
import { useAuthStore } from './store/useAuthStore';
import { useSettingsStore } from './store/useSettingsStore';
import { useDebugStore } from './store/useDebugStore';
import { audioManager } from './audio/AudioManager';
import { enterBrowserFullscreenSync } from './lib/fullscreen';
import { WelcomeSafetyScreen } from './screens/WelcomeSafetyScreen';
import { AuthProfileScreen } from './screens/AuthProfileScreen';
import { HomeScreen } from './screens/HomeScreen';
import { PlayModesScreen } from './screens/PlayModesScreen';
import { CreateRoomScreen } from './screens/CreateRoomScreen';
import { ManageRoomsScreen } from './screens/ManageRoomsScreen';
import { JoinInviteScreen } from './screens/JoinInviteScreen';
import { RoomLobbyScreen } from './screens/RoomLobbyScreen';
import { LeaderboardsScreen } from './screens/LeaderboardsScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { ResultsScreen } from './screens/ResultsScreen';
import { LoadoutLootScreen } from './screens/LoadoutLootScreen';

// Lazy-load the heavy 3D WebGL + MediaPipe arena route so lobby/menu loads stay instant on mobile!
const ArenaLoader = lazy(() =>
  import('./components/arena/ArenaLoader').then((m) => ({ default: m.ArenaLoader })),
);

export function App() {
  const { profile, safetyAcceptedLocally } = useAuthStore();
  const settings = useSettingsStore((s) => s.settings);
  const setDebug = useDebugStore((s) => s.setDebug);

  const [route, setRoute] = useState<RouteMatch>(() =>
    parseLocationPath(window.location.pathname, window.location.search),
  );
  const [selectedCreateMode, setSelectedCreateMode] = useState<GameModeId | undefined>();

  useEffect(() => {
    const onPop = () => {
      setRoute(parseLocationPath(window.location.pathname, window.location.search));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    setDebug({ routeStatus: `ready (${route.path})` });
  }, [route.path, setDebug]);

  useEffect(() => {
    void audioManager.loadManifest();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.colorblind = settings.colorBlindMode;
    root.dataset.highContrast = String(settings.highContrast);
    root.dataset.reducedMotion = String(settings.reducedMotion);
    audioManager.applySettings(settings);
  }, [settings]);

  const handleNavigatePath = (path: string) => {
    // Enter mobile browser fullscreen synchronously inside the Play/Start tap gesture
    if (path.startsWith('/arena/')) {
      enterBrowserFullscreenSync();
    }
    navigateToPath(path);
    const [pathname, search] = path.split('?');
    setRoute(parseLocationPath(pathname || '/', search ? `?${search}` : ''));
  };

  // Fullscreen edge-to-edge mobile HUD for all /arena/* gameplay routes (no menu header/bottom nav clutter!)
  if (
    route.name === 'arena-solo' ||
    route.name === 'arena-shooting' ||
    route.name === 'arena-battle-royale' ||
    route.name === 'arena-ar-camera'
  ) {
    const arenaMode =
      route.name === 'arena-solo'
        ? 'solo'
        : route.name === 'arena-battle-royale'
          ? 'battle_royale'
          : route.name === 'arena-ar-camera'
            ? 'ar_camera'
            : 'shooting';
    // Purely clear immersive gameplay viewport: ZERO SubtitleOverlay or toast notifications during live combat!
    return (
      <Suspense
        fallback={
          <div className="arena-grid-bg flex min-h-dvh items-center justify-center bg-[#06080E] text-xs font-bold uppercase tracking-widest text-amber-300">
            Loading Arena…
          </div>
        }
      >
        <ArenaLoader
          mode={arenaMode}
          roomId={route.roomId}
          seedOverride={route.seed}
          forceTabletop={route.tabletop}
          onNavigatePath={handleNavigatePath}
        />
      </Suspense>
    );
  }

  // Routes that MUST ALWAYS open directly without requiring a room or prior sign-in:
  const renderRouteContent = () => {
    switch (route.name) {
      case 'settings':
        return <SettingsScreen />;

      case 'room':
        return (
          <RoomLobbyScreen
            inviteToken={route.inviteToken}
            onNavigatePath={handleNavigatePath}
          />
        );

      case 'play':
        return (
          <PlayModesScreen
            onSelectModeForCreate={(mode) => {
              setSelectedCreateMode(mode);
              handleNavigatePath('/create-room');
            }}
            onNavigatePath={handleNavigatePath}
          />
        );

      case 'results':
        return <ResultsScreen onNavigatePath={handleNavigatePath} />;

      case 'loadout':
        return <LoadoutLootScreen onNavigatePath={handleNavigatePath} />;

      case 'leaderboards':
        return <LeaderboardsScreen />;

      case 'create-room':
        if (!profile) {
          return !safetyAcceptedLocally ? (
            <WelcomeSafetyScreen
              onContinue={() => useAuthStore.getState().setSafetyAcceptedLocally(true)}
            />
          ) : (
            <AuthProfileScreen
              onSignedIn={() => handleNavigatePath('/create-room')}
              onBackToSafety={() => useAuthStore.getState().setSafetyAcceptedLocally(false)}
            />
          );
        }
        return (
          <CreateRoomScreen
            initialMode={selectedCreateMode}
            onOpenRoomPath={handleNavigatePath}
          />
        );

      case 'manage-rooms':
        if (!profile) {
          return !safetyAcceptedLocally ? (
            <WelcomeSafetyScreen
              onContinue={() => useAuthStore.getState().setSafetyAcceptedLocally(true)}
            />
          ) : (
            <AuthProfileScreen
              onSignedIn={() => handleNavigatePath('/manage-rooms')}
              onBackToSafety={() => useAuthStore.getState().setSafetyAcceptedLocally(false)}
            />
          );
        }
        return <ManageRoomsScreen onNavigatePath={handleNavigatePath} />;

      case 'join':
        if (!profile) {
          return !safetyAcceptedLocally ? (
            <WelcomeSafetyScreen
              onContinue={() => useAuthStore.getState().setSafetyAcceptedLocally(true)}
            />
          ) : (
            <AuthProfileScreen
              onSignedIn={() => handleNavigatePath('/join')}
              onBackToSafety={() => useAuthStore.getState().setSafetyAcceptedLocally(false)}
            />
          );
        }
        return <JoinInviteScreen onNavigatePath={handleNavigatePath} />;

      case 'home':
      default:
        if (!profile) {
          return !safetyAcceptedLocally ? (
            <WelcomeSafetyScreen
              onContinue={() => useAuthStore.getState().setSafetyAcceptedLocally(true)}
            />
          ) : (
            <AuthProfileScreen
              onSignedIn={() => handleNavigatePath('/')}
              onBackToSafety={() => useAuthStore.getState().setSafetyAcceptedLocally(false)}
            />
          );
        }
        return <HomeScreen onNavigatePath={handleNavigatePath} />;
    }
  };

  return (
    <AppShell route={route} onNavigatePath={handleNavigatePath}>
      {renderRouteContent()}
    </AppShell>
  );
}

export default App;
