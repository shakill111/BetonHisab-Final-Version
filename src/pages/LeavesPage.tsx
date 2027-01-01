import React, { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  Edit3,
  FileText,
  Layers,
  Link2,
  Plus,
  Scale,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ActionLoadingContent } from '../components/ActionLoadingContent';
import { BottomSheet } from '../components/BottomSheet';
import { FestivalCompensationSheet } from '../components/FestivalCompensationSheet';
import {
  FilledCheckBadge,
  hasFilledValue,
  NO_SPINNER_INPUT_CLASS,
} from '../components/FilledCheckBadge';
import { InfoHintButton } from '../components/InfoHintButton';
import { ModernSelect } from '../components/ModernSelect';
import { useApp } from '../context/AppContext';
import type {
  EstablishmentType,
  HolidayEvent,
  HolidayEventStatus,
  HolidayEventType,
  LeaveAccrualMethod,
  LeaveBalanceAdjustmentType,
  LeaveCategoryRule,
  LeaveDayPortion,
  LeaveRequest,
  LeaveStatus,
  LeaveType,
} from '../types/rmg';
import {
  countInclusiveDays,
  formatCurrencyBDT,
  formatDateLocalized,
  formatNumberLocalized,
  getTodayIsoDate,
  toBengaliDigits,
} from '../utils/dateHelpers';
import { evaluateFestivalHolidayDutyMonth } from '../utils/festivalHolidayEngine';
import { buildAlternativeHolidayLinks } from '../utils/fridayDutyEngine';
import {
  buildEarnedLeaveWorkedDateWeights,
  calculateAuthoritativeEarnedLeave,
  computeAllLeaveBalances,
  evaluateMaternityEligibility,
  getEligibleWorkedDatesForEarnedLeave,
  findAmbiguousOffDayAttendanceDates,
  getDefaultAccrualDivisorForEstablishment,
  getDefaultEarnedLeaveCapForEstablishment,
  getHolidayEventTypeBadgeColor,
  getLeaveRecordDayCount,
  getLeaveRecordYear,
  getStatutoryMinimumForLeaveType,
  getTodayYearSafe,
  planYearTransitionCarryForward,
  reconcileEarnedLeaveWorkedSources,
  resolveEffectiveLeaveRules,
  validateHolidayEvent,
  validateLeaveApplication,
} from '../utils/leaveHolidayEngine';
import { getLeaveCategoryTheme } from '../utils/leaveTheme';
import { scopeRecordsByOwner, scopeRulesAllowingSystemPresets } from '../utils/salaryCore';

type ActiveTab = 'leaves' | 'holidays' | 'rules';

const ALL_LEAVE_STATUSES: LeaveStatus[] = [
  'draft',
  'pending',
  'approved',
  'taken',
  'partially_taken',
  'rejected',
  'cancelled',
];

const HOLIDAY_EVENT_TYPES: HolidayEventType[] = [
  'government_holiday',
  'festival_holiday',
  'factory_declared_holiday',
  'weekly_off_override',
  'compensatory_weekly_holiday',
  'alternative_holiday',
];

const ESTABLISHMENT_TYPES: EstablishmentType[] = [
  'factory',
  'commercial_industrial',
  'shop',
  'road_transport',
  'tea_plantation',
  'newspaper',
  'custom',
];

const ADJUSTMENT_TYPES: LeaveBalanceAdjustmentType[] = [
  'opening_balance',
  'carry_forward',
  'manual_adjustment',
  'refused_leave_adjustment',
  'encashment',
];

const ACCRUAL_METHODS: LeaveAccrualMethod[] = [
  'fixed_annual',
  'per_workday',
  'per_service_period',
  'manual',
  'company_defined',
];

function getStatusPillClass(status: LeaveStatus): string {
  switch (status) {
    case 'approved':
    case 'taken':
      return 'app-btn-selected';
    case 'partially_taken':
      return 'border-[#0EA5E9]/55 bg-[#0EA5E9]/15 text-[#0369A1] dark:text-[#7DD3FC]';
    case 'pending':
      return 'border-[#FF8A24]/60 bg-[#FF8A24]/15 text-[#C85A00] dark:text-[#FF8A24]';
    case 'rejected':
      return 'border-[#FF4545]/60 bg-[#FF4545]/14 text-[#FF4545]';
    case 'cancelled':
      return 'border-[var(--border-strong)] bg-[var(--bg-surface-2)] text-[var(--text-muted)] line-through';
    case 'draft':
    default:
      return 'border-[var(--border-strong)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)]';
  }
}

function getStatusFilterButtonClass(
  status: 'all' | LeaveStatus,
  isActive: boolean
): string {
  if (!isActive) {
    return 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]';
  }
  switch (status) {
    case 'all':
      return 'app-btn-selected';
    case 'draft':
      return 'border-[#475569] bg-[#475569] text-white dark:border-[#94A3B8] dark:bg-[#64748B] dark:text-white shadow-sm';
    case 'pending':
      return 'border-[#EA580C] bg-[#F97316] text-white shadow-sm';
    case 'approved':
      return 'border-[#059669] bg-[#10B981] text-white shadow-sm';
    case 'taken':
      return 'border-[#0D9488] bg-[#14B8A6] text-white shadow-sm';
    case 'partially_taken':
      return 'border-[#0284C7] bg-[#0EA5E9] text-white shadow-sm';
    case 'rejected':
      return 'border-[#DC2626] bg-[#EF4444] text-white shadow-sm';
    case 'cancelled':
      return 'border-[#7C3AED] bg-[#8B5CF6] text-white shadow-sm';
  }
}

