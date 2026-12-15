import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import toast from 'react-hot-toast';
import {
  Copy,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Printer,
  Share2,
  Sparkles,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BETONHISAB_ICON_SRC, BrandLogo } from './BrandLogo';
import { BottomSheet } from './BottomSheet';
import type { LanguagePref, WorkerProfile } from '../types/rmg';
import {
  formatCurrencyBDT,
  formatDateLocalized,
  formatNumberLocalized,
  toBengaliDigits,
} from '../utils/dateHelpers';
import {
  formatSettlementShareText,
  type FinalSettlementResult,
  type SeparationReason,
} from '../utils/finalSettlementEngine';
import {
  buildSettlementQrSvgData,
  maskCardValue,
  renderSettlementCardTo4kPng,
  resolveSettlementShareAppUrl,
  triggerPngBlobDownload,
  type HiddenSettlementFields,
  type SettlementCardFieldKey,
} from '../utils/settlementCardExport';

export interface LifetimeCareerStats {
  presentDays: number;
  totalOtHours: number;
  nightCount: number;
  snackCount: number;
  totalOtAndBillPay: number;
}

export interface SettlementResultCardProps {
  signatureKey: string;
  result: FinalSettlementResult;
  profile: WorkerProfile;
  companyName: string;
  designationLabel: string;
  joinDate: string;
  separationDate: string;
  tenureText: string;
  reason: SeparationReason;
  reasonLabel: string;
  lifetimeStats: LifetimeCareerStats;
  language: LanguagePref;
  onCopySummary: (hiddenFields: HiddenSettlementFields) => void;
  onPrint: () => void;
}

interface ProfileTileConfig {
  key: SettlementCardFieldKey;
  label: string;
  value: string;
  accent?: boolean;
}

