import type {
  AdPlacement,
  AttendanceRecord,
  BloodGroup,
  Company,
  EmploymentCategory,
  Helpline,
  LanguagePref,
  LeaveRequest,
  LegalWageScheduleStatus,
  OvertimeRecord,
  PaySlip,
  RoleDesignationOption,
  WageGrade,
  WageScheduleId,
  WageScheduleMetadata,
  WorkerProfile,
} from '../types/rmg';

export const BLOOD_GROUPS: BloodGroup[] = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];

export const RMG_DESIGNATIONS: RoleDesignationOption[] = [
  {
    id: 'senior-operator',
    label_en: 'Senior Operator / Master',
    label_bn: 'সিনিয়র অপারেটর / মাস্টার',
    default_grade_id: 'grade-1',
    employment_category: 'worker',
    category_en: 'Grade 1 Default',
    category_bn: 'গ্রেড ১ ডিফল্ট',
  },
  {
    id: 'pattern-master',
    label_en: 'Pattern / Sample Maker',
    label_bn: 'প্যাটার্ন / স্যাম্পল মেকার',
    default_grade_id: 'grade-1',
    employment_category: 'worker',
    category_en: 'Technical / Pattern',
    category_bn: 'টেকনিক্যাল / প্যাটার্ন',
  },
  {
    id: 'sewing-operator',
    label_en: 'Sewing Operator',
    label_bn: 'সুইং অপারেটর',
    default_grade_id: 'grade-2',
    employment_category: 'worker',
    category_en: 'Grade 2 Default',
    category_bn: 'গ্রেড ২ ডিফল্ট',
  },
  {
    id: 'quality-inspector',
    label_en: 'Quality Inspector / Checker',
    label_bn: 'কোয়ালিটি ইন্সপেক্টর / চেকার',
    default_grade_id: 'grade-2',
    employment_category: 'worker',
    category_en: 'Quality Control',
    category_bn: 'কোয়ালিটি কন্ট্রোল',
  },
  {
    id: 'senior-qc',
    label_en: 'Senior QC',
    label_bn: 'সিনিয়র কিউসি (QC)',
    default_grade_id: 'grade-1',
    employment_category: 'worker',
    category_en: 'Quality Control',
    category_bn: 'কোয়ালিটি কন্ট্রোল',
  },
  {
    id: 'junior-qc',
    label_en: 'Junior QC',
    label_bn: 'জুনিয়র কিউসি (QC)',
    default_grade_id: 'grade-3',
    employment_category: 'worker',
    category_en: 'Quality Control',
    category_bn: 'কোয়ালিটি কন্ট্রোল',
  },
  {
    id: 'cutting-operator',
    label_en: 'Cutting Operator',
    label_bn: 'কাটিং অপারেটর',
    default_grade_id: 'grade-2',
    employment_category: 'worker',
    category_en: 'Cutting Section',
    category_bn: 'কাটিং সেকশন',
  },
  {
    id: 'junior-operator',
    label_en: 'Junior Operator',
    label_bn: 'জুনিয়র অপারেটর',
    default_grade_id: 'grade-3',
    employment_category: 'worker',
    category_en: 'Grade 3 Default',
    category_bn: 'গ্রেড ৩ ডিফল্ট',
  },
  {
    id: 'finishing-ironman',
    label_en: 'Finishing / Ironman',
    label_bn: 'ফিনিশিং / আয়রনম্যান',
    default_grade_id: 'grade-3',
    employment_category: 'worker',
    category_en: 'Finishing Section',
    category_bn: 'ফিনিশিং সেকশন',
  },
  {
    id: 'general-helper',
    label_en: 'General Helper',
    label_bn: 'সাধারণ হেল্পার',
    default_grade_id: 'grade-4',
    employment_category: 'worker',
    category_en: 'Grade 4 Default',
    category_bn: 'গ্রেড ৪ ডিফল্ট',
  },
  {
    id: 'packer-folder',
    label_en: 'Packer / Folder',
    label_bn: 'প্যাকার / ফোল্ডার',
    default_grade_id: 'grade-4',
    employment_category: 'worker',
    category_en: 'Packing Section',
    category_bn: 'প্যাকিং সেকশন',
  },
  // Staff / Employee / Officer classifications (separate from Schedule "Ka" worker grades)
  {
    id: 'assistant-supervisor',
    label_en: 'Assistant Supervisor',
    label_bn: 'সহকারী সুপারভাইজার',
    default_grade_id: 'custom:Staff / Employee',
    employment_category: 'employee',
    category_en: 'Staff / Supervision',
    category_bn: 'স্টাফ / সুপারভিশন',
  },
  {
    id: 'supervisor',
    label_en: 'Supervisor',
    label_bn: 'সুপারভাইজার',
    default_grade_id: 'custom:Staff / Employee',
    employment_category: 'employee',
    category_en: 'Staff / Supervision',
    category_bn: 'স্টাফ / সুপারভিশন',
  },
  {
    id: 'hr-officer',
    label_en: 'HR Officer',
    label_bn: 'এইচআর অফিসার',
    default_grade_id: 'custom:Staff / Employee',
    employment_category: 'employee',
    category_en: 'Staff / Administration',
    category_bn: 'স্টাফ / প্রশাসন',
  },
  {
    id: 'accounts-officer',
    label_en: 'Accounts Officer',
    label_bn: 'হিসাবরক্ষণ অফিসার',
    default_grade_id: 'custom:Staff / Employee',
    employment_category: 'employee',
    category_en: 'Staff / Accounts',
    category_bn: 'স্টাফ / হিসাব বিভাগ',
  },
  {
    id: 'manager',
    label_en: 'Manager',
    label_bn: 'ম্যানেজার',
    default_grade_id: 'custom:Staff / Employee',
    employment_category: 'employee',
    category_en: 'Management / Officer',
    category_bn: 'ব্যবস্থাপনা / কর্মকর্তা',
  },
];

