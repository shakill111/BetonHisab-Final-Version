import {
  RMG_DESIGNATIONS,
  STAFF_2023_SCHEDULE_METADATA,
  STAFF_2026_DRAFT_SCHEDULE_METADATA,
  WAGE_SCHEDULES_METADATA,
  buildContractualEmployeeGrade,
  createCustomGradeId,
  getDesignationsForCategory,
  getEmployeeGradesForSchedule,
  getGradesForSchedule,
  isCustomGradeId,
  resolveGradeFromSchedule,
} from '../data/rmgReference';
import type {
  EmploymentCategory,
  LanguagePref,
  LegalWageScheduleStatus,
  WageGrade,
  WageScheduleId,
} from '../types/rmg';
import { calculateGrossFromGrade, calculateHourlyOtRate } from './calculations';
import {
  DEFAULT_LEGAL_WAGE_SCHEDULE_ID,
  normalizeEmploymentCategory,
  normalizeWageScheduleId,
} from './wageScheduleResolver';

export interface ScheduleOptionDescriptor {
  value: WageScheduleId;
  label: string;
  subtitle: string;
  hint: string;
  badge: string;
  legalStatus: LegalWageScheduleStatus;
  isLegallyEffective: boolean;
  isDraft: boolean;
  isUnverifiedForCategory: boolean;
  hasGrade4TransportDiscrepancy: boolean;
}

export interface CategoryScheduleMetadataSummary {
  scheduleId: WageScheduleId;
  employmentCategory: EmploymentCategory;
  legalStatus: LegalWageScheduleStatus;
  isLegallyEffective: boolean;
  isDraft: boolean;
  isUnverified: boolean;
  hasAvailableGrades: boolean;
  hasGrade4TransportDiscrepancy: boolean;
  sourceEn: string;
  sourceBn: string;
  statusLabelEn: string;
  statusLabelBn: string;
  noteEn: string;
  noteBn: string;
}

export interface PreservedCompensation {
  baseSalary: string;
  contractBasicWage?: string;
  customOtRate: string;
  attendanceBonus: string;
  targetBonus: string;
  festivalBonus: string;
}

export type CategorySwitchGradeAction =
  | 'keep_custom'
  | 'keep_compatible_preset'
  | 'requires_selection'
  | 'custom_contract_unavailable';

export interface EmploymentCategorySwitchPlan {
  nextCategory: EmploymentCategory;
  nextGradeId: string;
  gradeAction: CategorySwitchGradeAction;
  previousGradeIncompatible: boolean;
  requiresCustomCompensation: boolean;
  /** True when unedited Worker Grade-derived defaults were cleared for a new Employee contract. */
  clearedWorkerDefaults: boolean;
  nextDesignation: string;
  designationPreserved: boolean;
  availableGrades: WageGrade[];
  preservedCompensation: PreservedCompensation;
}

export interface ScheduleSwitchPlan {
  nextScheduleId: WageScheduleId;
  nextGradeId: string;
  nextBaseSalary: string;
  nextContractBasicWage?: string;
  nextOtRate: string;
  clearedWorkerDefaults?: boolean;
  gradeAction:
    | 'keep_custom'
    | 'matched_preset'
    | 'fallback_preset'
    | 'cleared_unverified'
    | 'kept_incompatible';
  compensationPreserved: boolean;
  isUnverifiedEmployeeSchedule: boolean;
  isDraftSchedule: boolean;
  availableGrades: WageGrade[];
}

/**
 * Returns ONLY the authoritative grades belonging to the requested employment category.
 * - 'worker'   -> Schedule "Ka" via `getGradesForSchedule(scheduleId)`.
 * - 'employee' -> Schedule "Kha" via `getEmployeeGradesForSchedule(scheduleId)`.
 *
 * NEVER returns Worker Schedule "Ka" grades when `employmentCategory === 'employee'`.
 */
export function getCategoryGradesForSchedule(
  employmentCategory: EmploymentCategory | undefined,
  scheduleId?: WageScheduleId | string
): WageGrade[] {
  const cat = normalizeEmploymentCategory(employmentCategory);
  return cat === 'employee'
    ? getEmployeeGradesForSchedule(scheduleId)
    : getGradesForSchedule(scheduleId);
}