export const SettlementResultCard: React.FC<SettlementResultCardProps> = ({
  signatureKey,
  result,
  profile,
  companyName,
  designationLabel,
  joinDate,
  separationDate,
  tenureText,
  reasonLabel,
  lifetimeStats,
  language,
  onCopySummary,
  onPrint,
}) => {
  const { t } = useTranslation();
  const exportNodeRef = useRef<HTMLDivElement | null>(null);

  const [hiddenFields, setHiddenFields] = useState<HiddenSettlementFields>({});
  const [isExporting4k, setIsExporting4k] = useState<boolean>(false);
  const [isShareSheetOpen, setIsShareSheetOpen] = useState<boolean>(false);
  const [isGeneratingPreview, setIsGeneratingPreview] = useState<boolean>(false);
  const [sharePreviewUrl, setSharePreviewUrl] = useState<string>('');
  const [shareCachedBlob, setShareCachedBlob] = useState<Blob | null>(null);
  const [isSharingNative, setIsSharingNative] = useState<boolean>(false);

  const shareAppUrl = resolveSettlementShareAppUrl(
    typeof window !== 'undefined' ? window.location.origin : ''
  );
  const displayShareUrl = shareAppUrl.replace(/^https?:\/\//, '');

  const qrSvg = useMemo(() => buildSettlementQrSvgData(shareAppUrl), [shareAppUrl]);

  // Invalidate cached preview whenever privacy toggles or underlying result change
  useEffect(() => {
    setSharePreviewUrl('');
    setShareCachedBlob(null);
  }, [hiddenFields, signatureKey, language]);

  const toggleField = (fieldKey: SettlementCardFieldKey) => {
    setHiddenFields((prev) => ({
      ...prev,
      [fieldKey]: !prev[fieldKey],
    }));
  };

  const generateExportAsset = useCallback(async () => {
    const node = exportNodeRef.current;
    if (!node) return null;
    return renderSettlementCardTo4kPng(node, { size: qrSvg.size, matrix: qrSvg.matrix });
  }, [qrSvg]);

  // Automatically render live 4K preview whenever Share sheet opens
  useEffect(() => {
    if (!isShareSheetOpen || sharePreviewUrl) return;
    let cancelled = false;
    setIsGeneratingPreview(true);

    const timer = window.setTimeout(async () => {
      try {
        const rendered = await generateExportAsset();
        if (!cancelled && rendered) {
          setSharePreviewUrl(rendered.dataUrl);
          setShareCachedBlob(rendered.blob);
        }
      } catch {
        if (!cancelled) {
          toast.error(t('settlement.imageExportErrorToast'));
        }
      } finally {
        if (!cancelled) {
          setIsGeneratingPreview(false);
        }
      }
    }, 60);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [generateExportAsset, isShareSheetOpen, sharePreviewUrl, t]);

  const exportFileName = `BetonHisab_Final_Settlement_4K.png`;

  const handleDownload4k = async () => {
    if (isExporting4k) return;
    setIsExporting4k(true);
    try {
      const blob =
        shareCachedBlob ??
        (await generateExportAsset())?.blob;
      if (!blob) {
        toast.error(t('settlement.imageExportErrorToast'));
        return;
      }
      triggerPngBlobDownload(blob, exportFileName);
      toast.success(t('settlement.imageSaved4kToast'));
    } catch {
      toast.error(t('settlement.imageExportErrorToast'));
    } finally {
      setIsExporting4k(false);
    }
  };

  const handleSaveFromShareSheet = async () => {
    if (isExporting4k) return;
    setIsExporting4k(true);
    try {
      let blob = shareCachedBlob;
      if (!blob) {
        const rendered = await generateExportAsset();
        if (rendered) {
          blob = rendered.blob;
          setSharePreviewUrl(rendered.dataUrl);
          setShareCachedBlob(rendered.blob);
        }
      }
      if (!blob) {
        toast.error(t('settlement.imageExportErrorToast'));
        return;
      }
      triggerPngBlobDownload(blob, exportFileName);
      toast.success(t('settlement.imageSaved4kToast'));
    } catch {
      toast.error(t('settlement.imageExportErrorToast'));
    } finally {
      setIsExporting4k(false);
    }
  };

  const formattedWorkerId = profile.worker_id
    ? language === 'bn'
      ? toBengaliDigits(profile.worker_id)
      : profile.worker_id
    : t('profile.notSet');

  const factoryDisplay = profile.branch ? `${companyName} · ${profile.branch}` : companyName;

  const genderDisplay =
    profile.gender === 'male'
      ? t('profile.genderMale')
      : profile.gender === 'female'
        ? t('profile.genderFemale')
        : t('profile.notSet');

  const bloodGroupDisplay = profile.blood_group || t('profile.notSet');
  const workerNameDisplay = profile.full_name || (language === 'bn' ? 'কর্মী' : 'Worker');
  const joinDateDisplay = formatDateLocalized(joinDate, language);
  const exitDateDisplay = formatDateLocalized(separationDate, language);

  const profileTiles: ProfileTileConfig[] = [
    { key: 'name', label: t('settlement.cardName'), value: workerNameDisplay },
    { key: 'factory', label: t('settlement.cardFactory'), value: factoryDisplay },
    { key: 'workerId', label: t('settlement.cardWorkerId'), value: formattedWorkerId },
    { key: 'role', label: t('settlement.cardRole'), value: designationLabel },
    { key: 'joinDate', label: t('settlement.cardJoinDate'), value: joinDateDisplay },
    { key: 'separationDate', label: t('settlement.cardExitDate'), value: exitDateDisplay },
    { key: 'gender', label: t('settlement.cardGender'), value: genderDisplay },
    { key: 'bloodGroup', label: t('settlement.cardBloodGroup'), value: bloodGroupDisplay },
  ];

  const lifetimeTiles: ProfileTileConfig[] = [
    {
      key: 'lifetimePresent',
      label: t('settlement.cardLifetimePresent'),
      value: t('settlement.cardDaysUnit', {
        count: formatNumberLocalized(lifetimeStats.presentDays, language),
      }),
      accent: true,
    },
    {
      key: 'lifetimeOtHours',
      label: t('settlement.cardLifetimeOt'),
      value: t('settlement.cardHoursUnit', {
        count: formatNumberLocalized(lifetimeStats.totalOtHours, language, 1),
      }),
      accent: true,
    },
    {
      key: 'lifetimeNights',
      label: t('settlement.cardLifetimeNights'),
      value: t('settlement.cardNightsUnit', {
        count: formatNumberLocalized(lifetimeStats.nightCount, language),
      }),
      accent: true,
    },
    {
      key: 'lifetimeOtPay',
      label: t('settlement.cardLifetimeOtPay'),
      value: formatCurrencyBDT(lifetimeStats.totalOtAndBillPay, language, 0),
      accent: true,
    },
  ];

  const handleNativeShareImage = async () => {
    if (isSharingNative) return;
    setIsSharingNative(true);
    try {
      let blob = shareCachedBlob;
      if (!blob) {
        const rendered = await generateExportAsset();
        if (rendered) {
          blob = rendered.blob;
          setSharePreviewUrl(rendered.dataUrl);
          setShareCachedBlob(rendered.blob);
        }
      }

      const shareText = formatSettlementShareText({
        workerName: workerNameDisplay,
        workerId: formattedWorkerId,
        companyName: factoryDisplay,
        roleLabel: designationLabel,
        genderLabel: genderDisplay,
        bloodGroup: bloodGroupDisplay,
        joinDate,
        separationDate,
        reasonLabel,
        result,
        language,
        hiddenFields,
        lifetimeStats,
      });

      if (blob && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const file = new File([blob], exportFileName, { type: 'image/png' });
        const canShareFiles =
          typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });

        if (canShareFiles) {
          try {
            await navigator.share({
              title: `${t('settlement.brandCardFullName')} · ${t('settlement.resultHeading')}`,
              text: shareText,
              files: [file],
            });
            toast.success(t('settlement.imageSharedToast'));
            return;
          } catch (err) {
            if (err instanceof Error && err.name === 'AbortError') {
              return;
            }
          }
        }

        try {
          await navigator.share({
            title: `${t('settlement.brandCardFullName')} · ${t('settlement.resultHeading')}`,
            text: `${shareText}\n\n${shareAppUrl}`,
          });
          toast.success(t('settlement.imageSharedToast'));
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') {
            return;
          }
        }
      }

      if (blob) {
        triggerPngBlobDownload(blob, exportFileName);
        toast.success(t('settlement.imageSaved4kToast'));
      }
      onCopySummary(hiddenFields);
    } catch {
      toast.error(t('settlement.imageExportErrorToast'));
    } finally {
      setIsSharingNative(false);
    }
  };

  const renderEyeButton = (fieldKey: SettlementCardFieldKey, label: string) => {
    const isHidden = Boolean(hiddenFields[fieldKey]);
    return (
      <button
        type="button"
        data-eye-toggle={fieldKey}
        onClick={() => toggleField(fieldKey)}
        aria-label={
          isHidden
            ? t('settlement.showFieldAria', { label })
            : t('settlement.hideFieldAria', { label })
        }
        aria-pressed={isHidden}
        title={
          isHidden
            ? t('settlement.showFieldAria', { label })
            : t('settlement.hideFieldAria', { label })
        }
        className={`print:hidden flex h-6 w-6 -mt-0.5 -mr-1 shrink-0 items-center justify-center rounded-lg transition-colors active:scale-90 ${
          isHidden
            ? 'bg-[#FF8A24]/18 text-[#FFB36B] hover:bg-[#FF8A24]/28'
            : 'text-white/55 hover:bg-white/12 hover:text-[#B8FF35]'
        }`}
      >
        {isHidden ? (
          <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
        ) : (
          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
        )}
      </button>
    );
  };

  const breakdownRows = [
    {
      label: t('settlement.serviceBenefitLine', {
        years: formatNumberLocalized(result.statutoryCompletedYears, language),
        days: formatNumberLocalized(result.serviceBenefitDaysPerYear, language),
      }),
      value: formatCurrencyBDT(result.serviceBenefitAmount, language, 0),
      tone: 'accent' as const,
      visible: true,
    },
    {
      label: t('settlement.noticePayLine', {
        days: formatNumberLocalized(result.noticePayDays, language),
      }),
      value: formatCurrencyBDT(result.noticePayAmount, language, 0),
      tone: 'accent' as const,
      visible: result.noticePayAmount > 0,
    },
    {
      label: t('settlement.leaveEncashmentLine', {
        days: formatNumberLocalized(result.leaveEncashmentDays, language, 1),
      }),
      value: formatCurrencyBDT(result.leaveEncashmentAmount, language, 0),
      tone: 'normal' as const,
      visible: true,
    },
    {
      label: t('settlement.pendingSalaryLine', {
        days: formatNumberLocalized(result.pendingWorkedDays, language),
      }),
      value: formatCurrencyBDT(result.pendingWagesAmount, language, 0),
      tone: 'normal' as const,
      visible: true,
    },
    {
      label: t('settlement.pendingOtLine', {
        hours: formatNumberLocalized(result.pendingOtHours, language, 1),
      }),
      value: formatCurrencyBDT(result.pendingOtAmount, language, 0),
      tone: 'normal' as const,
      visible: true,
    },
    {
      label: t('settlement.pendingBonusLabel'),
      value: formatCurrencyBDT(result.pendingAllowances, language, 0),
      tone: 'normal' as const,
      visible: result.pendingAllowances > 0,
    },
    {
      label: t('settlement.noticeDeductionLine', {
        days: formatNumberLocalized(result.resignationNoticeDeductionDays, language),
      }),
      value: `-${formatCurrencyBDT(result.resignationNoticeDeduction, language, 0)}`,
      tone: 'danger' as const,
      visible: result.resignationNoticeDeduction > 0,
    },
    {
      label: t('settlement.advanceDeductionLabel'),
      value: `-${formatCurrencyBDT(result.advanceDeduction, language, 0)}`,
      tone: 'danger' as const,
      visible: result.advanceDeduction > 0,
    },
  ].filter((row) => row.visible);

  return (
    <>
      <motion.div
        key={signatureKey}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28 }}
        className="relative z-10 space-y-4"
      >
        {/* Top Result Banner */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <span className="inline-flex items-center gap-1 rounded-lg border border-[#B8FF35]/35 bg-[#B8FF35]/12 px-2 py-0.5 text-[10.5px] font-extrabold text-[#B8FF35]">
              <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>{t('settlement.stepFinalBadge')}</span>
            </span>
            <span className="text-[11px] font-bold text-white/65 tabular-nums">
              {result.legalSectionRef}
            </span>
          </div>

          <div className="flex items-start justify-between gap-2 mt-2">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-[#B8FF35]">
                {t('settlement.resultHeading')}
              </p>
              <p
                data-field-value="netSettlement"
                className={`mt-1 text-3xl sm:text-4xl font-extrabold tabular-nums ${
                  hiddenFields.netSettlement ? 'tracking-widest text-white/45' : 'text-white'
                }`}
              >
                {maskCardValue(
                  formatCurrencyBDT(result.netSettlement, language, 0),
                  hiddenFields.netSettlement
                )}
              </p>
            </div>
            <div className="pt-0.5 shrink-0">
              {renderEyeButton('netSettlement', t('settlement.resultHeading'))}
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
            <span className="rounded-lg border border-white/12 bg-white/8 px-2 py-0.5 text-white/90">
              {reasonLabel}
            </span>
            <span className="rounded-lg border border-white/12 bg-white/8 px-2 py-0.5 text-[#B8FF35] tabular-nums">
              {tenureText || (language === 'bn' ? '০ দিন' : '0 days')}
            </span>
          </div>

          <p
            className={`mt-2.5 rounded-xl border px-3 py-2 text-[11.5px] font-semibold leading-relaxed ${
              !result.isValidRange
                ? 'border-[#FF4545]/45 bg-[#FF4545]/18 text-[#FFB4B4]'
                : result.serviceBenefitEligible
                  ? 'border-[#B8FF35]/40 bg-[#B8FF35]/14 text-[#D9FF8E]'
                  : 'border-[#FF8A24]/45 bg-[#FF8A24]/16 text-[#FFD09B]'
            }`}
          >
            {!result.isValidRange
              ? t('settlement.invalidDateRange')
              : result.serviceBenefitEligible
                ? t('settlement.eligibleSummary', {
                    years: formatNumberLocalized(result.statutoryCompletedYears, language),
                    days: formatNumberLocalized(result.serviceBenefitDaysPerYear, language),
                  })
                : t('settlement.under1YearNote')}
          </p>
        </div>

        {/* Privacy Eye Hint */}
        <div className="print:hidden flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] font-medium text-white/70">
          <Eye className="w-3.5 h-3.5 text-[#B8FF35] shrink-0" aria-hidden="true" />
          <span>{t('settlement.privacyEyeHint')}</span>
        </div>

        {/* Worker & Employment Identity Section */}
        <div className="space-y-2 border-t border-white/12 pt-3">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-white/75">
            {t('settlement.cardWorkerSection')}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {profileTiles.map(({ key, label, value }) => {
              const isHidden = Boolean(hiddenFields[key]);
              return (
                <div
                  key={key}
                  className="rounded-2xl border border-white/10 bg-white/[0.05] px-2.5 py-2 min-w-0"
                >
                  <div className="flex items-start justify-between gap-1">
                    <span className="text-[10px] font-bold text-white/55 leading-tight truncate">
                      {label}
                    </span>
                    {renderEyeButton(key, label)}
                  </div>
                  <p
                    data-field-value={key}
                    className={`mt-1 text-xs font-extrabold leading-snug tabular-nums break-words ${
                      isHidden ? 'tracking-widest text-white/45' : 'text-white'
                    }`}
                  >
                    {maskCardValue(value, isHidden)}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Lifetime Career Summary Section */}
        <div className="space-y-2 border-t border-white/12 pt-3">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#B8FF35]">
            {t('settlement.cardLifetimeSection')}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {lifetimeTiles.map(({ key, label, value }) => {
              const isHidden = Boolean(hiddenFields[key]);
              return (
                <div
                  key={key}
                  className="rounded-2xl border border-[#B8FF35]/20 bg-[#B8FF35]/[0.06] px-2.5 py-2 min-w-0"
                >
                  <div className="flex items-start justify-between gap-1">
                    <span className="text-[10px] font-bold text-white/65 leading-tight truncate">
                      {label}
                    </span>
                    {renderEyeButton(key, label)}
                  </div>
                  <p
                    data-field-value={key}
                    className={`mt-1 text-xs font-extrabold leading-snug tabular-nums ${
                      isHidden ? 'tracking-widest text-white/45' : 'text-[#D9FF8E]'
                    }`}
                  >
                    {maskCardValue(value, isHidden)}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Itemized Legal Breakdown */}
        <div className="space-y-2.5 border-t border-white/12 pt-3 text-xs sm:text-[13px] tabular-nums">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-white/75">
              {t('settlement.lawTag')}
            </span>
            {renderEyeButton('breakdown', t('settlement.lawTag'))}
          </div>

          {breakdownRows.map((row, idx) => (
            <div key={idx} className="flex items-center justify-between gap-2">
              <span
                className={row.tone === 'danger' ? 'text-[#FFA754]' : 'text-white/75'}
              >
                {row.label}
              </span>
              <span
                data-field-value="breakdown"
                className={`font-extrabold shrink-0 ${
                  hiddenFields.breakdown
                    ? 'tracking-widest text-white/45'
                    : row.tone === 'accent'
                      ? 'text-[#B8FF35]'
                      : row.tone === 'danger'
                        ? 'text-[#FF7B7B]'
                        : 'text-white'
                }`}
              >
                {maskCardValue(row.value, hiddenFields.breakdown)}
              </span>
            </div>
          ))}
        </div>

        {/* Bottom Binance/BingX-style Brand Promo + Real Scannable QR Code */}
        <div className="rounded-2xl border border-[#B8FF35]/28 bg-[#070A08]/95 p-3 flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-start gap-2">
              <BrandLogo size={28} glow className="mt-0.5" />
              <div className="min-w-0">
                <p className="text-xs sm:text-[13px] font-extrabold text-white leading-tight">
                  {t('settlement.brandCardFullName')}
                </p>
                <p className="mt-0.5 text-[10.5px] font-bold text-[#B8FF35] leading-snug">
                  {t('settlement.brandCardSlogan')}
                </p>
              </div>
            </div>
            <p className="text-[10px] text-white/75 leading-relaxed">
              {t('settlement.brandCardDesc')}
            </p>
          </div>

          <div className="shrink-0 flex flex-col items-center gap-1">
            <div className="rounded-xl border border-[#B8FF35]/55 bg-white p-1.5 shadow-sm">
              <svg
                role="img"
                aria-label={t('settlement.qrAlt')}
                viewBox={`-1 -1 ${qrSvg.size + 2} ${qrSvg.size + 2}`}
                className="h-14 w-14 sm:h-16 sm:w-16 block"
                shapeRendering="crispEdges"
              >
                <rect
                  x={-1}
                  y={-1}
                  width={qrSvg.size + 2}
                  height={qrSvg.size + 2}
                  fill="#FFFFFF"
                />
                <path d={qrSvg.pathData} fill="#090D0A" />
              </svg>
            </div>
            <span className="max-w-[78px] text-center text-[9px] font-extrabold text-[#B8FF35] leading-tight">
              {t('settlement.qrScanPrompt')}
            </span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="space-y-2 pt-1 print:hidden">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={isExporting4k}
              onClick={handleDownload4k}
              className="min-h-[46px] rounded-2xl liquid-neon-btn px-3 py-2.5 text-xs sm:text-[13px] font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-70"
            >
              {isExporting4k ? (
                <Loader2 className="w-4 h-4 shrink-0 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>
                {isExporting4k ? t('settlement.generating4kBtn') : t('settlement.download4kBtn')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setIsShareSheetOpen(true)}
              className="min-h-[46px] rounded-2xl border border-[#B8FF35]/45 bg-[#B8FF35]/15 hover:bg-[#B8FF35]/24 px-3 py-2.5 text-xs sm:text-[13px] font-extrabold text-[#B8FF35] flex items-center justify-center gap-1.5 active:scale-95 transition-all"
            >
              <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t('settlement.shareCardBtn')}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onCopySummary(hiddenFields)}
              className="min-h-[42px] rounded-2xl border border-white/18 bg-white/8 hover:bg-white/15 px-3 py-2 text-xs font-extrabold text-white flex items-center justify-center gap-1.5 active:scale-95 transition-all"
            >
              <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t('settlement.copySummaryBtn')}</span>
            </button>

            <button
              type="button"
              onClick={onPrint}
              className="min-h-[42px] rounded-2xl border border-white/18 bg-white/8 hover:bg-white/15 px-3 py-2 text-xs font-extrabold text-white flex items-center justify-center gap-1.5 active:scale-95 transition-all"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t('settlement.printBtn')}</span>
            </button>
          </div>
        </div>
      </motion.div>

      {/* Share & Save 4K Image Bottom Sheet */}
      <BottomSheet
        isOpen={isShareSheetOpen}
        onClose={() => setIsShareSheetOpen(false)}
        title={t('settlement.shareSheetTitle')}
        subtitle={t('settlement.shareSheetSubtitle')}
        historyId="settlement-share-card"
      >
        <div className="space-y-4">
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[#090D0A] p-2.5 overflow-hidden">
            {isGeneratingPreview && !sharePreviewUrl ? (
              <div className="py-16 flex flex-col items-center justify-center gap-3 text-center">
                <div className="relative flex h-14 w-14 items-center justify-center">
                  <span className="bh-orbit-ring absolute inset-0 rounded-full border-2 border-transparent border-t-[#B8FF35] border-r-[#75E900]" />
                  <BrandLogo size={28} glow />
                </div>
                <p className="text-xs font-bold text-[#B8FF35]">
                  {t('settlement.generating4kBtn')}
                </p>
              </div>
            ) : sharePreviewUrl ? (
              <img
                src={sharePreviewUrl}
                alt={t('settlement.shareSheetTitle')}
                className="w-full max-h-[48vh] object-contain rounded-xl mx-auto"
              />
            ) : null}
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={isExporting4k || isGeneratingPreview}
              onClick={handleSaveFromShareSheet}
              className="w-full min-h-[48px] rounded-2xl liquid-neon-btn px-4 py-3 text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-65"
            >
              {isExporting4k ? (
                <Loader2 className="w-4 h-4 shrink-0 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>{t('settlement.saveImage4kBtn')}</span>
            </button>

            <button
              type="button"
              disabled={isSharingNative || isGeneratingPreview}
              onClick={handleNativeShareImage}
              className="w-full min-h-[46px] rounded-2xl border border-[#75E900]/45 bg-[#090D0A] text-[#B8FF35] dark:bg-[#B8FF35]/14 px-4 py-2.5 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 hover:border-[#B8FF35] active:scale-95 transition-all disabled:opacity-65"
            >
              {isSharingNative ? (
                <Loader2 className="w-4 h-4 shrink-0 animate-spin" aria-hidden="true" />
              ) : (
                <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>{t('settlement.shareImageNativeBtn')}</span>
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onCopySummary(hiddenFields)}
                className="min-h-[42px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-3 py-2 text-xs font-extrabold text-[var(--text-primary)] flex items-center justify-center gap-1.5 active:scale-95 transition-all"
              >
                <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{t('settlement.copySummaryBtn')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsShareSheetOpen(false);
                  window.setTimeout(() => onPrint(), 150);
                }}
                className="min-h-[42px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-3 py-2 text-xs font-extrabold text-[var(--text-primary)] flex items-center justify-center gap-1.5 active:scale-95 transition-all"
              >
                <Printer className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{t('settlement.printBtn')}</span>
              </button>
            </div>
          </div>
        </div>
      </BottomSheet>

      {/* Off-Screen UHD 4K Poster Template (1080px base @ scale 2 = 2160px UHD 4K PNG, zero eye toggles, 100% inline hex styles) */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-10000px',
          top: 0,
          width: '1080px',
          pointerEvents: 'none',
          zIndex: -1,
        }}
      >
        <div
          id="settlement-4k-export-sheet"
          ref={exportNodeRef}
          style={{
            width: '1080px',
            backgroundColor: '#090D0A',
            backgroundImage:
              'radial-gradient(circle at 92% 8%, rgba(184, 255, 53, 0.20) 0%, rgba(9, 13, 10, 0) 42%), radial-gradient(circle at 8% 72%, rgba(117, 233, 0, 0.14) 0%, rgba(9, 13, 10, 0) 44%), linear-gradient(160deg, #090D0A 0%, #111812 52%, #080B09 100%)',
            color: '#FFFFFF',
            padding: '44px',
            borderRadius: '36px',
            border: '2px solid rgba(184, 255, 53, 0.38)',
            fontFamily: '"Hind Siliguri", Arial, sans-serif',
            letterSpacing: '0.01em',
          }}
        >
          {/* Poster Header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '20px',
              paddingBottom: '26px',
              borderBottom: '1px solid rgba(255, 255, 255, 0.14)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              <img
                src={BETONHISAB_ICON_SRC}
                alt="BetonHisab"
                crossOrigin="anonymous"
                style={{ width: '54px', height: '54px', objectFit: 'contain' }}
              />
              <div>
                <div
                  style={{
                    fontSize: '26px',
                    fontWeight: 800,
                    color: '#FFFFFF',
                    letterSpacing: '-0.02em',
                    lineHeight: 1.15,
                  }}
                >
                  Beton<span style={{ color: '#B8FF35' }}>Hisab</span>
                </div>
                <div
                  style={{
                    marginTop: '4px',
                    fontSize: '15px',
                    fontWeight: 700,
                    color: '#B8FF35',
                  }}
                >
                  {t('settlement.lawTag')}
                </div>
              </div>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div
                style={{
                  display: 'inline-block',
                  padding: '8px 16px',
                  borderRadius: '14px',
                  backgroundColor: 'rgba(184, 255, 53, 0.14)',
                  border: '1px solid rgba(184, 255, 53, 0.42)',
                  color: '#B8FF35',
                  fontSize: '15px',
                  fontWeight: 800,
                }}
              >
                {t('settlement.stepFinalBadge')}
              </div>
              <div
                style={{
                  marginTop: '8px',
                  fontSize: '15px',
                  fontWeight: 700,
                  color: 'rgba(255, 255, 255, 0.72)',
                }}
              >
                {result.legalSectionRef}
              </div>
            </div>
          </div>

          {/* Poster Hero Amount Banner */}
          <div
            style={{
              marginTop: '28px',
              padding: '32px',
              borderRadius: '28px',
              backgroundColor: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid rgba(184, 255, 53, 0.30)',
            }}
          >
            <div
              style={{
                fontSize: '18px',
                fontWeight: 800,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: '#B8FF35',
              }}
            >
              {t('settlement.resultHeading')}
            </div>

            <div
              style={{
                marginTop: '12px',
                marginBottom: '26px',
                fontSize: '64px',
                fontWeight: 800,
                lineHeight: 1.38,
                color: hiddenFields.netSettlement ? 'rgba(255, 255, 255, 0.48)' : '#FFFFFF',
                letterSpacing: hiddenFields.netSettlement ? '0.12em' : '0px',
              }}
            >
              {maskCardValue(
                formatCurrencyBDT(result.netSettlement, language, 0),
                hiddenFields.netSettlement
              )}
            </div>

            <div
              style={{
                marginTop: '10px',
                display: 'flex',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <span
                style={{
                  padding: '8px 16px',
                  borderRadius: '12px',
                  backgroundColor: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.16)',
                  fontSize: '16px',
                  fontWeight: 700,
                  color: '#FFFFFF',
                }}
              >
                {reasonLabel}
              </span>
              <span
                style={{
                  padding: '8px 16px',
                  borderRadius: '12px',
                  backgroundColor: 'rgba(184, 255, 53, 0.12)',
                  border: '1px solid rgba(184, 255, 53, 0.34)',
                  fontSize: '16px',
                  fontWeight: 800,
                  color: '#B8FF35',
                }}
              >
                {tenureText || (language === 'bn' ? '০ দিন' : '0 days')}
              </span>
            </div>

            <div
              style={{
                marginTop: '18px',
                padding: '14px 18px',
                borderRadius: '16px',
                backgroundColor: result.serviceBenefitEligible
                  ? 'rgba(184, 255, 53, 0.12)'
                  : 'rgba(255, 138, 36, 0.14)',
                border: result.serviceBenefitEligible
                  ? '1px solid rgba(184, 255, 53, 0.36)'
                  : '1px solid rgba(255, 138, 36, 0.42)',
                color: result.serviceBenefitEligible ? '#D9FF8E' : '#FFD09B',
                fontSize: '16px',
                fontWeight: 700,
                lineHeight: 1.5,
              }}
            >
              {!result.isValidRange
                ? t('settlement.invalidDateRange')
                : result.serviceBenefitEligible
                  ? t('settlement.eligibleSummary', {
                      years: formatNumberLocalized(result.statutoryCompletedYears, language),
                      days: formatNumberLocalized(result.serviceBenefitDaysPerYear, language),
                    })
                  : t('settlement.under1YearNote')}
            </div>
          </div>

          {/* Poster Section: Worker & Employment Identity */}
          <div style={{ marginTop: '28px' }}>
            <div
              style={{
                fontSize: '16px',
                fontWeight: 800,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: 'rgba(255, 255, 255, 0.78)',
                marginBottom: '14px',
              }}
            >
              {t('settlement.cardWorkerSection')}
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: '14px',
              }}
            >
              {profileTiles.map(({ key, label, value }) => {
                const isHidden = Boolean(hiddenFields[key]);
                return (
                  <div
                    key={key}
                    style={{
                      padding: '16px 20px',
                      borderRadius: '20px',
                      backgroundColor: 'rgba(255, 255, 255, 0.05)',
                      border: '1px solid rgba(255, 255, 255, 0.12)',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '14px',
                        fontWeight: 700,
                        color: 'rgba(255, 255, 255, 0.58)',
                      }}
                    >
                      {label}
                    </div>
                    <div
                      style={{
                        marginTop: '6px',
                        fontSize: '20px',
                        fontWeight: 800,
                        color: isHidden ? 'rgba(255, 255, 255, 0.45)' : '#FFFFFF',
                        letterSpacing: isHidden ? '0.14em' : 'normal',
                        lineHeight: 1.35,
                      }}
                    >
                      {maskCardValue(value, isHidden)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Poster Section: Lifetime Career Summary */}
          <div style={{ marginTop: '26px' }}>
            <div
              style={{
                fontSize: '16px',
                fontWeight: 800,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: '#B8FF35',
                marginBottom: '14px',
              }}
            >
              {t('settlement.cardLifetimeSection')}
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: '14px',
              }}
            >
              {lifetimeTiles.map(({ key, label, value }) => {
                const isHidden = Boolean(hiddenFields[key]);
                return (
                  <div
                    key={key}
                    style={{
                      padding: '16px 20px',
                      borderRadius: '20px',
                      backgroundColor: 'rgba(184, 255, 53, 0.07)',
                      border: '1px solid rgba(184, 255, 53, 0.26)',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '14px',
                        fontWeight: 700,
                        color: 'rgba(255, 255, 255, 0.68)',
                      }}
                    >
                      {label}
                    </div>
                    <div
                      style={{
                        marginTop: '6px',
                        fontSize: '22px',
                        fontWeight: 800,
                        color: isHidden ? 'rgba(255, 255, 255, 0.45)' : '#D9FF8E',
                        letterSpacing: isHidden ? '0.14em' : 'normal',
                        lineHeight: 1.3,
                      }}
                    >
                      {maskCardValue(value, isHidden)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Poster Section: Itemized Breakdown */}
          <div
            style={{
              marginTop: '26px',
              padding: '24px 26px',
              borderRadius: '24px',
              backgroundColor: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
            }}
          >
            {breakdownRows.map((row, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '16px',
                  paddingTop: idx === 0 ? '0px' : '12px',
                  paddingBottom: idx === breakdownRows.length - 1 ? '0px' : '12px',
                  borderBottom:
                    idx === breakdownRows.length - 1
                      ? 'none'
                      : '1px solid rgba(255, 255, 255, 0.08)',
                  fontSize: '18px',
                }}
              >
                <span
                  style={{
                    color: row.tone === 'danger' ? '#FFA754' : 'rgba(255, 255, 255, 0.80)',
                    fontWeight: 600,
                  }}
                >
                  {row.label}
                </span>
                <span
                  style={{
                    fontWeight: 800,
                    letterSpacing: hiddenFields.breakdown ? '0.14em' : 'normal',
                    color: hiddenFields.breakdown
                      ? 'rgba(255, 255, 255, 0.45)'
                      : row.tone === 'accent'
                        ? '#B8FF35'
                        : row.tone === 'danger'
                          ? '#FF7B7B'
                          : '#FFFFFF',
                  }}
                >
                  {maskCardValue(row.value, hiddenFields.breakdown)}
                </span>
              </div>
            ))}
          </div>

          {/* Poster Footer: Binance/BingX Brand Promo & Scannable QR Code */}
          <div
            style={{
              marginTop: '30px',
              padding: '24px 28px',
              borderRadius: '26px',
              backgroundColor: '#060807',
              border: '2px solid rgba(184, 255, 53, 0.34)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '28px',
            }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                <img
                  src={BETONHISAB_ICON_SRC}
                  alt="BetonHisab"
                  crossOrigin="anonymous"
                  style={{ width: '58px', height: '58px', objectFit: 'contain' }}
                />
                <div>
                  <div style={{ fontSize: '26px', fontWeight: 800, color: '#FFFFFF' }}>
                    {t('settlement.brandCardFullName')}
                  </div>
                  <div
                    style={{
                      marginTop: '3px',
                      fontSize: '17px',
                      fontWeight: 700,
                      color: '#B8FF35',
                    }}
                  >
                    {t('settlement.brandCardSlogan')}
                  </div>
                </div>
              </div>

              <div
                style={{
                  marginTop: '12px',
                  fontSize: '16px',
                  lineHeight: 1.55,
                  color: 'rgba(255, 255, 255, 0.78)',
                }}
              >
                {t('settlement.brandCardDesc')}
              </div>

              <div
                style={{
                  marginTop: '10px',
                  fontSize: '14px',
                  fontWeight: 700,
                  color: '#B8FF35',
                  letterSpacing: '0.02em',
                }}
              >
                {displayShareUrl}
              </div>
            </div>

            <div style={{ textAlign: 'center', flexShrink: 0 }}>
              <div
                style={{
                  padding: '12px',
                  borderRadius: '20px',
                  backgroundColor: '#FFFFFF',
                  border: '3px solid #B8FF35',
                  display: 'inline-block',
                }}
              >
                <div
                  id="settlement-4k-qr-slot"
                  role="img"
                  aria-label={t('settlement.qrAlt')}
                  style={{
                    width: `${qrSvg.size * 5}px`,
                    height: `${qrSvg.size * 5}px`,
                    backgroundColor: '#FFFFFF',
                    display: 'block',
                  }}
                />
              </div>
              <div
                style={{
                  marginTop: '8px',
                  maxWidth: '172px',
                  fontSize: '13px',
                  fontWeight: 800,
                  color: '#B8FF35',
                  lineHeight: 1.35,
                }}
              >
                {t('settlement.qrScanPrompt')}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
