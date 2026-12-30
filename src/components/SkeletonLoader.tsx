import React from 'react';

interface SkeletonLoaderProps {
  variant?: 'dashboard' | 'history' | 'payslip' | 'reports' | 'default';
}

export const SkeletonLoader: React.FC<SkeletonLoaderProps> = ({ variant = 'default' }) => {
  const block = 'bg-[var(--bg-surface-2)]';
  const blockSub = 'bg-[var(--bg-surface)]';
  const neonTint = 'bg-[var(--bg-surface-2)] dark:bg-[#B8FF35]/10';

  if (variant === 'dashboard') {
    return (
      <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading dashboard">
        <div className="flex items-center justify-between pt-2">
          <div className="flex items-center gap-3">
            <div className={`h-11 w-11 rounded-chip ${block}`} />
            <div className="space-y-2">
              <div className={`h-4 w-32 rounded-control ${block}`} />
              <div className={`h-3 w-20 rounded-control ${blockSub}`} />
            </div>
          </div>
          <div className={`h-10 w-10 rounded-control ${block}`} />
        </div>
        <div className={`h-36 rounded-card ${block}`} />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className={`h-28 rounded-card ${neonTint}`} />
          <div className={`h-28 rounded-card ${block}`} />
          <div className={`h-28 rounded-card ${block}`} />
          <div className={`h-28 rounded-card ${blockSub}`} />
        </div>
        <div className={`h-14 rounded-card ${neonTint}`} />
        <div className={`h-44 rounded-card ${block}`} />
      </div>
    );
  }

  if (variant === 'history') {
    return (
      <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading history">
        <div className="flex items-center justify-between">
          <div className={`h-6 w-36 rounded-control ${block}`} />
          <div className={`h-10 w-24 rounded-card ${neonTint}`} />
        </div>
        <div className={`h-24 rounded-card ${block}`} />
        <div className={`h-64 rounded-card ${block}`} />
        <div className="space-y-2.5">
          <div className={`h-20 rounded-card ${block}`} />
          <div className={`h-20 rounded-card ${blockSub}`} />
        </div>
      </div>
    );
  }

  if (variant === 'payslip') {
    return (
      <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading pay slips">
        <div className="flex items-center justify-between">
          <div className={`h-6 w-40 rounded-control ${block}`} />
          <div className={`h-9 w-24 rounded-card ${block}`} />
        </div>
        <div className={`h-28 rounded-card ${neonTint}`} />
        <div className="space-y-3">
          <div className={`h-20 rounded-card ${block}`} />
          <div className={`h-20 rounded-card ${block}`} />
          <div className={`h-20 rounded-card ${blockSub}`} />
        </div>
      </div>
    );
  }

  if (variant === 'reports') {
    return (
      <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading reports">
        <div className="flex items-center justify-between">
          <div className={`h-6 w-44 rounded-control ${block}`} />
          <div className={`h-10 w-28 rounded-card ${neonTint}`} />
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div className={`h-24 rounded-card ${neonTint}`} />
          <div className={`h-24 rounded-card ${block}`} />
          <div className={`h-24 rounded-card ${blockSub}`} />
        </div>
        <div className={`h-64 rounded-card ${block}`} />
        <div className={`h-64 rounded-card ${block}`} />
      </div>
    );
  }

  return (
    <div
      className="w-full max-w-5xl mx-auto px-4 py-6 space-y-4 animate-pulse"
      aria-busy="true"
      aria-label="Loading content"
    >
      <div className={`h-8 w-44 rounded-control ${block}`} />
      <div className={`h-32 rounded-card ${block}`} />
      <div className="grid grid-cols-2 gap-3">
        <div className={`h-24 rounded-card ${neonTint}`} />
        <div className={`h-24 rounded-card ${block}`} />
      </div>
      <div className={`h-44 rounded-card ${block}`} />
    </div>
  );
};
