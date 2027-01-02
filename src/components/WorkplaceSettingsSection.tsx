import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Clock,
  Plus,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import {
  FilledCheckBadge,
  hasFilledValue,
  NO_SPINNER_INPUT_CLASS,
} from './FilledCheckBadge';
import { ModernSelect, type ModernSelectOption } from './ModernSelect';
import { useApp } from '../context/AppContext';
import type { ConfigProvenance, WorkplaceSettingsVersion } from '../types/rmg';
import { formatDateLocalized, getTodayIsoDate } from '../utils/dateHelpers';
import {
  MAX_REASONABLE_ALLOWANCE_BDT,
  isValidIsoDate,
  parseNumericField,
  validateDateOfBirth,
} from '../utils/profileValidation';
import {
  classifyWorkerAgeForDate,
  resolveSection117EarnedLeaveRule,
} from '../utils/leaveHolidayEngine';
import {
  buildCompensationSnapshot,
  canModifyCompensationVersion,
  createBlankWorkplaceSettingsVersion,
  getMonthStartIso,
  getNextMonthStartIso,
  hasExplicitCompensationSnapshot,
} from '../utils/workplaceSettingsResolver';
import { APP_BADGE_TONES, getAppBadgeClass } from '../utils/badgeStyles';

function provenanceLabel(prov: ConfigProvenance, bn: boolean): string {
  switch (prov) {
    case 'verified_source':
      return bn ? 'যাচাইকৃত উৎস' : 'Verified source';
    case 'user_entered':
      return bn ? 'আপনার প্রদত্ত' : 'User entered';
    case 'system_default':
      return bn ? 'সিস্টেম ডিফল্ট' : 'System default';
    case 'unverified':
    default:
      return bn ? 'অযাচাইকৃত' : 'Unverified';
  }
}

function provenanceBadgeClass(prov: ConfigProvenance): string {
  switch (prov) {
    case 'verified_source':
      return APP_BADGE_TONES.success;
    case 'user_entered':
      return APP_BADGE_TONES.info;
    case 'system_default':
      return APP_BADGE_TONES.neutral;
    case 'unverified':
    default:
      return APP_BADGE_TONES.caution;
  }
}