/**
 * Returns true if `gradeId` is valid for the given `(employmentCategory, scheduleId)`.
 * Custom grades (`custom:...`) are always valid for both categories.
 * Blank/null grade IDs are treated as valid for employee custom contractual compensation,
 * and not preset-valid for workers.
 */
export function isGradeIdCompatibleWithCategory(
  gradeId: string | null | undefined,
  employmentCategory: EmploymentCategory | undefined,
  scheduleId?: WageScheduleId | string
): boolean {
  const cat = normalizeEmploymentCategory(employmentCategory);
  if (isCustomGradeId(gradeId)) return true;
  if (!gradeId || !gradeId.trim()) {
    return cat === 'employee';
  }
  const available = getCategoryGradesForSchedule(cat, scheduleId);
  return available.some((g) => g.id === gradeId);
}

/**
 * Returns true when an Employee profile does NOT match a verified statutory Schedule "Kha" grade
 * (e.g., unverified 2026 Schedule "Kha", blank/null grade ID, custom contract grade, or stale worker grade).
 */
export function isEmployeeContractWithoutVerifiedGrade(
  employmentCategory: EmploymentCategory | undefined,
  gradeId: string | null | undefined,
  scheduleId?: WageScheduleId | string
): boolean {
  const cat = normalizeEmploymentCategory(employmentCategory);
  if (cat !== 'employee') return false;
  if (!gradeId || isCustomGradeId(gradeId)) return true;
  const employeeGrades = getEmployeeGradesForSchedule(scheduleId);
  return !employeeGrades.some((g) => g.id === gradeId);
}

/**
 * Resolves a display/calculation grade strictly scoped to the employment category.
 * - Workers resolve against Schedule "Ka" via `resolveGradeFromSchedule`.
 * - Employees resolve ONLY against verified Schedule "Kha" grades; when no verified Schedule "Kha"
 *   grade matches (or grade is custom), builds a transparent contractual container via
 *   `buildContractualEmployeeGrade` that NEVER invents a 54% Basic Wage or Worker allowance splits.
 */
export function resolveGradeForCategoryDisplay(
  gradeId: string | null | undefined,
  baseSalary: number,
  employmentCategory: EmploymentCategory | undefined,
  scheduleId?: WageScheduleId | string,
  customOtRate?: number | null,
  contractBasicWage?: number | null
): WageGrade {
  const cat = normalizeEmploymentCategory(employmentCategory);
  if (cat === 'worker') {
    return resolveGradeFromSchedule(gradeId, baseSalary, scheduleId, customOtRate);
  }
  if (isCustomGradeId(gradeId) && gradeId) {
    return buildContractualEmployeeGrade({
      gradeId,
      baseSalary,
      contractBasicWage,
      customOtRate,
    });
  }
  const employeeGrades = getEmployeeGradesForSchedule(scheduleId);
  const matched = gradeId ? employeeGrades.find((g) => g.id === gradeId) : undefined;
  if (matched) return matched;
  return buildContractualEmployeeGrade({
    gradeId: createCustomGradeId('Custom Contract'),
    baseSalary,
    contractBasicWage,
    customOtRate,
  });
}

/**
 * Returns structured legal & verification metadata for a `(employmentCategory, scheduleId)` pair.
 */
