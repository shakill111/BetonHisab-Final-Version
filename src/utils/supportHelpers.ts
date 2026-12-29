import type {
  ContentItemType,
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketStatus,
} from '../types/admin';
import type { PublicMaintenanceConfig } from '../services/platformConfigService';
import { APP_BADGE_TONES } from './badgeStyles';

export const VALID_SUPPORT_CATEGORIES: SupportTicketCategory[] = [
  'support',
  'feedback',
  'bug_report',
  'feature_request',
  'contact',
];

export const VALID_SUPPORT_PRIORITIES: SupportTicketPriority[] = [
  'low',
  'normal',
  'high',
  'urgent',
];

export interface SupportTicketInput {
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  subject: string;
  message: string;
}

export interface SupportTicketValidationErrors {
  subject?: 'required' | 'too_short' | 'too_long';
  message?: 'required' | 'too_short' | 'too_long';
  category?: 'invalid';
}

export interface SupportTicketValidationResult {
  ok: boolean;
  errors: SupportTicketValidationErrors;
  sanitized?: SupportTicketInput;
}

export const SUPPORT_SUBJECT_MIN = 3;
export const SUPPORT_SUBJECT_MAX = 140;
export const SUPPORT_MESSAGE_MIN = 10;
export const SUPPORT_MESSAGE_MAX = 2500;

export function normalizeSupportCategory(raw: string | null | undefined): SupportTicketCategory {
  if (!raw) return 'support';
  const cleaned = raw.trim().toLowerCase();
  if (cleaned === 'bug' || cleaned === 'bugs' || cleaned === 'bug-report') return 'bug_report';
  if (cleaned === 'feature' || cleaned === 'feature-request') return 'feature_request';
  return VALID_SUPPORT_CATEGORIES.includes(cleaned as SupportTicketCategory)
    ? (cleaned as SupportTicketCategory)
    : 'support';
}

export function validateSupportTicketInput(input: {
  category: string;
  priority?: string;
  subject: string;
  message: string;
}): SupportTicketValidationResult {
  const errors: SupportTicketValidationErrors = {};
  const category = input.category?.trim() as SupportTicketCategory;
  const priorityRaw = (input.priority ?? 'normal').trim() as SupportTicketPriority;
  const priority: SupportTicketPriority = VALID_SUPPORT_PRIORITIES.includes(priorityRaw)
    ? priorityRaw
    : 'normal';
  const subject = input.subject.trim().replace(/\s+/g, ' ');
  const message = input.message.trim();

  if (!VALID_SUPPORT_CATEGORIES.includes(category)) {
    errors.category = 'invalid';
  }

  if (!subject) {
    errors.subject = 'required';
  } else if (subject.length < SUPPORT_SUBJECT_MIN) {
    errors.subject = 'too_short';
  } else if (subject.length > SUPPORT_SUBJECT_MAX) {
    errors.subject = 'too_long';
  }

  if (!message) {
    errors.message = 'required';
  } else if (message.length < SUPPORT_MESSAGE_MIN) {
    errors.message = 'too_short';
  } else if (message.length > SUPPORT_MESSAGE_MAX) {
    errors.message = 'too_long';
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    errors: {},
    sanitized: { category, priority, subject, message },
  };
}

export function getTicketCategoryLabel(category: SupportTicketCategory, isBn: boolean): string {
  switch (category) {
    case 'support':
      return isBn ? 'সাপোর্ট সহায়তা' : 'Support';
    case 'feedback':
      return isBn ? 'মতামত ও ফিডব্যাক' : 'Feedback';
    case 'bug_report':
      return isBn ? 'বাগ রিপোর্ট' : 'Bug Report';
    case 'feature_request':
      return isBn ? 'নতুন ফিচারের অনুরোধ' : 'Feature Request';
    case 'contact':
      return isBn ? 'সাধারণ যোগাযোগ' : 'General Contact';
    default:
      return isBn ? 'সাপোর্ট' : 'Support';
  }
}

export function getTicketStatusMeta(
  status: SupportTicketStatus,
  isBn: boolean
): { label: string; badgeClass: string } {
  switch (status) {
    case 'new':
      return {
        label: isBn ? 'নতুন' : 'New',
        badgeClass: `${APP_BADGE_TONES.info} shadow-[0_1px_2px_rgba(9,13,10,0.12)]`,
      };
    case 'open':
      return {
        label: isBn ? 'খোলা' : 'Open',
        badgeClass: `${APP_BADGE_TONES.caution} shadow-[0_1px_2px_rgba(9,13,10,0.12)]`,
      };
    case 'in_progress':
      return {
        label: isBn ? 'কাজ চলছে' : 'In Progress',
        badgeClass: `${APP_BADGE_TONES.warning} shadow-[0_1px_2px_rgba(9,13,10,0.12)]`,
      };
    case 'waiting':
      return {
        label: isBn ? 'অপেক্ষমাণ' : 'Waiting',
        badgeClass: `${APP_BADGE_TONES.accent} shadow-[0_1px_2px_rgba(9,13,10,0.12)]`,
      };
    case 'resolved':
      return {
        label: isBn ? 'সমাধান হয়েছে' : 'Resolved',
        badgeClass: `${APP_BADGE_TONES.success} shadow-[0_1px_2px_rgba(9,13,10,0.12)]`,
      };
    case 'closed':
      return {
        label: isBn ? 'বন্ধ' : 'Closed',
        badgeClass: APP_BADGE_TONES.neutral,
      };
    default:
      return {
        label: status,
        badgeClass: APP_BADGE_TONES.neutral,
      };
  }
}