export const GRADE_DEFAULT_DESIGNATION: Record<string, string> = {
  'grade-1': 'senior-operator',
  'grade-2': 'sewing-operator',
  'grade-3': 'junior-operator',
  'grade-4': 'general-helper',
};

export function getDefaultDesignationIdForGrade(gradeId: string | null | undefined): string {
  if (gradeId && GRADE_DEFAULT_DESIGNATION[gradeId]) {
    return GRADE_DEFAULT_DESIGNATION[gradeId];
  }
  return 'general-helper';
}

export function getDesignationsForCategory(category?: EmploymentCategory): RoleDesignationOption[] {
  if (!category) return RMG_DESIGNATIONS;
  return RMG_DESIGNATIONS.filter((d) => (d.employment_category ?? 'worker') === category);
}

export function resolveEmploymentCategoryFromDesignation(
  designation: string | undefined
): EmploymentCategory {
  const target = designation?.trim();
  if (!target) return 'worker';
  const matched = RMG_DESIGNATIONS.find((d) => d.id === target);
  if (matched?.employment_category) return matched.employment_category;
  return 'worker';
}

export function resolveDesignationLabel(
  designation: string | undefined,
  gradeId: string | null | undefined,
  language: LanguagePref
): string {
  const target = designation?.trim() || getDefaultDesignationIdForGrade(gradeId);
  const matched = RMG_DESIGNATIONS.find((d) => d.id === target);
  if (matched) {
    return language === 'bn' ? matched.label_bn : matched.label_en;
  }
  return target;
}

// 2026 RMG Draft Recommendation Grades — legacy compatibility table preserved for existing
// profiles & Phase 2 tests. LEGAL STATUS: DRAFT (NOT enacted as a final SRO as of Dec 19, 2026).
// Do NOT auto-activate in ordinary statutory payroll calculations.
export const RMG_2026_GRADES: WageGrade[] = [
  {
    id: 'grade-1',
    grade_name: 'Grade 1 — Senior Operator / Master',
    grade_name_bn: 'গ্রেড ১ — সিনিয়র অপারেটর / মাস্টার',
    basic_wage: 11900,
    house_rent: 5950,
    medical: 950,
    conveyance: 700,
    food: 2000,
    default_ot_rate: 114.42,
  },
  {
    id: 'grade-2',
    grade_name: 'Grade 2 — Sewing / Knitting Operator',
    grade_name_bn: 'গ্রেড ২ — সুইং / নিটিং অপারেটর',
    basic_wage: 11000,
    house_rent: 5500,
    medical: 950,
    conveyance: 650,
    food: 1900,
    default_ot_rate: 105.77,
  },
  {
    id: 'grade-3',
    grade_name: 'Grade 3 — Junior Operator / Ironman',
    grade_name_bn: 'গ্রেড ৩ — জুনিয়র অপারেটর / আয়রনম্যান',
    basic_wage: 10500,
    house_rent: 5250,
    medical: 950,
    conveyance: 650,
    food: 1850,
    default_ot_rate: 100.96,
  },
  {
    id: 'grade-4',
    grade_name: 'Grade 4 — General Helper (2026 Draft Floor)',
    grade_name_bn: 'গ্রেড ৪ — সাধারণ হেল্পার (২০২৬ খসড়া ন্যূনতম মজুরি)',
    basic_wage: 9180,
    house_rent: 4590,
    medical: 900,
    conveyance: 600,
    food: 1730,
    default_ot_rate: 88.27,
  },
];

