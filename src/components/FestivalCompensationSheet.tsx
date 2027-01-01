import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import {
  APP_BADGE_COMPACT_BASE,
  APP_BADGE_ON_DARK_TONES,
  APP_BADGE_TONES,
} from '../utils/badgeStyles';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ActionLoadingContent } from './ActionLoadingContent';
import { BottomSheet } from './BottomSheet';
import {
  FilledCheckBadge,
  hasFilledValue,
  NO_SPINNER_INPUT_CLASS,
} from './FilledCheckBadge';
import { InfoHintButton } from './InfoHintButton';
import { SmartDateInput } from './SmartDateInput';
import { useApp } from '../context/AppContext';
import type { FestivalFoodGrainStatus, FestivalWageComponentStatus } from '../types/rmg';
import {
  evaluateFestivalHolidayDutyMonth,
  getPrecedingMonthYear,
  resolveSec119TwoDayCompensatoryWage,
} from '../utils/festivalHolidayEngine';
import {
  type FestivalCompensationDraftInput,
  type FestivalCompensationValidationErrorCode,
  hasPrecedingMonthPaySlipConflict,
  validateFestivalCompensationInput,
} from '../utils/festivalCompensationHelpers';
import {
  formatCurrencyBDT,
  formatDateLocalized,
  formatMonthYearLocalized,
  formatNumberLocalized,
  getTodayIsoDate,
} from '../utils/dateHelpers';