export function getTicketPriorityLabel(priority: SupportTicketPriority, isBn: boolean): string {
  switch (priority) {
    case 'low':
      return isBn ? 'কম' : 'Low';
    case 'normal':
      return isBn ? 'সাধারণ' : 'Normal';
    case 'high':
      return isBn ? 'বেশি' : 'High';
    case 'urgent':
      return isBn ? 'জরুরি' : 'Urgent';
    default:
      return priority;
  }
}

export function getContentTypeLabel(type: ContentItemType, isBn: boolean): string {
  switch (type) {
    case 'notice':
      return isBn ? 'নোটিশ' : 'Notice';
    case 'policy':
      return isBn ? 'নীতিমালা' : 'Policy';
    case 'terms':
      return isBn ? 'শর্তাবলি' : 'Terms';
    case 'faq':
      return isBn ? 'সাধারণ প্রশ্ন (FAQ)' : 'FAQ';
    case 'help':
      return isBn ? 'সহায়তা' : 'Help';
    case 'info_hub':
      return isBn ? 'তথ্য ভাণ্ডার' : 'Info Hub';
    case 'guide':
      return isBn ? 'গাইড' : 'Guide';
    default:
      return type;
  }
}

/**
 * Checks whether the admin-controlled maintenance window is currently active.
 * Fails open (returns false) when disabled or timestamps are invalid.
 */
export function isMaintenanceWindowActive(
  maintenance: PublicMaintenanceConfig | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!maintenance || !maintenance.enabled) return false;
  const startMs = maintenance.start_at ? Date.parse(maintenance.start_at) : NaN;
  const endMs = maintenance.end_at ? Date.parse(maintenance.end_at) : NaN;

  if (Number.isFinite(startMs) && nowMs < startMs) return false;
  if (Number.isFinite(endMs) && nowMs > endMs) return false;
  return true;
}

/**
 * Splits plain-text CMS content into safe paragraphs without allowing HTML injection.
 */
export function splitCmsParagraphs(body: string | null | undefined): string[] {
  if (!body || typeof body !== 'string') return [];
  return body
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((chunk) => chunk.trim())
    .filter(Boolean);
}

/**
 * Strips emails, UUIDs, query tokens, and long whitespace from client errors before logging.
 */
