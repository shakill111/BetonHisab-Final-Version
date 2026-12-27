import React from 'react';

export interface LoadingSpinnerProps {
  className?: string;
}

/**
 * Crisp GPU-accelerated dual-track circular spinner inheriting `currentColor`,
 * giving sharp contrast on Neon Lime, Sky Blue, Vivid Orange, Red, and neutral buttons.
 */
export const LoadingSpinner: React.FC<LoadingSpinnerProps> = ({ className = 'w-4 h-4' }) => (
  <svg
    className={`btn-loading-spinner shrink-0 ${className}`}
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
  >
    <circle
      cx="12"
      cy="12"
      r="9.25"
      stroke="currentColor"
      strokeOpacity="0.26"
      strokeWidth="2.8"
    />
    <path
      d="M21.25 12a9.25 9.25 0 0 0-9.25-9.25"
      stroke="currentColor"
      strokeWidth="2.8"
      strokeLinecap="round"
    />
  </svg>
);

/**
 * Three staggered pulsing dots indicating continuous active progress inside action buttons.
 */
export const AnimatedEllipsis: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span className={`btn-loading-dots ${className}`} aria-hidden="true">
    <span className="btn-loading-dot" />
    <span className="btn-loading-dot" />
    <span className="btn-loading-dot" />
  </span>
);

export interface ActionLoadingContentProps {
  loading: boolean;
  /** Localized action-in-progress verb without trailing dots (e.g. "Signing in", "Saving"). */
  loadingText: string;
  spinnerClassName?: string;
  children: React.ReactNode;
}

/**
 * Drop-in interior content for async action buttons (Sign In, Sign Up, Save, Update, etc.).
 * Keeps button height/width steady and communicates unmistakable live progress during slow requests.
 */
export const ActionLoadingContent: React.FC<ActionLoadingContentProps> = ({
  loading,
  loadingText,
  spinnerClassName = 'w-4 h-4',
  children,
}) => {
  if (!loading) {
    return <>{children}</>;
  }
  return (
    <span className="inline-flex items-center justify-center gap-2 whitespace-nowrap min-w-0">
      <LoadingSpinner className={spinnerClassName} />
      <span className="inline-flex items-baseline gap-[1px] min-w-0">
        <span className="truncate">{loadingText}</span>
        <AnimatedEllipsis />
      </span>
    </span>
  );
};
