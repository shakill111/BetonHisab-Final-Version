import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Pencil } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { BottomSheet } from '../components/BottomSheet';
import { DigitalIdCard } from '../components/DigitalIdCard';
import { DocumentWalletSection } from '../components/DocumentWalletSection';
import { useApp } from '../context/AppContext';
import { calculateHourlyOtRate } from '../utils/calculations';
import { formatCurrencyBDT, toBengaliDigits } from '../utils/dateHelpers';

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
    grades,
    companies,
    updateProfile,
  } = useApp();

  const [editSheetOpen, setEditSheetOpen] = useState(false);

  // Edit Job & Personal form state
  const [fullName, setFullName] = useState(profile.full_name);
  const [companyId, setCompanyId] = useState(profile.company_id ?? '');
  const [branch, setBranch] = useState(profile.branch);
  const [gradeId, setGradeId] = useState(profile.grade_id ?? activeGrade.id);
  const [baseSalary, setBaseSalary] = useState(String(profile.base_salary));
  const [customOtRate, setCustomOtRate] = useState(
    profile.custom_ot_rate != null ? String(profile.custom_ot_rate) : ''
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

  const gradeName =
    language === 'bn' && activeGrade.grade_name_bn
      ? activeGrade.grade_name_bn
      : activeGrade.grade_name;

  const effectiveOtRate = useMemo(
    () => calculateHourlyOtRate(activeGrade.basic_wage, profile.custom_ot_rate),
    [activeGrade.basic_wage, profile.custom_ot_rate]
  );

  const openEditSheet = () => {
    setFullName(profile.full_name);
    setCompanyId(profile.company_id ?? companies[0]?.id ?? '');
    setBranch(profile.branch);
    setGradeId(profile.grade_id ?? activeGrade.id);
    setBaseSalary(String(profile.base_salary));
    setCustomOtRate(profile.custom_ot_rate != null ? String(profile.custom_ot_rate) : '');
    setTargetBonus(String(profile.target_bonus));
    setAttendanceBonus(String(profile.attendance_bonus));
    setEmergencyName(profile.emergency_contact_name ?? '');
    setEmergencyPhone(profile.emergency_contact_phone ?? '');
    setEditSheetOpen(true);
  };

  const handleEditGradeChange = (nextGradeId: string) => {
    setGradeId(nextGradeId);
    const chosen = grades.find((g) => g.id === nextGradeId);
    if (chosen) {
      const total =
        chosen.basic_wage + chosen.house_rent + chosen.medical + chosen.conveyance + chosen.food;
      setBaseSalary(String(total));
    }
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;

    const parsedOt = customOtRate.trim() === '' ? null : Math.max(0, Number(customOtRate) || 0);
    await updateProfile({
      full_name: fullName.trim(),
      company_id: companyId || null,
      branch,
      grade_id: gradeId || null,
      base_salary: Math.max(0, Number(baseSalary) || profile.base_salary),
      custom_ot_rate: parsedOt,
      target_bonus: Math.max(0, Number(targetBonus) || 0),
      attendance_bonus: Math.max(0, Number(attendanceBonus) || 0),
      emergency_contact_name: emergencyName.trim(),
      emergency_contact_phone: emergencyPhone.trim(),
    });

    toast.success(t('profile.savedToast'));
    setEditSheetOpen(false);
  };

  if (!profile.id) {
    return <ProfileSkeleton />;
  }

  const displayEmergencyPhone = profile.emergency_contact_phone
    ? language === 'bn'
      ? toBengaliDigits(profile.emergency_contact_phone)
      : profile.emergency_contact_phone
    : '';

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
            <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.factory')}</dt>
            <dd className="text-right font-bold text-[var(--text-primary)]">
              {selectedCompany?.name} · {profile.branch}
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
          <div>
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

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="edit-factory"
                className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
              >
                {t('profile.factory')}
              </label>
              <select
                id="edit-factory"
                value={companyId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setCompanyId(nextId);
                  const comp = companies.find((c) => c.id === nextId);
                  if (comp?.branches[0]) {
                    setBranch(comp.branches[0]);
                  }
                }}
                className="app-input"
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="edit-branch"
                className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
              >
                {t('profile.branch')}
              </label>
              <select
                id="edit-branch"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="app-input"
              >
                {(formCompany?.branches ?? []).map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="edit-grade" className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
              {t('profile.grade')}
            </label>
            <select
              id="edit-grade"
              value={gradeId}
              onChange={(e) => handleEditGradeChange(e.target.value)}
              className="app-input"
            >
              {grades.map((g) => (
                <option key={g.id} value={g.id}>
                  {language === 'bn' && g.grade_name_bn ? g.grade_name_bn : g.grade_name} (
                  {formatCurrencyBDT(g.basic_wage, language)})
                </option>
              ))}
            </select>
          </div>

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
                    grades.find((g) => g.id === gradeId)?.basic_wage ?? activeGrade.basic_wage,
                    null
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
