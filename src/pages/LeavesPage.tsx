import React, { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { motion } from 'motion/react';
import { CheckCircle2, Clock, Plus, Trash2, XCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BottomSheet } from '../components/BottomSheet';
import { BrandMiniLoader } from '../components/BrandLogo';
import { InfoHintButton } from '../components/InfoHintButton';
import { useApp } from '../context/AppContext';
import type { LeaveStatus, LeaveType } from '../types/rmg';
import {
  countInclusiveDays,
  formatDateLocalized,
  formatNumberLocalized,
  getTodayIsoDate,
} from '../utils/dateHelpers';

const LEAVE_QUOTAS: Record<LeaveType, number> = {
  casual: 10,
  sick: 14,
  annual: 18,
  maternity: 112,
};

export const LeavesPage: React.FC = () => {
  const { t } = useTranslation();
  const { language, leaves, submitLeaveRequest, cancelLeaveRequest, updateLeaveStatus } = useApp();

  const [sheetOpen, setSheetOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [leaveType, setLeaveType] = useState<LeaveType>('casual');
  const [startDate, setStartDate] = useState(getTodayIsoDate());
  const [endDate, setEndDate] = useState(getTodayIsoDate());
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const remainingByType = useMemo(() => {
    const used: Record<LeaveType, number> = { casual: 0, sick: 0, annual: 0, maternity: 0 };
    for (const lv of leaves) {
      if (lv.status === 'approved') {
        used[lv.leave_type] += countInclusiveDays(lv.start_date, lv.end_date);
      }
    }
    return {
      casual: Math.max(0, LEAVE_QUOTAS.casual - used.casual),
      sick: Math.max(0, LEAVE_QUOTAS.sick - used.sick),
      annual: Math.max(0, LEAVE_QUOTAS.annual - used.annual),
      maternity: Math.max(0, LEAVE_QUOTAS.maternity - used.maternity),
    };
  }, [leaves]);

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const days = countInclusiveDays(startDate, endDate);
    if (days <= 0) {
      setError(t('leaves.invalidDates'));
      return;
    }
    if (!reason.trim()) {
      setError(t('leaves.reasonRequired'));
      return;
    }
    setIsSubmitting(true);
    try {
      await Promise.all([
        submitLeaveRequest({ leaveType, startDate, endDate, reason }),
        new Promise<void>((resolve) => window.setTimeout(resolve, 320)),
      ]);
      toast.success(t('leaves.submittedToast'));
      setReason('');
      setSheetOpen(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const leaveCards: LeaveType[] = ['casual', 'sick', 'annual', 'maternity'];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 px-1">
        <div>
          <div className="flex items-center gap-1.5">
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text-primary)] leading-tight">
              {t('leaves.title')}
            </h1>
            <InfoHintButton
              title={t('leaves.quotaInfoTitle')}
              body={t('leaves.quotaInfoBody')}
              ariaLabel={t('leaves.quotaInfoTitle')}
            />
          </div>
          <p className="text-xs sm:text-[13px] font-medium text-[var(--text-muted)] mt-0.5 leading-relaxed">
            {t('leaves.subtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setError('');
            setSheetOpen(true);
          }}
          className="min-h-[44px] px-4 rounded-2xl liquid-neon-btn text-sm font-extrabold flex items-center gap-1.5 shrink-0"
        >
          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">{t('leaves.requestLeave')}</span>
        </button>
      </div>

      {/* Statutory Leave Balances */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {leaveCards.map((lt, idx) => (
          <div
            key={lt}
            className={`rounded-3xl p-4 ${
              idx === 0
                ? 'border border-[#75E900]/45 dark:border-[#B8FF35]/40 bg-gradient-to-br from-[#B8FF35]/18 via-[var(--bg-surface)] to-[#75E900]/8 shadow-[var(--card-shadow)]'
                : 'glossy-card'
            }`}
          >
            <p className="text-xs font-bold text-[var(--text-secondary)] truncate">{t(`leaves.${lt}`)}</p>
            <p className="mt-2 text-2xl font-extrabold text-[var(--text-primary)] tabular-nums">
              {formatNumberLocalized(remainingByType[lt], language)}
            </p>
            <p className="mt-0.5 text-xs text-[var(--text-muted)] tabular-nums">
              {t('leaves.daysRemaining')} · {formatNumberLocalized(LEAVE_QUOTAS[lt], language)}
            </p>
          </div>
        ))}
      </section>

      {/* Leave History */}
      <section className="rounded-3xl glossy-card p-5">
        <div className="mb-3">
          <h2 className="text-sm sm:text-base font-extrabold tracking-tight text-[var(--text-primary)]">
            {t('leaves.title')}
          </h2>
          <p className="text-xs font-medium text-[var(--text-muted)] mt-0.5">
            {t('leaves.statusTrackerHint')}
          </p>
        </div>
        {leaves.length === 0 ? (
          <p className="text-xs font-medium text-[var(--text-muted)] py-3">{t('leaves.emptyHistory')}</p>
        ) : (
          <motion.ul
            initial="hidden"
            animate="visible"
            variants={{ visible: { transition: { staggerChildren: 0.04 } } }}
            className="divide-y divide-[var(--border-subtle)]"
          >
            {leaves.map((lv) => {
              const days = countInclusiveDays(lv.start_date, lv.end_date);
              const statusOptions: Array<{
                value: LeaveStatus;
                label: string;
                activeClass: string;
              }> = [
                {
                  value: 'approved',
                  label: t('leaves.markApproved'),
                  activeClass:
                    'border-[#75E900]/65 bg-[#75E900]/16 dark:bg-[#B8FF35]/18 text-accent-neon',
                },
                {
                  value: 'pending',
                  label: t('leaves.markPending'),
                  activeClass:
                    'border-[#FF8A24]/60 bg-[#FF8A24]/15 text-[#C85A00] dark:text-[#FF8A24]',
                },
                {
                  value: 'rejected',
                  label: t('leaves.markRejected'),
                  activeClass: 'border-[#FF4545]/60 bg-[#FF4545]/14 text-[#FF4545]',
                },
              ];

              return (
                <motion.li
                  key={lv.id}
                  variants={{ hidden: { opacity: 0, y: 6 }, visible: { opacity: 1, y: 0 } }}
                  className="py-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs font-bold">
                        {lv.status === 'approved' && (
                          <span className="flex items-center gap-1 text-accent-neon">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            {t('leaves.approved')}
                          </span>
                        )}
                        {lv.status === 'pending' && (
                          <span className="flex items-center gap-1 text-[#C85A00] dark:text-[#FF8A24]">
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                            {t('leaves.pending')}
                          </span>
                        )}
                        {lv.status === 'rejected' && (
                          <span className="flex items-center gap-1 text-[#FF4545]">
                            <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            {t('leaves.rejected')}
                          </span>
                        )}
                        <span className="text-[var(--border-strong)]" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[var(--text-secondary)]">{t(`leaves.${lv.leave_type}`)}</span>
                      </div>
                      <p className="mt-1 text-sm font-extrabold text-[var(--text-primary)] tabular-nums">
                        {formatDateLocalized(lv.start_date, language)}
                        {lv.end_date !== lv.start_date
                          ? ` – ${formatDateLocalized(lv.end_date, language)}`
                          : ''}{' '}
                        <span className="text-xs font-semibold text-[var(--text-muted)] tabular-nums">
                          ({formatNumberLocalized(days, language)}d)
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs font-medium text-[var(--text-muted)]">{lv.reason}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => cancelLeaveRequest(lv.id)}
                      aria-label={`${t('leaves.cancelLeave')} ${lv.reason}`}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-2xl text-[var(--text-muted)] hover:bg-[#FF4545]/12 hover:text-[#FF4545] active:scale-95 transition-all shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Self-Service 1-Tap Status Toggle */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {statusOptions.map((opt) => {
                      const isCurrent = lv.status === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={async () => {
                            if (isCurrent) return;
                            await updateLeaveStatus(lv.id, opt.value);
                            toast.success(t('leaves.statusUpdatedToast'));
                          }}
                          aria-pressed={isCurrent}
                          className={`min-h-[34px] rounded-xl border px-2.5 py-1 text-xs font-extrabold transition-all active:scale-95 ${
                            isCurrent
                              ? opt.activeClass
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </motion.li>
              );
            })}
          </motion.ul>
        )}
      </section>

      <BottomSheet
        isOpen={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={t('leaves.requestLeave')}
        historyId="leaves-request-sheet"
        onRestore={() => {
          setError('');
          setSheetOpen(true);
        }}
      >
        <form onSubmit={handleApply} className="space-y-4">
          <div>
            <div className="flex items-center gap-1.5 mb-2">
              <span className="text-xs font-bold text-[var(--text-secondary)]">
                {t('leaves.title')}
              </span>
              <InfoHintButton
                title={t('leaves.annualRuleInfoTitle')}
                body={t('leaves.annualRuleInfoBody')}
                ariaLabel={t('leaves.annualRuleInfoTitle')}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              {leaveCards.map((lt) => (
                <button
                  key={lt}
                  type="button"
                  onClick={() => setLeaveType(lt)}
                  className={`min-h-[44px] px-3 rounded-2xl border text-sm font-extrabold text-left active:scale-95 transition-all ${
                    leaveType === lt
                      ? 'liquid-neon-btn'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-primary)]'
                  }`}
                >
                  {t(`leaves.${lt}`)}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="leave-start" className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
                {t('leaves.startDate')}
              </label>
              <input
                id="leave-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="app-input tabular-nums dark:[color-scheme:dark]"
              />
            </div>
            <div>
              <label htmlFor="leave-end" className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
                {t('leaves.endDate')}
              </label>
              <input
                id="leave-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="app-input tabular-nums dark:[color-scheme:dark]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="leave-reason" className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
              {t('leaves.reason')}
            </label>
            <textarea
              id="leave-reason"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t('leaves.reasonPlaceholder')}
              className="app-input min-h-[96px] py-2.5"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-semibold text-[#FF4545]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full min-h-[48px] rounded-2xl liquid-neon-btn px-4 py-3 text-[15px] font-extrabold flex items-center justify-center gap-2 disabled:opacity-80"
          >
            {isSubmitting ? (
              <>
                <BrandMiniLoader size={20} variant="on-neon" />
                <span>{t('common.saving')}</span>
              </>
            ) : (
              t('leaves.submitRequest')
            )}
          </button>
        </form>
      </BottomSheet>
    </div>
  );
};
