import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Droplets, Pencil } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { BottomSheet } from '../components/BottomSheet';
import { DigitalIdCard } from '../components/DigitalIdCard';
import { DocumentWalletSection } from '../components/DocumentWalletSection';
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
import { formatCurrencyBDT, toBengaliDigits } from '../utils/dateHelpers';

const CUSTOM_DESIGNATION_KEY = '__custom__';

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
    language,
    profile,
    activeGrade,
    companies,
    updateProfile,
  } = useApp();

  const [editSheetOpen, setEditSheetOpen] = useState(false);

  // Edit Job & Personal form state
  const [fullName, setFullName] = useState(profile.full_name);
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
  const [bloodGroup, setBloodGroup] = useState<string>(profile.blood_group ?? '');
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
  const [emergencyName, setEmergencyName] = useState(profile.emergency_contact_name ?? '');
  const [emergencyPhone, setEmergencyPhone] = useState(profile.emergency_contact_phone ?? '');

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

  const activeScheduleMeta = WAGE_SCHEDULES_METADATA[profile.wage_schedule_id ?? 'rmg-2026'];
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

  const openEditSheet = () => {
    const curSchedule: WageScheduleId = profile.wage_schedule_id ?? 'rmg-2026';
    const rawDesig = profile.designation ?? getDefaultDesignationIdForGrade(profile.grade_id);
    const isPreset = RMG_DESIGNATIONS.some((d) => d.id === rawDesig);

    setFullName(profile.full_name);
    setCompanyId(profile.company_id ?? companies[0]?.id ?? '');
    setBranch(profile.branch);
    setWageScheduleId(curSchedule);
    setGradeId(profile.grade_id ?? activeGrade.id);
    setDesignationChoice(isPreset ? rawDesig : CUSTOM_DESIGNATION_KEY);
    setCustomDesignation(isPreset ? '' : rawDesig);
    setBloodGroup(profile.blood_group ?? '');
    setBaseSalary(String(profile.base_salary));
    setCustomOtRate(profile.custom_ot_rate != null ? String(profile.custom_ot_rate) : '');
    setSnackBillRate(String(profile.snack_bill_rate ?? DEFAULT_SNACK_BILL_BDT));
    setNightBillRate(String(profile.night_bill_rate ?? DEFAULT_NIGHT_BILL_BDT));
    setTargetBonus(String(profile.target_bonus));
    setAttendanceBonus(String(profile.attendance_bonus));
    setEmergencyName(profile.emergency_contact_name ?? '');
    setEmergencyPhone(profile.emergency_contact_phone ?? '');
    setEditSheetOpen(true);
  };

  const handleScheduleChange = (nextSched: string) => {
    const typed = (nextSched === 'rmg-2023' ? 'rmg-2023' : 'rmg-2026') as WageScheduleId;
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

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;

    const parsedOt = customOtRate.trim() === '' ? null : Math.max(0, Number(customOtRate) || 0);
    const finalDesignation =
      designationChoice === CUSTOM_DESIGNATION_KEY
        ? customDesignation.trim() || getDefaultDesignationIdForGrade(gradeId)
        : designationChoice;

    await updateProfile({
      full_name: fullName.trim(),
      company_id: companyId || null,
      branch,
      wage_schedule_id: wageScheduleId,
      grade_id: gradeId || null,
      designation: finalDesignation,
      blood_group: (bloodGroup as BloodGroup | '') || '',
      base_salary: Math.max(0, Number(baseSalary) || profile.base_salary),
      custom_ot_rate: parsedOt,
      snack_bill_rate: Math.max(0, Number(snackBillRate) || 0),
      night_bill_rate: Math.max(0, Number(nightBillRate) || 0),
      target_bonus: Math.max(0, Number(targetBonus) || 0),
      attendance_bonus: Math.max(0, Number(attendanceBonus) || 0),
      emergency_contact_name: emergencyName.trim(),
      emergency_contact_phone: emergencyPhone.trim(),
    });

    toast.success(t('profile.savedToast'));
    setEditSheetOpen(false);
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
      {
        value: 'rmg-2023',
        label:
          language === 'bn'
            ? WAGE_SCHEDULES_METADATA['rmg-2023'].label_bn
            : WAGE_SCHEDULES_METADATA['rmg-2023'].label_en,
        subtitle:
          language === 'bn'
            ? 'সরকারি গেজেট: ২০ ডিসেম্বর ২০২৩'
            : 'Official Gazette: Dec 20, 2023',
        badge: '2023',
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

  if (!profile.id) {
    return <ProfileSkeleton />;
  }

  const displayEmergencyPhone = profile.emergency_contact_phone
    ? language === 'bn'
      ? toBengaliDigits(profile.emergency_contact_phone)
      : profile.emergency_contact_phone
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

          {/* 2. Document Wallet (NID, Appointment Letter, Bank Account) */}
          <DocumentWalletSection />
        </div>

        {/* 3. Job & Personal Details (Clean Read-Only List + BottomSheet Editor) */}
        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, delay: 0.05 }}
          className="rounded-3xl glossy-card p-5 xl:col-span-7"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
            <h2 className="text-sm sm:text-base font-extrabold tracking-tight text-[var(--text-primary)]">
              {t('profile.jobDetailsHeading')}
            </h2>
            <button
              type="button"
              onClick={openEditSheet}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-2xl glossy-subcard px-3.5 py-1.5 text-[13px] font-extrabold text-[var(--text-primary)] hover:border-[#75E900]/50 active:scale-95 transition-all"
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

            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.designationLabel')}</dt>
              <dd className="text-right font-bold text-accent-neon">{designationDisplay}</dd>
            </div>

            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.bloodGroupLabel')}</dt>
              <dd className="text-right font-bold text-[var(--text-primary)]">
                {profile.blood_group ? (
                  <span className="inline-flex items-center gap-1 text-[#D90429] dark:text-[#FF7B7B] font-extrabold">
                    <Droplets className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{profile.blood_group}</span>
                  </span>
                ) : (
                  <span className="text-[var(--text-muted)]">{t('profile.notSet')}</span>
                )}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.factory')}</dt>
              <dd className="text-right font-bold text-[var(--text-primary)]">
                {selectedCompany?.name} · {profile.branch}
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

            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.targetBonusField')}</dt>
              <dd className="text-right font-bold text-[var(--text-primary)] tabular-nums">
                {formatCurrencyBDT(profile.target_bonus, language)}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-4 pt-2.5">
              <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.emergencyHeading')}</dt>
              <dd className="text-right text-xs font-bold text-[var(--text-primary)] tabular-nums">
                {profile.emergency_contact_name || profile.emergency_contact_phone ? (
                  <span>
                    {profile.emergency_contact_name}{' '}
                    {displayEmergencyPhone ? `· ${displayEmergencyPhone}` : ''}
                  </span>
                ) : (
                  <span className="text-[var(--text-muted)]">{t('profile.notSet')}</span>
                )}
              </dd>
            </div>
          </dl>
        </motion.section>
      </div>

      {/* BottomSheet: Edit Job & Personal Details */}
      <BottomSheet
        isOpen={editSheetOpen}
        onClose={() => setEditSheetOpen(false)}
        title={t('profile.editDetailsTitle')}
      >
        <form onSubmit={handleSaveDetails} className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="edit-name" className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                {t('profile.fullNameLabel')}
              </label>
              <input
                id="edit-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="app-input"
              />
            </div>

            <div>
              <label htmlFor="edit-blood-group" className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                {t('profile.bloodGroupLabel')}
              </label>
              <ModernSelect
                id="edit-blood-group"
                value={bloodGroup}
                onChange={setBloodGroup}
                options={bloodGroupOptions}
                ariaLabel={t('profile.bloodGroupLabel')}
              />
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
            />
            <p className="mt-1 text-[11px] font-medium text-[var(--text-muted)] leading-snug">
              {language === 'bn' ? formScheduleMeta.source_bn : formScheduleMeta.source_en}
            </p>
          </div>

          {/* Separate Wage Grade & Designation with Auto-Sync + (i) Info Buttons */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between gap-1.5 mb-1">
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
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-1.5 mb-1">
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
              <input
                id="edit-custom-designation"
                type="text"
                value={customDesignation}
                onChange={(e) => setCustomDesignation(e.target.value)}
                placeholder={t('profile.customDesignationPlaceholder')}
                className="app-input"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-base-salary"
                className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
              >
                {t('profile.baseSalaryField')}
              </label>
              <input
                id="edit-base-salary"
                type="number"
                min="0"
                value={baseSalary}
                onChange={(e) => setBaseSalary(e.target.value)}
                className="app-input font-semibold tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="edit-custom-ot"
                className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
              >
                {t('profile.customOtField')}
              </label>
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
                className="app-input font-semibold tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-att-bonus"
                className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
              >
                {t('profile.attendanceBonusLabel')}
              </label>
              <input
                id="edit-att-bonus"
                type="number"
                min="0"
                value={attendanceBonus}
                onChange={(e) => setAttendanceBonus(e.target.value)}
                className="app-input font-semibold tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="edit-target-bonus"
                className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
              >
                {t('profile.targetBonusField')}
              </label>
              <input
                id="edit-target-bonus"
                type="number"
                min="0"
                value={targetBonus}
                onChange={(e) => setTargetBonus(e.target.value)}
                className="app-input font-semibold tabular-nums"
              />
            </div>
          </div>

          {/* Factory Policy Allowance Rates (Configurable) */}
          <div className="border-t border-[var(--border-subtle)] pt-3 space-y-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                {t('profile.factoryPolicyHeading')}
              </p>
              <p className="mt-0.5 text-[11px] font-medium text-[var(--text-muted)] leading-snug">
                {t('profile.factoryPolicyHint')}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="edit-snack-rate"
                  className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
                >
                  {t('profile.snackBillRateLabel')}
                </label>
                <input
                  id="edit-snack-rate"
                  type="number"
                  min="0"
                  value={snackBillRate}
                  onChange={(e) => setSnackBillRate(e.target.value)}
                  className="app-input font-semibold tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-night-rate"
                  className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
                >
                  {t('profile.nightBillRateLabel')}
                </label>
                <input
                  id="edit-night-rate"
                  type="number"
                  min="0"
                  value={nightBillRate}
                  onChange={(e) => setNightBillRate(e.target.value)}
                  className="app-input font-semibold tabular-nums"
                />
              </div>
            </div>
          </div>

          <div className="border-t border-[var(--border-subtle)] pt-3">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-2">
              {t('profile.emergencyHeading')}
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="edit-emergency-name"
                  className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
                >
                  {t('profile.emergencyNameLabel')}
                </label>
                <input
                  id="edit-emergency-name"
                  type="text"
                  value={emergencyName}
                  onChange={(e) => setEmergencyName(e.target.value)}
                  className="app-input"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-emergency-phone"
                  className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
                >
                  {t('profile.emergencyPhoneLabel')}
                </label>
                <input
                  id="edit-emergency-phone"
                  type="tel"
                  value={emergencyPhone}
                  onChange={(e) => setEmergencyPhone(e.target.value)}
                  placeholder="017XX-XXXXXX"
                  className="app-input tabular-nums"
                />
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

