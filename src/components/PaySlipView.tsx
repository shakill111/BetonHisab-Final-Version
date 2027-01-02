import React, { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  Check,
  Download,
  FileCheck2,
  ImageDown,
  Loader2,
  Lock,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BETONHISAB_ICON_SRC } from './BrandLogo';
import {
  FilledCheckBadge,
  hasFilledValue,
  NO_SPINNER_INPUT_CLASS,
} from './FilledCheckBadge';
import { InfoHintButton } from './InfoHintButton';
import type { LanguagePref } from '../types/rmg';
import {
  formatCurrencyBDT,
  formatDateLocalized,
  formatMonthYearLocalized,
  formatNumberLocalized,
} from '../utils/dateHelpers';
import {
  buildPaySlipQrSvgData,
  buildPaySlipRefId,
  checkPaySlipReconciliation,
  formatBdtAmountInWordsEn,
  formatCompactNumber,
  formatQtyRateFormula,
  formatSlipCurrencyBDT,
  generatePaySlipQrDataUrl,
  resolveEffectiveUnitRate,
  resolvePaySlipShareAppUrl,
} from '../utils/paySlipHelpers';

export interface PaySlipDisplayData {
  monthYear: string;
  monthNumber: number;
  yearNumber: number;
  companyName: string;
  branchName: string;
  workerName: string;
  workerId: string;
  gradeName: string;
  joinDate: string;
  baseSalary: number;
  basicWage?: number;
  houseRent?: number;
  medical?: number;
  conveyance?: number;
  food?: number;
  dearnessAllowance?: number;
  adhocInterimAllowance?: number;
  dailyBasicRate?: number;
  otHours: number;
  hourlyOtRate?: number;
  otAmount: number;
  hasMixedOtRates?: boolean;
  snackBillCount?: number;
  snackRate?: number;
  snackAllowance?: number;
  hasMixedSnackRates?: boolean;
  nightBillCount?: number;
  nightRate?: number;
  nightAllowance?: number;
  hasMixedNightRates?: boolean;
  allowances: number;
  isLegacyCombinedAllowances?: boolean;
  holidayDutyBonus?: number;
  unadjustedHolidayDutyDays?: number;
  festivalCompensationConfirmed?: number;
  attendanceBonus: number;
  attendanceBonusMinPresentDays?: number;
  attendanceBonusEligible?: boolean;
  targetBonus: number;
  festivalBonus: number;
  advanceDeduction: number;
  otherDeduction: number;
  absenceDeduction?: number;
  unpaidLeaveDeduction?: number;
  unpaidLeaveDays?: number;
  paidLeaveDays?: number;
  totalDeductions: number;
  grossEarnings: number;
  netPay: number;
  isLocked: boolean;
  isCurrentMonth: boolean;
  calendarDaysInMonth?: number;
  presentDays: number;
  normalPresentDays?: number;
  generalDutyDays?: number;
  fridayDutyDays?: number;
  holidayDutyDays?: number;
  absentDays: number;
  generatedAt?: string;
  slipRefId?: string;
}

interface PaySlipViewProps {
  data: PaySlipDisplayData;
  language: LanguagePref;
  targetBonusInput: string;
  advanceInput: string;
  otherDeductionInput: string;
  includeFestivalBonus: boolean;
  festivalBonusPreview: number;
  onTargetBonusChange: (val: string) => void;
  onAdvanceChange: (val: string) => void;
  onOtherDeductionChange: (val: string) => void;
  onIncludeFestivalChange: (checked: boolean) => void;
  onGenerateAndLock: () => Promise<void>;
  onBack?: () => void;
}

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

const SHEET_COLORS = {
  paper: '#FFFFFF',
  ink: '#0C0E12',
  inkSoft: '#2E3642',
  muted: '#5D6675',
  subtle: '#7D8796',
  border: '#DCE1E8',
  borderStrong: '#C5CDD8',
  surface: '#F6F8FA',
  surfaceAlt: '#EEF2F6',
  lime: '#75E900',
  limeBright: '#A6F72E',
  limeSoft: '#F2FDE2',
  limeBorder: '#9AE635',
  limeText: '#2A6200',
  amberSoft: '#FFF7ED',
  amberBorder: '#FDBA74',
  amberText: '#9A3412',
  danger: '#B91C1C',
  dangerSoft: '#FEF2F2',
  dangerBorder: '#FECACA',
  graphite: '#0C0E12',
  graphiteCard: '#14181F',
  graphiteBorder: '#262C36',
  white: '#FFFFFF',
};

const SHEET_FONT = '"Plus Jakarta Sans", "Hind Siliguri", Arial, sans-serif';

interface LineItemRow {
  key: string;
  label: string;
  formula: string;
  amount: number;
  dotColor: string;
  muted?: boolean;
  sublabel?: string;
}

