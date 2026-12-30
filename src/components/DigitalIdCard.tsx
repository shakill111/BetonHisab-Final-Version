import React, { useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Camera, Check, Copy, Droplets, Eye, Share2, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { resolveDesignationLabel } from '../data/rmgReference';
import type { LanguagePref, WorkerProfile } from '../types/rmg';
import { isValidPublicUserId } from '../utils/accountSecurityHelpers';
import { formatDateLocalized, toBengaliDigits } from '../utils/dateHelpers';
import {
  type ProfileSaveResult,
  isSafeImageUrl,
  isValidPhotoFileType,
} from '../utils/profileValidation';
import { APP_BADGE_ON_DARK_TONES } from '../utils/badgeStyles';

interface DigitalIdCardProps {
  profile: WorkerProfile;
  companyName: string;
  gradeName: string;
  language: LanguagePref;
  isDemo?: boolean;
  publicId?: string | null;
  onUpdatePhoto?: (photoUrl: string) => Promise<ProfileSaveResult | void>;
}

function buildQrMatrix(seedText: string): boolean[][] {
  const size = 11;
  const matrix: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      // Top-left, top-right, bottom-left 3x3 finder patterns
      const inTopLeft = r < 3 && c < 3;
      const inTopRight = r < 3 && c >= size - 3;
      const inBottomLeft = r >= size - 3 && c < 3;

      if (inTopLeft || inTopRight || inBottomLeft) {
        const lr = r >= size - 3 ? r - (size - 3) : r;
        const lc = c >= size - 3 ? c - (size - 3) : c;
        matrix[r][c] = !(lr === 1 && lc === 1);
      } else {
        const bitHash = Math.imul(hash ^ (r * 31 + c * 17), 2654435761) >>> 0;
        matrix[r][c] = (bitHash & 1) === 1;
      }
    }
  }
  return matrix;
}

function buildBarcodeWidths(seedText: string): number[] {
  const widths: number[] = [];
  let hash = 5381;
  for (let i = 0; i < seedText.length; i++) {
    hash = (hash * 33) ^ seedText.charCodeAt(i);
  }
  for (let i = 0; i < 24; i++) {
    const val = Math.abs((hash >> (i % 16)) + i * 7) % 3;
    widths.push(val === 0 ? 1.5 : val === 1 ? 2.5 : 3.5);
  }
  return widths;
}

