import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ArrowRight, Check, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { ActionLoadingContent } from '../components/ActionLoadingContent';
import { BrandLogo } from '../components/BrandLogo';
import {
  FilledCheckBadge,
  hasFilledValue,
  NO_SPINNER_INPUT_CLASS,
} from '../components/FilledCheckBadge';
import { GenderSelector } from '../components/GenderSelector';
import { InfoHintButton } from '../components/InfoHintButton';
import { LanguageToggle } from '../components/LanguageToggle';
import { ModernSelect, type ModernSelectOption } from '../components/ModernSelect';
import { SmartDateInput } from '../components/SmartDateInput';
import { ThemeToggle } from '../components/ThemeToggle';
import { useApp } from '../context/AppContext';
import { useOverlayHistory, useOverlayLayer } from '../context/OverlayHistoryContext';
import {
  BLOOD_GROUPS,
  RMG_DESIGNATIONS,
  buildContractualEmployeeGrade,
  buildCustomWageGrade,
  createCustomGradeId,
  extractCustomGradeName,
  getDefaultDesignationIdForGrade,
  getDesignationsForCategory,
  isCustomGradeId,
  resolveDesignationLabel,
} from '../data/rmgReference';
import type { BloodGroup, EmploymentCategory, Gender, WageScheduleId } from '../types/rmg';
import { calculateGrossFromGrade, calculateHourlyOtRate } from '../utils/calculations';
import {
  formatCurrencyBDT,
  formatDateLocalized,
  getTodayIsoDate,
} from '../utils/dateHelpers';
import { getWageGradeRankTheme } from '../utils/wageGradeRank';
import {
  getCategoryGradesForSchedule,
  getOrderedScheduleOptions,
  getScheduleMetadataForCategory,
  isEmployeeContractWithoutVerifiedGrade,
  planEmploymentCategorySwitch,
  planScheduleSwitch,
  resolveGradeForCategoryDisplay,
} from '../utils/wageExperienceHelpers';
import {
  DEFAULT_LEGAL_WAGE_SCHEDULE_ID,
} from '../utils/wageScheduleResolver';
import { getAppBadgeClass, getScheduleBadgeTone } from '../utils/badgeStyles';