// Official Dec 12, 2026 Draft Gazette figures (Notification No. 40.04.0000.000.002.36.0008.26.243).
// Reference ONLY — subject to 14-day objection/review window; NOT enacted as a final wage order.
export const RMG_2026_DRAFT_GAZETTE_GRADES: WageGrade[] = [
  {
    id: 'grade-1',
    grade_name: 'Grade 1 — Senior Operator / Senior Cutter (2026 Draft)',
    grade_name_bn: 'গ্রেড ১ — সিনিয়র অপারেটর / সিনিয়র কাটার (২০২৬ খসড়া)',
    basic_wage: 12180,
    house_rent: 6090,
    medical: 1000,
    conveyance: 730,
    food: 1500,
    default_ot_rate: 117.12,
  },
  {
    id: 'grade-2',
    grade_name: 'Grade 2 — Operator / Quality Inspector (2026 Draft)',
    grade_name_bn: 'গ্রেড ২ — অপারেটর / কোয়ালিটি ইন্সপেক্টর (২০২৬ খসড়া)',
    basic_wage: 11180,
    house_rent: 5590,
    medical: 1000,
    conveyance: 730,
    food: 1500,
    default_ot_rate: 107.5,
  },
  {
    id: 'grade-3',
    grade_name: 'Grade 3 — Junior Operator / Experienced Helper (2026 Draft)',
    grade_name_bn: 'গ্রেড ৩ — জুনিয়র অপারেটর / অভিজ্ঞ হেল্পার (২০২৬ খসড়া)',
    basic_wage: 10648,
    house_rent: 5324,
    medical: 1000,
    conveyance: 730,
    food: 1500,
    default_ot_rate: 102.38,
  },
  {
    id: 'grade-4',
    grade_name: 'Grade 4 — General Helper (2026 Draft Floor)',
    grade_name_bn: 'গ্রেড ৪ — সাধারণ হেল্পার (২০২৬ খসড়া সর্বনিম্ন)',
    basic_wage: 9180,
    house_rent: 4590,
    medical: 1000,
    conveyance: 730,
    food: 1500,
    default_ot_rate: 88.27,
  },
];

// Legally Effective 2023 Bangladesh RMG Minimum Wage Gazette (Effective Dec 1, 2023; published Dec 20, 2023)
export const OFFICIAL_2023_GRADES: WageGrade[] = [
  {
    id: 'grade-1',
    grade_name: 'Grade 1 — Senior Master / Quality Inspector',
    grade_name_bn: 'গ্রেড ১ — সিনিয়র মাস্টার / কোয়ালিটি ইন্সপেক্টর',
    basic_wage: 8200,
    house_rent: 4100,
    medical: 750,
    conveyance: 450,
    food: 1250,
    default_ot_rate: 78.85,
  },
  {
    id: 'grade-2',
    grade_name: 'Grade 2 — Senior Sewing / Knitting Operator',
    grade_name_bn: 'গ্রেড ২ — সিনিয়র সুইং / নিটিং অপারেটর',
    basic_wage: 7750,
    house_rent: 3875,
    medical: 750,
    conveyance: 450,
    food: 1250,
    default_ot_rate: 74.52,
  },
  {
    id: 'grade-3',
    grade_name: 'Grade 3 — Junior Operator / Ironman',
    grade_name_bn: 'গ্রেড ৩ — জুনিয়র অপারেটর / আয়রনম্যান',
    basic_wage: 7250,
    house_rent: 3625,
    medical: 750,
    conveyance: 450,
    food: 1250,
    default_ot_rate: 69.71,
  },
  {
    id: 'grade-4',
    grade_name: 'Grade 4 — General Helper (2023 Minimum Wage)',
    grade_name_bn: 'গ্রেড ৪ — সাধারণ হেল্পার (২০২৩ ন্যূনতম মজুরি)',
    basic_wage: 6700,
    house_rent: 3350,
    medical: 750,
    conveyance: 450,
    food: 1250,
    default_ot_rate: 64.42,
  },
];

