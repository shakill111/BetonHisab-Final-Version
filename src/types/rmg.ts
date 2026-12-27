export type UserRole = 'worker' | 'admin';
export type LanguagePref = 'bn' | 'en';
export type AttendanceStatus = 'present' | 'absent' | 'friday_duty' | 'holiday_duty';
export type CoreLeaveType = 'casual' | 'sick' | 'annual' | 'maternity';
export type LeaveType =
  | CoreLeaveType
  | 'unpaid'
  | 'festival_holiday'
  | 'compensatory_weekly_holiday'
  | 'custom';
export type LeaveStatus =
  | 'draft'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled'
  | 'taken'
  | 'partially_taken';
export type LeaveDayPortion = 'full_day' | 'first_half' | 'second_half';
export type EstablishmentType =
  | 'factory'
  | 'commercial_industrial'
  | 'shop'
  | 'road_transport'
  | 'tea_plantation'
  | 'newspaper'
  | 'custom';
export type LeaveRuleSourceType = 'statutory' | 'company_policy';
export type LeaveAccrualMethod =
  | 'fixed_annual'
  | 'per_workday'
  | 'per_service_period'
  | 'manual'
  | 'company_defined';
export type LegalVerificationStatus =
  | 'verified_gazetted'
  | 'secondary_verified_pending_gazette'
  | 'unverified'
  | 'company_policy';
export type HolidayEventType =
  | 'government_holiday'
  | 'festival_holiday'
  | 'factory_declared_holiday'
  | 'weekly_off_override'
  | 'compensatory_weekly_holiday'
  | 'alternative_holiday';
export type WageScheduleId = 'rmg-2026' | 'rmg-2023';
export type EmploymentCategory = 'worker' | 'employee';
export type LegalWageScheduleStatus =
  | 'verified_gazetted'
  | 'draft'
  | 'proposed'
  | 'superseded'
  | 'unverified';
export type WageVerificationStatus =
  | 'gazetted_verified'
  | 'board_finalized_sro_pending'
  | LegalWageScheduleStatus;
export type BloodGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'O+' | 'O-' | 'AB+' | 'AB-';
export type Gender = 'male' | 'female';
export type WorkerAgeClassification = 'adult' | 'adolescent' | 'unverified';
export type ConfigProvenance = 'user_entered' | 'verified_source' | 'system_default' | 'unverified';

export interface WorkplaceBreakInterval {
  id: string;
  start_time: string; // HH:mm
  end_time: string; // HH:mm
  duration_minutes: number;
  is_paid: boolean;
}

export interface WorkplaceAllowanceRule {
  snack_bill_amount: number | null;
  snack_bill_provenance: ConfigProvenance;
  snack_trigger_condition: string;
  night_bill_amount: number | null;
  night_bill_provenance: ConfigProvenance;
  night_trigger_condition: string;
}

export interface WorkplaceCompensationConfig {
  wage_basis: 'statutory_schedule' | 'contractual' | 'unverified';
  wage_basis_provenance: ConfigProvenance;
  basic_component: number | null;
  basic_provenance: ConfigProvenance;
  da_component: number | null;
  da_provenance: ConfigProvenance;
  /** Explicit ad-hoc / interim allowance kept strictly separate from statutory Basic/DA. */
  adhoc_interim_allowance: number | null;
  adhoc_interim_label: string;
  adhoc_interim_provenance: ConfigProvenance;
  source_note: string;
  verification_status: 'verified' | 'unverified';
  /** Optional full effective-dated compensation snapshot (backward-compatible). */
  base_salary?: number | null;
  contract_basic_wage?: number | null;
  house_rent?: number | null;
  medical?: number | null;
  conveyance?: number | null;
  food?: number | null;
  custom_ot_rate?: number | null;
  hourly_ot_rate?: number | null;
  wage_schedule_id?: WageScheduleId | null;
  grade_id?: string | null;
  attendance_bonus?: number | null;
  target_bonus?: number | null;
  festival_bonus?: number | null;
}

export interface WorkplaceSettingsVersion {
  id: string;
  user_id?: string;
  effective_from: string; // YYYY-MM-DD
  effective_to?: string | null; // YYYY-MM-DD (inclusive) or null for open-ended
  // Shift & working time
  shift_start: string | null; // HH:mm
  shift_end: string | null; // HH:mm
  normal_daily_working_hours: number | null;
  break_duration_minutes: number | null;
  break_intervals: WorkplaceBreakInterval[];
  is_break_paid: boolean | null;
  weekly_off_day: number; // 0=Sun ... 5=Fri ... 6=Sat
  shift_provenance: ConfigProvenance;
  // Allowance rules
  allowances: WorkplaceAllowanceRule;
  // Compensation configuration
  compensation: WorkplaceCompensationConfig;
  created_at?: string;
  updated_at?: string;
}