export function sanitizeClientErrorMessage(raw: string): string {
  if (!raw || typeof raw !== 'string') return 'Unknown client error';
  return raw
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[redacted-email]')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[id]')
    .replace(/(bearer|token|apikey|key|password)[=:\s]+\S+/gi, '$1=[redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

export function sanitizeRoutePath(rawPathname: string): string {
  if (!rawPathname || typeof rawPathname !== 'string') return '/';
  const withoutQuery = rawPathname.split('?')[0]?.split('#')[0] ?? '/';
  return withoutQuery.slice(0, 120) || '/';
}

/**
 * Maps worker routes to their corresponding Admin app_feature_flags key.
 * Home (/) and Profile (/profile) and Support (/support) are intentionally excluded
 * so workers can always access their core home, account, and help desk.
 */
export function getFeatureFlagKeyForWorkerPath(pathname: string): string | null {
  if (pathname.startsWith('/payslip')) return 'payslip';
  if (pathname.startsWith('/leaves')) return 'leaves';
  if (pathname.startsWith('/reports')) return 'reports';
  if (pathname.startsWith('/settlement')) return 'settlement';
  if (pathname.startsWith('/calculator')) return 'calculator';
  if (pathname.startsWith('/info')) return 'info_hub';
  return null;
}

export function buildSafeBugDiagnosticNote(): string {
  if (typeof window === 'undefined') return '';
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown';
  const lang = typeof navigator !== 'undefined' ? navigator.language : 'unknown';
  const online = typeof navigator !== 'undefined' ? (navigator.onLine ? 'Online' : 'Offline') : 'unknown';
  const viewport = `${window.innerWidth}x${window.innerHeight}`;
  return [
    '--- Device Diagnostic ---',
    `Screen: ${viewport}`,
    `Network: ${online}`,
    `Browser Lang: ${lang}`,
    `User Agent: ${ua.slice(0, 140)}`,
  ].join('\n');
}

export interface SupportTicketPreset {
  id: string;
  tab: 'support' | 'feedback' | 'bug_report';
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  affectedPage?: string;
  labelBn: string;
  labelEn: string;
  subjectBn: string;
  subjectEn: string;
  templateBn: string;
  templateEn: string;
}

export interface AffectedPageOption {
  value: string;
  labelBn: string;
  labelEn: string;
}

export const AFFECTED_APP_PAGES: AffectedPageOption[] = [
  { value: 'Dashboard', labelBn: 'হোম / ড্যাশবোর্ড', labelEn: 'Dashboard / Home' },
  { value: 'History', labelBn: 'হাজিরা ও ওটি ইতিহাস', labelEn: 'Attendance & OT History' },
  { value: 'PaySlip', labelBn: 'পে-স্লিপ ও বেতন', labelEn: 'PaySlip & Salary' },
  { value: 'Leaves', labelBn: 'ছুটি ও উৎসব', labelEn: 'Leaves & Holidays' },
  { value: 'Calculator', labelBn: 'ওটি ও বেতন ক্যালকুলেটর', labelEn: 'OT & Salary Calculator' },
  { value: 'Settlement', labelBn: 'চূড়ান্ত পাওনা', labelEn: 'Final Settlement' },
  { value: 'Reports', labelBn: 'বার্ষিক রিপোর্ট', labelEn: 'Yearly Reports' },
  { value: 'InfoHub', labelBn: 'তথ্য ভাণ্ডার ও হেল্পলাইন', labelEn: 'Info Hub & Helplines' },
  { value: 'Profile', labelBn: 'প্রোফাইল ও ডিজিটাল আইডি', labelEn: 'Profile & Digital ID' },
  { value: 'Login', labelBn: 'লগইন / রেজিস্ট্রেশন', labelEn: 'Login / Signup' },
];

export function getAffectedPageLabel(
  value: string | null | undefined,
  isBn: boolean
): string {
  if (!value) return '';
  const found = AFFECTED_APP_PAGES.find((p) => p.value === value);
  if (!found) return value;
  return isBn ? found.labelBn : found.labelEn;
}

export const SUPPORT_PRESETS: SupportTicketPreset[] = [
  // Bug Report Presets
  {
    id: 'bug_payslip_calc',
    tab: 'bug_report',
    category: 'bug_report',
    priority: 'high',
    affectedPage: 'PaySlip',
    labelBn: 'বেতন / পে-স্লিপ হিসাব ভুল',
    labelEn: 'PaySlip / Salary Mismatch',
    subjectBn: 'পে-স্লিপে বেতনের হিসাব মিলছে না',
    subjectEn: 'PaySlip calculation mismatch',
    templateBn:
      'মাস / তারিখ: \nযা দেখানোর কথা ছিল: \nযা দেখাচ্ছে: \nঅতিরিক্ত তথ্য (বোনাস/কর্তন/বেসিক): ',
    templateEn:
      'Month / Date: \nExpected amount: \nActual amount shown: \nExtra details (bonus/deduction/basic): ',
  },
  {
    id: 'bug_ot_bill',
    tab: 'bug_report',
    category: 'bug_report',
    priority: 'high',
    affectedPage: 'History',
    labelBn: 'ওভারটাইম / টিফিন / নাইট বিল',
    labelEn: 'OT / Snack / Night Bill Issue',
    subjectBn: 'ওভারটাইম বা টিফিন/নাইট বিল সঠিক দেখাচ্ছে না',
    subjectEn: 'Overtime or snack/night bill not calculating correctly',
    templateBn:
      'তারিখ ও ডিউটির ধরন (সাধারণ/শুক্রবার/ছুটির দিন): \nওভারটাইম ঘণ্টা: \nযা আশা করেছিলাম: \nযা হচ্ছে: ',
    templateEn:
      'Date & duty type (normal/Friday/holiday): \nOT hours logged: \nExpected bill/rate: \nActual result shown: ',
  },
  {
    id: 'bug_attendance_leave',
    tab: 'bug_report',
    category: 'bug_report',
    priority: 'normal',
    affectedPage: 'Leaves',
    labelBn: 'হাজিরা / ছুটির ব্যালেন্স সমস্যা',
    labelEn: 'Attendance / Leave Balance Bug',
    subjectBn: 'হাজিরা বা ছুটির ব্যালেন্স আপডেট হচ্ছে না',
    subjectEn: 'Attendance or leave balance is not updating',
    templateBn:
      'কোন পেজে সমস্যা: \nকোন তারিখের এন্ট্রি: \nকী করার পর সমস্যা হলো: ',
    templateEn:
      'Affected page: \nEntry date: \nWhat happened after saving/editing: ',
  },
  {
    id: 'bug_login_sync',
    tab: 'bug_report',
    category: 'bug_report',
    priority: 'high',
    affectedPage: 'Login',
    labelBn: 'লগইন / পাসওয়ার্ড / সিঙ্ক সমস্যা',
    labelEn: 'Login / Reset / Cloud Sync',
    subjectBn: 'লগইন বা ডেটা সিঙ্ক করতে সমস্যা হচ্ছে',
    subjectEn: 'Unable to log in or sync data',
    templateBn:
      'কোন বাটন/অপশনে সমস্যা: \nকোন এরর মেসেজ দেখাচ্ছে: \nইন্টারনেট সংযোগ (Wi-Fi/মোবাইল ডেটা): ',
    templateEn:
      'Action attempted: \nError message shown: \nNetwork type (Wi-Fi/Mobile Data): ',
  },
  {
    id: 'bug_crash_loading',
    tab: 'bug_report',
    category: 'bug_report',
    priority: 'urgent',
    affectedPage: 'Dashboard',
    labelBn: 'অ্যাপ ক্র্যাশ / লোড হচ্ছে না',
    labelEn: 'App Crash / Blank Screen',
    subjectBn: 'অ্যাপ খুলতে বা নির্দিষ্ট পেজে লোড হতে সমস্যা হচ্ছে',
    subjectEn: 'App crashes or fails to load screen',
    templateBn:
      'কোন পেজে গেলে এমন হচ্ছে: \nকীভাবে আবার সমস্যাটি ঘটে (Steps): \nকতক্ষণ ধরে হচ্ছে: ',
    templateEn:
      'Screen where it happens: \nSteps to reproduce: \nWhen did it start: ',
  },
  {
    id: 'bug_ui_font',
    tab: 'bug_report',
    category: 'bug_report',
    priority: 'low',
    affectedPage: 'Dashboard',
    labelBn: 'ডিজাইন / লেখা কেটে যাচ্ছে',
    labelEn: 'UI / Layout / Bengali Font Issue',
    subjectBn: 'ডিজাইন বা বাংলা লেখা ঠিকমতো দেখা যাচ্ছে না',
    subjectEn: 'UI layout or text alignment issue',
    templateBn:
      'কোন পেজ ও সেকশন: \nথিম (লাইট/ডার্ক) ও ভাষা: \nকীভাবে দেখাচ্ছে: ',
    templateEn:
      'Page & section: \nTheme (light/dark) & language: \nWhat looks misaligned or cut off: ',
  },

  // Support Presets
  {
    id: 'sup_profile_grade',
    tab: 'support',
    category: 'support',
    priority: 'normal',
    affectedPage: 'Profile',
    labelBn: 'প্রোফাইল / গ্রেড / কারখানা সেটআপ',
    labelEn: 'Profile / Grade / Factory Help',
    subjectBn: 'প্রোফাইল বা মজুরি গ্রেড আপডেট করার সহায়তা চাই',
    subjectEn: 'Need help updating profile or wage grade',
    templateBn:
      'বর্তমান পদবি/গ্রেড: \nকী পরিবর্তন করতে চান: \nকোন সমস্যায় পড়ছেন: ',
    templateEn:
      'Current role/grade: \nWhat you want to update: \nIssue you are facing: ',
  },
  {
    id: 'sup_account_access',
    tab: 'support',
    category: 'support',
    priority: 'high',
    affectedPage: 'Login',
    labelBn: 'ইমেইল বা অ্যাকাউন্ট সহায়তা',
    labelEn: 'Email / Account Access Help',
    subjectBn: 'আমার অ্যাকাউন্ট বা ইমেইল অ্যাক্সেসে সহায়তা চাই',
    subjectEn: 'Help with account or email access',
    templateBn:
      'সমস্যার ধরন (ইমেইল পরিবর্তন / পাসওয়ার্ড / ভেরিফিকেশন): \nবিস্তারিত: ',
    templateEn:
      'Issue type (email change / password / verification): \nDetails: ',
  },
  {
    id: 'sup_backup_data',
    tab: 'support',
    category: 'support',
    priority: 'normal',
    affectedPage: 'Profile',
    labelBn: 'ডেটা ব্যাকআপ / পুনরুদ্ধার',
    labelEn: 'Data Backup / Recovery',
    subjectBn: 'ডেটা ব্যাকআপ বা পুরনো হিসাব নিয়ে সহায়তা চাই',
    subjectEn: 'Help with data backup or previous records',
    templateBn:
      'কোন মাসের/তারিখের তথ্য নিয়ে প্রশ্ন: \nবিস্তারিত: ',
    templateEn:
      'Month/date range concerned: \nDetails: ',
  },
  {
    id: 'sup_general_contact',
    tab: 'support',
    category: 'contact',
    priority: 'normal',
    labelBn: 'সাধারণ প্রশ্ন বা যোগাযোগ',
    labelEn: 'General Question / Contact',
    subjectBn: 'BetonHisab ব্যবহার সম্পর্কে প্রশ্ন',
    subjectEn: 'Question about using BetonHisab',
    templateBn: 'আপনার প্রশ্ন বা বার্তাটি এখানে লিখুন: ',
    templateEn: 'Write your question or inquiry here: ',
  },

  // Feedback / Feature Request Presets
  {
    id: 'fb_new_feature',
    tab: 'feedback',
    category: 'feature_request',
    priority: 'normal',
    labelBn: 'নতুন ফিচারের পরামর্শ',
    labelEn: 'Suggest a New Feature',
    subjectBn: 'নতুন ফিচার যোগ করার প্রস্তাব',
    subjectEn: 'New feature suggestion',
    templateBn:
      'কোন ফিচারটি যোগ করলে ভালো হবে: \nএটি আপনার কাজে কীভাবে সাহায্য করবে: ',
    templateEn:
      'Feature you would like to see: \nHow it would help your daily tracking: ',
  },
  {
    id: 'fb_reports_calc',
    tab: 'feedback',
    category: 'feature_request',
    priority: 'normal',
    labelBn: 'হিসাব ও রিপোর্ট উন্নত করা',
    labelEn: 'Improve Reports / Calculator',
    subjectBn: 'বেতন রিপোর্ট বা ক্যালকুলেটর আরও উন্নত করার পরামর্শ',
    subjectEn: 'Suggestion to improve reports or calculator',
    templateBn:
      'কোন হিসাব বা রিপোর্টের কথা বলছেন: \nকী পরিবর্তন চান: ',
    templateEn:
      'Which report or calculation: \nWhat improvement you suggest: ',
  },
  {
    id: 'fb_ux_bangla',
    tab: 'feedback',
    category: 'feedback',
    priority: 'low',
    labelBn: 'বাংলা ভাষা ও ডিজাইন মতামত',
    labelEn: 'Bengali Language / Design Feedback',
    subjectBn: 'অ্যাপের ডিজাইন ও বাংলা ভাষা নিয়ে মতামত',
    subjectEn: 'Feedback on design and Bengali clarity',
    templateBn: 'আপনার ভালো লাগা বা উন্নতির জায়গাগুলো লিখুন: ',
    templateEn: 'Share what you liked or what can be clearer: ',
  },
  {
    id: 'fb_speed_general',
    tab: 'feedback',
    category: 'feedback',
    priority: 'low',
    labelBn: 'সার্বিক অভিজ্ঞতা ও গতি',
    labelEn: 'Overall Experience & Speed',
    subjectBn: 'BetonHisab ব্যবহারের সার্বিক মতামত',
    subjectEn: 'Overall experience feedback',
    templateBn: 'অ্যাপটি ব্যবহার করে কেমন লাগছে? কোনো পরামর্শ থাকলে লিখুন: ',
    templateEn: 'How is your experience with BetonHisab? Any suggestions: ',
  },
];

export interface AdminReplyTemplate {
  id: string;
  labelBn: string;
  labelEn: string;
  suggestedStatus?: SupportTicketStatus;
  bodyBn: string;
  bodyEn: string;
}

export const ADMIN_REPLY_TEMPLATES: AdminReplyTemplate[] = [
  {
    id: 'reply_investigating',
    labelBn: 'পর্যালোচনা শুরু হয়েছে',
    labelEn: 'Investigating',
    suggestedStatus: 'in_progress',
    bodyBn:
      'ধন্যবাদ। আমরা আপনার অনুরোধটি পেয়েছি এবং আমাদের টিম বিষয়টি পর্যালোচনা করছে। আপডেট পাওয়া মাত্রই এখানে জানিয়ে দেওয়া হবে।',
    bodyEn:
      'Thank you for reaching out. Our team has received your request and is currently investigating it. We will post an update here shortly.',
  },
  {
    id: 'reply_need_info',
    labelBn: 'আরও তথ্য প্রয়োজন',
    labelEn: 'Need Details',
    suggestedStatus: 'waiting',
    bodyBn:
      'সমস্যাটি দ্রুত সমাধানের জন্য অনুগ্রহ করে সংশ্লিষ্ট তারিখ/মাস এবং আপনি কোন পেজে কী করার পর সমস্যাটি পেয়েছেন তা উল্লেখ করে একটি ফলো-আপ টিকেট পাঠান।',
    bodyEn:
      'To help us resolve this quickly, please send a follow-up ticket with the affected month/date and the exact steps that led to the issue.',
  },
  {
    id: 'reply_bug_fixed',
    labelBn: 'বাগ সমাধান হয়েছে',
    labelEn: 'Bug Resolved',
    suggestedStatus: 'resolved',
    bodyBn:
      'আপনার বাগ রিপোর্টের জন্য ধন্যবাদ! সমস্যাটি সমাধান করা হয়েছে। অনুগ্রহ করে অ্যাপটি একবার রিফ্রেশ/রিলোড করে পুনরায় যাচাই করে দেখুন।',
    bodyEn:
      'Thank you for reporting this bug! The issue has been resolved. Please refresh/reload the app and verify that everything works properly.',
  },
  {
    id: 'reply_feedback_noted',
    labelBn: 'পরামর্শ নোট করা হয়েছে',
    labelEn: 'Feedback Noted',
    suggestedStatus: 'resolved',
    bodyBn:
      'আপনার মূল্যবান মতামতের জন্য আন্তরিক ধন্যবাদ! আপনার পরামর্শটি আমাদের পরবর্তী আপডেট প্ল্যানে যুক্ত করার জন্য নোট করা হয়েছে।',
    bodyEn:
      'Thank you for your valuable feedback! We have logged your suggestion for consideration in our upcoming updates.',
  },
  {
    id: 'reply_payroll_guide',
    labelBn: 'বেতন/ওটি নির্দেশনা',
    labelEn: 'Payroll Guidance',
    suggestedStatus: 'resolved',
    bodyBn:
      'অনুগ্রহ করে প্রোফাইল > কাজের নিয়মাবলি সেকশন থেকে আপনার মজুরি গ্রেড, বেসিক বেতন ও টিফিন/নাইট বিল রেট যাচাই করুন। প্রয়োজন হলে পে-স্লিপ পেজ থেকে পুনরায় হিসাব দেখুন।',
    bodyEn:
      'Please verify your wage grade, basic salary, and snack/night bill rates under Profile > Workplace Settings, then re-check your PaySlip summary.',
  },
  {
    id: 'reply_closed',
    labelBn: 'সমাধান ও বন্ধ',
    labelEn: 'Close Ticket',
    suggestedStatus: 'closed',
    bodyBn:
      'অনুরোধটি সম্পন্ন হিসেবে বন্ধ করা হলো। ভবিষ্যতে কোনো সহায়তা প্রয়োজন হলে যেকোনো সময় নতুন টিকেট খুলতে পারেন।',
    bodyEn:
      'This ticket has been marked as closed. Feel free to open a new request anytime you need further assistance.',
  },
];

export function composeTicketMessage(params: {
  body: string;
  affectedPage?: string;
  presetLabel?: string;
  attachDiagnostics?: boolean;
}): string {
  const metaLines: string[] = [];
  if (params.presetLabel?.trim()) {
    metaLines.push(`[Template: ${params.presetLabel.trim()}]`);
  }
  if (params.affectedPage?.trim()) {
    metaLines.push(`[Page: ${params.affectedPage.trim()}]`);
  }
  const sections: string[] = [];
  if (metaLines.length > 0) sections.push(metaLines.join(' '));
  sections.push(params.body.trim());
  if (params.attachDiagnostics) {
    const diag = buildSafeBugDiagnosticNote();
    if (diag) sections.push(diag);
  }
  return sections.filter(Boolean).join('\n\n');
}

export interface ParsedTicketMessage {
  preset: string | null;
  affectedPage: string | null;
  body: string;
  diagnostics: string[];
}

export function parseTicketMessage(raw: string | null | undefined): ParsedTicketMessage {
  if (!raw || typeof raw !== 'string') {
    return { preset: null, affectedPage: null, body: '', diagnostics: [] };
  }

  let working = raw.replace(/\r\n/g, '\n').trim();
  let preset: string | null = null;
  let affectedPage: string | null = null;
  let diagnostics: string[] = [];

  const diagMarker = '--- Device Diagnostic ---';
  const diagIdx = working.indexOf(diagMarker);
  if (diagIdx >= 0) {
    const diagText = working.slice(diagIdx + diagMarker.length).trim();
    diagnostics = diagText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    working = working.slice(0, diagIdx).trim();
  }

  const lines = working.split('\n');
  if (lines[0] && (lines[0].includes('[Template:') || lines[0].includes('[Page:'))) {
    const header = lines[0];
    const presetMatch = header.match(/\[Template:\s*([^\]]+)\]/i);
    const pageMatch = header.match(/\[Page:\s*([^\]]+)\]/i);
    if (presetMatch?.[1]) preset = presetMatch[1].trim();
    if (pageMatch?.[1]) affectedPage = pageMatch[1].trim();
    working = lines.slice(1).join('\n').trim();
  }

  return {
    preset,
    affectedPage,
    body: working,
    diagnostics,
  };
}