export function getScheduleMetadataForCategory(
  employmentCategory: EmploymentCategory | undefined,
  scheduleId?: WageScheduleId | string
): CategoryScheduleMetadataSummary {
  const cat = normalizeEmploymentCategory(employmentCategory);
  const normalizedId = normalizeWageScheduleId(scheduleId) ?? DEFAULT_LEGAL_WAGE_SCHEDULE_ID;
  const workerMeta = WAGE_SCHEDULES_METADATA[normalizedId];
  const grades = getCategoryGradesForSchedule(cat, normalizedId);

  if (cat === 'employee') {
    const staffRecord =
      normalizedId === 'rmg-2026'
        ? STAFF_2026_DRAFT_SCHEDULE_METADATA
        : STAFF_2023_SCHEDULE_METADATA;
    const isUnverified = staffRecord.legal_status === 'unverified' || grades.length === 0;
    const isLegallyEffective = staffRecord.legal_status === 'verified_gazetted';
    return {
      scheduleId: normalizedId,
      employmentCategory: 'employee',
      legalStatus: staffRecord.legal_status,
      isLegallyEffective,
      isDraft: normalizedId === 'rmg-2026',
      isUnverified,
      hasAvailableGrades: grades.length > 0,
      hasGrade4TransportDiscrepancy: false,
      sourceEn: staffRecord.source_document,
      sourceBn:
        normalizedId === 'rmg-2026'
          ? 'খসড়া গেজেট প্রজ্ঞাপন নং ৪০.০৪.০০০০.০০০.০০২.৩৬.০০০৮.২৬.২৪৩ (১২ ডিসেম্বর ২০২৬) — তফসিল-খ (কর্মচারী) পিডিএফ যাচাই বাকি'
          : 'বাংলাদেশ গেজেট অতিরিক্ত, ২০ ডিসেম্বর ২০২৩, পৃষ্ঠা ২৮২০৬–২৮২০৮ (তফসিল-খ — কর্মচারী)',
      statusLabelEn: isLegallyEffective
        ? 'Verified Gazette — Effective Dec 1, 2023'
        : 'Unverified — Official PDF Unavailable',
      statusLabelBn: isLegallyEffective
        ? 'যাচাইকৃত গেজেট — কার্যকর ১ ডিসেম্বর ২০২৩'
        : 'অযাচাইকৃত — মূল সরকারি পিডিএফ পাওয়া যায়নি',
      noteEn: staffRecord.notes_en,
      noteBn: staffRecord.notes_bn,
    };
  }

  const isDraft = workerMeta.legal_status === 'draft' || workerMeta.legal_status === 'proposed';
  const hasGrade4TransportDiscrepancy = Boolean(
    normalizedId === 'rmg-2026' &&
      workerMeta.other_statutory_components?.grade4_transport_print_check_pending === 1
  );

  const resolvedLegalStatus: LegalWageScheduleStatus =
    workerMeta.legal_status ?? (normalizedId === 'rmg-2026' ? 'draft' : 'verified_gazetted');

  return {
    scheduleId: normalizedId,
    employmentCategory: 'worker',
    legalStatus: resolvedLegalStatus,
    isLegallyEffective: resolvedLegalStatus === 'verified_gazetted',
    isDraft,
    isUnverified: false,
    hasAvailableGrades: grades.length > 0,
    hasGrade4TransportDiscrepancy,
    sourceEn: workerMeta.source_en,
    sourceBn: workerMeta.source_bn,
    statusLabelEn: isDraft
      ? 'Draft Proposal — Not Yet Enacted'
      : 'Verified Gazette — Effective Dec 1, 2023',
    statusLabelBn: isDraft
      ? 'খসড়া প্রস্তাব — এখনো কার্যকর হয়নি'
      : 'যাচাইকৃত গেজেট — কার্যকর ১ ডিসেম্বর ২০২৩',
    noteEn: workerMeta.verification_note_en,
    noteBn: workerMeta.verification_note_bn,
  };
}

/**
 * Ordered wage schedule selector options placing the 2026 Draft Recommendation prominently first
 * as the latest 2026 reference proposal, while clearly keeping the 2023 Gazette labeled as
 * the legally effective statutory schedule.
 *
 * IMPORTANT: Presentation order does NOT change `DEFAULT_LEGAL_WAGE_SCHEDULE_ID` ('rmg-2023')
 * or legal-effective-date resolution in `wageScheduleResolver.ts`.
 */