export interface WageScheduleMetadata {
  id: WageScheduleId;
  year: number;
  version?: string;
  industry_type?: EstablishmentType;
  employment_category?: EmploymentCategory;
  label_en: string;
  label_bn: string;
  source_en: string;
  source_bn: string;
  source_reference?: string;
  source_url?: string;
  published_date: string;
  /**
   * Legally effective start date (YYYY-MM-DD) ONLY for enacted gazettes.
   * For draft/proposed schedules this is `null`.
   */
  effective_from?: string | null;
  effective_to?: string | null;
  /** Proposed effective date cited in a draft recommendation (NOT legally enforced). */
  proposed_effective_date?: string | null;
  /** Backward-compatible display string; never treated as proof of legal effect. */
  effective_date: string;
  legal_status?: LegalWageScheduleStatus;
  is_legally_effective?: boolean;
  annual_increment_percent?: number;
  apprentice_gross_bdt?: number;
  other_statutory_components?: Record<string, number>;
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
  employment_category?: EmploymentCategory;
  category_en: string;
  category_bn: string;
}

export interface AppUser {
  id: string;
  email: string;
  role: UserRole;
  language_pref: LanguagePref;
  /** Permanent, read-only 9-digit BetonHisab Public ID hydrated from public.users. Never set for demo accounts. */
  public_id?: string | null;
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
  /** Optional unallocated contractual gross salary when statutory component breakdown is unavailable. */
  unallocated_gross?: number;
  /** True when figures represent user-entered contractual terms rather than a verified statutory Gazette grade. */
  is_contractual_unverified?: boolean;
  /** True when the employee's actual contractual Basic Wage is not supplied / unknown. */
  is_basic_unknown?: boolean;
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
  employment_category?: EmploymentCategory;
  grade_id: string | null;
  designation?: string;
  gender?: Gender | '';
  /** Optional user-entered Date of Birth (YYYY-MM-DD) used solely for Sec. 117 age-aware earned leave classification; stored locally in user-scoped cache (no DB migration). */
  date_of_birth?: string | null;
  blood_group?: BloodGroup | '';
  height?: string;
  weight?: number | null;
  address?: string;
  base_salary: number;
  /** Optional user-entered contractual Basic Wage for employees without a verified statutory Schedule "Kha" grade. */
  contract_basic_wage?: number | null;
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
export type AlternativeHolidayStatus = 'scheduled' | 'pending_confirmation' | 'taken';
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
  created_at?: string;
  updated_at?: string;
}

export type OvertimeRateProvenance =
  | 'snapshot_verified'
  | 'effective_version'
  | 'legacy_verified'
  | 'unknown_legacy';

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
  /** Historical rate & amount provenance snapshot captured on the work date (additive, nullable for legacy rows). */
  applied_hourly_ot_rate?: number | null;
  applied_snack_rate?: number | null;
  applied_night_rate?: number | null;
  pure_ot_amount?: number | null;
  snack_allowance_amount?: number | null;
  night_allowance_amount?: number | null;
  compensation_version_id?: string | null;
  rate_provenance?: OvertimeRateProvenance | null;
  calculation_version?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface LeaveStatusHistoryEntry {
  status: LeaveStatus;
  changed_at: string;
  note?: string;
}

export interface LeaveRequest {
  id: string;
  user_id: string;
  leave_type: LeaveType;
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  status: LeaveStatus;
  reason: string;
  leave_year?: number;
  day_portion?: LeaveDayPortion;
  total_days?: number;
  custom_category_id?: string | null;
  supporting_doc_ref?: string;
  status_history?: LeaveStatusHistoryEntry[];
  created_at?: string;
  updated_at?: string;
  cancelled_at?: string | null;
  cancelled_reason?: string;
}

