import React from 'react';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';
import i18n from '../i18n';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isBn = i18n.language === 'bn';

    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-3xl border border-slate-100 bg-white p-7 text-center shadow-[0_8px_30px_rgb(0,0,0,0.06)]">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-[#EF4444]">
            <AlertTriangle className="h-7 w-7" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold text-[#1E293B]">
            {isBn ? 'কিছু একটা সমস্যা হয়েছে' : 'Something went wrong'}
          </h1>
          <p className="mt-2 text-sm text-slate-500 leading-relaxed">
            {isBn
              ? 'অপ্রত্যাশিত ত্রুটির কারণে পেজটি লোড করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
              : 'An unexpected error interrupted this screen. Reloading will safely restore your session.'}
          </p>

          <div className="mt-6 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[46px] rounded-2xl bg-[#00C853] px-4 text-sm font-semibold text-white hover:bg-[#00b248] active:scale-95 transition-transform inline-flex items-center justify-center gap-2"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>{isBn ? 'রিলোড করুন' : 'Reload App'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                window.location.href = '/';
              }}
              className="min-h-[46px] rounded-2xl border border-slate-200 bg-white px-4 text-sm font-semibold text-[#1E293B] hover:bg-slate-50 active:scale-95 transition-transform inline-flex items-center justify-center gap-2"
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              <span>{isBn ? 'হোম' : 'Home'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