export interface SupportMetricsSummary {
  total: number;
  newCount: number;
  activeCount: number;
  resolvedCount: number;
  urgentOpenCount: number;
  repliedCount: number;
}

export function computeSupportMetrics(
  tickets: Array<{ status: SupportTicketStatus; priority: SupportTicketPriority; admin_response?: string }>
): SupportMetricsSummary {
  let newCount = 0;
  let activeCount = 0;
  let resolvedCount = 0;
  let urgentOpenCount = 0;
  let repliedCount = 0;

  for (const tk of tickets) {
    const isDone = tk.status === 'resolved' || tk.status === 'closed';
    if (tk.status === 'new') newCount += 1;
    if (isDone) resolvedCount += 1;
    else activeCount += 1;
    if (!isDone && (tk.priority === 'urgent' || tk.priority === 'high')) {
      urgentOpenCount += 1;
    }
    if (tk.admin_response && tk.admin_response.trim().length > 0) {
      repliedCount += 1;
    }
  }

  return {
    total: tickets.length,
    newCount,
    activeCount,
    resolvedCount,
    urgentOpenCount,
    repliedCount,
  };
}

export function getPriorityRank(priority: SupportTicketPriority): number {
  switch (priority) {
    case 'urgent':
      return 4;
    case 'high':
      return 3;
    case 'normal':
      return 2;
    case 'low':
      return 1;
    default:
      return 0;
  }
}