export function getOrderedScheduleOptions(
  language: LanguagePref,
  employmentCategory: EmploymentCategory = 'worker'
): ScheduleOptionDescriptor[] {
  const cat = normalizeEmploymentCategory(employmentCategory);
  const meta2026 = getScheduleMetadataForCategory(cat, 'rmg-2026');
  const meta2023 = getScheduleMetadataForCategory(cat, 'rmg-2023');

  const option2026: ScheduleOptionDescriptor = {
    value: 'rmg-2026',
    label:
      cat === 'employee'
        ? language === 'bn'
          ? '২০২৬ খসড়া তফসিল-খ (কর্মচারী — অযাচাইকৃত)'
          : '2026 Draft Schedule "Kha" (Employee — Unverified)'
        : language === 'bn'
          ? '২০২৬ খসড়া সুপারিশ (সর্বনিম্ন ৳১৭,০০০)'
          : '2026 RMG Draft Recommendation (৳17,000 Floor)',
    subtitle:
      cat === 'employee'
        ? language === 'bn'
          ? 'খসড়া প্রস্তাব · মূল পিডিএফ অযাচাইকৃত · ব্যক্তিগত চুক্তি প্রযোজ্য'
          : 'Draft Proposal — Not Yet Enacted · Schedule "Kha" Unverified'
        : language === 'bn'
          ? 'খসড়া প্রস্তাব — এখনো কার্যকর হয়নি · প্রকাশ: ১২ ডিসেম্বর ২০২৬'
          : 'Draft Proposal — Not Yet Enacted · Published Dec 12, 2026',
    hint:
      cat === 'employee'
        ? language === 'bn'
          ? 'অযাচাইকৃত খসড়া প্রস্তাব · মূল পিডিএফ পাওয়া যায়নি'
          : 'Draft Proposal — Not Yet Enacted · Unverified'
        : language === 'bn'
          ? 'খসড়া প্রস্তাব — এখনো কার্যকর হয়নি'
          : 'Draft Proposal — Not Yet Enacted',
    badge:
      cat === 'employee'
        ? language === 'bn'
          ? '২০২৬ অযাচাইকৃত'
          : '2026 Unverified'
        : language === 'bn'
          ? '২০২৬ খসড়া'
          : '2026 Draft',
    legalStatus: meta2026.legalStatus,
    isLegallyEffective: false,
    isDraft: true,
    isUnverifiedForCategory: meta2026.isUnverified,
    hasGrade4TransportDiscrepancy: meta2026.hasGrade4TransportDiscrepancy,
  };

  const option2023: ScheduleOptionDescriptor = {
    value: 'rmg-2023',
    label:
      cat === 'employee'
        ? language === 'bn'
          ? '২০২৩ গেজেট তফসিল-খ (কর্মচারী · কার্যকর)'
          : '2023 Gazette Schedule "Kha" (Employee · Active)'
        : language === 'bn'
          ? WAGE_SCHEDULES_METADATA['rmg-2023'].label_bn
          : WAGE_SCHEDULES_METADATA['rmg-2023'].label_en,
    subtitle:
      language === 'bn'
        ? 'আইনত কার্যকর গেজেট · ১ ডিসেম্বর ২০২৩ থেকে কার্যকর'
        : 'Legally Effective Gazette · Effective Dec 1, 2023',
    hint:
      language === 'bn'
        ? 'আইনত কার্যকর গেজেট · কার্যকর ১ ডিসেম্বর ২০২৩'
        : 'Legally Effective Gazette · Effective Dec 1, 2023',
    badge: language === 'bn' ? 'কার্যকর' : 'Active',
    legalStatus: meta2023.legalStatus,
    isLegallyEffective: true,
    isDraft: false,
    isUnverifiedForCategory: false,
    hasGrade4TransportDiscrepancy: false,
  };

  return [option2026, option2023];
}

/**
 * Computes a non-destructive state transition when switching between Worker and Employee.
 *
 * Guarantees:
 * - When `compensationManuallyEdited` is true (default), NEVER silently overwrites baseSalary,
 *   contractBasicWage, customOtRate, attendanceBonus, targetBonus, or festivalBonus.
 * - When `isOnboardingDefault` is true AND `compensationManuallyEdited` is false AND switching
 *   to an Employee without a verified Schedule "Kha" grade, clears unedited Worker Grade-derived
 *   defaults (`baseSalary`, `contractBasicWage`, `customOtRate`, `attendanceBonus`) so Worker
 *   Grade 4 rates NEVER masquerade as an Employee's contractual salary.
 * - NEVER silently overwrites a custom (non-preset) designation.
 * - NEVER silently maps Employee roles to Worker Schedule "Ka" grades (or vice versa).
 */