export const DigitalIdCard: React.FC<DigitalIdCardProps> = ({
  profile,
  companyName,
  gradeName,
  language,
  isDemo = false,
  publicId = null,
  onUpdatePhoto,
}) => {
  const { t } = useTranslation();
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [copiedPublicId, setCopiedPublicId] = useState(false);

  const validPublicId = !isDemo && isValidPublicUserId(publicId) ? publicId.trim() : null;
  const formattedPublicId = validPublicId
    ? language === 'bn'
      ? toBengaliDigits(validPublicId)
      : validPublicId
    : null;

  const handleCopyPublicId = async () => {
    if (!validPublicId) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(validPublicId);
      }
      setCopiedPublicId(true);
      toast.success(t('profile.publicIdCopiedToast'));
      window.setTimeout(() => setCopiedPublicId(false), 1800);
    } catch {
      toast.success(t('profile.publicIdCopiedToast'));
    }
  };

  const qrMatrix = useMemo(
    () => buildQrMatrix(`${profile.worker_id}-${profile.full_name}`),
    [profile.full_name, profile.worker_id]
  );

  const barcodeWidths = useMemo(
    () => buildBarcodeWidths(profile.worker_id || 'RMG-PASS'),
    [profile.worker_id]
  );

  const displayWorkerId = profile.worker_id
    ? language === 'bn'
      ? toBengaliDigits(profile.worker_id)
      : profile.worker_id
    : t('profile.idNotSetShort');

  const designationLabel = resolveDesignationLabel(
    profile.designation,
    profile.grade_id,
    language,
    profile.employment_category
  );
  const displayDesignation = designationLabel || t('profile.notSet');
  const hasSafePhoto = isSafeImageUrl(profile.photo_url);
  const isEmployeeCategory = profile.employment_category === 'employee';

  const initial = (profile.full_name.trim().charAt(0) || 'W').toUpperCase();

  const handleShare = async () => {
    const shareText = [
      `${profile.full_name}`,
      `${t('profile.workerId')}: ${profile.worker_id || t('profile.notSet')}`,
      `${t('profile.designationLabel')}: ${displayDesignation}`,
      ...(profile.gender
        ? [`${t('profile.genderLabel')}: ${t(profile.gender === 'male' ? 'profile.genderMale' : 'profile.genderFemale')}`]
        : []),
      ...(profile.blood_group ? [`${t('profile.bloodGroupLabel')}: ${profile.blood_group}`] : []),
      `${t('profile.factory')}: ${profile.branch ? `${companyName} (${profile.branch})` : companyName}`,
      `${t('profile.grade')}: ${gradeName}`,
      `${t('profile.joinDate')}: ${formatDateLocalized(profile.join_date, language)}`,
    ].join('\n');

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${t('appName')} · ${t('profile.idCardTitle')}`,
          text: shareText,
        });
        toast.success(t('profile.shareIdSuccess'));
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareText);
      }
      toast.success(t('profile.shareIdCopied'));
    } catch {
      toast.success(t('profile.shareIdCopied'));
    }
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUpdatePhoto) return;
    if (!isValidPhotoFileType(file.type)) {
      toast.error(t('profile.invalidPhotoTypeError'));
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      toast.error(t('profile.docTooLargeError'));
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        if (!isSafeImageUrl(reader.result)) {
          toast.error(t('profile.invalidPhotoTypeError'));
          return;
        }
        const res = await onUpdatePhoto(reader.result);
        if (res && (res.status === 'superseded' || res.status === 'session_changed')) {
          return;
        }
        if (res && !res.ok) {
          toast.error(t('profile.saveFailedCloudError'));
          return;
        }
        toast.success(t('profile.savedToast'));
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      aria-label={t('profile.idCardTitle')}
      className="rounded-card glossy-hero p-5 text-white"
    >

      {/* Top Row: Verified / Demo Badge & Share ID */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        {isDemo ? (
          <div className={`inline-flex items-center gap-1.5 rounded-badge border px-2.5 py-1 text-[11px] font-bold shadow-[0_1px_2px_rgba(0,0,0,0.3)] ${APP_BADGE_ON_DARK_TONES.caution}`}>
            <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t('demo.idBadge')}</span>
          </div>
        ) : isEmployeeCategory ? (
          <div className={`inline-flex items-center gap-1.5 rounded-badge border px-2.5 py-1 text-[11px] font-bold shadow-[0_1px_2px_rgba(0,0,0,0.3)] ${APP_BADGE_ON_DARK_TONES.warning}`}>
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t('profile.employeeBadgeUnverified')}</span>
          </div>
        ) : (
          <div className={`inline-flex items-center gap-1.5 rounded-badge border px-2.5 py-1 text-[11px] font-bold shadow-[0_1px_2px_rgba(0,0,0,0.3)] ${APP_BADGE_ON_DARK_TONES.verified}`}>
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t('profile.verifiedWorker')}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleShare}
          className="btn-sm inline-flex items-center gap-1.5 rounded-control border border-white/15 bg-white/10 px-3.5 py-1.5 text-white backdrop-blur-xs hover:bg-white/20 active:scale-[0.98] transition-transform"
        >
          <Share2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t('profile.shareIdBtn')}</span>
        </button>
      </div>

      {/* Middle Row: Photo + Identity */}
      <div className="relative z-10 mt-4 flex items-center gap-3.5">
        <div className="relative shrink-0">
          <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-card border-2 border-[#B8FF35] bg-[#151820] text-xl font-bold text-white shadow-inner">
            {hasSafePhoto ? (
              <img
                src={profile.photo_url}
                alt={profile.full_name}
                className="h-full w-full object-cover"
              />
            ) : (
              <span>{initial}</span>
            )}
          </div>
          {onUpdatePhoto && (
            <>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handlePhotoChange}
                className="hidden"
                aria-label={t('profile.idCardTitle')}
              />
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                aria-label="Update ID photo"
                className="absolute -bottom-1.5 -right-1.5 flex h-7 w-7 items-center justify-center rounded-control border border-[#0C0E12] bg-[#B8FF35] text-[#0C0E12] hover:bg-[#C3FF52] active:scale-[0.98] transition-colors"
              >
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-lg font-bold leading-snug text-white">
              {profile.full_name || 'RMG Worker'}
            </h2>
            {profile.blood_group && (
              <span className={`inline-flex items-center gap-1 rounded-badge border px-1.5 py-[2px] text-[10px] font-bold leading-[1.2] shrink-0 shadow-[0_1px_2px_rgba(0,0,0,0.3)] ${APP_BADGE_ON_DARK_TONES.danger}`}>
                <Droplets className="h-2.5 w-2.5" aria-hidden="true" />
                <span>{profile.blood_group}</span>
              </span>
            )}
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-bold text-white/85">
            <span className="text-white/60">{t('profile.publicIdLabel')}:</span>
            {formattedPublicId ? (
              <>
                <span
                  data-testid="betonhisab-public-id"
                  className="font-bold tracking-wide text-white tabular-nums"
                >
                  {formattedPublicId}
                </span>
                <button
                  type="button"
                  onClick={handleCopyPublicId}
                  aria-label={t('profile.publicIdCopyAria')}
                  className="inline-flex h-5 w-5 items-center justify-center rounded-control bg-white/10 text-white/80 hover:bg-white/20 hover:text-white active:scale-[0.98] transition-[transform,opacity,background-color,color,border-color]"
                >
                  {copiedPublicId ? (
                    <Check className="h-3 w-3 text-[#B8FF35]" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  )}
                </button>
              </>
            ) : (
              <span
                data-testid="betonhisab-public-id-status"
                className="font-semibold text-white/55"
              >
                {isDemo ? t('profile.publicIdDemoLabel') : t('profile.publicIdPendingLabel')}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs font-bold text-[#B8FF35] tabular-nums">
            {displayDesignation} · {displayWorkerId}
          </p>
          <p className="mt-1 truncate text-xs text-white/75">
            {profile.branch ? `${companyName} · ${profile.branch}` : companyName}
          </p>
        </div>
      </div>

      {/* Details Row: Grade & Join Date */}
      <div className="relative z-10 mt-4 grid grid-cols-2 gap-3 border-t border-white/12 pt-3.5">
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-white/60">
            {t('profile.grade')}
          </p>
          <p className="mt-0.5 truncate text-xs font-semibold text-white">{gradeName}</p>
        </div>
        <div className="min-w-0 text-right">
          <p className="text-[11px] font-medium text-white/60">
            {t('profile.joinDate')}
          </p>
          <p className="mt-0.5 truncate text-xs font-semibold text-white tabular-nums">
            {formatDateLocalized(profile.join_date, language)}
          </p>
        </div>
      </div>

      {/* Bottom Security Strip: QR + Barcode */}
      <div className="relative z-10 mt-4 flex items-center justify-between gap-3 rounded-card bg-white px-3.5 py-2.5 text-[#0C0E12]">
        {/* Deterministic QR SVG */}
        <div className="shrink-0 rounded-control border border-[#E2E6ED] bg-white p-1" aria-hidden="true">
          <svg viewBox="0 0 11 11" className="h-10 w-10">
            {qrMatrix.map((row, r) =>
              row.map((filled, c) =>
                filled ? (
                  <rect key={`${r}-${c}`} x={c} y={r} width="0.92" height="0.92" fill="#0C0E12" />
                ) : null
              )
            )}
          </svg>
        </div>

        {/* Barcode & Pass ID */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#5F6A7B]">
            <span>BetonHisab RMG Pass</span>
            <span className="rounded-badge bg-[#0C0E12] px-1.5 py-0.5 tabular-nums text-[#B8FF35]">
              {displayWorkerId}
            </span>
          </div>
          <svg viewBox="0 0 140 18" className="mt-1 h-4 w-full" aria-hidden="true">
            {barcodeWidths.reduce<{ x: number; els: React.ReactNode[] }>(
              (acc, w, idx) => {
                acc.els.push(
                  <rect
                    key={idx}
                    x={acc.x}
                    y={0}
                    width={w}
                    height={18}
                    fill="#0C0E12"
                    rx="0.4"
                  />
                );
                acc.x += w + (idx % 2 === 0 ? 2.2 : 3.2);
                return acc;
              },
              { x: 0, els: [] }
            ).els}
          </svg>
        </div>
      </div>
    </motion.section>
  );
};