export function formatTicketAge(
  isoDate: string | null | undefined,
  isBn: boolean,
  nowMs: number = Date.now()
): string {
  if (!isoDate) return '';
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts)) return '';
  const diffMin = Math.max(0, Math.floor((nowMs - ts) / 60_000));
  if (diffMin < 1) return isBn ? 'এইমাত্র' : 'Just now';
  if (diffMin < 60) return isBn ? `${diffMin} মি. আগে` : `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return isBn ? `${diffHr} ঘণ্টা আগে` : `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return isBn ? `${diffDay} দিন আগে` : `${diffDay}d ago`;
  const diffMo = Math.floor(diffDay / 30);
  return isBn ? `${diffMo} মাস আগে` : `${diffMo}mo ago`;
}

export const SUPPORT_COUNTS_UPDATED_EVENT = 'betonhisab:support-counts-updated';
const WORKER_SEEN_STORAGE_PREFIX = 'betonhisab_support_seen_replies_v1:';

export function emitSupportCountsUpdated(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(SUPPORT_COUNTS_UPDATED_EVENT));
  } catch {
    // Ignore environments without CustomEvent support.
  }
}

export function buildTicketSeenSignature(ticket: {
  status: SupportTicketStatus;
  admin_response?: string | null;
  updated_at?: string | null;
}): string {
  const replyLen = (ticket.admin_response ?? '').trim().length;
  return `${ticket.updated_at ?? ''}|${ticket.status}|${replyLen}`;
}

