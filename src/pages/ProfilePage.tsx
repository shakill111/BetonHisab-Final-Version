import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { Briefcase, Check, ChevronRight, Droplets, Pencil, Scale, UserRound } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { BottomSheet } from '../components/BottomSheet';
import { DigitalIdCard } from '../components/DigitalIdCard';
import { InfoHintButton } from '../components/InfoHintButton';
import { ModernSelect, type ModernSelectOption } from '../components/ModernSelect';
import { useApp } from '../context/AppContext';
import {
  BLOOD_GROUPS,
  RMG_DESIGNATIONS,
  WAGE_SCHEDULES_METADATA,
  getDefaultDesignationIdForGrade,
  getGradesForSchedule,
  resolveDesignationLabel,
} from '../data/rmgReference';
import type { BloodGroup, WageScheduleId } from '../types/rmg';
import {
  DEFAULT_NIGHT_BILL_BDT,
  DEFAULT_SNACK_BILL_BDT,
  calculateGrossFromGrade,
  calculateHourlyOtRate,
} from '../utils/calculations';
import {
  formatCurrencyBDT,
  formatDateLocalized,
  formatNumberLocalized,
  formatServiceTenure,
  getTodayIsoDate,
  toBengaliDigits,
} from '../utils/dateHelpers';

const CUSTOM_DESIGNATION_KEY = '__custom__';

const OptionalBadge: React.FC<{ label: string }> = ({ label }) => (
  <span className="inline-flex items-center rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-1 py-[1px] text-[9px] font-semibold text-[var(--text-muted)] leading-none shrink-0">
    {label}
  </span>
);

const FilledCheckBadge: React.FC<{ positionClass?: string }> = ({
  positionClass = 'top-1/2 -translate-y-1/2 right-2.5',
}) => (
  <span
    className={`pointer-events-none absolute ${positionClass} flex h-4 w-4 items-center justify-center rounded-full bg-[#75E900] dark:bg-[#B8FF35] text-[#090D0A]`}
    aria-hidden="true"
  >
    <Check className="h-2.5 w-2.5 stroke-[3]" />
  </span>
);

const ProfileSkeleton: React.FC = () => (
  <div className="space-y-4 animate-pulse" aria-hidden="true">
    <div className="h-56 rounded-3xl bg-[var(--bg-surface-2)]" />
    <div className="h-44 rounded-3xl bg-[var(--bg-surface-2)]" />
    <div className="h-52 rounded-3xl bg-[var(--bg-surface-2)]" />
  </div>
);