interface FestivalCompensationSheetProps {
  isOpen: boolean;
  onClose: () => void;
  initialFestivalDate?: string;
  historyId?: string;
  onRestore?: () => void;
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function getWageStatusBadgeKey(status: FestivalWageComponentStatus): string {
  if (status === 'confirmed_zero') return 'festivalComp.badgeConfirmedZero';
  if (status === 'amount_entered') return 'festivalComp.badgeAmountEntered';
  return 'festivalComp.badgeNotVerified';
}

function getFoodGrainBadgeKey(status: FestivalFoodGrainStatus): string {
  if (status === 'applicable') return 'festivalComp.badgeFoodGrainApplicable';
  if (status === 'not_applicable') return 'festivalComp.badgeFoodGrainNotApplicable';
  return 'festivalComp.badgeNotVerified';
}

function getStatusBadgeClass(isConfirmed: boolean): string {
  return `${isConfirmed ? APP_BADGE_TONES.success : APP_BADGE_TONES.caution} shadow-[0_1px_2px_rgba(10,12,18,0.14)] leading-[1.2]`;
}

export const FestivalCompensationSheet: React.FC<FestivalCompensationSheetProps> = ({
  isOpen,
  onClose,
  initialFestivalDate,
  historyId = 'festival-compensation-sheet',
  onRestore,
}) => {
  const { t } = useTranslation();
  const {
    user,
    profile,
    language,
    attendance,
    overtime,
    holidayEvents,
    paySlips,
    festivalCompensationInputs,
    festivalCompensationLoadStatus,
    festivalCompensationLoadErrorKind,
    retryLoadFestivalCompensationInputs,
    upsertFestivalCompensationInput,
    deleteFestivalCompensationInput,
  } = useApp();

  const activeUserId = user?.id ?? profile.id ?? '';
  const todayIso = getTodayIsoDate();

  const activeFestivalDates = useMemo(() => {
    const dates = new Set<string>();
    for (const h of holidayEvents) {
      if (h.status === 'cancelled' || h.event_type !== 'festival_holiday') continue;
      if (activeUserId && h.user_id && h.user_id !== activeUserId) continue;
      dates.add(h.date);
    }
    return Array.from(dates).sort((a, b) => b.localeCompare(a));
  }, [activeUserId, holidayEvents]);

  const [festivalDate, setFestivalDate] = useState<string>(initialFestivalDate || todayIso);
  const [fullTimeWages, setFullTimeWages] = useState<string>('');
  const [dearnessAllowance, setDearnessAllowance] = useState<string>('');
  const [daStatus, setDaStatus] = useState<FestivalWageComponentStatus>('unknown');
  const [adhocWage, setAdhocWage] = useState<string>('');
  const [adhocStatus, setAdhocStatus] = useState<FestivalWageComponentStatus>('unknown');
  const [actualWorkedDays, setActualWorkedDays] = useState<string>('');
  const [foodGrainStatus, setFoodGrainStatus] = useState<FestivalFoodGrainStatus>('unknown');
  const [foodGrainAmount, setFoodGrainAmount] = useState<string>('');
  const [sourceVerified, setSourceVerified] = useState<boolean>(false);
  const [sourceNote, setSourceNote] = useState<string>('');
  const [manualAmount, setManualAmount] = useState<string>('');
  const [manualNote, setManualNote] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [retrying, setRetrying] = useState<boolean>(false);
  const [formErrors, setFormErrors] = useState<FestivalCompensationValidationErrorCode[]>([]);

  const existingRecord = useMemo(
    () =>
      festivalCompensationInputs.find(
        (r) => r.user_id === activeUserId && r.festival_date === festivalDate
      ) ?? null,
    [activeUserId, festivalCompensationInputs, festivalDate]
  );

  // Sync date when sheet opens
  useEffect(() => {
    if (!isOpen) return;
    const defaultDate = initialFestivalDate || activeFestivalDates[0] || todayIso;
    setFestivalDate(defaultDate);
    setFormErrors([]);
  }, [isOpen, initialFestivalDate, activeFestivalDates, todayIso]);

  // Populate form ONLY from existing persisted record (never estimate from base_salary or infer confirmed zero!)
  useEffect(() => {
    if (!isOpen) return;
    if (existingRecord) {
      setFullTimeWages(
        existingRecord.full_time_wages_paid !== null ? String(existingRecord.full_time_wages_paid) : ''
      );
      setDaStatus(
        existingRecord.da_status === 'confirmed_zero' || existingRecord.da_status === 'amount_entered'
          ? existingRecord.da_status
          : 'unknown'
      );
      setDearnessAllowance(
        existingRecord.da_status === 'confirmed_zero'
          ? ''
          : existingRecord.dearness_allowance_paid !== null
            ? String(existingRecord.dearness_allowance_paid)
            : ''
      );
      setAdhocStatus(
        existingRecord.adhoc_status === 'confirmed_zero' || existingRecord.adhoc_status === 'amount_entered'
          ? existingRecord.adhoc_status
          : 'unknown'
      );
      setAdhocWage(
        existingRecord.adhoc_status === 'confirmed_zero'
          ? ''
          : existingRecord.adhoc_interim_wage_paid !== null
            ? String(existingRecord.adhoc_interim_wage_paid)
            : ''
      );
      setActualWorkedDays(
        existingRecord.actual_worked_days_in_preceding_month !== null
          ? String(existingRecord.actual_worked_days_in_preceding_month)
          : ''
      );
      const nextFgStatus: FestivalFoodGrainStatus =
        existingRecord.food_grain_status === 'applicable' ||
        existingRecord.food_grain_status === 'not_applicable'
          ? existingRecord.food_grain_status
          : 'unknown';
      setFoodGrainStatus(nextFgStatus);
      setFoodGrainAmount(
        nextFgStatus === 'applicable' && existingRecord.food_grain_cash_equivalent !== null
          ? String(existingRecord.food_grain_cash_equivalent)
          : ''
      );
      setSourceVerified(
        existingRecord.source_verified &&
          existingRecord.verification_provenance === 'user_attested_payroll_record'
      );
      setSourceNote(existingRecord.source_note ?? '');
      setManualAmount(
        existingRecord.manual_confirmed_amount !== null
          ? String(existingRecord.manual_confirmed_amount)
          : ''
      );
      setManualNote(existingRecord.manual_confirmation_note ?? '');
    } else {
      setFullTimeWages('');
      setDearnessAllowance('');
      setDaStatus('unknown');
      setAdhocWage('');
      setAdhocStatus('unknown');
      setActualWorkedDays('');
      setFoodGrainStatus('unknown');
      setFoodGrainAmount('');
      setSourceVerified(false);
      setSourceNote('');
      setManualAmount('');
      setManualNote('');
    }
    setFormErrors([]);
  }, [isOpen, festivalDate, existingRecord]);

  const precedingMonthYear = useMemo(() => getPrecedingMonthYear(festivalDate), [festivalDate]);

  const prevMonthConflict = useMemo(
    () => hasPrecedingMonthPaySlipConflict(paySlips, activeUserId, festivalDate),
    [activeUserId, festivalDate, paySlips]
  );

  // Inspect live duty status (including conflicting attendance detection!) for selected festival date
  const selectedDutyRecord = useMemo(() => {
    const ym = festivalDate.slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(ym)) return null;
    const evaluation = evaluateFestivalHolidayDutyMonth({
      userId: activeUserId,
      monthYear: ym,
      attendance,
      overtime,
      holidayEvents,
      paySlips,
      todayIso,
    });
    return evaluation.records.find((r) => r.date === festivalDate) ?? null;
  }, [activeUserId, attendance, festivalDate, holidayEvents, overtime, paySlips, todayIso]);

  const legacyNeedsConfirmation = Boolean(
    existingRecord &&
      ((existingRecord.da_status ?? 'unknown') === 'unknown' ||
        (existingRecord.adhoc_status ?? 'unknown') === 'unknown' ||
        (existingRecord.food_grain_status ?? 'unknown') === 'unknown')
  );