export function getWorkerSeenRepliesMap(userId: string | null | undefined): Record<string, string> {
  if (!userId || typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(`${WORKER_SEEN_STORAGE_PREFIX}${userId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function saveWorkerSeenRepliesMap(
  userId: string | null | undefined,
  nextMap: Record<string, string>
): void {
  if (!userId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${WORKER_SEEN_STORAGE_PREFIX}${userId}`, JSON.stringify(nextMap));
  } catch {
    // Ignore storage quota or private browsing restrictions.
  }
}

export function markTicketReplySeen(
  userId: string | null | undefined,
  ticket: { id: string; status: SupportTicketStatus; admin_response?: string | null; updated_at?: string | null }
): Record<string, string> {
  const current = getWorkerSeenRepliesMap(userId);
  const sig = buildTicketSeenSignature(ticket);
  if (current[ticket.id] === sig) return current;
  const updated = { ...current, [ticket.id]: sig };
  saveWorkerSeenRepliesMap(userId, updated);
  emitSupportCountsUpdated();
  return updated;
}

export function markAllWorkerRepliesSeen(
  userId: string | null | undefined,
  tickets: Array<{
    id: string;
    status: SupportTicketStatus;
    admin_response?: string | null;
    updated_at?: string | null;
  }>
): Record<string, string> {
  const updated = { ...getWorkerSeenRepliesMap(userId) };
  for (const tk of tickets) {
    updated[tk.id] = buildTicketSeenSignature(tk);
  }
  saveWorkerSeenRepliesMap(userId, updated);
  emitSupportCountsUpdated();
  return updated;
}

