import React from 'react';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';
import i18n from '../i18n';
import { clearObsoleteShellCaches, isChunkLoadError } from '../utils/pwaLifecycle';
import { logSanitizedClientError } from '../services/platformConfigService';

interface ErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
  recovering: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, isChunkError: false, recovering: false };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      isChunkError: isChunkLoadError(error),
      recovering: false,
    };
  }

  componentDidCatch(error: Error): void {
    void logSanitizedClientError({
      level: isChunkLoadError(error) ? 'warn' : 'error',
      source: 'ErrorBoundary',
      message: error?.message || 'Unhandled React rendering error',
    });
  }

  private handleReload = async () => {
    if (this.state.isChunkError && typeof window !== 'undefined' && 'caches' in window) {
      this.setState({ recovering: true });
      await clearObsoleteShellCaches(window.caches, { deleteAllShellCaches: true });
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const title = this.state.isChunkError
      ? i18n.t('pwa.chunkErrorTitle')
      : i18n.language === 'bn'
        ? 'কিছু একটা সমস্যা হয়েছে'
        : 'Something went wrong';
    const description = this.state.isChunkError
      ? i18n.t('pwa.chunkErrorDesc')
      : i18n.language === 'bn'
        ? 'অপ্রত্যাশিত ত্রুটির কারণে পেজটি লোড করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
        : 'An unexpected error interrupted this screen. Reloading will safely restore your session.';
    const reloadLabel = this.state.isChunkError
      ? i18n.t('pwa.recoverShellBtn')
      : i18n.language === 'bn'
        ? 'রিলোড করুন'
        : 'Reload App';
    const homeLabel = i18n.language === 'bn' ? 'হোম' : 'Home';

    return (
      <div
        role="alert"
        className="min-h-screen bg-[var(--bg-canvas)] flex items-center justify-center px-4 py-10"
      >
        <div className="w-full max-w-md rounded-card glossy-card p-7 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-chip bg-[#E5484D] text-white">
            <AlertTriangle className="h-7 w-7" aria-hidden="true" />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {title}
          </h1>
          <p className="mt-2 text-xs sm:text-[13px] font-medium text-[var(--text-muted)] leading-relaxed">
            {description}
          </p>

          <div className="mt-6 grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={this.state.recovering}
              onClick={() => {
                void this.handleReload();
              }}
              className="btn-md liquid-neon-btn px-4 inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>{reloadLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                window.location.href = '/';
              }}
              className="btn-md rounded-control border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-4 text-[var(--text-primary)] hover:opacity-90 active:scale-[0.98] transition-transform inline-flex items-center justify-center gap-2"
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              <span>{homeLabel}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