export const PaySlipView: React.FC<PaySlipViewProps> = ({
  data,
  language,
  targetBonusInput,
  advanceInput,
  otherDeductionInput,
  includeFestivalBonus,
  festivalBonusPreview,
  onTargetBonusChange,
  onAdvanceChange,
  onOtherDeductionChange,
  onIncludeFestivalChange,
  onGenerateAndLock,
  onBack,
}) => {
  const { t } = useTranslation();
  const slipPaperRef = useRef<HTMLDivElement>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadingJpg, setDownloadingJpg] = useState(false);
  const [savingSlip, setSavingSlip] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [logoLoadFailed, setLogoLoadFailed] = useState(false);

  const monthLabelLocalized = formatMonthYearLocalized(data.monthYear, language);
  const englishMonthName =
    ENGLISH_MONTHS[Math.max(0, Math.min(11, data.monthNumber - 1))];
  const pdfFileName = `Payslip_${englishMonthName}_${data.yearNumber}.pdf`;
  const jpgFileName = `Payslip_${englishMonthName}_${data.yearNumber}.jpg`;

  const shareUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return resolvePaySlipShareAppUrl(origin);
  }, []);

  const qrSvgData = useMemo(() => buildPaySlipQrSvgData(shareUrl), [shareUrl]);

  useEffect(() => {
    let active = true;
    generatePaySlipQrDataUrl(shareUrl)
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [shareUrl]);

  const slipRefId = useMemo(
    () =>
      data.slipRefId ||
      buildPaySlipRefId(data.monthYear, data.workerId, data.isLocked),
    [data.slipRefId, data.monthYear, data.workerId, data.isLocked]
  );

  const issueDateIso = (data.generatedAt ?? new Date().toISOString()).slice(0, 10);
  const fmt = (val: number) => formatSlipCurrencyBDT(val, language);
  const fmtNum = (val: number) => formatNumberLocalized(val, language);
  const fmtCompact = (val: number, maxDecimals = 2) =>
    formatCompactNumber(val, maxDecimals, language);

  const capturePaySlipCanvas = async (): Promise<HTMLCanvasElement> => {
    const node = slipPaperRef.current;
    if (!node) {
      throw new Error('Pay slip sheet node not mounted');
    }

    if (typeof document !== 'undefined' && 'fonts' in document) {
      await document.fonts.ready;
    }

    const { default: html2canvas } = await import('html2canvas');

    const isIOS =
      typeof window !== 'undefined' &&
      /iphone|ipad|ipod/.test(window.navigator.userAgent.toLowerCase());
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 2 : 2;
    // iOS Safari aborts canvases above ~16.7MP; keep scale safe on iOS & crisp elsewhere
    const retinaScale = isIOS
      ? Math.min(2, Math.max(1.5, dpr))
      : Math.min(2.5, Math.max(2, dpr));

    return html2canvas(node, {
      scale: retinaScale,
      width: 720,
      windowWidth: 760,
      windowHeight: Math.max(node.scrollHeight + 48, 1020),
      scrollX: 0,
      scrollY: 0,
      backgroundColor: '#FFFFFF',
      useCORS: true,
      allowTaint: false,
      foreignObjectRendering: false,
      logging: false,
      onclone: (clonedDoc) => {
        clonedDoc
          .querySelectorAll('style, link[rel="stylesheet"]')
          .forEach((el) => el.remove());
        const safeStyle = clonedDoc.createElement('style');
        safeStyle.textContent =
          '*, *::before, *::after { box-sizing: border-box; } body { margin: 0; background: #ffffff; color: #0C0E12; font-family: "Plus Jakarta Sans", "Hind Siliguri", Arial, sans-serif; -webkit-text-size-adjust: 100%; }';
        clonedDoc.head.appendChild(safeStyle);

        const clonedSheet = clonedDoc.getElementById('payslip-printable-sheet');
        if (clonedSheet) {
          clonedSheet.style.width = '720px';
          clonedSheet.style.maxWidth = '720px';
          clonedSheet.style.minWidth = '720px';
          clonedSheet.style.margin = '0 auto';
          clonedSheet.style.borderRadius = '0px';
          clonedSheet.style.border = '1px solid #DCE1E8';
          clonedSheet.style.boxShadow = 'none';
          clonedSheet.style.backgroundColor = '#FFFFFF';
        }
      },
    });
  };

  const handleDownloadJpg = async () => {
    if (!slipPaperRef.current || downloadingJpg || downloadingPdf) return;
    setDownloadingJpg(true);
    try {
      const canvas = await capturePaySlipCanvas();
      const jpgDataUrl = canvas.toDataURL('image/jpeg', 0.94);
      const link = document.createElement('a');
      link.href = jpgDataUrl;
      link.download = jpgFileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast.success(t('salary.jpgDownloadedToast', { filename: jpgFileName }));
    } catch {
      toast.error(t('salary.jpgErrorToast'));
    } finally {
      setDownloadingJpg(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!slipPaperRef.current || downloadingPdf || downloadingJpg) return;
    setDownloadingPdf(true);
    try {
      const [canvas, { jsPDF }] = await Promise.all([
        capturePaySlipCanvas(),
        import('jspdf'),
      ]);

      const imgData = canvas.toDataURL('image/jpeg', 0.94);
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 10;
      const printableWidth = pageWidth - margin * 2;
      const renderedHeight = (canvas.height * printableWidth) / canvas.width;
      const finalHeight = Math.min(renderedHeight, pageHeight - margin * 2);
      const finalWidth =
        renderedHeight > pageHeight - margin * 2
          ? (canvas.width * finalHeight) / canvas.height
          : printableWidth;
      const xOffset = (pageWidth - finalWidth) / 2;

      pdf.addImage(imgData, 'JPEG', xOffset, margin, finalWidth, finalHeight);
      pdf.save(pdfFileName);
      toast.success(t('salary.pdfDownloadedToast', { filename: pdfFileName }));
    } catch {
      toast.error(t('salary.pdfErrorToast'));
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleLockClick = async () => {
    if (savingSlip) return;
    setSavingSlip(true);
    try {
      await onGenerateAndLock();
      toast.success(t('salary.savedSuccess'));
    } catch (err) {
      const msg =
        err instanceof Error && err.message.trim()
          ? err.message
          : t('common.networkError');
      toast.error(msg);
    } finally {
      setSavingSlip(false);
    }
  };

  // --- Wage Structure (live / detailed slips only) ---
  const wageStructureItems = useMemo(() => {
    if (data.isLegacyCombinedAllowances || data.basicWage === undefined) {
      return [];
    }
    const items: Array<{ key: string; label: string; amount: number }> = [
      { key: 'basic', label: t('salary.basicWage'), amount: data.basicWage },
      {
        key: 'house_rent',
        label: t('salary.houseRent'),
        amount: data.houseRent ?? 0,
      },
      { key: 'medical', label: t('salary.medical'), amount: data.medical ?? 0 },
      {
        key: 'conveyance',
        label: t('salary.conveyance'),
        amount: data.conveyance ?? 0,
      },
      { key: 'food', label: t('salary.food'), amount: data.food ?? 0 },
    ];
    if ((data.dearnessAllowance ?? 0) > 0) {
      items.push({
        key: 'da',
        label: t('salary.dearnessAllowance'),
        amount: data.dearnessAllowance ?? 0,
      });
    }
    if ((data.adhocInterimAllowance ?? 0) > 0) {
      items.push({
        key: 'adhoc',
        label: t('salary.adhocInterimAllowance'),
        amount: data.adhocInterimAllowance ?? 0,
      });
    }
    return items;
  }, [data, t]);

  // --- Effective Rates (exact Dashboard parity) ---
  const otRateCheck = useMemo(
    () =>
      resolveEffectiveUnitRate({
        quantity: data.otHours,
        amount: data.otAmount,
        fallbackRate: data.hourlyOtRate,
        hasMixedRates: data.hasMixedOtRates,
        tolerance: 0.15,
      }),
    [data.otHours, data.otAmount, data.hourlyOtRate, data.hasMixedOtRates]
  );

  const snackCount = data.snackBillCount ?? 0;
  const snackPay = data.snackAllowance ?? 0;
  const snackRateCheck = useMemo(
    () =>
      resolveEffectiveUnitRate({
        quantity: snackCount,
        amount: snackPay,
        fallbackRate: data.snackRate,
        hasMixedRates: data.hasMixedSnackRates,
        tolerance: 0.05,
      }),
    [snackCount, snackPay, data.snackRate, data.hasMixedSnackRates]
  );

  const nightCount = data.nightBillCount ?? 0;
  const nightPay = data.nightAllowance ?? 0;
  const nightRateCheck = useMemo(
    () =>
      resolveEffectiveUnitRate({
        quantity: nightCount,
        amount: nightPay,
        fallbackRate: data.nightRate,
        hasMixedRates: data.hasMixedNightRates,
        tolerance: 0.05,
      }),
    [nightCount, nightPay, data.nightRate, data.hasMixedNightRates]
  );

  // --- Itemized Earnings Rows ---
  const earningsRows = useMemo<LineItemRow[]>(() => {
    const hrsUnit = t('salary.hrsUnit');
    const daysUnit = t('salary.daysUnit');
    const mixedLabel = t('salary.mixedRatesLabel');
    const storedLabel = t('salary.storedRecordLabel');
    const rows: LineItemRow[] = [];

    // 1. Base Salary
    rows.push({
      key: 'base',
      label: t('salary.baseSalaryRow'),
      formula:
        data.calendarDaysInMonth !== undefined
          ? `${fmtNum(data.calendarDaysInMonth)} ${daysUnit}`
          : storedLabel,
      amount: data.baseSalary,
      dotColor: '#0C0E12',
    });

    // 2. Overtime (OT) — always separate with exact qty × rate formula
    let otFormula = '—';
    if (data.isLegacyCombinedAllowances) {
      otFormula =
        data.otHours > 0
          ? formatQtyRateFormula({
              quantity: data.otHours,
              rate: otRateCheck.rateMatches ? otRateCheck.effectiveRate : null,
              amount: data.otAmount,
              language,
              unitLabel: hrsUnit,
              rateMatches: otRateCheck.rateMatches,
              maxQtyDecimals: 1,
              maxRateDecimals: 2,
              mixedLabel: storedLabel,
            })
          : `0 ${hrsUnit}`;
    } else if (data.otHours > 0) {
      otFormula = formatQtyRateFormula({
        quantity: data.otHours,
        rate: otRateCheck.effectiveRate,
        amount: data.otAmount,
        language,
        unitLabel: hrsUnit,
        rateMatches: otRateCheck.rateMatches,
        maxQtyDecimals: 1,
        maxRateDecimals: 2,
        mixedLabel,
      });
    } else {
      const rateFallback = data.hourlyOtRate ?? null;
      otFormula =
        rateFallback !== null
          ? `0 ${hrsUnit} × ৳${fmtCompact(rateFallback, 2)}`
          : `0 ${hrsUnit}`;
    }
    rows.push({
      key: 'ot',
      label: t('salary.otAmountRow'),
      formula: otFormula,
      amount: data.otAmount,
      dotColor: '#65D000',
    });

    // 3. Snack & Night Bills — strictly separated for live/detailed slips; truthful combined row for legacy locked slips
    if (data.isLegacyCombinedAllowances) {
      if (data.allowances > 0) {
        rows.push({
          key: 'legacy_allowances',
          label: t('salary.legacyCombinedAllowancesRow'),
          sublabel: t('salary.legacyCombinedAllowancesNote'),
          formula: storedLabel,
          amount: data.allowances,
          dotColor: '#64748B',
        });
      }
    } else {
      // Snack / Tiffin Bill
      const snackFormula =
        snackCount > 0
          ? formatQtyRateFormula({
              quantity: snackCount,
              rate: snackRateCheck.effectiveRate,
              amount: snackPay,
              language,
              rateMatches: snackRateCheck.rateMatches,
              includeEqualsTotal: false,
              maxQtyDecimals: 0,
              maxRateDecimals: 2,
              mixedLabel,
            })
          : data.snackRate !== undefined
            ? `${fmtNum(0)} × ৳${fmtCompact(data.snackRate, 2)}`
            : `${fmtNum(0)}`;
      rows.push({
        key: 'snack',
        label: t('salary.snackBillRow'),
        formula: snackFormula,
        amount: snackPay,
        dotColor: '#0EA5E9',
        muted: snackCount === 0 && snackPay === 0,
      });

      // Night Bill
      const nightFormula =
        nightCount > 0
          ? formatQtyRateFormula({
              quantity: nightCount,
              rate: nightRateCheck.effectiveRate,
              amount: nightPay,
              language,
              rateMatches: nightRateCheck.rateMatches,
              includeEqualsTotal: false,
              maxQtyDecimals: 0,
              maxRateDecimals: 2,
              mixedLabel,
            })
          : data.nightRate !== undefined
            ? `${fmtNum(0)} × ৳${fmtCompact(data.nightRate, 2)}`
            : `${fmtNum(0)}`;
      rows.push({
        key: 'night',
        label: t('salary.nightBillRow'),
        formula: nightFormula,
        amount: nightPay,
        dotColor: '#EA580C',
        muted: nightCount === 0 && nightPay === 0,
      });

      // Friday / Holiday Duty Bonus (separate row when > 0)
      if ((data.holidayDutyBonus ?? 0) > 0) {
        const hDays = data.unadjustedHolidayDutyDays ?? 0;
        const hFormula =
          hDays > 0 && data.dailyBasicRate
            ? formatQtyRateFormula({
                quantity: hDays,
                rate: data.dailyBasicRate,
                amount: data.holidayDutyBonus ?? 0,
                language,
                unitLabel: daysUnit,
                rateMatches: true,
                maxQtyDecimals: 0,
                maxRateDecimals: 2,
              })
            : hDays > 0
              ? `${fmtNum(hDays)} ${daysUnit}`
              : '—';
        rows.push({
          key: 'holiday_duty',
          label: t('salary.holidayDutyBonusRow'),
          formula: hFormula,
          amount: data.holidayDutyBonus ?? 0,
          dotColor: '#7C3AED',
        });
      }

      // Confirmed Festival Holiday Statutory Compensation (separate row when > 0)
      if ((data.festivalCompensationConfirmed ?? 0) > 0) {
        rows.push({
          key: 'festival_comp',
          label: t('salary.festivalCompRow'),
          formula: t('salary.storedRecordLabel'),
          amount: data.festivalCompensationConfirmed ?? 0,
          dotColor: '#9333EA',
        });
      }
    }

    // 4. Attendance Bonus
    const minPresent = data.attendanceBonusMinPresentDays ?? 26;
    const attBonusNote =
      data.isLegacyCombinedAllowances
        ? storedLabel
        : data.attendanceBonusEligible
          ? t('salary.bonusEligibleNote', { min: fmtNum(minPresent) })
          : t('salary.bonusNotEligibleNote', { min: fmtNum(minPresent) });
    rows.push({
      key: 'attendance_bonus',
      label: t('salary.attendanceBonusShort'),
      formula: attBonusNote,
      amount: data.attendanceBonus,
      dotColor: '#16A34A',
      muted: data.attendanceBonus === 0,
    });

    // 5. Target Bonus (show when > 0)
    if (data.targetBonus > 0) {
      rows.push({
        key: 'target_bonus',
        label: t('salary.targetBonusShort'),
        formula: '—',
        amount: data.targetBonus,
        dotColor: '#16A34A',
      });
    }

    // 6. Festival / Eid Bonus (show when > 0)
    if (data.festivalBonus > 0) {
      rows.push({
        key: 'festival_bonus',
        label: t('salary.festivalBonusShort'),
        formula: '—',
        amount: data.festivalBonus,
        dotColor: '#16A34A',
      });
    }

    return rows;
  }, [
    data,
    language,
    nightCount,
    nightPay,
    nightRateCheck,
    otRateCheck,
    snackCount,
    snackPay,
    snackRateCheck,
    t,
  ]);

  // --- Itemized Deductions Rows ---
  const deductionsRows = useMemo<LineItemRow[]>(() => {
    const daysUnit = t('salary.daysUnit');
    const rows: LineItemRow[] = [
      {
        key: 'advance',
        label: t('salary.advanceTakenRow'),
        formula: '—',
        amount: data.advanceDeduction,
        dotColor: '#DC2626',
        muted: data.advanceDeduction === 0,
      },
      {
        key: 'other',
        label: t('salary.otherDeductionsRow'),
        formula: '—',
        amount: data.otherDeduction,
        dotColor: '#DC2626',
        muted: data.otherDeduction === 0,
      },
    ];

    if ((data.absenceDeduction ?? 0) > 0) {
      const absFormula =
        data.dailyBasicRate && data.absentDays > 0
          ? formatQtyRateFormula({
              quantity: data.absentDays,
              rate: data.dailyBasicRate,
              amount: data.absenceDeduction ?? 0,
              language,
              unitLabel: daysUnit,
              rateMatches: true,
              maxQtyDecimals: 0,
              maxRateDecimals: 2,
            })
          : `${fmtNum(data.absentDays)} ${daysUnit}`;
      rows.push({
        key: 'absence',
        label: t('salary.absenceDeduction'),
        formula: absFormula,
        amount: data.absenceDeduction ?? 0,
        dotColor: '#B91C1C',
      });
    }

    if ((data.unpaidLeaveDeduction ?? 0) > 0) {
      const lwpDays = data.unpaidLeaveDays ?? 0;
      const lwpFormula =
        data.dailyBasicRate && lwpDays > 0
          ? formatQtyRateFormula({
              quantity: lwpDays,
              rate: data.dailyBasicRate,
              amount: data.unpaidLeaveDeduction ?? 0,
              language,
              unitLabel: daysUnit,
              rateMatches: true,
              maxQtyDecimals: 1,
              maxRateDecimals: 2,
            })
          : `${fmtCompact(lwpDays, 1)} ${daysUnit}`;
      rows.push({
        key: 'lwp',
        label: t('salary.unpaidLeaveDeduction'),
        formula: lwpFormula,
        amount: data.unpaidLeaveDeduction ?? 0,
        dotColor: '#B91C1C',
      });
    }

    return rows;
  }, [data, language, t]);

  const reconciliation = useMemo(
    () =>
      checkPaySlipReconciliation({
        grossEarnings: data.grossEarnings,
        totalDeductions: data.totalDeductions,
        netPay: data.netPay,
      }),
    [data.grossEarnings, data.totalDeductions, data.netPay]
  );

  const amountInWords = useMemo(
    () => formatBdtAmountInWordsEn(data.netPay),
    [data.netPay]
  );

  const attendanceCards = useMemo(() => {
    const items: Array<{ key: string; label: string; value: string; accent?: string }> = [];
    if (data.calendarDaysInMonth !== undefined) {
      items.push({
        key: 'cal',
        label: t('salary.calendarDaysLabel'),
        value: fmtNum(data.calendarDaysInMonth),
      });
    }
    items.push({
      key: 'present',
      label: t('salary.presentDaysLabel'),
      value: fmtNum(data.presentDays),
      accent: '#15803D',
    });
    if (data.generalDutyDays !== undefined && data.generalDutyDays > 0) {
      items.push({
        key: 'gen',
        label: t('salary.generalDutyLabel'),
        value: fmtNum(data.generalDutyDays),
      });
    }
    const friHol = (data.fridayDutyDays ?? 0) + (data.holidayDutyDays ?? 0);
    if (friHol > 0 || data.fridayDutyDays !== undefined) {
      items.push({
        key: 'fri_hol',
        label: t('salary.fridayHolidayDutyLabel'),
        value: fmtNum(friHol),
      });
    }
    items.push({
      key: 'absent',
      label: t('salary.absentDaysLabel'),
      value: fmtNum(data.absentDays),
      accent: data.absentDays > 0 ? '#B91C1C' : undefined,
    });
    if (data.paidLeaveDays !== undefined) {
      items.push({
        key: 'paid_leave',
        label: t('salary.paidLeaveLabel'),
        value: fmtCompact(data.paidLeaveDays, 1),
      });
    }
    if ((data.unpaidLeaveDays ?? 0) > 0 || data.unpaidLeaveDays !== undefined) {
      items.push({
        key: 'lwp',
        label: t('salary.unpaidLeaveLabel'),
        value: fmtCompact(data.unpaidLeaveDays ?? 0, 1),
        accent: (data.unpaidLeaveDays ?? 0) > 0 ? '#B91C1C' : undefined,
      });
    }
    items.push({
      key: 'ot_hrs',
      label: t('salary.totalOtHoursLabel'),
      value: `${fmtCompact(data.otHours, 1)}`,
      accent: '#3F8200',
    });
    return items;
  }, [data, t]);

  const busyExport = downloadingJpg || downloadingPdf;

  return (
    <div className="space-y-4">
      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="btn-compact glossy-btn px-3 py-2 text-[var(--text-primary)] inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>{t('salary.backToMonths')}</span>
            </button>
          )}
          <InfoHintButton
            title={t('salary.pdfInfoTitle')}
            body={t('salary.pdfInfoBody')}
            ariaLabel={t('salary.pdfInfoTitle')}
          />
        </div>

        <div className="w-full sm:w-auto grid grid-cols-2 sm:flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadJpg}
            disabled={busyExport}
            className="btn-compact liquid-neon-btn px-3 py-2 inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            {downloadingJpg ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <ImageDown className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">
              {downloadingJpg
                ? t('salary.generatingJpgBtn')
                : t('salary.downloadJpgBtn')}
            </span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={busyExport}
            className="btn-compact glossy-btn px-3 py-2 text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            {downloadingPdf ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">
              {downloadingPdf
                ? t('salary.generatingPdfBtn')
                : t('salary.downloadPdfBtn')}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile swipe hint */}
      <p className="sm:hidden text-[11px] font-medium text-[var(--text-muted)] text-center px-2">
        {t('salary.scrollHintMobile')}
      </p>

      {/* Scrollable Preview Wrapper (captures clean 720px print-ready sheet on JPG/PDF export) */}
      <div className="overflow-x-auto pb-2 -mx-1 px-1">
        <div
          id="payslip-printable-sheet"
          ref={slipPaperRef}
          style={{
            minWidth: '640px',
            maxWidth: '720px',
            width: '100%',
            margin: '0 auto',
            backgroundColor: SHEET_COLORS.paper,
            color: SHEET_COLORS.ink,
            fontFamily: SHEET_FONT,
            borderRadius: '14px',
            border: `1px solid ${SHEET_COLORS.borderStrong}`,
            overflow: 'hidden',
            boxShadow: '0 10px 30px rgba(12, 14, 18, 0.14)',
          }}
        >
          {/* Top Surgical Brand Accent Bar */}
          <div
            style={{
              height: '5px',
              background:
                'linear-gradient(90deg, #0C0E12 0%, #0C0E12 52%, #75E900 52%, #A6F72E 100%)',
            }}
          />

          {/* Executive Document Header */}
          <div
            style={{
              backgroundColor: SHEET_COLORS.graphite,
              color: SHEET_COLORS.white,
              padding: '20px 24px 18px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              gap: '16px',
            }}
          >
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  fontSize: '19px',
                  fontWeight: 800,
                  letterSpacing: '-0.02em',
                  lineHeight: 1.2,
                  color: SHEET_COLORS.white,
                }}
              >
                {data.companyName || 'Workplace'}
              </div>
              {data.branchName && (
                <div
                  style={{
                    fontSize: '12px',
                    fontWeight: 500,
                    color: '#A5B0C0',
                    marginTop: '3px',
                  }}
                >
                  {data.branchName}
                </div>
              )}
              <div
                style={{
                  marginTop: '10px',
                  fontSize: '11px',
                  fontWeight: 600,
                  color: '#CBD5E1',
                  letterSpacing: '0.02em',
                }}
              >
                {t('salary.slipDocSubtitle')}
              </div>
            </div>

            <div style={{ textAlign: 'right', flexShrink: 0 }}>
              <div
                style={{
                  fontSize: '10px',
                  fontWeight: 800,
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                  color: '#B8FF35',
                }}
              >
                {language === 'bn' ? 'পে-স্লিপ · PAY SLIP' : 'PAY SLIP'}
              </div>
              <div
                style={{
                  fontSize: '17px',
                  fontWeight: 800,
                  marginTop: '2px',
                  color: SHEET_COLORS.white,
                  lineHeight: 1.2,
                }}
              >
                {monthLabelLocalized}
              </div>
              <div
                style={{
                  marginTop: '8px',
                  display: 'inline-block',
                  padding: '4px 10px 6px',
                  borderRadius: '6px',
                  fontSize: '10px',
                  fontWeight: 800,
                  lineHeight: 1.2,
                  letterSpacing: language === 'bn' ? 'normal' : '0.06em',
                  backgroundColor: data.isLocked ? '#1A2E05' : '#2B1F0A',
                  color: data.isLocked ? '#B8FF35' : '#FDBA74',
                  border: data.isLocked
                    ? '1px solid #4D7C0F'
                    : '1px solid #C2410C',
                }}
              >
                {data.isLocked
                  ? t('salary.statusLockedBadge')
                  : t('salary.statusEstimatedBadge')}
              </div>
            </div>
          </div>

          {/* Document Body */}
          <div style={{ padding: '18px 24px 20px' }}>
            {/* Employee & Slip Metadata Grid */}
            <div
              style={{
                border: `1px solid ${SHEET_COLORS.border}`,
                borderRadius: '10px',
                overflow: 'hidden',
                backgroundColor: SHEET_COLORS.surface,
              }}
            >
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '11.5px',
                }}
              >
                <tbody>
                  <tr>
                    <td
                      style={{
                        width: '19%',
                        padding: '8px 10px',
                        color: SHEET_COLORS.muted,
                        fontWeight: 600,
                        borderBottom: `1px solid ${SHEET_COLORS.border}`,
                      }}
                    >
                      {t('salary.employeeName')}
                    </td>
                    <td
                      style={{
                        width: '31%',
                        padding: '8px 10px',
                        color: SHEET_COLORS.ink,
                        fontWeight: 700,
                        borderBottom: `1px solid ${SHEET_COLORS.border}`,
                        borderRight: `1px solid ${SHEET_COLORS.border}`,
                      }}
                    >
                      {data.workerName || '—'}
                    </td>
                    <td
                      style={{
                        width: '19%',
                        padding: '8px 10px',
                        color: SHEET_COLORS.muted,
                        fontWeight: 600,
                        borderBottom: `1px solid ${SHEET_COLORS.border}`,
                      }}
                    >
                      {t('salary.slipRefLabel')}
                    </td>
                    <td
                      style={{
                        width: '31%',
                        padding: '8px 10px',
                        color: SHEET_COLORS.ink,
                        fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums',
                        borderBottom: `1px solid ${SHEET_COLORS.border}`,
                      }}
                    >
                      {slipRefId}
                    </td>
                  </tr>
                  <tr>
                    <td
                      style={{
                        padding: '8px 10px',
                        color: SHEET_COLORS.muted,
                        fontWeight: 600,
                        borderBottom: `1px solid ${SHEET_COLORS.border}`,
                      }}
                    >
                      {t('salary.workerIdLabel')}
                    </td>
                    <td
                      style={{
                        padding: '8px 10px',
                        color: SHEET_COLORS.ink,
                        fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums',
                        borderBottom: `1px solid ${SHEET_COLORS.border}`,
                        borderRight: `1px solid ${SHEET_COLORS.border}`,
                      }}
                    >
                      {data.workerId || '—'}
                    </td>
                    <td
                      style={{
                        padding: '8px 10px',
                        color: SHEET_COLORS.muted,
                        fontWeight: 600,
                        borderBottom: `1px solid ${SHEET_COLORS.border}`,
                      }}
                    >
                      {t('salary.joinDateLabel')}
                    </td>
                    <td
                      style={{
                        padding: '8px 10px',
                        color: SHEET_COLORS.ink,
                        fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums',
                        borderBottom: `1px solid ${SHEET_COLORS.border}`,
                      }}
                    >
                      {data.joinDate
                        ? formatDateLocalized(data.joinDate, language)
                        : '—'}
                    </td>
                  </tr>
                  <tr>
                    <td
                      style={{
                        padding: '8px 10px',
                        color: SHEET_COLORS.muted,
                        fontWeight: 600,
                      }}
                    >
                      {t('salary.designationGrade')}
                    </td>
                    <td
                      style={{
                        padding: '8px 10px',
                        color: SHEET_COLORS.ink,
                        fontWeight: 700,
                        borderRight: `1px solid ${SHEET_COLORS.border}`,
                      }}
                    >
                      {data.gradeName || '—'}
                    </td>
                    <td
                      style={{
                        padding: '8px 10px',
                        color: SHEET_COLORS.muted,
                        fontWeight: 600,
                      }}
                    >
                      {t('salary.generatedOnLabel')}
                    </td>
                    <td
                      style={{
                        padding: '8px 10px',
                        color: SHEET_COLORS.ink,
                        fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {formatDateLocalized(issueDateIso, language)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Attendance & Duty Summary Strip */}
            <div style={{ marginTop: '14px' }}>
              <div
                style={{
                  fontSize: '10.5px',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  color: SHEET_COLORS.inkSoft,
                  marginBottom: '6px',
                }}
              >
                {t('salary.attendanceSummaryTitle')}
              </div>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '6px',
                }}
              >
                {attendanceCards.map((item) => (
                  <div
                    key={item.key}
                    style={{
                      flex: '1 1 72px',
                      backgroundColor: SHEET_COLORS.surface,
                      border: `1px solid ${SHEET_COLORS.border}`,
                      borderRadius: '8px',
                      padding: '7px 8px',
                      textAlign: 'center',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '9.5px',
                        fontWeight: 600,
                        color: SHEET_COLORS.muted,
                        lineHeight: 1.2,
                      }}
                    >
                      {item.label}
                    </div>
                    <div
                      style={{
                        fontSize: '14px',
                        fontWeight: 800,
                        marginTop: '3px',
                        fontVariantNumeric: 'tabular-nums',
                        color: item.accent ?? SHEET_COLORS.ink,
                        lineHeight: 1.15,
                      }}
                    >
                      {item.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Monthly Wage Structure Breakdown (no double counting!) */}
            {wageStructureItems.length > 0 && (
              <div
                style={{
                  marginTop: '14px',
                  border: `1px solid ${SHEET_COLORS.border}`,
                  borderRadius: '10px',
                  padding: '10px 12px',
                  backgroundColor: '#FAFBFC',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'baseline',
                    gap: '8px',
                    marginBottom: '7px',
                    flexWrap: 'wrap',
                  }}
                >
                  <span
                    style={{
                      fontSize: '10.5px',
                      fontWeight: 800,
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                      color: SHEET_COLORS.inkSoft,
                    }}
                  >
                    {t('salary.wageStructureTitle')}
                  </span>
                  <span
                    style={{
                      fontSize: '9.5px',
                      fontWeight: 600,
                      color: SHEET_COLORS.subtle,
                    }}
                  >
                    {t('salary.includedInBaseNote')}
                  </span>
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexWrap: wageStructureItems.length <= 6 ? 'nowrap' : 'wrap',
                    gap: '6px',
                  }}
                >
                  {wageStructureItems.map((comp) => (
                    <div
                      key={comp.key}
                      style={{
                        flex: wageStructureItems.length <= 6 ? '1 1 0' : '1 1 102px',
                        minWidth: 0,
                        backgroundColor: SHEET_COLORS.paper,
                        border: `1px solid ${SHEET_COLORS.border}`,
                        borderRadius: '7px',
                        padding: '6px 6px',
                        textAlign: 'center',
                      }}
                    >
                      <div
                        style={{
                          fontSize: '9.5px',
                          fontWeight: 600,
                          color: SHEET_COLORS.muted,
                          lineHeight: 1.2,
                        }}
                      >
                        {comp.label}
                      </div>
                      <div
                        style={{
                          fontSize: '11.5px',
                          fontWeight: 800,
                          fontVariantNumeric: 'tabular-nums',
                          color: SHEET_COLORS.ink,
                          marginTop: '3px',
                          lineHeight: 1.15,
                        }}
                      >
                        {fmt(comp.amount)}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Key Rate Strip */}
                {(data.dailyBasicRate !== undefined ||
                  data.hourlyOtRate !== undefined) && (
                  <div
                    style={{
                      marginTop: '7px',
                      paddingTop: '7px',
                      borderTop: `1px dashed ${SHEET_COLORS.border}`,
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '14px',
                      fontSize: '10.5px',
                      color: SHEET_COLORS.muted,
                    }}
                  >
                    {data.dailyBasicRate !== undefined && (
                      <span>
                        <strong style={{ color: SHEET_COLORS.inkSoft }}>
                          {t('salary.dailyBasicLabel')}:
                        </strong>{' '}
                        <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700, color: SHEET_COLORS.ink }}>
                          ৳{fmtCompact(data.dailyBasicRate, 2)}
                        </span>
                      </span>
                    )}
                    {data.hourlyOtRate !== undefined && (
                      <span>
                        <strong style={{ color: SHEET_COLORS.inkSoft }}>
                          {t('salary.hourlyOtRateLabel')}:
                        </strong>{' '}
                        <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700, color: SHEET_COLORS.limeText }}>
                          ৳{fmtCompact(data.hourlyOtRate, 2)}
                        </span>
                      </span>
                    )}
                    {data.snackRate !== undefined && (
                      <span>
                        <strong style={{ color: SHEET_COLORS.inkSoft }}>
                          {t('salary.snackBillRow')}:
                        </strong>{' '}
                        <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700, color: SHEET_COLORS.ink }}>
                          ৳{fmtCompact(data.snackRate, 2)}
                        </span>
                      </span>
                    )}
                    {data.nightRate !== undefined && (
                      <span>
                        <strong style={{ color: SHEET_COLORS.inkSoft }}>
                          {t('salary.nightBillRow')}:
                        </strong>{' '}
                        <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700, color: SHEET_COLORS.ink }}>
                          ৳{fmtCompact(data.nightRate, 2)}
                        </span>
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* EARNINGS TABLE */}
            <div style={{ marginTop: '16px' }}>
              <div
                style={{
                  fontSize: '11px',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  color: SHEET_COLORS.limeText,
                  marginBottom: '6px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span>{t('salary.earningsHeader')}</span>
                <span
                  style={{
                    fontSize: '9.5px',
                    fontWeight: 700,
                    color: SHEET_COLORS.subtle,
                    letterSpacing: '0.02em',
                    textTransform: 'none',
                  }}
                >
                  {t('salary.rateFormulaCol')}
                </span>
              </div>

              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '11.5px',
                  border: `1px solid ${SHEET_COLORS.borderStrong}`,
                }}
              >
                <thead>
                  <tr style={{ backgroundColor: SHEET_COLORS.surfaceAlt }}>
                    <th
                      style={{
                        textAlign: 'left',
                        padding: '8px 10px',
                        fontWeight: 700,
                        color: SHEET_COLORS.inkSoft,
                        borderBottom: `1px solid ${SHEET_COLORS.borderStrong}`,
                        width: '44%',
                      }}
                    >
                      {t('salary.descriptionCol')}
                    </th>
                    <th
                      style={{
                        textAlign: 'center',
                        padding: '8px 10px',
                        fontWeight: 700,
                        color: SHEET_COLORS.inkSoft,
                        borderBottom: `1px solid ${SHEET_COLORS.borderStrong}`,
                        borderLeft: `1px solid ${SHEET_COLORS.border}`,
                        borderRight: `1px solid ${SHEET_COLORS.border}`,
                        width: '34%',
                      }}
                    >
                      {t('salary.rateFormulaCol')}
                    </th>
                    <th
                      style={{
                        textAlign: 'right',
                        padding: '8px 10px',
                        fontWeight: 700,
                        color: SHEET_COLORS.inkSoft,
                        borderBottom: `1px solid ${SHEET_COLORS.borderStrong}`,
                        width: '22%',
                      }}
                    >
                      {t('salary.amountCol')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {earningsRows.map((row, idx) => (
                    <tr
                      key={row.key}
                      style={{
                        backgroundColor:
                          idx % 2 === 1 ? '#FAFBFC' : SHEET_COLORS.paper,
                      }}
                    >
                      <td
                        style={{
                          padding: '7.5px 10px',
                          borderBottom: `1px solid ${SHEET_COLORS.border}`,
                          color: row.muted
                            ? SHEET_COLORS.subtle
                            : SHEET_COLORS.ink,
                          fontWeight: row.muted ? 500 : 600,
                        }}
                      >
                        <div style={{ display: 'table', width: '100%' }}>
                          <span
                            style={{
                              display: 'table-cell',
                              width: '14px',
                              verticalAlign: 'middle',
                              paddingTop: '1px',
                            }}
                          >
                            <span
                              style={{
                                width: '7px',
                                height: '7px',
                                borderRadius: '99px',
                                backgroundColor: row.muted
                                  ? '#CBD5E1'
                                  : row.dotColor,
                                display: 'block',
                              }}
                            />
                          </span>
                          <span
                            style={{
                              display: 'table-cell',
                              verticalAlign: 'middle',
                            }}
                          >
                            {row.label}
                            {row.sublabel && (
                              <span
                                style={{
                                  display: 'block',
                                  fontSize: '9.5px',
                                  fontWeight: 500,
                                  color: SHEET_COLORS.subtle,
                                  marginTop: '1px',
                                }}
                              >
                                {row.sublabel}
                              </span>
                            )}
                          </span>
                        </div>
                      </td>
                      <td
                        style={{
                          padding: '7.5px 10px',
                          borderBottom: `1px solid ${SHEET_COLORS.border}`,
                          borderLeft: `1px solid ${SHEET_COLORS.border}`,
                          borderRight: `1px solid ${SHEET_COLORS.border}`,
                          textAlign: 'center',
                          fontSize: '10.5px',
                          fontWeight: 600,
                          fontVariantNumeric: 'tabular-nums',
                          color: row.muted
                            ? SHEET_COLORS.subtle
                            : SHEET_COLORS.inkSoft,
                        }}
                      >
                        {row.formula}
                      </td>
                      <td
                        style={{
                          padding: '7.5px 10px',
                          borderBottom: `1px solid ${SHEET_COLORS.border}`,
                          textAlign: 'right',
                          fontWeight: row.muted ? 500 : 700,
                          fontVariantNumeric: 'tabular-nums',
                          color: row.muted
                            ? SHEET_COLORS.subtle
                            : SHEET_COLORS.ink,
                        }}
                      >
                        {fmt(row.amount)}
                      </td>
                    </tr>
                  ))}
                  <tr style={{ backgroundColor: SHEET_COLORS.limeSoft }}>
                    <td
                      colSpan={2}
                      style={{
                        padding: '8.5px 10px',
                        fontWeight: 800,
                        fontSize: '12px',
                        color: SHEET_COLORS.limeText,
                        borderTop: `1px solid ${SHEET_COLORS.limeBorder}`,
                      }}
                    >
                      {t('salary.grossEarningsRow')}
                    </td>
                    <td
                      style={{
                        padding: '8.5px 10px',
                        textAlign: 'right',
                        fontWeight: 800,
                        fontSize: '12.5px',
                        fontVariantNumeric: 'tabular-nums',
                        color: SHEET_COLORS.ink,
                        borderTop: `1px solid ${SHEET_COLORS.limeBorder}`,
                      }}
                    >
                      {fmt(data.grossEarnings)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* DEDUCTIONS TABLE */}
            <div style={{ marginTop: '14px' }}>
              <div
                style={{
                  fontSize: '11px',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  color: SHEET_COLORS.danger,
                  marginBottom: '6px',
                }}
              >
                {t('salary.deductionsHeader')}
              </div>

              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '11.5px',
                  border: `1px solid ${SHEET_COLORS.borderStrong}`,
                }}
              >
                <thead>
                  <tr style={{ backgroundColor: SHEET_COLORS.surfaceAlt }}>
                    <th
                      style={{
                        textAlign: 'left',
                        padding: '7.5px 10px',
                        fontWeight: 700,
                        color: SHEET_COLORS.inkSoft,
                        borderBottom: `1px solid ${SHEET_COLORS.borderStrong}`,
                        width: '44%',
                      }}
                    >
                      {t('salary.descriptionCol')}
                    </th>
                    <th
                      style={{
                        textAlign: 'center',
                        padding: '7.5px 10px',
                        fontWeight: 700,
                        color: SHEET_COLORS.inkSoft,
                        borderBottom: `1px solid ${SHEET_COLORS.borderStrong}`,
                        borderLeft: `1px solid ${SHEET_COLORS.border}`,
                        borderRight: `1px solid ${SHEET_COLORS.border}`,
                        width: '34%',
                      }}
                    >
                      {t('salary.rateFormulaCol')}
                    </th>
                    <th
                      style={{
                        textAlign: 'right',
                        padding: '7.5px 10px',
                        fontWeight: 700,
                        color: SHEET_COLORS.inkSoft,
                        borderBottom: `1px solid ${SHEET_COLORS.borderStrong}`,
                        width: '22%',
                      }}
                    >
                      {t('salary.amountCol')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {deductionsRows.map((row, idx) => (
                    <tr
                      key={row.key}
                      style={{
                        backgroundColor:
                          idx % 2 === 1 ? '#FAFBFC' : SHEET_COLORS.paper,
                      }}
                    >
                      <td
                        style={{
                          padding: '7px 10px',
                          borderBottom: `1px solid ${SHEET_COLORS.border}`,
                          color: row.muted
                            ? SHEET_COLORS.subtle
                            : SHEET_COLORS.ink,
                          fontWeight: row.muted ? 500 : 600,
                        }}
                      >
                        {row.label}
                      </td>
                      <td
                        style={{
                          padding: '7px 10px',
                          borderBottom: `1px solid ${SHEET_COLORS.border}`,
                          borderLeft: `1px solid ${SHEET_COLORS.border}`,
                          borderRight: `1px solid ${SHEET_COLORS.border}`,
                          textAlign: 'center',
                          fontSize: '10.5px',
                          fontWeight: 600,
                          fontVariantNumeric: 'tabular-nums',
                          color: row.muted
                            ? SHEET_COLORS.subtle
                            : SHEET_COLORS.inkSoft,
                        }}
                      >
                        {row.formula}
                      </td>
                      <td
                        style={{
                          padding: '7px 10px',
                          borderBottom: `1px solid ${SHEET_COLORS.border}`,
                          textAlign: 'right',
                          fontWeight: row.muted ? 500 : 700,
                          fontVariantNumeric: 'tabular-nums',
                          color: row.muted
                            ? SHEET_COLORS.subtle
                            : SHEET_COLORS.danger,
                        }}
                      >
                        {row.amount > 0 ? `-${fmt(row.amount)}` : fmt(0)}
                      </td>
                    </tr>
                  ))}
                  <tr style={{ backgroundColor: SHEET_COLORS.dangerSoft }}>
                    <td
                      colSpan={2}
                      style={{
                        padding: '8px 10px',
                        fontWeight: 800,
                        fontSize: '12px',
                        color: SHEET_COLORS.danger,
                        borderTop: `1px solid ${SHEET_COLORS.dangerBorder}`,
                      }}
                    >
                      {t('salary.totalDeductionsRow')}
                    </td>
                    <td
                      style={{
                        padding: '8px 10px',
                        textAlign: 'right',
                        fontWeight: 800,
                        fontSize: '12.5px',
                        fontVariantNumeric: 'tabular-nums',
                        color: SHEET_COLORS.danger,
                        borderTop: `1px solid ${SHEET_COLORS.dangerBorder}`,
                      }}
                    >
                      {data.totalDeductions > 0
                        ? `-${fmt(data.totalDeductions)}`
                        : fmt(0)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Highlighted Net Payable Box */}
            <div
              style={{
                marginTop: '14px',
                backgroundColor: SHEET_COLORS.graphite,
                borderRadius: '11px',
                padding: '14px 18px',
                border: `2px solid ${SHEET_COLORS.lime}`,
                color: SHEET_COLORS.white,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: '11px',
                      fontWeight: 800,
                      letterSpacing: '0.07em',
                      textTransform: 'uppercase',
                      color: '#B8FF35',
                    }}
                  >
                    {t('salary.netPayLabel')}
                  </div>
                  <div
                    style={{
                      fontSize: '10px',
                      fontWeight: 500,
                      color: '#CBD5E1',
                      marginTop: '2px',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {t('salary.amountBalancedNote')} ({fmt(data.grossEarnings)} −{' '}
                    {fmt(data.totalDeductions)})
                    {!reconciliation.isBalanced ? ' *' : ''}
                  </div>
                </div>
                <div
                  style={{
                    fontSize: '26px',
                    fontWeight: 800,
                    fontVariantNumeric: 'tabular-nums',
                    color: SHEET_COLORS.white,
                    lineHeight: 1.1,
                    letterSpacing: '-0.02em',
                  }}
                >
                  {fmt(data.netPay)}
                </div>
              </div>

              <div
                style={{
                  marginTop: '9px',
                  paddingTop: '8px',
                  borderTop: '1px solid #262C36',
                  fontSize: '10.5px',
                  color: '#D4DCE7',
                  lineHeight: 1.35,
                }}
              >
                <span style={{ color: '#94A3B8', fontWeight: 700 }}>
                  {t('salary.amountInWordsLabel')}:{' '}
                </span>
                <span style={{ fontWeight: 600, color: '#FFFFFF' }}>
                  {amountInWords}
                </span>
              </div>
            </div>

            {/* Signature Strip (Personal Record — clearly separate from BetonHisab promo footer) */}
            <div
              style={{
                marginTop: '22px',
                display: 'flex',
                justifyContent: 'space-between',
                gap: '32px',
              }}
            >
              <div style={{ flex: 1, textAlign: 'center' }}>
                <div
                  style={{
                    borderTop: `1px solid ${SHEET_COLORS.borderStrong}`,
                    paddingTop: '5px',
                    fontSize: '10.5px',
                    fontWeight: 700,
                    color: SHEET_COLORS.inkSoft,
                  }}
                >
                  {t('salary.employerSignature')}
                </div>
              </div>
              <div style={{ flex: 1, textAlign: 'center' }}>
                <div
                  style={{
                    borderTop: `1px solid ${SHEET_COLORS.borderStrong}`,
                    paddingTop: '5px',
                    fontSize: '10.5px',
                    fontWeight: 700,
                    color: SHEET_COLORS.inkSoft,
                  }}
                >
                  {t('salary.employeeSignature')}
                </div>
              </div>
            </div>

            <div
              style={{
                marginTop: '10px',
                fontSize: '9.5px',
                color: SHEET_COLORS.subtle,
                textAlign: 'center',
                lineHeight: 1.35,
              }}
            >
              {t('salary.personalRecordDisclaimer')}
            </div>

            {/* BetonHisab Branded Advertising Label & Scannable QR Code */}
            <div
              style={{
                marginTop: '16px',
                backgroundColor: SHEET_COLORS.surface,
                border: `1.5px solid ${SHEET_COLORS.borderStrong}`,
                borderLeft: `5px solid ${SHEET_COLORS.lime}`,
                borderRadius: '10px',
                padding: '12px 14px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '14px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '11px',
                  minWidth: 0,
                  flex: 1,
                }}
              >
                {!logoLoadFailed ? (
                  <img
                    src={BETONHISAB_ICON_SRC}
                    alt="BetonHisab"
                    width={38}
                    height={38}
                    crossOrigin="anonymous"
                    onError={() => setLogoLoadFailed(true)}
                    style={{
                      width: '38px',
                      height: '38px',
                      objectFit: 'contain',
                      flexShrink: 0,
                      borderRadius: '8px',
                      backgroundColor: '#0C0E12',
                      padding: '4px',
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: '38px',
                      height: '38px',
                      borderRadius: '8px',
                      backgroundColor: '#0C0E12',
                      color: '#B8FF35',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 900,
                      fontSize: '18px',
                      flexShrink: 0,
                    }}
                  >
                    B
                  </div>
                )}

                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontSize: '13.5px',
                      fontWeight: 800,
                      color: SHEET_COLORS.ink,
                      lineHeight: 1.2,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <span>
                      Beton
                      <span style={{ color: '#45A300' }}>Hisab</span>
                    </span>
                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        color: SHEET_COLORS.inkSoft,
                      }}
                    >
                      · বেতন হিসাব
                    </span>
                  </div>
                  <div
                    style={{
                      fontSize: '10px',
                      fontWeight: 500,
                      color: SHEET_COLORS.muted,
                      marginTop: '3px',
                      lineHeight: 1.35,
                    }}
                  >
                    {t('salary.brandPromoTagline')}
                  </div>
                  <div
                    style={{
                      fontSize: '9.5px',
                      fontWeight: 700,
                      color: '#2A6200',
                      marginTop: '4px',
                      wordBreak: 'break-all',
                    }}
                  >
                    {shareUrl.replace(/^https?:\/\//, '')}
                  </div>
                </div>
              </div>

              {/* Scannable ISO-18004 QR Code */}
              <div
                style={{
                  flexShrink: 0,
                  textAlign: 'center',
                  backgroundColor: SHEET_COLORS.paper,
                  border: `1px solid ${SHEET_COLORS.borderStrong}`,
                  borderRadius: '8px',
                  padding: '5px',
                }}
              >
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="BetonHisab QR Code"
                    width={66}
                    height={66}
                    style={{
                      width: '66px',
                      height: '66px',
                      display: 'block',
                    }}
                  />
                ) : (
                  <svg
                    width={66}
                    height={66}
                    viewBox={`-1 -1 ${qrSvgData.size + 2} ${qrSvgData.size + 2}`}
                    shapeRendering="crispEdges"
                    style={{ display: 'block', width: '66px', height: '66px' }}
                    aria-label="BetonHisab QR Code"
                  >
                    <rect
                      x={-1}
                      y={-1}
                      width={qrSvgData.size + 2}
                      height={qrSvgData.size + 2}
                      fill="#FFFFFF"
                    />
                    <path d={qrSvgData.pathData} fill="#0C0E12" />
                  </svg>
                )}
                <div
                  style={{
                    fontSize: '8.5px',
                    fontWeight: 800,
                    color: SHEET_COLORS.inkSoft,
                    marginTop: '3px',
                    letterSpacing: '0.02em',
                    textTransform: 'uppercase',
                  }}
                >
                  {t('salary.brandScanQrLabel')}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Controls Card (Manual Bonus / Deductions + Generate & Lock Action) */}
      {data.isLocked ? (
        <div className="rounded-card glossy-card border-l-[3px] border-l-[#5EC200] dark:border-l-[#B8FF35] p-4 flex items-center gap-3 text-xs font-bold text-[var(--text-primary)]">
          <Lock
            className="w-4 h-4 text-accent-neon shrink-0"
            aria-hidden="true"
          />
          <span>{t('salary.lockedNotice')}</span>
        </div>
      ) : (
        <section className="rounded-card glossy-card p-5 space-y-4">
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm sm:text-base font-bold tracking-tight text-[var(--text-primary)]">
                {t('salary.adjustmentsTitle')}
              </h2>
              <InfoHintButton
                title={t('salary.adjustmentsInfoTitle')}
                body={t('salary.adjustmentsInfoBody')}
                ariaLabel={t('salary.adjustmentsInfoTitle')}
              />
            </div>
            <p className="text-xs font-medium text-[var(--text-muted)] mt-0.5">
              {t('salary.attendanceBonusRule', {
                present: formatNumberLocalized(data.presentDays, language),
                absent: formatNumberLocalized(data.absentDays, language),
              })}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="flex flex-col justify-end">
              <label
                htmlFor="manual-target-bonus"
                className="block text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1.5"
              >
                {t('salary.manualTargetBonusInput')}
              </label>
              <div className="relative">
                <input
                  id="manual-target-bonus"
                  type="number"
                  min="0"
                  value={targetBonusInput}
                  onChange={(e) => onTargetBonusChange(e.target.value)}
                  className={`app-input pr-9 font-semibold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                />
                {hasFilledValue(targetBonusInput) && <FilledCheckBadge />}
              </div>
            </div>
            <div className="flex flex-col justify-end">
              <label
                htmlFor="advance-deduction"
                className="block text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1.5"
              >
                {t('salary.advanceInput')}
              </label>
              <div className="relative">
                <input
                  id="advance-deduction"
                  type="number"
                  min="0"
                  value={advanceInput}
                  onChange={(e) => onAdvanceChange(e.target.value)}
                  className={`app-input pr-9 font-semibold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                />
                {hasFilledValue(advanceInput) && <FilledCheckBadge />}
              </div>
            </div>
            <div className="flex flex-col justify-end">
              <label
                htmlFor="other-deduction"
                className="block text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1.5"
              >
                {t('salary.otherDeductionInput')}
              </label>
              <div className="relative">
                <input
                  id="other-deduction"
                  type="number"
                  min="0"
                  value={otherDeductionInput}
                  onChange={(e) => onOtherDeductionChange(e.target.value)}
                  className={`app-input pr-9 font-semibold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                />
                {hasFilledValue(otherDeductionInput) && <FilledCheckBadge />}
              </div>
            </div>
          </div>

          <button
            type="button"
            aria-pressed={includeFestivalBonus}
            onClick={() => onIncludeFestivalChange(!includeFestivalBonus)}
            className={`app-press w-full min-h-[48px] rounded-control px-2.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors ${
              includeFestivalBonus
                ? 'bg-[var(--bg-surface-2)]/80 text-[var(--text-primary)]'
                : 'bg-transparent text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]/45'
            }`}
          >
            <span className="min-w-0 flex-1">
              <span className={`block text-[13px] ${includeFestivalBonus ? 'font-bold' : 'font-semibold'} text-[var(--text-primary)]`}>
                {t('salary.includeEid')}
              </span>
              <span className="block text-xs font-bold text-accent-neon tabular-nums">
                +{formatCurrencyBDT(festivalBonusPreview, language)}
              </span>
            </span>
            <span
              className={`mr-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors ${
                includeFestivalBonus
                  ? 'bg-[#7CE600] dark:bg-[#B8FF35] text-[#0C0E12]'
                  : 'bg-[var(--bg-surface-2)]'
              }`}
              aria-hidden="true"
            >
              {includeFestivalBonus && <Check className="h-3 w-3 stroke-[3]" />}
            </span>
          </button>

          <button
            type="button"
            onClick={handleLockClick}
            disabled={savingSlip}
            className="btn-lg w-full liquid-neon-btn px-4 py-3 flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <FileCheck2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t('salary.generatePayslipBtn')}</span>
          </button>
        </section>
      )}
    </div>
  );
};