export const WAGE_SCHEDULES_METADATA: Record<WageScheduleId, WageScheduleMetadata> = {
  'rmg-2026': {
    id: 'rmg-2026',
    year: 2026,
    version: '2026-draft-1',
    industry_type: 'factory',
    employment_category: 'worker',
    label_en: '2026 RMG Draft Recommendation (৳17,000 Floor)',
    label_bn: '২০২৬ খসড়া সুপারিশ (সর্বনিম্ন ৳১৭,০০০)',
    source_en:
      'Ministry of Labour & Employment / Minimum Wage Board — Draft Gazette Notification No. 40.04.0000.000.002.36.0008.26.243',
    source_bn:
      'শ্রম ও কর্মসংস্থান মন্ত্রণালয় / নিম্নতম মজুরি বোর্ড — খসড়া গেজেট প্রজ্ঞাপন নং ৪০.০৪.০০০০.০০০.০০২.৩৬.০০০৮.২৬.২৪৩',
    source_reference: 'Notification No. 40.04.0000.000.002.36.0008.26.243 (pp. 27825–27839)',
    source_url: 'https://www.dpp.gov.bd/',
    published_date: '2026-12-12',
    effective_from: null,
    effective_to: null,
    proposed_effective_date: '2026-12-01',
    effective_date: '2026-12-01',
    legal_status: 'draft',
    is_legally_effective: false,
    annual_increment_percent: 5,
    apprentice_gross_bdt: 13505,
    other_statutory_components: {
      medical_draft_bdt: 1000,
      transport_draft_bdt: 730,
      food_draft_bdt: 1500,
      min_adjustment_increase_bdt: 2000,
    },
    verification_status: 'draft',
    verification_note_en:
      'DRAFT RECOMMENDATION ONLY — NOT YET ENACTED as a final SRO as of Dec 19, 2026. Published Dec 12, 2026 with a 14-day objection window. Draft gazette allowance line items are Medical ৳1,000, Transport ৳730, Food ৳1,500 (Grades 1–4 gross: ৳21,500 / ৳20,000 / ৳19,202 / ৳17,000; Apprentice: ৳13,505). Legacy preset rows remain in this app for backward compatibility; ordinary statutory calculations default to the legally effective 2023 Gazette until a final 2026 notification is published.',
    verification_note_bn:
      'শুধুমাত্র খসড়া সুপারিশ — ১৯ ডিসেম্বর ২০২৬ পর্যন্ত চূড়ান্ত এসআরও গেজেট হিসেবে কার্যকর হয়নি। ১২ ডিসেম্বর ২০২৬ তারিখে ১৪ দিনের আপত্তি/মতামত সময়সীমাসহ প্রকাশিত। খসড়া গেজেটে ভাতা: চিকিৎসা ৳১,০০০, যাতায়াত ৳৭৩০, খাদ্য ৳১,৫০০ (গ্রেড ১–৪ মোট: ৳২১,৫০০ / ৳২০,০০০ / ৳১৯,২০২ / ৳১৭,০০০; শিক্ষানবিশ: ৳১৩,৫০৫)। চূড়ান্ত প্রজ্ঞাপন না হওয়া পর্যন্ত সাধারণ আইনি হিসাব ২০২৩ সালের কার্যকর গেজেট অনুযায়ী চলবে।',
    revision_history_en: [
      'Dec 20, 2023: Ministry Gazette fixed legally effective RMG minimum wage (৳12,500 floor, effective Dec 1, 2023).',
      'Dec 12, 2026: Draft Recommendation Notification No. 40.04.0000.000.002.36.0008.26.243 published (৳17,000 proposed floor; 14-day objection window; NOT yet final).',
    ],
    revision_history_bn: [
      '২০ ডিসেম্বর ২০২৩: শ্রম মন্ত্রণালয়ের চূড়ান্ত গেজেটে সর্বনিম্ন ৳১২,৫০০ নির্ধারণ (কার্যকর ১ ডিসেম্বর ২০২৩)।',
      '১২ ডিসেম্বর ২০২৬: খসড়া সুপারিশ প্রজ্ঞাপন নং ৪০.০৪.০০০০.০০০.০০২.৩৬.০০০৮.২৬.২৪৩ প্রকাশিত (প্রস্তাবিত সর্বনিম্ন ৳১৭,০০০; ১৪ দিনের আপত্তি সময়সীমা; এখনো চূড়ান্ত নয়)।',
    ],
  },
  'rmg-2023': {
    id: 'rmg-2023',
    year: 2023,
    version: '2023-final-1',
    industry_type: 'factory',
    employment_category: 'worker',
    label_en: '2023 RMG Gazette (৳12,500 Floor · Active)',
    label_bn: '২০২৩ গেজেট (সর্বনিম্ন ৳১২,৫০০ · কার্যকর)',
    source_en:
      'Ministry of Labour & Employment Extraordinary Gazette (Notification dated Dec 18, 2023; published Dec 20, 2023)',
    source_bn:
      'শ্রম ও কর্মসংস্থান মন্ত্রণালয় অতিরিক্ত গেজেট (প্রজ্ঞাপন তারিখ ১৮ ডিসেম্বর ২০২৩; প্রকাশিত ২০ ডিসেম্বর ২০২৩)',
    source_reference: 'Bangladesh Gazette Extraordinary, Dec 20, 2023 (Schedule "Ka", BLA Sec. 139–140)',
    source_url: 'https://www.dpp.gov.bd/',
    published_date: '2023-12-20',
    effective_from: '2023-12-01',
    effective_to: null,
    proposed_effective_date: null,
    effective_date: '2023-12-01',
    legal_status: 'verified_gazetted',
    is_legally_effective: true,
    annual_increment_percent: 5,
    other_statutory_components: {
      medical_bdt: 750,
      transport_bdt: 450,
      food_bdt: 1250,
    },
    verification_status: 'verified_gazetted',
    verification_note_en:
      'Legally effective Bangladesh RMG minimum wage schedule as of Dec 19, 2026 (Schedule "Ka" workers; Grade 4 floor ৳12,500 = Basic ৳6,700 + 50% House Rent ৳3,350 + Medical ৳750 + Transport ৳450 + Food ৳1,250; 5% annual basic increment). Note: Grades 1–3 preset values in-app await direct line-by-line DPP PDF reconciliation (secondary extracts cite Grade 1 ৳15,035 / Basic ৳8,390 and Grade 2 ৳14,273 / Basic ৳7,882).',
    verification_note_bn:
      '১৯ ডিসেম্বর ২০২৬ পর্যন্ত বাংলাদেশে আইনত কার্যকর গার্মেন্টস ন্যূনতম মজুরি কাঠামো (তফসিল-ক শ্রমিক; গ্রেড-৪ সর্বনিম্ন ৳১২,৫০০ = মূল ৳৬,৭০০ + ৫০% বাড়ি ভাড়া ৳৩,৩৫০ + চিকিৎসা ৳৭৫০ + যাতায়াত ৳৪৫০ + খাদ্য ৳১,২৫০; বার্ষিক ৫% ইনক্রিমেন্ট)। নোট: গ্রেড ১–৩ এর মানগুলো মূল ডিপিপি পিডিএফ থেকে লাইন-বাই-লাইন পুনঃযাচাই বাকি (দ্বিতীয়ক সূত্রে গ্রেড ১ ৳১৫,০৩৫ ও গ্রেড ২ ৳১৪,২৭৩ উল্লেখ আছে)।',
    revision_history_en: [
      'Dec 20, 2023: Official Extraordinary Gazette published (effective Dec 1, 2023) establishing ৳12,500 entry floor and 5% annual basic increment.',
    ],
    revision_history_bn: [
      '২০ ডিসেম্বর ২০২৩: সরকারি অতিরিক্ত গেজেট প্রকাশ (কার্যকর ১ ডিসেম্বর ২০২৩) — সর্বনিম্ন ৳১২,৫০০ ও বার্ষিক ৫% ইনক্রিমেন্ট নির্ধারণ।',
    ],
  },
};

