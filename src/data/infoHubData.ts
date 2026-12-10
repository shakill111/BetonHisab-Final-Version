export interface LaborLawItem {
  id: string;
  sectionTag_en: string;
  sectionTag_bn: string;
  title_en: string;
  title_bn: string;
  summary_en: string;
  summary_bn: string;
  details_en: string[];
  details_bn: string[];
  keywords: string[];
}

export interface WageBoardRow {
  gradeNumber: number;
  gradeLabel_en: string;
  gradeLabel_bn: string;
  roleSummary_en: string;
  roleSummary_bn: string;
  basic: number;
  houseRent: number;
  medical: number;
  transport: number;
  food: number;
  totalGross: number;
  isMinimumFloor?: boolean;
}

export const LABOR_LAWS: LaborLawItem[] = [
  {
    id: 'working-hours-ot',
    sectionTag_en: 'Sec. 100, 102 & 108',
    sectionTag_bn: 'ধারা ১০০, ১০২ ও ১০৮',
    title_en: 'Working Hours & Overtime',
    title_bn: 'কর্মঘণ্টা ও ওভারটাইম নিয়ম',
    summary_en: 'Maximum 8 regular hours/day (48 hrs/week) and at most 2 hours of overtime per day.',
    summary_bn: 'দৈনিক সর্বোচ্চ ৮ ঘণ্টা (সপ্তাহে ৪৮ ঘণ্টা) সাধারণ কাজ এবং প্রতিদিন সর্বোচ্চ ২ ঘণ্টা ওভারটাইম।',
    details_en: [
      'Regular duty is 8 hours per day (excluding rest/meal break) and 48 hours per week.',
      'Overtime cannot exceed 2 hours per day (total 10 hours/day, max 60 hours/week; yearly average max 56 hours/week).',
      'Overtime pay is strictly double the basic hourly wage: (Basic Wage ÷ 208) × 2 per hour.',
    ],
    details_bn: [
      'নিয়মিত ডিউটি প্রতিদিন ৮ ঘণ্টা (খাবার ও বিশ্রামের বিরতি বাদে) এবং সপ্তাহে ৪৮ ঘণ্টা।',
      'দৈনিক ওভারটাইম সর্বোচ্চ ২ ঘণ্টা (সর্বোচ্চ ১০ ঘণ্টা/দিন, সপ্তাহে ৬০ ঘণ্টা ও বাৎসরিক গড় ৫৬ ঘণ্টা)।',
      'ওভারটাইম মজুরি মূল বেতনের দ্বিগুণ: প্রতি ঘণ্টা (মূল বেতন ÷ ২০৮) × ২ টাকা।',
    ],
    keywords: ['overtime', 'ot', '8 hours', '48 hours', '208', 'hours', 'ওভারটাইম', 'কর্মঘণ্টা'],
  },
  {
    id: 'maternity-leave',
    sectionTag_en: 'Sec. 45–50',
    sectionTag_bn: 'ধারা ৪৫–৫০',
    title_en: 'Maternity Leave (16 Weeks Paid)',
    title_bn: 'মাতৃত্বকালীন ছুটি (১৬ সপ্তাহ সবেতন)',
    summary_en: '16 weeks total paid maternity leave: 8 weeks before and 8 weeks after childbirth.',
    summary_bn: 'সন্তান জন্মের আগে ৮ সপ্তাহ এবং পরে ৮ সপ্তাহ — মোট ১৬ সপ্তাহ পূর্ণ বেতনসহ ছুটি।',
    details_en: [
      'Female workers with at least 6 months of service receive 16 weeks (112 days) of full-pay maternity leave.',
      'Factories cannot terminate or assign heavy/hazardous tasks during the protected maternity period.',
      'Benefits are paid based on average daily wages earned during the preceding 3 months.',
    ],
    details_bn: [
      'কমপক্ষে ৬ মাস চাকরির পর নারী শ্রমিকরা পূর্ণ বেতনসহ ১৬ সপ্তাহ (১১২ দিন) মাতৃত্বকালীন ছুটি পান।',
      'এই সময়ে শ্রমিককে ছাঁটাই করা বা ঝুঁকিপূর্ণ ভারী কাজে নিয়োগ দেওয়া আইনত নিষিদ্ধ।',
      'পূর্ববর্তী ৩ মাসের গড় দৈনিক মজুরির ভিত্তিতে পূর্ণ প্রসূতি কল্যাণ ভাতা পরিশোধ করতে হয়।',
    ],
    keywords: ['maternity', '16 weeks', 'pregnancy', 'women', 'মাতৃত্বকালীন', '১৬ সপ্তাহ'],
  },
  {
    id: 'annual-leave',
    sectionTag_en: 'Sec. 117',
    sectionTag_bn: 'ধারা ১১৭',
    title_en: 'Annual Leave (Earned Leave)',
    title_bn: 'বাৎসরিক অর্জিত ছুটি (Annual Leave)',
    summary_en: 'Earn 1 day of paid annual leave for every 18 days worked after completing 1 year.',
    summary_bn: '১ বছর চাকরি পূর্ণ হলে প্রতি ১৮ কর্মদিবসে ১ দিন করে সবেতন অর্জিত ছুটি জমা হয়।',
    details_en: [
      'Adult garment workers earn 1 full paid day off for every 18 days actually worked in the previous 12 months.',
      'Unused annual leave can be carried forward up to 60 days or encashed at the end of service.',
      'Leave salary must be paid in advance if 4 or more consecutive days of earned leave are approved.',
    ],
    details_bn: [
      'প্রাপ্তবয়স্ক শ্রমিকরা বিগত ১২ মাসে প্রতি ১৮ দিন কাজের জন্য ১ দিন সবেতন বাৎসরিক ছুটি অর্জন করেন।',
      'অব্যবহৃত অর্জিত ছুটি সর্বোচ্চ ৬০ দিন পর্যন্ত জমা রাখা যায় অথবা চাকরি শেষে নগদ টাকা পাওয়া যায়।',
      'টানা ৪ দিন বা তার বেশি ছুটি মঞ্জুর হলে ছুটির বেতন অগ্রিম পরিশোধ করতে হয়।',
    ],
    keywords: ['annual', 'earned', '18 days', 'leave', 'encash', 'বাৎসরিক', 'অর্জিত ছুটি'],
  },
  {
    id: 'festival-holidays',
    sectionTag_en: 'Sec. 118',
    sectionTag_bn: 'ধারা ১১৮',
    title_en: 'Festival Holidays (11 Days/Year)',
    title_bn: 'উৎসব ছুটি (বছরে ১১ দিন)',
    summary_en: '11 days of paid festival holidays every year. Work on a holiday pays double + 1 day off.',
    summary_bn: 'প্রতি বছর ১১ দিন সবেতন উৎসব ছুটি। উৎসব ছুটিতে কাজ করলে ১ দিন বিকল্প ছুটি ও ২ দিনের মজুরি।',
    details_en: [
      'Every worker is entitled to 11 paid festival holidays (Eid-ul-Fitr, Eid-ul-Azha, Victory Day, May Day, etc.).',
      'If factory urgency requires work on a festival holiday, you get 1 compensatory off-day plus 2 days of wages.',
      'Festival bonuses (Eid bonus) must be paid prior to the festival.',
    ],
    details_bn: [
      'প্রতি বছর ঈদ, পূজা, মে দিবস ও জাতীয় দিবস মিলিয়ে মোট ১১ দিন সবেতন উৎসব ছুটি প্রাপ্য।',
      'জরুরি শিপমেন্টের কারণে উৎসব ছুটিতে কাজ করলে ১ দিন বদলি ছুটি এবং ২ দিনের সমপরিমাণ মজুরি প্রাপ্য।',
      'উৎসব শুরুর আগেই ঈদ/উৎসব বোনাস পরিশোধ করতে হয়।',
    ],
    keywords: ['festival', '11 days', 'eid', 'holiday', 'compensatory', 'উৎসব', '১১ দিন', 'ঈদ'],
  },
  {
    id: 'sick-casual-leave',
    sectionTag_en: 'Sec. 115 & 116',
    sectionTag_bn: 'ধারা ১১৫ ও ১১৬',
    title_en: 'Sick Leave (14 Days) & Casual Leave (10 Days)',
    title_bn: 'অসুস্থতা ছুটি (১৪ দিন) ও নৈমিত্তিক ছুটি (১০ দিন)',
    summary_en: '14 days paid Sick Leave and 10 days paid Casual Leave in every calendar year.',
    summary_bn: 'প্রতি বছর পূর্ণ বেতনে ১৪ দিন অসুস্থতাজনিত ছুটি এবং ১০ দিন নৈমিত্তিক ছুটি প্রাপ্য।',
    details_en: [
      'Sick Leave: 14 days per year on full wages (requires a registered doctor or factory medical officer certificate).',
      'Casual Leave: 10 days per year on full wages for urgent personal or family needs.',
      'Neither sick leave nor casual leave carries over into the next calendar year, so use them when needed.',
    ],
    details_bn: [
      'অসুস্থতা ছুটি: প্রতি বছর পূর্ণ বেতনে ১৪ দিন (রেজিস্টার্ড ডাক্তার বা ফ্যাক্টরি মেডিকেল অফিসারের সনদ প্রযোজ্য)।',
      'নৈমিত্তিক (Casual) ছুটি: জরুরি ব্যক্তিগত বা পারিবারিক প্রয়োজনে বছরে পূর্ণ বেতনে ১০ দিন।',
      'অসুস্থতা ও নৈমিত্তিক ছুটি পরবর্তী বছরে যোগ হয় না, তাই প্রয়োজনের সময় আবেদন করুন।',
    ],
    keywords: ['sick', 'casual', '14 days', '10 days', 'medical', 'অসুস্থতা', 'নৈমিত্তিক'],
  },
  {
    id: 'wage-payment-deadline',
    sectionTag_en: 'Sec. 123 & 125',
    sectionTag_bn: 'ধারা ১২৩ ও ১২৫',
    title_en: 'Monthly Wage Deadline & Payslip Rights',
    title_bn: 'বেতন পরিশোধের সময়সীমা ও পে-স্লিপ অধিকার',
    summary_en: 'Wages and overtime must be paid within 7 working days after the month ends.',
    summary_bn: 'মাস শেষ হওয়ার পরবর্তী ৭ কর্মদিবসের মধ্যে মাসিক বেতন ও ওভারটাইম পরিশোধ করা বাধ্যতামূলক।',
    details_en: [
      'Factories must pay full monthly salary and overtime within 7 working days of the next month.',
      'Workers have the right to receive a clear wage slip showing basic salary, OT hours, allowances, and deductions.',
      'Illegal salary deductions or withholding earned wages can be reported toll-free to DIFE at 16357.',
    ],
    details_bn: [
      'মাস শেষ হওয়ার ৭ কর্মদিবসের মধ্যে মূল বেতন, ভাতা ও ওভারটাইম একসাথে পরিশোধ করতে হবে।',
      'প্রতিটি শ্রমিকের মূল বেতন, ওটি ঘণ্টা ও কর্তনের স্পষ্ট হিসাবসহ পে-স্লিপ পাওয়ার অধিকার রয়েছে।',
      'বেতন আটকে রাখলে বা অন্যায্যভাবে কাটলে ১৬৩৫৭ নম্বরে কল করে বিনামূল্যে অভিযোগ করা যায়।',
    ],
    keywords: ['salary', 'payday', '7 working days', 'deduction', 'payslip', 'বেতন', '৭ কর্মদিবস'],
  },
];

