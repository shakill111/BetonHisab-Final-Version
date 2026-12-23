-- ============================================================================
-- Query Name in Supabase SQL Editor: 16_sync_official_wage_grades
-- Migration: Forward-only idempotent sync of public.grades reference table
-- with official 2023 RMG Gazette (Schedule "Ka") and Dec 12, 2026 Draft Gazette.
--
-- SAFETY NOTES:
--   * Only updates reference rows in public.grades.
--   * Does NOT modify or delete any user data in profiles, attendance,
--     overtime, leaves, pay_slips, or any other user-owned table.
--   * default_ot_rate is a GENERATED ALWAYS column
--     (round((basic_wage / 208.0) * 2.0, 2)), so PostgreSQL recomputes it
--     automatically whenever basic_wage is updated.
--   * Safe to run multiple times (idempotent upsert).
-- ============================================================================

insert into public.grades (
  schedule_id,
  grade_code,
  grade_name,
  grade_name_bn,
  basic_wage,
  house_rent,
  medical,
  conveyance,
  food
)
values
  -- 2026 RMG Draft Gazette (Notification No. 40.04.0000.000.002.36.0008.26.243)
  (
    'rmg-2026',
    'grade-1',
    'Grade 1 — Senior Operator / Senior Cutter (2026 Draft)',
    'গ্রেড ১ — সিনিয়র অপারেটর / সিনিয়র কাটার (২০২৬ খসড়া)',
    12180,
    6090,
    1000,
    730,
    1500
  ),
  (
    'rmg-2026',
    'grade-2',
    'Grade 2 — Operator / Quality Inspector (2026 Draft)',
    'গ্রেড ২ — অপারেটর / কোয়ালিটি ইন্সপেক্টর (২০২৬ খসড়া)',
    11180,
    5590,
    1000,
    730,
    1500
  ),
  (
    'rmg-2026',
    'grade-3',
    'Grade 3 — Junior Operator / Experienced Helper (2026 Draft)',
    'গ্রেড ৩ — জুনিয়র অপারেটর / অভিজ্ঞ হেল্পার (২০২৬ খসড়া)',
    10648,
    5324,
    1000,
    730,
    1500
  ),
  (
    'rmg-2026',
    'grade-4',
    'Grade 4 — General Helper (2026 Draft Floor)',
    'গ্রেড ৪ — সাধারণ হেল্পার (২০২৬ খসড়া সর্বনিম্ন)',
    9180,
    4590,
    1000,
    730,
    1500
  ),
  -- Official 2023 Bangladesh RMG Minimum Wage Gazette (Schedule "Ka")
  -- Notification No. 40.00.0000.016.32.021.13.30 (effective Dec 1, 2023)
  (
    'rmg-2023',
    'grade-1',
    'Grade 1 — Senior Operator / Senior Cutter / Senior QC',
    'গ্রেড ১ — সিনিয়র অপারেটর / সিনিয়র কাটার / সিনিয়র কোয়ালিটি ইন্সপেক্টর',
    8390,
    4195,
    750,
    450,
    1250
  ),
  (
    'rmg-2023',
    'grade-2',
    'Grade 2 — Operator / Cutterman / Quality Inspector',
    'গ্রেড ২ — অপারেটর / কাটারম্যান / কোয়ালিটি ইন্সপেক্টর',
    7882,
    3941,
    750,
    450,
    1250
  ),
  (
    'rmg-2023',
    'grade-3',
    'Grade 3 — Junior Operator / Junior Cutterman / Junior QC',
    'গ্রেড ৩ — জুনিয়র অপারেটর / জুনিয়র কাটারম্যান / জুনিয়র কোয়ালিটি ইন্সপেক্টর',
    7400,
    3700,
    750,
    450,
    1250
  ),
  (
    'rmg-2023',
    'grade-4',
    'Grade 4 — General Helper / Assistant Operator (2023 Minimum Floor)',
    'গ্রেড ৪ — সহকারী অপারেটর / সাধারণ হেল্পার (২০২৩ ন্যূনতম মজুরি)',
    6700,
    3350,
    750,
    450,
    1250
  )
on conflict (schedule_id, grade_code) do update
set
  grade_name = excluded.grade_name,
  grade_name_bn = excluded.grade_name_bn,
  basic_wage = excluded.basic_wage,
  house_rent = excluded.house_rent,
  medical = excluded.medical,
  conveyance = excluded.conveyance,
  food = excluded.food;