export interface LeaveCategoryRule {
  id: string;
  user_id?: string | null;
  leave_type: LeaveType;
  label_en: string;
  label_bn: string;
  source_type: LeaveRuleSourceType;
  is_paid: boolean;
  annual_entitlement: number;
  accrual_method: LeaveAccrualMethod;
  accrual_rate: number;
  min_service_months: number;
  carry_forward_allowed: boolean;
  max_accumulation: number;
  encashment_eligible: boolean;
  requires_medical_doc: boolean;
  partial_day_allowed: boolean;
  effective_from: string; // YYYY-MM-DD
  effective_to?: string | null; // YYYY-MM-DD
  is_active: boolean;
  establishment_types: EstablishmentType[];
  legal_source: string;
  legal_section: string;
  verification_status: LegalVerificationStatus;
  verification_note_en: string;
  verification_note_bn: string;
  created_at?: string;
  updated_at?: string;
}

export type LeaveBalanceAdjustmentType =
  | 'opening_balance'
  | 'carry_forward'
  | 'manual_adjustment'
  | 'refused_leave_adjustment'
  | 'encashment';

export interface LeaveBalanceAdjustment {
  id: string;
  user_id: string;
  leave_type: LeaveType;
  custom_category_id?: string | null;
  leave_year: number;
  adjustment_type: LeaveBalanceAdjustmentType;
  days: number;
  reason: string;
  effective_date: string; // YYYY-MM-DD
  created_at?: string;
}

export interface LeaveBalanceSnapshot {
  leave_type: LeaveType;
  custom_category_id?: string | null;
  rule_id: string;
  year: number;
  opening_balance: number;
  annual_entitlement: number;
  accrued_leave: number;
  carry_forward: number;
  used_leave: number;
  pending_leave: number;
  approved_leave: number;
  rejected_leave: number;
  cancelled_leave: number;
  manual_adjustment: number;
  encashment: number;
  remaining_balance: number;
  capped_at_limit: boolean;
  /** Phase 4.4: Refused leave days under Sec. 117(7) preserved separately beyond normal accumulation cap. */
  refused_leave_preserved?: number;
  /** Phase 4.4: Normal statutory accumulation cap before separately tracked refused leave. */
  normal_cap_days?: number;
  /** Phase 4.4: Legal age classification evaluated at reference date. */
  age_classification?: WorkerAgeClassification;
  /** Phase 4.4.2: Authoritative earned-leave calculation status propagated to downstream modules. */
  calculation_status?:
    | 'verified_statutory'
    | 'explicit_override'
    | 'UNVERIFIED_AGE'
    | 'UNVERIFIED_CATEGORY'
    | 'INSUFFICIENT_DATA';
  /** Phase 4.4.2: True whenever the calculation is unverified or lacks sufficient data. */
  has_unverified_calculation?: boolean;
  /** Phase 4.4.2: Rule verification status matching calculateAuthoritativeEarnedLeave(). */
  rule_verification_status?: 'verified' | 'UNVERIFIED' | 'override';
  /** Phase 4.4.3 / 4.4.4: Worked-day source classification for earned leave calculations. */
  worked_days_source?:
    | 'attendance_dates'
    | 'payslip_aggregate'
    | 'attendance_plus_payslip_aggregate'
    | 'mixed_overlap_unresolved'
    | 'duplicate_month_conflict'
    | 'none';
  /** Phase 4.4.3: Months containing both attendance rows and positive payslip present_days aggregates. */
  mixed_overlap_months?: string[];
  /** Phase 4.4.4: Sorted months containing conflicting duplicate PaySlip present_days values. */
  duplicate_conflict_months?: string[];
  /** Phase 4.4.3 / 4.4.4: Stable warning codes propagated from earned-leave reconciliation. */
  warnings?: string[];
  /** Phase 5: Rule provenance distinguishing statutory rules from company/custom policies. */
  source_type?: LeaveRuleSourceType;
  /** Phase 5: True when pending leave days are actively reserved against remaining balance. */
  pending_reserved?: number;
  /** Phase 5: Unavailed days expired/lapsed or exceeding normal cap (excluding Sec. 117(7) refused leave). */
  expired_leave?: number;
  /** Phase 5: Normal balance excluding separately preserved refused leave (for EL cap display). */
  normal_remaining_days?: number;
  /** Phase 5: True when calculated for a future calendar year or asOfDate beyond today. */
  is_future_projection?: boolean;
  /** Phase 5: Eligible carry-forward amount into the next calendar year (null when unverified/insufficient data). */
  carry_forward_to_next_year?: number | null;
  /** Phase 5: Dates with overlapping/duplicate active leaves (never double-counted above 1.0/day). */
  overlap_conflict_dates?: string[];
  /** Phase 5: Dates where a weekly off or festival holiday falls strictly inside a CL/SL block (Rule 106). */
  holiday_inside_leave_dates?: string[];
  /** Phase 5: Authoritative EL details carried onto the snapshot for single-source cross-screen parity. */
  divisor?: number | null;
  exact_accrued_days?: number | null;
  eligible_worked_days?: number;
  service_eligibility_status?: 'eligible' | 'under_tenure' | 'unverified_join_date';
  service_months?: number;
  applied_legal_section?: string;
  applied_rule_source?: string;
  is_override_applied?: boolean;
  override_source_label?: string | null;
  used_segmented_accrual?: boolean;
  segment_count?: number;
  /** Phase 5: True when a custom/company override is lower than a verified statutory minimum entitlement. */
  below_statutory_minimum?: boolean;
  /** Phase 5: Statutory minimum reference days when below_statutory_minimum is true. */
  statutory_minimum_days?: number;
}