export interface VersionedWageScheduleRecord {
  id: string;
  scheduleId?: WageScheduleId;
  industry_type: 'factory';
  employment_category: EmploymentCategory;
  year: number;
  version: string;
  published_date: string;
  effective_from: string | null;
  effective_to: string | null;
  proposed_effective_date: string | null;
  legal_status: LegalWageScheduleStatus;
  source_document: string;
  source_url: string;
  annual_increment_percent: number;
  apprentice_gross_bdt?: number;
  grades: WageGrade[];
  notes_en: string;
  notes_bn: string;
}

// Reference metadata for 2023 Schedule "Kha" (তফসিল-খ — employees/staff/clerical/supervisory).
// Middle grades are intentionally NOT fabricated here pending direct DPP PDF extraction.
export const STAFF_2023_SCHEDULE_METADATA: VersionedWageScheduleRecord = {
  id: 'rmg-2023-staff',
  industry_type: 'factory',
  employment_category: 'employee',
  year: 2023,
  version: '2023-final-kha-partial',
  published_date: '2023-12-20',
  effective_from: '2023-12-01',
  effective_to: null,
  proposed_effective_date: null,
  legal_status: 'verified_gazetted',
  source_document: 'Bangladesh Gazette Extraordinary, Dec 20, 2023 (Schedule "Kha" — Staff/Employees)',
  source_url: 'https://www.dpp.gov.bd/',
  annual_increment_percent: 5,
  apprentice_gross_bdt: 9950,
  grades: [
    {
      id: 'staff-grade-1',
      grade_name: 'Staff Grade 1 (Schedule "Kha" Reference)',
      grade_name_bn: 'স্টাফ গ্রেড ১ (তফসিল-খ রেফারেন্স)',
      basic_wage: 10900,
      house_rent: 5450,
      medical: 750,
      conveyance: 450,
      food: 1250,
      default_ot_rate: 104.81,
    },
  ],
  notes_en:
    'Separate Schedule "Kha" covers non-production staff/employees/clerks (6-month probation consolidated ৳9,950). Other staff grades vary by factory and are NOT fabricated; employees should enter their own contract salary.',
  notes_bn:
    'তফসিল-খ উৎপাদন-বহির্ভূত স্টাফ/কর্মচারী/ক্লার্কদের জন্য প্রযোজ্য (৬ মাসের শিক্ষানবিশ বেতন ৳৯,৯৫০)। অন্যান্য স্টাফ গ্রেড যাচাইকৃত পূর্ণাঙ্গ পিডিএফ না থাকায় এখানে বানিয়ে লেখা হয়নি—ব্যবহারকারী নিজেই চুক্তির বেতন বসাতে পারবেন।',
};