export function planEmploymentCategorySwitch(params: {
  nextCategoryRaw: string;
  wageScheduleId: WageScheduleId;
  currentGradeId: string;
  currentDesignation: string;
  baseSalary: string;
  contractBasicWage?: string;
  customOtRate: string;
  attendanceBonus: string;
  targetBonus?: string;
  festivalBonus?: string;
  compensationManuallyEdited?: boolean;
  isOnboardingDefault?: boolean;
}): EmploymentCategorySwitchPlan {
  const nextCategory = normalizeEmploymentCategory(params.nextCategoryRaw);
  const availableGrades = getCategoryGradesForSchedule(nextCategory, params.wageScheduleId);
  const manuallyEdited = params.compensationManuallyEdited ?? true;

  const fullPreserved: PreservedCompensation = {
    baseSalary: params.baseSalary,
    ...(params.contractBasicWage !== undefined
      ? { contractBasicWage: params.contractBasicWage }
      : {}),
    customOtRate: params.customOtRate,
    attendanceBonus: params.attendanceBonus,
    targetBonus: params.targetBonus ?? '',
    festivalBonus: params.festivalBonus ?? '',
  };

  const shouldClearUneditedWorkerDefaults =
    Boolean(params.isOnboardingDefault) &&
    !manuallyEdited &&
    nextCategory === 'employee' &&
    availableGrades.length === 0 &&
    !isCustomGradeId(params.currentGradeId);

  const preservedCompensation: PreservedCompensation = shouldClearUneditedWorkerDefaults
    ? {
        baseSalary: '',
        contractBasicWage: '',
        customOtRate: '',
        attendanceBonus: '0',
        targetBonus: params.targetBonus ?? '',
        festivalBonus: '',
      }
    : fullPreserved;

  const matchedPresetDesig = RMG_DESIGNATIONS.find((d) => d.id === params.currentDesignation);
  let nextDesignation = params.currentDesignation;
  let designationPreserved = true;
  if (matchedPresetDesig && (matchedPresetDesig.employment_category ?? 'worker') !== nextCategory) {
    const catPresets = getDesignationsForCategory(nextCategory);
    if (catPresets[0]) {
      nextDesignation = catPresets[0].id;
      designationPreserved = false;
    }
  }

  if (isCustomGradeId(params.currentGradeId)) {
    return {
      nextCategory,
      nextGradeId: params.currentGradeId,
      gradeAction: 'keep_custom',
      previousGradeIncompatible: false,
      requiresCustomCompensation: false,
      clearedWorkerDefaults: false,
      nextDesignation,
      designationPreserved,
      availableGrades,
      preservedCompensation,
    };
  }

  const compatiblePreset = availableGrades.find((g) => g.id === params.currentGradeId);
  if (compatiblePreset) {
    return {
      nextCategory,
      nextGradeId: compatiblePreset.id,
      gradeAction: 'keep_compatible_preset',
      previousGradeIncompatible: false,
      requiresCustomCompensation: false,
      clearedWorkerDefaults: false,
      nextDesignation,
      designationPreserved,
      availableGrades,
      preservedCompensation,
    };
  }

  if (nextCategory === 'employee' && availableGrades.length === 0) {
    return {
      nextCategory,
      nextGradeId: '',
      gradeAction: 'custom_contract_unavailable',
      previousGradeIncompatible: Boolean(params.currentGradeId),
      requiresCustomCompensation: true,
      clearedWorkerDefaults: shouldClearUneditedWorkerDefaults,
      nextDesignation,
      designationPreserved,
      availableGrades,
      preservedCompensation,
    };
  }

  const shouldClearUneditedForEmployeeSelection =
    Boolean(params.isOnboardingDefault) &&
    !manuallyEdited &&
    nextCategory === 'employee' &&
    Boolean(params.currentGradeId);

  return {
    nextCategory,
    nextGradeId: '',
    gradeAction: 'requires_selection',
    previousGradeIncompatible: Boolean(params.currentGradeId),
    requiresCustomCompensation: false,
    clearedWorkerDefaults: shouldClearUneditedForEmployeeSelection,
    nextDesignation,
    designationPreserved,
    availableGrades,
    preservedCompensation: shouldClearUneditedForEmployeeSelection
      ? {
          baseSalary: '',
          contractBasicWage: '',
          customOtRate: '',
          attendanceBonus: '0',
          targetBonus: params.targetBonus ?? '',
          festivalBonus: '',
        }
      : preservedCompensation,
  };
}