export const WAGE_BOARD_2023_GRADES: WageBoardRow[] = [
  {
    gradeNumber: 1,
    gradeLabel_en: 'Grade 1',
    gradeLabel_bn: 'গ্রেড ১',
    roleSummary_en: 'Senior Pattern Master / Quality Chief',
    roleSummary_bn: 'সিনিয়র প্যাটার্ন মাস্টার / কোয়ালিটি চিফ',
    basic: 8390,
    houseRent: 4195,
    medical: 750,
    transport: 450,
    food: 1250,
    totalGross: 15035,
  },
  {
    gradeNumber: 2,
    gradeLabel_en: 'Grade 2',
    gradeLabel_bn: 'গ্রেড ২',
    roleSummary_en: 'Senior Sewing / Cutting Operator',
    roleSummary_bn: 'সিনিয়র সুইং / কাটিং অপারেটর',
    basic: 7882,
    houseRent: 3941,
    medical: 750,
    transport: 450,
    food: 1250,
    totalGross: 14273,
  },
  {
    gradeNumber: 3,
    gradeLabel_en: 'Grade 3',
    gradeLabel_bn: 'গ্রেড ৩',
    roleSummary_en: 'Senior Machine Operator',
    roleSummary_bn: 'সিনিয়র মেশিন অপারেটর',
    basic: 7400,
    houseRent: 3700,
    medical: 750,
    transport: 450,
    food: 1250,
    totalGross: 13550,
  },
  {
    gradeNumber: 4,
    gradeLabel_en: 'Grade 4',
    gradeLabel_bn: 'গ্রেড ৪',
    roleSummary_en: 'General Sewing / Iron Operator',
    roleSummary_bn: 'সাধারণ সুইং / আয়রন অপারেটর',
    basic: 7050,
    houseRent: 3525,
    medical: 750,
    transport: 450,
    food: 1250,
    totalGross: 13025,
  },
  {
    gradeNumber: 5,
    gradeLabel_en: 'Grade 5',
    gradeLabel_bn: 'গ্রেড ৫',
    roleSummary_en: 'Junior Operator / Quality Checker',
    roleSummary_bn: 'জুনিয়র অপারেটর / কোয়ালিটি চেকার',
    basic: 6880,
    houseRent: 3440,
    medical: 750,
    transport: 450,
    food: 1250,
    totalGross: 12770,
  },
  {
    gradeNumber: 6,
    gradeLabel_en: 'Grade 6',
    gradeLabel_bn: 'গ্রেড ৬',
    roleSummary_en: 'Experienced Helper / Packer',
    roleSummary_bn: 'অভিজ্ঞ হেল্পার / প্যাকার',
    basic: 6760,
    houseRent: 3380,
    medical: 750,
    transport: 450,
    food: 1250,
    totalGross: 12590,
  },
  {
    gradeNumber: 7,
    gradeLabel_en: 'Grade 7',
    gradeLabel_bn: 'গ্রেড ৭',
    roleSummary_en: 'General Helper (2023 Minimum Floor)',
    roleSummary_bn: 'সাধারণ হেল্পার (২০২৩ ন্যূনতম মজুরি)',
    basic: 6700,
    houseRent: 3350,
    medical: 750,
    transport: 450,
    food: 1250,
    totalGross: 12500,
    isMinimumFloor: true,
  },
];