export const WAGE_SCHEDULE_REGISTRY: VersionedWageScheduleRecord[] = [
  {
    id: 'rmg-2023',
    scheduleId: 'rmg-2023',
    industry_type: 'factory',
    employment_category: 'worker',
    year: 2023,
    version: '2023-final-1',
    published_date: '2023-12-20',
    effective_from: '2023-12-01',
    effective_to: null,
    proposed_effective_date: null,
    legal_status: 'verified_gazetted',
    source_document: WAGE_SCHEDULES_METADATA['rmg-2023'].source_reference ?? '',
    source_url: 'https://www.dpp.gov.bd/',
    annual_increment_percent: 5,
    grades: OFFICIAL_2023_GRADES,
    notes_en: WAGE_SCHEDULES_METADATA['rmg-2023'].verification_note_en,
    notes_bn: WAGE_SCHEDULES_METADATA['rmg-2023'].verification_note_bn,
  },
  {
    id: 'rmg-2026',
    scheduleId: 'rmg-2026',
    industry_type: 'factory',
    employment_category: 'worker',
    year: 2026,
    version: '2026-draft-1',
    published_date: '2026-12-12',
    effective_from: null,
    effective_to: null,
    proposed_effective_date: '2026-12-01',
    legal_status: 'draft',
    source_document: WAGE_SCHEDULES_METADATA['rmg-2026'].source_reference ?? '',
    source_url: 'https://www.dpp.gov.bd/',
    annual_increment_percent: 5,
    apprentice_gross_bdt: 13505,
    grades: RMG_2026_DRAFT_GAZETTE_GRADES,
    notes_en: WAGE_SCHEDULES_METADATA['rmg-2026'].verification_note_en,
    notes_bn: WAGE_SCHEDULES_METADATA['rmg-2026'].verification_note_bn,
  },
  STAFF_2023_SCHEDULE_METADATA,
];

export const CUSTOM_GRADE_PREFIX = 'custom:';

export function isCustomGradeId(gradeId: string | null | undefined): boolean {
  return typeof gradeId === 'string' && gradeId.startsWith(CUSTOM_GRADE_PREFIX);
}

export function extractCustomGradeName(gradeId: string | null | undefined): string {
  if (!isCustomGradeId(gradeId) || !gradeId) return '';
  return gradeId.slice(CUSTOM_GRADE_PREFIX.length).trim();
}

export function createCustomGradeId(name: string): string {
  return `${CUSTOM_GRADE_PREFIX}${name.trim()}`;
}

export function buildCustomWageGrade(
  gradeId: string,
  baseSalary: number,
  customOtRate?: number | null
): WageGrade {
  const label = extractCustomGradeName(gradeId) || 'Custom Grade';
  const gross = Number.isFinite(baseSalary) && baseSalary > 0 ? Math.round(baseSalary * 100) / 100 : 17000;
  const rawBasic = Math.round(gross * 0.54);
  const basic_wage = Math.min(gross, Math.max(1, rawBasic));
  const rawHouseRent = Math.round(basic_wage * 0.5);
  const house_rent = Math.min(Math.max(0, gross - basic_wage), rawHouseRent);
  const remaining = Math.max(0, gross - basic_wage - house_rent);
  const medical = Math.min(900, Math.round(remaining * 0.28));
  const conveyance = Math.min(600, Math.round(remaining * 0.18));
  const food = Math.max(0, Math.round((gross - basic_wage - house_rent - medical - conveyance) * 100) / 100);
  const computedOt =
    typeof customOtRate === 'number' && Number.isFinite(customOtRate) && customOtRate > 0
      ? Math.round(customOtRate * 100) / 100
      : Math.round(((basic_wage / 208) * 2) * 100) / 100;

  return {
    id: gradeId,
    grade_name: label,
    grade_name_bn: label,
    basic_wage,
    house_rent,
    medical,
    conveyance,
    food,
    default_ot_rate: computedOt,
  };
}

export function getGradesForSchedule(scheduleId?: WageScheduleId): WageGrade[] {
  return scheduleId === 'rmg-2023' ? OFFICIAL_2023_GRADES : RMG_2026_GRADES;
}

export function resolveGradeFromSchedule(
  gradeId: string | null | undefined,
  baseSalary: number,
  scheduleId?: WageScheduleId,
  customOtRate?: number | null
): WageGrade {
  const scheduleGrades = getGradesForSchedule(scheduleId);
  if (isCustomGradeId(gradeId) && gradeId) {
    return buildCustomWageGrade(gradeId, baseSalary, customOtRate);
  }
  return (
    scheduleGrades.find((g) => g.id === gradeId) ??
    scheduleGrades[scheduleGrades.length - 1] ??
    RMG_2026_GRADES[3]
  );
}

export const INITIAL_COMPANIES: Company[] = [
  {
    id: 'comp-1',
    name: 'Desh Knitwear & Apparels Ltd.',
    branches: ['Gazipur Unit-1', 'Ashulia Unit-2', 'Savar EPZ'],
    min_wage_grade: 'Grade 4',
  },
  {
    id: 'comp-2',
    name: 'Padma Denim & Garments Ltd.',
    branches: ['Chattogram CEPZ', 'Narayanganj BSCIC'],
    min_wage_grade: 'Grade 4',
  },
  {
    id: 'comp-3',
    name: 'Jamuna Green Textile Mills',
    branches: ['Bhaluka Mymensingh', 'Tongi Industrial Area'],
    min_wage_grade: 'Grade 3',
  },
];

