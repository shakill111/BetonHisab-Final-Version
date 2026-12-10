import type {
  AdPlacement,
  AttendanceRecord,
  Company,
  Helpline,
  LeaveRequest,
  ManagedUserRecord,
  OvertimeRecord,
  PaySlip,
  WageGrade,
  WorkerProfile,
} from '../types/rmg';

// Official 2023 Bangladesh RMG Minimum Wage Gazette (Effective December 2023)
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

export function createInitialManagedUsers(todayIso: string): ManagedUserRecord[] {
  const parts = todayIso.split('-').map(Number);
  const anchorMs =
    parts.length === 3 ? Date.UTC(parts[0], parts[1] - 1, parts[2]) : Date.now();
  const daysAgo = (n: number) => {
    const dt = new Date(anchorMs - n * 86400000);
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
      dt.getUTCDate()
    ).padStart(2, '0')}`;
  };

  return [
    {
      id: 'worker-local-01',
      email: 'rahima.worker@shromikmate.bd',
      role: 'worker',
      is_banned: false,
      created_at: daysAgo(0),
      full_name: 'রহিমা আক্তার / Rahima Akter',
      company_id: 'comp-1',
      branch: 'Gazipur Unit-1',
      grade_id: 'grade-4',
      join_date: '2024-02-01',
      monthly_ot_hours: 7.5,
    },
    {
      id: 'worker-dir-02',
      email: 'sumon.islam@deshknit.bd',
      role: 'worker',
      is_banned: false,
      created_at: daysAgo(1),
      full_name: 'সুমন ইসলাম / Sumon Islam',
      company_id: 'comp-1',
      branch: 'Ashulia Unit-2',
      grade_id: 'grade-2',
      join_date: '2023-05-14',
      monthly_ot_hours: 34,
    },
    {
      id: 'worker-dir-03',
      email: 'nasrin.sultana@padmadenim.bd',
      role: 'worker',
      is_banned: false,
      created_at: daysAgo(1),
      full_name: 'নাসরিন সুলতানা / Nasrin Sultana',
      company_id: 'comp-2',
      branch: 'Chattogram CEPZ',
      grade_id: 'grade-3',
      join_date: '2023-11-01',
      monthly_ot_hours: 28,
    },
    {
      id: 'worker-dir-04',
      email: 'faruk.hossain@jamunagreen.bd',
      role: 'worker',
      is_banned: false,
      created_at: daysAgo(2),
      full_name: 'ফারুক হোসেন / Faruk Hossain',
      company_id: 'comp-3',
      branch: 'Bhaluka Mymensingh',
      grade_id: 'grade-1',
      join_date: '2022-03-10',
      monthly_ot_hours: 42,
    },
    {
      id: 'worker-dir-05',
      email: 'shathi.khatun@padmadenim.bd',
      role: 'worker',
      is_banned: false,
      created_at: daysAgo(3),
      full_name: 'সাথী খাতুন / Shathi Khatun',
      company_id: 'comp-2',
      branch: 'Narayanganj BSCIC',
      grade_id: 'grade-4',
      join_date: '2024-06-18',
      monthly_ot_hours: 19,
    },
    {
      id: 'worker-dir-06',
      email: 'kamrul.hasan@deshknit.bd',
      role: 'worker',
      is_banned: false,
      created_at: daysAgo(4),
      full_name: 'কামরুল হাসান / Kamrul Hasan',
      company_id: 'comp-1',
      branch: 'Savar EPZ',
      grade_id: 'grade-3',
      join_date: '2024-01-08',
      monthly_ot_hours: 31,
    },
    {
      id: 'worker-dir-07',
      email: 'morsheda.begum@jamunagreen.bd',
      role: 'worker',
      is_banned: false,
      created_at: daysAgo(5),
      full_name: 'মোরশেদা বেগম / Morsheda Begum',
      company_id: 'comp-3',
      branch: 'Tongi Industrial Area',
      grade_id: 'grade-2',
      join_date: '2023-08-22',
      monthly_ot_hours: 26,
    },
    {
      id: 'admin-local-01',
      email: 'supervisor.admin@shromikmate.bd',
      role: 'admin',
      is_banned: false,
      created_at: daysAgo(6),
      full_name: 'Owner Admin',
      company_id: null,
      branch: 'HQ Dhaka',
      grade_id: null,
      join_date: '2023-12-01',
      monthly_ot_hours: 0,
    },
  ];
}

export function createInitialSeedData(monthYear: string): {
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

  return {
    profile: {
      id: 'worker-local-01',
      full_name: 'রহিমা আক্তার / Rahima Akter',
      company_id: 'comp-1',
      branch: 'Gazipur Unit-1',
      worker_id: 'DKL-2024-4082',
      join_date: '2024-02-01',
      grade_id: 'grade-4',
      base_salary: 12500,
      custom_ot_rate: null,
      attendance_bonus: 300,
      target_bonus: 250,
      festival_bonus: 6700,
      emergency_contact_name: 'করিম মিয়া / Karim Mia',
      emergency_contact_phone: '01711-004521',
    },
    attendance: [
      { id: 'att-1', user_id: 'worker-local-01', date: d(1), status: 'present', note: 'Line 3 Sewing', is_holiday_adjustment: false },
      { id: 'att-2', user_id: 'worker-local-01', date: d(2), status: 'present', note: 'Line 3 Sewing', is_holiday_adjustment: false },
      { id: 'att-3', user_id: 'worker-local-01', date: d(3), status: 'present', note: 'Shipment Prep', is_holiday_adjustment: false },
    ],
    overtime: [
      { id: 'ot-1', user_id: 'worker-local-01', date: d(1), hours: 2, snack_bill: true, night_bill: false, calculated_amount: 168.84 },
      { id: 'ot-2', user_id: 'worker-local-01', date: d(2), hours: 3, snack_bill: true, night_bill: false, calculated_amount: 233.26 },
      { id: 'ot-3', user_id: 'worker-local-01', date: d(3), hours: 2.5, snack_bill: true, night_bill: false, calculated_amount: 201.05 },
    ],
    leaves: [
      {
        id: 'lv-1',
        user_id: 'worker-local-01',
        leave_type: 'casual',
        start_date: d(10),
        end_date: d(10),
        status: 'approved',
        reason: 'Family medical checkup',
      },
    ],
    paySlips: [
      {
        id: 'ps-seed-prev',
        user_id: 'worker-local-01',
        month_year: prevMonthYear,
        basic_salary: 12500,
        ot_amount: 1417.24,
        allowances: 360,
        festival_bonus: 0,
        attendance_bonus: 300,
        target_bonus: 250,
        advance_deduction: 500,
        other_deduction: 0,
        deductions: 500,
        net_salary: 14327.24,
        ot_hours: 22,
        present_days: 26,
        absent_days: 0,
        company_name: 'Desh Knitwear & Apparels Ltd.',
        worker_name: 'রহিমা আক্তার / Rahima Akter',
        worker_id: 'DKL-2024-4082',
        grade_name: 'Grade 4 — General Helper (2023 Minimum Wage)',
        join_date: '2024-02-01',
        locked: true,
        generated_at: `${prevMonthYear}-30T18:00:00.000Z`,
      },
    ],
  };
}