  const draft = useMemo<FestivalCompensationDraftInput>(
    () => ({
      id: existingRecord?.id,
      festival_date: festivalDate,
      preceding_month_year: precedingMonthYear,
      full_time_wages_paid: parseOptionalNumber(fullTimeWages),
      dearness_allowance_paid:
        daStatus === 'confirmed_zero' ? 0 : parseOptionalNumber(dearnessAllowance),
      da_status: daStatus,
      adhoc_interim_wage_paid:
        adhocStatus === 'confirmed_zero' ? 0 : parseOptionalNumber(adhocWage),
      adhoc_status: adhocStatus,
      food_grain_applicable: foodGrainStatus === 'applicable',
      food_grain_status: foodGrainStatus,
      food_grain_cash_equivalent:
        foodGrainStatus === 'applicable' ? parseOptionalNumber(foodGrainAmount) : null,
      actual_worked_days_in_preceding_month: parseOptionalNumber(actualWorkedDays),
      source_verified: sourceVerified && !prevMonthConflict,
      verification_provenance:
        sourceVerified && !prevMonthConflict ? 'user_attested_payroll_record' : 'unverified',
      source_note: sourceNote,
      manual_confirmed_amount: parseOptionalNumber(manualAmount),
      manual_confirmation_note: manualNote,
    }),
    [
      actualWorkedDays,
      adhocStatus,
      adhocWage,
      daStatus,
      dearnessAllowance,
      existingRecord?.id,
      festivalDate,
      foodGrainAmount,
      foodGrainStatus,
      fullTimeWages,
      manualAmount,
      manualNote,
      precedingMonthYear,
      prevMonthConflict,
      sourceNote,
      sourceVerified,
    ]
  );

  const previewBreakdown = useMemo(() => {
    return resolveSec119TwoDayCompensatoryWage({
      festivalDate,
      input: {
        fullTimeWagesPaid:
          draft.full_time_wages_paid !== null && Number.isFinite(draft.full_time_wages_paid)
            ? draft.full_time_wages_paid
            : undefined,
        dearnessAllowancePaid:
          draft.da_status === 'confirmed_zero'
            ? 0
            : draft.dearness_allowance_paid !== null && Number.isFinite(draft.dearness_allowance_paid)
              ? draft.dearness_allowance_paid
              : undefined,
        daStatus: draft.da_status,
        adhocInterimWagePaid:
          draft.adhoc_status === 'confirmed_zero'
            ? 0
            : draft.adhoc_interim_wage_paid !== null && Number.isFinite(draft.adhoc_interim_wage_paid)
              ? draft.adhoc_interim_wage_paid
              : undefined,
        adhocStatus: draft.adhoc_status,
        foodGrainApplicable:
          draft.food_grain_status === 'applicable'
            ? true
            : draft.food_grain_status === 'not_applicable'
              ? false
              : undefined,
        foodGrainApplicabilityStatus: draft.food_grain_status,
        foodGrainCashEquivalent:
          draft.food_grain_status === 'applicable' &&
          draft.food_grain_cash_equivalent !== null &&
          Number.isFinite(draft.food_grain_cash_equivalent)
            ? draft.food_grain_cash_equivalent
            : undefined,
        actualWorkedDaysInPrecedingMonth:
          draft.actual_worked_days_in_preceding_month !== null &&
          Number.isFinite(draft.actual_worked_days_in_preceding_month)
            ? draft.actual_worked_days_in_preceding_month
            : undefined,
        sourceVerified: draft.source_verified,
        manualConfirmedAmount:
          draft.manual_confirmed_amount !== null && Number.isFinite(draft.manual_confirmed_amount)
            ? draft.manual_confirmed_amount
            : undefined,
        note: draft.manual_confirmation_note || draft.source_note,
      },
      precedingMonthHasPaySlipConflict: prevMonthConflict,
    });
  }, [draft, festivalDate, prevMonthConflict]);

  const hasAttendanceConflict = selectedDutyRecord?.dutyStatus === 'conflicting_attendance_needs_review';
  const fmtMoney = (v: number) => formatCurrencyBDT(v, language, 2);

  const handleDaStatusChange = (next: FestivalWageComponentStatus) => {
    setDaStatus(next);
    if (next === 'confirmed_zero' || next === 'unknown') {
      setDearnessAllowance('');
    }
  };

  const handleAdhocStatusChange = (next: FestivalWageComponentStatus) => {
    setAdhocStatus(next);
    if (next === 'confirmed_zero' || next === 'unknown') {
      setAdhocWage('');
    }
  };

  const handleFoodGrainStatusChange = (next: FestivalFoodGrainStatus) => {
    setFoodGrainStatus(next);
    if (next !== 'applicable') {
      setFoodGrainAmount('');
    }
  };

