import React, { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowLeft, Download, FileCheck2, Loader2, Lock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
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
  otHours: number;
  otAmount: number;
  allowances: number;
  holidayDutyBonus?: number;
  festivalCompensationConfirmed?: number;
  attendanceBonus: number;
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
  presentDays: number;
  absentDays: number;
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
  const [savingSlip, setSavingSlip] = useState(false);

  const monthLabelLocalized = formatMonthYearLocalized(data.monthYear, language);
  const englishMonthName = ENGLISH_MONTHS[Math.max(0, Math.min(11, data.monthNumber - 1))];
  const pdfFileName = `Payslip_${englishMonthName}_${data.yearNumber}.pdf`;

  const handleDownloadPdf = async () => {
    const node = slipPaperRef.current;
    if (!node || downloadingPdf) return;
    setDownloadingPdf(true);

    try {
      if (typeof document !== 'undefined' && 'fonts' in document) {
        await document.fonts.ready;
      }

      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas'),
        import('jspdf'),
      ]);

      const isIOS =
        typeof window !== 'undefined' &&
        /iphone|ipad|ipod/.test(window.navigator.userAgent.toLowerCase());
      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 2 : 2;
      // iOS Safari aborts or blanks PNG canvases above ~16.7MP, so cap scale at 2x on iOS
      const retinaScale = isIOS ? Math.min(2, Math.max(1.5, dpr)) : Math.min(2.5, Math.max(2, dpr));

      const canvas = await html2canvas(node, {
        scale: retinaScale,
        width: 720,
        windowWidth: 760,
        windowHeight: Math.max(node.scrollHeight + 48, 900),
        scrollX: 0,
        scrollY: 0,
        backgroundColor: '#ffffff',
        useCORS: true,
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
            clonedSheet.style.margin = '0 auto';
            clonedSheet.style.backgroundColor = '#ffffff';
          }
        },
      });

      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 12;
      const printableWidth = pageWidth - margin * 2;
      const renderedHeight = (canvas.height * printableWidth) / canvas.width;
      const finalHeight = Math.min(renderedHeight, pageHeight - margin * 2);
      const finalWidth =
        renderedHeight > pageHeight - margin * 2
          ? (canvas.width * finalHeight) / canvas.height
          : printableWidth;
      const xOffset = (pageWidth - finalWidth) / 2;

      pdf.addImage(imgData, 'PNG', xOffset, margin, finalWidth, finalHeight);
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
    } finally {
      setSavingSlip(false);
    }
  };

  const fmt = (amount: number, decimals = 2) => formatCurrencyBDT(amount, language, decimals);

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="flex items-center justify-between gap-2">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="btn-md app-btn-secondary px-3.5 inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>{t('salary.backToMonths')}</span>
          </button>
        ) : (
          <div />
        )}

        <div className="flex items-center gap-2 shrink-0">
          <InfoHintButton
            title={t('salary.pdfInfoTitle')}
            body={t('salary.pdfInfoBody')}
            ariaLabel={t('salary.pdfInfoTitle')}
          />
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloadingPdf}
            className="btn-md px-4 liquid-neon-btn inline-flex items-center gap-2 disabled:opacity-60"
          >
            {downloadingPdf ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-[#0C0E12]" aria-hidden="true" />
                <span>{t('salary.generatingPdfBtn')}</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4 text-[#0C0E12]" aria-hidden="true" />
                <span>{t('salary.downloadPdfBtn')}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Printable Pay Slip Document (inline hex styles for crisp html2canvas PDF rendering) */}
      <div
        className="rounded-card overflow-hidden shadow-[0_8px_30px_rgb(0,0,0,0.06)]"
        style={{ backgroundColor: '#ffffff', border: '1px solid #D1D6E0' }}
      >
        <div
          id="payslip-printable-sheet"
          ref={slipPaperRef}
          className="payslip-selectable payslip-print-wrapper"
          style={{
            backgroundColor: '#ffffff',
            color: '#0C0E12',
            padding: '22px 18px',
            fontFamily: '"Plus Jakarta Sans", "Hind Siliguri", Arial, sans-serif',
            lineHeight: 1.45,
          }}
        >
          {/* Header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              paddingBottom: '14px',
              borderBottom: '2px solid #0C0E12',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '10px',
                  backgroundColor: '#0C0E12',
                  color: '#B8FF35',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 800,
                  fontSize: '20px',
                  flexShrink: 0,
                  border: '2px solid #75E900',
                }}
              >
                ৳
              </div>
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: '15px',
                    fontWeight: 800,
                    color: '#0C0E12',
                    letterSpacing: '-0.01em',
                  }}
                >
                  {data.companyName}
                </div>
                <div style={{ fontSize: '11px', color: '#5F6A7B', marginTop: '2px' }}>
                  {data.branchName} · {t('salary.paySlipFor', { monthYear: monthLabelLocalized })}
                </div>
              </div>
            </div>

            <div
              style={{
                border: data.isLocked ? '1px solid #75E900' : '1px solid #D1D6E0',
                backgroundColor: data.isLocked ? '#0C0E12' : '#F4F5F8',
                color: data.isLocked ? '#B8FF35' : '#3E4756',
                padding: '4px 8px',
                borderRadius: '6px',
                fontSize: '10px',
                fontWeight: 700,
                textTransform: 'uppercase',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              {data.isLocked ? t('salary.lockedSlipBadge') : t('salary.estimatedSalaryBadge')}
            </div>
          </div>

          {/* Worker Details Grid */}
          <div style={{ marginTop: '14px' }}>
            <div
              style={{
                fontSize: '11px',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                color: '#5F6A7B',
                marginBottom: '6px',
              }}
            >
              {t('salary.employeeDetails')}
            </div>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: '12px',
                border: '1px solid #D1D6E0',
              }}
            >
              <tbody>
                <tr>
                  <td
                    style={{
                      border: '1px solid #D1D6E0',
                      padding: '7px 9px',
                      backgroundColor: '#F4F5F8',
                      color: '#3E4756',
                      fontWeight: 600,
                      width: '38%',
                    }}
                  >
                    {t('salary.employeeName')}
                  </td>
                  <td
                    style={{
                      border: '1px solid #D1D6E0',
                      padding: '7px 9px',
                      color: '#0C0E12',
                      fontWeight: 700,
                    }}
                  >
                    {data.workerName}
                  </td>
                </tr>
                <tr>
                  <td
                    style={{
                      border: '1px solid #D1D6E0',
                      padding: '7px 9px',
                      backgroundColor: '#F4F5F8',
                      color: '#3E4756',
                      fontWeight: 600,
                    }}
                  >
                    {t('salary.workerIdLabel')}
                  </td>
                  <td
                    style={{
                      border: '1px solid #D1D6E0',
                      padding: '7px 9px',
                      color: '#0C0E12',
                      fontWeight: 600,
                    }}
                  >
                    {data.workerId}
                  </td>
                </tr>
                <tr>
                  <td
                    style={{
                      border: '1px solid #D1D6E0',
                      padding: '7px 9px',
                      backgroundColor: '#F4F5F8',
                      color: '#3E4756',
                      fontWeight: 600,
                    }}
                  >
                    {t('salary.designationGrade')}
                  </td>
                  <td
                    style={{
                      border: '1px solid #D1D6E0',
                      padding: '7px 9px',
                      color: '#0C0E12',
                      fontWeight: 600,
                    }}
                  >
                    {data.gradeName}
                  </td>
                </tr>
                <tr>
                  <td
                    style={{
                      border: '1px solid #D1D6E0',
                      padding: '7px 9px',
                      backgroundColor: '#F4F5F8',
                      color: '#3E4756',
                      fontWeight: 600,
                    }}
                  >
                    {t('salary.joinDateLabel')}
                  </td>
                  <td
                    style={{
                      border: '1px solid #D1D6E0',
                      padding: '7px 9px',
                      color: '#0C0E12',
                      fontWeight: 600,
                    }}
                  >
                    {formatDateLocalized(data.joinDate, language)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Earnings Table */}
          <div style={{ marginTop: '14px' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: '12px',
                border: '1px solid #D1D6E0',
              }}
            >
              <thead>
                <tr>
                  <th
                    style={{
                      border: '1px solid #D1D6E0',
                      padding: '7px 9px',
                      backgroundColor: '#ECEFF4',
                      color: '#0C0E12',
                      textAlign: 'left',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      fontSize: '11px',
                    }}
                  >
                    {t('salary.earningsHeader')}
                  </th>
                  <th
                    style={{
                      border: '1px solid #D1D6E0',
                      padding: '7px 9px',
                      backgroundColor: '#ECEFF4',
                      color: '#0C0E12',
                      textAlign: 'right',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      fontSize: '11px',
                      width: '36%',
                    }}
                  >
                    BDT (৳)
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style={{ border: '1px solid #D1D6E0', padding: '7px 9px', color: '#0C0E12' }}>
                    {t('salary.baseSalaryRow')}
                  </td>
                  <td
                    style={{
                      border: '1px solid #D1D6E0',
                      padding: '7px 9px',
                      textAlign: 'right',
                      fontWeight: 600,
                      fontVariantNumeric: 'tabular-nums',
                      color: '#0C0E12',
                    }}
                  >
                    {fmt(data.baseSalary)}
                  </td>
                </tr>
                <tr>
                  <td style={{ border: '1px solid #D1D6E0', padding: '7px 9px', color: '#0C0E12' }}>
                    {t('salary.otAmountRow')} (
                    {formatNumberLocalized(data.otHours, language, 1)}{' '}
                    {t('attendance.hoursSuffix')})
                  </td>
                  <td
                    style={{
                      border: '1px solid #D1D6E0',
                      padding: '7px 9px',
                      textAlign: 'right',
                      fontWeight: 600,
                      fontVariantNumeric: 'tabular-nums',
                      color: '#0C0E12',
                    }}
                  >
                    {fmt(data.otAmount)}
                  </td>
                </tr>
                <tr>
                  <td style={{ border: '1px solid #D1D6E0', padding: '7px 9px', color: '#0C0E12' }}>
                    {t('salary.snackNightRow')}
                  </td>
                  <td
                    style={{
                      border: '1px solid #D1D6E0',
                      padding: '7px 9px',
                      textAlign: 'right',
                      fontWeight: 600,
                      fontVariantNumeric: 'tabular-nums',
                      color: '#0C0E12',
                    }}
                  >
                    {fmt(data.allowances)}
                  </td>
                </tr>
                {(data.holidayDutyBonus ?? 0) > 0 && (
                  <tr>
                    <td style={{ border: '1px solid #D1D6E0', padding: '7px 9px', color: '#0C0E12' }}>
                      {t('salary.holidayDutyPay')}
                    </td>
                    <td
                      style={{
                        border: '1px solid #D1D6E0',
                        padding: '7px 9px',
                        textAlign: 'right',
                        fontWeight: 600,
                        fontVariantNumeric: 'tabular-nums',
                        color: '#0C0E12',
                      }}
                    >
                      {fmt(data.holidayDutyBonus ?? 0)}
                    </td>
                  </tr>
                )}
                {(data.festivalCompensationConfirmed ?? 0) > 0 && (
                  <tr>
                    <td style={{ border: '1px solid #D1D6E0', padding: '7px 9px', color: '#0C0E12' }}>
                      {t('festivalDuty.statutoryCompWagesLabel')}
                    </td>
                    <td
                      style={{
                        border: '1px solid #D1D6E0',
                        padding: '7px 9px',
                        textAlign: 'right',
                        fontWeight: 600,
                        fontVariantNumeric: 'tabular-nums',
                        color: '#0C0E12',
                      }}
                    >
                      {fmt(data.festivalCompensationConfirmed ?? 0)}
                    </td>
                  </tr>
                )}
                <tr>
                  <td style={{ border: '1px solid #D1D6E0', padding: '7px 9px', color: '#0C0E12' }}>
                    {t('salary.attendanceBonus')}
                  </td>
                  <td
                    style={{
                      border: '1px solid #D1D6E0',
                      padding: '7px 9px',
                      textAlign: 'right',
                      fontWeight: 600,
                      fontVariantNumeric: 'tabular-nums',
                      color: '#0C0E12',
                    }}
                  >
                    {fmt(data.attendanceBonus)}
                  </td>
                </tr>
                <tr>
                  <td style={{ border: '1px solid #D1D6E0', padding: '7px 9px', color: '#0C0E12' }}>
                    {t('salary.targetBonus')}
                  </td>
                  <td
                    style={{
                      border: '1px solid #D1D6E0',
                      padding: '7px 9px',
                      textAlign: 'right',
                      fontWeight: 600,
                      fontVariantNumeric: 'tabular-nums',
                      color: '#0C0E12',
                    }}
                  >
                    {fmt(data.targetBonus)}
                  </td>
                </tr>
                {data.festivalBonus > 0 && (
                  <tr>
                    <td
                      style={{ border: '1px solid #D1D6E0', padding: '7px 9px', color: '#0C0E12' }}
                    >
                      {t('salary.festivalBonus')}
                    </td>
                    <td
                      style={{
                        border: '1px solid #D1D6E0',
                        padding: '7px 9px',
                        textAlign: 'right',
                        fontWeight: 600,
                        fontVariantNumeric: 'tabular-nums',
                        color: '#0C0E12',
                      }}
                    >
                      {fmt(data.festivalBonus)}
                    </td>
                  </tr>
                )}
                <tr>
                  <td
                    style={{
                      border: '1px solid #D1D6E0',
                      padding: '7px 9px',
                      backgroundColor: '#F4F5F8',
                      fontWeight: 700,
                      color: '#0C0E12',
                    }}
                  >
                    {t('salary.grossEarningsRow')}
                  </td>
                  <td
                    style={{
                      border: '1px solid #D1D6E0',
                      padding: '7px 9px',
                      backgroundColor: '#F4F5F8',
                      textAlign: 'right',
                      fontWeight: 700,
                      fontVariantNumeric: 'tabular-nums',
                      color: '#0C0E12',
                    }}
                  >
                    {fmt(data.grossEarnings)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Deductions Table */}
          <div style={{ marginTop: '12px' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: '12px',
                border: '1px solid #D1D6E0',
              }}
            >
              <thead>
                <tr>
                  <th
                    style={{
                      border: '1px solid #D1D6E0',
                      padding: '7px 9px',
                      backgroundColor: '#FEF2F2',
                      color: '#991B1B',
                      textAlign: 'left',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      fontSize: '11px',
                    }}
                  >
                    {t('salary.deductionsHeader')}
                  </th>
                  <th
                    style={{
                      border: '1px solid #D1D6E0',
                      padding: '7px 9px',
                      backgroundColor: '#FEF2F2',
                      color: '#991B1B',
                      textAlign: 'right',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      fontSize: '11px',
                      width: '36%',
                    }}
                  >
                    BDT (৳)
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style={{ border: '1px solid #D1D6E0', padding: '7px 9px', color: '#0C0E12' }}>
                    {t('salary.advanceTakenRow')}
                  </td>
                  <td
                    style={{
                      border: '1px solid #D1D6E0',
                      padding: '7px 9px',
                      textAlign: 'right',
                      fontWeight: 600,
                      fontVariantNumeric: 'tabular-nums',
                      color: '#B91C1C',
                    }}
                  >
                    {fmt(data.advanceDeduction)}
                  </td>
                </tr>
                <tr>
                  <td style={{ border: '1px solid #D1D6E0', padding: '7px 9px', color: '#0C0E12' }}>
                    {t('salary.otherDeductionsRow')}
                  </td>
                  <td
                    style={{
                      border: '1px solid #D1D6E0',
                      padding: '7px 9px',
                      textAlign: 'right',
                      fontWeight: 600,
                      fontVariantNumeric: 'tabular-nums',
                      color: '#B91C1C',
                    }}
                  >
                    {fmt(data.otherDeduction)}
                  </td>
                </tr>
                {(data.absenceDeduction ?? 0) > 0 && (
                  <tr>
                    <td style={{ border: '1px solid #D1D6E0', padding: '7px 9px', color: '#0C0E12' }}>
                      {t('salary.absenceDeduction')} (
                      {formatNumberLocalized(data.absentDays, language)})
                    </td>
                    <td
                      style={{
                        border: '1px solid #D1D6E0',
                        padding: '7px 9px',
                        textAlign: 'right',
                        fontWeight: 600,
                        fontVariantNumeric: 'tabular-nums',
                        color: '#B91C1C',
                      }}
                    >
                      {fmt(data.absenceDeduction ?? 0)}
                    </td>
                  </tr>
                )}
                {(data.unpaidLeaveDeduction ?? 0) > 0 && (
                  <tr>
                    <td style={{ border: '1px solid #D1D6E0', padding: '7px 9px', color: '#0C0E12' }}>
                      {t('salary.unpaidLeaveDeduction')} (
                      {formatNumberLocalized(data.unpaidLeaveDays ?? 0, language)})
                    </td>
                    <td
                      style={{
                        border: '1px solid #D1D6E0',
                        padding: '7px 9px',
                        textAlign: 'right',
                        fontWeight: 600,
                        fontVariantNumeric: 'tabular-nums',
                        color: '#B91C1C',
                      }}
                    >
                      {fmt(data.unpaidLeaveDeduction ?? 0)}
                    </td>
                  </tr>
                )}
                <tr>
                  <td
                    style={{
                      border: '1px solid #D1D6E0',
                      padding: '7px 9px',
                      backgroundColor: '#F4F5F8',
                      fontWeight: 700,
                      color: '#0C0E12',
                    }}
                  >
                    {t('salary.totalDeductionsRow')}
                  </td>
                  <td
                    style={{
                      border: '1px solid #D1D6E0',
                      padding: '7px 9px',
                      backgroundColor: '#F4F5F8',
                      textAlign: 'right',
                      fontWeight: 700,
                      fontVariantNumeric: 'tabular-nums',
                      color: '#B91C1C',
                    }}
                  >
                    -{fmt(data.totalDeductions)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Highlighted Net Pay Box */}
          <div
            style={{
              marginTop: '14px',
              backgroundColor: '#F3FDE4',
              border: '2px solid #75E900',
              borderRadius: '10px',
              padding: '12px 14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
            }}
          >
            <span
              style={{
                fontSize: '13px',
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '0.03em',
                color: '#1F4D00',
              }}
            >
              {t('salary.netPayLabel')}
            </span>
            <span
              style={{
                fontSize: '22px',
                fontWeight: 800,
                fontVariantNumeric: 'tabular-nums',
                color: '#0C0E12',
              }}
            >
              {fmt(data.netPay)}
            </span>
          </div>

          {/* Verification & Personal Record Footer */}
          <div
            style={{
              marginTop: '28px',
              paddingTop: '10px',
              display: 'flex',
              justifyContent: 'space-between',
              gap: '24px',
            }}
          >
            <div style={{ flex: 1, textAlign: 'center' }}>
              <div
                style={{
                  borderTop: '1px solid #D1D6E0',
                  paddingTop: '6px',
                  fontSize: '11px',
                  fontWeight: 700,
                  color: '#3E4756',
                }}
              >
                {t('salary.employerSignature')}
              </div>
            </div>
            <div style={{ flex: 1, textAlign: 'center' }}>
              <div
                style={{
                  borderTop: '1px solid #D1D6E0',
                  paddingTop: '6px',
                  fontSize: '11px',
                  fontWeight: 700,
                  color: '#3E4756',
                }}
              >
                {t('salary.employeeSignature')}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Controls Card (Manual Bonus / Deductions + Generate & Lock Action) */}
      {data.isLocked ? (
        <div className="rounded-card glossy-card border-l-[3px] border-l-[#5EC200] dark:border-l-[#B8FF35] p-4 flex items-center gap-3 text-xs font-bold text-[var(--text-primary)]">
          <Lock className="w-4 h-4 text-accent-neon shrink-0" aria-hidden="true" />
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

          <label className="flex items-center justify-between gap-3 rounded-control glossy-subcard px-3.5 py-2.5 cursor-pointer">
            <span className="flex items-center gap-2.5 text-xs font-bold text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={includeFestivalBonus}
                onChange={(e) => onIncludeFestivalChange(e.target.checked)}
                className="h-4 w-4 rounded accent-[#75E900]"
              />
              <span>{t('salary.includeEid')}</span>
            </span>
            <span className="text-xs font-bold text-accent-neon tabular-nums">
              +{formatCurrencyBDT(festivalBonusPreview, language)}
            </span>
          </label>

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