/**
 * Computes a category-safe state transition when changing the wage schedule selector.
 *
 * - Always resolves grades via `getCategoryGradesForSchedule(employmentCategory, nextScheduleId)`.
 * - NEVER exposes Worker Schedule "Ka" grades to Employee users.
 * - Preserves custom grades and user-entered compensation when switching to unverified 2026
 *   Employee Schedule "Kha" or in profile editing mode.
 */
export function planScheduleSwitch(params: {
  nextScheduleRaw: string;
  employmentCategory: EmploymentCategory;
  currentGradeId: string;
  baseSalary: string;
  contractBasicWage?: string;
  otRate: string;
  otManuallyEdited?: boolean;
  compensationManuallyEdited?: boolean;
  isOnboardingDefault?: boolean;
  preserveExistingCompensation?: boolean;
}): ScheduleSwitchPlan {
  const nextScheduleId: WageScheduleId =
    normalizeWageScheduleId(params.nextScheduleRaw) ?? DEFAULT_LEGAL_WAGE_SCHEDULE_ID;
  const cat = normalizeEmploymentCategory(params.employmentCategory);
  const availableGrades = getCategoryGradesForSchedule(cat, nextScheduleId);
  const isDraftSchedule = nextScheduleId === 'rmg-2026';
  const isUnverifiedEmployeeSchedule = cat === 'employee' && availableGrades.length === 0;
  const manuallyEdited = params.compensationManuallyEdited ?? true;

  if (isCustomGradeId(params.currentGradeId)) {
    return {
      nextScheduleId,
      nextGradeId: params.currentGradeId,
      nextBaseSalary: params.baseSalary,
      nextContractBasicWage: params.contractBasicWage,
      nextOtRate: params.otRate,
      clearedWorkerDefaults: false,
      gradeAction: 'keep_custom',
      compensationPreserved: true,
      isUnverifiedEmployeeSchedule,
      isDraftSchedule,
      availableGrades,
    };
  }

  if (isUnverifiedEmployeeSchedule) {
    const clearUnedited = Boolean(params.isOnboardingDefault) && !manuallyEdited;
    return {
      nextScheduleId,
      nextGradeId: '',
      nextBaseSalary: clearUnedited ? '' : params.baseSalary,
      nextContractBasicWage: clearUnedited ? '' : params.contractBasicWage,
      nextOtRate: clearUnedited ? '' : params.otRate,
      clearedWorkerDefaults: clearUnedited,
      gradeAction: 'cleared_unverified',
      compensationPreserved: !clearUnedited,
      isUnverifiedEmployeeSchedule: true,
      isDraftSchedule,
      availableGrades,
    };
  }

  const matched = params.currentGradeId
    ? availableGrades.find((g) => g.id === params.currentGradeId)
    : undefined;

  if (params.preserveExistingCompensation) {
    const targetGrade = matched ?? availableGrades[availableGrades.length - 1];
    return {
      nextScheduleId,
      nextGradeId: targetGrade ? targetGrade.id : '',
      nextBaseSalary: params.baseSalary,
      nextOtRate: params.otRate,
      gradeAction: matched ? 'matched_preset' : targetGrade ? 'fallback_preset' : 'kept_incompatible',
      compensationPreserved: true,
      isUnverifiedEmployeeSchedule: false,
      isDraftSchedule,
      availableGrades,
    };
  }

  const targetGrade = matched ?? availableGrades[availableGrades.length - 1];
  if (!targetGrade) {
    return {
      nextScheduleId,
      nextGradeId: '',
      nextBaseSalary: params.baseSalary,
      nextOtRate: params.otRate,
      gradeAction: 'kept_incompatible',
      compensationPreserved: true,
      isUnverifiedEmployeeSchedule,
      isDraftSchedule,
      availableGrades,
    };
  }

  return {
    nextScheduleId,
    nextGradeId: targetGrade.id,
    nextBaseSalary: String(calculateGrossFromGrade(targetGrade)),
    nextOtRate: params.otManuallyEdited
      ? params.otRate
      : String(calculateHourlyOtRate(targetGrade.basic_wage)),
    gradeAction: matched ? 'matched_preset' : 'fallback_preset',
    compensationPreserved: false,
    isUnverifiedEmployeeSchedule: false,
    isDraftSchedule,
    availableGrades,
  };
}
