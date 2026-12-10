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
  isEstimatedSplit?: boolean;
}

export const LABOR_LAWS: LaborLawItem[] = [
  {
    id: 'working-hours-ot',
    sectionTag_en: 'Sec. 100, 102, 108 & Rule 102',
    sectionTag_bn: 'ধারা ১০০, ১০২, ১০৮ ও বিধি ১০২',
    title_en: 'Working Hours, Overtime & Policy Bills',
    title_bn: 'কর্মঘণ্টা, ওভারটাইম (২০৮ ঘণ্টা) ও টিফিন/নাইট বিল',
    summary_en: '8 regular hours/day (48 hrs/week), max 2 hrs OT/day at 2× ordinary rate (208-hr divisor).',
    summary_bn: 'দৈনিক ৮ ঘণ্টা (সপ্তাহে ৪৮ ঘণ্টা) সাধারণ কাজ এবং প্রতিদিন সর্বোচ্চ ২ ঘণ্টা দ্বিগুণ হারে ওটি।',
    details_en: [
      'Regular duty is 8 hours per day (excluding rest/meal break) and 48 hours per week.',
      'Overtime cannot exceed 2 hours per day (total 10 hours/day, max 60 hours/week; yearly average max 56 hours/week).',
      'Under Bangladesh Labour Act Sec. 108 & Labour Rules 2015 Rule 102, hourly OT pay is 2 × ((Basic Wage + dearness/ad-hoc pay, if any) ÷ 208).',
      'Tiffin/Snack Bill and Night Bill are factory-policy / employer-specific allowances (not universal statutory amounts) — customize your factory rates in Profile Edit.',
    ],
    details_bn: [
      'নিয়মিত ডিউটি প্রতিদিন ৮ ঘণ্টা (খাবার ও বিশ্রামের বিরতি বাদে) এবং সপ্তাহে ৪৮ ঘণ্টা।',
      'দৈনিক ওভারটাইম সর্বোচ্চ ২ ঘণ্টা (সর্বোচ্চ ১০ ঘণ্টা/দিন, সপ্তাহে ৬০ ঘণ্টা ও বাৎসরিক গড় ৫৬ ঘণ্টা)।',
      'বাংলাদেশ শ্রম আইন ধারা ১০৮ ও শ্রম বিধিমালা ২০১৫-এর বিধি ১০২ অনুযায়ী ওটি রেট: ২ × ((মূল মজুরি + মহার্ঘ/অ্যাডহক ভাতা যদি থাকে) ÷ ২০৮)।',
      'নাস্তা/টিফিন বিল ও নাইট বিল কারখানার নিজস্ব নীতিমালাভিত্তিক ভাতা (সর্বজনীন সরকারি বাধ্যবাধকতা নয়)—প্রোফাইল থেকে আপনার কারখানার হার সেট করতে পারেন।',
    ],
    keywords: ['overtime', 'ot', '8 hours', '48 hours', '208', 'rule 102', 'sec 108', 'snack', 'night', 'ওভারটাইম', 'কর্মঘণ্টা', '২০৮', 'টিফিন'],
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
    sectionTag_en: 'Sec. 118(1) · 2026 Amendment',
    sectionTag_bn: 'ধারা ১১৮(১) · ২০২৬ সংশোধনী',
    title_en: 'Festival Holidays (13 Paid Days/Year)',
    title_bn: 'উৎসব ছুটি (বছরে ১৩ দিন সবেতন)',
    summary_en: '13 days of paid festival holidays/year under the 2026 Labour (Amendment) Act. Work on a holiday pays double + 1 day off.',
    summary_bn: '২০২৬ শ্রম (সংশোধন) আইন অনুযায়ী বছরে ১৩ দিন সবেতন উৎসব ছুটি। ছুটিতে কাজ করলে ১ দিন বিকল্প ছুটি ও ২ দিনের মজুরি।',
    details_en: [
      'Under Section 118(1) as amended by the Bangladesh Labour (Amendment) Act, 2026 (Act No. 43 of 2026), statutory paid festival holidays increased from 11 to 13 days per calendar year.',
      'If factory urgency requires work on a festival holiday, you are legally entitled to 1 compensatory paid off-day plus 2 days of substitute wages.',
      'Festival bonuses (Eid bonus) must be paid prior to the festival.',
    ],
    details_bn: [
      'বাংলাদেশ শ্রম (সংশোধন) আইন, ২০২৬ (২০২৬ সালের ৪৩ নং আইন) এর ধারা ১১৮(১) অনুযায়ী বার্ষিক সবেতন উৎসব ছুটি ১১ দিন থেকে বাড়িয়ে ১৩ দিন করা হয়েছে।',
      'জরুরি শিপমেন্টের কারণে উৎসব ছুটিতে কাজ করলে ১ দিন সবেতন বিকল্প ছুটি এবং ২ দিনের সমপরিমাণ মজুরি প্রাপ্য।',
      'উৎসব শুরুর আগেই ঈদ/উৎসব বোনাস পরিশোধ করতে হয়।',
    ],
    keywords: ['festival', '13 days', '11 days', '2026', 'eid', 'holiday', 'compensatory', 'উৎসব', '১৩ দিন', '১১ দিন', 'ঈদ'],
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

export const WAGE_BOARD_2026_GRADES: WageBoardRow[] = [
  {
    gradeNumber: 1,
    gradeLabel_en: 'Grade 1',
    gradeLabel_bn: 'গ্রেড ১',
    roleSummary_en: 'Senior Operator / Master',
    roleSummary_bn: 'সিনিয়র অপারেটর / মাস্টার',
    basic: 11900,
    houseRent: 5950,
    medical: 950,
    transport: 700,
    food: 2000,
    totalGross: 21500,
    isEstimatedSplit: true,
  },
  {
    gradeNumber: 2,
    gradeLabel_en: 'Grade 2',
    gradeLabel_bn: 'গ্রেড ২',
    roleSummary_en: 'Sewing / Knitting / QC Operator',
    roleSummary_bn: 'সুইং / নিটিং / কোয়ালিটি অপারেটর',
    basic: 11000,
    houseRent: 5500,
    medical: 950,
    transport: 650,
    food: 1900,
    totalGross: 20000,
    isEstimatedSplit: true,
  },
  {
    gradeNumber: 3,
    gradeLabel_en: 'Grade 3',
    gradeLabel_bn: 'গ্রেড ৩',
    roleSummary_en: 'Junior Operator / Ironman',
    roleSummary_bn: 'জুনিয়র অপারেটর / আয়রনম্যান',
    basic: 10500,
    houseRent: 5250,
    medical: 950,
    transport: 650,
    food: 1850,
    totalGross: 19200,
    isEstimatedSplit: true,
  },
  {
    gradeNumber: 4,
    gradeLabel_en: 'Grade 4',
    gradeLabel_bn: 'গ্রেড ৪',
    roleSummary_en: 'General Helper (2026 Minimum Floor)',
    roleSummary_bn: 'সাধারণ হেল্পার (২০২৬ ন্যূনতম মজুরি)',
    basic: 9180,
    houseRent: 4590,
    medical: 900,
    transport: 600,
    food: 1730,
    totalGross: 17000,
    isMinimumFloor: true,
    isEstimatedSplit: true,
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
