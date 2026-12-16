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
  ShieldCheck,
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

interface StatCellConfig {
  key: SettlementCardFieldKey;
  label: string;
  value: string;
  highlight?: boolean;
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
  const [isExporting, setIsExporting] = useState<boolean>(false);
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

  const exportFileName = `BetonHisab_Final_Settlement_1080p.png`;

  const handleDownload1080p = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const blob = shareCachedBlob ?? (await generateExportAsset())?.blob;
      if (!blob) {
        toast.error(t('settlement.imageExportErrorToast'));
        return;
      }
      triggerPngBlobDownload(blob, exportFileName);
      toast.success(t('settlement.imageSaved4kToast'));
    } catch {
      toast.error(t('settlement.imageExportErrorToast'));
    } finally {
      setIsExporting(false);
    }
  };

  const handleSaveFromShareSheet = async () => {
    if (isExporting) return;
    setIsExporting(true);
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
      setIsExporting(false);
    }
  };

  const formattedWorkerId = profile.worker_id
    ? language === 'bn'
      ? toBengaliDigits(profile.worker_id)
      : profile.worker_id
    : t('profile.idNotSetShort');

  const factoryDisplay = profile.branch ? `${companyName} · ${profile.branch}` : companyName;

  const genderDisplay =
    profile.gender === 'male'
      ? t('profile.genderMale')
      : profile.gender === 'female'
        ? t('profile.genderFemale')
        : t('profile.notSet');

  const bloodGroupDisplay = profile.blood_group || t('profile.notSet');
  const workerNameDisplay = profile.full_name || (language === 'bn' ? 'কর্মী' : 'Worker');
  const avatarInitial = (workerNameDisplay.trim().charAt(0) || 'W').toUpperCase();
  const joinDateDisplay = formatDateLocalized(joinDate, language);
  const exitDateDisplay = formatDateLocalized(separationDate, language);
  const displayTenure = tenureText || (language === 'bn' ? '০ দিন' : '0 days');

  // Personal & service profile grid rendered inside the dedicated Profile Card
  const profileDetailsGrid: StatCellConfig[] = [
    { key: 'joinDate', label: t('settlement.cardJoinDate'), value: joinDateDisplay },
    { key: 'separationDate', label: t('settlement.cardExitDate'), value: exitDateDisplay },
    { key: 'gender', label: t('settlement.cardGender'), value: genderDisplay },
    { key: 'bloodGroup', label: t('settlement.cardBloodGroup'), value: bloodGroupDisplay },
  ];

  const lifetimeStatsCells: StatCellConfig[] = [
    {
      key: 'lifetimePresent',
      label: t('settlement.cardLifetimePresent'),
      value: t('settlement.cardDaysUnit', {
        count: formatNumberLocalized(lifetimeStats.presentDays, language),
      }),
    },
    {
      key: 'lifetimeOtHours',
      label: t('settlement.cardLifetimeOt'),
      value: t('settlement.cardHoursUnit', {
        count: formatNumberLocalized(lifetimeStats.totalOtHours, language, 1),
      }),
    },
    {
      key: 'lifetimeNights',
      label: t('settlement.cardLifetimeNights'),
      value: t('settlement.cardNightsUnit', {
        count: formatNumberLocalized(lifetimeStats.nightCount, language),
      }),
    },
    {
      key: 'lifetimeOtPay',
      label: t('settlement.cardLifetimeOtPay'),
      value: formatCurrencyBDT(lifetimeStats.totalOtAndBillPay, language, 0),
      highlight: true,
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
        className={`print:hidden inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md transition-colors active:scale-90 ${
          isHidden
            ? 'bg-[#FF8A24]/20 text-[#FFB36B] hover:bg-[#FF8A24]/30'
            : 'text-white/45 hover:bg-white/10 hover:text-[#39FF14]'
        }`}
      >
        {isHidden ? (
          <EyeOff className="w-3 h-3" aria-hidden="true" />
        ) : (
          <Eye className="w-3 h-3" aria-hidden="true" />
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

  const formattedNetAmount = formatCurrencyBDT(result.netSettlement, language, 0);
  const netEligibilityMessage = !result.isValidRange
    ? t('settlement.invalidDateRange')
    : result.serviceBenefitEligible
      ? t('settlement.eligibleSummary', {
          years: formatNumberLocalized(result.statutoryCompletedYears, language),
          days: formatNumberLocalized(result.serviceBenefitDaysPerYear, language),
        })
      : t('settlement.under1YearNote');

  return (
    <>
      <motion.div
        key={signatureKey}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28 }}
        className="relative z-10"
      >
        {/* Main Settlement Card Canvas */}
        <div className="relative overflow-hidden bg-[#0B0D0E] text-white">
          {/* Large Sweeping BetonHisab Logo Watermark (Top-Right across Middle as drawn by user) */}
          <img
            src={BETONHISAB_ICON_SRC}
            alt=""
            aria-hidden="true"
            className="pointer-events-none select-none absolute -right-24 -top-10 h-[430px] w-[430px] sm:h-[470px] sm:w-[470px] object-contain opacity-[0.095] -rotate-12"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-[#39FF14]/[0.07] blur-3xl"
          />

          <div className="relative z-10 p-5 space-y-5">
            {/* 1. TOP SECTION: Dedicated Worker Profile Card (Matches Profile Section DigitalIdCard Design) */}
            <div
              className="relative overflow-hidden rounded-2xl border border-[#B8FF35]/30 p-4 shadow-[0_14px_34px_-14px_rgba(0,0,0,0.75)]"
              style={{
                background:
                  'radial-gradient(120% 100% at 92% 6%, rgba(184, 255, 53, 0.20) 0%, rgba(117, 233, 0, 0.05) 38%, rgba(9, 13, 10, 0) 68%), linear-gradient(160deg, rgba(22, 31, 24, 0.84) 0%, rgba(9, 13, 10, 0.80) 58%, rgba(12, 18, 14, 0.84) 100%)',
              }}
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-[#B8FF35]/15 blur-2xl"
              />

              {/* Profile Card Top Row: Verified RMG ID Badge + Final Result Ref */}
              <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8FF35]/35 bg-[#B8FF35]/14 px-2.5 py-1 text-[11px] font-bold text-[#B8FF35]">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{t('profile.verifiedWorker')}</span>
                </div>

                <span className="text-[10.5px] font-bold text-white/65 tabular-nums">
                  {t('settlement.stepFinalBadge')}
                </span>
              </div>

              {/* Profile Card Middle Row: Squircle Avatar + Identity */}
              <div className="relative z-10 mt-3.5 flex items-center gap-3.5">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-[#B8FF35] bg-[#141A16] text-xl font-extrabold text-white shadow-inner">
                  {profile.photo_url && !hiddenFields.name ? (
                    <img
                      src={profile.photo_url}
                      alt={workerNameDisplay}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span>{hiddenFields.name ? '-' : avatarInitial}</span>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <h3
                      data-field-value="name"
                      className={`truncate text-base sm:text-lg font-extrabold leading-snug ${
                        hiddenFields.name ? 'tracking-widest text-white/45' : 'text-white'
                      }`}
                    >
                      {maskCardValue(workerNameDisplay, hiddenFields.name)}
                    </h3>
                    {renderEyeButton('name', t('settlement.cardName'))}
                  </div>

                  <div className="flex flex-wrap items-center gap-1 text-xs font-bold text-[#B8FF35] tabular-nums">
                    <span
                      data-field-value="role"
                      className={hiddenFields.role ? 'tracking-widest text-white/45' : ''}
                    >
                      {maskCardValue(designationLabel, hiddenFields.role)}
                    </span>
                    {renderEyeButton('role', t('settlement.cardRole'))}
                    <span className="text-white/40" aria-hidden="true">
                      ·
                    </span>
                    <span
                      data-field-value="workerId"
                      className={hiddenFields.workerId ? 'tracking-widest text-white/45' : ''}
                    >
                      {maskCardValue(formattedWorkerId, hiddenFields.workerId)}
                    </span>
                    {renderEyeButton('workerId', t('settlement.cardWorkerId'))}
                  </div>

                  <div className="flex items-start gap-1.5 text-xs text-white/75">
                    <span
                      data-field-value="factory"
                      className={`leading-snug break-words ${hiddenFields.factory ? 'tracking-widest text-white/45' : ''}`}
                    >
                      {maskCardValue(factoryDisplay, hiddenFields.factory)}
                    </span>
                    {renderEyeButton('factory', t('settlement.cardFactory'))}
                  </div>
                </div>
              </div>

              {/* Profile Card Bottom Details Row (Matching DigitalIdCard Grade / Join Date Grid) */}
              <div className="relative z-10 mt-3.5 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-white/12 pt-3">
                {profileDetailsGrid.map(({ key, label, value }) => {
                  const isHidden = Boolean(hiddenFields[key]);
                  return (
                    <div key={key} className="min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-white/55">
                          {label}
                        </span>
                        {renderEyeButton(key, label)}
                      </div>
                      <p
                        data-field-value={key}
                        className={`mt-0.5 truncate text-xs font-semibold tabular-nums ${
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

            {/* 2. MIDDLE SECTION: Lifetime Career Summary & Legal Breakdown */}
            <div className="space-y-4 pt-1">
              <div>
                <p className="text-[11px] font-bold text-white/55 mb-2.5">
                  {t('settlement.cardLifetimeSection')}
                </p>
                <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                  {lifetimeStatsCells.map(({ key, label, value, highlight }) => {
                    const isHidden = Boolean(hiddenFields[key]);
                    return (
                      <div key={key} className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="truncate text-[11px] font-medium text-white/50">
                            {label}
                          </span>
                          {renderEyeButton(key, label)}
                        </div>
                        <p
                          data-field-value={key}
                          className={`mt-0.5 text-sm font-extrabold leading-snug tabular-nums ${
                            isHidden
                              ? 'tracking-widest text-white/45'
                              : highlight
                                ? 'text-[#B8FF35]'
                                : 'text-white'
                          }`}
                        >
                          {maskCardValue(value, isHidden)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Clean Hairline Itemized Breakdown */}
              <div className="border-t border-white/10 pt-3 space-y-2 text-xs tabular-nums">
                <div className="flex items-center justify-between gap-2 pb-1">
                  <span className="text-[11px] font-bold text-white/55">
                    {t('settlement.lawTag')}
                  </span>
                  {renderEyeButton('breakdown', t('settlement.lawTag'))}
                </div>

                {breakdownRows.map((row, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-3 py-0.5">
                    <span className={row.tone === 'danger' ? 'text-[#FFA754]' : 'text-white/70'}>
                      {row.label}
                    </span>
                    <span
                      data-field-value="breakdown"
                      className={`font-bold shrink-0 ${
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
            </div>

            {/* 3. LOWER-FOCAL SECTION (Directly ABOVE BetonHisab Branding): Estimated Net Final Settlement */}
            <div className="border-t border-white/12 pt-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-white/80">
                    {t('settlement.resultHeading')}
                  </span>
                  {renderEyeButton('netSettlement', t('settlement.resultHeading'))}
                </div>
                <span className="text-[11px] font-semibold text-white/50 tabular-nums">
                  {result.legalSectionRef}
                </span>
              </div>

              <p
                data-field-value="netSettlement"
                className={`text-3xl sm:text-[36px] font-extrabold leading-tight tracking-tight tabular-nums ${
                  hiddenFields.netSettlement ? 'tracking-widest text-white/45' : 'text-[#39FF14]'
                }`}
              >
                {maskCardValue(formattedNetAmount, hiddenFields.netSettlement)}
              </p>

              <p className="text-xs font-semibold text-white/80 tabular-nums">
                <span>{reasonLabel}</span>
                <span className="mx-2 text-white/35" aria-hidden="true">
                  |
                </span>
                <span className="text-[#B8FF35]">{displayTenure}</span>
              </p>

              <p
                className={`text-[11.5px] leading-relaxed ${
                  !result.isValidRange
                    ? 'text-[#FF9E9E]'
                    : result.serviceBenefitEligible
                      ? 'text-[#B8FF35]/90'
                      : 'text-[#FFC98B]'
                }`}
              >
                {netEligibilityMessage}
              </p>
            </div>
          </div>

          {/* 4. BOTTOM DOCK: Clean English-Only BetonHisab Branding + Concise Scannable QR Code */}
          <div className="relative z-10 border-t border-white/10 bg-[#050706] px-5 py-4 flex items-center justify-between gap-3.5">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2">
                <BrandLogo size={26} glow />
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-white leading-tight tracking-tight">
                    Beton<span className="text-[#B8FF35]">Hisab</span>
                  </p>
                  <p className="mt-0.5 text-[10.5px] font-bold text-[#B8FF35] leading-snug">
                    {t('settlement.brandCardSlogan')}
                  </p>
                </div>
              </div>
              <p className="text-[10px] text-white/60 leading-relaxed">
                {t('settlement.brandCardDesc')}
              </p>
              <p className="text-[10px] font-semibold text-[#B8FF35]/85 truncate">
                {displayShareUrl}
              </p>
            </div>

            <div className="shrink-0 flex flex-col items-center gap-1">
              <div className="rounded-xl bg-white p-1.5 shadow-sm">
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
              <span className="text-center text-[9.5px] font-bold text-white/70 leading-tight whitespace-nowrap">
                {t('settlement.qrScanPrompt')}
              </span>
            </div>
          </div>
        </div>

        {/* Interactive Controls Outside the Card Frame */}
        <div className="print:hidden border-t border-white/10 bg-[#0D120E] px-5 py-4 space-y-2.5">
          <div className="flex items-center gap-2 text-[11px] font-medium text-white/65">
            <Eye className="w-3.5 h-3.5 text-[#B8FF35] shrink-0" aria-hidden="true" />
            <span>{t('settlement.privacyEyeHint')}</span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={isExporting}
              onClick={handleDownload1080p}
              className="min-h-[46px] rounded-2xl liquid-neon-btn px-3 py-2.5 text-xs sm:text-[13px] font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-70"
            >
              {isExporting ? (
                <Loader2 className="w-4 h-4 shrink-0 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>
                {isExporting ? t('settlement.generating4kBtn') : t('settlement.download4kBtn')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setIsShareSheetOpen(true)}
              className="min-h-[46px] rounded-2xl border border-[#B8FF35]/45 bg-[#B8FF35]/14 hover:bg-[#B8FF35]/24 px-3 py-2.5 text-xs sm:text-[13px] font-extrabold text-[#B8FF35] flex items-center justify-center gap-1.5 active:scale-95 transition-all"
            >
              <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t('settlement.shareCardBtn')}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onCopySummary(hiddenFields)}
              className="min-h-[42px] rounded-2xl border border-white/15 bg-white/[0.06] hover:bg-white/12 px-3 py-2 text-xs font-extrabold text-white flex items-center justify-center gap-1.5 active:scale-95 transition-all"
            >
              <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t('settlement.copySummaryBtn')}</span>
            </button>

            <button
              type="button"
              onClick={onPrint}
              className="min-h-[42px] rounded-2xl border border-white/15 bg-white/[0.06] hover:bg-white/12 px-3 py-2 text-xs font-extrabold text-white flex items-center justify-center gap-1.5 active:scale-95 transition-all"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t('settlement.printBtn')}</span>
            </button>
          </div>
        </div>
      </motion.div>

      {/* Share & Save 1080p Image Bottom Sheet */}
      <BottomSheet
        isOpen={isShareSheetOpen}
        onClose={() => setIsShareSheetOpen(false)}
        title={t('settlement.shareSheetTitle')}
        subtitle={t('settlement.shareSheetSubtitle')}
        historyId="settlement-share-card"
      >
        <div className="space-y-4">
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[#0B0D0E] p-2.5 overflow-hidden">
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
                className="w-full max-h-[52vh] object-contain rounded-xl mx-auto"
              />
            ) : null}
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={isExporting || isGeneratingPreview}
              onClick={handleSaveFromShareSheet}
              className="w-full min-h-[48px] rounded-2xl liquid-neon-btn px-4 py-3 text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-65"
            >
              {isExporting ? (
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

      {/* Off-Screen 1080p Poster Template (1080px base @ scale 1 = 1080p crisp PNG, zero eye toggles, 100% inline styles) */}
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
            position: 'relative',
            overflow: 'hidden',
            width: '1080px',
            backgroundColor: '#0B0D0E',
            backgroundImage:
              'radial-gradient(circle at 92% 6%, rgba(57, 255, 20, 0.08) 0%, rgba(11, 13, 14, 0) 44%), linear-gradient(175deg, #0D100F 0%, #0B0D0E 65%, #070908 100%)',
            color: '#FFFFFF',
            borderRadius: '36px',
            border: '1.5px solid rgba(255, 255, 255, 0.12)',
            fontFamily: '"Hind Siliguri", Arial, sans-serif',
            letterSpacing: '0.01em',
          }}
        >
          {/* Large Sweeping BetonHisab Logo Watermark (Top-Right across Middle matching user blue curve) */}
          <img
            src={BETONHISAB_ICON_SRC}
            alt=""
            crossOrigin="anonymous"
            style={{
              position: 'absolute',
              top: '-35px',
              right: '-145px',
              width: '840px',
              height: '840px',
              objectFit: 'contain',
              opacity: 0.095,
              transform: 'rotate(-14deg)',
              pointerEvents: 'none',
              zIndex: 0,
            }}
          />

          {/* Main Content Padding Layer */}
          <div style={{ position: 'relative', zIndex: 1, padding: '44px 48px 40px 48px' }}>
            {/* 1. TOP SECTION: Dedicated Worker Profile Card (Matches DigitalIdCard Design) */}
            <div
              style={{
                position: 'relative',
                overflow: 'hidden',
                borderRadius: '28px',
                border: '1.5px solid rgba(184, 255, 53, 0.32)',
                padding: '30px 34px',
                backgroundColor: 'rgba(18, 26, 20, 0.80)',
                backgroundImage:
                  'radial-gradient(120% 100% at 92% 6%, rgba(184, 255, 53, 0.20) 0%, rgba(117, 233, 0, 0.05) 38%, rgba(9, 13, 10, 0) 68%), linear-gradient(160deg, rgba(22, 31, 24, 0.86) 0%, rgba(9, 13, 10, 0.82) 58%, rgba(12, 18, 14, 0.86) 100%)',
              }}
            >
              {/* Profile Card Top Badge Row */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '16px',
                }}
              >
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '4px 16px 10px 16px',
                    borderRadius: '14px',
                    border: '1px solid rgba(184, 255, 53, 0.38)',
                    backgroundColor: 'rgba(184, 255, 53, 0.14)',
                    color: '#B8FF35',
                    fontSize: '16px',
                    fontWeight: 700,
                    lineHeight: 1.15,
                  }}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#B8FF35"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={{ marginTop: '3px', flexShrink: 0 }}
                    aria-hidden="true"
                  >
                    <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
                    <path d="m9 12 2 2 4-4" />
                  </svg>
                  <span>{t('profile.verifiedWorker')}</span>
                </div>

                <div
                  style={{
                    fontSize: '16px',
                    fontWeight: 700,
                    color: 'rgba(255, 255, 255, 0.68)',
                  }}
                >
                  {t('settlement.stepFinalBadge')}
                </div>
              </div>

              {/* Profile Card Middle Identity Row */}
              <div
                style={{
                  marginTop: '24px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '22px',
                }}
              >
                <div
                  style={{
                    width: '92px',
                    height: '92px',
                    borderRadius: '22px',
                    overflow: 'hidden',
                    border: '2.5px solid #B8FF35',
                    backgroundColor: '#141A16',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '34px',
                    fontWeight: 800,
                    lineHeight: 1,
                    paddingBottom: '12px',
                    color: '#FFFFFF',
                    flexShrink: 0,
                  }}
                >
                  {profile.photo_url && !hiddenFields.name ? (
                    <img
                      src={profile.photo_url}
                      alt={workerNameDisplay}
                      crossOrigin="anonymous"
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    <span>{hiddenFields.name ? '-' : avatarInitial}</span>
                  )}
                </div>

                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontSize: '33px',
                      fontWeight: 800,
                      lineHeight: 1.25,
                      color: hiddenFields.name ? 'rgba(255, 255, 255, 0.45)' : '#FFFFFF',
                      letterSpacing: hiddenFields.name ? '0.12em' : '-0.01em',
                    }}
                  >
                    {maskCardValue(workerNameDisplay, hiddenFields.name)}
                  </div>

                  <div
                    style={{
                      marginTop: '6px',
                      fontSize: '20px',
                      fontWeight: 700,
                      color: '#B8FF35',
                      lineHeight: 1.35,
                    }}
                  >
                    <span
                      style={{
                        color: hiddenFields.role ? 'rgba(255, 255, 255, 0.45)' : '#B8FF35',
                      }}
                    >
                      {maskCardValue(designationLabel, hiddenFields.role)}
                    </span>
                    <span style={{ margin: '0 10px', color: 'rgba(255, 255, 255, 0.40)' }}>·</span>
                    <span
                      style={{
                        color: hiddenFields.workerId ? 'rgba(255, 255, 255, 0.45)' : '#B8FF35',
                      }}
                    >
                      {maskCardValue(formattedWorkerId, hiddenFields.workerId)}
                    </span>
                  </div>

                  <div
                    style={{
                      marginTop: '6px',
                      fontSize: '19px',
                      fontWeight: 500,
                      color: hiddenFields.factory
                        ? 'rgba(255, 255, 255, 0.45)'
                        : 'rgba(255, 255, 255, 0.78)',
                    }}
                  >
                    {maskCardValue(factoryDisplay, hiddenFields.factory)}
                  </div>
                </div>
              </div>

              {/* Profile Card Bottom Metadata Row */}
              <div
                style={{
                  marginTop: '24px',
                  paddingTop: '22px',
                  borderTop: '1px solid rgba(255, 255, 255, 0.14)',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                  gap: '20px',
                }}
              >
                {profileDetailsGrid.map(({ key, label, value }) => {
                  const isHidden = Boolean(hiddenFields[key]);
                  return (
                    <div key={key}>
                      <div
                        style={{
                          fontSize: '14px',
                          fontWeight: 600,
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em',
                          color: 'rgba(255, 255, 255, 0.56)',
                        }}
                      >
                        {label}
                      </div>
                      <div
                        style={{
                          marginTop: '6px',
                          fontSize: '19px',
                          fontWeight: 700,
                          lineHeight: 1.35,
                          color: isHidden ? 'rgba(255, 255, 255, 0.45)' : '#FFFFFF',
                          letterSpacing: isHidden ? '0.12em' : 'normal',
                        }}
                      >
                        {maskCardValue(value, isHidden)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 2. MIDDLE SECTION: Lifetime Career Summary */}
            <div style={{ marginTop: '34px' }}>
              <div
                style={{
                  fontSize: '17px',
                  fontWeight: 700,
                  color: 'rgba(255, 255, 255, 0.62)',
                  marginBottom: '18px',
                }}
              >
                {t('settlement.cardLifetimeSection')}
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                  gap: '24px',
                }}
              >
                {lifetimeStatsCells.map(({ key, label, value, highlight }) => {
                  const isHidden = Boolean(hiddenFields[key]);
                  return (
                    <div key={key}>
                      <div
                        style={{
                          fontSize: '15px',
                          fontWeight: 500,
                          color: 'rgba(255, 255, 255, 0.52)',
                        }}
                      >
                        {label}
                      </div>
                      <div
                        style={{
                          marginTop: '8px',
                          fontSize: '25px',
                          fontWeight: 800,
                          lineHeight: 1.25,
                          color: isHidden
                            ? 'rgba(255, 255, 255, 0.45)'
                            : highlight
                              ? '#B8FF35'
                              : '#FFFFFF',
                          letterSpacing: isHidden ? '0.12em' : 'normal',
                        }}
                      >
                        {maskCardValue(value, isHidden)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Clean Hairline Legal Breakdown */}
            <div
              style={{
                marginTop: '30px',
                paddingTop: '24px',
                borderTop: '1px solid rgba(255, 255, 255, 0.10)',
              }}
            >
              <div
                style={{
                  fontSize: '16px',
                  fontWeight: 700,
                  color: 'rgba(255, 255, 255, 0.56)',
                  marginBottom: '14px',
                }}
              >
                {t('settlement.lawTag')}
              </div>

              {breakdownRows.map((row, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '20px',
                    paddingTop: idx === 0 ? '4px' : '11px',
                    paddingBottom: idx === breakdownRows.length - 1 ? '4px' : '11px',
                    borderBottom:
                      idx === breakdownRows.length - 1
                        ? 'none'
                        : '1px solid rgba(255, 255, 255, 0.06)',
                    fontSize: '20px',
                  }}
                >
                  <span
                    style={{
                      color: row.tone === 'danger' ? '#FFA754' : 'rgba(255, 255, 255, 0.74)',
                      fontWeight: 500,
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

            {/* 3. LOWER-FOCAL SECTION (Directly ABOVE BetonHisab Branding): Estimated Net Final Settlement */}
            <div
              style={{
                marginTop: '34px',
                paddingTop: '28px',
                borderTop: '1px solid rgba(255, 255, 255, 0.14)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '16px',
                }}
              >
                <div
                  style={{
                    fontSize: '21px',
                    fontWeight: 700,
                    color: 'rgba(255, 255, 255, 0.85)',
                  }}
                >
                  {t('settlement.resultHeading')}
                </div>
                <div
                  style={{
                    fontSize: '15px',
                    fontWeight: 600,
                    color: 'rgba(255, 255, 255, 0.54)',
                  }}
                >
                  {result.legalSectionRef}
                </div>
              </div>

              <div
                style={{
                  marginTop: '10px',
                  paddingBottom: '8px',
                  fontSize: '74px',
                  fontWeight: 800,
                  lineHeight: 1.38,
                  color: hiddenFields.netSettlement ? 'rgba(255, 255, 255, 0.45)' : '#39FF14',
                  letterSpacing: hiddenFields.netSettlement ? '0.12em' : '-0.01em',
                }}
              >
                {maskCardValue(formattedNetAmount, hiddenFields.netSettlement)}
              </div>

              <div
                style={{
                  marginTop: '22px',
                  fontSize: '20px',
                  fontWeight: 700,
                  color: 'rgba(255, 255, 255, 0.88)',
                }}
              >
                <span>{reasonLabel}</span>
                <span style={{ margin: '0 14px', color: 'rgba(255, 255, 255, 0.35)' }}>|</span>
                <span style={{ color: '#B8FF35' }}>{displayTenure}</span>
              </div>

              <div
                style={{
                  marginTop: '12px',
                  fontSize: '17px',
                  fontWeight: 600,
                  lineHeight: 1.55,
                  color: !result.isValidRange
                    ? '#FF9E9E'
                    : result.serviceBenefitEligible
                      ? 'rgba(184, 255, 53, 0.90)'
                      : '#FFC98B',
                }}
              >
                {netEligibilityMessage}
              </div>
            </div>
          </div>

          {/* 4. BOTTOM DOCK: Clean English-Only BetonHisab Branding + Concise QR Code */}
          <div
            style={{
              position: 'relative',
              zIndex: 1,
              backgroundColor: '#050706',
              borderTop: '1px solid rgba(255, 255, 255, 0.10)',
              padding: '32px 48px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '32px',
            }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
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
                      fontSize: '30px',
                      fontWeight: 800,
                      color: '#FFFFFF',
                      lineHeight: 1.15,
                      letterSpacing: '-0.02em',
                    }}
                  >
                    Beton<span style={{ color: '#B8FF35' }}>Hisab</span>
                  </div>
                  <div
                    style={{
                      marginTop: '4px',
                      fontSize: '18px',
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
                  fontSize: '17px',
                  lineHeight: 1.5,
                  color: 'rgba(255, 255, 255, 0.72)',
                }}
              >
                {t('settlement.brandCardDesc')}
              </div>

              <div
                style={{
                  marginTop: '10px',
                  fontSize: '15px',
                  fontWeight: 700,
                  color: 'rgba(184, 255, 53, 0.88)',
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
                  marginTop: '10px',
                  fontSize: '14px',
                  fontWeight: 700,
                  color: 'rgba(255, 255, 255, 0.72)',
                  lineHeight: 1.25,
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
