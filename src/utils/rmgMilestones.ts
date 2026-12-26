export interface RmgCareerMilestones {
  hasValidJoinDate: boolean;
  joinDateIso: string | null;
  serviceYears: number;
  serviceMonths: number;
  serviceDays: number;
  totalServiceMonths: number;
  // Annual 5% increment (Bangladesh RMG wage board rule)
  incrementRatePercent: number;
  nextIncrementDateIso: string | null;
  daysUntilNextIncrement: number | null;
  estimatedMonthlyRaiseBdt: number | null;
  estimatedNewBasicBdt: number | null;
  // Payday countdown (Bangladesh Labor Act Sec. 123: within 7 working days of next month)
  paydayDayOfMonth: number;
  nextPaydayDateIso: string | null;
  daysUntilPayday: number | null;
  isPaydaySoon: boolean;
  // Gratuity readiness (Bangladesh Labor Act Sec. 2(10): 30 days/yr after 5 yrs, 45 days/yr after 10 yrs)
  gratuity5yrProgressPercent: number;
  gratuity10yrProgressPercent: number;
  gratuityEligibleTier: 'none' | '5_year' | '10_year';
  estimatedGratuityBdt: number;
  // Festival/Eid bonus readiness (common RMG practice: 6+ mo = 50% of basic, 12+ mo = 100% of basic)
  eidBonusTier: 'probation' | 'partial' | 'full';
  eidBonusPercentOfBasic: number;
  estimatedEidBonusBdt: number;
}

function parseLocalDate(iso: string | null | undefined): Date | null {
  if (!iso || typeof iso !== 'string') return null;
  const trimmed = iso.trim().slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (y < 1970 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
}

function formatLocalIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function diffDays(from: Date, to: Date): number {
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / 86_400_000);
}