export const ProfilePage: React.FC = () => {
  const { t } = useTranslation();
  const {
    user,
    language,
    profile,
    activeGrade,
    companies,
    updateProfile,
  } = useApp();

  const [personalEditOpen, setPersonalEditOpen] = useState(false);
  const [jobEditOpen, setJobEditOpen] = useState(false);

  // Personal Details form state
  const [fullName, setFullName] = useState(profile.full_name);
  const [bloodGroup, setBloodGroup] = useState<string>(profile.blood_group ?? '');
  const [height, setHeight] = useState(profile.height ?? '');
  const [weight, setWeight] = useState(profile.weight != null ? String(profile.weight) : '');
  const [address, setAddress] = useState(profile.address ?? '');
  const [emergencyName, setEmergencyName] = useState(profile.emergency_contact_name ?? '');
  const [emergencyPhone, setEmergencyPhone] = useState(profile.emergency_contact_phone ?? '');

  // Job Details form state
  const [workerId, setWorkerId] = useState(profile.worker_id);
  const [joinDate, setJoinDate] = useState(profile.join_date);
  const [companyId, setCompanyId] = useState(profile.company_id ?? '');
  const [branch, setBranch] = useState(profile.branch);
  const [wageScheduleId, setWageScheduleId] = useState<WageScheduleId>(
    profile.wage_schedule_id ?? 'rmg-2026'
  );
  const [gradeId, setGradeId] = useState(profile.grade_id ?? activeGrade.id);
  const [designationChoice, setDesignationChoice] = useState<string>(() => {
    const raw = profile.designation ?? getDefaultDesignationIdForGrade(profile.grade_id);
    return RMG_DESIGNATIONS.some((d) => d.id === raw) ? raw : CUSTOM_DESIGNATION_KEY;
  });
  const [customDesignation, setCustomDesignation] = useState<string>(() => {
    const raw = profile.designation ?? '';
    return raw && !RMG_DESIGNATIONS.some((d) => d.id === raw) ? raw : '';
  });
  const [baseSalary, setBaseSalary] = useState(String(profile.base_salary));
  const [customOtRate, setCustomOtRate] = useState(
    profile.custom_ot_rate != null ? String(profile.custom_ot_rate) : ''
  );
  const [snackBillRate, setSnackBillRate] = useState(
    String(profile.snack_bill_rate ?? DEFAULT_SNACK_BILL_BDT)
  );
  const [nightBillRate, setNightBillRate] = useState(
    String(profile.night_bill_rate ?? DEFAULT_NIGHT_BILL_BDT)
  );
  const [targetBonus, setTargetBonus] = useState(String(profile.target_bonus));
  const [attendanceBonus, setAttendanceBonus] = useState(String(profile.attendance_bonus));

  const selectedCompany = useMemo(
    () => companies.find((c) => c.id === profile.company_id) ?? companies[0],
    [companies, profile.company_id]
  );

  const formCompany = useMemo(
    () => companies.find((c) => c.id === companyId) ?? companies[0],
    [companies, companyId]
  );

  const formGrades = useMemo(
    () => getGradesForSchedule(wageScheduleId),
    [wageScheduleId]
  );

  const gradeName =
    language === 'bn' && activeGrade.grade_name_bn
      ? activeGrade.grade_name_bn
      : activeGrade.grade_name;

  const designationDisplay = useMemo(
    () => resolveDesignationLabel(profile.designation, profile.grade_id, language),
    [language, profile.designation, profile.grade_id]
  );

  const activeScheduleMeta = WAGE_SCHEDULES_METADATA['rmg-2026'];
  const formScheduleMeta = WAGE_SCHEDULES_METADATA[wageScheduleId];

  const effectiveOtRate = useMemo(
    () =>
      calculateHourlyOtRate(
        activeGrade.basic_wage,
        profile.custom_ot_rate,
        profile.dearness_allowance ?? 0
      ),
    [activeGrade.basic_wage, profile.custom_ot_rate, profile.dearness_allowance]
  );

  const openPersonalEditSheet = () => {
    setFullName(profile.full_name);
    setBloodGroup(profile.blood_group ?? '');
    setHeight(profile.height ?? '');
    setWeight(profile.weight != null ? String(profile.weight) : '');
    setAddress(profile.address ?? '');
    setEmergencyName(profile.emergency_contact_name ?? '');
    setEmergencyPhone(profile.emergency_contact_phone ?? '');
    setPersonalEditOpen(true);
  };

  const openJobEditSheet = () => {
    const curSchedule: WageScheduleId = 'rmg-2026';
    const available2026Grades = getGradesForSchedule(curSchedule);
    const resolvedGradeId = available2026Grades.some((g) => g.id === profile.grade_id)
      ? (profile.grade_id as string)
      : available2026Grades[available2026Grades.length - 1]?.id ?? activeGrade.id;
    const rawDesig = profile.designation ?? getDefaultDesignationIdForGrade(resolvedGradeId);
    const isPreset = RMG_DESIGNATIONS.some((d) => d.id === rawDesig);

    setWorkerId(profile.worker_id);
    setJoinDate(profile.join_date);
    setCompanyId(profile.company_id ?? companies[0]?.id ?? '');
    setBranch(profile.branch);
    setWageScheduleId(curSchedule);
    setGradeId(resolvedGradeId);
    setDesignationChoice(isPreset ? rawDesig : CUSTOM_DESIGNATION_KEY);
    setCustomDesignation(isPreset ? '' : rawDesig);
    setBaseSalary(String(profile.base_salary));
    setCustomOtRate(profile.custom_ot_rate != null ? String(profile.custom_ot_rate) : '');
    setSnackBillRate(String(profile.snack_bill_rate ?? DEFAULT_SNACK_BILL_BDT));
    setNightBillRate(String(profile.night_bill_rate ?? DEFAULT_NIGHT_BILL_BDT));
    setTargetBonus(String(profile.target_bonus));
    setAttendanceBonus(String(profile.attendance_bonus));
    setJobEditOpen(true);
  };

  const handleScheduleChange = (nextSched: string) => {
    const typed: WageScheduleId = nextSched === 'rmg-2026' ? 'rmg-2026' : 'rmg-2026';
    setWageScheduleId(typed);
    const nextGrades = getGradesForSchedule(typed);
    const chosen = nextGrades.find((g) => g.id === gradeId) ?? nextGrades[nextGrades.length - 1];
    if (chosen) {
      setGradeId(chosen.id);
      setBaseSalary(String(calculateGrossFromGrade(chosen)));
    }
  };

  const handleEditGradeChange = (nextGradeId: string) => {
    setGradeId(nextGradeId);
    const chosen = formGrades.find((g) => g.id === nextGradeId);
    if (chosen) {
      setBaseSalary(String(calculateGrossFromGrade(chosen)));
    }
    // Auto-select matching default Designation when Grade changes (user can freely override anytime)
    const suggestedDesignation = getDefaultDesignationIdForGrade(nextGradeId);
    setDesignationChoice(suggestedDesignation);
    setCustomDesignation('');
  };

  const handleSavePersonalDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;

    const trimmedWeight = weight.trim();
    const numericWeight = trimmedWeight === '' ? null : Number(trimmedWeight);
    const parsedWeight =
      numericWeight != null && Number.isFinite(numericWeight) && numericWeight > 0
        ? Math.round(numericWeight * 10) / 10
        : null;

    await updateProfile({
      full_name: fullName.trim(),
      blood_group: (bloodGroup as BloodGroup | '') || '',
      height: height.trim(),
      weight: parsedWeight,
      address: address.trim(),
      emergency_contact_name: emergencyName.trim(),
      emergency_contact_phone: emergencyPhone.trim(),
    });

    toast.success(t('profile.savedToast'));
    setPersonalEditOpen(false);
  };

  const handleSaveJobDetails = async (e: React.FormEvent) => {
    e.preventDefault();

    const parsedOt = customOtRate.trim() === '' ? null : Math.max(0, Number(customOtRate) || 0);
    const finalDesignation =
      designationChoice === CUSTOM_DESIGNATION_KEY
        ? customDesignation.trim() || getDefaultDesignationIdForGrade(gradeId)
        : designationChoice;

    await updateProfile({
      worker_id: workerId.trim() || profile.worker_id,
      join_date: joinDate || profile.join_date,
      company_id: companyId || null,
      branch,
      wage_schedule_id: wageScheduleId,
      grade_id: gradeId || null,
      designation: finalDesignation,
      base_salary: Math.max(0, Number(baseSalary) || profile.base_salary),
      custom_ot_rate: parsedOt,
      snack_bill_rate: Math.max(0, Number(snackBillRate) || 0),
      night_bill_rate: Math.max(0, Number(nightBillRate) || 0),
      target_bonus: Math.max(0, Number(targetBonus) || 0),
      attendance_bonus: Math.max(0, Number(attendanceBonus) || 0),
    });

    toast.success(t('profile.savedToast'));
    setJobEditOpen(false);
  };

  const companyOptions = useMemo<ModernSelectOption[]>(
    () =>
      companies.map((c) => ({
        value: c.id,
        label: c.name,
        subtitle: c.branches.join(' · '),
      })),
    [companies]
  );

  const branchOptions = useMemo<ModernSelectOption[]>(
    () =>
      (formCompany?.branches ?? []).map((b) => ({
        value: b,
        label: b,
      })),
    [formCompany]
  );

  const scheduleOptions = useMemo<ModernSelectOption[]>(
    () => [
      {
        value: 'rmg-2026',
        label:
          language === 'bn'
            ? WAGE_SCHEDULES_METADATA['rmg-2026'].label_bn
            : WAGE_SCHEDULES_METADATA['rmg-2026'].label_en,
        subtitle:
          language === 'bn'
            ? 'কার্যকর: ১ ডিসেম্বর ২০২৬'
            : 'Effective: Dec 1, 2026',
        badge: '2026',
      },
    ],
    [language]
  );

  const gradeOptions = useMemo<ModernSelectOption[]>(
    () =>
      formGrades.map((g) => ({
        value: g.id,
        label: language === 'bn' && g.grade_name_bn ? g.grade_name_bn : g.grade_name,
        subtitle: `${t('salary.basicWage')}: ${formatCurrencyBDT(g.basic_wage, language)} · ${t('salary.grossBase')}: ${formatCurrencyBDT(calculateGrossFromGrade(g), language)}`,
      })),
    [formGrades, language, t]
  );

  const designationOptions = useMemo<ModernSelectOption[]>(
    () => [
      ...RMG_DESIGNATIONS.map((d) => ({
        value: d.id,
        label: language === 'bn' ? d.label_bn : d.label_en,
        subtitle: language === 'bn' ? d.category_bn : d.category_en,
      })),
      {
        value: CUSTOM_DESIGNATION_KEY,
        label: t('profile.customDesignationOption'),
      },
    ],
    [language, t]
  );

  const bloodGroupOptions = useMemo<ModernSelectOption[]>(
    () => [
      { value: '', label: t('profile.bloodGroupUnset') },
      ...BLOOD_GROUPS.map((bg) => ({
        value: bg,
        label: bg,
      })),
    ],
    [t]
  );

  const serviceTenureText = useMemo(
    () => formatServiceTenure(profile.join_date, language),
    [language, profile.join_date]
  );

  if (!profile.id) {
    return <ProfileSkeleton />;
  }

  const displayWorkerId = profile.worker_id
    ? language === 'bn'
      ? toBengaliDigits(profile.worker_id)
      : profile.worker_id
    : '';

  const displayEmergencyPhone = profile.emergency_contact_phone
    ? language === 'bn'
      ? toBengaliDigits(profile.emergency_contact_phone)
      : profile.emergency_contact_phone
    : '';

  const displayHeight = profile.height?.trim()
    ? language === 'bn'
      ? toBengaliDigits(profile.height.trim())
      : profile.height.trim()
    : '';

  const displayWeight =
    typeof profile.weight === 'number' && Number.isFinite(profile.weight) && profile.weight > 0
      ? `${formatNumberLocalized(profile.weight, language, profile.weight % 1 !== 0 ? 1 : 0)} ${t('profile.weightUnit')}`
      : '';

  const configuredSnack = profile.snack_bill_rate ?? DEFAULT_SNACK_BILL_BDT;
  const configuredNight = profile.night_bill_rate ?? DEFAULT_NIGHT_BILL_BDT;

  return (
    <div className="space-y-4 pb-4">
      <div className="px-1">
        <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text-primary)] leading-tight">
          {t('profile.title')}
        </h1>
      </div>

      {!profile.worker_id?.trim() && (
        <div className="rounded-3xl border border-[#75E900]/45 dark:border-[#B8FF35]/40 bg-[#B8FF35]/10 px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-extrabold text-[var(--text-primary)]">
              {t('profile.incompleteBannerTitle')}
            </p>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)] leading-relaxed">
              {t('profile.incompleteBannerDesc')}
            </p>
          </div>
          <button
            type="button"
            onClick={openJobEditSheet}
            className="min-h-[42px] shrink-0 rounded-2xl liquid-neon-btn px-3.5 py-2 text-xs font-extrabold whitespace-nowrap"
          >
            {t('profile.completeProfileBtn')}
          </button>
        </div>
      )}

      <div className="space-y-4 xl:grid xl:grid-cols-12 xl:gap-5 xl:items-start xl:space-y-0">
        <div className="space-y-4 xl:col-span-5">
          {/* 1. Digital ID Card Hero */}
          <DigitalIdCard
            profile={profile}
            companyName={selectedCompany?.name ?? 'RMG Factory'}
            gradeName={gradeName}
            language={language}
            onUpdatePhoto={async (photoUrl) => {
              await updateProfile({ photo_url: photoUrl });
            }}
          />

          {/* 2. Personal Details Section */}
          <motion.section
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, delay: 0.03 }}
            className="rounded-3xl glossy-card p-5"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-2 min-w-0">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#75E900]/14 dark:bg-[#B8FF35]/14 text-accent-neon">
                  <UserRound className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="flex items-center gap-1.5 min-w-0">
                  <h2 className="text-sm sm:text-base font-extrabold tracking-tight text-[var(--text-primary)] truncate">
                    {t('profile.personalDetailsHeading')}
                  </h2>
                  <InfoHintButton
                    title={t('profile.personalInfoTitle')}
                    body={t('profile.personalInfoBody')}
                    ariaLabel={t('profile.personalInfoTitle')}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={openPersonalEditSheet}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-2xl glossy-subcard px-3.5 py-1.5 text-[13px] font-extrabold text-[var(--text-primary)] hover:border-[#75E900]/50 active:scale-95 transition-all"
              >
                <Pencil className="h-3.5 w-3.5 text-accent-neon" aria-hidden="true" />
                <span>{t('profile.editDetailsBtn')}</span>
              </button>
            </div>

            <dl className="divide-y divide-[var(--border-subtle)] text-sm">
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.fullNameLabel')}</dt>
                <dd className="text-right font-bold text-[var(--text-primary)]">{profile.full_name}</dd>
              </div>

              {user?.email && (
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-xs font-bold text-[var(--text-muted)]">{t('auth.emailLabel')}</dt>
                  <dd className="text-right text-xs font-bold text-[var(--text-secondary)] break-all">
                    {user.email}
                  </dd>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 py-2.5">
                <div className="min-w-0">
                  <dt className="text-[11px] sm:text-xs font-bold text-[var(--text-muted)] truncate">
                    {t('profile.bloodGroupLabel')}
                  </dt>
                  <dd className="mt-1 text-xs font-bold text-[var(--text-primary)] truncate">
                    {profile.blood_group ? (
                      <span className="inline-flex items-center gap-1 text-[#D90429] dark:text-[#FF7B7B] font-extrabold">
                        <Droplets className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{profile.blood_group}</span>
                      </span>
                    ) : (
                      <span className="text-[var(--text-muted)]">{t('profile.notSet')}</span>
                    )}
                  </dd>
                </div>

                <div className="min-w-0 text-center">
                  <dt className="text-[11px] sm:text-xs font-bold text-[var(--text-muted)] truncate">
                    {t('profile.heightLabel')}
                  </dt>
                  <dd className="mt-1 text-xs font-bold text-[var(--text-primary)] tabular-nums truncate">
                    {displayHeight ? (
                      <span>{displayHeight}</span>
                    ) : (
                      <span className="text-[var(--text-muted)]">{t('profile.notSet')}</span>
                    )}
                  </dd>
                </div>

                <div className="min-w-0 text-right">
                  <dt className="text-[11px] sm:text-xs font-bold text-[var(--text-muted)] truncate">
                    {t('profile.weightLabel')}
                  </dt>
                  <dd className="mt-1 text-xs font-bold text-[var(--text-primary)] tabular-nums truncate">
                    {displayWeight ? (
                      <span>{displayWeight}</span>
                    ) : (
                      <span className="text-[var(--text-muted)]">{t('profile.notSet')}</span>
                    )}
                  </dd>
                </div>
              </div>

              <div className="flex items-start justify-between gap-4 py-2.5">
                <dt className="text-xs font-bold text-[var(--text-muted)] shrink-0 pt-0.5">
                  {t('profile.addressLabel')}
                </dt>
                <dd className="text-right text-xs font-bold text-[var(--text-primary)] break-words max-w-[65%]">
                  {profile.address?.trim() ? (
                    <span>{profile.address.trim()}</span>
                  ) : (
                    <span className="text-[var(--text-muted)]">{t('profile.notSet')}</span>
                  )}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.emergencyNameLabel')}</dt>
                <dd className="text-right text-xs font-bold text-[var(--text-primary)]">
                  {profile.emergency_contact_name ? (
                    <span>{profile.emergency_contact_name}</span>
                  ) : (
                    <span className="text-[var(--text-muted)]">{t('profile.notSet')}</span>
                  )}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4 pt-2.5">
                <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.emergencyPhoneLabel')}</dt>
                <dd className="text-right text-xs font-bold text-[var(--text-primary)] tabular-nums">
                  {displayEmergencyPhone ? (
                    <span>{displayEmergencyPhone}</span>
                  ) : (
                    <span className="text-[var(--text-muted)]">{t('profile.notSet')}</span>
                  )}
                </dd>
              </div>
            </dl>
          </motion.section>
        </div>

        {/* 3. Job Details Section */}
        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, delay: 0.06 }}
          className="rounded-3xl glossy-card p-5 xl:col-span-7"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#FF8A24]/14 text-[#C85A00] dark:text-[#FF8A24]">
                <Briefcase className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 className="text-sm sm:text-base font-extrabold tracking-tight text-[var(--text-primary)] truncate">
                {t('profile.jobDetailsHeading')}
              </h2>
            </div>
            <button
              type="button"
              onClick={openJobEditSheet}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-2xl glossy-subcard px-3.5 py-1.5 text-[13px] font-extrabold text-[var(--text-primary)] hover:border-[#75E900]/50 active:scale-95 transition-all"
            >
              <Pencil className="h-3.5 w-3.5 text-accent-neon" aria-hidden="true" />
              <span>{t('profile.editDetailsBtn')}</span>
            </button>
          </div>

          <dl className="divide-y divide-[var(--border-subtle)] text-sm">
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.workerId')}</dt>
              <dd className="text-right font-bold text-[var(--text-primary)] tabular-nums">
                {displayWorkerId || <span className="text-[var(--text-muted)]">{t('profile.notSet')}</span>}
              </dd>
            </div>

            <div className="flex items-start justify-between gap-4 py-2.5">
              <dt className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-muted)] pt-0.5">
                <span>{t('profile.joinDate')}</span>
                <InfoHintButton
                  title={t('profile.joinDateInfoTitle')}
                  body={t('profile.joinDateInfoBody')}
                  ariaLabel={t('profile.joinDateInfoTitle')}
                />
              </dt>
              <dd className="text-right">
                <div className="font-bold text-[var(--text-primary)] tabular-nums">
                  {formatDateLocalized(profile.join_date, language)}
                </div>
                {serviceTenureText && (
                  <div className="mt-0.5 text-[11px] font-semibold text-accent-neon tabular-nums">
                    {t('profile.serviceTenureLabel')}: {serviceTenureText}
                  </div>
                )}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.designationLabel')}</dt>
              <dd className="text-right font-bold text-accent-neon">{designationDisplay}</dd>
            </div>

            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.factory')}</dt>
              <dd className="text-right font-bold text-[var(--text-primary)]">
                {profile.branch ? `${selectedCompany?.name ?? ''} · ${profile.branch}` : (selectedCompany?.name ?? t('profile.notSet'))}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.wageSchedule')}</dt>
              <dd className="text-right text-xs font-bold text-[var(--text-primary)]">
                {language === 'bn' ? activeScheduleMeta.label_bn : activeScheduleMeta.label_en}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.grade')}</dt>
              <dd className="text-right font-bold text-[var(--text-primary)]">{gradeName}</dd>
            </div>

            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.baseSalaryField')}</dt>
              <dd className="text-right font-extrabold text-[var(--text-primary)] tabular-nums">
                {formatCurrencyBDT(profile.base_salary, language)}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.customOtField')}</dt>
              <dd className="text-right font-bold text-accent-neon tabular-nums">
                {formatCurrencyBDT(effectiveOtRate, language, 2)}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-xs font-bold text-[var(--text-muted)]">
                {t('profile.factoryPolicyHeading')}
              </dt>
              <dd className="text-right text-xs font-bold text-[var(--text-primary)] tabular-nums">
                {formatCurrencyBDT(configuredSnack, language)} / {formatCurrencyBDT(configuredNight, language)}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-xs font-bold text-[var(--text-muted)]">
                {t('profile.attendanceBonusLabel')}
              </dt>
              <dd className="text-right font-bold text-[var(--text-primary)] tabular-nums">
                {formatCurrencyBDT(profile.attendance_bonus, language)}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-4 pt-2.5">
              <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.targetBonusField')}</dt>
              <dd className="text-right font-bold text-[var(--text-primary)] tabular-nums">
                {formatCurrencyBDT(profile.target_bonus, language)}
              </dd>
            </div>
          </dl>

          <div className="mt-4 pt-3 border-t border-[var(--border-subtle)]">
            <Link
              to="/settlement"
              className="w-full min-h-[46px] rounded-2xl glossy-subcard px-3.5 py-2.5 flex items-center justify-between gap-2.5 hover:border-[#75E900]/50 active:scale-[0.99] transition-all"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#090D0A] text-[#B8FF35] border border-[#B8FF35]/30">
                  <Scale className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="text-xs sm:text-[13px] font-extrabold text-[var(--text-primary)] truncate">
                  {t('settlement.openFromProfileBtn')}
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
            </Link>
          </div>
        </motion.section>
      </div>

      {/* BottomSheet: Edit Personal Details */}
      <BottomSheet
        isOpen={personalEditOpen}
        onClose={() => setPersonalEditOpen(false)}
        title={t('profile.editPersonalTitle')}
        historyId="profile-personal-edit"
        onRestore={openPersonalEditSheet}
      >
        <form onSubmit={handleSavePersonalDetails} className="space-y-3.5">
          <div>
            <label htmlFor="edit-name" className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
              {t('profile.fullNameLabel')}
            </label>
            <div className="relative">
              <input
                id="edit-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="app-input pr-9"
              />
              {fullName.trim().length > 0 && <FilledCheckBadge />}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div className="flex flex-col justify-between min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                <label
                  htmlFor="edit-blood-group"
                  className="text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] leading-tight"
                >
                  {t('profile.bloodGroupLabel')}
                </label>
                <OptionalBadge label={t('profile.optionalTag')} />
              </div>
              <ModernSelect
                id="edit-blood-group"
                value={bloodGroup}
                onChange={setBloodGroup}
                options={bloodGroupOptions}
                ariaLabel={t('profile.bloodGroupLabel')}
                showSelectedCheck
              />
            </div>

            <div className="flex flex-col justify-between min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                <label
                  htmlFor="edit-height"
                  className="text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] leading-tight"
                >
                  {t('profile.heightLabel')}
                </label>
                <OptionalBadge label={t('profile.optionalTag')} />
              </div>
              <div className="relative">
                <input
                  id="edit-height"
                  type="text"
                  value={height}
                  onChange={(e) => setHeight(e.target.value)}
                  placeholder={t('profile.heightPlaceholder')}
                  className="app-input pr-8"
                />
                {height.trim().length > 0 && <FilledCheckBadge />}
              </div>
            </div>

            <div className="flex flex-col justify-between min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                <label
                  htmlFor="edit-weight"
                  className="text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] leading-tight"
                >
                  {t('profile.weightLabel')}
                </label>
                <OptionalBadge label={t('profile.optionalTag')} />
              </div>
              <div className="relative">
                <input
                  id="edit-weight"
                  type="number"
                  min="1"
                  max="300"
                  step="0.5"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  placeholder={t('profile.weightPlaceholder')}
                  className="app-input pr-8 tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                {weight.trim() !== '' && Number(weight) > 0 && <FilledCheckBadge />}
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label htmlFor="edit-address" className="text-xs font-bold text-[var(--text-secondary)]">
                {t('profile.addressLabel')}
              </label>
              <OptionalBadge label={t('profile.optionalTag')} />
            </div>
            <div className="relative">
              <textarea
                id="edit-address"
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={t('profile.addressPlaceholder')}
                className="app-input min-h-[72px] resize-none pr-9"
              />
              {address.trim().length > 0 && <FilledCheckBadge positionClass="top-3 right-2.5" />}
            </div>
          </div>

          <div className="border-t border-[var(--border-subtle)] pt-3">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-2">
              {t('profile.emergencyHeading')}
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="edit-emergency-name"
                    className="text-xs font-bold text-[var(--text-secondary)]"
                  >
                    {t('profile.emergencyNameLabel')}
                  </label>
                  <OptionalBadge label={t('profile.optionalTag')} />
                </div>
                <div className="relative">
                  <input
                    id="edit-emergency-name"
                    type="text"
                    value={emergencyName}
                    onChange={(e) => setEmergencyName(e.target.value)}
                    className="app-input pr-9"
                  />
                  {emergencyName.trim().length > 0 && <FilledCheckBadge />}
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="edit-emergency-phone"
                    className="text-xs font-bold text-[var(--text-secondary)]"
                  >
                    {t('profile.emergencyPhoneLabel')}
                  </label>
                  <OptionalBadge label={t('profile.optionalTag')} />
                </div>
                <div className="relative">
                  <input
                    id="edit-emergency-phone"
                    type="tel"
                    value={emergencyPhone}
                    onChange={(e) => setEmergencyPhone(e.target.value)}
                    placeholder="017XX-XXXXXX"
                    className="app-input pr-9 tabular-nums"
                  />
                  {emergencyPhone.trim().length > 0 && <FilledCheckBadge />}
                </div>
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="w-full min-h-[48px] rounded-2xl liquid-neon-btn px-4 py-3 text-sm font-extrabold"
          >
            {t('profile.saveProfile')}
          </button>
        </form>
      </BottomSheet>

      {/* BottomSheet: Edit Job Details */}
      <BottomSheet
        isOpen={jobEditOpen}
        onClose={() => setJobEditOpen(false)}
        title={t('profile.editJobTitle')}
        historyId="profile-job-edit"
        onRestore={openJobEditSheet}
      >
        <form onSubmit={handleSaveJobDetails} className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="edit-worker-id"
                className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
              >
                {t('profile.workerId')}
              </label>
              <div className="relative">
                <input
                  id="edit-worker-id"
                  type="text"
                  value={workerId}
                  onChange={(e) => setWorkerId(e.target.value)}
                  required
                  className="app-input pr-9 tabular-nums"
                />
                {workerId.trim().length > 0 && <FilledCheckBadge />}
              </div>
            </div>

            <div>
              <label
                htmlFor="edit-join-date"
                className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
              >
                {t('profile.joinDate')}
              </label>
              <div className="relative">
                <input
                  id="edit-join-date"
                  type="date"
                  value={joinDate}
                  max={getTodayIsoDate()}
                  onChange={(e) => setJoinDate(e.target.value)}
                  required
                  className="app-input pr-14 tabular-nums dark:[color-scheme:dark]"
                />
                {joinDate.trim().length > 0 && (
                  <FilledCheckBadge positionClass="top-1/2 -translate-y-1/2 right-9" />
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="edit-factory"
                className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
              >
                {t('profile.factory')}
              </label>
              <ModernSelect
                id="edit-factory"
                value={companyId}
                onChange={(nextId) => {
                  setCompanyId(nextId);
                  const comp = companies.find((c) => c.id === nextId);
                  if (comp?.branches[0]) {
                    setBranch(comp.branches[0]);
                  }
                }}
                options={companyOptions}
                searchable
                searchPlaceholder={t('onboarding.searchCompanyPlaceholder')}
                emptyText={t('onboarding.noCompanyFound')}
                ariaLabel={t('profile.factory')}
                showSelectedCheck
              />
            </div>

            <div>
              <label
                htmlFor="edit-branch"
                className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
              >
                {t('profile.branch')}
              </label>
              <ModernSelect
                id="edit-branch"
                value={branch}
                onChange={setBranch}
                options={branchOptions}
                ariaLabel={t('profile.branch')}
                showSelectedCheck
              />
            </div>
          </div>

          {/* Wage Schedule Switcher */}
          <div>
            <label
              htmlFor="edit-schedule"
              className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
            >
              {t('profile.wageSchedule')}
            </label>
            <ModernSelect
              id="edit-schedule"
              value={wageScheduleId}
              onChange={handleScheduleChange}
              options={scheduleOptions}
              ariaLabel={t('profile.wageSchedule')}
              showSelectedCheck
            />
            <p className="mt-1 text-[11px] font-medium text-[var(--text-muted)] leading-snug">
              {language === 'bn' ? formScheduleMeta.source_bn : formScheduleMeta.source_en}
            </p>
          </div>

          {/* Separate Wage Grade & Designation with Auto-Sync + (i) Info Buttons */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="flex items-center gap-1.5 mb-1">
                <label
                  htmlFor="edit-grade"
                  className="text-xs font-bold text-[var(--text-secondary)]"
                >
                  {t('profile.grade')}
                </label>
                <InfoHintButton
                  title={t('profile.gradeInfoTitle')}
                  body={t('profile.gradeInfoBody')}
                  ariaLabel={t('profile.gradeInfoTitle')}
                />
              </div>
              <ModernSelect
                id="edit-grade"
                value={gradeId}
                onChange={handleEditGradeChange}
                options={gradeOptions}
                ariaLabel={t('profile.grade')}
                showSelectedCheck
              />
            </div>

            <div>
              <div className="flex items-center gap-1.5 mb-1">
                <label
                  htmlFor="edit-designation"
                  className="text-xs font-bold text-[var(--text-secondary)]"
                >
                  {t('profile.designationLabel')}
                </label>
                <InfoHintButton
                  title={t('profile.designationInfoTitle')}
                  body={t('profile.designationInfoBody')}
                  ariaLabel={t('profile.designationInfoTitle')}
                />
              </div>
              <ModernSelect
                id="edit-designation"
                value={designationChoice}
                onChange={setDesignationChoice}
                options={designationOptions}
                searchable
                searchPlaceholder={t('profile.designationLabel')}
                ariaLabel={t('profile.designationLabel')}
                showSelectedCheck
              />
            </div>
          </div>

          {designationChoice === CUSTOM_DESIGNATION_KEY && (
            <div>
              <label
                htmlFor="edit-custom-designation"
                className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
              >
                {t('profile.customDesignationLabel')}
              </label>
              <div className="relative">
                <input
                  id="edit-custom-designation"
                  type="text"
                  value={customDesignation}
                  onChange={(e) => setCustomDesignation(e.target.value)}
                  placeholder={t('profile.customDesignationPlaceholder')}
                  className="app-input pr-9"
                />
                {customDesignation.trim().length > 0 && <FilledCheckBadge />}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col justify-between">
              <div className="flex items-center gap-1.5 mb-1">
                <label
                  htmlFor="edit-base-salary"
                  className="text-xs font-bold text-[var(--text-secondary)]"
                >
                  {t('profile.baseSalaryField')}
                </label>
                <InfoHintButton
                  title={t('profile.baseSalaryInfoTitle')}
                  body={t('profile.baseSalaryInfoBody')}
                  ariaLabel={t('profile.baseSalaryInfoTitle')}
                />
              </div>
              <div className="relative">
                <input
                  id="edit-base-salary"
                  type="number"
                  min="0"
                  value={baseSalary}
                  onChange={(e) => setBaseSalary(e.target.value)}
                  className="app-input pr-9 font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                {baseSalary.trim() !== '' && <FilledCheckBadge />}
              </div>
            </div>

            <div className="flex flex-col justify-between">
              <div className="flex items-center gap-1.5 mb-1">
                <label
                  htmlFor="edit-custom-ot"
                  className="text-xs font-bold text-[var(--text-secondary)]"
                >
                  {t('profile.customOtField')}
                </label>
                <InfoHintButton
                  title={t('profile.customOtInfoTitle')}
                  body={t('profile.customOtInfoBody')}
                  ariaLabel={t('profile.customOtInfoTitle')}
                />
              </div>
              <div className="relative">
                <input
                  id="edit-custom-ot"
                  type="number"
                  min="0"
                  step="0.5"
                  placeholder={String(
                    calculateHourlyOtRate(
                      formGrades.find((g) => g.id === gradeId)?.basic_wage ?? activeGrade.basic_wage,
                      null,
                      profile.dearness_allowance ?? 0
                    )
                  )}
                  value={customOtRate}
                  onChange={(e) => setCustomOtRate(e.target.value)}
                  className="app-input pr-9 font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                {customOtRate.trim() !== '' && <FilledCheckBadge />}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col justify-between">
              <div className="flex items-center gap-1.5 mb-1">
                <label
                  htmlFor="edit-att-bonus"
                  className="text-xs font-bold text-[var(--text-secondary)]"
                >
                  {t('profile.attendanceBonusLabel')}
                </label>
                <InfoHintButton
                  title={t('profile.attendanceBonusInfoTitle')}
                  body={t('profile.attendanceBonusInfoBody')}
                  ariaLabel={t('profile.attendanceBonusInfoTitle')}
                />
              </div>
              <div className="relative">
                <input
                  id="edit-att-bonus"
                  type="number"
                  min="0"
                  value={attendanceBonus}
                  onChange={(e) => setAttendanceBonus(e.target.value)}
                  className="app-input pr-9 font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                {attendanceBonus.trim() !== '' && <FilledCheckBadge />}
              </div>
            </div>

            <div className="flex flex-col justify-between">
              <label
                htmlFor="edit-target-bonus"
                className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
              >
                {t('profile.targetBonusField')}
              </label>
              <div className="relative">
                <input
                  id="edit-target-bonus"
                  type="number"
                  min="0"
                  value={targetBonus}
                  onChange={(e) => setTargetBonus(e.target.value)}
                  className="app-input pr-9 font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                {targetBonus.trim() !== '' && <FilledCheckBadge />}
              </div>
            </div>
          </div>

          {/* Factory Policy Allowance Rates (Configurable) */}
          <div className="border-t border-[var(--border-subtle)] pt-3 space-y-2">
            <div>
              <div className="flex items-center gap-1.5">
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  {t('profile.factoryPolicyHeading')}
                </p>
                <InfoHintButton
                  title={t('profile.factoryPolicyInfoTitle')}
                  body={t('profile.factoryPolicyInfoBody')}
                  ariaLabel={t('profile.factoryPolicyInfoTitle')}
                />
              </div>
              <p className="mt-0.5 text-[11px] font-medium text-[var(--text-muted)] leading-snug">
                {t('profile.factoryPolicyHint')}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col justify-between">
                <label
                  htmlFor="edit-snack-rate"
                  className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
                >
                  {t('profile.snackBillRateLabel')}
                </label>
                <div className="relative">
                  <input
                    id="edit-snack-rate"
                    type="number"
                    min="0"
                    value={snackBillRate}
                    onChange={(e) => setSnackBillRate(e.target.value)}
                    className="app-input pr-9 font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  {snackBillRate.trim() !== '' && <FilledCheckBadge />}
                </div>
              </div>
              <div className="flex flex-col justify-between">
                <label
                  htmlFor="edit-night-rate"
                  className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
                >
                  {t('profile.nightBillRateLabel')}
                </label>
                <div className="relative">
                  <input
                    id="edit-night-rate"
                    type="number"
                    min="0"
                    value={nightBillRate}
                    onChange={(e) => setNightBillRate(e.target.value)}
                    className="app-input pr-9 font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  {nightBillRate.trim() !== '' && <FilledCheckBadge />}
                </div>
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="w-full min-h-[48px] rounded-2xl liquid-neon-btn px-4 py-3 text-sm font-extrabold"
          >
            {t('profile.saveProfile')}
          </button>
        </form>
      </BottomSheet>
    </div>
  );
};