export interface WorkerUnreadSummary {
  unreadReplies: number;
  unreadUpdates: number;
  totalUnread: number;
  unreadReplyIds: string[];
  unreadUpdateIds: string[];
}

export function computeWorkerUnreadSummary(
  tickets: Array<{
    id: string;
    status: SupportTicketStatus;
    admin_response?: string | null;
    updated_at?: string | null;
  }>,
  seenMap: Record<string, string>
): WorkerUnreadSummary {
  const unreadReplyIds: string[] = [];
  const unreadUpdateIds: string[] = [];

  for (const tk of tickets) {
    const sig = buildTicketSeenSignature(tk);
    if (seenMap[tk.id] === sig) continue;

    const hasReply = Boolean((tk.admin_response ?? '').trim());
    if (hasReply) {
      unreadReplyIds.push(tk.id);
    } else if (tk.status !== 'new' && tk.status !== 'open') {
      unreadUpdateIds.push(tk.id);
    }
  }

  return {
    unreadReplies: unreadReplyIds.length,
    unreadUpdates: unreadUpdateIds.length,
    totalUnread: unreadReplyIds.length + unreadUpdateIds.length,
    unreadReplyIds,
    unreadUpdateIds,
  };
}

export interface AdminSupportCounts {
  allNew: number;
  allOpen: number;
  supportNew: number;
  supportOpen: number;
  feedbackNew: number;
  feedbackOpen: number;
  bugNew: number;
  bugOpen: number;
}

export function computeAdminSupportCounts(
  tickets: Array<{ category: SupportTicketCategory; status: SupportTicketStatus }>
): AdminSupportCounts {
  const counts: AdminSupportCounts = {
    allNew: 0,
    allOpen: 0,
    supportNew: 0,
    supportOpen: 0,
    feedbackNew: 0,
    feedbackOpen: 0,
    bugNew: 0,
    bugOpen: 0,
  };

  for (const tk of tickets) {
    const isDone = tk.status === 'resolved' || tk.status === 'closed';
    if (isDone) continue;
    const isNew = tk.status === 'new';

    counts.allOpen += 1;
    if (isNew) counts.allNew += 1;

    if (tk.category === 'bug_report') {
      counts.bugOpen += 1;
      if (isNew) counts.bugNew += 1;
    } else if (tk.category === 'feedback' || tk.category === 'feature_request') {
      counts.feedbackOpen += 1;
      if (isNew) counts.feedbackNew += 1;
    } else {
      counts.supportOpen += 1;
      if (isNew) counts.supportNew += 1;
    }
  }

  return counts;
}

