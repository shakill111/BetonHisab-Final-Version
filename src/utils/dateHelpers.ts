import type { LanguagePref } from '../types/rmg';

const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

const BENGALI_MONTHS = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

const ENGLISH_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const BENGALI_WEEKDAYS_SHORT = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];
const ENGLISH_WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function toBengaliDigits(input: string | number): string {
  return String(input).replace(/\d/g, (digit) => BENGALI_DIGITS[Number(digit)] ?? digit);
}

export function formatNumberLocalized(value: number, lang: LanguagePref, decimals = 0): string {
  const fixed = decimals > 0 ? value.toFixed(decimals) : Math.round(value).toString();
  const [intPart, decPart] = fixed.split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const combined = decPart !== undefined ? `${formattedInt}.${decPart}` : formattedInt;
  return lang === 'bn' ? toBengaliDigits(combined) : combined;
}

export function formatCurrencyBDT(value: number, lang: LanguagePref, decimals = 0): string {
  return `৳${formatNumberLocalized(value, lang, decimals)}`;
}

export function parseIsoDateParts(isoDate: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

export function formatDateLocalized(isoDate: string, lang: LanguagePref): string {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) return isoDate;
  const monthName =
    lang === 'bn' ? BENGALI_MONTHS[parts.month - 1] : ENGLISH_MONTHS[parts.month - 1].slice(0, 3);
  const dayStr = lang === 'bn' ? toBengaliDigits(parts.day) : String(parts.day);
  const yearStr = lang === 'bn' ? toBengaliDigits(parts.year) : String(parts.year);
  return lang === 'bn' ? `${dayStr} ${monthName}, ${yearStr}` : `${dayStr} ${monthName} ${yearStr}`;
}

export function formatMonthYearLocalized(monthYear: string, lang: LanguagePref): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthYear.trim());
  if (!match) return monthYear;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return monthYear;
  const monthName = lang === 'bn' ? BENGALI_MONTHS[month - 1] : ENGLISH_MONTHS[month - 1];
  const yearStr = lang === 'bn' ? toBengaliDigits(year) : String(year);
  return `${monthName} ${yearStr}`;
}

export function getWeekdayShort(isoDate: string, lang: LanguagePref): string {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) return '';
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  const idx = dt.getUTCDay();
  return lang === 'bn' ? BENGALI_WEEKDAYS_SHORT[idx] : ENGLISH_WEEKDAYS_SHORT[idx];
}

export function isFridayIsoDate(isoDate: string): boolean {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) return false;
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  return dt.getUTCDay() === 5;
}

export function countInclusiveDays(startDate: string, endDate: string): number {
  const start = parseIsoDateParts(startDate);
  const end = parseIsoDateParts(endDate);
  if (!start || !end) return 0;
  const msStart = Date.UTC(start.year, start.month - 1, start.day);
  const msEnd = Date.UTC(end.year, end.month - 1, end.day);
  if (msEnd < msStart) return 0;
  return Math.floor((msEnd - msStart) / 86400000) + 1;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthYear(): string {
  return getTodayIsoDate().slice(0, 7);
}

export function getMonthCalendarDays(monthYear: string): string[] {
  const match = /^(\d{4})-(\d{2})$/.exec(monthYear);
  if (!match) return [];
  const year = Number(match[1]);
  const month = Number(match[2]);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const result: string[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    result.push(`${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  return result;
}

export function getTimeOfDayGreetingKey(hour = new Date().getHours()): 'morning' | 'afternoon' | 'evening' {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  return 'evening';
}

export function getRelativeDayLabel(
  isoDate: string,
  lang: LanguagePref,
  todayIso = getTodayIsoDate()
): string {
  if (isoDate === todayIso) {
    return lang === 'bn' ? 'আজ' : 'Today';
  }
  const todayParts = parseIsoDateParts(todayIso);
  const targetParts = parseIsoDateParts(isoDate);
  if (todayParts && targetParts) {
    const msToday = Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day);
    const msTarget = Date.UTC(targetParts.year, targetParts.month - 1, targetParts.day);
    if (msToday - msTarget === 86400000) {
      return lang === 'bn' ? 'গতকাল' : 'Yesterday';
    }
  }
  return formatDateLocalized(isoDate, lang);
}