export const OnboardingPage: React.FC = () => {
  const { t } = useTranslation();
  const {
    user,
    profile,
    language,
    companies,
    addCustomCompany,
    addCompanyBranch,
    completeOnboarding,
    signOut,
  } = useApp();
  const overlayHistory = useOverlayHistory();
  const navigate = useNavigate();

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [submitting, setSubmitting] = useState(false);

  const fullNameRef = useRef<HTMLInputElement | null>(null);
  const workerIdRef = useRef<HTMLInputElement | null>(null);
  const baseSalaryRef = useRef<HTMLInputElement | null>(null);
  const otRateRef = useRef<HTMLInputElement | null>(null);
  const attBonusRef = useRef<HTMLInputElement | null>(null);

  const [fullName, setFullName] = useState('');
  const [workerId, setWorkerId] = useState('');
  const [joinDate, setJoinDate] = useState(getTodayIsoDate());
  const [gender, setGender] = useState<Gender | ''>(profile.gender ?? '');
  const [bloodGroup, setBloodGroup] = useState<string>('O+');

  useEffect(() => {
    if (profile.gender && !gender) {
      setGender(profile.gender);
    }
  }, [profile.gender, gender]);

  const [selectedCompanyId, setSelectedCompanyId] = useState(companies[0]?.id ?? '');
  const [branch, setBranch] = useState(companies[0]?.branches[0] ?? '');

  const [wageScheduleId, setWageScheduleId] = useState<WageScheduleId>(
    DEFAULT_LEGAL_WAGE_SCHEDULE_ID
  );
  const [employmentCategory, setEmploymentCategory] = useState<EmploymentCategory>('worker');
  const scheduleGrades = useMemo(
    () => getCategoryGradesForSchedule(employmentCategory, wageScheduleId),
    [employmentCategory, wageScheduleId]
  );
  const [selectedGradeId, setSelectedGradeId] = useState<string>('grade-4');
  const [gradeNeedsSelection, setGradeNeedsSelection] = useState(false);
  const [customAddedGrades, setCustomAddedGrades] = useState<string[]>([]);
  const [designationChoice, setDesignationChoice] = useState<string>(
    getDefaultDesignationIdForGrade('grade-4')
  );
  const [customAddedDesignations, setCustomAddedDesignations] = useState<string[]>([]);

  useOverlayLayer({
    id: 'onboarding:step2',
    isOpen: step >= 2,
    onDismiss: () => setStep((s) => (s >= 2 ? 1 : s)),
    onRestore: () => setStep((s) => (s < 2 ? 2 : s)),
  });

  useOverlayLayer({
    id: 'onboarding:step3',
    isOpen: step >= 3,
    onDismiss: () => setStep((s) => (s >= 3 ? 2 : s)),
    onRestore: () => setStep((s) => (s < 3 ? 3 : s)),
  });

  useOverlayLayer({
    id: 'onboarding:step4',
    isOpen: step >= 4,
    onDismiss: () => setStep((s) => (s >= 4 ? 3 : s)),
    onRestore: () => setStep((s) => (s < 4 ? 4 : s)),
  });

  const presetGrade = useMemo(
    () => scheduleGrades.find((g) => g.id === selectedGradeId) ?? null,
    [scheduleGrades, selectedGradeId]
  );

  const initialDefaultGrade =
    scheduleGrades.find((g) => g.id === 'grade-4') ?? scheduleGrades[scheduleGrades.length - 1];

  const [baseSalary, setBaseSalary] = useState<string>(
    initialDefaultGrade ? String(calculateGrossFromGrade(initialDefaultGrade)) : '12500'
  );
  const [contractBasicWage, setContractBasicWage] = useState<string>('');
  const [otRate, setOtRate] = useState<string>(
    initialDefaultGrade
      ? String(calculateHourlyOtRate(initialDefaultGrade.basic_wage))
      : '64.42'
  );
  const [otManuallyEdited, setOtManuallyEdited] = useState(false);
  const [salaryManuallyEdited, setSalaryManuallyEdited] = useState(false);
  const [attendanceBonus, setAttendanceBonus] = useState<string>('300');
  const [festivalBonus, setFestivalBonus] = useState<string>('');

  const isUnverifiedEmployeeContract = useMemo(
    () => isEmployeeContractWithoutVerifiedGrade(employmentCategory, selectedGradeId, wageScheduleId),
    [employmentCategory, selectedGradeId, wageScheduleId]
  );

  useEffect(() => {
    if (companies.length === 0) return;
    const exists = companies.some((c) => c.id === selectedCompanyId);
    if (!exists) {
      setSelectedCompanyId(companies[0].id);
      setBranch((prev) => (prev.trim() ? prev : companies[0].branches[0] ?? ''));
    }
  }, [companies, selectedCompanyId]);

  const selectedCompany = useMemo(
    () => companies.find((c) => c.id === selectedCompanyId) ?? null,
    [companies, selectedCompanyId]
  );

  const companyOptions = useMemo<ModernSelectOption[]>(
    () =>
      companies.map((c) => ({
        value: c.id,
        label: c.name,
        subtitle: c.branches.join(' · '),
      })),
    [companies]
  );

  const branchOptions = useMemo<ModernSelectOption[]>(() => {
    const list = selectedCompany?.branches ?? [];
    return list.map((b) => ({ value: b, label: b }));
  }, [selectedCompany]);

  const scheduleOptions = useMemo<ModernSelectOption[]>(
    () =>
      getOrderedScheduleOptions(language, employmentCategory).map((opt) => ({
        value: opt.value,
        label: opt.label,
        hint: opt.hint,
        subtitle: opt.subtitle,
        badge: opt.badge,
      })),
    [employmentCategory, language]
  );

  const employmentCategoryOptions = useMemo<ModernSelectOption[]>(
    () => [
      {
        value: 'worker',
        label: language === 'bn' ? 'শ্রমিক (Worker)' : 'Worker (Statutory Grade)',
        hint: language === 'bn' ? 'অপারেটর, হেল্পার, QC ইত্যাদি' : 'Operator, Helper, QC, etc.',
      },
      {
        value: 'employee',
        label: language === 'bn' ? 'কর্মকর্তা / স্টাফ (Employee)' : 'Employee / Staff / Officer',
        hint:
          language === 'bn'
            ? 'সুপারভাইজার, HR, অ্যাকাউন্টস, ম্যানেজার'
            : 'Supervisor, HR, Accounts, Manager',
      },
    ],
    [language]
  );

  const gradeOptions = useMemo<ModernSelectOption[]>(() => {
    const customIds = new Set(customAddedGrades);
    if (isCustomGradeId(selectedGradeId) && selectedGradeId) {
      customIds.add(selectedGradeId);
    }
    const numericBase = Math.max(0, Number(baseSalary) || 0);
    const numericContractBasic = Math.max(0, Number(contractBasicWage) || 0);
    const customOpts: ModernSelectOption[] = Array.from(customIds).map((cid) => {
      if (employmentCategory === 'employee') {
        const built = buildContractualEmployeeGrade({
          gradeId: cid,
          baseSalary: numericBase,
          contractBasicWage: numericContractBasic > 0 ? numericContractBasic : null,
        });
        return {
          value: cid,
          label: extractCustomGradeName(cid),
          badge: t('profile.customTag'),
          subtitle:
            built.basic_wage > 0
              ? `${t('infoHub.wageColumns.basic')}: ${formatCurrencyBDT(built.basic_wage, language)}`
              : t('profile.contractCompensationBadge'),
          accent: getWageGradeRankTheme(cid, language),
        };
      }
      const built = buildCustomWageGrade(cid, numericBase || 12500);
      return {
        value: cid,
        label: extractCustomGradeName(cid),
        badge: t('profile.customTag'),
        subtitle: `${t('infoHub.wageColumns.basic')}: ${formatCurrencyBDT(built.basic_wage, language)}`,
        accent: getWageGradeRankTheme(cid, language),
      };
    });
    const presetOpts: ModernSelectOption[] = scheduleGrades.map((g) => ({
      value: g.id,
      label: language === 'bn' && g.grade_name_bn ? g.grade_name_bn : g.grade_name,
      hint: `${t('infoHub.wageColumns.basic')}: ${formatCurrencyBDT(g.basic_wage, language)}`,
      badge: formatCurrencyBDT(calculateGrossFromGrade(g), language),
      accent: getWageGradeRankTheme(g.id, language),
    }));
    return [...customOpts, ...presetOpts];
  }, [baseSalary, contractBasicWage, customAddedGrades, employmentCategory, language, scheduleGrades, selectedGradeId, t]);

  const designationOptions = useMemo<ModernSelectOption[]>(() => {
    const customSet = new Set(
      customAddedDesignations.filter((d) => !RMG_DESIGNATIONS.some((p) => p.id === d))
    );
    if (designationChoice && !RMG_DESIGNATIONS.some((p) => p.id === designationChoice)) {
      customSet.add(designationChoice);
    }
    const customOpts: ModernSelectOption[] = Array.from(customSet).map((label) => ({
      value: label,
      label,
      badge: t('profile.customTag'),
    }));
    const presetOpts: ModernSelectOption[] = getDesignationsForCategory(employmentCategory).map(
      (d) => ({
        value: d.id,
        label: language === 'bn' ? d.label_bn : d.label_en,
        hint: language === 'bn' ? d.category_bn : d.category_en,
      })
    );
    return [...customOpts, ...presetOpts];
  }, [customAddedDesignations, designationChoice, employmentCategory, language, t]);

  const bloodGroupOptions = useMemo<ModernSelectOption[]>(
    () => [
      { value: '', label: t('profile.bloodGroupUnset') },
      ...BLOOD_GROUPS.map((bg) => ({ value: bg, label: bg })),
    ],
    [t]
  );

  const resolvedDesignationValue = useMemo(() => {
    const trimmed = designationChoice.trim();
    if (trimmed) return trimmed;
    if (employmentCategory === 'employee') return 'supervisor';
    return getDefaultDesignationIdForGrade(selectedGradeId);
  }, [designationChoice, employmentCategory, selectedGradeId]);

  const activeCategoryScheduleMeta = useMemo(
    () => getScheduleMetadataForCategory(employmentCategory, wageScheduleId),
    [employmentCategory, wageScheduleId]
  );

  const handleScheduleChange = (nextSched: string) => {
    const plan = planScheduleSwitch({
      nextScheduleRaw: nextSched,
      employmentCategory,
      currentGradeId: selectedGradeId,
      baseSalary,
      contractBasicWage,
      otRate,
      otManuallyEdited,
      compensationManuallyEdited: salaryManuallyEdited,
      isOnboardingDefault: true,
      // Never auto-overwrite employee compensation when switching schedules.
      preserveExistingCompensation: employmentCategory === 'employee',
    });
    setWageScheduleId(plan.nextScheduleId);
    setSelectedGradeId(plan.nextGradeId);
    setBaseSalary(plan.nextBaseSalary);
    if (plan.nextContractBasicWage !== undefined) {
      setContractBasicWage(plan.nextContractBasicWage);
    }
    setOtRate(plan.nextOtRate);
    if (plan.clearedWorkerDefaults) {
      setOtManuallyEdited(false);
      setAttendanceBonus('0');
      setFestivalBonus('');
    }
    setGradeNeedsSelection(
      !plan.nextGradeId && !plan.isUnverifiedEmployeeSchedule && plan.availableGrades.length > 0
    );
  };

  const handleEmploymentCategoryChange = (val: string) => {
    const plan = planEmploymentCategorySwitch({
      nextCategoryRaw: val,
      wageScheduleId,
      currentGradeId: selectedGradeId,
      currentDesignation: designationChoice,
      baseSalary,
      contractBasicWage,
      customOtRate: otRate,
      attendanceBonus,
      festivalBonus,
      compensationManuallyEdited: salaryManuallyEdited,
      isOnboardingDefault: true,
    });
    setEmploymentCategory(plan.nextCategory);
    setSelectedGradeId(plan.nextGradeId);
    setDesignationChoice(plan.nextDesignation);
    setGradeNeedsSelection(plan.gradeAction === 'requires_selection');
    if (plan.clearedWorkerDefaults) {
      setBaseSalary(plan.preservedCompensation.baseSalary);
      setContractBasicWage(plan.preservedCompensation.contractBasicWage ?? '');
      setOtRate(plan.preservedCompensation.customOtRate);
      setAttendanceBonus(plan.preservedCompensation.attendanceBonus);
      setFestivalBonus(plan.preservedCompensation.festivalBonus);
      setOtManuallyEdited(false);
    }
    // When user has manually entered compensation, preserved fields are intentionally NOT modified.
  };

  const handleGradeChange = (nextGradeId: string) => {
    setSelectedGradeId(nextGradeId);
    setGradeNeedsSelection(false);
    if (!isCustomGradeId(nextGradeId)) {
      const chosen = scheduleGrades.find((g) => g.id === nextGradeId);
      if (chosen) {
        setBaseSalary(String(calculateGrossFromGrade(chosen)));
        if (!otManuallyEdited) {
          setOtRate(String(calculateHourlyOtRate(chosen.basic_wage)));
        }
      }
      // Only auto-sync worker designation defaults when category is 'worker'
      if (employmentCategory === 'worker') {
        setDesignationChoice(getDefaultDesignationIdForGrade(nextGradeId));
      }
    }
  };

  const handleAddCustomFactory = async (factoryName: string) => {
    const clean = factoryName.trim();
    if (!clean) return;
    const res = await addCustomCompany({ name: clean, branch: '' });
    if (res.status === 'session_changed') return;
    setSelectedCompanyId(res.company.id);
    setBranch(res.company.branches[0] ?? '');
    if (res.status === 'cloud_failed') {
      toast.error(t('profile.companyCloudFailedError', { name: res.company.name }));
      return;
    }
    if (res.status === 'local_only') {
      toast(t('profile.companySavedLocallyToast', { name: res.company.name }));
      return;
    }
    toast.success(t('profile.customAddedToast', { name: res.company.name }));
  };

  const handleAddCustomBranch = async (branchName: string) => {
    const clean = branchName.trim();
    if (!clean) return;
    if (selectedCompanyId) {
      const res = await addCompanyBranch(selectedCompanyId, clean);
      if (res.status === 'session_changed') return;
      setBranch(clean);
      if (res.status === 'cloud_failed') {
        toast.error(t('profile.branchCloudFailedError', { name: clean }));
        return;
      }
      if (res.status === 'local_only') {
        toast(t('profile.branchSavedLocallyToast', { name: clean }));
        return;
      }
      toast.success(t('profile.customAddedToast', { name: clean }));
      return;
    }
    setBranch(clean);
    toast(t('profile.branchSavedLocallyToast', { name: clean }));
  };

  const handleAddCustomGrade = (gradeLabel: string) => {
    const clean = gradeLabel.trim();
    if (!clean) return;
    const nextId = createCustomGradeId(clean);
    setCustomAddedGrades((prev) => (prev.includes(nextId) ? prev : [nextId, ...prev]));
    setSelectedGradeId(nextId);
    setGradeNeedsSelection(false);
    toast.success(t('profile.customAddedToast', { name: clean }));
  };

  const handleAddCustomDesignation = (roleName: string) => {
    const clean = roleName.trim();
    if (!clean) return;
    const matchedPreset = RMG_DESIGNATIONS.find(
      (d) =>
        d.label_en.toLowerCase() === clean.toLowerCase() ||
        d.label_bn.toLowerCase() === clean.toLowerCase()
    );
    if (matchedPreset) {
      setDesignationChoice(matchedPreset.id);
      toast.success(
        t('profile.customAddedToast', {
          name: language === 'bn' ? matchedPreset.label_bn : matchedPreset.label_en,
        })
      );
      return;
    }
    setCustomAddedDesignations((prev) => (prev.includes(clean) ? prev : [clean, ...prev]));
    setDesignationChoice(clean);
    toast.success(t('profile.customAddedToast', { name: clean }));
  };

  const handleNext = () => {
    if (step === 1) {
      if (!fullName.trim()) {
        toast.error(t('onboarding.step1Error'));
        fullNameRef.current?.focus();
        return;
      }
      if (!workerId.trim()) {
        toast.error(t('onboarding.step1Error'));
        workerIdRef.current?.focus();
        return;
      }
      if (!joinDate) {
        toast.error(t('onboarding.step1Error'));
        return;
      }
      setStep(2);
      return;
    }

    if (step === 2) {
      const employeeAllowsCustomContract = employmentCategory === 'employee';
      if (!selectedCompanyId || !branch.trim()) {
        toast.error(t('onboarding.step2Error'));
        return;
      }
      if (!selectedGradeId && !employeeAllowsCustomContract) {
        toast.error(t('profile.selectCategoryGradeRequired'));
        return;
      }
      setStep(3);
      return;
    }

    if (step === 3) {
      const baseNum = Number(baseSalary);
      const otTrimmed = otRate.trim();
      const otNum = otTrimmed === '' ? 0 : Number(otTrimmed);
      const basicTrimmed = contractBasicWage.trim();
      const basicNum = basicTrimmed === '' ? 0 : Number(basicTrimmed);

      if (isUnverifiedEmployeeContract) {
        if (!Number.isFinite(baseNum) || baseNum <= 0) {
          toast.error(t('onboarding.step3ContractError'));
          baseSalaryRef.current?.focus();
          return;
        }
        if (otTrimmed !== '' && (!Number.isFinite(otNum) || otNum < 0)) {
          toast.error(t('onboarding.step3ContractError'));
          otRateRef.current?.focus();
          return;
        }
        if (basicTrimmed !== '' && (!Number.isFinite(basicNum) || basicNum < 0)) {
          toast.error(t('onboarding.step3ContractError'));
          return;
        }
        setStep(4);
        return;
      }

      if (!Number.isFinite(baseNum) || baseNum <= 0) {
        toast.error(t('onboarding.step3Error'));
        baseSalaryRef.current?.focus();
        return;
      }
      if (!Number.isFinite(otNum) || otNum < 0) {
        toast.error(t('onboarding.step3Error'));
        otRateRef.current?.focus();
        return;
      }
      setStep(4);
    }
  };

  const handleBackToLogin = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      overlayHistory?.prepareRouteExit();
      await signOut();
      navigate('/login', { replace: true });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSkip = async () => {
    if (submitting) return;
    const emailPrefix = user?.email?.split('@')[0]?.trim() || '';
    const fallbackName =
      fullName.trim() ||
      emailPrefix ||
      (language === 'bn' ? 'নতুন কর্মী' : 'RMG Worker');
    const fallbackCompanyId = selectedCompanyId || companies[0]?.id || null;
    const fallbackCompany =
      companies.find((c) => c.id === fallbackCompanyId) ?? companies[0] ?? null;
    const fallbackBranch = branch.trim() || fallbackCompany?.branches[0] || '';
    const resolvedGradeId =
      selectedGradeId ||
      (employmentCategory === 'worker'
        ? scheduleGrades[scheduleGrades.length - 1]?.id ?? 'grade-4'
        : '');
    const baseNum = Number(baseSalary);
    const contractBasicNum =
      contractBasicWage.trim() !== '' && Number.isFinite(Number(contractBasicWage)) && Number(contractBasicWage) > 0
        ? Number(contractBasicWage)
        : null;
    const explicitFestivalNum =
      festivalBonus.trim() !== '' && Number.isFinite(Number(festivalBonus)) && Number(festivalBonus) > 0
        ? Number(festivalBonus)
        : 0;
    const isEmployeeCustom = isEmployeeContractWithoutVerifiedGrade(
      employmentCategory,
      resolvedGradeId || null,
      wageScheduleId
    );
    const resolvedBase =
      Number.isFinite(baseNum) && baseNum > 0
        ? baseNum
        : presetGrade
          ? calculateGrossFromGrade(presetGrade)
          : isEmployeeCustom
            ? 0
            : 12500;
    const resolvedGrade =
      presetGrade ??
      resolveGradeForCategoryDisplay(
        resolvedGradeId || null,
        resolvedBase,
        employmentCategory,
        wageScheduleId,
        null,
        contractBasicNum
      );
    const otTrimmed = otRate.trim();
    const otNum = otTrimmed === '' ? NaN : Number(otTrimmed);
    const defaultRate = isEmployeeCustom
      ? 0
      : calculateHourlyOtRate(resolvedGrade.basic_wage);
    const hasCustomOt = isEmployeeCustom
      ? Number.isFinite(otNum) && otNum > 0
      : Number.isFinite(otNum) && otNum >= 0 && Math.abs(otNum - defaultRate) > 0.01;
    const bonusNum = Math.max(0, Number(attendanceBonus) || 0);

    setSubmitting(true);
    try {
      overlayHistory?.prepareRouteExit();
      if (fallbackCompanyId && fallbackBranch) {
        const branchRes = await addCompanyBranch(fallbackCompanyId, fallbackBranch);
        if (branchRes.status === 'session_changed') return;
        if (branchRes.status === 'cloud_failed') {
          toast.error(t('profile.branchCloudFailedError', { name: fallbackBranch }));
        }
      }
      const saveRes = await completeOnboarding({
        full_name: fallbackName,
        worker_id: workerId.trim(),
        join_date: joinDate || getTodayIsoDate(),
        company_id: fallbackCompanyId,
        branch: fallbackBranch,
        wage_schedule_id: wageScheduleId,
        employment_category: employmentCategory,
        grade_id: resolvedGradeId || null,
        designation: resolvedDesignationValue,
        gender,
        blood_group: (bloodGroup as BloodGroup | '') ?? '',
        base_salary: resolvedBase,
        contract_basic_wage: isEmployeeCustom ? contractBasicNum : null,
        custom_ot_rate: hasCustomOt ? otNum : null,
        attendance_bonus: bonusNum,
        festival_bonus: isEmployeeCustom ? explicitFestivalNum : resolvedGrade.basic_wage,
        snack_bill_rate: 40,
        night_bill_rate: 100,
        dearness_allowance: 0,
      });
      if (saveRes.status === 'superseded' || saveRes.status === 'session_changed') {
        return;
      }
      if (!saveRes.ok) {
        toast.error(t('profile.saveFailedCloudError'));
      } else {
        toast.success(t('onboarding.skippedToast'));
      }
      navigate('/', { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('common.networkError');
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleFinish = async () => {
    if (submitting) return;
    const baseNum = Number(baseSalary);
    const contractBasicNum =
      contractBasicWage.trim() !== '' && Number.isFinite(Number(contractBasicWage)) && Number(contractBasicWage) > 0
        ? Number(contractBasicWage)
        : null;
    const explicitFestivalNum =
      festivalBonus.trim() !== '' && Number.isFinite(Number(festivalBonus)) && Number(festivalBonus) > 0
        ? Number(festivalBonus)
        : 0;
    const otTrimmed = otRate.trim();
    const otNum = otTrimmed === '' ? NaN : Number(otTrimmed);
    const bonusNum = Math.max(0, Number(attendanceBonus) || 0);
    const isEmployeeCustom = isEmployeeContractWithoutVerifiedGrade(
      employmentCategory,
      selectedGradeId || null,
      wageScheduleId
    );
    const resolvedGrade =
      presetGrade ??
      resolveGradeForCategoryDisplay(
        selectedGradeId || null,
        Math.max(0, baseNum || (isEmployeeCustom ? 0 : 12500)),
        employmentCategory,
        wageScheduleId,
        null,
        contractBasicNum
      );
    const defaultRate = isEmployeeCustom
      ? 0
      : calculateHourlyOtRate(resolvedGrade.basic_wage);
    const isCustomOt = isEmployeeCustom
      ? Number.isFinite(otNum) && otNum > 0
      : Number.isFinite(otNum) && Math.abs(otNum - defaultRate) > 0.01;
    const cleanBranch = branch.trim();

    setSubmitting(true);
    try {
      overlayHistory?.prepareRouteExit();
      if (selectedCompanyId && cleanBranch) {
        const branchRes = await addCompanyBranch(selectedCompanyId, cleanBranch);
        if (branchRes.status === 'session_changed') return;
        if (branchRes.status === 'cloud_failed') {
          toast.error(t('profile.branchCloudFailedError', { name: cleanBranch }));
        }
      }
      const saveRes = await completeOnboarding({
        full_name: fullName.trim(),
        worker_id: workerId.trim(),
        join_date: joinDate,
        company_id: selectedCompanyId,
        branch: cleanBranch,
        wage_schedule_id: wageScheduleId,
        employment_category: employmentCategory,
        grade_id: selectedGradeId || null,
        designation: resolvedDesignationValue,
        gender,
        blood_group: (bloodGroup as BloodGroup | '') ?? '',
        base_salary: baseNum,
        contract_basic_wage: isEmployeeCustom ? contractBasicNum : null,
        custom_ot_rate: isCustomOt ? otNum : null,
        attendance_bonus: bonusNum,
        festival_bonus: isEmployeeCustom ? explicitFestivalNum : resolvedGrade.basic_wage,
        snack_bill_rate: 40,
        night_bill_rate: 100,
        dearness_allowance: 0,
      });
      if (saveRes.status === 'superseded' || saveRes.status === 'session_changed') {
        return;
      }
      if (!saveRes.ok) {
        toast.error(t('profile.saveFailedCloudError'));
      } else {
        toast.success(t('onboarding.savedToast'));
      }
      navigate('/', { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('common.networkError');
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const progressPct = (step / 4) * 100;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] px-4 py-6 safe-pb">
      <div className="max-w-md mx-auto">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo size={36} />
            <div className="min-w-0">
              <p className="text-xs font-bold text-accent-neon">
                {t('onboarding.stepLabel', { current: step, total: 4 })}
              </p>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)] truncate leading-tight">
                {t('onboarding.progressTitle')}
              </h1>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <ThemeToggle variant="compact" />
            <LanguageToggle />
          </div>
        </div>

        <div className="h-2 w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] overflow-hidden mb-5">
          <motion.div
            className="h-full rounded-full bg-[#67C500] dark:bg-[#B8FF35]"
            initial={false}
            animate={{ width: `${progressPct}%` }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          />
        </div>

        <div className="rounded-card glossy-card p-6">
          <AnimatePresence mode="wait" initial={false}>
            {step === 1 && (
              <motion.div
                key="onboard-step-1"
                initial={{ opacity: 0, x: 18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -18 }}
                transition={{ duration: 0.18 }}
                className="space-y-4"
              >
                <div>
                  <h2 className="text-base sm:text-lg font-bold tracking-tight text-[var(--text-primary)]">
                    {t('onboarding.step1Title')}
                  </h2>
                  <p className="text-xs sm:text-[13px] font-medium text-[var(--text-muted)] mt-0.5 leading-relaxed">
                    {t('onboarding.step1Desc')}
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="ob-fullname"
                    className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
                  >
                    {t('onboarding.fullName')}
                  </label>
                  <div className="relative">
                    <input
                      ref={fullNameRef}
                      id="ob-fullname"
                      type="text"
                      enterKeyHint="next"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          workerIdRef.current?.focus();
                        }
                      }}
                      placeholder={t('onboarding.fullNamePlaceholder')}
                      className="app-input pr-9"
                    />
                    {hasFilledValue(fullName) && <FilledCheckBadge />}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="ob-workerid"
                    className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
                  >
                    {t('onboarding.workerId')}
                  </label>
                  <div className="relative">
                    <input
                      ref={workerIdRef}
                      id="ob-workerid"
                      type="text"
                      enterKeyHint="next"
                      value={workerId}
                      onChange={(e) => setWorkerId(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          handleNext();
                        }
                      }}
                      placeholder={t('onboarding.workerIdPlaceholder')}
                      className="app-input pr-9"
                    />
                    {hasFilledValue(workerId) && <FilledCheckBadge />}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="ob-joindate"
                    className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
                  >
                    {t('onboarding.joinDate')}
                  </label>
                  <SmartDateInput
                    id="ob-joindate"
                    value={joinDate}
                    onChange={setJoinDate}
                    language={language}
                    maxDate={getTodayIsoDate()}
                    ariaLabel={t('onboarding.joinDate')}
                  />
                </div>

                <div>
                  <span className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
                    {t('profile.genderLabel')}
                  </span>
                  <GenderSelector value={gender} onChange={setGender} />
                </div>

                <div>
                  <label
                    htmlFor="ob-bloodgroup"
                    className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
                  >
                    {t('profile.bloodGroupLabel')}
                  </label>
                  <ModernSelect
                    id="ob-bloodgroup"
                    value={bloodGroup}
                    onChange={setBloodGroup}
                    options={bloodGroupOptions}
                    ariaLabel={t('profile.bloodGroupLabel')}
                  />
                </div>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div
                key="onboard-step-2"
                initial={{ opacity: 0, x: 18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -18 }}
                transition={{ duration: 0.18 }}
                className="space-y-4"
              >
                <div>
                  <h2 className="text-base sm:text-lg font-bold tracking-tight text-[var(--text-primary)]">
                    {t('onboarding.step2Title')}
                  </h2>
                  <p className="text-xs sm:text-[13px] font-medium text-[var(--text-muted)] mt-0.5 leading-relaxed">
                    {t('onboarding.step2Desc')}
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="ob-company"
                    className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
                  >
                    {t('onboarding.companyLabel')}
                  </label>
                  <ModernSelect
                    id="ob-company"
                    value={selectedCompanyId}
                    onChange={(nextId) => {
                      setSelectedCompanyId(nextId);
                      const comp = companies.find((c) => c.id === nextId);
                      setBranch(comp?.branches[0] ?? '');
                    }}
                    options={companyOptions}
                    searchable
                    searchPlaceholder={t('onboarding.searchCompanyPlaceholder')}
                    ariaLabel={t('onboarding.companyLabel')}
                    onAddCustom={handleAddCustomFactory}
                    customAddLabel={t('profile.addCustomBtn')}
                    customAddInputPlaceholder={t('profile.customFactoryPlaceholder')}
                    customAddConfirmLabel={t('profile.addBtn')}
                  />
                </div>

                <div>
                  <label
                    htmlFor="ob-branch"
                    className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
                  >
                    {t('onboarding.branchLabel')}
                  </label>
                  {selectedCompany && selectedCompany.branches.length > 0 ? (
                    <ModernSelect
                      id="ob-branch"
                      value={branch}
                      onChange={setBranch}
                      options={branchOptions}
                      searchable
                      searchPlaceholder={t('profile.searchBranchPlaceholder')}
                      ariaLabel={t('onboarding.branchLabel')}
                      onAddCustom={handleAddCustomBranch}
                      customAddLabel={t('profile.addCustomBtn')}
                      customAddInputPlaceholder={t('profile.customBranchPlaceholder')}
                      customAddConfirmLabel={t('profile.addBtn')}
                    />
                  ) : (
                    <div className="relative">
                      <input
                        id="ob-branch"
                        type="text"
                        value={branch}
                        onChange={(e) => setBranch(e.target.value)}
                        placeholder={t('onboarding.branchPlaceholder')}
                        className="app-input pr-9"
                      />
                      {hasFilledValue(branch) && <FilledCheckBadge />}
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label
                      htmlFor="ob-schedule"
                      className="block text-xs font-bold text-[var(--text-secondary)]"
                    >
                      {t('profile.wageSchedule')}
                    </label>
                    <span
                      className={getAppBadgeClass(
                        getScheduleBadgeTone(activeCategoryScheduleMeta),
                        'gap-1.5 text-left'
                      )}
                    >
                      {activeCategoryScheduleMeta.isLegallyEffective ? (
                        <ShieldCheck className="h-3 w-3 shrink-0 stroke-[2.4]" aria-hidden="true" />
                      ) : (
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-current opacity-85 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span>
                        {language === 'bn'
                          ? activeCategoryScheduleMeta.statusLabelBn
                          : activeCategoryScheduleMeta.statusLabelEn}
                      </span>
                    </span>
                  </div>
                  <ModernSelect
                    id="ob-schedule"
                    value={wageScheduleId}
                    onChange={handleScheduleChange}
                    options={scheduleOptions}
                    ariaLabel={t('profile.wageSchedule')}
                  />
                  <p className="mt-1 text-[11px] font-medium text-[var(--text-muted)] leading-snug">
                    {language === 'bn'
                      ? activeCategoryScheduleMeta.sourceBn
                      : activeCategoryScheduleMeta.sourceEn}
                  </p>
                  {activeCategoryScheduleMeta.isDraft && !activeCategoryScheduleMeta.isUnverified && (
                    <div className="mt-1.5 rounded-control bg-[var(--bg-surface-2)] border-l-2 border-[#FF8A24] px-3 py-2 space-y-1">
                      <p className="text-[11px] font-bold text-[#A64700] dark:text-[#FF9E44] leading-snug">
                        {t('profile.draft2026Banner')}
                      </p>
                      {activeCategoryScheduleMeta.hasGrade4TransportDiscrepancy && (
                        <p className="text-[10.5px] font-medium text-[var(--text-secondary)] leading-snug">
                          {t('profile.draft2026Grade4TransportWarning')}
                        </p>
                      )}
                    </div>
                  )}
                  {activeCategoryScheduleMeta.isUnverified && (
                    <div className="mt-1.5 rounded-control bg-[var(--bg-surface-2)] border-l-2 border-[#FF8A24] px-3 py-2 space-y-1">
                      <p className="text-[11px] font-bold text-[#A64700] dark:text-[#FF9E44] leading-snug">
                        {t('profile.unverified2026StaffTitle')}
                      </p>
                      <p className="text-[10.5px] font-medium text-[var(--text-secondary)] leading-snug">
                        {t('profile.unverified2026StaffBody')}
                      </p>
                    </div>
                  )}
                  {activeCategoryScheduleMeta.isLegallyEffective && (
                    <p className="mt-1 text-[10.5px] font-medium text-[var(--text-muted)] leading-snug">
                      {t('profile.active2023ReferenceNote')}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="ob-employment-category"
                    className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
                  >
                    {language === 'bn' ? 'চাকরির ধরন (শ্রমিক / স্টাফ)' : 'Employment Category'}
                  </label>
                  <ModernSelect
                    id="ob-employment-category"
                    value={employmentCategory}
                    onChange={handleEmploymentCategoryChange}
                    options={employmentCategoryOptions}
                    ariaLabel={language === 'bn' ? 'চাকরির ধরন' : 'Employment Category'}
                  />
                </div>

                <div>
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <label
                      htmlFor="ob-grade"
                      className="text-xs font-bold text-[var(--text-secondary)]"
                    >
                      {employmentCategory === 'employee'
                        ? t('profile.employeeGradeLabel')
                        : t('onboarding.gradeLabel')}
                    </label>
                    <InfoHintButton
                      title={t('profile.gradeInfoTitle')}
                      body={t('profile.gradeInfoBody')}
                      ariaLabel={t('profile.gradeInfoTitle')}
                    />
                  </div>
                  <ModernSelect
                    id="ob-grade"
                    value={selectedGradeId}
                    onChange={handleGradeChange}
                    options={gradeOptions}
                    placeholder={
                      activeCategoryScheduleMeta.isUnverified
                        ? t('profile.customContractGradePlaceholder')
                        : t('profile.selectCategoryGradePlaceholder')
                    }
                    emptyText={
                      activeCategoryScheduleMeta.isUnverified
                        ? t('profile.unverified2026StaffEmptyGrades')
                        : undefined
                    }
                    searchable
                    searchPlaceholder={t('profile.searchGradePlaceholder')}
                    ariaLabel={
                      employmentCategory === 'employee'
                        ? t('profile.employeeGradeLabel')
                        : t('onboarding.gradeLabel')
                    }
                    onAddCustom={handleAddCustomGrade}
                    customAddLabel={t('profile.addCustomBtn')}
                    customAddInputPlaceholder={t('profile.customGradePlaceholder')}
                    customAddConfirmLabel={t('profile.addBtn')}
                  />
                  {gradeNeedsSelection && (
                    <p className="mt-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300 leading-snug">
                      {t('profile.categoryGradeResetNotice')}
                    </p>
                  )}
                  {activeCategoryScheduleMeta.isUnverified && !isCustomGradeId(selectedGradeId) && (
                    <p className="mt-1 text-[11px] font-medium text-[var(--text-secondary)] leading-snug">
                      {t('profile.customContractContinueHint')}
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <label
                      htmlFor="ob-designation"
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
                    id="ob-designation"
                    value={designationChoice}
                    onChange={setDesignationChoice}
                    options={designationOptions}
                    searchable
                    searchPlaceholder={t('profile.searchRolePlaceholder')}
                    ariaLabel={t('profile.designationLabel')}
                    onAddCustom={handleAddCustomDesignation}
                    customAddLabel={t('profile.addCustomBtn')}
                    customAddInputPlaceholder={t('profile.customDesignationPlaceholder')}
                    customAddConfirmLabel={t('profile.addBtn')}
                  />
                </div>
              </motion.div>
            )}

            {step === 3 && (
              <motion.div
                key="onboard-step-3"
                initial={{ opacity: 0, x: 18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -18 }}
                transition={{ duration: 0.18 }}
                className="space-y-4"
              >
                <div>
                  <h2 className="text-base sm:text-lg font-bold tracking-tight text-[var(--text-primary)]">
                    {t('onboarding.step3Title')}
                  </h2>
                  <p className="text-xs sm:text-[13px] font-medium text-[var(--text-muted)] mt-0.5 leading-relaxed">
                    {t('onboarding.step3Desc')}
                  </p>
                </div>

                {isUnverifiedEmployeeContract && (
                  <div className="rounded-control bg-[var(--bg-surface-2)] border-l-2 border-[#FF8A24] px-3 py-2">
                    <p className="text-[11px] font-bold text-[#A64700] dark:text-[#FF9E44] leading-snug">
                      {t('onboarding.contractCompensationNotice')}
                    </p>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="ob-basesalary"
                    className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
                  >
                    {isUnverifiedEmployeeContract
                      ? t('onboarding.contractGrossSalaryLabel')
                      : t('onboarding.baseSalaryLabel')}
                  </label>
                  <input
                    ref={baseSalaryRef}
                    id="ob-basesalary"
                    type="number"
                    min="0"
                    enterKeyHint="next"
                    placeholder={
                      isUnverifiedEmployeeContract
                        ? t('onboarding.contractGrossSalaryPlaceholder')
                        : undefined
                    }
                    value={baseSalary}
                    onChange={(e) => {
                      setSalaryManuallyEdited(true);
                      setBaseSalary(e.target.value);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        otRateRef.current?.focus();
                      }
                    }}
                    className={`app-input pr-9 text-base font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(baseSalary) && <FilledCheckBadge />}
                </div>

                {isUnverifiedEmployeeContract && (
                  <div>
                    <label
                      htmlFor="ob-contract-basic"
                      className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
                    >
                      {t('onboarding.contractBasicWageLabel')}
                    </label>
                    <div className="relative">
                      <input
                        id="ob-contract-basic"
                        type="number"
                        min="0"
                        enterKeyHint="next"
                        placeholder={t('onboarding.contractBasicWagePlaceholder')}
                        value={contractBasicWage}
                        onChange={(e) => {
                          setSalaryManuallyEdited(true);
                          setContractBasicWage(e.target.value);
                        }}
                        className={`app-input pr-9 text-base font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                      />
                      {hasFilledValue(contractBasicWage) && <FilledCheckBadge />}
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--text-muted)] leading-snug">
                      {t('onboarding.contractBasicWageHint')}
                    </p>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="ob-otrate"
                    className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
                  >
                    {t('onboarding.otRateLabel')}
                  </label>
                  <div className="relative">
                    <input
                      ref={otRateRef}
                      id="ob-otrate"
                      type="number"
                      step="0.01"
                      min="0"
                      enterKeyHint="next"
                      placeholder={
                        isUnverifiedEmployeeContract
                          ? t('profile.otRequiresContractInfoShort')
                          : undefined
                      }
                      value={otRate}
                      onChange={(e) => {
                        setSalaryManuallyEdited(true);
                        setOtManuallyEdited(true);
                        setOtRate(e.target.value);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          attBonusRef.current?.focus();
                        }
                      }}
                      className={`app-input pr-9 text-base font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                    />
                    {hasFilledValue(otRate) && <FilledCheckBadge />}
                  </div>
                  {isUnverifiedEmployeeContract ? (
                    <p className="mt-1.5 text-xs text-[var(--text-muted)] leading-snug">
                      {t('onboarding.otRequiresContractInfoNotice')}
                    </p>
                  ) : (
                    <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                      {t('onboarding.otRateHint', {
                        rate: formatCurrencyBDT(
                          calculateHourlyOtRate(
                            (
                              presetGrade ??
                              buildCustomWageGrade(
                                selectedGradeId,
                                Math.max(0, Number(baseSalary) || 17000)
                              )
                            ).basic_wage
                          ),
                          language,
                          2
                        ),
                      })}{' '}
                      · {t('onboarding.otOverrideNote')}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="ob-attbonus"
                    className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
                  >
                    {t('onboarding.attendanceBonusLabel')}
                  </label>
                  <div className="relative">
                    <input
                      ref={attBonusRef}
                      id="ob-attbonus"
                      type="number"
                      min="0"
                      enterKeyHint={isUnverifiedEmployeeContract ? 'next' : 'done'}
                      value={attendanceBonus}
                      onChange={(e) => {
                        setSalaryManuallyEdited(true);
                        setAttendanceBonus(e.target.value);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          handleNext();
                        }
                      }}
                      className={`app-input pr-9 text-base font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                    />
                    {hasFilledValue(attendanceBonus) && <FilledCheckBadge />}
                  </div>
                </div>

                {isUnverifiedEmployeeContract && (
                  <div>
                    <label
                      htmlFor="ob-festival-bonus"
                      className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
                    >
                      {t('onboarding.contractFestivalBonusLabel')}
                    </label>
                    <div className="relative">
                      <input
                        id="ob-festival-bonus"
                        type="number"
                        min="0"
                        enterKeyHint="done"
                        placeholder={t('onboarding.contractFestivalBonusPlaceholder')}
                        value={festivalBonus}
                        onChange={(e) => {
                          setSalaryManuallyEdited(true);
                          setFestivalBonus(e.target.value);
                        }}
                        className={`app-input pr-9 text-base font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                      />
                      {hasFilledValue(festivalBonus) && <FilledCheckBadge />}
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--text-muted)] leading-snug">
                      {t('onboarding.contractFestivalBonusHint')}
                    </p>
                  </div>
                )}
              </motion.div>
            )}

            {step === 4 && (
              <motion.div
                key="onboard-step-4"
                initial={{ opacity: 0, x: 18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -18 }}
                transition={{ duration: 0.18 }}
                className="space-y-4"
              >
                <div>
                  <h2 className="text-base sm:text-lg font-bold tracking-tight text-[var(--text-primary)]">
                    {t('onboarding.step4Title')}
                  </h2>
                  <p className="text-xs sm:text-[13px] font-medium text-[var(--text-muted)] mt-0.5 leading-relaxed">
                    {t('onboarding.step4Desc')}
                  </p>
                </div>

                <div className="rounded-card glossy-subcard p-4 space-y-2.5 text-sm">
                  <SummaryRow label={t('onboarding.fullName')} value={fullName} />
                  <SummaryRow label={t('onboarding.workerId')} value={workerId} />
                  <SummaryRow
                    label={t('onboarding.joinDate')}
                    value={formatDateLocalized(joinDate, language)}
                  />
                  <SummaryRow
                    label={t('profile.genderLabel')}
                    value={
                      gender === 'male'
                        ? t('profile.genderMale')
                        : gender === 'female'
                          ? t('profile.genderFemale')
                          : t('profile.genderUnset')
                    }
                  />
                  <SummaryRow
                    label={t('profile.bloodGroupLabel')}
                    value={bloodGroup || t('profile.bloodGroupUnset')}
                  />
                  <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2.5">
                    <SummaryRow label={t('onboarding.companyLabel')} value={selectedCompany?.name ?? ''} />
                    <SummaryRow label={t('onboarding.branchLabel')} value={branch} />
                    <SummaryRow
                      label={language === 'bn' ? 'চাকরির ধরন' : 'Category'}
                      value={
                        employmentCategory === 'employee'
                          ? language === 'bn'
                            ? 'কর্মকর্তা / স্টাফ (Employee)'
                            : 'Employee / Staff'
                          : language === 'bn'
                            ? 'শ্রমিক (Worker)'
                            : 'Worker'
                      }
                    />
                    <SummaryRow
                      label={t('profile.wageSchedule')}
                      value={`${
                        language === 'bn'
                          ? activeCategoryScheduleMeta.statusLabelBn
                          : activeCategoryScheduleMeta.statusLabelEn
                      } (${wageScheduleId === 'rmg-2026' ? '2026' : '2023'})`}
                    />
                    <SummaryRow
                      label={
                        employmentCategory === 'employee'
                          ? t('profile.employeeGradeLabel')
                          : t('onboarding.gradeLabel')
                      }
                      value={
                        isCustomGradeId(selectedGradeId)
                          ? extractCustomGradeName(selectedGradeId)
                          : presetGrade
                            ? language === 'bn' && presetGrade.grade_name_bn
                              ? presetGrade.grade_name_bn
                              : presetGrade.grade_name
                            : t('profile.customContractGradeLabel')
                      }
                    />
                    <SummaryRow
                      label={t('profile.designationLabel')}
                      value={resolveDesignationLabel(resolvedDesignationValue, selectedGradeId, language)}
                    />
                  </div>
                  <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2.5">
                    <SummaryRow
                      label={
                        isUnverifiedEmployeeContract
                          ? t('onboarding.contractGrossSalaryLabel')
                          : t('onboarding.baseSalaryLabel')
                      }
                      value={formatCurrencyBDT(Number(baseSalary) || 0, language)}
                    />
                    {isUnverifiedEmployeeContract && (
                      <SummaryRow
                        label={t('profile.contractBasicWageField')}
                        value={
                          Number(contractBasicWage) > 0
                            ? formatCurrencyBDT(Number(contractBasicWage), language)
                            : t('profile.notEnteredContractBasic')
                        }
                      />
                    )}
                    <SummaryRow
                      label={t('onboarding.otRateLabel')}
                      value={
                        isUnverifiedEmployeeContract && !(Number(otRate) > 0)
                          ? t('profile.otRequiresContractInfoShort')
                          : formatCurrencyBDT(Number(otRate) || 0, language, 2)
                      }
                    />
                    <SummaryRow
                      label={t('onboarding.attendanceBonusLabel')}
                      value={formatCurrencyBDT(Number(attendanceBonus) || 0, language)}
                    />
                    {isUnverifiedEmployeeContract && (
                      <SummaryRow
                        label={t('profile.contractFestivalBonusField')}
                        value={formatCurrencyBDT(Number(festivalBonus) || 0, language)}
                      />
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="mt-6 flex items-center gap-3">
            {step > 1 && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : s))}
                className="btn-md px-4 rounded-control border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-primary)] active:scale-[0.98] transition-transform flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t('onboarding.backBtn')}</span>
              </button>
            )}

            {step < 4 ? (
              <button
                type="button"
                disabled={submitting}
                onClick={handleNext}
                className="btn-md flex-1 liquid-neon-btn px-4 py-3 flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <span>{t('onboarding.nextBtn')}</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting}
                aria-busy={submitting}
                onClick={handleFinish}
                className={`btn-md flex-1 liquid-neon-btn px-4 py-3 flex items-center justify-center gap-2 disabled:opacity-60 ${
                  submitting ? 'btn-loading-active' : ''
                }`}
              >
                <ActionLoadingContent
                  loading={submitting}
                  loadingText={t('common.completing')}
                >
                  <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{t('onboarding.finishBtn')}</span>
                </ActionLoadingContent>
              </button>
            )}
          </div>

          <div className="mt-4 pt-3.5 border-t border-[var(--border-subtle)]">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={handleBackToLogin}
                className="btn-md inline-flex items-center gap-1.5 rounded-control px-2.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] active:scale-[0.98] transition-[transform,opacity,background-color,color,border-color] disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t('onboarding.backToLoginBtn')}</span>
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={handleSkip}
                className="btn-md inline-flex items-center gap-1.5 rounded-control px-3 text-accent-neon hover:bg-[#75E900]/12 dark:hover:bg-[#B8FF35]/12 active:scale-[0.98] transition-[transform,opacity,background-color,color,border-color] disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <span>{t('onboarding.skipBtn')}</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1 text-center text-[11px] font-medium text-[var(--text-muted)]">
              {t('onboarding.skipHint')}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

const SummaryRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="flex items-start justify-between gap-4">
    <span className="text-xs text-[var(--text-muted)] shrink-0">{label}</span>
    <span className="text-xs font-bold text-[var(--text-primary)] text-right tabular-nums">{value}</span>
  </div>
);