export function calculateRmgCareerMilestones(input: {
  joinDate?: string | null;
  basicWage?: number | null;
  paydayDayOfMonth?: number | null;
  incrementRatePercent?: number;
  referenceDate?: Date;
}): RmgCareerMilestones {
  const today = input.referenceDate
    ? new Date(
        input.referenceDate.getFullYear(),
        input.referenceDate.getMonth(),
        input.referenceDate.getDate()
      )
    : (() => {
        const now = new Date();
        return new Date(now.getFullYear(), now.getMonth(), now.getDate());
      })();

  const paydayDay = Math.min(28, Math.max(1, Math.round(input.paydayDayOfMonth || 7)));
  const incrementRatePercent =
    typeof input.incrementRatePercent === 'number' && input.incrementRatePercent > 0
      ? input.incrementRatePercent
      : 5;

  // Next payday countdown (independent of join date)
  let nextPayday = new Date(today.getFullYear(), today.getMonth(), paydayDay);
  if (nextPayday.getTime() < today.getTime()) {
    nextPayday = new Date(today.getFullYear(), today.getMonth() + 1, paydayDay);
  }
  const daysUntilPayday = diffDays(today, nextPayday);

  const joinDt = parseLocalDate(input.joinDate);
  const basicWage = Math.max(0, Number(input.basicWage) || 0);

  if (!joinDt || joinDt.getTime() > today.getTime()) {
    return {
      hasValidJoinDate: false,
      joinDateIso: null,
      serviceYears: 0,
      serviceMonths: 0,
      serviceDays: 0,
      totalServiceMonths: 0,
      incrementRatePercent,
      nextIncrementDateIso: null,
      daysUntilNextIncrement: null,
      estimatedMonthlyRaiseBdt: null,
      estimatedNewBasicBdt: null,
      paydayDayOfMonth: paydayDay,
      nextPaydayDateIso: formatLocalIso(nextPayday),
      daysUntilPayday,
      isPaydaySoon: daysUntilPayday <= 5,
      gratuity5yrProgressPercent: 0,
      gratuity10yrProgressPercent: 0,
      gratuityEligibleTier: 'none',
      estimatedGratuityBdt: 0,
      eidBonusTier: 'probation',
      eidBonusPercentOfBasic: 0,
      estimatedEidBonusBdt: 0,
    };
  }

  let years = today.getFullYear() - joinDt.getFullYear();
  let months = today.getMonth() - joinDt.getMonth();
  let days = today.getDate() - joinDt.getDate();

  if (days < 0) {
    months -= 1;
    const prevMonthLastDay = new Date(today.getFullYear(), today.getMonth(), 0).getDate();
    days += prevMonthLastDay;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  const totalServiceMonths = Math.max(0, years * 12 + months);

  // Next anniversary (annual increment) date
  let nextAnniv = new Date(today.getFullYear(), joinDt.getMonth(), joinDt.getDate());
  // Handle Feb 29 joining dates cleanly
  if (joinDt.getMonth() === 1 && joinDt.getDate() === 29 && nextAnniv.getMonth() !== 1) {
    nextAnniv = new Date(today.getFullYear(), 1, 28);
  }
  if (nextAnniv.getTime() <= today.getTime()) {
    const ny = today.getFullYear() + 1;
    nextAnniv = new Date(ny, joinDt.getMonth(), joinDt.getDate());
    if (joinDt.getMonth() === 1 && joinDt.getDate() === 29 && nextAnniv.getMonth() !== 1) {
      nextAnniv = new Date(ny, 1, 28);
    }
  }
  const daysUntilNextIncrement = diffDays(today, nextAnniv);

  const estimatedMonthlyRaiseBdt =
    basicWage > 0 ? Math.round((basicWage * incrementRatePercent) / 100) : null;
  const estimatedNewBasicBdt =
    basicWage > 0 && estimatedMonthlyRaiseBdt !== null
      ? Math.round(basicWage + estimatedMonthlyRaiseBdt)
      : null;

  // Gratuity estimation:
  // Completed years (round up if >= 6 months remainder, per Sec. 2(10) convention after minimum 5 completed yrs)
  const gratuity5yrProgressPercent = Math.min(100, Math.round((totalServiceMonths / 60) * 100));
  const gratuity10yrProgressPercent = Math.min(100, Math.round((totalServiceMonths / 120) * 100));
  const gratuityEligibleTier: RmgCareerMilestones['gratuityEligibleTier'] =
    years >= 10 ? '10_year' : years >= 5 ? '5_year' : 'none';

  const completedYearsForGratuity = years + (months >= 6 ? 1 : 0);
  const dailyBasic = basicWage / 30;
  let estimatedGratuityBdt = 0;
  if (basicWage > 0 && years >= 10) {
    estimatedGratuityBdt = Math.round(dailyBasic * 45 * completedYearsForGratuity);
  } else if (basicWage > 0 && years >= 5) {
    estimatedGratuityBdt = Math.round(dailyBasic * 30 * completedYearsForGratuity);
  }

  // Eid bonus readiness (industry benchmark: <6m = probation/0%, 6-11m = 50% basic, 12m+ = 100% basic)
  const eidBonusTier: RmgCareerMilestones['eidBonusTier'] =
    totalServiceMonths >= 12 ? 'full' : totalServiceMonths >= 6 ? 'partial' : 'probation';
  const eidBonusPercentOfBasic =
    eidBonusTier === 'full' ? 100 : eidBonusTier === 'partial' ? 50 : 0;
  const estimatedEidBonusBdt =
    basicWage > 0 ? Math.round((basicWage * eidBonusPercentOfBasic) / 100) : 0;

  return {
    hasValidJoinDate: true,
    joinDateIso: formatLocalIso(joinDt),
    serviceYears: Math.max(0, years),
    serviceMonths: Math.max(0, months),
    serviceDays: Math.max(0, days),
    totalServiceMonths,
    incrementRatePercent,
    nextIncrementDateIso: formatLocalIso(nextAnniv),
    daysUntilNextIncrement,
    estimatedMonthlyRaiseBdt,
    estimatedNewBasicBdt,
    paydayDayOfMonth: paydayDay,
    nextPaydayDateIso: formatLocalIso(nextPayday),
    daysUntilPayday,
    isPaydaySoon: daysUntilPayday <= 5,
    gratuity5yrProgressPercent,
    gratuity10yrProgressPercent,
    gratuityEligibleTier,
    estimatedGratuityBdt,
    eidBonusTier,
    eidBonusPercentOfBasic,
    estimatedEidBonusBdt,
  };
}