  const handleRetryLoad = async () => {
    setRetrying(true);
    try {
      await retryLoadFestivalCompensationInputs();
    } finally {
      setRetrying(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationDraft: FestivalCompensationDraftInput = {
      ...draft,
      source_verified: sourceVerified,
      verification_provenance: sourceVerified ? 'user_attested_payroll_record' : 'unverified',
    };
    const validation = validateFestivalCompensationInput({
      draft: validationDraft,
      userId: activeUserId,
      paySlips,
    });
    if (!validation.isValid) {
      setFormErrors(validation.errors);
      toast.error(t('festivalComp.validationFailedToast'));
      return;
    }

    setFormErrors([]);
    setSaving(true);
    try {
      await upsertFestivalCompensationInput(validationDraft);
      toast.success(t('festivalComp.savedToast'));
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('festivalComp.saveErrorToast');
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!existingRecord) return;
    setSaving(true);
    try {
      await deleteFestivalCompensationInput(existingRecord.id);
      toast.success(t('festivalComp.deletedToast'));
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('festivalComp.deleteErrorToast');
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const loadFailedDetailKey =
    festivalCompensationLoadErrorKind === 'permission_rls'
      ? 'festivalComp.loadFailedPermission'
      : festivalCompensationLoadErrorKind === 'auth_expired'
        ? 'festivalComp.loadFailedAuth'
        : festivalCompensationLoadErrorKind === 'network'
          ? 'festivalComp.loadFailedNetwork'
          : 'festivalComp.loadFailedGeneric';

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={t('festivalComp.sheetTitle')}
      historyId={historyId}
      onRestore={onRestore}
    >
      <form onSubmit={handleSave} className="space-y-4">
        <p className="text-xs font-medium text-[var(--text-muted)] leading-relaxed">
          {t('festivalComp.sheetSubtitle')}
        </p>

        {festivalCompensationLoadStatus === 'migration_pending' && (
          <div
            role="alert"
            className="rounded-control bg-[var(--bg-surface-2)] border-l-2 border-[#FF8A24] p-3 text-xs flex items-start gap-2"
          >
            <ShieldAlert className="w-4 h-4 text-[#C85A00] dark:text-[#FF9E44] shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-[var(--text-secondary)] leading-relaxed">
              {t('festivalComp.migrationPendingNotice')}
            </p>
          </div>
        )}

        {festivalCompensationLoadStatus === 'load_failed' && (
          <div
            role="alert"
            className="rounded-control bg-[var(--bg-surface-2)] border-l-2 border-[#E5484D] p-3 text-xs space-y-2"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-[#FF4545] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-0.5">
                <p className="font-bold text-[#FF4545]">
                  {t('festivalComp.loadFailedTitle')}
                </p>
                <p className="text-[var(--text-secondary)] leading-relaxed">
                  {t(loadFailedDetailKey)}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={retrying}
              onClick={handleRetryLoad}
              className="btn-xs liquid-red-btn px-3 inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${retrying ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{t('festivalComp.retryLoadBtn')}</span>
            </button>
          </div>
        )}

        {legacyNeedsConfirmation && (
          <div
            role="status"
            className="rounded-control bg-[var(--bg-surface-2)] border-l-2 border-[#FF8A24] p-3 text-xs flex items-start gap-2"
          >
            <Clock className="w-4 h-4 text-[#C85A00] dark:text-[#FF9E44] shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-[var(--text-secondary)] leading-relaxed">
              {t('festivalComp.legacyConfirmationNotice')}
            </p>
          </div>
        )}

        {/* Festival Duty Date & Derived Preceding Month */}
        <div className="rounded-card glossy-subcard p-3.5 space-y-3">
          {activeFestivalDates.length > 0 && (
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-[var(--text-secondary)]">
                {t('festivalComp.loggedFestivalDatesLabel')}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {activeFestivalDates.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setFestivalDate(d)}
                    className={`btn-xs px-2.5 rounded-control tabular-nums border transition-[transform,opacity,background-color,color,border-color] ${
                      festivalDate === d
                        ? 'bg-[#0C0E12] text-[#B8FF35] border-[#B8FF35]/60'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                    }`}
                  >
                    {formatDateLocalized(d, language)}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="fci-date" className="text-xs font-bold text-[var(--text-secondary)]">
              {t('festivalComp.festivalDateLabel')}
            </label>
            <SmartDateInput
              id="fci-date"
              value={festivalDate}
              onChange={setFestivalDate}
              language={language}
              minDate="2020-01-01"
              maxDate="2030-12-31"
            />
          </div>

          <div className="flex items-center justify-between text-xs pt-1 border-t border-[var(--border-subtle)]">
            <span className="font-semibold text-[var(--text-muted)]">
              {t('festivalComp.precedingMonthLabel')}
            </span>
            <span className="font-bold text-[var(--text-primary)] tabular-nums">
              {precedingMonthYear
                ? formatMonthYearLocalized(precedingMonthYear, language)
                : '—'}
            </span>
          </div>
        </div>

        {/* Attendance Conflict Warning */}
        {hasAttendanceConflict && (
          <div
            role="alert"
            className="rounded-control bg-[var(--bg-surface-2)] border-l-2 border-[#E5484D] p-3 text-xs flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 text-[#FF4545] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-bold text-[#FF4545]">
                {t('festivalComp.attendanceConflictTitle')}
              </p>
              <p className="text-[var(--text-secondary)] leading-relaxed">
                {t('festivalComp.attendanceConflictBody')}
              </p>
            </div>
          </div>
        )}

        {/* Duplicate Preceding-Month PaySlip Conflict Warning */}
        {prevMonthConflict && (
          <div
            role="alert"
            className="rounded-control bg-[var(--bg-surface-2)] border-l-2 border-[#FF8A24] p-3 text-xs flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 text-[#C85A00] dark:text-[#FF9E44] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-bold text-[#C85A00] dark:text-[#FF9E44]">
                {t('festivalComp.prevSlipConflictTitle')}
              </p>
              <p className="text-[var(--text-secondary)] leading-relaxed">
                {t('festivalComp.prevSlipConflictBody', {
                  month: precedingMonthYear
                    ? formatMonthYearLocalized(precedingMonthYear, language)
                    : '',
                })}
              </p>
            </div>
          </div>
        )}

        {/* Section 119(1) Statutory Wage Inputs */}
        <div className="rounded-card glossy-card p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-[var(--text-primary)]">
              {t('festivalComp.statutorySectionTitle')}
            </h3>
            <InfoHintButton
              title={t('festivalComp.formulaInfoTitle')}
              body={t('festivalComp.formulaInfoBody')}
              ariaLabel={t('festivalComp.formulaInfoTitle')}
            />
          </div>
          <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
            {t('festivalComp.noAutoEstimateNote')}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col justify-end gap-1">
              <label htmlFor="fci-full-wages" className="text-[11px] font-bold text-[var(--text-secondary)] leading-snug">
                {t('festivalComp.fullTimeWagesLabel')}
              </label>
              <div className="relative">
                <input
                  id="fci-full-wages"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  placeholder={t('festivalComp.enterFromPayrollPlaceholder')}
                  value={fullTimeWages}
                  onChange={(e) => setFullTimeWages(e.target.value)}
                  className={`app-input w-full pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                />
                {hasFilledValue(fullTimeWages) && <FilledCheckBadge />}
              </div>
            </div>

            <div className="flex flex-col justify-end gap-1">
              <label htmlFor="fci-days" className="text-[11px] font-bold text-[var(--text-secondary)] leading-snug">
                {t('festivalComp.actualWorkedDaysLabel')}
              </label>
              <div className="relative">
                <input
                  id="fci-days"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0.5"
                  max="31"
                  placeholder={t('festivalComp.actualWorkedDaysPlaceholder')}
                  value={actualWorkedDays}
                  onChange={(e) => setActualWorkedDays(e.target.value)}
                  className={`app-input w-full pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                />
                {hasFilledValue(actualWorkedDays) && <FilledCheckBadge />}
              </div>
            </div>
          </div>

          {/* Explicit Tri-State: Dearness Allowance (DA) */}
          <div className="pt-3.5 border-t border-[var(--border-subtle)] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[var(--text-primary)]">
                {t('festivalComp.daLabel')}
              </span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-badge border ${getStatusBadgeClass(daStatus !== 'unknown')}`}
              >
                {t(getWageStatusBadgeKey(daStatus))}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-control bg-[var(--bg-surface-2)] p-1" role="radiogroup" aria-label={t('festivalComp.daLabel')}>
              {(['unknown', 'confirmed_zero', 'amount_entered'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => handleDaStatusChange(option)}
                  aria-pressed={daStatus === option}
                  className={`btn-xs px-2 rounded-[calc(var(--radius-control)-4px)] transition-[transform,opacity,background-color,color,box-shadow] active:scale-[0.98] ${
                    daStatus === option
                      ? 'app-btn-selected'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {option === 'unknown'
                    ? t('festivalComp.optionUnknown')
                    : option === 'confirmed_zero'
                      ? t('festivalComp.optionConfirmedZero')
                      : t('festivalComp.optionEnterAmount')}
                </button>
              ))}
            </div>
            {daStatus === 'amount_entered' && (
              <div className="space-y-1 pt-0.5">
                <label htmlFor="fci-da" className="text-[10px] font-bold text-[var(--text-muted)]">
                  {t('festivalComp.daAmountHint')}
                </label>
                <div className="relative">
                  <input
                    id="fci-da"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    placeholder={t('festivalComp.enterFromPayrollPlaceholder')}
                    value={dearnessAllowance}
                    onChange={(e) => setDearnessAllowance(e.target.value)}
                    className={`app-input w-full pr-9 text-sm font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(dearnessAllowance) && <FilledCheckBadge />}
                </div>
              </div>
            )}
            {daStatus === 'confirmed_zero' && (
              <p className="text-[10px] font-medium text-[var(--text-muted)]">
                {t('festivalComp.daConfirmedZeroNote')}
              </p>
            )}
          </div>

          {/* Explicit Tri-State: Ad-hoc / Interim Wage */}
          <div className="pt-3.5 border-t border-[var(--border-subtle)] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[var(--text-primary)]">
                {t('festivalComp.adhocLabel')}
              </span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-badge border ${getStatusBadgeClass(adhocStatus !== 'unknown')}`}
              >
                {t(getWageStatusBadgeKey(adhocStatus))}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-control bg-[var(--bg-surface-2)] p-1" role="radiogroup" aria-label={t('festivalComp.adhocLabel')}>
              {(['unknown', 'confirmed_zero', 'amount_entered'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => handleAdhocStatusChange(option)}
                  aria-pressed={adhocStatus === option}
                  className={`btn-xs px-2 rounded-[calc(var(--radius-control)-4px)] transition-[transform,opacity,background-color,color,box-shadow] active:scale-[0.98] ${
                    adhocStatus === option
                      ? 'app-btn-selected'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {option === 'unknown'
                    ? t('festivalComp.optionUnknown')
                    : option === 'confirmed_zero'
                      ? t('festivalComp.optionConfirmedZero')
                      : t('festivalComp.optionEnterAmount')}
                </button>
              ))}
            </div>
            {adhocStatus === 'amount_entered' && (
              <div className="space-y-1 pt-0.5">
                <label htmlFor="fci-adhoc" className="text-[10px] font-bold text-[var(--text-muted)]">
                  {t('festivalComp.adhocAmountHint')}
                </label>
                <div className="relative">
                  <input
                    id="fci-adhoc"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    placeholder={t('festivalComp.enterFromPayrollPlaceholder')}
                    value={adhocWage}
                    onChange={(e) => setAdhocWage(e.target.value)}
                    className={`app-input w-full pr-9 text-sm font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(adhocWage) && <FilledCheckBadge />}
                </div>
              </div>
            )}
            {adhocStatus === 'confirmed_zero' && (
              <p className="text-[10px] font-medium text-[var(--text-muted)]">
                {t('festivalComp.adhocConfirmedZeroNote')}
              </p>
            )}
          </div>

          {/* Explicit Tri-State: Statutory Food-Grain Proviso */}
          <div className="pt-3.5 border-t border-[var(--border-subtle)] space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold text-[var(--text-primary)] leading-snug">
                    {t('festivalComp.foodGrainToggleLabel')}
                  </span>
                  <InfoHintButton
                    title={t('festivalComp.foodGrainInfoTitle')}
                    body={t('festivalComp.foodGrainInfoBody')}
                    ariaLabel={t('festivalComp.foodGrainInfoTitle')}
                  />
                </div>
                <span className="text-[10px] font-medium text-[var(--text-muted)] block mt-0.5">
                  {t('festivalComp.foodGrainToggleHint')}
                </span>
              </div>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-badge border shrink-0 ${getStatusBadgeClass(foodGrainStatus !== 'unknown')}`}
              >
                {t(getFoodGrainBadgeKey(foodGrainStatus))}
              </span>
            </div>
            <div
              className="grid grid-cols-3 gap-1 rounded-control bg-[var(--bg-surface-2)] p-1"
              role="radiogroup"
              aria-label={t('festivalComp.foodGrainToggleLabel')}
            >
              {(['unknown', 'not_applicable', 'applicable'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => handleFoodGrainStatusChange(option)}
                  aria-pressed={foodGrainStatus === option}
                  className={`btn-xs px-2 rounded-[calc(var(--radius-control)-4px)] transition-[transform,opacity,background-color,color,box-shadow] active:scale-[0.98] ${
                    foodGrainStatus === option
                      ? 'app-btn-selected'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {option === 'unknown'
                    ? t('festivalComp.optionNotConfirmed')
                    : option === 'not_applicable'
                      ? t('festivalComp.optionNotApplicable')
                      : t('festivalComp.optionApplies')}
                </button>
              ))}
            </div>
            {foodGrainStatus === 'applicable' && (
              <div className="space-y-1 pt-0.5">
                <label htmlFor="fci-grain-amount" className="text-[11px] font-bold text-[var(--text-secondary)]">
                  {t('festivalComp.foodGrainAmountLabel')}
                </label>
                <div className="relative">
                  <input
                    id="fci-grain-amount"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    placeholder={t('festivalComp.enterFromPayrollPlaceholder')}
                    value={foodGrainAmount}
                    onChange={(e) => setFoodGrainAmount(e.target.value)}
                    className={`app-input w-full pr-9 text-sm font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(foodGrainAmount) && <FilledCheckBadge />}
                </div>
              </div>
            )}
          </div>

          {/* Explicit User Verification Attestation */}
          <label className="flex items-start gap-2.5 rounded-control border border-[var(--border-subtle)] p-3 cursor-pointer">
            <input
              id="fci-attest-toggle"
              type="checkbox"
              disabled={prevMonthConflict}
              checked={sourceVerified && !prevMonthConflict}
              onChange={(e) => setSourceVerified(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#75E900] disabled:opacity-50"
            />
            <span className="text-[11px] font-bold text-[var(--text-primary)] leading-snug">
              {t('festivalComp.attestationLabel')}
              <span className="block text-[10px] font-medium text-[var(--text-muted)] mt-0.5">
                {t('festivalComp.attestationDisclaimer')}
              </span>
            </span>
          </label>

          <div className="space-y-1">
            <label htmlFor="fci-source-note" className="text-[11px] font-bold text-[var(--text-secondary)]">
              {t('festivalComp.sourceNoteLabel')}
            </label>
            <div className="relative">
              <input
                id="fci-source-note"
                type="text"
                maxLength={240}
                placeholder={t('festivalComp.sourceNotePlaceholder')}
                value={sourceNote}
                onChange={(e) => setSourceNote(e.target.value)}
                className="app-input w-full pr-9 font-medium"
              />
              {hasFilledValue(sourceNote) && <FilledCheckBadge />}
            </div>
          </div>
        </div>

        {/* Separate Manual / Company-Confirmed Amount */}
        <div className="rounded-control bg-[var(--bg-surface-2)] border-l-[3px] border-l-[#FF8A24] p-3.5 space-y-2.5">
          <div>
            <div className="flex items-center gap-1.5">
              <h3 className="text-xs font-bold text-[var(--text-primary)]">
                {t('festivalComp.manualSectionTitle')}
              </h3>
              <InfoHintButton
                title={t('festivalComp.manualSectionInfoTitle')}
                body={t('festivalComp.manualSectionInfoBody')}
                ariaLabel={t('festivalComp.manualSectionInfoTitle')}
              />
            </div>
            <p className="text-[10px] font-medium text-[var(--text-muted)] mt-0.5 leading-relaxed">
              {t('festivalComp.manualSectionHint')}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="flex flex-col justify-end gap-1">
              <label htmlFor="fci-manual-amount" className="text-[11px] font-bold text-[var(--text-secondary)] leading-snug">
                {t('festivalComp.manualAmountLabel')}
              </label>
              <div className="relative">
                <input
                  id="fci-manual-amount"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  placeholder={t('festivalComp.enterOptionalAmountPlaceholder')}
                  value={manualAmount}
                  onChange={(e) => setManualAmount(e.target.value)}
                  className={`app-input w-full pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                />
                {hasFilledValue(manualAmount) && <FilledCheckBadge />}
              </div>
            </div>

            <div className="flex flex-col justify-end gap-1">
              <label htmlFor="fci-manual-note" className="text-[11px] font-bold text-[var(--text-secondary)] leading-snug">
                {t('festivalComp.manualNoteLabel')}
              </label>
              <div className="relative">
                <input
                  id="fci-manual-note"
                  type="text"
                  maxLength={240}
                  placeholder={t('festivalComp.manualNotePlaceholder')}
                  value={manualNote}
                  onChange={(e) => setManualNote(e.target.value)}
                  className="app-input w-full pr-9 font-medium"
                />
                {hasFilledValue(manualNote) && <FilledCheckBadge />}
              </div>
            </div>
          </div>
        </div>

        {/* Transparent Live Calculation Preview */}
        <div className="rounded-card glossy-hero p-4 space-y-2.5 text-white">
          <div className="relative z-10 flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white inline-flex items-center gap-1.5">
              {hasAttendanceConflict ? (
                <AlertTriangle className="w-4 h-4 text-[#FF4545]" aria-hidden="true" />
              ) : previewBreakdown.status === 'verified_statutory' ? (
                <CheckCircle2 className="w-4 h-4 text-[#B8FF35]" aria-hidden="true" />
              ) : (
                <Clock className="w-4 h-4 text-[#FFB36B]" aria-hidden="true" />
              )}
              {t('festivalComp.previewTitle')}
            </span>
            <span
              className={`${APP_BADGE_COMPACT_BASE} text-[10px] ${
                hasAttendanceConflict
                  ? APP_BADGE_ON_DARK_TONES.danger
                  : previewBreakdown.status === 'verified_statutory'
                    ? APP_BADGE_ON_DARK_TONES.verified
                    : previewBreakdown.status === 'manual_company_confirmed'
                      ? APP_BADGE_ON_DARK_TONES.warning
                      : APP_BADGE_ON_DARK_TONES.caution
              }`}
            >
              {hasAttendanceConflict
                ? t('festivalComp.statusConflictNeedsReview')
                : previewBreakdown.status === 'verified_statutory'
                  ? t('festivalComp.statusVerifiedUserAttested')
                  : previewBreakdown.status === 'manual_company_confirmed'
                    ? t('festivalComp.statusManualConfirmed')
                    : t('festivalComp.statusPending')}
            </span>
          </div>

          <div className="relative z-10 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-white/80 pt-1">
            <span>{t('festivalComp.previewFullTime')}</span>
            <span className="text-right font-bold text-white tabular-nums">
              {previewBreakdown.numeratorFullTimeWages !== null
                ? fmtMoney(previewBreakdown.numeratorFullTimeWages)
                : '—'}
            </span>
            <span>{t('festivalComp.previewDa')}</span>
            <span className="text-right font-bold text-white tabular-nums">
              {previewBreakdown.numeratorDearnessAllowance !== null
                ? fmtMoney(previewBreakdown.numeratorDearnessAllowance)
                : '—'}
            </span>
            <span>{t('festivalComp.previewAdhoc')}</span>
            <span className="text-right font-bold text-white tabular-nums">
              {previewBreakdown.numeratorAdhocInterimWage !== null
                ? fmtMoney(previewBreakdown.numeratorAdhocInterimWage)
                : '—'}
            </span>
            <span>{t('festivalComp.previewFoodGrain')}</span>
            <span className="text-right font-bold text-white tabular-nums">
              {previewBreakdown.numeratorFoodGrainCashEquivalent !== null
                ? fmtMoney(previewBreakdown.numeratorFoodGrainCashEquivalent)
                : '—'}
            </span>
            <span className="font-bold text-white border-t border-white/15 pt-1">
              {t('festivalComp.previewNumeratorTotal')}
            </span>
            <span className="text-right font-bold text-white border-t border-white/15 pt-1 tabular-nums">
              {previewBreakdown.numeratorTotal !== null
                ? fmtMoney(previewBreakdown.numeratorTotal)
                : '—'}
            </span>
            <span>{t('festivalComp.previewDenominator')}</span>
            <span className="text-right font-bold text-white tabular-nums">
              {previewBreakdown.denominatorActualWorkedDays !== null
                ? formatNumberLocalized(previewBreakdown.denominatorActualWorkedDays, language)
                : '—'}
            </span>
            <span>{t('festivalComp.previewDailyAvg')}</span>
            <span className="text-right font-bold text-[#B8FF35] tabular-nums">
              {previewBreakdown.dailyAverageWage !== null
                ? fmtMoney(previewBreakdown.dailyAverageWage)
                : '—'}
            </span>
          </div>

          <div className="relative z-10 flex items-center justify-between pt-2 border-t border-white/15">
            <span className="text-xs font-bold text-white">
              {previewBreakdown.status === 'manual_company_confirmed'
                ? t('festivalComp.previewManualConfirmedLabel')
                : t('festivalComp.previewTwoDayTotalLabel')}
            </span>
            <span className="text-lg font-bold text-[#B8FF35] tabular-nums">
              {fmtMoney(hasAttendanceConflict ? 0 : previewBreakdown.confirmedAmount)}
            </span>
          </div>
        </div>

        {/* Inline Validation Errors */}
        {formErrors.length > 0 && (
          <div
            role="alert"
            className="rounded-control bg-[var(--bg-surface-2)] border-l-2 border-l-[#E5484D] p-3 space-y-1 text-xs"
          >
            {formErrors.map((code) => (
              <p key={code} className="text-[#FF4545] font-semibold">
                • {t(`festivalComp.errors.${code}`)}
              </p>
            ))}
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center gap-2.5 pt-1">
          {existingRecord && (
            <button
              type="button"
              disabled={saving}
              onClick={handleDelete}
              className="btn-md px-4 liquid-red-btn inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              <span>{t('festivalComp.deleteBtn')}</span>
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            aria-busy={saving}
            className={`btn-md flex-1 liquid-neon-btn px-4 py-3 flex items-center justify-center disabled:opacity-60 ${
              saving ? 'btn-loading-active' : ''
            }`}
          >
            <ActionLoadingContent
              loading={saving}
              loadingText={t('common.saving')}
            >
              {t('festivalComp.saveBtn')}
            </ActionLoadingContent>
          </button>
        </div>
      </form>
    </BottomSheet>
  );
};