export const OFFICIAL_HELPLINES: Helpline[] = [
  {
    id: 'hl-1',
    title: 'DIFE Labor Inspection & Wage Helpline',
    title_bn: 'কলকারখানা ও প্রতিষ্ঠান পরিদর্শন অধিদপ্তর (মজুরি হেল্পলাইন)',
    number: '16357',
    category: 'wage_dispute',
  },
  {
    id: 'hl-2',
    title: 'Industrial Police Control Room',
    title_bn: 'শিল্পাঞ্চল পুলিশ (Industrial Police)',
    number: '01320182000',
    category: 'safety',
  },
  {
    id: 'hl-3',
    title: 'Women & Children Repression Prevention',
    title_bn: 'নারী ও শিশু নির্যাতন প্রতিরোধ হেল্পলাইন',
    number: '109',
    category: 'safety',
  },
  {
    id: 'hl-4',
    title: 'Bangladesh National Emergency Service',
    title_bn: 'জাতীয় জরুরি সেবা',
    number: '999',
    category: 'emergency',
  },
  {
    id: 'hl-5',
    title: 'National Legal Aid Helpline',
    title_bn: 'জাতীয় আইনগত সহায়তা হেল্পলাইন',
    number: '16430',
    category: 'legal_aid',
  },
  {
    id: 'hl-6',
    title: 'BLAST Worker Legal Aid Cell',
    title_bn: 'ব্লাস্ট শ্রমিক আইনি সহায়তা সেল',
    number: '01715220220',
    category: 'legal_aid',
  },
];

export const INITIAL_ADS: AdPlacement[] = [
  {
    id: 'ad-1',
    title: 'bKash Worker Salary Protection & Savings',
    description: 'Zero-fee cash-out tips and monthly DPS savings guide for RMG workers.',
    image_url: '',
    target_url: '/info',
    placement: 'dashboard',
    is_active: true,
  },
];

