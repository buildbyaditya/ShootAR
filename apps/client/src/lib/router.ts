export type RouteMatch =
  | { name: 'home'; path: '/' }
  | { name: 'play'; path: '/play' }
  | {
      name: 'arena-solo';
      path: '/arena/solo';
      roomId: string | null;
      seed: string | null;
      tabletop: boolean;
    }
  | {
      name: 'arena-shooting';
      path: '/arena/shooting';
      roomId: string | null;
      seed: string | null;
      tabletop: boolean;
    }
  | {
      name: 'arena-battle-royale';
      path: '/arena/battle-royale';
      roomId: string | null;
      seed: string | null;
      tabletop: boolean;
    }
  | {
      name: 'arena-ar-camera';
      path: '/arena/ar-camera';
      roomId: string | null;
      seed: string | null;
      tabletop: boolean;
    }
  | { name: 'create-room'; path: '/create-room' }
  | { name: 'manage-rooms'; path: '/manage-rooms' }
  | { name: 'join'; path: '/join' }
  | { name: 'loadout'; path: '/loadout' }
  | { name: 'room'; path: string; inviteToken: string }
  | { name: 'results'; path: '/results' }
  | { name: 'leaderboards'; path: '/leaderboards' }
  | { name: 'settings'; path: '/settings' };

export function parseLocationPath(pathname: string, search = ''): RouteMatch {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search);

  // Legacy ?join=<token> redirect support
  if (clean === '/' && search) {
    const joinToken = params.get('join');
    if (joinToken) {
      return { name: 'room', path: `/room/${encodeURIComponent(joinToken)}`, inviteToken: joinToken };
    }
  }

  const roomId = params.get('room');
  const seed = params.get('seed');
  const tabletop = params.get('tabletop') === '1' || params.get('mode') === 'tabletop';

  if (clean === '/play') return { name: 'play', path: '/play' };
  if (clean === '/arena/solo') {
    return { name: 'arena-solo', path: '/arena/solo', roomId, seed, tabletop };
  }
  if (clean === '/arena/shooting') {
    return { name: 'arena-shooting', path: '/arena/shooting', roomId, seed, tabletop };
  }
  if (clean === '/arena/battle-royale') {
    return { name: 'arena-battle-royale', path: '/arena/battle-royale', roomId, seed, tabletop };
  }
  if (clean === '/arena/ar-camera') {
    return { name: 'arena-ar-camera', path: '/arena/ar-camera', roomId, seed, tabletop };
  }
  if (clean === '/create-room') return { name: 'create-room', path: '/create-room' };
  if (clean === '/manage-rooms' || clean === '/rooms') {
    return { name: 'manage-rooms', path: '/manage-rooms' };
  }
  if (clean === '/join') return { name: 'join', path: '/join' };
  if (clean === '/loadout') return { name: 'loadout', path: '/loadout' };
  if (clean === '/results') return { name: 'results', path: '/results' };
  if (clean === '/leaderboards') return { name: 'leaderboards', path: '/leaderboards' };
  if (clean === '/settings') return { name: 'settings', path: '/settings' };

  if (clean.startsWith('/room/')) {
    const rawToken = clean.slice('/room/'.length).split('/')[0] ?? '';
    const inviteToken = decodeURIComponent(rawToken).trim();
    if (inviteToken.length > 0) {
      return { name: 'room', path: `/room/${encodeURIComponent(inviteToken)}`, inviteToken };
    }
  }

  return { name: 'home', path: '/' };
}

export function navigateToPath(path: string, replace = false): void {
  if (typeof window === 'undefined') return;
  const currentFull = `${window.location.pathname}${window.location.search}`;
  if (currentFull === path) return;
  if (replace) {
    window.history.replaceState({}, '', path);
  } else {
    window.history.pushState({}, '', path);
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
}