const WEEKDAY_OPTIONS_BN = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'];
const WEEKDAY_OPTIONS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const WorkplaceSettingsSection: React.FC = () => {
  const {
    user,
    language,
    profile,
    activeGrade,
    overtime,
    paySlips,
    leavePolicy,
    workplaceSettingsVersions,
    activeWorkplaceSettings,
    saveWorkplaceSettingsVersion,
    deleteWorkplaceSettingsVersion,
    updateProfile,
  } = useApp();
  const bn = language === 'bn';
  const todayIso = getTodayIsoDate();
  const activeUid = user?.id ?? profile.id;
  const currentMonthYear = todayIso.slice(0, 7);
  const currentMonthStart = getMonthStartIso(todayIso);
  const nextMonthStart = getNextMonthStartIso(todayIso);
  const isCurrentMonthLocked = useMemo(
    () =>
      paySlips.some(
        (s) =>
          s.locked !== false &&
          s.month_year === currentMonthYear &&
          (!s.user_id || s.user_id === activeUid)
      ),
    [activeUid, currentMonthYear, paySlips]
  );
  const hasCurrentMonthOt = useMemo(
    () =>
      overtime.some(
        (o) =>
          (!o.user_id || o.user_id === activeUid) &&
          o.date.startsWith(`${currentMonthYear}-`)
      ),
    [activeUid, currentMonthYear, overtime]
  );

  const [dobInput, setDobInput] = useState(profile.date_of_birth ?? '');
  useEffect(() => {
    setDobInput(profile.date_of_birth ?? '');
  }, [profile.date_of_birth]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [effectiveFrom, setEffectiveFrom] = useState(todayIso);
  const [effectiveTo, setEffectiveTo] = useState('');
  const [shiftStart, setShiftStart] = useState('');
  const [shiftEnd, setShiftEnd] = useState('');
  const [normalHours, setNormalHours] = useState('');
  const [breakMinutes, setBreakMinutes] = useState('');
  const [breakPaid, setBreakPaid] = useState<'unknown' | 'paid' | 'unpaid'>('unknown');
  const [weeklyOffDay, setWeeklyOffDay] = useState<number>(leavePolicy.weekly_off_day);
  const [snackAmount, setSnackAmount] = useState('');
  const [snackCondition, setSnackCondition] = useState('');
  const [nightAmount, setNightAmount] = useState('');
  const [nightCondition, setNightCondition] = useState('');
  const [adhocAllowance, setAdhocAllowance] = useState('');
  const [adhocLabel, setAdhocLabel] = useState('');
  const [sourceNote, setSourceNote] = useState('');

  const ageCheck = useMemo(
    () =>
      classifyWorkerAgeForDate({
        dateOfBirth: profile.date_of_birth,
        referenceDate: todayIso,
      }),
    [profile.date_of_birth, todayIso]
  );

  const sec117Info = useMemo(
    () =>
      resolveSection117EarnedLeaveRule({
        establishmentType: leavePolicy.establishment_type,
        ageClassification: ageCheck.classification,
        referenceDate: todayIso,
      }),
    [leavePolicy.establishment_type, ageCheck.classification, todayIso]
  );

  const weekdayOptions = useMemo<ModernSelectOption[]>(
    () =>
      [0, 1, 2, 3, 4, 5, 6].map((d) => ({
        value: String(d),
        label: bn ? WEEKDAY_OPTIONS_BN[d] : WEEKDAY_OPTIONS_EN[d],
      })),
    [bn]
  );

  const openNewVersion = () => {
    setEditingId(null);
    setEffectiveFrom(isCurrentMonthLocked || hasCurrentMonthOt ? nextMonthStart : currentMonthStart);
    setEffectiveTo('');
    setShiftStart(activeWorkplaceSettings.shiftStart ?? '');
    setShiftEnd(activeWorkplaceSettings.shiftEnd ?? '');
    setNormalHours(
      activeWorkplaceSettings.normalDailyWorkingHours !== null
        ? String(activeWorkplaceSettings.normalDailyWorkingHours)
        : ''
    );
    setBreakMinutes(
      activeWorkplaceSettings.breakDurationMinutes !== null
        ? String(activeWorkplaceSettings.breakDurationMinutes)
        : ''
    );
    setBreakPaid(
      activeWorkplaceSettings.isBreakPaid === true
        ? 'paid'
        : activeWorkplaceSettings.isBreakPaid === false
          ? 'unpaid'
          : 'unknown'
    );
    setWeeklyOffDay(activeWorkplaceSettings.weeklyOffDay);
    setSnackAmount(
      activeWorkplaceSettings.snackBillAmount !== null
        ? String(activeWorkplaceSettings.snackBillAmount)
        : ''
    );
    setSnackCondition(activeWorkplaceSettings.snackTriggerCondition);
    setNightAmount(
      activeWorkplaceSettings.nightBillAmount !== null
        ? String(activeWorkplaceSettings.nightBillAmount)
        : ''
    );
    setNightCondition(activeWorkplaceSettings.nightTriggerCondition);
    setAdhocAllowance(
      activeWorkplaceSettings.compensation.adhoc_interim_allowance !== null
        ? String(activeWorkplaceSettings.compensation.adhoc_interim_allowance)
        : ''
    );
    setAdhocLabel(activeWorkplaceSettings.compensation.adhoc_interim_label);
    setSourceNote(activeWorkplaceSettings.compensation.source_note);
    setSheetOpen(true);
  };

  const handleSaveDob = async () => {
    const dobRes = validateDateOfBirth(dobInput, todayIso);
    if (!dobRes.ok) {
      if (dobRes.code === 'future_date') {
        toast.error(bn ? 'জন্মতারিখ ভবিষ্যতের হতে পারবে না' : 'Date of birth cannot be in the future');
      } else if (dobRes.code === 'too_old') {
        toast.error(bn ? 'সঠিক জন্মসাল লিখুন (১৯০০ বা তার পরে)' : 'Enter a valid birth year (1900 or later)');
      } else {
        toast.error(bn ? 'সঠিক জন্মতারিখ লিখুন (YYYY-MM-DD)' : 'Enter a valid date of birth (YYYY-MM-DD)');
      }
      return;
    }
    const res = await updateProfile({ date_of_birth: dobRes.value });
    if (res && (res.status === 'superseded' || res.status === 'session_changed')) {
      return;
    }
    if (res && !res.ok) {
      toast.error(bn ? 'জন্মতারিখ সংরক্ষণ করা যায়নি' : 'Could not save date of birth');
      return;
    }
    toast.success(
      dobRes.value
        ? bn
          ? 'জন্মতারিখ সংরক্ষিত হয়েছে (স্থানীয়ভাবে)'
          : 'Date of birth saved locally'
        : bn
          ? 'জন্মতারিখ মুছে ফেলা হয়েছে (স্থানীয়ভাবে)'
          : 'Date of birth cleared locally'
    );
  };

  const handleSaveVersion = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanFrom = effectiveFrom.trim();
    if (!cleanFrom || !isValidIsoDate(cleanFrom)) {
      toast.error(bn ? 'সঠিক কার্যকর তারিখ নির্বাচন করুন' : 'Select a valid effective date');
      return;
    }
    const cleanTo = effectiveTo.trim();
    if (cleanTo) {
      if (!isValidIsoDate(cleanTo)) {
        toast.error(bn ? 'সঠিক শেষ তারিখ লিখুন' : 'Enter a valid end date');
        return;
      }
      if (cleanTo < cleanFrom) {
        toast.error(
          bn
            ? 'শেষ তারিখ কার্যকর তারিখের আগে হতে পারবে না'
            : 'End date cannot be earlier than effective date'
        );
        return;
      }
    }

    const hoursRes = parseNumericField(normalHours, { allowEmpty: true, max: 24, roundDecimals: 2 });
    if (!hoursRes.ok) {
      toast.error(
        bn
          ? 'স্বাভাবিক কর্মঘণ্টা ০ থেকে ২৪ এর মধ্যে হতে হবে'
          : 'Normal daily hours must be between 0 and 24'
      );
      return;
    }

    const breakRes = parseNumericField(breakMinutes, { allowEmpty: true, max: 240, roundDecimals: 0 });
    if (!breakRes.ok) {
      toast.error(
        bn
          ? 'বিরতির সময় ০ থেকে ২৪০ মিনিটের মধ্যে হতে হবে'
          : 'Break duration must be between 0 and 240 minutes'
      );
      return;
    }

    const snackRes = parseNumericField(snackAmount, {
      allowEmpty: true,
      max: MAX_REASONABLE_ALLOWANCE_BDT,
    });
    if (!snackRes.ok) {
      toast.error(bn ? 'সঠিক নাস্তা বিলের পরিমাণ লিখুন (০ বা বেশি)' : 'Enter a valid snack bill amount (0 or higher)');
      return;
    }

    const nightRes = parseNumericField(nightAmount, {
      allowEmpty: true,
      max: MAX_REASONABLE_ALLOWANCE_BDT,
    });
    if (!nightRes.ok) {
      toast.error(bn ? 'সঠিক নাইট বিলের পরিমাণ লিখুন (০ বা বেশি)' : 'Enter a valid night bill amount (0 or higher)');
      return;
    }

    const adhocRes = parseNumericField(adhocAllowance, {
      allowEmpty: true,
      max: MAX_REASONABLE_ALLOWANCE_BDT,
    });
    if (!adhocRes.ok) {
      toast.error(bn ? 'সঠিক অন্তর্বর্তী ভাতার পরিমাণ লিখুন (০ বা বেশি)' : 'Enter a valid interim allowance amount (0 or higher)');
      return;
    }

    const existingVer = editingId
      ? workplaceSettingsVersions.find((v) => v.id === editingId) ?? null
      : null;
    const inheritedComp =
      activeWorkplaceSettings.activeVersion &&
      hasExplicitCompensationSnapshot(activeWorkplaceSettings.activeVersion)
        ? activeWorkplaceSettings.activeVersion.compensation
        : buildCompensationSnapshot({
            profile,
            grade: activeGrade,
            note: 'Inherited from active profile when adding workplace rule',
          });
    const base =
      existingVer ??
      {
        ...createBlankWorkplaceSettingsVersion({
          id: editingId ?? `wps-${Date.now()}`,
          effectiveFrom: cleanFrom,
          weeklyOffDay,
        }),
        compensation: { ...inheritedComp },
      };

    const parsedHours = hoursRes.value;
    const parsedBreak = breakRes.value;
    const parsedSnack = snackRes.value;
    const parsedNight = nightRes.value;
    const parsedAdhoc = adhocRes.value;

    const hasShiftCore = Boolean(
      shiftStart.trim() && shiftEnd.trim() && parsedHours !== null && parsedBreak !== null
    );

    const version: WorkplaceSettingsVersion = {
      ...base,
      effective_from: cleanFrom,
      effective_to: cleanTo || null,
      shift_start: shiftStart.trim() || null,
      shift_end: shiftEnd.trim() || null,
      normal_daily_working_hours: parsedHours,
      break_duration_minutes: parsedBreak,
      is_break_paid: breakPaid === 'paid' ? true : breakPaid === 'unpaid' ? false : null,
      weekly_off_day: weeklyOffDay,
      shift_provenance: hasShiftCore ? 'user_entered' : 'unverified',
      allowances: {
        snack_bill_amount: parsedSnack,
        snack_bill_provenance: parsedSnack !== null ? 'user_entered' : 'unverified',
        snack_trigger_condition: snackCondition.trim(),
        night_bill_amount: parsedNight,
        night_bill_provenance: parsedNight !== null ? 'user_entered' : 'unverified',
        night_trigger_condition: nightCondition.trim(),
      },
      compensation: {
        ...base.compensation,
        adhoc_interim_allowance: parsedAdhoc,
        adhoc_interim_label: adhocLabel.trim(),
        adhoc_interim_provenance: parsedAdhoc !== null ? 'user_entered' : 'unverified',
        source_note: sourceNote.trim(),
        verification_status: existingVer ? existingVer.compensation.verification_status : 'unverified',
      },
    };

    if (existingVer) {
      const scopedOt = overtime.filter((o) => !o.user_id || o.user_id === activeUid);
      const scopedSlips = paySlips.filter((s) => !s.user_id || s.user_id === activeUid);
      const modCheck = canModifyCompensationVersion({
        existingVersion: existingVer,
        nextVersion: version,
        overtimeRecords: scopedOt,
        paySlips: scopedSlips,
      });
      if (!modCheck.canModify) {
        toast.error(
          bn
            ? 'সংরক্ষিত ইতিহাসের সাথে যুক্ত নিয়মের তারিখ/রেট পরিবর্তন করা যাবে না। নতুন কার্যকর তারিখ দিয়ে একটি নতুন নিয়ম তৈরি করুন।'
            : 'Cannot alter dates/rates of a protected historical rule. Create a new rule with a new effective date.'
        );
        return;
      }
    }

    const saveRes = saveWorkplaceSettingsVersion(version);
    if (saveRes && saveRes.ok === false) {
      toast.error(
        saveRes.reason === 'overlaps_locked_payslip'
          ? bn
            ? `লক করা পে-স্লিপ (${(saveRes.lockedPaySlipMonths ?? []).join(', ')}) থাকায় এই নিয়ম পরিবর্তন করা যাবে না।`
            : `Cannot modify: overlaps locked pay slip month(s): ${(saveRes.lockedPaySlipMonths ?? []).join(', ')}.`
          : saveRes.reason === 'invalid_effective_to_close'
            ? bn
              ? 'সুরক্ষিত নিয়মের শেষ তারিখটি শুধু ফাঁকা থেকে বৈধ তারিখে বন্ধ করা যাবে এবং সংরক্ষিত ওটি বা পে-স্লিপের আগের তারিখ দেওয়া যাবে না।'
              : 'Protected rule end date can only transition from open to a date on or after its referenced OT and locked pay-slip range.'
            : saveRes.reason === 'immutable_identity'
              ? bn
                ? 'সংরক্ষিত নিয়মের আইডি বা মালিকানা পরিবর্তন করা যাবে না।'
                : 'Rule identity or owner cannot be modified.'
              : saveRes.reason === 'overlapping_effective_dates'
                ? bn
                  ? 'একই কার্যকর তারিখ বা ওভারল্যাপিং সময়ের জন্য দ্বিতীয় নিয়ম তৈরি করা যাবে না। ভিন্ন কার্যকর তারিখ দিন।'
                  : 'Cannot create duplicate or overlapping effective dates. Choose a non-overlapping effective date.'
                : bn
                  ? `এই নিয়মটি ${saveRes.referencedOvertimeCount ?? 0}টি সংরক্ষিত ওভারটাইম রেকর্ডের সাথে যুক্ত থাকায় পরিবর্তন করা যাবে না।`
                  : `Cannot modify: referenced by ${saveRes.referencedOvertimeCount ?? 0} historical overtime record(s).`
      );
      return;
    }
    toast.success(
      bn
        ? 'নতুন কার্যকর সেটিংস সংরক্ষিত হয়েছে (আগের ইতিহাস অপরিবর্তিত)'
        : 'Date-effective settings saved (history preserved)'
    );
    setSheetOpen(false);
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay: 0.08 }}
      className="rounded-card glossy-card p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-chip bg-[#0C0E12] text-[#B8FF35]">
            <CalendarClock className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold tracking-tight text-[var(--text-primary)] truncate">
              {bn ? 'ব্যক্তিগত কর্মক্ষেত্রের সেটিংস' : 'Personal Workplace Settings'}
            </h2>
            <p className="text-[11px] font-medium text-[var(--text-muted)]">
              {bn
                ? 'শুধুমাত্র আপনার নিজের রেকর্ডের জন্য (তারিখভিত্তিক)'
                : 'Date-effective rules for your personal records only'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={openNewVersion}
          className="btn-sm inline-flex shrink-0 items-center gap-1 liquid-neon-btn px-3 py-1.5 whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{bn ? 'নতুন নিয়ম' : 'New Rule'}</span>
        </button>
      </div>

      {/* Optional Date of Birth for Sec. 117 Age Classification */}
      <div className="rounded-card bg-[var(--bg-surface-2)] p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-[var(--text-primary)]">
            {bn ? 'জন্মতারিখ (অর্জিত ছুটির ধারা ১১৭)' : 'Date of Birth (Sec. 117 Earned Leave)'}
          </p>
          <span
            className={getAppBadgeClass(
              ageCheck.classification === 'adult'
                ? 'success'
                : ageCheck.classification === 'adolescent'
                  ? 'info'
                  : 'caution'
            )}
          >
            {ageCheck.classification === 'adult'
              ? bn
                ? 'প্রাপ্তবয়স্ক (১৮+)'
                : 'Adult (18+)'
              : ageCheck.classification === 'adolescent'
                ? bn
                  ? 'কিশোর (১৪–১৭)'
                  : 'Adolescent (14–17)'
                : bn
                  ? 'অযাচাইকৃত'
                  : 'Unverified'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="date"
            aria-label={bn ? 'জন্মতারিখ' : 'Date of Birth'}
            value={dobInput}
            max={todayIso}
            onChange={(e) => setDobInput(e.target.value)}
            className="app-input flex-1 min-w-0 tabular-nums [color-scheme:light] dark:[color-scheme:dark]"
          />
          <button
            type="button"
            onClick={() => void handleSaveDob()}
            className="btn-sm shrink-0 rounded-control glossy-subcard px-3 text-[var(--text-primary)]"
          >
            {bn ? 'সংরক্ষণ' : 'Save'}
          </button>
        </div>
        <p className="text-[11px] font-medium text-[var(--text-muted)] leading-snug">
          {sec117Info.note}
        </p>
      </div>

      {/* Active Snapshot Summary */}
      <div className="grid grid-cols-2 gap-2.5 text-xs">
        <div className="rounded-card bg-[var(--bg-surface-2)] p-3 space-y-1">
          <div className="flex items-center justify-between gap-1">
            <span className="font-bold text-[var(--text-muted)] flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {bn ? 'শিফট ও বিরতি' : 'Shift & Break'}
            </span>
            <span
              className={`inline-flex items-center rounded-badge-sm border px-1.5 py-[2px] text-[9px] font-bold leading-[1.2] shrink-0 shadow-[0_1px_2px_rgba(10,12,18,0.12)] ${provenanceBadgeClass(
                activeWorkplaceSettings.shiftProvenance
              )}`}
            >
              {provenanceLabel(activeWorkplaceSettings.shiftProvenance, bn)}
            </span>
          </div>
          {activeWorkplaceSettings.shiftDataStatus === 'configured' ? (
            <p className="font-bold text-[var(--text-primary)] tabular-nums">
              {activeWorkplaceSettings.shiftStart}–{activeWorkplaceSettings.shiftEnd} (
              {activeWorkplaceSettings.normalDailyWorkingHours}h, {activeWorkplaceSettings.breakDurationMinutes}m)
            </p>
          ) : (
            <p className="text-[11px] font-semibold text-[#C85A00] dark:text-[#FCD34D] flex items-center gap-1">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {bn ? 'তথ্য অসম্পূর্ণ (অনুমান করা হয়নি)' : 'Missing info (not assumed)'}
            </p>
          )}
        </div>

        <div className="rounded-card bg-[var(--bg-surface-2)] p-3 space-y-1">
          <div className="flex items-center justify-between gap-1">
            <span className="font-bold text-[var(--text-muted)]">
              {bn ? 'নাস্তা / নাইট বিল' : 'Snack / Night'}
            </span>
            <span
              className={`inline-flex items-center rounded-badge-sm border px-1.5 py-[2px] text-[9px] font-bold leading-[1.2] shrink-0 shadow-[0_1px_2px_rgba(10,12,18,0.12)] ${provenanceBadgeClass(
                activeWorkplaceSettings.snackBillProvenance
              )}`}
            >
              {provenanceLabel(activeWorkplaceSettings.snackBillProvenance, bn)}
            </span>
          </div>
          <p className="font-bold text-[var(--text-primary)] tabular-nums">
            ৳{activeWorkplaceSettings.snackBillAmount ?? '—'} / ৳
            {activeWorkplaceSettings.nightBillAmount ?? '—'}
          </p>
        </div>
      </div>

      {activeWorkplaceSettings.compensation.adhoc_interim_allowance !== null &&
        activeWorkplaceSettings.compensation.adhoc_interim_allowance > 0 && (
          <div className="rounded-control bg-[var(--bg-surface-2)] border-l-2 border-[#FF8A24] p-3 text-xs font-semibold text-[#C85A00] dark:text-[#FF9E44] flex items-start gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              {bn
                ? `অতিরিক্ত/অন্তর্বর্তীকালীন ভাতা (৳${activeWorkplaceSettings.compensation.adhoc_interim_allowance}) মূল বেতন/মহার্ঘ ভাতা থেকে আলাদা রাখা হয়েছে।`
                : `Ad-hoc/interim allowance (৳${activeWorkplaceSettings.compensation.adhoc_interim_allowance}) is kept separate from statutory Basic/DA.`}
            </span>
          </div>
        )}

      {/* Version History */}
      {workplaceSettingsVersions.length > 0 && (
        <div className="space-y-2 pt-1">
          <p className="text-xs font-semibold text-[var(--text-muted)]">
            {bn ? 'তারিখভিত্তিক সংস্করণ ইতিহাস' : 'Effective-Dated History'}
          </p>
          <ul className="divide-y divide-[var(--border-subtle)] text-xs">
            {[...workplaceSettingsVersions].reverse().map((ver) => (
              <li key={ver.id} className="py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-[var(--text-primary)] tabular-nums flex items-center gap-1.5">
                    <span
                      className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#7CE600] dark:bg-[#B8FF35] text-[#0C0E12]"
                      aria-hidden="true"
                    >
                      <Check className="h-2.5 w-2.5 stroke-[3]" />
                    </span>
                    <span>
                      {formatDateLocalized(ver.effective_from, language)}
                      {ver.effective_to ? ` → ${formatDateLocalized(ver.effective_to, language)}` : bn ? ' → চলমান' : ' → Current'}
                    </span>
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] truncate">
                    {ver.shift_start && ver.shift_end
                      ? `${ver.shift_start}–${ver.shift_end}`
                      : bn
                        ? 'শিফট অনির্ধারিত'
                        : 'Shift unset'}{' '}
                    · ৳{ver.allowances.snack_bill_amount ?? '—'}/৳{ver.allowances.night_bill_amount ?? '—'}
                    {ver.compensation.base_salary != null
                      ? ` · ${bn ? 'বেতন' : 'Sal'} ৳${ver.compensation.base_salary}`
                      : ''}
                    {ver.compensation.custom_ot_rate != null
                      ? ` · OT ৳${ver.compensation.custom_ot_rate}`
                      : ''}
                    {ver.compensation.attendance_bonus != null && ver.compensation.attendance_bonus > 0
                      ? ` · ${bn ? 'বোনাস' : 'Bonus'} ৳${ver.compensation.attendance_bonus}`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const res = deleteWorkplaceSettingsVersion(ver.id);
                    if (res && !res.ok) {
                      toast.error(
                        res.reason === 'overlaps_locked_payslip'
                          ? bn
                            ? `লক করা পে-স্লিপ (${(res.lockedPaySlipMonths ?? []).join(', ')}) থাকায় এই নিয়মটি মুছা যাবে না।`
                            : `Cannot delete: overlaps locked pay slip month(s): ${(res.lockedPaySlipMonths ?? []).join(', ')}.`
                          : bn
                            ? `এই নিয়মটি ${res.blockedByReferences ?? 0}টি সংরক্ষিত ওভারটাইম রেকর্ডের সাথে যুক্ত থাকায় মুছা যাবে না।`
                            : `Cannot delete: referenced by ${res.blockedByReferences ?? 0} historical overtime record(s).`
                      );
                    }
                  }}
                  aria-label={bn ? 'মুছুন' : 'Delete'}
                  className="p-2 rounded-control text-[var(--text-muted)] hover:text-[#FF4545]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Add / Edit Date-Effective Rule Sheet */}
      <BottomSheet
        isOpen={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={bn ? 'তারিখভিত্তিক কর্মক্ষেত্রের নিয়ম' : 'Date-Effective Workplace Rule'}
        historyId="workplace-settings-sheet"
        onRestore={() => setSheetOpen(true)}
      >
        <form onSubmit={handleSaveVersion} className="space-y-3.5">
          {!editingId && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={effectiveFrom === nextMonthStart}
                onClick={() => setEffectiveFrom(nextMonthStart)}
                className={`rounded-control border px-2.5 py-2 text-left text-[11px] font-bold transition-colors flex items-center gap-2 ${
                  effectiveFrom === nextMonthStart
                    ? 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'border-transparent bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)]/85 hover:text-[var(--text-primary)]'
                }`}
              >
                {effectiveFrom === nextMonthStart ? (
                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#7CE600] dark:bg-[#B8FF35] text-[#0C0E12]"
                    aria-hidden="true"
                  >
                    <Check className="h-3 w-3 stroke-[3]" />
                  </span>
                ) : (
                  <span
                    className="h-5 w-5 shrink-0 rounded-full border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-surface)]"
                    aria-hidden="true"
                  />
                )}
                <span className="truncate">
                  {bn ? `আগামী মাস (${formatDateLocalized(nextMonthStart, language)})` : `Next Month (${formatDateLocalized(nextMonthStart, language)})`}
                </span>
              </button>
              <button
                type="button"
                disabled={isCurrentMonthLocked}
                aria-pressed={effectiveFrom === currentMonthStart}
                onClick={() => setEffectiveFrom(currentMonthStart)}
                className={`rounded-control border px-2.5 py-2 text-left text-[11px] font-bold transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed ${
                  effectiveFrom === currentMonthStart
                    ? 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'border-transparent bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)]/85 hover:text-[var(--text-primary)]'
                }`}
              >
                {effectiveFrom === currentMonthStart ? (
                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#7CE600] dark:bg-[#B8FF35] text-[#0C0E12]"
                    aria-hidden="true"
                  >
                    <Check className="h-3 w-3 stroke-[3]" />
                  </span>
                ) : (
                  <span
                    className="h-5 w-5 shrink-0 rounded-full border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-surface)]"
                    aria-hidden="true"
                  />
                )}
                <span className="truncate">
                  {bn ? `বর্তমান মাস (${formatDateLocalized(currentMonthStart, language)})` : `Current Month (${formatDateLocalized(currentMonthStart, language)})`}
                </span>
              </button>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col justify-end">
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug">
                {bn ? 'কার্যকর শুরু' : 'Effective From'}
              </label>
              <input
                type="date"
                required
                value={effectiveFrom}
                onChange={(e) => setEffectiveFrom(e.target.value)}
                className="app-input tabular-nums [color-scheme:light] dark:[color-scheme:dark]"
              />
            </div>
            <div className="flex flex-col justify-end">
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug">
                {bn ? 'কার্যকর শেষ (ঐচ্ছিক)' : 'Effective To (optional)'}
              </label>
              <input
                type="date"
                value={effectiveTo}
                onChange={(e) => setEffectiveTo(e.target.value)}
                className="app-input tabular-nums [color-scheme:light] dark:[color-scheme:dark]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col justify-end">
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug">
                {bn ? 'শিফট শুরু' : 'Shift Start'}
              </label>
              <input
                type="time"
                value={shiftStart}
                onChange={(e) => setShiftStart(e.target.value)}
                className="app-input tabular-nums [color-scheme:light] dark:[color-scheme:dark]"
              />
            </div>
            <div className="flex flex-col justify-end">
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug">
                {bn ? 'শিফট শেষ' : 'Shift End'}
              </label>
              <input
                type="time"
                value={shiftEnd}
                onChange={(e) => setShiftEnd(e.target.value)}
                className="app-input tabular-nums [color-scheme:light] dark:[color-scheme:dark]"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="flex flex-col justify-end">
              <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1 leading-snug">
                {bn ? 'দৈনিক ঘণ্টা' : 'Daily Hours'}
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="24"
                  value={normalHours}
                  onChange={(e) => setNormalHours(e.target.value)}
                  placeholder="8"
                  className={`app-input pr-9 tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                />
                {hasFilledValue(normalHours) && <FilledCheckBadge />}
              </div>
            </div>
            <div className="flex flex-col justify-end">
              <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1 leading-snug">
                {bn ? 'বিরতি (মিনিট)' : 'Break (min)'}
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="0"
                  max="240"
                  value={breakMinutes}
                  onChange={(e) => setBreakMinutes(e.target.value)}
                  placeholder="60"
                  className={`app-input pr-9 tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                />
                {hasFilledValue(breakMinutes) && <FilledCheckBadge />}
              </div>
            </div>
            <div className="min-w-0 flex flex-col justify-end">
              <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1 leading-snug">
                {bn ? 'বিরতির ধরন' : 'Break Pay'}
              </label>
              <ModernSelect
                ariaLabel={bn ? 'বিরতির ধরন' : 'Break Pay'}
                value={breakPaid}
                onChange={(v) => setBreakPaid(v as 'unknown' | 'paid' | 'unpaid')}
                options={[
                  { value: 'unknown', label: bn ? 'অজানা' : 'Unknown' },
                  { value: 'paid', label: bn ? 'সবেতন' : 'Paid' },
                  { value: 'unpaid', label: bn ? 'অবৈতনিক' : 'Unpaid' },
                ]}
                menuMinWidth={130}
                className="w-full min-w-0"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
              {bn ? 'সাপ্তাহিক ছুটির দিন' : 'Weekly Off-Day'}
            </label>
            <ModernSelect
              ariaLabel={bn ? 'সাপ্তাহিক ছুটির দিন' : 'Weekly Off-Day'}
              value={String(weeklyOffDay)}
              onChange={(v) => setWeeklyOffDay(Number(v))}
              options={weekdayOptions}
              menuMinWidth={180}
              className="w-full"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col justify-end">
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug">
                {bn ? 'নাস্তা বিল (৳)' : 'Snack Bill (৳)'}
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="0"
                  value={snackAmount}
                  onChange={(e) => setSnackAmount(e.target.value)}
                  className={`app-input pr-9 tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                />
                {hasFilledValue(snackAmount) && <FilledCheckBadge />}
              </div>
            </div>
            <div className="flex flex-col justify-end">
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug">
                {bn ? 'নাইট বিল (৳)' : 'Night Bill (৳)'}
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="0"
                  value={nightAmount}
                  onChange={(e) => setNightAmount(e.target.value)}
                  className={`app-input pr-9 tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                />
                {hasFilledValue(nightAmount) && <FilledCheckBadge />}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col justify-end">
              <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1 leading-snug">
                {bn ? 'নাস্তা বিলের শর্ত' : 'Snack Trigger'}
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={snackCondition}
                  onChange={(e) => setSnackCondition(e.target.value)}
                  placeholder={bn ? 'যেমন: রাত ৮টার পর' : 'e.g. after 8 PM'}
                  className="app-input pr-9"
                />
                {hasFilledValue(snackCondition) && <FilledCheckBadge />}
              </div>
            </div>
            <div className="flex flex-col justify-end">
              <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1 leading-snug">
                {bn ? 'নাইট বিলের শর্ত' : 'Night Trigger'}
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={nightCondition}
                  onChange={(e) => setNightCondition(e.target.value)}
                  placeholder={bn ? 'যেমন: রাত ১০টার পর' : 'e.g. after 10 PM'}
                  className="app-input pr-9"
                />
                {hasFilledValue(nightCondition) && <FilledCheckBadge />}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[var(--border-subtle)]">
            <div className="flex flex-col justify-end">
              <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1 leading-snug">
                {bn ? 'অন্তর্বর্তীকালীন ভাতা (৳)' : 'Ad-hoc Allowance (৳)'}
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="0"
                  value={adhocAllowance}
                  onChange={(e) => setAdhocAllowance(e.target.value)}
                  className={`app-input pr-9 tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                />
                {hasFilledValue(adhocAllowance) && <FilledCheckBadge />}
              </div>
            </div>
            <div className="flex flex-col justify-end">
              <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1 leading-snug">
                {bn ? 'ভাতার বিবরণ' : 'Allowance Label'}
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={adhocLabel}
                  onChange={(e) => setAdhocLabel(e.target.value)}
                  className="app-input pr-9"
                />
                {hasFilledValue(adhocLabel) && <FilledCheckBadge />}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
              {bn ? 'উৎস / নোট (ঐচ্ছিক)' : 'Source / Note (optional)'}
            </label>
            <div className="relative">
              <input
                type="text"
                value={sourceNote}
                onChange={(e) => setSourceNote(e.target.value)}
                className="app-input pr-9"
              />
              {hasFilledValue(sourceNote) && <FilledCheckBadge />}
            </div>
          </div>

          <p className="text-[11px] font-medium text-[var(--text-muted)]">
            {bn
              ? 'নতুন কার্যকর তারিখ দিলে পুরোনো হিসাব ও লক করা পে-স্লিপ অপরিবর্তিত থাকে।'
              : 'Saving with a new effective date never alters historical logs or locked pay slips.'}
          </p>

          <button
            type="submit"
            className="btn-md w-full liquid-neon-btn"
          >
            {bn ? 'নিয়ম সংরক্ষণ করুন' : 'Save Effective Rule'}
          </button>
        </form>
      </BottomSheet>
    </motion.section>
  );
};