export function createInitialSeedData(
  monthYear: string,
  todayIso?: string
): {
  profile: WorkerProfile;
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
  leaves: LeaveRequest[];
  paySlips: PaySlip[];
} {
  const d = (day: number) => `${monthYear}-${String(day).padStart(2, '0')}`;
  const [yr, mo] = monthYear.split('-').map(Number);
  const prevDt = new Date(Date.UTC(yr, mo - 2, 1));
  const prevMonthYear = `${prevDt.getUTCFullYear()}-${String(prevDt.getUTCMonth() + 1).padStart(2, '0')}`;
  const p = (day: number) => `${prevMonthYear}-${String(day).padStart(2, '0')}`;

  // Clamp sample current-month days so demo data never creates fake future entries
  const parsedTodayDay =
    todayIso && todayIso.startsWith(`${monthYear}-`)
      ? Number(todayIso.slice(8, 10))
      : 10;
  const maxCurrentDay = Number.isFinite(parsedTodayDay) && parsedTodayDay >= 1
    ? Math.min(28, parsedTodayDay)
    : 10;

  const candidateDays: Array<{
    day: number;
    status: AttendanceRecord['status'];
    note: string;
    isHolidayAdjustment: boolean;
    otHours: number;
    snackBill: boolean;
    nightBill: boolean;
    otAmount: number;
  }> = [
    {
      day: 1,
      status: 'present',
      note: 'Line 3 Sewing',
      isHolidayAdjustment: false,
      otHours: 2,
      snackBill: true,
      nightBill: false,
      otAmount: 216.54,
    },
    {
      day: 2,
      status: 'present',
      note: 'Line 3 Sewing',
      isHolidayAdjustment: false,
      otHours: 3,
      snackBill: true,
      nightBill: false,
      otAmount: 304.81,
    },
    {
      day: 3,
      status: 'present',
      note: 'Shipment Prep',
      isHolidayAdjustment: false,
      otHours: 2.5,
      snackBill: true,
      nightBill: false,
      otAmount: 260.68,
    },
    {
      day: 4,
      status: 'friday_duty',
      note: 'Urgent Export Order',
      isHolidayAdjustment: false,
      otHours: 4,
      snackBill: true,
      nightBill: false,
      otAmount: 393.08,
    },
    {
      day: 5,
      status: 'present',
      note: 'Line 3 Sewing',
      isHolidayAdjustment: false,
      otHours: 5,
      snackBill: true,
      nightBill: false,
      otAmount: 481.35,
    },
    {
      day: 7,
      status: 'present',
      note: 'Line 3 Sewing',
      isHolidayAdjustment: false,
      otHours: 2,
      snackBill: false,
      nightBill: false,
      otAmount: 176.54,
    },
    {
      day: 8,
      status: 'present',
      note: 'Quality Inspection',
      isHolidayAdjustment: false,
      otHours: 7,
      snackBill: true,
      nightBill: true,
      otAmount: 757.89,
    },
    {
      day: 9,
      status: 'present',
      note: 'Line 3 Sewing',
      isHolidayAdjustment: false,
      otHours: 0,
      snackBill: false,
      nightBill: false,
      otAmount: 0,
    },
    {
      day: 10,
      status: 'present',
      note: 'Buyer Audit Prep',
      isHolidayAdjustment: false,
      otHours: 2,
      snackBill: false,
      nightBill: false,
      otAmount: 176.54,
    },
  ];

  // Include 1st day up to yesterday when mid-month (or day 1 if today is the 1st)
  const activeCurrentDays = candidateDays.filter((item) =>
    maxCurrentDay === 1 ? item.day === 1 : item.day < maxCurrentDay
  );

  const currentAttendance: AttendanceRecord[] = activeCurrentDays.map((item, idx) => ({
    id: `att-demo-${idx + 1}`,
    user_id: 'worker-local-01',
    date: d(item.day),
    status: item.status,
    note: item.note,
    is_holiday_adjustment: item.isHolidayAdjustment,
  }));

  const currentOvertime: OvertimeRecord[] = activeCurrentDays
    .filter((item) => item.otHours > 0 || item.snackBill || item.nightBill)
    .map((item, idx) => ({
      id: `ot-demo-${idx + 1}`,
      user_id: 'worker-local-01',
      date: d(item.day),
      hours: item.otHours,
      snack_bill: item.snackBill,
      night_bill: item.nightBill,
      calculated_amount: item.otAmount,
    }));

  // Sample previous-month records so History accordion & Reports have coherent prior-month data
  const prevAttendance: AttendanceRecord[] = [
    { id: 'att-demo-prev-1', user_id: 'worker-local-01', date: p(24), status: 'present', note: 'Line 3 Sewing', is_holiday_adjustment: false },
    { id: 'att-demo-prev-2', user_id: 'worker-local-01', date: p(25), status: 'present', note: 'Line 3 Sewing', is_holiday_adjustment: false },
  ];
  const prevOvertime: OvertimeRecord[] = [
    { id: 'ot-demo-prev-1', user_id: 'worker-local-01', date: p(24), hours: 3, snack_bill: true, night_bill: false, calculated_amount: 304.81 },
    { id: 'ot-demo-prev-2', user_id: 'worker-local-01', date: p(25), hours: 2, snack_bill: false, night_bill: false, calculated_amount: 176.54 },
  ];

  const leaveDay = maxCurrentDay > 1 ? Math.min(maxCurrentDay - 1, 6) : 1;

  return {
    profile: {
      id: 'worker-local-01',
      full_name: 'রহিমা আক্তার / Rahima Akter',
      company_id: 'comp-1',
      branch: 'Gazipur Unit-1',
      worker_id: 'DKL-2024-4082',
      join_date: '2024-02-01',
      wage_schedule_id: 'rmg-2026',
      grade_id: 'grade-4',
      designation: 'general-helper',
      gender: 'female',
      blood_group: 'O+',
      base_salary: 17000,
      custom_ot_rate: null,
      dearness_allowance: 0,
      snack_bill_rate: 40,
      night_bill_rate: 100,
      attendance_bonus: 300,
      target_bonus: 250,
      festival_bonus: 9180,
      emergency_contact_name: 'করিম মিয়া / Karim Mia',
      emergency_contact_phone: '01711-004521',
    },
    attendance: [...currentAttendance, ...prevAttendance],
    overtime: [...currentOvertime, ...prevOvertime],
    leaves: [
      {
        id: 'lv-demo-1',
        user_id: 'worker-local-01',
        leave_type: 'casual',
        start_date: maxCurrentDay === 1 ? p(18) : d(leaveDay),
        end_date: maxCurrentDay === 1 ? p(18) : d(leaveDay),
        status: 'approved',
        reason: 'Family medical checkup',
      },
    ],
    paySlips: [
      {
        id: 'ps-seed-prev',
        user_id: 'worker-local-01',
        month_year: prevMonthYear,
        basic_salary: 17000,
        ot_amount: 1941.94,
        allowances: 360,
        festival_bonus: 0,
        attendance_bonus: 300,
        target_bonus: 250,
        advance_deduction: 500,
        other_deduction: 0,
        deductions: 500,
        net_salary: 19351.94,
        ot_hours: 22,
        present_days: 26,
        absent_days: 0,
        company_name: 'Desh Knitwear & Apparels Ltd.',
        worker_name: 'রহিমা আক্তার / Rahima Akter',
        worker_id: 'DKL-2024-4082',
        grade_name: 'Grade 4 — General Helper (2026 Minimum Floor)',
        designation: 'General Helper',
        join_date: '2024-02-01',
        locked: true,
        generated_at: `${prevMonthYear}-28T18:00:00.000Z`,
      },
    ],
  };
}

