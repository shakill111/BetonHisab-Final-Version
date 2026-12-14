export type UserRole = 'worker';
export type LanguagePref = 'bn' | 'en';
export type AttendanceStatus = 'present' | 'absent' | 'friday_duty' | 'holiday_duty';
export type LeaveType = 'casual' | 'sick' | 'annual' | 'maternity';
export type LeaveStatus = 'pending' | 'approved' | 'rejected';
export type WageScheduleId = 'rmg-2026' | 'rmg-2023';
export type WageVerificationStatus = 'gazetted_verified' | 'board_finalized_sro_pending';
export type BloodGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'O+' | 'O-' | 'AB+' | 'AB-';
export type Gender = 'male' | 'female';

export interface WageScheduleMetadata {
  id: WageScheduleId;
  year: number;
  label_en: string;
  label_bn: string;
  source_en: string;
  source_bn: string;
  published_date: string;
  effective_date: string;
  verification_status: WageVerificationStatus;
  verification_note_en: string;
  verification_note_bn: string;
  revision_history_en: string[];
  revision_history_bn: string[];
}

export interface RoleDesignationOption {
  id: string;
  label_en: string;
  label_bn: string;
  default_grade_id: string;
  category_en: string;
  category_bn: string;
}

export interface AppUser {
  id: string;
  email: string;
  role: UserRole;
  language_pref: LanguagePref;
}

export interface Company {
  id: string;
  name: string;
  branches: string[];
  min_wage_grade: string;
}

export interface WageGrade {
  id: string;
  grade_name: string;
  grade_name_bn?: string;
  basic_wage: number;
  house_rent: number;
  medical: number;
  conveyance: number;
  food: number;
  default_ot_rate: number;
}

export interface WorkerProfile {
  id: string;
  full_name: string;
  company_id: string | null;
  custom_company_name?: string;
  branch: string;
  worker_id: string;
  join_date: string;
  wage_schedule_id?: WageScheduleId;
  grade_id: string | null;
  designation?: string;
  gender?: Gender | '';
  blood_group?: BloodGroup | '';
  height?: string;
  weight?: number | null;
  address?: string;
  base_salary: number;
  custom_ot_rate: number | null;
  dearness_allowance?: number;
  snack_bill_rate?: number;
  night_bill_rate?: number;
  attendance_bonus: number;
  target_bonus: number;
  festival_bonus: number;
  emergency_contact_name?: string;
  emergency_contact_phone?: string;
  photo_url?: string;
}

export type NotificationType = 'general' | 'ot' | 'salary' | 'attendance' | 'holiday';

export interface NotificationPreferences {
  pushEnabled: boolean;
  dailyLogReminder: boolean;
  paydayAlert: boolean;
  holidayCompAlert: boolean;
}

export type AttendanceDutyType = 'normal' | 'general_duty' | 'holiday_duty';
export type AlternativeHolidayStatus = 'scheduled' | 'taken';
export type OvertimeDutyType = 'regular_ot' | 'general_duty_ot' | 'overtime_duty';
export type OvertimeEntryMethod = 'hours' | 'time_range' | 'end_time';

export interface AttendanceRecord {
  id: string;
  user_id: string;
  date: string; // YYYY-MM-DD (work_date)
  status: AttendanceStatus;
  note: string;
  is_holiday_adjustment: boolean;
  duty_type?: AttendanceDutyType;
  alternative_holiday_date?: string | null;
  holiday_reason?: string;
  alternative_holiday_status?: AlternativeHolidayStatus | null;
}

export interface OvertimeRecord {
  id: string;
  user_id: string;
  date: string; // YYYY-MM-DD
  hours: number;
  snack_bill: boolean;
  night_bill: boolean;
  calculated_amount: number;
  duty_type?: OvertimeDutyType;
  overtime_entry_method?: OvertimeEntryMethod;
  overtime_start_time?: string | null;
  overtime_end_time?: string | null;
  overtime_break_duration?: number; // minutes
}

export interface LeaveRequest {
  id: string;
  user_id: string;
  leave_type: LeaveType;
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  status: LeaveStatus;
  reason: string;
}

export interface PaySlip {
  id: string;
  user_id: string;
  month_year: string; // YYYY-MM
  basic_salary: number;
  ot_amount: number;
  allowances: number;
  festival_bonus: number;
  attendance_bonus: number;
  deductions: number;
  net_salary: number;
  target_bonus?: number;
  advance_deduction?: number;
  other_deduction?: number;
  ot_hours?: number;
  present_days?: number;
  absent_days?: number;
  company_name?: string;
  worker_name?: string;
  worker_id?: string;
  grade_name?: string;
  designation?: string;
  join_date?: string;
  locked?: boolean;
  generated_at?: string;
}

export type AdPlacementSlot = 'dashboard' | 'history' | 'payslip';

export interface AdPlacement {
  id: string;
  title?: string;
  description?: string;
  image_url: string;
  target_url: string;
  placement: string;
  is_active: boolean;
}


export interface Helpline {
  id: string;
  title: string;
  title_bn?: string;
  number: string;
  category: string;
}

export interface AppNotification {
  id: string;
  user_id?: string | null;
  title: string;
  title_bn?: string;
  message: string;
  message_bn?: string;
  type: NotificationType;
  is_read: boolean;
  is_global?: boolean;
  created_at: string;
}