export type HolidayEventStatus = 'scheduled' | 'active' | 'taken' | 'cancelled';

export interface HolidayEvent {
  id: string;
  user_id: string;
  date: string; // YYYY-MM-DD
  name_en: string;
  name_bn: string;
  event_type: HolidayEventType;
  is_paid: boolean;
  source_ref?: string;
  effective_year: number;
  note?: string;
  linked_duty_date?: string | null; // For compensatory_weekly_holiday (distinct from General Duty Alt Holiday)
  status: HolidayEventStatus;
  created_at?: string;
  updated_at?: string;
}

export type FestivalCompensationVerificationProvenance =
  | 'user_attested_payroll_record'
  | 'unverified';

export type FestivalWageComponentStatus =
  | 'unknown'
  | 'confirmed_zero'
  | 'amount_entered';

export type FestivalFoodGrainStatus =
  | 'unknown'
  | 'not_applicable'
  | 'applicable';

export type FestivalCompensationLoadStatus =
  | 'idle'
  | 'loading'
  | 'available'
  | 'migration_pending'
  | 'load_failed';

export type FestivalCompLoadErrorKind =
  | 'missing_table'
  | 'permission_rls'
  | 'auth_expired'
  | 'network'
  | 'query_error';

export interface FestivalCompensationInputRecord {
  id: string;
  user_id: string;
  festival_date: string; // YYYY-MM-DD
  preceding_month_year: string; // YYYY-MM (immediately preceding calendar month)
  full_time_wages_paid: number | null;
  dearness_allowance_paid: number | null;
  /** Explicit confirmation state for DA. Missing/omitted legacy rows are treated strictly as 'unknown'. */
  da_status?: FestivalWageComponentStatus;
  adhoc_interim_wage_paid: number | null;
  /** Explicit confirmation state for ad-hoc/interim wage. Missing/omitted legacy rows are treated strictly as 'unknown'. */
  adhoc_status?: FestivalWageComponentStatus;
  food_grain_applicable: boolean;
  /** Explicit tri-state decision for statutory food-grain proviso. Missing/omitted legacy rows are treated strictly as 'unknown'. */
  food_grain_status?: FestivalFoodGrainStatus;
  food_grain_cash_equivalent: number | null;
  actual_worked_days_in_preceding_month: number | null;
  /** Explicit user attestation that preceding-month figures were checked against a reliable wage/payroll record. */
  source_verified: boolean;
  /** Explicit provenance marker: user-entered attestation, never independent legal verification by BetonHisab. */
  verification_provenance: FestivalCompensationVerificationProvenance;
  source_note: string;
  /** Separate company-confirmed manual payout amount (kept strictly distinct from statutory calculation). */
  manual_confirmed_amount: number | null;
  manual_confirmation_note: string;
  created_at?: string;
  updated_at?: string;
}

export interface LeavePolicySettings {
  establishment_type: EstablishmentType;
  weekly_off_day: number; // 0=Sun ... 5=Fri ... 6=Sat
  earned_leave_divisor: number;
  earned_leave_max_cap: number;
  maternity_entitlement_days: number;
  festival_holiday_entitlement_days: number;
  reserve_pending_balance: boolean;
  allow_intentional_overlap: boolean;
  updated_at?: string;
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
  target_scope?: 'global' | 'user' | 'company' | 'grade' | 'area';
  target_filter?: {
    user_label?: string;
    company_id?: string;
    company_name?: string;
    grade_code?: string;
    area?: string;
  };
  created_at: string;
}


