type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  mozFullScreenElement?: Element | null;
  msFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  mozCancelFullScreen?: () => Promise<void> | void;
  msExitFullscreen?: () => Promise<void> | void;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
  mozRequestFullScreen?: () => Promise<void> | void;
  msRequestFullscreen?: () => Promise<void> | void;
};

export function isBrowserFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  return Boolean(
    doc.fullscreenElement ||
      doc.webkitFullscreenElement ||
      doc.mozFullScreenElement ||
      doc.msFullscreenElement,
  );
}

/**
 * Synchronously invokes the Fullscreen API directly inside a click/pointerdown user gesture
 * (BEFORE any await) so Android Chrome, Samsung Internet, and Edge hide both the URL bar
 * and tabs reliably. Safe no-op on restricted browsers like iOS Safari.
 */
export function enterBrowserFullscreenSync(): boolean {
  if (typeof document === 'undefined') return false;
  if (isBrowserFullscreen()) return true;

  const el = document.documentElement as FullscreenElement;
  try {
    if (typeof el.requestFullscreen === 'function') {
      const maybePromise = el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
      if (maybePromise && typeof maybePromise.catch === 'function') {
        void maybePromise.catch(() => {});
      }
      return true;
    }
    if (typeof el.webkitRequestFullscreen === 'function') {
      const maybePromise = el.webkitRequestFullscreen();
      if (maybePromise && typeof maybePromise.catch === 'function') {
        void maybePromise.catch(() => {});
      }
      return true;
    }
    if (typeof el.mozRequestFullScreen === 'function') {
      const maybePromise = el.mozRequestFullScreen();
      if (maybePromise && typeof maybePromise.catch === 'function') {
        void maybePromise.catch(() => {});
      }
      return true;
    }
    if (typeof el.msRequestFullscreen === 'function') {
      const maybePromise = el.msRequestFullscreen();
      if (maybePromise && typeof maybePromise.catch === 'function') {
        void maybePromise.catch(() => {});
      }
      return true;
    }
  } catch {
    // Fallback below handles mobile browsers that restrict Fullscreen API
  }

  // Soft address-bar collapse nudge for browsers without Fullscreen API (e.g. iOS Safari)
  try {
    window.scrollTo?.(0, 1);
  } catch {
    // Ignore restricted scroll
  }
  return false;
}

/**
 * Locks/unlocks mobile root viewport scrolling while actively playing so accidental
 * vertical drags never pull down browser tabs, URL bars, or overscroll refresh.
 */
export function lockMobileFullscreenViewport(locked: boolean): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (locked) {
    root.dataset.gameFullscreen = 'true';
    try {
      window.scrollTo?.(0, 1);
    } catch {
      // Ignore
    }
  } else {
    delete root.dataset.gameFullscreen;
  }
}

/**
 * Cross-browser Fullscreen API helper for immersive mobile WebAR gameplay.
 * Hides mobile browser chrome/URL bars when entering live AR camera combat.
 */
export async function enterBrowserFullscreen(): Promise<boolean> {
  return enterBrowserFullscreenSync();
}

export async function exitBrowserFullscreen(): Promise<void> {
  if (typeof document === 'undefined') return;
  lockMobileFullscreenViewport(false);
  const doc = document as FullscreenDocument;
  try {
    if (doc.fullscreenElement && typeof doc.exitFullscreen === 'function') {
      await doc.exitFullscreen();
    } else if (doc.webkitFullscreenElement && typeof doc.webkitExitFullscreen === 'function') {
      await doc.webkitExitFullscreen();
    } else if (doc.mozFullScreenElement && typeof doc.mozCancelFullScreen === 'function') {
      await doc.mozCancelFullScreen();
    } else if (doc.msFullscreenElement && typeof doc.msExitFullscreen === 'function') {
      await doc.msExitFullscreen();
    }
  } catch {
    // Ignore if already exited
  }
}
