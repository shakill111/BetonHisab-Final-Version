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
  language: LanguagePref,
  employmentCategory?: EmploymentCategory
): string {
  const trimmed = designation?.trim() ?? '';
  if (!trimmed && employmentCategory === 'employee') {
    return '';
  }
  const target = trimmed || getDefaultDesignationIdForGrade(gradeId);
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

// Legally Effective 2023 Bangladesh RMG Minimum Wage Gazette (Schedule "Ka")
// Notification No. 40.00.0000.016.32.021.13.30, dated Dec 18, 2023; published Dec 20, 2023 (pp. 28201–28205).
// Effective from Dec 1, 2023. Visually verified page-by-page against the official PDF.
// Note: Default OT rates computed via BLA 2006 Sec. 108 / Labour Rules 2015 Rule 102: round((basic / 208) * 2, 2).
export const OFFICIAL_2023_GRADES: WageGrade[] = [
  {
    id: 'grade-1',
    grade_name: 'Grade 1 — Senior Operator / Senior Cutter / Senior QC',
    grade_name_bn: 'গ্রেড ১ — সিনিয়র অপারেটর / সিনিয়র কাটার / সিনিয়র কোয়ালিটি ইন্সপেক্টর',
    basic_wage: 8390,
    house_rent: 4195,
    medical: 750,
    conveyance: 450,
    food: 1250,
    default_ot_rate: 80.67,
  },
  {
    id: 'grade-2',
    grade_name: 'Grade 2 — Operator / Cutterman / Quality Inspector',
    grade_name_bn: 'গ্রেড ২ — অপারেটর / কাটারম্যান / কোয়ালিটি ইন্সপেক্টর',
    basic_wage: 7882,
    house_rent: 3941,
    medical: 750,
    conveyance: 450,
    food: 1250,
    default_ot_rate: 75.79,
  },
  {
    id: 'grade-3',
    grade_name: 'Grade 3 — Junior Operator / Junior Cutterman / Junior QC',
    grade_name_bn: 'গ্রেড ৩ — জুনিয়র অপারেটর / জুনিয়র কাটারম্যান / জুনিয়র কোয়ালিটি ইন্সপেক্টর',
    basic_wage: 7400,
    house_rent: 3700,
    medical: 750,
    conveyance: 450,
    food: 1250,
    default_ot_rate: 71.15,
  },
  {
    id: 'grade-4',
    grade_name: 'Grade 4 — General Helper / Assistant Operator (2023 Minimum Floor)',
    grade_name_bn: 'গ্রেড ৪ — সহকারী অপারেটর / সাধারণ হেল্পার (২০২৩ ন্যূনতম মজুরি)',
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
    source_url: 'https://www.dpp.gov.bd/upload_file/gazettes/63671_91349.pdf',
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
      grade4_transport_print_check_pending: 1,
    },
    verification_status: 'draft',
    verification_note_en:
      'DRAFT RECOMMENDATION ONLY — NOT YET ENACTED as a final SRO as of Dec 19, 2026. Published Dec 12, 2026 with a 14-day objection window. Selecting rmg-2026 now returns RMG_2026_DRAFT_GAZETTE_GRADES (Medical ৳1,000, Transport ৳730, Food ৳1,500; Grades 1–4 gross: ৳21,500 / ৳20,000 / ৳19,202 / ৳17,000; Apprentice: ৳13,505). Source caveat: direct download of 63671_91349.pdf returned HTTP 404 from this environment, so visual check of Grade 4 Transport (reported as ৳730 by New Age BD where 9180+4590+1000+730+1500=17,000, vs possible printed ৳700 discrepancy) remains pending direct PDF inspection.',
    verification_note_bn:
      'শুধুমাত্র খসড়া সুপারিশ — ১৯ ডিসেম্বর ২০২৬ পর্যন্ত চূড়ান্ত এসআরও গেজেট হিসেবে কার্যকর হয়নি। ১২ ডিসেম্বর ২০২৬ তারিখে ১৪ দিনের আপত্তি সময়সীমাসহ প্রকাশিত। rmg-2026 নির্বাচন করলে এখন RMG_2026_DRAFT_GAZETTE_GRADES ব্যবহৃত হয় (চিকিৎসা ৳১,০০০, যাতায়াত ৳৭৩০, খাদ্য ৳১,৫০০; গ্রেড ১–৪ মোট: ৳২১,৫০০ / ৳২০,০০০ / ৳১৯,২০২ / ৳১৭,০০০; শিক্ষানবিশ: ৳১৩,৫০৫)। দ্রষ্টব্য: 63671_91349.pdf লিঙ্কটি HTTP 404 দেওয়ায় গ্রেড-৪ যাতায়াত ভাতা (৳৭৩০ বনাম মুদ্রিত ৳৭০০) সরাসরি পিডিএফ দেখে পুনঃযাচাই বাকি।',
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
      'Ministry of Labour & Employment Extraordinary Gazette (Notification No. 40.00.0000.016.32.021.13.30, dated Dec 18, 2023; published Dec 20, 2023)',
    source_bn:
      'শ্রম ও কর্মসংস্থান মন্ত্রণালয় অতিরিক্ত গেজেট (প্রজ্ঞাপন নং ৪০.০০.০০০০.০১৬.৩২.০২১.১৩.৩০, তারিখ ১৮ ডিসেম্বর ২০২৩; প্রকাশিত ২০ ডিসেম্বর ২০২৩)',
    source_reference:
      'Bangladesh Gazette Extraordinary, Dec 20, 2023, pp. 28201–28211 (Schedule "Ka" & "Kha", BLA Sec. 139–140)',
    source_url:
      'https://objectstorage.ap-dcc-gazipur-1.oraclecloud15.com/n/axvjbnqprylg/b/V2Ministry/o/office-mwb/2024/12/7297f00cd0374c5aab060a1cd3c72b70.pdf',
    published_date: '2023-12-20',
    effective_from: '2023-12-01',
    effective_to: null,
    proposed_effective_date: null,
    effective_date: '2023-12-01',
    legal_status: 'verified_gazetted',
    is_legally_effective: true,
    annual_increment_percent: 5,
    apprentice_gross_bdt: 9875,
    other_statutory_components: {
      medical_bdt: 750,
      transport_bdt: 450,
      food_bdt: 1250,
      apprentice_basic_bdt: 4950,
      apprentice_house_rent_bdt: 2475,
      apprentice_months: 3,
    },
    verification_status: 'verified_gazetted',
    verification_note_en:
      'Legally effective Bangladesh RMG minimum wage schedule as of Dec 19, 2026 (visually verified against official Dec 20, 2023 Gazette PDF, pp. 28201–28211). Schedule "Ka" Workers: Grade 1 ৳15,035 (Basic ৳8,390), Grade 2 ৳14,273 (Basic ৳7,882), Grade 3 ৳13,550 (Basic ৳7,400), Grade 4 ৳12,500 (Basic ৳6,700); Apprentice ৳9,875 (3 months, extendable by 3 months); 5% annual compound increment on basic (Clause 14).',
    verification_note_bn:
      '১৯ ডিসেম্বর ২০২৬ পর্যন্ত বাংলাদেশে আইনত কার্যকর গার্মেন্টস ন্যূনতম মজুরি কাঠামো (২০ ডিসেম্বর ২০২৩ মূল সরকারি গেজেট পিডিএফ পৃষ্ঠা ২৮২০১–২৮২১১ থেকে সরাসরি যাচাইকৃত)। তফসিল-ক (শ্রমিক): গ্রেড-১ ৳১৫,০৩৫ (মূল ৳৮,৩৯০), গ্রেড-২ ৳১৪,২৭৩ (মূল ৳৭,৮৮২), গ্রেড-৩ ৳১৩,৫৫০ (মূল ৳৭,৪০০), গ্রেড-৪ ৳১২,৫০০ (মূল ৳৬,৭০০); শিক্ষানবিশ ৳৯,৮৭৫ (৩ মাস, অতিরিক্ত ৩ মাস বর্ধিতযোগ্য); ধারা ১৪ অনুযায়ী বার্ষিক ৫% চক্রবৃদ্ধি ইনক্রিমেন্ট।',
    revision_history_en: [
      'Dec 20, 2023: Official Extraordinary Gazette published (Notification No. 40.00.0000.016.32.021.13.30, effective Dec 1, 2023) establishing ৳12,500 worker floor, Schedule "Kha" employee grades 1–4, and 5% annual basic increment.',
    ],
    revision_history_bn: [
      '২০ ডিসেম্বর ২০২৩: সরকারি অতিরিক্ত গেজেট প্রকাশ (নং ৪০.০০.০০০০.০১৬.৩২.০২১.১৩.৩০, কার্যকর ১ ডিসেম্বর ২০২৩) — শ্রমিক সর্বনিম্ন ৳১২,৫০০, কর্মচারী তফসিল-খ গ্রেড ১–৪ ও বার্ষিক ৫% ইনক্রিমেন্ট নির্ধারণ।',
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

// Visually verified 2023 Schedule "Kha" (তফসিল-খ — employees/staff/clerical/support).
// Source: Official Bangladesh Gazette Extraordinary, Dec 20, 2023, pp. 28206–28208.
// Printed grade labels verified directly from PDF images: Grade 1, Grade 2, Grade 3, Grade 4.
// Probation (p. 28208): 6 months, Gross ৳9,950 = Basic ৳5,000 + House Rent ৳2,500 + Med ৳750 + Conv ৳450 + Food ৳1,250.
// Annual increment (Clause 14, p. 28210): 5% compound on basic explicitly applies to BOTH workers and employees.
// Manager, HR Officer, Supervisor, Accounts Officer are NOT listed in Schedule "Kha" and use user-entered contract pay.
export const STAFF_2023_SCHEDULE_METADATA: VersionedWageScheduleRecord = {
  id: 'rmg-2023-staff',
  industry_type: 'factory',
  employment_category: 'employee',
  year: 2023,
  version: '2023-final-kha-1',
  published_date: '2023-12-20',
  effective_from: '2023-12-01',
  effective_to: null,
  proposed_effective_date: null,
  legal_status: 'verified_gazetted',
  source_document:
    'Bangladesh Gazette Extraordinary, Dec 20, 2023, pp. 28206–28208 (Schedule "Kha" — Employees/Staff; No. 40.00.0000.016.32.021.13.30)',
  source_url:
    'https://objectstorage.ap-dcc-gazipur-1.oraclecloud15.com/n/axvjbnqprylg/b/V2Ministry/o/office-mwb/2024/12/7297f00cd0374c5aab060a1cd3c72b70.pdf',
  annual_increment_percent: 5,
  apprentice_gross_bdt: 9950,
  grades: [
    {
      id: 'staff-grade-1',
      grade_name: 'Employee Grade 1 — Store Keeper / Upper Division Assistant / Sr. Fireman',
      grade_name_bn: 'কর্মচারী গ্রেড-১ — স্টোর কিপার / উচ্চমান সহকারী / সিনিয়র ফায়ারম্যান',
      basic_wage: 10900,
      house_rent: 5450,
      medical: 750,
      conveyance: 450,
      food: 1250,
      default_ot_rate: 104.81,
    },
    {
      id: 'staff-grade-2',
      grade_name: 'Employee Grade 2 — Accounts Assistant / Store Assistant / Cashier / Computer Operator',
      grade_name_bn: 'কর্মচারী গ্রেড-২ — হিসাব সহকারী / স্টোর সহকারী / ক্যাশিয়ার / কম্পিউটার অপারেটর',
      basic_wage: 9000,
      house_rent: 4500,
      medical: 750,
      conveyance: 450,
      food: 1250,
      default_ot_rate: 86.54,
    },
    {
      id: 'staff-grade-3',
      grade_name: 'Employee Grade 3 — Clerk / Office Assistant / Time Keeper / Security Guard / Driver (Light)',
      grade_name_bn: 'কর্মচারী গ্রেড-৩ — ক্লার্ক / অফিস সহকারী / টাইম কিপার / সিকিউরিটি গার্ড / ড্রাইভার',
      basic_wage: 8500,
      house_rent: 4250,
      medical: 750,
      conveyance: 450,
      food: 1250,
      default_ot_rate: 81.73,
    },
    {
      id: 'staff-grade-4',
      grade_name: 'Employee Grade 4 — Peon / Cook / Darwan / Sweeper / Jr. Security Guard / Asst. Operator',
      grade_name_bn: 'কর্মচারী গ্রেড-৪ — পিয়ন / কুক / দারোয়ান / সুইপার / জুনিয়র সিকিউরিটি গার্ড',
      basic_wage: 6900,
      house_rent: 3450,
      medical: 750,
      conveyance: 450,
      food: 1250,
      default_ot_rate: 66.35,
    },
  ],
  notes_en:
    'Visually verified from official Dec 20, 2023 Gazette PDF (pp. 28206–28208). Covers Schedule "Kha" non-production employees/staff Grades 1–4. 6-month probation: Gross ৳9,950 (Basic ৳5,000 + HR ৳2,500 + Med ৳750 + Conv ৳450 + Food ৳1,250). Clause 14 explicitly grants 5% annual compound basic increment to both workers and employees. Roles such as Manager, HR Officer, Supervisor, and Accounts Officer are NOT listed in Schedule "Kha" and use user-entered contract compensation.',
  notes_bn:
    '২০ ডিসেম্বর ২০২৩ মূল সরকারি গেজেট পিডিএফ (পৃষ্ঠা ২৮২০৬–২৮২০৮) থেকে সরাসরি যাচাইকৃত। তফসিল-খ (কর্মচারী) গ্রেড ১–৪: শিক্ষানবিশকাল ৬ মাস, সর্বসাকুল্যে ৳৯,৯৫০ (মূল ৳৫,০০০ + বাড়ি ভাড়া ৳২,৫০০ + চিকিৎসা ৳৭৫০ + যাতায়াত ৳৪৫০ + খাদ্য ৳১,২৫০)। ধারা ১৪ অনুযায়ী শ্রমিক ও কর্মচারী উভয়ের ক্ষেত্রে বার্ষিক ৫% চক্রবৃদ্ধি ইনক্রিমেন্ট প্রযোজ্য। ম্যানেজার, HR অফিসার, সুপারভাইজার, অ্যাকাউন্টস অফিসার এই তফসিলে অন্তর্ভুক্ত নয়—এগুলো চুক্তিভিত্তিক বেতন হিসেবে ব্যবহৃত হবে।',
};

// Separate draft employee schedule slot for Dec 12, 2026 Draft Gazette (Notification No. 40.04.0000.000.002.36.0008.26.243).
// Direct download of https://www.dpp.gov.bd/upload_file/gazettes/63671_91349.pdf returned HTTP 404 in this environment.
// Grades and employee apprentice figures are intentionally left empty / unverified rather than fabricated or copied from workers.
export const STAFF_2026_DRAFT_SCHEDULE_METADATA: VersionedWageScheduleRecord = {
  id: 'rmg-2026-staff',
  industry_type: 'factory',
  employment_category: 'employee',
  year: 2026,
  version: '2026-draft-kha-unverified',
  published_date: '2026-12-12',
  effective_from: null,
  effective_to: null,
  proposed_effective_date: '2026-12-01',
  legal_status: 'unverified',
  source_document:
    'Draft Gazette Notification No. 40.04.0000.000.002.36.0008.26.243 (Dec 12, 2026) — Schedule "Kha" pending direct PDF verification',
  source_url: 'https://www.dpp.gov.bd/upload_file/gazettes/63671_91349.pdf',
  annual_increment_percent: 5,
  grades: [],
  notes_en:
    'UNVERIFIED / PENDING PDF INSPECTION: Official draft PDF (63671_91349.pdf) returned HTTP 404 during Phase 3.1 verification. Employee Schedule "Kha" grades and employee apprentice figures are NOT fabricated and do NOT reuse the worker apprentice figure (৳13,505). Employees should rely on the verified 2023 Schedule "Kha" or user-entered contract compensation.',
  notes_bn:
    'অযাচাইকৃত / মূল পিডিএফ পর্যালোচনা বাকি: ৬৩৬৭১_৯১৩৪৯.pdf লিঙ্কটি HTTP 404 দেওয়ায় ২০২৬ খসড়া তফসিল-খ (কর্মচারী) এর গ্রেড ও শিক্ষানবিশ কর্মচারীর মজুরি এখানে বানিয়ে লেখা হয়নি এবং শ্রমিকের শিক্ষানবিশ হার (৳১৩,৫০৫) পুনঃব্যবহার করা হয়নি। যাচাইকৃত ২০২৩ তফসিল-খ বা ব্যক্তিগত চুক্তির বেতন ব্যবহার করুন।',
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
    source_url: WAGE_SCHEDULES_METADATA['rmg-2023'].source_url ?? '',
    annual_increment_percent: 5,
    apprentice_gross_bdt: 9875,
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
    source_url: WAGE_SCHEDULES_METADATA['rmg-2026'].source_url ?? '',
    annual_increment_percent: 5,
    apprentice_gross_bdt: 13505,
    grades: RMG_2026_DRAFT_GAZETTE_GRADES,
    notes_en: WAGE_SCHEDULES_METADATA['rmg-2026'].verification_note_en,
    notes_bn: WAGE_SCHEDULES_METADATA['rmg-2026'].verification_note_bn,
  },
  STAFF_2023_SCHEDULE_METADATA,
  STAFF_2026_DRAFT_SCHEDULE_METADATA,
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

/**
 * Builds a custom grade breakdown for Worker/legacy custom grades.
 * NOTE: Estimates Basic Wage at 54% of gross and uses worker-style allowance splits.
 * Do NOT use for Employees without a verified statutory Schedule "Kha" grade — use
 * `buildContractualEmployeeGrade()` instead so Basic Wage and components are never fabricated.
 */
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

/**
 * Builds a transparent, non-verified contractual Employee grade container.
 *
 * Guarantees:
 * - NEVER estimates Basic Wage using 54% or any Worker Schedule "Ka" ratio.
 * - NEVER invents House Rent, Medical, Conveyance, or Food allowances.
 * - Places any gross amount not explicitly assigned to `contractBasicWage` in `unallocated_gross`.
 * - Computes `default_ot_rate` ONLY from an explicitly supplied positive `customOtRate`;
 *   NEVER applies the Worker `/208 * 2` statutory formula to `contractBasicWage`.
 *   Returns `0` when no explicit contractual OT rate is supplied ("not configured / unknown",
 *   NOT proof of legal non-entitlement).
 */
export function buildContractualEmployeeGrade(params: {
  gradeId: string;
  baseSalary: number;
  contractBasicWage?: number | null;
  customOtRate?: number | null;
}): WageGrade {
  const { gradeId, baseSalary, contractBasicWage, customOtRate } = params;
  const label = extractCustomGradeName(gradeId) || 'Custom Contract';
  const round2 = (v: number) => Math.round(v * 100) / 100;
  const gross = Number.isFinite(baseSalary) && baseSalary > 0 ? round2(baseSalary) : 0;
  const hasExplicitBasic =
    typeof contractBasicWage === 'number' &&
    Number.isFinite(contractBasicWage) &&
    contractBasicWage > 0;
  const explicitBasic = hasExplicitBasic
    ? round2(gross > 0 ? Math.min(gross, contractBasicWage as number) : (contractBasicWage as number))
    : 0;
  const unallocated_gross = gross > 0 ? Math.max(0, round2(gross - explicitBasic)) : 0;
  const computedOt =
    typeof customOtRate === 'number' && Number.isFinite(customOtRate) && customOtRate > 0
      ? round2(customOtRate)
      : 0;

  return {
    id: gradeId,
    grade_name: label,
    grade_name_bn: label,
    basic_wage: explicitBasic,
    house_rent: 0,
    medical: 0,
    conveyance: 0,
    food: 0,
    unallocated_gross,
    default_ot_rate: computedOt,
    is_contractual_unverified: true,
    is_basic_unknown: !hasExplicitBasic,
  };
}

/**
 * Returns authoritative worker Schedule "Ka" grades for the requested schedule ID.
 * - 'rmg-2026' returns RMG_2026_DRAFT_GAZETTE_GRADES (Dec 12, 2026 draft notification).
 * - 'rmg-2023', omitted, or any invalid schedule ID safely defaults to OFFICIAL_2023_GRADES
 *   (the legally effective Dec 20, 2023 Gazette).
 * Legacy RMG_2026_GRADES remains exported for backward compatibility only.
 */
export function getGradesForSchedule(scheduleId?: WageScheduleId | string): WageGrade[] {
  return scheduleId === 'rmg-2026' ? RMG_2026_DRAFT_GAZETTE_GRADES : OFFICIAL_2023_GRADES;
}

/**
 * Returns separate employee/staff Schedule "Kha" grades when verified.
 * Never mixes Schedule "Ka" worker grades with Schedule "Kha" employee grades.
 */
export function getEmployeeGradesForSchedule(scheduleId?: WageScheduleId | string): WageGrade[] {
  return scheduleId === 'rmg-2026'
    ? STAFF_2026_DRAFT_SCHEDULE_METADATA.grades
    : STAFF_2023_SCHEDULE_METADATA.grades;
}

export function resolveGradeFromSchedule(
  gradeId: string | null | undefined,
  baseSalary: number,
  scheduleId?: WageScheduleId | string,
  customOtRate?: number | null
): WageGrade {
  const scheduleGrades = getGradesForSchedule(scheduleId);
  if (isCustomGradeId(gradeId) && gradeId) {
    return buildCustomWageGrade(gradeId, baseSalary, customOtRate);
  }
  return (
    scheduleGrades.find((g) => g.id === gradeId) ??
    scheduleGrades[scheduleGrades.length - 1] ??
    OFFICIAL_2023_GRADES[3]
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
      date_of_birth: '1996-05-15',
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