export const LeavesPage: React.FC = () => {
  const { t } = useTranslation();
  const {
    user,
    language,
    profile,
    attendance,
    overtime,
    leaves,
    holidayEvents,
    festivalCompensationInputsByDate,
    festivalCompensationLoadStatus,
    festivalCompensationLoadErrorKind,
    retryLoadFestivalCompensationInputs,
    leaveRules,
    leaveAdjustments,
    leavePolicy,
    paySlips,
    workplaceSettingsVersions,
    submitLeaveRequest,
    updateLeaveRecord,
    cancelLeaveRequest,
    deleteLeaveRecord,
    updateLeaveStatus,
    upsertHolidayEvent,
    deleteHolidayEvent,
    saveLeaveRule,
    deleteLeaveRule,
    addLeaveAdjustment,
    deleteLeaveAdjustment,
    updateLeavePolicy,
  } = useApp();

  const todayIso = getTodayIsoDate();
  const currentYear = getTodayYearSafe();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [activeTab, setActiveTab] = useState<ActiveTab>('leaves');
  const [statusFilter, setStatusFilter] = useState<'all' | LeaveStatus>('all');
  const [busy, setBusy] = useState(false);
  const [compSheetOpen, setCompSheetOpen] = useState(false);
  const [compSheetDate, setCompSheetDate] = useState<string | undefined>(undefined);

  const yearFestivalCompensationRecords = useMemo(() => {
    const uid = user?.id ?? profile.id ?? '';
    const allRecords = [];
    for (let m = 1; m <= 12; m++) {
      const ym = `${selectedYear}-${String(m).padStart(2, '0')}`;
      const evalRes = evaluateFestivalHolidayDutyMonth({
        userId: uid,
        monthYear: ym,
        attendance,
        overtime,
        holidayEvents,
        paySlips,
        precedingMonthInputsByDate: festivalCompensationInputsByDate,
        todayIso,
      });
      allRecords.push(...evalRes.records);
    }
    return allRecords.sort((a, b) => b.date.localeCompare(a.date));
  }, [
    attendance,
    festivalCompensationInputsByDate,
    holidayEvents,
    overtime,
    paySlips,
    profile.id,
    selectedYear,
    todayIso,
    user?.id,
  ]);

  // Leave form sheet state
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingLeave, setEditingLeave] = useState<LeaveRequest | null>(null);
  const [leaveType, setLeaveType] = useState<LeaveType>('casual');
  const [customCategoryId, setCustomCategoryId] = useState<string | null>(null);
  const [startDate, setStartDate] = useState(todayIso);
  const [endDate, setEndDate] = useState(todayIso);
  const [dayPortion, setDayPortion] = useState<LeaveDayPortion>('full_day');
  const [leaveStatus, setLeaveStatus] = useState<LeaveStatus>('pending');
  const [supportingDocRef, setSupportingDocRef] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [warningNotice, setWarningNotice] = useState('');

  // Holiday form sheet state
  const [holidaySheetOpen, setHolidaySheetOpen] = useState(false);
  const [editingHoliday, setEditingHoliday] = useState<HolidayEvent | null>(null);
  const [holidayDate, setHolidayDate] = useState(todayIso);
  const [holidayNameEn, setHolidayNameEn] = useState('');
  const [holidayNameBn, setHolidayNameBn] = useState('');
  const [holidayType, setHolidayType] = useState<HolidayEventType>('government_holiday');
  const [holidayIsPaid, setHolidayIsPaid] = useState(true);
  const [holidaySourceRef, setHolidaySourceRef] = useState('');
  const [holidayNote, setHolidayNote] = useState('');
  const [holidayLinkedDate, setHolidayLinkedDate] = useState('');
  const [holidayStatus, setHolidayStatus] = useState<HolidayEventStatus>('active');
  const [holidayError, setHolidayError] = useState('');

  // Adjustment sheet state
  const [adjSheetOpen, setAdjSheetOpen] = useState(false);
  const [adjLeaveType, setAdjLeaveType] = useState<LeaveType>('annual');
  const [adjCustomCatId, setAdjCustomCatId] = useState<string | null>(null);
  const [adjType, setAdjType] = useState<LeaveBalanceAdjustmentType>('opening_balance');
  const [adjDays, setAdjDays] = useState('0');
  const [adjReason, setAdjReason] = useState('');
  const [adjEffectiveDate, setAdjEffectiveDate] = useState(todayIso);
  const [adjError, setAdjError] = useState('');

  // Rule editor sheet state
  const [ruleSheetOpen, setRuleSheetOpen] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [ruleLeaveType, setRuleLeaveType] = useState<LeaveType>('custom');
  const [ruleLabelEn, setRuleLabelEn] = useState('');
  const [ruleLabelBn, setRuleLabelBn] = useState('');
  const [ruleIsPaid, setRuleIsPaid] = useState(true);
  const [ruleEntitlement, setRuleEntitlement] = useState('5');
  const [ruleAccrualMethod, setRuleAccrualMethod] = useState<LeaveAccrualMethod>('fixed_annual');
  const [ruleAccrualRate, setRuleAccrualRate] = useState('5');
  const [ruleMinMonths, setRuleMinMonths] = useState('0');
  const [ruleCarryForward, setRuleCarryForward] = useState(false);
  const [ruleMaxAccum, setRuleMaxAccum] = useState('10');
  const [ruleEncashable, setRuleEncashable] = useState(false);
  const [ruleMedicalDoc, setRuleMedicalDoc] = useState(false);
  const [rulePartialDay, setRulePartialDay] = useState(true);
  const [ruleEffectiveFrom, setRuleEffectiveFrom] = useState(`${selectedYear}-01-01`);
  const [ruleActive, setRuleActive] = useState(true);
  const [ruleError, setRuleError] = useState('');

  // Policy draft state
  const [policyEst, setPolicyEst] = useState<EstablishmentType>(leavePolicy.establishment_type);
  const [policyWeeklyOff, setPolicyWeeklyOff] = useState<number>(leavePolicy.weekly_off_day);
  const [policyDivisor, setPolicyDivisor] = useState<string>(String(leavePolicy.earned_leave_divisor));
  const [policyCap, setPolicyCap] = useState<string>(String(leavePolicy.earned_leave_max_cap));
  const [policyMaternityDays, setPolicyMaternityDays] = useState<string>(
    String(leavePolicy.maternity_entitlement_days)
  );
  const [policyFestivalDays, setPolicyFestivalDays] = useState<string>(
    String(leavePolicy.festival_holiday_entitlement_days)
  );
  const [policyReservePending, setPolicyReservePending] = useState<boolean>(
    leavePolicy.reserve_pending_balance
  );
  const [policyAllowOverlap, setPolicyAllowOverlap] = useState<boolean>(
    leavePolicy.allow_intentional_overlap
  );

  const activeUserId = user?.id ?? profile.id;

  const scopedAttendance = useMemo(
    () => scopeRecordsByOwner(attendance, activeUserId),
    [attendance, activeUserId]
  );
  const scopedOvertime = useMemo(
    () => scopeRecordsByOwner(overtime, activeUserId),
    [overtime, activeUserId]
  );
  const scopedLeaves = useMemo(
    () => scopeRecordsByOwner(leaves, activeUserId),
    [leaves, activeUserId]
  );
  const scopedHolidayEvents = useMemo(
    () => scopeRecordsByOwner(holidayEvents, activeUserId),
    [holidayEvents, activeUserId]
  );
  const scopedLeaveAdjustments = useMemo(
    () => scopeRecordsByOwner(leaveAdjustments, activeUserId),
    [leaveAdjustments, activeUserId]
  );
  const scopedLeaveRules = useMemo(
    () => scopeRulesAllowingSystemPresets(leaveRules, activeUserId),
    [leaveRules, activeUserId]
  );
  const scopedPaySlips = useMemo(
    () => scopeRecordsByOwner(paySlips, activeUserId),
    [paySlips, activeUserId]
  );

  const effectiveRules = useMemo(
    () =>
      resolveEffectiveLeaveRules({
        year: selectedYear,
        policy: leavePolicy,
        customRules: scopedLeaveRules,
      }),
    [selectedYear, leavePolicy, scopedLeaveRules]
  );

  const asOfDateForYear = useMemo(
    () => (selectedYear === currentYear ? todayIso : `${selectedYear}-12-31`),
    [currentYear, selectedYear, todayIso]
  );

  const balances = useMemo(
    () =>
      computeAllLeaveBalances({
        rules: effectiveRules,
        leaveRules: scopedLeaveRules,
        year: selectedYear,
        leaves: scopedLeaves,
        adjustments: scopedLeaveAdjustments,
        attendance: scopedAttendance,
        overtime: scopedOvertime,
        holidayEvents: scopedHolidayEvents,
        policy: leavePolicy,
        joinDate: profile.join_date,
        asOfDate: asOfDateForYear,
        todayIso,
        dateOfBirth: profile.date_of_birth,
        paySlips: scopedPaySlips,
        userId: activeUserId,
        workplaceSettingsVersions,
      }),
    [
      effectiveRules,
      scopedLeaveRules,
      selectedYear,
      scopedLeaves,
      scopedLeaveAdjustments,
      scopedAttendance,
      scopedOvertime,
      scopedHolidayEvents,
      scopedPaySlips,
      activeUserId,
      leavePolicy,
      profile.join_date,
      profile.date_of_birth,
      asOfDateForYear,
      todayIso,
      workplaceSettingsVersions,
    ]
  );

  const eligibleWorkedDates = useMemo(
    () =>
      getEligibleWorkedDatesForEarnedLeave({
        attendance: scopedAttendance,
        overtime: scopedOvertime,
        leaves: scopedLeaves,
        leaveRules: scopedLeaveRules,
        userId: activeUserId,
        holidayEvents: scopedHolidayEvents,
        joinDate: profile.join_date,
        asOfDate: asOfDateForYear,
        weeklyOffDay: leavePolicy.weekly_off_day,
        workplaceSettingsVersions,
      }),
    [scopedAttendance, scopedOvertime, scopedLeaves, scopedLeaveRules, activeUserId, scopedHolidayEvents, profile.join_date, asOfDateForYear, leavePolicy.weekly_off_day, workplaceSettingsVersions]
  );
  const elWorkedDateWeights = useMemo(
    () =>
      buildEarnedLeaveWorkedDateWeights({
        leaves: scopedLeaves,
        leaveRules: scopedLeaveRules,
        userId: activeUserId,
        joinDate: profile.join_date,
        asOfDate: asOfDateForYear,
      }),
    [scopedLeaves, scopedLeaveRules, activeUserId, profile.join_date, asOfDateForYear]
  );
  const elSourceRecon = useMemo(
    () =>
      reconcileEarnedLeaveWorkedSources({
        eligibleWorkedDates,
        attendance: scopedAttendance,
        paySlips: scopedPaySlips,
        joinDate: profile.join_date,
        asOfDate: asOfDateForYear,
        userId: activeUserId,
      }),
    [eligibleWorkedDates, scopedAttendance, scopedPaySlips, profile.join_date, asOfDateForYear, activeUserId]
  );
  const weightedAttendanceWorkedDays = useMemo(() => {
    const uniqueDates = new Set(eligibleWorkedDates);
    let totalHalves = 0;
    for (const d of uniqueDates) {
      const w = elWorkedDateWeights.get(d) ?? 1;
      totalHalves += Math.round(w * 2);
    }
    return totalHalves / 2;
  }, [eligibleWorkedDates, elWorkedDateWeights]);
  const eligibleWorkedDays = weightedAttendanceWorkedDays + elSourceRecon.payslipAggregateWorkedDays;

  const ambiguousOffDayDates = useMemo(
    () =>
      findAmbiguousOffDayAttendanceDates({
        attendance: scopedAttendance,
        holidayEvents: scopedHolidayEvents,
        weeklyOffDay: leavePolicy.weekly_off_day,
        workplaceSettingsVersions,
      }),
    [scopedAttendance, scopedHolidayEvents, leavePolicy.weekly_off_day, workplaceSettingsVersions]
  );

  const annualRule = useMemo(
    () => effectiveRules.find((r) => r.leave_type === 'annual') ?? null,
    [effectiveRules]
  );

  const annualBalance = useMemo(
    () => balances.find((b) => b.leave_type === 'annual') ?? null,
    [balances]
  );

  const authoritativeEl = useMemo(() => {
    const annualAdjs = scopedLeaveAdjustments.filter(
      (a) => a.leave_year === selectedYear && a.leave_type === 'annual'
    );
    const isExplicitCompanyRule = Boolean(
      annualRule &&
        annualRule.source_type === 'company_policy' &&
        annualRule.id !== 'rule-annual-2006' &&
        annualRule.accrual_rate > 0
    );
    const hasAggregateOnly =
      !elSourceRecon.hasDuplicateMonthConflict &&
      !elSourceRecon.hasUnresolvedOverlap &&
      elSourceRecon.payslipAggregateWorkedDays > 0;
    return calculateAuthoritativeEarnedLeave({
      joinDate: profile.join_date,
      asOfDate: asOfDateForYear,
      dateOfBirth: profile.date_of_birth,
      establishmentType: leavePolicy.establishment_type,
      eligibleWorkedDays,
      workedDates:
        hasAggregateOnly ||
        elSourceRecon.hasUnresolvedOverlap ||
        elSourceRecon.hasDuplicateMonthConflict
          ? undefined
          : eligibleWorkedDates,
      workedDateWeights:
        hasAggregateOnly ||
        elSourceRecon.hasUnresolvedOverlap ||
        elSourceRecon.hasDuplicateMonthConflict
          ? undefined
          : elWorkedDateWeights,
      explicitOverride: isExplicitCompanyRule
        ? {
            divisor: annualRule!.accrual_rate,
            normalCapDays:
              annualRule!.max_accumulation > 0 ? annualRule!.max_accumulation : null,
            sourceLabel:
              (language === 'bn' ? annualRule!.label_bn : annualRule!.label_en) ||
              'Company policy override',
            provenance: 'company_policy',
          }
        : null,
      minServiceMonths: annualRule?.min_service_months ?? 12,
      openingBalance: annualBalance?.opening_balance ?? 0,
      carryForwardDays: annualBalance?.carry_forward ?? 0,
      manualAdjustments: annualAdjs
        .filter((a) => a.adjustment_type === 'manual_adjustment')
        .reduce((s, a) => s + a.days, 0),
      refusedLeaveAdjustments: annualAdjs
        .filter((a) => a.adjustment_type === 'refused_leave_adjustment')
        .reduce((s, a) => s + Math.max(0, a.days), 0),
      usedDays: (annualBalance?.used_leave ?? 0) + (annualBalance?.pending_reserved ?? 0),
      encashedDays: annualBalance?.encashment ?? 0,
      encashmentEligible: annualRule?.encashment_eligible ?? true,
      hasUnresolvedOverlap: elSourceRecon.hasUnresolvedOverlap,
      hasDuplicateMonthConflict: elSourceRecon.hasDuplicateMonthConflict,
      extraWarnings: elSourceRecon.warnings,
    });
  }, [
    scopedLeaveAdjustments,
    selectedYear,
    profile.join_date,
    profile.date_of_birth,
    leavePolicy.establishment_type,
    asOfDateForYear,
    eligibleWorkedDays,
    eligibleWorkedDates,
    elWorkedDateWeights,
    elSourceRecon,
    annualRule,
    annualBalance,
    language,
  ]);

  const maternityCheck = useMemo(
    () =>
      evaluateMaternityEligibility({
        joinDate: profile.join_date,
        referenceDate: startDate || todayIso,
        gender: profile.gender,
        minServiceMonths: 6,
      }),
    [profile.join_date, profile.gender, startDate, todayIso]
  );

  const altHolidayLinks = useMemo(
    () => buildAlternativeHolidayLinks(scopedAttendance, todayIso),
    [scopedAttendance, todayIso]
  );

  const yearLeaves = useMemo(() => {
    const yrStart = `${selectedYear}-01-01`;
    const yrEnd = `${selectedYear}-12-31`;
    return scopedLeaves
      .filter(
        (lv) =>
          getLeaveRecordYear(lv) === selectedYear ||
          (lv.start_date <= yrEnd && lv.end_date >= yrStart)
      )
      .filter((lv) => statusFilter === 'all' || lv.status === statusFilter);
  }, [scopedLeaves, selectedYear, statusFilter]);

  const yearHolidays = useMemo(
    () =>
      scopedHolidayEvents
        .filter((h) => h.effective_year === selectedYear || h.date.startsWith(String(selectedYear)))
        .sort((a, b) => a.date.localeCompare(b.date)),
    [scopedHolidayEvents, selectedYear]
  );

  const yearAdjustments = useMemo(
    () => scopedLeaveAdjustments.filter((a) => a.leave_year === selectedYear),
    [scopedLeaveAdjustments, selectedYear]
  );

  const yearTransitionPlan = useMemo(
    () =>
      planYearTransitionCarryForward({
        fromYear: selectedYear,
        rules: effectiveRules,
        fromYearSnapshots: balances,
        existingAdjustments: scopedLeaveAdjustments,
        userId: activeUserId,
      }),
    [selectedYear, effectiveRules, balances, scopedLeaveAdjustments, activeUserId]
  );

  const yearOptions = useMemo(() => {
    const years = new Set<number>([currentYear - 1, currentYear, currentYear + 1]);
    for (const lv of scopedLeaves) {
      years.add(getLeaveRecordYear(lv));
      if (lv.end_date && /^\d{4}-/.test(lv.end_date)) {
        const endYr = Number(lv.end_date.slice(0, 4));
        if (Number.isInteger(endYr) && endYr >= 2000 && endYr <= 2100) years.add(endYr);
      }
    }
    for (const h of scopedHolidayEvents) years.add(h.effective_year);
    return Array.from(years).sort((a, b) => b - a);
  }, [currentYear, scopedLeaves, scopedHolidayEvents]);

  const getRuleLabel = (rule: { leave_type: LeaveType; label_en: string; label_bn: string }) =>
    language === 'bn' ? rule.label_bn || rule.label_en : rule.label_en || rule.label_bn;

  const getLeaveDisplayName = (lv: Pick<LeaveRequest, 'leave_type' | 'custom_category_id'>) => {
    const found =
      lv.leave_type === 'custom' && lv.custom_category_id
        ? effectiveRules.find((r) => r.id === lv.custom_category_id)
        : effectiveRules.find((r) => r.leave_type === lv.leave_type);
    if (found) return getRuleLabel(found);
    return t(`leaves.${lv.leave_type}`);
  };

  const weekdayName = (day: number) => t(`leaves.weekday_${day}`);

  const openNewLeaveSheet = () => {
    setEditingLeave(null);
    setLeaveType('casual');
    setCustomCategoryId(null);
    setStartDate(todayIso);
    setEndDate(todayIso);
    setDayPortion('full_day');
    setLeaveStatus('pending');
    setSupportingDocRef('');
    setReason('');
    setError('');
    setWarningNotice('');
    setSheetOpen(true);
  };

  const openEditLeaveSheet = (lv: LeaveRequest) => {
    setEditingLeave(lv);
    setLeaveType(lv.leave_type);
    setCustomCategoryId(lv.custom_category_id ?? null);
    setStartDate(lv.start_date);
    setEndDate(lv.end_date);
    setDayPortion(lv.day_portion ?? 'full_day');
    setLeaveStatus(lv.status);
    setSupportingDocRef(lv.supporting_doc_ref ?? '');
    setReason(lv.reason);
    setError('');
    setWarningNotice('');
    setSheetOpen(true);
  };

  const handleApplyOrUpdateLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setWarningNotice('');

    const validation = validateLeaveApplication({
      editingId: editingLeave?.id ?? null,
      leaveType,
      customCategoryId,
      startDate,
      endDate,
      dayPortion,
      status: leaveStatus,
      reason,
      rules: effectiveRules,
      balances,
      existingLeaves: scopedLeaves,
      attendance: scopedAttendance,
      allowIntentionalOverlap: leavePolicy.allow_intentional_overlap,
    });

    if (!validation.valid) {
      setError(t(`leaves.err_${validation.errors[0]}`));
      return;
    }
    if (validation.warnings.length > 0) {
      setWarningNotice(validation.warnings.map((w) => t(`leaves.warn_${w}`)).join(' · '));
    }

    setBusy(true);
    try {
      if (editingLeave) {
        await updateLeaveRecord(editingLeave.id, {
          leaveType,
          customCategoryId,
          startDate,
          endDate,
          dayPortion,
          status: leaveStatus,
          supportingDocRef,
          reason,
        });
        toast.success(t('leaves.updatedToast'));
      } else {
        await submitLeaveRequest({
          leaveType,
          customCategoryId,
          startDate,
          endDate,
          dayPortion,
          status: leaveStatus,
          supportingDocRef,
          reason,
          leaveYear: getLeaveRecordYear({ start_date: startDate }),
        });
        toast.success(t('leaves.submittedToast'));
      }
      setSheetOpen(false);
      setEditingLeave(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('leaves.saveFailedToast');
      setError(msg);
      toast.error(t('leaves.saveFailedToast'));
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (lv: LeaveRequest, nextStatus: LeaveStatus) => {
    if (lv.status === nextStatus) return;
    setBusy(true);
    try {
      await updateLeaveStatus(lv.id, nextStatus);
      toast.success(t('leaves.statusUpdatedToast'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('leaves.saveFailedToast'));
    } finally {
      setBusy(false);
    }
  };

  const handleSoftCancel = async (lv: LeaveRequest) => {
    setBusy(true);
    try {
      await cancelLeaveRequest(lv.id);
      toast.success(t('leaves.cancelledToast'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('leaves.saveFailedToast'));
    } finally {
      setBusy(false);
    }
  };

  const handleHardDeleteLeave = async (lv: LeaveRequest) => {
    setBusy(true);
    try {
      await deleteLeaveRecord(lv.id);
      toast.success(t('leaves.deletedToast'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('leaves.saveFailedToast'));
    } finally {
      setBusy(false);
    }
  };

  const openNewHolidaySheet = () => {
    setEditingHoliday(null);
    setHolidayDate(todayIso);
    setHolidayNameEn('');
    setHolidayNameBn('');
    setHolidayType('government_holiday');
    setHolidayIsPaid(true);
    setHolidaySourceRef('');
    setHolidayNote('');
    setHolidayLinkedDate('');
    setHolidayStatus('active');
    setHolidayError('');
    setHolidaySheetOpen(true);
  };

  const openEditHolidaySheet = (h: HolidayEvent) => {
    setEditingHoliday(h);
    setHolidayDate(h.date);
    setHolidayNameEn(h.name_en);
    setHolidayNameBn(h.name_bn);
    setHolidayType(h.event_type);
    setHolidayIsPaid(h.is_paid);
    setHolidaySourceRef(h.source_ref ?? '');
    setHolidayNote(h.note ?? '');
    setHolidayLinkedDate(h.linked_duty_date ?? '');
    setHolidayStatus(h.status);
    setHolidayError('');
    setHolidaySheetOpen(true);
  };

  const handleSaveHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    setHolidayError('');
    const eventYear = Number(holidayDate.slice(0, 4)) || selectedYear;
    const candidate = {
      date: holidayDate,
      name_en: holidayNameEn.trim(),
      name_bn: holidayNameBn.trim(),
      event_type: holidayType,
      is_paid: holidayIsPaid,
      source_ref: holidaySourceRef.trim(),
      effective_year: eventYear,
      note: holidayNote.trim(),
      linked_duty_date:
        holidayType === 'compensatory_weekly_holiday' && holidayLinkedDate
          ? holidayLinkedDate
          : null,
      status: holidayStatus,
    };
    const check = validateHolidayEvent({
      editingId: editingHoliday?.id ?? null,
      event: candidate,
      existingEvents: scopedHolidayEvents,
    });
    if (!check.valid) {
      setHolidayError(t(`leaves.holidayErr_${check.error}`));
      return;
    }

    setBusy(true);
    try {
      await upsertHolidayEvent({
        ...candidate,
        ...(editingHoliday ? { id: editingHoliday.id } : {}),
      });
      toast.success(t('leaves.holidaySavedToast'));
      setHolidaySheetOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('leaves.saveFailedToast');
      setHolidayError(msg);
      toast.error(t('leaves.saveFailedToast'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteHoliday = async (eventId: string) => {
    setBusy(true);
    try {
      await deleteHolidayEvent(eventId);
      toast.success(t('leaves.holidayDeletedToast'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('leaves.saveFailedToast'));
    } finally {
      setBusy(false);
    }
  };

  const handleSavePolicy = async () => {
    setBusy(true);
    try {
      await updateLeavePolicy({
        establishment_type: policyEst,
        weekly_off_day: policyWeeklyOff,
        earned_leave_divisor: Math.max(1, Number(policyDivisor) || 18),
        earned_leave_max_cap: Math.max(1, Number(policyCap) || 40),
        maternity_entitlement_days: Math.max(1, Number(policyMaternityDays) || 120),
        festival_holiday_entitlement_days: Math.max(0, Number(policyFestivalDays) || 13),
        reserve_pending_balance: policyReservePending,
        allow_intentional_overlap: policyAllowOverlap,
      });
      toast.success(t('leaves.policySavedToast'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('leaves.saveFailedToast'));
    } finally {
      setBusy(false);
    }
  };

  const handleAddAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdjError('');
    const daysNum = Number(adjDays);
    if (!Number.isFinite(daysNum) || daysNum === 0) {
      setAdjError(t('leaves.adjDaysInvalid'));
      return;
    }
    if (!adjReason.trim()) {
      setAdjError(t('leaves.reasonRequired'));
      return;
    }
    if (adjType === 'carry_forward') {
      const duplicateCf = scopedLeaveAdjustments.some(
        (a) =>
          a.leave_year === selectedYear &&
          a.adjustment_type === 'carry_forward' &&
          a.leave_type === adjLeaveType &&
          (adjLeaveType !== 'custom' || (a.custom_category_id ?? null) === (adjCustomCatId ?? null))
      );
      if (duplicateCf) {
        setAdjError(
          t('leaves.yearTransitionDuplicateWarn', {
            year: language === 'bn' ? toBengaliDigits(String(selectedYear)) : String(selectedYear),
          })
        );
        return;
      }
    }
    setBusy(true);
    try {
      await addLeaveAdjustment({
        leave_type: adjLeaveType,
        custom_category_id: adjLeaveType === 'custom' ? adjCustomCatId : null,
        leave_year: selectedYear,
        adjustment_type: adjType,
        days: Math.round(daysNum * 100) / 100,
        reason: adjReason.trim(),
        effective_date: adjEffectiveDate,
      });
      toast.success(t('leaves.adjSavedToast'));
      setAdjReason('');
      setAdjDays('0');
      setAdjSheetOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('leaves.saveFailedToast');
      setAdjError(msg);
      toast.error(t('leaves.saveFailedToast'));
    } finally {
      setBusy(false);
    }
  };

  const openNewCustomRuleSheet = () => {
    setEditingRuleId(null);
    setRuleLeaveType('custom');
    setRuleLabelEn('');
    setRuleLabelBn('');
    setRuleIsPaid(true);
    setRuleEntitlement('5');
    setRuleAccrualMethod('fixed_annual');
    setRuleAccrualRate('5');
    setRuleMinMonths('0');
    setRuleCarryForward(false);
    setRuleMaxAccum('10');
    setRuleEncashable(false);
    setRuleMedicalDoc(false);
    setRulePartialDay(true);
    setRuleEffectiveFrom(`${selectedYear}-01-01`);
    setRuleActive(true);
    setRuleError('');
    setRuleSheetOpen(true);
  };

  const openEditRuleSheet = (r: LeaveCategoryRule) => {
    setEditingRuleId(r.id);
    setRuleLeaveType(r.leave_type);
    setRuleLabelEn(r.label_en);
    setRuleLabelBn(r.label_bn);
    setRuleIsPaid(r.is_paid);
    setRuleEntitlement(String(r.annual_entitlement));
    setRuleAccrualMethod(r.accrual_method);
    setRuleAccrualRate(String(r.accrual_rate));
    setRuleMinMonths(String(r.min_service_months));
    setRuleCarryForward(r.carry_forward_allowed);
    setRuleMaxAccum(String(r.max_accumulation));
    setRuleEncashable(r.encashment_eligible);
    setRuleMedicalDoc(r.requires_medical_doc);
    setRulePartialDay(r.partial_day_allowed);
    setRuleEffectiveFrom(r.effective_from);
    setRuleActive(r.is_active);
    setRuleError('');
    setRuleSheetOpen(true);
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setRuleError('');
    if (!ruleLabelEn.trim() && !ruleLabelBn.trim()) {
      setRuleError(t('leaves.ruleNameRequired'));
      return;
    }
    const id = editingRuleId ?? `custom-${Date.now()}`;
    const existing = scopedLeaveRules.find((r) => r.id === id);
    const statutoryRef = effectiveRules.find((r) => r.id === id);
    const isOverridingStatutory = statutoryRef?.source_type === 'statutory';
    const nextEntitlement = Math.max(0, Number(ruleEntitlement) || 0);
    const statutoryMin = getStatutoryMinimumForLeaveType(
      ruleLeaveType,
      ruleEffectiveFrom || `${selectedYear}-01-01`,
      leavePolicy.establishment_type
    );
    const rule: LeaveCategoryRule = {
      id,
      leave_type: ruleLeaveType,
      label_en: ruleLabelEn.trim() || ruleLabelBn.trim(),
      label_bn: ruleLabelBn.trim() || ruleLabelEn.trim(),
      // Never let a user-customized override impersonate a verified statutory rule
      source_type: 'company_policy',
      is_paid: ruleIsPaid,
      annual_entitlement: nextEntitlement,
      accrual_method: ruleAccrualMethod,
      accrual_rate: Math.max(0, Number(ruleAccrualRate) || 0),
      min_service_months: Math.max(0, Number(ruleMinMonths) || 0),
      carry_forward_allowed: ruleCarryForward,
      max_accumulation: Math.max(0, Number(ruleMaxAccum) || 0),
      encashment_eligible: ruleEncashable,
      requires_medical_doc: ruleMedicalDoc,
      partial_day_allowed: rulePartialDay,
      effective_from: ruleEffectiveFrom || `${selectedYear}-01-01`,
      effective_to: null,
      is_active: ruleActive,
      establishment_types: [leavePolicy.establishment_type],
      legal_source: isOverridingStatutory
        ? `Company Policy Override (${statutoryRef?.legal_source ?? 'Statutory'})`
        : existing?.legal_source ?? 'Company Policy',
      legal_section: isOverridingStatutory ? statutoryRef?.legal_section ?? 'N/A' : existing?.legal_section ?? 'N/A',
      verification_status: 'company_policy',
      verification_note_en: isOverridingStatutory
        ? 'Custom company-policy override of statutory default.'
        : existing?.verification_note_en ?? '',
      verification_note_bn: isOverridingStatutory
        ? 'বিধিবদ্ধ নিয়মের ওপর কোম্পানি নীতির কাস্টম পরিবর্তন।'
        : existing?.verification_note_bn ?? '',
    };

    setBusy(true);
    try {
      await saveLeaveRule(rule);
      if (
        ruleAccrualMethod === 'fixed_annual' &&
        statutoryMin !== null &&
        nextEntitlement < statutoryMin
      ) {
        toast(
          t('leaves.belowStatutoryMinWarn', {
            min: formatNumberLocalized(statutoryMin, language),
          }),
          { icon: <AlertTriangle className="h-4 w-4 text-[#F59E0B] shrink-0" aria-hidden="true" /> }
        );
      } else {
        toast.success(t('leaves.ruleSavedToast'));
      }
      setRuleSheetOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('leaves.saveFailedToast');
      setRuleError(msg);
      toast.error(t('leaves.saveFailedToast'));
    } finally {
      setBusy(false);
    }
  };

  const singleDaySelected = startDate && endDate && startDate === endDate;

  const balanceCards = useMemo(() => {
    const primaryOrder: LeaveType[] = [
      'casual',
      'sick',
      'annual',
      'maternity',
      'festival_holiday',
      'compensatory_weekly_holiday',
      'unpaid',
      'custom',
    ];
    return [...effectiveRules]
      .sort((a, b) => primaryOrder.indexOf(a.leave_type) - primaryOrder.indexOf(b.leave_type))
      .map((rule) => ({
        rule,
        snapshot: balances.find((b) => b.rule_id === rule.id),
      }));
  }, [effectiveRules, balances]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 px-1">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)] leading-tight">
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

        <div className="flex items-center gap-2 shrink-0">
          <ModernSelect
            ariaLabel={t('leaves.selectYear')}
            value={String(selectedYear)}
            onChange={(val) => setSelectedYear(Number(val))}
            options={yearOptions.map((yr) => ({
              value: String(yr),
              label: language === 'bn' ? toBengaliDigits(String(yr)) : String(yr),
            }))}
            menuMinWidth={112}
            className="min-w-[100px] min-h-[44px] rounded-card text-sm font-bold tabular-nums"
          />

          {activeTab === 'leaves' && (
            <button
              type="button"
              onClick={openNewLeaveSheet}
              className="btn-md px-4 liquid-neon-btn flex items-center gap-1.5 shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">{t('leaves.requestLeave')}</span>
            </button>
          )}
          {activeTab === 'holidays' && (
            <button
              type="button"
              onClick={openNewHolidaySheet}
              className="btn-md px-4 liquid-neon-btn flex items-center gap-1.5 shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">{t('leaves.addHoliday')}</span>
            </button>
          )}
          {activeTab === 'rules' && (
            <button
              type="button"
              onClick={openNewCustomRuleSheet}
              className="btn-md px-4 liquid-neon-btn flex items-center gap-1.5 shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">{t('leaves.addCustomRule')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Segmented Navigation Tabs */}
      <div
        role="tablist"
        aria-label={t('leaves.title')}
        className="grid grid-cols-3 gap-1 rounded-control bg-[var(--bg-surface-2)] p-1"
      >
        {(
          [
            { id: 'leaves', label: t('leaves.tabLeaves'), icon: FileText },
            { id: 'holidays', label: t('leaves.tabHolidays'), icon: CalendarDays },
            { id: 'rules', label: t('leaves.tabRules'), icon: Scale },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(id)}
              className={`min-h-[46px] sm:min-h-[var(--btn-h-sm)] rounded-[calc(var(--radius-control)-4px)] px-1.5 sm:px-2 py-2 text-[11px] sm:text-[length:var(--btn-text-sm)] font-bold leading-tight text-center flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 transition-[transform,opacity,background-color,color,box-shadow] active:scale-[0.98] ${
                isActive
                  ? 'app-btn-selected'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
              <span className="line-clamp-2 sm:truncate">{label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: LEAVES */}
      {activeTab === 'leaves' && (
        <div className="space-y-4">
          {/* Dynamic Leave Balance Cards (Unified Category Colors matching Home) */}
          <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {balanceCards.map(({ rule, snapshot }) => {
              const isUnpaid = rule.leave_type === 'unpaid' || !rule.is_paid;
              const theme = getLeaveCategoryTheme(rule.leave_type);
              const used = snapshot?.used_leave ?? 0;
              const remaining = snapshot?.remaining_balance ?? 0;
              const encashment = snapshot?.encashment ?? 0;
              const total = isUnpaid ? 0 : Math.max(0, remaining + used + encashment);
              const barPct = isUnpaid
                ? used > 0
                  ? 100
                  : 0
                : total > 0
                  ? Math.min(100, Math.max(0, Math.round((remaining / total) * 100)))
                  : 0;
              const shortCode = t(`dashboard.leaveCode_${rule.leave_type}`);

              return (
                <div
                  key={rule.id}
                  className={`rounded-card p-4 space-y-2.5 transition-[transform,opacity,background-color,color,border-color] ${theme.cardClass}`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[var(--text-primary)] leading-snug truncate">
                        {getRuleLabel(rule)}
                      </p>
                    </div>
                    <InfoHintButton
                      title={`${getRuleLabel(rule)} · ${rule.legal_section}`}
                      body={
                        language === 'bn'
                          ? rule.verification_note_bn || rule.verification_note_en
                          : rule.verification_note_en || rule.verification_note_bn
                      }
                      ariaLabel={getRuleLabel(rule)}
                    />
                  </div>

                  <div className="flex items-baseline justify-between gap-1.5">
                    <div className="flex items-baseline gap-1.5 min-w-0">
                      <p className={`text-2xl font-black tabular-nums leading-none ${theme.cardValueClass}`}>
                        {isUnpaid
                          ? formatNumberLocalized(used, language)
                          : snapshot?.has_unverified_calculation && remaining === 0
                            ? '—'
                            : formatNumberLocalized(remaining, language)}
                      </p>
                      <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                        {isUnpaid ? t('leaves.usedLabel') : t('leaves.daysRemaining')}
                      </span>
                    </div>
                    <span className={`text-[10px] font-bold tracking-tight shrink-0 ${theme.cardCodeClass}`}>
                      {shortCode}
                    </span>
                  </div>

                  <div
                    className={`h-1.5 w-full rounded-full overflow-hidden ${theme.cardBarTrackClass}`}
                    aria-hidden="true"
                  >
                    <motion.div
                      className={`h-full rounded-full ${theme.barClass}`}
                      initial={{ width: 0 }}
                      animate={{ width: `${barPct}%` }}
                      transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-1 text-[10px] font-bold text-[var(--text-muted)] pt-1 border-t border-[var(--border-subtle)] tabular-nums">
                    <div>
                      <span className="block">{t('leaves.usedLabel')}</span>
                      <span className="text-[var(--text-primary)]">
                        {formatNumberLocalized(used, language)}
                      </span>
                    </div>
                    <div>
                      <span className="block">{t('leaves.pending')}</span>
                      <span className="text-[#C85A00] dark:text-[#FF8A24]">
                        {formatNumberLocalized(snapshot?.pending_leave ?? 0, language)}
                        {(snapshot?.pending_reserved ?? 0) > 0 && (
                          <span className="ml-0.5 text-[9px] font-semibold">
                            ({t('leaves.reservedPendingTag')})
                          </span>
                        )}
                      </span>
                    </div>
                    <div>
                      <span className="block">{t('leaves.carryShort')}</span>
                      <span className="text-[var(--text-primary)]">
                        {formatNumberLocalized(snapshot?.carry_forward ?? 0, language)}
                      </span>
                    </div>
                  </div>

                  {((snapshot?.opening_balance ?? 0) !== 0 ||
                    (snapshot?.encashment ?? 0) > 0 ||
                    (snapshot?.expired_leave ?? 0) > 0 ||
                    (snapshot?.accrued_leave ?? 0) > 0) && (
                    <p className="text-[10px] font-semibold text-[var(--text-secondary)] tabular-nums leading-snug">
                      {(snapshot?.opening_balance ?? 0) !== 0 && (
                        <span className="mr-2">
                          {t('leaves.openingShort')}: {formatNumberLocalized(snapshot?.opening_balance ?? 0, language)}
                        </span>
                      )}
                      {(snapshot?.accrued_leave ?? 0) > 0 && (
                        <span className="mr-2">
                          {t('leaves.earnedShort')}: {formatNumberLocalized(snapshot?.accrued_leave ?? 0, language)}
                        </span>
                      )}
                      {(snapshot?.encashment ?? 0) > 0 && (
                        <span className="mr-2">
                          {t('leaves.encashedShort')}: {formatNumberLocalized(snapshot?.encashment ?? 0, language)}
                        </span>
                      )}
                      {(snapshot?.expired_leave ?? 0) > 0 && (
                        <span>
                          {t('leaves.expiredShort')}: {formatNumberLocalized(snapshot?.expired_leave ?? 0, language)}
                        </span>
                      )}
                    </p>
                  )}

                  {(snapshot?.refused_leave_preserved ?? 0) > 0 && (
                    <p className="text-[10px] font-bold text-[#0369A1] dark:text-[#7DD3FC] leading-snug">
                      {t('leaves.refusedPreservedBadge', {
                        days: formatNumberLocalized(snapshot?.refused_leave_preserved ?? 0, language),
                      })}
                    </p>
                  )}

                  {(snapshot?.overlap_conflict_dates?.length ?? 0) > 0 && (
                    <p className="text-[10px] font-semibold text-[#C85A00] dark:text-[#FCD34D] leading-snug">
                      {t('leaves.overlapConflictWarn', {
                        count: formatNumberLocalized(snapshot?.overlap_conflict_dates?.length ?? 0, language),
                      })}
                    </p>
                  )}

                  {(snapshot?.holiday_inside_leave_dates?.length ?? 0) > 0 && (
                    <p className="text-[10px] font-semibold text-[var(--text-secondary)] leading-snug">
                      {t('leaves.holidayInsideLeaveWarn', {
                        count: formatNumberLocalized(snapshot?.holiday_inside_leave_dates?.length ?? 0, language),
                      })}
                    </p>
                  )}

                  {snapshot?.below_statutory_minimum && snapshot.statutory_minimum_days !== undefined && (
                    <p className="text-[10px] font-semibold text-[#C85A00] dark:text-[#FCD34D] leading-snug">
                      {t('leaves.belowStatutoryMinWarn', {
                        min: formatNumberLocalized(snapshot.statutory_minimum_days, language),
                      })}
                    </p>
                  )}

                  <p className="text-[10px] font-semibold text-[var(--text-muted)] truncate">
                    {rule.verification_status === 'unverified'
                      ? t('leaves.verifyBadge_unverified')
                      : rule.verification_status === 'secondary_verified_pending_gazette'
                        ? t('leaves.verifyBadge_secondary')
                        : rule.verification_status === 'verified_gazetted'
                          ? t('leaves.verifyBadge_gazetted')
                          : t('leaves.verifyBadge_company')}
                    {snapshot?.is_future_projection && (
                      <span className="ml-1.5 text-[#0369A1] dark:text-[#7DD3FC]">
                        · {t('leaves.futureProjectionBadge')}
                      </span>
                    )}
                  </p>
                </div>
              );
            })}
          </section>

          {/* Leave History & Status Filter */}
          <section className="rounded-card glossy-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-bold tracking-tight text-[var(--text-primary)]">
                  {t('leaves.recordsTitle')} ({language === 'bn' ? toBengaliDigits(String(selectedYear)) : String(selectedYear)})
                </h2>
                <p className="text-xs font-medium text-[var(--text-muted)] mt-0.5">
                  {t('leaves.statusTrackerHint')}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(['all', ...ALL_LEAVE_STATUSES] as const).map((st) => {
                const isActive = statusFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setStatusFilter(st)}
                    className={`btn-xs rounded-control border px-2.5 transition-[transform,opacity,background-color,color,border-color] active:scale-[0.98] ${getStatusFilterButtonClass(
                      st,
                      isActive
                    )}`}
                  >
                    {st === 'all' ? t('leaves.filterAll') : t(`leaves.status_${st}`)}
                  </button>
                );
              })}
            </div>

            {yearLeaves.length === 0 ? (
              <p className="text-xs font-medium text-[var(--text-muted)] py-4">{t('leaves.emptyHistory')}</p>
            ) : (
              <motion.ul
                initial="hidden"
                animate="visible"
                variants={{ visible: { transition: { staggerChildren: 0.03 } } }}
                className="divide-y divide-[var(--border-subtle)]"
              >
                {yearLeaves.map((lv) => {
                  const dayCount = getLeaveRecordDayCount(lv);
                  const portionLabel =
                    lv.day_portion && lv.day_portion !== 'full_day'
                      ? t(`leaves.portion_${lv.day_portion}`)
                      : null;

                  return (
                    <motion.li
                      key={lv.id}
                      variants={{ hidden: { opacity: 0, y: 6 }, visible: { opacity: 1, y: 0 } }}
                      className="py-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
                            <span
                              className={`inline-flex items-center gap-1 rounded-control border px-2 py-0.5 text-[10px] font-bold ${getStatusPillClass(
                                lv.status
                              )}`}
                            >
                              {(lv.status === 'approved' || lv.status === 'taken') && (
                                <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                              )}
                              {lv.status === 'pending' && <Clock className="w-3 h-3" aria-hidden="true" />}
                              {(lv.status === 'rejected' || lv.status === 'cancelled') && (
                                <XCircle className="w-3 h-3" aria-hidden="true" />
                              )}
                              {t(`leaves.status_${lv.status}`)}
                            </span>
                            <span className="inline-flex items-center gap-1.5 text-[var(--text-primary)] font-bold">
                              <span
                                className={`h-2 w-2 rounded-full shrink-0 ${getLeaveCategoryTheme(lv.leave_type).cardDotClass}`}
                                aria-hidden="true"
                              />
                              <span>{getLeaveDisplayName(lv)}</span>
                            </span>
                            {portionLabel && (
                              <span className="text-[10px] font-bold text-[#0369A1] dark:text-[#7DD3FC]">
                                · {portionLabel}
                              </span>
                            )}
                          </div>

                          <p className="text-sm font-bold text-[var(--text-primary)] tabular-nums">
                            {formatDateLocalized(lv.start_date, language)}
                            {lv.end_date !== lv.start_date
                              ? ` – ${formatDateLocalized(lv.end_date, language)}`
                              : ''}{' '}
                            <span className="text-xs font-semibold text-[var(--text-muted)] tabular-nums">
                              ({formatNumberLocalized(dayCount, language)}d)
                            </span>
                          </p>
                          <p className="text-xs font-medium text-[var(--text-muted)]">{lv.reason}</p>
                          {lv.supporting_doc_ref && (
                            <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
                              {t('leaves.docRefLabel')}: {lv.supporting_doc_ref}
                            </p>
                          )}
                          {lv.status_history && lv.status_history.length > 0 && (
                            <p className="text-[10px] font-medium text-[var(--text-muted)]">
                              {t('leaves.historyCountLabel', {
                                count: formatNumberLocalized(lv.status_history.length, language),
                              })}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => openEditLeaveSheet(lv)}
                            aria-label={t('leaves.editLeave')}
                            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-control text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] active:scale-[0.98]"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          {lv.status !== 'cancelled' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleSoftCancel(lv)}
                              aria-label={t('leaves.softCancelLeave')}
                              title={t('leaves.softCancelLeave')}
                              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-control text-[#C85A00] dark:text-[#FF8A24] hover:bg-[#FF8A24]/12 active:scale-[0.98]"
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleHardDeleteLeave(lv)}
                            aria-label={t('leaves.deleteLeave')}
                            title={t('leaves.deleteLeave')}
                            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-control text-[var(--text-muted)] hover:bg-[#FF4545]/12 hover:text-[#FF4545] active:scale-[0.98]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* 1-tap Status Transitions */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {ALL_LEAVE_STATUSES.map((st) => {
                          const isCurrent = lv.status === st;
                          return (
                            <button
                              key={st}
                              type="button"
                              disabled={busy}
                              onClick={() => handleStatusChange(lv, st)}
                              aria-pressed={isCurrent}
                              className={`btn-xs rounded-control border px-2 py-1 transition-[transform,opacity,background-color,color,border-color] active:scale-[0.98] ${
                                isCurrent
                                  ? getStatusPillClass(st)
                                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              {t(`leaves.status_${st}`)}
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
        </div>
      )}

      {/* TAB 2: HOLIDAYS */}
      {activeTab === 'holidays' && (
        <div className="space-y-4">
          <section className="rounded-card glossy-card p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                  {t('leaves.holidaysTitle')} ({language === 'bn' ? toBengaliDigits(String(selectedYear)) : String(selectedYear)})
                </h2>
                <p className="text-xs font-medium text-[var(--text-muted)] mt-0.5">
                  {t('leaves.holidaysSubtitle')}
                </p>
              </div>
              <InfoHintButton
                title={t('leaves.holidayDistinctionTitle')}
                body={t('leaves.holidayDistinctionBody')}
                ariaLabel={t('leaves.holidayDistinctionTitle')}
              />
            </div>

            {yearHolidays.length === 0 ? (
              <p className="text-xs font-medium text-[var(--text-muted)] py-4">
                {t('leaves.emptyHolidays')}
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)]">
                {yearHolidays.map((h) => (
                  <li key={h.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: getHolidayEventTypeBadgeColor(h.event_type) }}
                          aria-hidden="true"
                        />
                        <span className="text-xs font-bold text-[var(--text-secondary)]">
                          {t(`leaves.holidayType.${h.event_type}`)}
                        </span>
                        <span className="text-[10px] font-bold text-[var(--text-muted)]">
                          · {h.is_paid ? t('leaves.paidLabel') : t('leaves.unpaidLabel')}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-[var(--text-primary)]">
                        {language === 'bn' ? h.name_bn || h.name_en : h.name_en || h.name_bn}
                      </p>
                      <p className="text-xs font-bold text-[var(--text-secondary)] tabular-nums">
                        {formatDateLocalized(h.date, language)}
                      </p>
                      {h.linked_duty_date && (
                        <p className="text-[11px] font-semibold text-[#0E7490] dark:text-[#67E8F9] flex items-center gap-1">
                          <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                          {t('leaves.cwhLinkedFromDate', {
                            date: formatDateLocalized(h.linked_duty_date, language),
                          })}
                        </p>
                      )}
                      {h.note && <p className="text-[11px] text-[var(--text-muted)]">{h.note}</p>}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openEditHolidaySheet(h)}
                        aria-label={t('leaves.editHoliday')}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-control text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)]"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDeleteHoliday(h.id)}
                        aria-label={t('leaves.deleteHoliday')}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-control text-[var(--text-muted)] hover:bg-[#FF4545]/12 hover:text-[#FF4545]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Section 118(3) & 119(1) Festival Duty Compensation Manager */}
          <section className="rounded-card glossy-card p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5">
              <div className="min-w-0">
                <div className="flex items-start gap-1.5">
                  <Scale className="w-4 h-4 mt-0.5 text-[#75E900] dark:text-[#B8FF35] shrink-0" aria-hidden="true" />
                  <h2 className="text-sm font-bold text-[var(--text-primary)] leading-snug">
                    {t('festivalComp.panelTitle')}
                  </h2>
                  <span className="mt-0.5 shrink-0 inline-flex">
                    <InfoHintButton
                      title={t('festivalComp.formulaInfoTitle')}
                      body={t('festivalComp.formulaInfoBody')}
                      ariaLabel={t('festivalComp.formulaInfoTitle')}
                    />
                  </span>
                </div>
                <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">
                  {t('festivalComp.panelSubtitle')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCompSheetDate(yearFestivalCompensationRecords[0]?.date);
                  setCompSheetOpen(true);
                }}
                className="btn-sm px-3 rounded-control bg-[#0C0E12] text-[#B8FF35] border border-[#B8FF35]/40 self-start shrink-0 whitespace-nowrap hover:border-[#B8FF35] active:scale-[0.98] transition-[transform,opacity,background-color,color,border-color]"
              >
                {t('festivalComp.openEditorBtn')}
              </button>
            </div>

            {festivalCompensationLoadStatus === 'migration_pending' && (
              <div
                role="alert"
                className="pt-3 border-t border-[var(--border-subtle)] text-xs font-medium text-[#C85A00] dark:text-[#FF9E44] leading-relaxed"
              >
                {t('festivalComp.migrationPendingNotice')}
              </div>
            )}

            {festivalCompensationLoadStatus === 'load_failed' && (
              <div
                role="alert"
                className="rounded-control bg-[var(--bg-surface-2)] border-l-2 border-[#E5484D] p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5 min-w-0">
                  <p className="font-bold text-[#FF4545]">
                    {t('festivalComp.loadFailedTitle')}
                  </p>
                  <p className="text-[var(--text-secondary)] leading-relaxed">
                    {t(
                      festivalCompensationLoadErrorKind === 'permission_rls'
                        ? 'festivalComp.loadFailedPermission'
                        : festivalCompensationLoadErrorKind === 'auth_expired'
                          ? 'festivalComp.loadFailedAuth'
                          : festivalCompensationLoadErrorKind === 'network'
                            ? 'festivalComp.loadFailedNetwork'
                            : 'festivalComp.loadFailedGeneric'
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void retryLoadFestivalCompensationInputs()}
                  className="btn-xs liquid-red-btn px-3 shrink-0"
                >
                  {t('festivalComp.retryLoadBtn')}
                </button>
              </div>
            )}

            {yearFestivalCompensationRecords.length === 0 ? (
              <p className="text-xs font-medium text-[var(--text-muted)] py-2">
                {t('festivalComp.emptyPanelHint')}
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
                {yearFestivalCompensationRecords.map((rec) => {
                  const isConflict = rec.dutyStatus === 'conflicting_attendance_needs_review';
                  const isQualified = rec.dutyStatus === 'qualified_duty';
                  const isVerifiedStat = rec.compensation.status === 'verified_statutory';
                  const isManual = rec.compensation.status === 'manual_company_confirmed';
                  return (
                    <li
                      key={rec.date}
                      className={`py-3.5 pl-3 space-y-2 border-l-2 ${
                        isConflict
                          ? 'border-l-[#E5484D]'
                          : isVerifiedStat
                            ? 'border-l-[#5EC200] dark:border-l-[#B8FF35]'
                            : 'border-l-transparent pl-0'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[var(--text-primary)] tabular-nums">
                            {formatDateLocalized(rec.date, language)} ·{' '}
                            {language === 'bn'
                              ? rec.festivalEvent.name_bn || rec.festivalEvent.name_en
                              : rec.festivalEvent.name_en || rec.festivalEvent.name_bn}
                          </p>
                          <p className="text-[11px] font-semibold text-[var(--text-muted)] mt-0.5">
                            {t(`festivalComp.dutyStatus.${rec.dutyStatus}`)}
                          </p>
                        </div>
                        <span
                          className={`text-xs font-bold tabular-nums shrink-0 ${
                            isConflict
                              ? 'text-[#FF4545]'
                              : isVerifiedStat || isManual
                                ? 'text-[#3E9600] dark:text-[#B8FF35]'
                                : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {formatCurrencyBDT(rec.compensation.confirmedAmount, language, 2)}
                        </span>
                      </div>

                      {isConflict && (
                        <p className="text-[11px] font-semibold text-[#FF4545] leading-relaxed">
                          {t('festivalComp.attendanceConflictBody')}
                        </p>
                      )}

                      {isQualified && (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1 border-t border-[var(--border-subtle)]">
                          <span className="font-semibold text-[var(--text-secondary)]">
                            {isVerifiedStat
                              ? t('festivalComp.statusVerifiedUserAttested')
                              : isManual
                                ? t('festivalComp.statusManualConfirmed')
                                : t('festivalComp.statusPending')}
                            {' · '}
                            {t(`festivalComp.subStatus.${rec.substituteHoliday.status}`)}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setCompSheetDate(rec.date);
                              setCompSheetOpen(true);
                            }}
                            className="text-[11px] font-bold text-[#3E9600] dark:text-[#B8FF35] hover:underline"
                          >
                            {t('festivalComp.reviewBasisLink')}
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Existing Friday General Duty Alternative Holiday Links (Read-only mirror) */}
          <section className="rounded-card glossy-card p-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Link2 className="w-4 h-4 text-[#A855F7] shrink-0" aria-hidden="true" />
                  {t('leaves.generalDutyAltLinksTitle')}
                </h2>
                <InfoHintButton
                  title={t('leaves.altHolidayLinksInfoTitle')}
                  body={t('leaves.altHolidayLinksInfoBody')}
                  ariaLabel={t('leaves.altHolidayLinksInfoTitle')}
                />
              </div>
              <span className="text-[11px] font-bold text-[var(--text-muted)] tabular-nums">
                {formatNumberLocalized(altHolidayLinks.links.length, language)}
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)]">{t('leaves.generalDutyAltLinksHint')}</p>
            {altHolidayLinks.links.length === 0 ? (
              <p className="text-xs font-medium text-[var(--text-muted)] py-2">
                {t('leaves.emptyAltLinks')}
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)]">
                {altHolidayLinks.links.map((lk) => (
                  <li
                    key={lk.workDate}
                    className="border-l-2 border-l-[#A855F7] pl-3 py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="font-bold text-[var(--text-primary)] tabular-nums">
                      <span>{formatDateLocalized(lk.workDate, language)}</span>
                      <span className="mx-1.5 text-[#A855F7]">→</span>
                      <span>{formatDateLocalized(lk.holidayDate, language)}</span>
                    </div>
                    <span className="text-[10px] font-bold text-[#7E22CE] dark:text-[#D8B4FE]">
                      {lk.status === 'scheduled'
                        ? t('fridayDuty.statusScheduled')
                        : lk.status === 'taken'
                          ? t('fridayDuty.statusTaken')
                          : t('fridayDuty.statusPendingConfirmation')}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: BALANCES & RULES */}
      {activeTab === 'rules' && (
        <div className="space-y-4">
          {/* Authoritative Earned Leave Summary */}
          <section className="rounded-card glossy-card p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                    {t('leaves.elEngineTitle')}
                  </h2>
                  <InfoHintButton
                    title={t('leaves.elEngineInfoTitle')}
                    body={t('leaves.elEngineInfoBody')}
                    ariaLabel={t('leaves.elEngineInfoTitle')}
                  />
                </div>
                <p className="text-xs text-[var(--text-muted)]">{t('leaves.elEngineSubtitle')}</p>
              </div>
              <span
                className={`text-[10px] font-bold ${
                  authoritativeEl.calculationStatus === 'verified_statutory'
                    ? 'text-[#047857] dark:text-[#6EE7B7]'
                    : authoritativeEl.calculationStatus === 'explicit_override'
                      ? 'text-[#0369A1] dark:text-[#7DD3FC]'
                      : 'text-[#C85A00] dark:text-[#FCD34D]'
                }`}
              >
                {authoritativeEl.calculationStatus === 'verified_statutory'
                  ? elSourceRecon.payslipAggregateWorkedDays > 0
                    ? language === 'bn'
                      ? 'যাচাইকৃত (পে-স্লিপ মোটসহ)'
                      : 'Verified (non-segmented)'
                    : language === 'bn'
                      ? 'যাচাইকৃত (ধারা ১১৭)'
                      : 'Verified (Sec. 117)'
                  : authoritativeEl.calculationStatus === 'explicit_override'
                    ? language === 'bn'
                      ? 'কোম্পানি ওভাররাইড'
                      : 'Explicit override'
                    : authoritativeEl.calculationStatus === 'UNVERIFIED_AGE'
                      ? language === 'bn'
                        ? 'অযাচাইকৃত বয়স'
                        : 'Unverified age'
                      : elSourceRecon.hasDuplicateMonthConflict
                        ? language === 'bn'
                          ? 'ডুপ্লিকেট পে-স্লিপ দ্বন্দ্ব'
                          : 'Duplicate conflict'
                        : elSourceRecon.hasUnresolvedOverlap
                          ? language === 'bn'
                            ? 'মিশ্র ওভারল্যাপ অমীমাংসিত'
                            : 'Overlap unresolved'
                          : authoritativeEl.calculationStatus === 'INSUFFICIENT_DATA'
                            ? language === 'bn'
                              ? 'অপর্যাপ্ত তারিখ তথ্য'
                              : 'Insufficient date data'
                            : t('leaves.verifyBadge_unverified')}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums">
              <div className="rounded-card bg-[var(--bg-surface-2)] p-3">
                <p className="text-[var(--text-muted)] font-semibold">{t('leaves.elWorkedDays')}</p>
                <p className="text-lg font-bold text-[var(--text-primary)] mt-0.5">
                  {formatNumberLocalized(authoritativeEl.eligibleWorkedDays, language)}
                </p>
              </div>
              <div className="rounded-card bg-[var(--bg-surface-2)] p-3">
                <p className="text-[var(--text-muted)] font-semibold">{t('leaves.elDivisor')}</p>
                <p className="text-lg font-bold text-[var(--text-primary)] mt-0.5">
                  {authoritativeEl.divisor !== null
                    ? `1:${formatNumberLocalized(authoritativeEl.divisor, language)}`
                    : '—'}
                </p>
              </div>
              <div className="rounded-card bg-[var(--bg-surface-2)] p-3">
                <p className="text-[var(--text-muted)] font-semibold">{t('leaves.elAccrued')}</p>
                <p className="text-lg font-bold text-accent-neon mt-0.5">
                  {formatNumberLocalized(authoritativeEl.grossAccruedDays, language)}
                </p>
              </div>
              <div className="rounded-card bg-[var(--bg-surface-2)] p-3">
                <p className="text-[var(--text-muted)] font-semibold">{t('leaves.elRemainingCap')}</p>
                <p className="text-lg font-bold text-[var(--text-primary)] mt-0.5">
                  {formatNumberLocalized(authoritativeEl.normalRemainingDays, language)} /{' '}
                  {authoritativeEl.normalCapDays !== null
                    ? formatNumberLocalized(authoritativeEl.normalCapDays, language)
                    : '—'}
                </p>
                {authoritativeEl.refusedLeavePreservedDays > 0 && (
                  <p className="text-[11px] font-bold text-[#0369A1] dark:text-[#7DD3FC] mt-0.5">
                    {language === 'bn'
                      ? `+ ${formatNumberLocalized(authoritativeEl.refusedLeavePreservedDays, language)} দিন প্রত্যাখ্যাত ছুটি সংরক্ষিত`
                      : `+ ${formatNumberLocalized(authoritativeEl.refusedLeavePreservedDays, language)}d refused preserved`}
                  </p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-[var(--text-secondary)]">
              <span>
                {language === 'bn' ? 'বয়স শ্রেণি (ধারা ১১৭):' : 'Age class (Sec. 117):'}{' '}
                <strong className="text-[var(--text-primary)]">
                  {authoritativeEl.ageClassification === 'adult'
                    ? language === 'bn'
                      ? 'প্রাপ্তবয়স্ক (১৮+)'
                      : 'Adult (18+)'
                    : authoritativeEl.ageClassification === 'adolescent'
                      ? language === 'bn'
                        ? 'কিশোর (১৪–১৭)'
                        : 'Adolescent (14–17)'
                      : language === 'bn'
                        ? 'অযাচাইকৃত (জন্মতারিখ নেই)'
                        : 'Unverified (no DOB)'}
                </strong>
              </span>
              <span className="text-[var(--text-muted)]">·</span>
              <span className="text-[var(--text-muted)]">{authoritativeEl.appliedLegalSection}</span>
              {authoritativeEl.usedSegmentedAccrual && authoritativeEl.segments.length > 1 && (
                <>
                  <span className="text-[var(--text-muted)]">·</span>
                  <span className="text-[#0369A1] dark:text-[#7DD3FC]">
                    {language === 'bn'
                      ? `${formatNumberLocalized(authoritativeEl.segments.length, language)} ধাপে হিসাবকৃত`
                      : `${formatNumberLocalized(authoritativeEl.segments.length, language)} segments`}
                  </span>
                </>
              )}
              {authoritativeEl.isOverrideApplied && authoritativeEl.overrideSourceLabel && (
                <>
                  <span className="text-[var(--text-muted)]">·</span>
                  <span className="text-[#0369A1] dark:text-[#7DD3FC]">
                    {authoritativeEl.overrideSourceLabel}
                  </span>
                </>
              )}
            </div>
            {authoritativeEl.calculationStatus === 'UNVERIFIED_AGE' && (
              <p
                role="note"
                className="text-xs font-semibold text-[#C85A00] dark:text-[#FCD34D] flex items-start gap-1.5"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {language === 'bn'
                    ? 'জন্মতারিখ না থাকায় ধারা ১১৭-এর বিধিবদ্ধ ডিভাইজর ও সীমা অনুমান করা হয়নি। বর্তমান ব্যালেন্স সংরক্ষিত আছে — প্রোফাইল সেটিংসে জন্মতারিখ যোগ করুন।'
                    : 'Date of birth is missing, so no statutory Sec. 117 divisor or cap has been assumed. Existing balances are preserved — add your date of birth in settings.'}
                </span>
              </p>
            )}
            {authoritativeEl.calculationStatus === 'INSUFFICIENT_DATA' && (
              <p
                role="note"
                className="text-xs font-semibold text-[#C85A00] dark:text-[#FCD34D] flex items-start gap-1.5"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {elSourceRecon.hasDuplicateMonthConflict
                    ? (() => {
                        const conflictSummary = elSourceRecon.duplicateConflictDetails
                          .map(
                            (d) =>
                              `${d.monthYear}: [${d.conflictingPresentDays
                                .map((v) => formatNumberLocalized(v, language))
                                .join(', ')}]`
                          )
                          .join(' · ');
                        const overlapSuffix = elSourceRecon.hasUnresolvedOverlap
                          ? language === 'bn'
                            ? ` এছাড়াও মিশ্র হাজিরা/পে-স্লিপ ওভারল্যাপ আছে (${elSourceRecon.mixedOverlapMonths.join(', ')})।`
                            : ` Mixed attendance/PaySlip overlap also exists (${elSourceRecon.mixedOverlapMonths.join(', ')}).`
                          : '';
                        return language === 'bn'
                          ? `একই মাসে পরস্পরবিরোধী ডুপ্লিকেট পে-স্লিপ পাওয়া গেছে (${conflictSummary})। কোনো মান স্বয়ংক্রিয়ভাবে বাছাই, যোগ বা গড় করা হয়নি; বর্তমান ব্যালেন্স সংরক্ষিত আছে।${overlapSuffix}`
                          : `Conflicting duplicate monthly PaySlips detected (${conflictSummary}). No value was automatically selected, summed, or averaged; existing balances are preserved.${overlapSuffix}`;
                      })()
                    : elSourceRecon.hasUnresolvedOverlap
                      ? language === 'bn'
                        ? `হাজিরা ও পে-স্লিপ ওভারল্যাপ অমীমাংসিত (${elSourceRecon.mixedOverlapMonths.join(', ')}): পে-স্লিপের মোট ${formatNumberLocalized(elSourceRecon.mixedOverlapPayslipWorkedDays, language)} দিন স্বয়ংক্রিয়ভাবে বাদ বা যোগ করা হয়নি। বর্তমান ব্যালেন্স সংরক্ষিত আছে।`
                        : `Unresolved attendance/PaySlip overlap (${elSourceRecon.mixedOverlapMonths.join(', ')}): ${formatNumberLocalized(elSourceRecon.mixedOverlapPayslipWorkedDays, language)} PaySlip aggregate day(s) were neither discarded nor added. Existing balances are preserved.`
                      : language === 'bn'
                        ? 'যোগদানের তারিখ সঠিক নয় অথবা বয়স/আইন পরিবর্তনের তারিখের আগে-পরে কাজের তারিখ অসম্পূর্ণ। নির্ভুল বিধিবদ্ধ হিসাবের জন্য সঠিক তারিখভিত্তিক তথ্য প্রয়োজন; বর্তমান ব্যালেন্স সংরক্ষিত আছে।'
                        : 'Join date is missing/invalid or exact worked dates across a legal transition boundary are incomplete. Verified statutory accrual requires valid date-level records; existing balances are preserved.'}
                </span>
              </p>
            )}
            {!authoritativeEl.eligibleServiceCompleted && (
              <p className="text-xs font-semibold text-[#C85A00] dark:text-[#FCD34D] flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                {authoritativeEl.serviceEligibilityStatus === 'unverified_join_date'
                  ? t('leaves.elJoinDateMissing')
                  : t('leaves.elTenurePending')}
              </p>
            )}
            {(annualBalance?.pending_reserved ?? 0) > 0 && (
              <p className="text-[11px] font-semibold text-[#0369A1] dark:text-[#7DD3FC]">
                {t('leaves.elPendingReservedNote', {
                  days: formatNumberLocalized(annualBalance?.pending_reserved ?? 0, language),
                })}
              </p>
            )}
            <p className="text-[11px] font-medium text-[var(--text-muted)]">
              {t('leaves.elRule107Note')}
            </p>
            {ambiguousOffDayDates.length > 0 && (
              <p
                role="note"
                className="text-xs font-semibold text-[var(--text-secondary)] flex items-start gap-1.5"
              >
                <AlertTriangle
                  className="w-4 h-4 shrink-0 mt-0.5 text-[#C85A00] dark:text-[#FCD34D]"
                  aria-hidden="true"
                />
                <span>
                  {t('leaves.ambiguousOffDayWarning', {
                    count: formatNumberLocalized(ambiguousOffDayDates.length, language),
                  })}
                </span>
              </p>
            )}
          </section>

          {/* Leave & Holiday Policy Settings */}
          <section className="rounded-card glossy-card p-5 space-y-4">
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                {t('leaves.policySettingsTitle')}
              </h2>
              <InfoHintButton
                title={t('leaves.policySettingsInfoTitle')}
                body={t('leaves.policySettingsInfoBody')}
                ariaLabel={t('leaves.policySettingsInfoTitle')}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
              <div className="min-w-0 flex flex-col justify-end">
                <label className="block text-[11px] sm:text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1">
                  {t('leaves.establishmentType')}
                </label>
                <ModernSelect
                  ariaLabel={t('leaves.establishmentType')}
                  value={policyEst}
                  onChange={(val) => {
                    const est = val as EstablishmentType;
                    setPolicyEst(est);
                    setPolicyDivisor(String(getDefaultAccrualDivisorForEstablishment(est)));
                    setPolicyCap(String(getDefaultEarnedLeaveCapForEstablishment(est)));
                  }}
                  options={ESTABLISHMENT_TYPES.map((est) => ({
                    value: est,
                    label: t(`leaves.est_${est}`),
                  }))}
                  menuMinWidth={220}
                  className="w-full min-w-0"
                />
              </div>
              <div className="min-w-0 flex flex-col justify-end">
                <label className="block text-[11px] sm:text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1">
                  {t('leaves.weeklyOffDay')}
                </label>
                <ModernSelect
                  ariaLabel={t('leaves.weeklyOffDay')}
                  value={String(policyWeeklyOff)}
                  onChange={(val) => setPolicyWeeklyOff(Number(val))}
                  options={[0, 1, 2, 3, 4, 5, 6].map((d) => ({
                    value: String(d),
                    label: weekdayName(d),
                  }))}
                  menuMinWidth={168}
                  className="w-full min-w-0"
                />
              </div>
              <div className="min-w-0 flex flex-col justify-end">
                <label className="block text-[11px] sm:text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1">
                  {t('leaves.elDivisorLabel')}
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={policyDivisor}
                    onChange={(e) => setPolicyDivisor(e.target.value)}
                    className={`app-input w-full min-w-0 pr-9 tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(policyDivisor) && <FilledCheckBadge />}
                </div>
              </div>
              <div className="min-w-0 flex flex-col justify-end">
                <label className="block text-[11px] sm:text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1">
                  {t('leaves.elCapLabel')}
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min={1}
                    max={366}
                    value={policyCap}
                    onChange={(e) => setPolicyCap(e.target.value)}
                    className={`app-input w-full min-w-0 pr-9 tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(policyCap) && <FilledCheckBadge />}
                </div>
              </div>
              <div className="min-w-0 flex flex-col justify-end">
                <label className="block text-[11px] sm:text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1">
                  {t('leaves.maternityDaysLabel')}
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min={1}
                    max={366}
                    value={policyMaternityDays}
                    onChange={(e) => setPolicyMaternityDays(e.target.value)}
                    className={`app-input w-full min-w-0 pr-9 tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(policyMaternityDays) && <FilledCheckBadge />}
                </div>
              </div>
              <div className="min-w-0 flex flex-col justify-end">
                <label className="block text-[11px] sm:text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1">
                  {t('leaves.festivalDaysLabel')}
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={policyFestivalDays}
                    onChange={(e) => setPolicyFestivalDays(e.target.value)}
                    className={`app-input w-full min-w-0 pr-9 tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(policyFestivalDays) && <FilledCheckBadge />}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 text-xs font-bold text-[var(--text-primary)]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={policyReservePending}
                  onChange={(e) => setPolicyReservePending(e.target.checked)}
                  className="rounded accent-[#75E900]"
                />
                <span>{t('leaves.reservePendingLabel')}</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={policyAllowOverlap}
                  onChange={(e) => setPolicyAllowOverlap(e.target.checked)}
                  className="rounded accent-[#75E900]"
                />
                <span>{t('leaves.allowOverlapLabel')}</span>
              </label>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleSavePolicy}
              className="btn-md px-5 liquid-neon-btn"
            >
              {t('leaves.savePolicyBtn')}
            </button>
          </section>

          {/* Year-End Carry-Forward Review & Idempotent Rollover */}
          <section className="rounded-card glossy-card p-5 space-y-3">
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                  {t('leaves.yearTransitionTitle', {
                    fromYear: language === 'bn' ? toBengaliDigits(String(selectedYear)) : String(selectedYear),
                    toYear: language === 'bn' ? toBengaliDigits(String(selectedYear + 1)) : String(selectedYear + 1),
                  })}
                </h2>
                <InfoHintButton
                  title={t('leaves.yearTransitionInfoTitle')}
                  body={t('leaves.yearTransitionInfoBody')}
                  ariaLabel={t('leaves.yearTransitionInfoTitle')}
                />
              </div>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                {t('leaves.yearTransitionSubtitle')}
              </p>
            </div>
            {yearTransitionPlan.length === 0 ? (
              <p className="text-xs font-medium text-[var(--text-muted)] py-2">
                {t('leaves.yearTransitionEmpty')}
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)] text-xs">
                {yearTransitionPlan.map((item) => {
                  const ruleObj = effectiveRules.find((r) => r.id === item.ruleId);
                  const displayName = ruleObj ? getRuleLabel(ruleObj) : t(`leaves.${item.leaveType}`);
                  const canApply =
                    item.status === 'ready_to_apply' &&
                    typeof item.carryForwardDays === 'number' &&
                    item.carryForwardDays > 0;
                  return (
                    <li key={item.ruleId} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-bold text-[var(--text-primary)]">{displayName}</p>
                        <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                          {t(`leaves.yearTransitionStatus_${item.status}`)}
                          {item.carryForwardDays !== null
                            ? ` · ${t('leaves.carryShort')}: ${formatNumberLocalized(item.carryForwardDays, language)}d`
                            : ' · —'}
                          {item.expiredDays > 0
                            ? ` · ${t('leaves.expiredShort')}: ${formatNumberLocalized(item.expiredDays, language)}d`
                            : ''}
                          {item.refusedLeavePreserved > 0
                            ? ` · ${t('leaves.refusedPreservedBadge', {
                                days: formatNumberLocalized(item.refusedLeavePreserved, language),
                              })}`
                            : ''}
                        </p>
                      </div>
                      {canApply && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            if (
                              item.status !== 'ready_to_apply' ||
                              typeof item.carryForwardDays !== 'number' ||
                              item.carryForwardDays <= 0
                            ) {
                              return;
                            }
                            setBusy(true);
                            try {
                              await addLeaveAdjustment({
                                leave_type: item.leaveType,
                                custom_category_id: item.customCategoryId,
                                leave_year: item.toYear,
                                adjustment_type: 'carry_forward',
                                days: item.carryForwardDays,
                                reason: `Carry-forward from ${item.fromYear}${
                                  item.refusedLeavePreserved > 0
                                    ? ` (incl. ${item.refusedLeavePreserved}d Sec. 117(7) refused)`
                                    : ''
                                }`,
                                effective_date: `${item.toYear}-01-01`,
                              });
                              toast.success(
                                t('leaves.yearTransitionAppliedToast', {
                                  toYear:
                                    language === 'bn'
                                      ? toBengaliDigits(String(item.toYear))
                                      : String(item.toYear),
                                })
                              );
                            } catch (err) {
                              toast.error(err instanceof Error ? err.message : t('leaves.saveFailedToast'));
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="btn-xs px-3 liquid-neon-btn shrink-0"
                        >
                          {t('leaves.yearTransitionApplyBtn')}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Balance Ledger Adjustments */}
          <section className="rounded-card glossy-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                  {t('leaves.ledgerTitle')} ({language === 'bn' ? toBengaliDigits(String(selectedYear)) : String(selectedYear)})
                </h2>
                <InfoHintButton
                  title={t('leaves.adjustmentInfoTitle')}
                  body={t('leaves.adjustmentInfoBody')}
                  ariaLabel={t('leaves.adjustmentInfoTitle')}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setAdjError('');
                  setAdjSheetOpen(true);
                }}
                className="btn-sm px-3 liquid-neon-btn inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                {t('leaves.addAdjustment')}
              </button>
            </div>

            {yearAdjustments.length === 0 ? (
              <p className="text-xs font-medium text-[var(--text-muted)] py-2">
                {t('leaves.emptyAdjustments')}
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)] text-xs">
                {yearAdjustments.map((adj) => (
                  <li key={adj.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-[var(--text-primary)]">
                        {t(`leaves.adjType_${adj.adjustment_type}`)} · {t(`leaves.${adj.leave_type}`)}
                      </p>
                      <p className="text-[var(--text-muted)]">
                        {formatDateLocalized(adj.effective_date, language)} · {adj.reason}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-bold tabular-nums text-[var(--text-primary)]">
                        {adj.days > 0 ? '+' : ''}
                        {formatNumberLocalized(adj.days, language)}d
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          try {
                            await deleteLeaveAdjustment(adj.id);
                            toast.success(t('leaves.deletedToast'));
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : t('leaves.saveFailedToast'));
                          }
                        }}
                        aria-label={t('leaves.deleteLeave')}
                        className="p-1.5 rounded-control text-[var(--text-muted)] hover:text-[#FF4545]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Active Leave Rules Table */}
          <section className="rounded-card glossy-card p-5 space-y-3">
            <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)] flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-accent-neon" aria-hidden="true" />
              {t('leaves.activeRulesTitle')}
            </h2>
            <ul className="divide-y divide-[var(--border-subtle)] text-xs">
              {effectiveRules.map((r) => {
                const isUserCustom = leaveRules.some((cr) => cr.id === r.id);
                return (
                  <li key={r.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-bold text-[var(--text-primary)]">{getRuleLabel(r)}</p>
                      <p className="text-[var(--text-muted)]">
                        {r.legal_source} ({r.legal_section}) ·{' '}
                        {r.is_paid ? t('leaves.paidLabel') : t('leaves.unpaidLabel')} ·{' '}
                        {t(`leaves.accrual_${r.accrual_method}`)}
                      </p>
                      <p className="text-[11px] font-semibold text-[#C85A00] dark:text-[#FCD34D]">
                        {r.verification_status === 'unverified'
                          ? t('leaves.verifyBadge_unverified')
                          : r.verification_status === 'secondary_verified_pending_gazette'
                            ? t('leaves.verifyBadge_secondary')
                            : r.verification_status === 'verified_gazetted'
                              ? t('leaves.verifyBadge_gazetted')
                              : t('leaves.verifyBadge_company')}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditRuleSheet(r)}
                        aria-label={t('leaves.editRule')}
                        className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-control text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {isUserCustom && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await deleteLeaveRule(r.id);
                              toast.success(t('leaves.deletedToast'));
                            } catch (err) {
                              toast.error(err instanceof Error ? err.message : t('leaves.saveFailedToast'));
                            }
                          }}
                          aria-label={t('leaves.deleteLeave')}
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-control text-[var(--text-muted)] hover:text-[#FF4545]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}

      {/* APPLY / EDIT LEAVE SHEET */}
      <BottomSheet
        isOpen={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editingLeave ? t('leaves.editLeave') : t('leaves.requestLeave')}
        historyId="leaves-request-sheet"
        onRestore={() => setSheetOpen(true)}
      >
        <form onSubmit={handleApplyOrUpdateLeave} className="space-y-4">
          <div>
            <div className="flex items-center gap-1.5 mb-2">
              <span className="text-xs font-bold text-[var(--text-secondary)]">
                {t('leaves.categoryLabel')}
              </span>
              <InfoHintButton
                title={t('leaves.annualRuleInfoTitle')}
                body={t('leaves.annualRuleInfoBody')}
                ariaLabel={t('leaves.annualRuleInfoTitle')}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              {effectiveRules.map((rule) => {
                const selected =
                  rule.leave_type === 'custom'
                    ? leaveType === 'custom' && customCategoryId === rule.id
                    : leaveType === rule.leave_type;
                return (
                  <button
                    key={rule.id}
                    type="button"
                    onClick={() => {
                      setLeaveType(rule.leave_type);
                      setCustomCategoryId(rule.leave_type === 'custom' ? rule.id : null);
                    }}
                    className={`btn-sm px-3 rounded-control border text-left active:scale-[0.98] transition-[transform,opacity,background-color,color,border-color] ${
                      selected
                        ? 'liquid-neon-btn'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-primary)]'
                    }`}
                  >
                    {getRuleLabel(rule)}
                  </button>
                );
              })}
            </div>
          </div>

          {leaveType === 'maternity' && (
            <div className="pt-2.5 border-t border-[var(--border-subtle)] text-xs font-semibold text-[#C85A00] dark:text-[#FF9E44] flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {!maternityCheck.serviceEligible
                  ? t('leaves.maternityTenureWarn')
                  : maternityCheck.genderNote === 'female_only_notice'
                    ? t('leaves.maternityGenderNotice')
                    : t('leaves.maternityEligibleHint')}
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col justify-end">
              <label htmlFor="leave-start" className="block text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1.5">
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
            <div className="flex flex-col justify-end">
              <label htmlFor="leave-end" className="block text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1.5">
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

          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0 flex flex-col justify-end">
              <div className="flex items-center gap-1.5 mb-1.5">
                <label className="block text-xs font-bold leading-snug text-[var(--text-secondary)]">
                  {t('leaves.dayPortionLabel')}
                </label>
                <InfoHintButton
                  title={t('leaves.dayPortionInfoTitle')}
                  body={t('leaves.dayPortionInfoBody')}
                  ariaLabel={t('leaves.dayPortionInfoTitle')}
                />
              </div>
              <ModernSelect
                ariaLabel={t('leaves.dayPortionLabel')}
                value={singleDaySelected ? dayPortion : 'full_day'}
                disabled={!singleDaySelected}
                onChange={(val) => setDayPortion(val as LeaveDayPortion)}
                options={[
                  { value: 'full_day', label: t('leaves.portion_full_day') },
                  { value: 'first_half', label: t('leaves.portion_first_half') },
                  { value: 'second_half', label: t('leaves.portion_second_half') },
                ]}
                menuMinWidth={180}
                className="w-full min-w-0"
              />
            </div>
            <div className="min-w-0 flex flex-col justify-end">
              <div className="flex items-center gap-1.5 mb-1.5">
                <label className="block text-xs font-bold leading-snug text-[var(--text-secondary)]">
                  {t('leaves.statusLabel')}
                </label>
                <InfoHintButton
                  title={t('leaves.leaveStatusInfoTitle')}
                  body={t('leaves.leaveStatusInfoBody')}
                  ariaLabel={t('leaves.leaveStatusInfoTitle')}
                />
              </div>
              <ModernSelect
                ariaLabel={t('leaves.statusLabel')}
                value={leaveStatus}
                onChange={(val) => setLeaveStatus(val as LeaveStatus)}
                options={ALL_LEAVE_STATUSES.map((st) => ({
                  value: st,
                  label: t(`leaves.status_${st}`),
                }))}
                menuMinWidth={180}
                className="w-full min-w-0"
              />
            </div>
          </div>

          <div>
            <label htmlFor="leave-doc" className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
              {t('leaves.docRefLabel')}
            </label>
            <div className="relative">
              <input
                id="leave-doc"
                type="text"
                value={supportingDocRef}
                onChange={(e) => setSupportingDocRef(e.target.value)}
                placeholder={t('leaves.docRefPlaceholder')}
                className="app-input pr-9"
              />
              {hasFilledValue(supportingDocRef) && <FilledCheckBadge />}
            </div>
          </div>

          <div>
            <label htmlFor="leave-reason" className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
              {t('leaves.reason')}
            </label>
            <div className="relative">
              <textarea
                id="leave-reason"
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t('leaves.reasonPlaceholder')}
                className="app-input min-h-[84px] py-2.5 pr-9"
              />
              {hasFilledValue(reason) && <FilledCheckBadge positionClass="top-3 right-2.5" />}
            </div>
          </div>

          {countInclusiveDays(startDate, endDate) > 0 && (
            <p className="text-xs font-bold text-[var(--text-secondary)] tabular-nums">
              {t('leaves.requestedDaysLabel', {
                days: formatNumberLocalized(
                  getLeaveRecordDayCount({
                    start_date: startDate,
                    end_date: endDate,
                    day_portion: singleDaySelected ? dayPortion : 'full_day',
                  }),
                  language
                ),
              })}
            </p>
          )}

          {warningNotice && (
            <p className="text-xs font-semibold text-[#C85A00] dark:text-[#FCD34D]">{warningNotice}</p>
          )}
          {error && (
            <p role="alert" className="text-xs font-semibold text-[#FF4545]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            aria-busy={busy}
            className={`btn-md w-full liquid-neon-btn px-4 py-3 flex items-center justify-center ${
              busy ? 'btn-loading-active' : ''
            }`}
          >
            <ActionLoadingContent
              loading={busy}
              loadingText={editingLeave ? t('common.updating') : t('common.submitting')}
            >
              {editingLeave ? t('leaves.updateLeaveBtn') : t('leaves.submitRequest')}
            </ActionLoadingContent>
          </button>
        </form>
      </BottomSheet>

      {/* HOLIDAY EVENT SHEET */}
      <BottomSheet
        isOpen={holidaySheetOpen}
        onClose={() => setHolidaySheetOpen(false)}
        title={editingHoliday ? t('leaves.editHoliday') : t('leaves.addHoliday')}
        historyId="leaves-holiday-sheet"
        onRestore={() => setHolidaySheetOpen(true)}
      >
        <form onSubmit={handleSaveHoliday} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col justify-end">
              <label className="block text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1">
                {t('leaves.holidayDateLabel')}
              </label>
              <input
                type="date"
                value={holidayDate}
                onChange={(e) => setHolidayDate(e.target.value)}
                className="app-input tabular-nums dark:[color-scheme:dark]"
              />
            </div>
            <div className="min-w-0 flex flex-col justify-end">
              <div className="flex items-center gap-1.5 mb-1">
                <label className="block text-xs font-bold leading-snug text-[var(--text-secondary)]">
                  {t('leaves.holidayTypeLabel')}
                </label>
                <InfoHintButton
                  title={t('leaves.holidayDistinctionTitle')}
                  body={t('leaves.holidayDistinctionBody')}
                  ariaLabel={t('leaves.holidayDistinctionTitle')}
                />
              </div>
              <ModernSelect
                ariaLabel={t('leaves.holidayTypeLabel')}
                value={holidayType}
                onChange={(val) => setHolidayType(val as HolidayEventType)}
                options={HOLIDAY_EVENT_TYPES.map((ht) => ({
                  value: ht,
                  label: t(`leaves.holidayType.${ht}`),
                }))}
                menuMinWidth={220}
                className="w-full min-w-0"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col justify-end">
              <label className="block text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1">
                {t('leaves.holidayNameEn')}
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={holidayNameEn}
                  onChange={(e) => setHolidayNameEn(e.target.value)}
                  className="app-input pr-9"
                />
                {hasFilledValue(holidayNameEn) && <FilledCheckBadge />}
              </div>
            </div>
            <div className="flex flex-col justify-end">
              <label className="block text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1">
                {t('leaves.holidayNameBn')}
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={holidayNameBn}
                  onChange={(e) => setHolidayNameBn(e.target.value)}
                  className="app-input pr-9"
                />
                {hasFilledValue(holidayNameBn) && <FilledCheckBadge />}
              </div>
            </div>
          </div>

          {holidayType === 'compensatory_weekly_holiday' && (
            <div>
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                {t('leaves.linkedWeeklyOffDate')}
              </label>
              <input
                type="date"
                value={holidayLinkedDate}
                onChange={(e) => setHolidayLinkedDate(e.target.value)}
                className="app-input tabular-nums dark:[color-scheme:dark]"
              />
              <p className="text-[11px] text-[var(--text-muted)] mt-1">
                {t('leaves.cwhDistinctHint')}
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col justify-end">
              <label className="block text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1">
                {t('leaves.sourceRefLabel')}
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={holidaySourceRef}
                  onChange={(e) => setHolidaySourceRef(e.target.value)}
                  className="app-input pr-9"
                />
                {hasFilledValue(holidaySourceRef) && <FilledCheckBadge />}
              </div>
            </div>
            <div className="min-w-0 flex flex-col justify-end">
              <label className="block text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1">
                {t('leaves.statusLabel')}
              </label>
              <ModernSelect
                ariaLabel={t('leaves.statusLabel')}
                value={holidayStatus}
                onChange={(val) => setHolidayStatus(val as HolidayEventStatus)}
                options={[
                  { value: 'active', label: t('leaves.holidayStatus_active') },
                  { value: 'scheduled', label: t('leaves.holidayStatus_scheduled') },
                  { value: 'taken', label: t('leaves.holidayStatus_taken') },
                  { value: 'cancelled', label: t('leaves.holidayStatus_cancelled') },
                ]}
                menuMinWidth={170}
                className="w-full min-w-0"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={holidayIsPaid}
                onChange={(e) => setHolidayIsPaid(e.target.checked)}
                className="rounded accent-[#75E900]"
              />
              <span>{t('leaves.paidLabel')}</span>
            </label>
            <InfoHintButton
              title={t('leaves.holidayPaidInfoTitle')}
              body={t('leaves.holidayPaidInfoBody')}
              ariaLabel={t('leaves.holidayPaidInfoTitle')}
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
              {t('leaves.noteLabel')}
            </label>
            <div className="relative">
              <textarea
                rows={2}
                value={holidayNote}
                onChange={(e) => setHolidayNote(e.target.value)}
                className="app-input min-h-[70px] py-2 pr-9"
              />
              {hasFilledValue(holidayNote) && <FilledCheckBadge positionClass="top-3 right-2.5" />}
            </div>
          </div>

          {holidayError && (
            <p role="alert" className="text-xs font-semibold text-[#FF4545]">
              {holidayError}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            aria-busy={busy}
            className={`btn-md w-full liquid-neon-btn flex items-center justify-center ${
              busy ? 'btn-loading-active' : ''
            }`}
          >
            <ActionLoadingContent
              loading={busy}
              loadingText={t('common.saving')}
            >
              {t('leaves.saveHolidayBtn')}
            </ActionLoadingContent>
          </button>
        </form>
      </BottomSheet>

      {/* BALANCE ADJUSTMENT SHEET */}
      <BottomSheet
        isOpen={adjSheetOpen}
        onClose={() => setAdjSheetOpen(false)}
        title={t('leaves.addAdjustment')}
        historyId="leaves-adj-sheet"
        onRestore={() => setAdjSheetOpen(true)}
      >
        <form onSubmit={handleAddAdjustment} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0 flex flex-col justify-end">
              <label className="block text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1">
                {t('leaves.categoryLabel')}
              </label>
              <ModernSelect
                ariaLabel={t('leaves.categoryLabel')}
                value={adjLeaveType === 'custom' && adjCustomCatId ? `custom:${adjCustomCatId}` : adjLeaveType}
                onChange={(val) => {
                  if (val.startsWith('custom:')) {
                    setAdjLeaveType('custom');
                    setAdjCustomCatId(val.slice(7));
                  } else {
                    setAdjLeaveType(val as LeaveType);
                    setAdjCustomCatId(null);
                  }
                }}
                options={effectiveRules.map((r) => ({
                  value: r.leave_type === 'custom' ? `custom:${r.id}` : r.leave_type,
                  label: getRuleLabel(r),
                }))}
                menuMinWidth={210}
                className="w-full min-w-0"
              />
            </div>
            <div className="min-w-0 flex flex-col justify-end">
              <div className="flex items-center gap-1.5 mb-1">
                <label className="block text-xs font-bold leading-snug text-[var(--text-secondary)]">
                  {t('leaves.adjustmentTypeLabel')}
                </label>
                <InfoHintButton
                  title={t('leaves.adjustmentInfoTitle')}
                  body={t('leaves.adjustmentInfoBody')}
                  ariaLabel={t('leaves.adjustmentInfoTitle')}
                />
              </div>
              <ModernSelect
                ariaLabel={t('leaves.adjustmentTypeLabel')}
                value={adjType}
                onChange={(val) => setAdjType(val as LeaveBalanceAdjustmentType)}
                options={ADJUSTMENT_TYPES.map((at) => ({
                  value: at,
                  label: t(`leaves.adjType_${at}`),
                }))}
                menuMinWidth={210}
                className="w-full min-w-0"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col justify-end">
              <label className="block text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1">
                {t('leaves.daysLabel')}
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.5"
                  value={adjDays}
                  onChange={(e) => setAdjDays(e.target.value)}
                  className={`app-input pr-9 tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                />
                {hasFilledValue(adjDays) && <FilledCheckBadge />}
              </div>
            </div>
            <div className="flex flex-col justify-end">
              <label className="block text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1">
                {t('leaves.effectiveDateLabel')}
              </label>
              <input
                type="date"
                value={adjEffectiveDate}
                onChange={(e) => setAdjEffectiveDate(e.target.value)}
                className="app-input tabular-nums dark:[color-scheme:dark]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
              {t('leaves.reason')}
            </label>
            <div className="relative">
              <input
                type="text"
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                className="app-input pr-9"
              />
              {hasFilledValue(adjReason) && <FilledCheckBadge />}
            </div>
          </div>

          {adjError && (
            <p role="alert" className="text-xs font-semibold text-[#FF4545]">
              {adjError}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            aria-busy={busy}
            className={`btn-md w-full liquid-neon-btn flex items-center justify-center ${
              busy ? 'btn-loading-active' : ''
            }`}
          >
            <ActionLoadingContent
              loading={busy}
              loadingText={t('common.saving')}
            >
              {t('leaves.saveAdjustmentBtn')}
            </ActionLoadingContent>
          </button>
        </form>
      </BottomSheet>

      {/* RULE EDITOR SHEET */}
      <BottomSheet
        isOpen={ruleSheetOpen}
        onClose={() => setRuleSheetOpen(false)}
        title={editingRuleId ? t('leaves.editRule') : t('leaves.addCustomRule')}
        historyId="leaves-rule-sheet"
        onRestore={() => setRuleSheetOpen(true)}
      >
        <form onSubmit={handleSaveRule} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col justify-end">
              <label className="block text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1">
                {t('leaves.holidayNameEn')}
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={ruleLabelEn}
                  onChange={(e) => setRuleLabelEn(e.target.value)}
                  className="app-input pr-9"
                />
                {hasFilledValue(ruleLabelEn) && <FilledCheckBadge />}
              </div>
            </div>
            <div className="flex flex-col justify-end">
              <label className="block text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1">
                {t('leaves.holidayNameBn')}
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={ruleLabelBn}
                  onChange={(e) => setRuleLabelBn(e.target.value)}
                  className="app-input pr-9"
                />
                {hasFilledValue(ruleLabelBn) && <FilledCheckBadge />}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0 flex flex-col justify-end">
              <div className="flex items-center gap-1.5 mb-1">
                <label className="block text-xs font-bold leading-snug text-[var(--text-secondary)]">
                  {t('leaves.accrualMethodLabel')}
                </label>
                <InfoHintButton
                  title={t('leaves.accrualMethodInfoTitle')}
                  body={t('leaves.accrualMethodInfoBody')}
                  ariaLabel={t('leaves.accrualMethodInfoTitle')}
                />
              </div>
              <ModernSelect
                ariaLabel={t('leaves.accrualMethodLabel')}
                value={ruleAccrualMethod}
                onChange={(val) => setRuleAccrualMethod(val as LeaveAccrualMethod)}
                options={ACCRUAL_METHODS.map((m) => ({
                  value: m,
                  label: t(`leaves.accrual_${m}`),
                }))}
                menuMinWidth={210}
                className="w-full min-w-0"
              />
            </div>
            <div className="flex flex-col justify-end">
              <label className="block text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1">
                {t('leaves.entitlementDaysLabel')}
              </label>
              <div className="relative">
                <input
                  type="number"
                  min={0}
                  max={366}
                  value={ruleEntitlement}
                  onChange={(e) => setRuleEntitlement(e.target.value)}
                  className={`app-input pr-9 tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                />
                {hasFilledValue(ruleEntitlement) && <FilledCheckBadge />}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="flex flex-col justify-end">
              <label className="block text-[11px] font-bold leading-snug text-[var(--text-secondary)] mb-1">
                {t('leaves.accrualRateLabel')}
              </label>
              <div className="relative">
                <input
                  type="number"
                  min={0}
                  value={ruleAccrualRate}
                  onChange={(e) => setRuleAccrualRate(e.target.value)}
                  className={`app-input pr-9 tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                />
                {hasFilledValue(ruleAccrualRate) && <FilledCheckBadge />}
              </div>
            </div>
            <div className="flex flex-col justify-end">
              <label className="block text-[11px] font-bold leading-snug text-[var(--text-secondary)] mb-1">
                {t('leaves.minMonthsLabel')}
              </label>
              <div className="relative">
                <input
                  type="number"
                  min={0}
                  value={ruleMinMonths}
                  onChange={(e) => setRuleMinMonths(e.target.value)}
                  className={`app-input pr-9 tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                />
                {hasFilledValue(ruleMinMonths) && <FilledCheckBadge />}
              </div>
            </div>
            <div className="flex flex-col justify-end">
              <div className="flex items-center gap-1 mb-1">
                <label className="block text-[11px] font-bold leading-snug text-[var(--text-secondary)]">
                  {t('leaves.maxCapShortLabel')}
                </label>
                <InfoHintButton
                  title={t('leaves.ruleCapInfoTitle')}
                  body={t('leaves.ruleCapInfoBody')}
                  ariaLabel={t('leaves.ruleCapInfoTitle')}
                />
              </div>
              <div className="relative">
                <input
                  type="number"
                  min={0}
                  value={ruleMaxAccum}
                  onChange={(e) => setRuleMaxAccum(e.target.value)}
                  className={`app-input pr-9 tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                />
                {hasFilledValue(ruleMaxAccum) && <FilledCheckBadge />}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs font-bold text-[var(--text-primary)]">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={ruleIsPaid}
                onChange={(e) => setRuleIsPaid(e.target.checked)}
                className="accent-[#75E900]"
              />
              <span>{t('leaves.paidLabel')}</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={ruleCarryForward}
                onChange={(e) => setRuleCarryForward(e.target.checked)}
                className="accent-[#75E900]"
              />
              <span>{t('leaves.carryForwardLabel')}</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={ruleEncashable}
                onChange={(e) => setRuleEncashable(e.target.checked)}
                className="accent-[#75E900]"
              />
              <span>{t('leaves.encashmentLabel')}</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={rulePartialDay}
                onChange={(e) => setRulePartialDay(e.target.checked)}
                className="accent-[#75E900]"
              />
              <span>{t('leaves.partialDayLabel')}</span>
            </label>
          </div>

          {ruleError && (
            <p role="alert" className="text-xs font-semibold text-[#FF4545]">
              {ruleError}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            aria-busy={busy}
            className={`btn-md w-full liquid-neon-btn flex items-center justify-center ${
              busy ? 'btn-loading-active' : ''
            }`}
          >
            <ActionLoadingContent
              loading={busy}
              loadingText={t('common.saving')}
            >
              {t('leaves.saveRuleBtn')}
            </ActionLoadingContent>
          </button>
        </form>
      </BottomSheet>

      <FestivalCompensationSheet
        isOpen={compSheetOpen}
        onClose={() => setCompSheetOpen(false)}
        initialFestivalDate={compSheetDate}
        historyId="leaves-festival-comp-sheet"
      />
    </div>
  );
};
