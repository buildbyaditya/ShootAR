import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false, errorMessage: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, errorMessage: error?.message || 'Unexpected rendering error.' };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('ShootAR boundary caught error:', error, info);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-dvh items-center justify-center bg-[#07111C] p-6 text-slate-100">
          <div className="max-w-md space-y-4 rounded-2xl border border-rose-400/60 bg-slate-950 p-6">
            <h1 className="font-display text-xl font-bold text-white">Unable to load screen</h1>
            <p className="text-sm text-rose-200">{this.state.errorMessage}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-xl bg-cyan-400 px-4 py-2 text-sm font-bold text-slate-950"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    localStorage.clear();
                  } catch {
                    // Ignore restricted storage
                  }
                  window.location.href = '/';
                }}
                className="rounded-xl border border-slate-600 px-4 py-2 text-sm font-semibold text-white"
              >
                Return Home
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// Automatically activate updated PWA Service Worker when a new deployment ships
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  let reloadedForSw = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!reloadedForSw) {
      reloadedForSw = true;
      window.location.reload();
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
);
