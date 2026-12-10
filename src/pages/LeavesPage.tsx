import React, { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { motion } from 'motion/react';
import { CheckCircle2, Clock, Plus, Trash2, XCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BottomSheet } from '../components/BottomSheet';
import { useApp } from '../context/AppContext';
import type { LeaveType } from '../types/rmg';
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
  const { language, leaves, submitLeaveRequest, cancelLeaveRequest } = useApp();

  const [sheetOpen, setSheetOpen] = useState(false);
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
    await submitLeaveRequest({ leaveType, startDate, endDate, reason });
    toast.success(t('leaves.submittedToast'));
    setReason('');
    setSheetOpen(false);
  };

  const leaveCards: LeaveType[] = ['casual', 'sick', 'annual', 'maternity'];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 px-1">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">{t('leaves.title')}</h1>
          <p className="text-xs text-slate-500 mt-0.5">{t('leaves.subtitle')}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setError('');
            setSheetOpen(true);
          }}
          className="min-h-[44px] px-3.5 rounded-2xl bg-[#00C853] text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 active:scale-95 transition-transform"
        >
          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">{t('leaves.requestLeave')}</span>
        </button>
      </div>

      {/* Statutory Leave Balances */}
      <section className="grid grid-cols-2 gap-3">
        {leaveCards.map((lt) => (
          <div
            key={lt}
            className="rounded-3xl border border-slate-100 bg-white p-4 shadow-[0_8px_30px_rgb(0,0,0,0.04)]"
          >
            <p className="text-xs font-semibold text-slate-500 truncate">{t(`leaves.${lt}`)}</p>
            <p className="mt-2 text-2xl font-bold text-[#1E293B] tabular-nums">
              {formatNumberLocalized(remainingByType[lt], language)}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {t('leaves.daysRemaining')} · {formatNumberLocalized(LEAVE_QUOTAS[lt], language)}
            </p>
          </div>
        ))}
      </section>

      {/* Leave History */}
      <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
        <h2 className="text-sm font-bold text-[#1E293B] mb-3">{t('leaves.title')}</h2>
        {leaves.length === 0 ? (
          <p className="text-xs text-slate-500 py-3">{t('leaves.emptyHistory')}</p>
        ) : (
          <motion.ul
            initial="hidden"
            animate="visible"
            variants={{ visible: { transition: { staggerChildren: 0.04 } } }}
            className="divide-y divide-slate-100"
          >
            {leaves.map((lv) => {
              const days = countInclusiveDays(lv.start_date, lv.end_date);
              return (
                <motion.li
                  key={lv.id}
                  variants={{ hidden: { opacity: 0, y: 6 }, visible: { opacity: 1, y: 0 } }}
                  className="py-3.5 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      {lv.status === 'approved' && (
                        <span className="flex items-center gap-1 text-[#008f3b]">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          {t('leaves.approved')}
                        </span>
                      )}
                      {lv.status === 'pending' && (
                        <span className="flex items-center gap-1 text-amber-700">
                          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                          {t('leaves.pending')}
                        </span>
                      )}
                      {lv.status === 'rejected' && (
                        <span className="flex items-center gap-1 text-[#EF4444]">
                          <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          {t('leaves.rejected')}
                        </span>
                      )}
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-600">{t(`leaves.${lv.leave_type}`)}</span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-[#1E293B]">
                      {formatDateLocalized(lv.start_date, language)}
                      {lv.end_date !== lv.start_date
                        ? ` – ${formatDateLocalized(lv.end_date, language)}`
                        : ''}{' '}
                      <span className="text-xs font-normal text-slate-500 tabular-nums">
                        ({formatNumberLocalized(days, language)}d)
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">{lv.reason}</p>
                  </div>

                  {lv.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() => cancelLeaveRequest(lv.id)}
                      aria-label={`${t('leaves.cancelLeave')} ${lv.reason}`}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl text-slate-400 hover:bg-slate-100 hover:text-[#EF4444] active:scale-95 transition-transform shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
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
      >
        <form onSubmit={handleApply} className="space-y-4">
          <div>
            <span className="block text-xs font-semibold text-slate-500 mb-2">
              {t('leaves.title')}
            </span>
            <div className="grid grid-cols-2 gap-2">
              {leaveCards.map((lt) => (
                <button
                  key={lt}
                  type="button"
                  onClick={() => setLeaveType(lt)}
                  className={`min-h-[44px] px-3 rounded-2xl border text-xs font-semibold text-left active:scale-95 transition-transform ${
                    leaveType === lt
                      ? 'border-[#00C853] bg-[#00C853]/10 text-[#008f3b]'
                      : 'border-slate-200 bg-white text-[#1E293B]'
                  }`}
                >
                  {t(`leaves.${lt}`)}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="leave-start" className="block text-xs font-semibold text-slate-500 mb-1.5">
                {t('leaves.startDate')}
              </label>
              <input
                id="leave-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full min-h-[44px] rounded-2xl border border-slate-200 px-3 text-sm text-[#1E293B] focus:border-[#00C853] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="leave-end" className="block text-xs font-semibold text-slate-500 mb-1.5">
                {t('leaves.endDate')}
              </label>
              <input
                id="leave-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full min-h-[44px] rounded-2xl border border-slate-200 px-3 text-sm text-[#1E293B] focus:border-[#00C853] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="leave-reason" className="block text-xs font-semibold text-slate-500 mb-1.5">
              {t('leaves.reason')}
            </label>
            <textarea
              id="leave-reason"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t('leaves.reasonPlaceholder')}
              className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm text-[#1E293B] focus:border-[#00C853] focus:outline-none"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-[#EF4444]">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="w-full min-h-[48px] rounded-2xl bg-[#00C853] px-4 py-3 text-sm font-semibold text-white hover:bg-[#00b248] active:scale-95 transition-transform"
          >
            {t('leaves.submitRequest')}
          </button>
        </form>
      </BottomSheet>
    </div>
  );
};
