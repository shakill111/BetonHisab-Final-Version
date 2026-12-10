import React from 'react';

interface SkeletonLoaderProps {
  variant?: 'dashboard' | 'history' | 'payslip' | 'reports' | 'default';
}

export const SkeletonLoader: React.FC<SkeletonLoaderProps> = ({ variant = 'default' }) => {
  if (variant === 'dashboard') {
    return (
      <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading dashboard">
        <div className="flex items-center justify-between pt-2">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-full bg-slate-200" />
            <div className="space-y-2">
              <div className="h-4 w-32 rounded-lg bg-slate-200" />
              <div className="h-3 w-20 rounded-lg bg-slate-100" />
            </div>
          </div>
          <div className="h-10 w-10 rounded-2xl bg-slate-200" />
        </div>
        <div className="h-32 rounded-3xl bg-slate-200" />
        <div className="grid grid-cols-2 gap-3">
          <div className="h-28 rounded-3xl bg-emerald-100/70" />
          <div className="h-28 rounded-3xl bg-blue-100/70" />
          <div className="h-28 rounded-3xl bg-amber-100/70" />
          <div className="h-28 rounded-3xl bg-purple-100/70" />
        </div>
        <div className="h-14 rounded-2xl bg-slate-200" />
        <div className="h-44 rounded-3xl bg-slate-200" />
      </div>
    );
  }

  if (variant === 'history') {
    return (
      <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading history">
        <div className="flex items-center justify-between">
          <div className="h-6 w-36 rounded-xl bg-slate-200" />
          <div className="h-10 w-24 rounded-2xl bg-slate-200" />
        </div>
        <div className="h-24 rounded-3xl bg-slate-200" />
        <div className="h-64 rounded-3xl bg-slate-200" />
        <div className="space-y-2.5">
          <div className="h-20 rounded-2xl bg-slate-200" />
          <div className="h-20 rounded-2xl bg-slate-200" />
        </div>
      </div>
    );
  }

  if (variant === 'payslip') {
    return (
      <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading pay slips">
        <div className="flex items-center justify-between">
          <div className="h-6 w-40 rounded-xl bg-slate-200" />
          <div className="h-9 w-24 rounded-2xl bg-slate-200" />
        </div>
        <div className="h-28 rounded-3xl bg-emerald-100/80" />
        <div className="space-y-3">
          <div className="h-20 rounded-3xl bg-slate-200" />
          <div className="h-20 rounded-3xl bg-slate-200" />
          <div className="h-20 rounded-3xl bg-slate-200" />
        </div>
      </div>
    );
  }

  if (variant === 'reports') {
    return (
      <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading reports">
        <div className="flex items-center justify-between">
          <div className="h-6 w-44 rounded-xl bg-slate-200" />
          <div className="h-10 w-28 rounded-2xl bg-slate-200" />
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div className="h-24 rounded-3xl bg-emerald-100/70" />
          <div className="h-24 rounded-3xl bg-blue-100/70" />
          <div className="h-24 rounded-3xl bg-amber-100/70" />
        </div>
        <div className="h-64 rounded-3xl bg-slate-200" />
        <div className="h-64 rounded-3xl bg-slate-200" />
      </div>
    );
  }

  return (
    <div
      className="max-w-md mx-auto px-4 py-6 space-y-4 animate-pulse"
      aria-busy="true"
      aria-label="Loading content"
    >
      <div className="h-8 w-44 rounded-xl bg-slate-200" />
      <div className="h-32 rounded-3xl bg-slate-200" />
      <div className="grid grid-cols-2 gap-3">
        <div className="h-24 rounded-3xl bg-slate-200" />
        <div className="h-24 rounded-3xl bg-slate-200" />
      </div>
      <div className="h-44 rounded-3xl bg-slate-200" />
    </div>
  );
};