export interface WorkerSupportKpis {
  total: number;
  newCount: number;
  activeCount: number;
  repliedCount: number;
  resolvedCount: number;
  urgentOpenCount: number;
  resolutionRate: number;
  responseRate: number;
  supportCount: number;
  feedbackCount: number;
  bugCount: number;
  lastUpdatedAt: string | null;
}

export function computeWorkerSupportKpis(
  tickets: Array<{
    category: SupportTicketCategory;
    status: SupportTicketStatus;
    priority: SupportTicketPriority;
    admin_response?: string | null;
    created_at?: string | null;
    updated_at?: string | null;
  }>
): WorkerSupportKpis {
  const base = computeSupportMetrics(
    tickets.map((tk) => ({
      status: tk.status,
      priority: tk.priority,
      admin_response: tk.admin_response ?? '',
    }))
  );

  let supportCount = 0;
  let feedbackCount = 0;
  let bugCount = 0;
  let latestMs = 0;
  let lastUpdatedAt: string | null = null;

  for (const tk of tickets) {
    if (tk.category === 'bug_report') {
      bugCount += 1;
    } else if (tk.category === 'feedback' || tk.category === 'feature_request') {
      feedbackCount += 1;
    } else {
      supportCount += 1;
    }

    const candidateIso = tk.updated_at || tk.created_at || null;
    if (candidateIso) {
      const ts = Date.parse(candidateIso);
      if (Number.isFinite(ts) && ts > latestMs) {
        latestMs = ts;
        lastUpdatedAt = candidateIso;
      }
    }
  }

  const total = base.total;
  const resolutionRate = total > 0 ? Math.round((base.resolvedCount / total) * 100) : 0;
  const responseRate = total > 0 ? Math.round((base.repliedCount / total) * 100) : 0;

  return {
    total,
    newCount: base.newCount,
    activeCount: base.activeCount,
    repliedCount: base.repliedCount,
    resolvedCount: base.resolvedCount,
    urgentOpenCount: base.urgentOpenCount,
    resolutionRate,
    responseRate,
    supportCount,
    feedbackCount,
    bugCount,
    lastUpdatedAt,
  };
}

export type SupportCategoryGroupKey = 'group_support' | 'group_feedback' | 'bug_report';

export function getSupportCategoryGroup(category: SupportTicketCategory): SupportCategoryGroupKey {
  if (category === 'bug_report') return 'bug_report';
  if (category === 'feedback' || category === 'feature_request') return 'group_feedback';
  return 'group_support';
}

export function getSupportTicketDeepLink(ticket: {
  id: string;
  category: SupportTicketCategory;
}): string {
  const group = getSupportCategoryGroup(ticket.category);
  return `/support?tab=my_tickets&category=${encodeURIComponent(group)}&ticket=${encodeURIComponent(ticket.id)}`;
}

export interface WorkerSupportNotificationSource {
  id: string;
  category: SupportTicketCategory;
  subject: string;
  status: SupportTicketStatus;
  admin_response?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface WorkerSupportNotificationItem {
  id: string;
  category: SupportTicketCategory;
  categoryGroup: SupportCategoryGroupKey;
  subject: string;
  status: SupportTicketStatus;
  admin_response: string;
  kind: 'reply' | 'status_update';
  isUnread: boolean;
  previewText: string;
  updatedAt: string;
  href: string;
}

export function buildWorkerSupportNotifications(
  tickets: WorkerSupportNotificationSource[],
  seenMap: Record<string, string>,
  limit: number = 10
): WorkerSupportNotificationItem[] {
  const items: WorkerSupportNotificationItem[] = [];

  for (const tk of tickets) {
    const trimmedReply = (tk.admin_response ?? '').trim();
    const hasReply = trimmedReply.length > 0;
    const isStatusProgress = tk.status !== 'new' && tk.status !== 'open';
    if (!hasReply && !isStatusProgress) continue;

    const sig = buildTicketSeenSignature(tk);
    const isUnread = seenMap[tk.id] !== sig;
    const updatedAt = tk.updated_at || tk.created_at || '';

    items.push({
      id: tk.id,
      category: tk.category,
      categoryGroup: getSupportCategoryGroup(tk.category),
      subject: tk.subject,
      status: tk.status,
      admin_response: tk.admin_response ?? '',
      kind: hasReply ? 'reply' : 'status_update',
      isUnread,
      previewText: hasReply ? trimmedReply.replace(/\s+/g, ' ').slice(0, 140) : '',
      updatedAt,
      href: getSupportTicketDeepLink(tk),
    });
  }

  items.sort((a, b) => {
    if (a.isUnread !== b.isUnread) return a.isUnread ? -1 : 1;
    const aMs = a.updatedAt ? Date.parse(a.updatedAt) : 0;
    const bMs = b.updatedAt ? Date.parse(b.updatedAt) : 0;
    return (Number.isFinite(bMs) ? bMs : 0) - (Number.isFinite(aMs) ? aMs : 0);
  });

  return items.slice(0, Math.max(0, limit));
}

