import React, { useMemo, useRef } from 'react';
import { motion } from 'motion/react';
import { Camera, Share2, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import type { LanguagePref, WorkerProfile } from '../types/rmg';
import { formatDateLocalized, toBengaliDigits } from '../utils/dateHelpers';

interface DigitalIdCardProps {
  profile: WorkerProfile;
  companyName: string;
  gradeName: string;
  language: LanguagePref;
  onUpdatePhoto?: (photoUrl: string) => Promise<void>;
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
  onUpdatePhoto,
}) => {
  const { t } = useTranslation();
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const qrMatrix = useMemo(
    () => buildQrMatrix(`${profile.worker_id}-${profile.full_name}`),
    [profile.full_name, profile.worker_id]
  );

  const barcodeWidths = useMemo(
    () => buildBarcodeWidths(profile.worker_id || 'RMG-PASS'),
    [profile.worker_id]
  );

  const displayWorkerId =
    language === 'bn' ? toBengaliDigits(profile.worker_id || 'N/A') : profile.worker_id || 'N/A';

  const initial = (profile.full_name.trim().charAt(0) || 'W').toUpperCase();

  const handleShare = async () => {
    const shareText = [
      `${profile.full_name}`,
      `${t('profile.workerId')}: ${profile.worker_id}`,
      `${t('profile.factory')}: ${companyName} (${profile.branch})`,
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
    if (file.size > 4 * 1024 * 1024) {
      toast.error(t('profile.docTooLargeError'));
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        await onUpdatePhoto(reader.result);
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
      className="relative overflow-hidden rounded-3xl border border-slate-700/60 bg-gradient-to-br from-[#1E293B] via-slate-800 to-emerald-950 p-5 text-white shadow-[0_14px_38px_rgba(30,41,59,0.22)]"
    >
      {/* Subtle geometric accent */}
      <div
        className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-emerald-500/15 blur-2xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-16 -left-10 h-36 w-36 rounded-full bg-emerald-400/10 blur-2xl"
        aria-hidden="true"
      />

      {/* Top Row: Verified Badge & Share ID */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t('profile.verifiedWorker')}</span>
        </div>

        <button
          type="button"
          onClick={handleShare}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-xs hover:bg-white/20 active:scale-95 transition-transform"
        >
          <Share2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t('profile.shareIdBtn')}</span>
        </button>
      </div>

      {/* Middle Row: Photo + Identity */}
      <div className="relative z-10 mt-4 flex items-center gap-3.5">
        <div className="relative shrink-0">
          <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border-2 border-emerald-400/60 bg-slate-700 text-xl font-bold text-white shadow-inner">
            {profile.photo_url ? (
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
                accept="image/*"
                onChange={handlePhotoChange}
                className="hidden"
                aria-label={t('profile.idCardTitle')}
              />
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                aria-label="Update ID photo"
                className="absolute -bottom-1.5 -right-1.5 flex h-7 w-7 items-center justify-center rounded-xl border border-slate-800 bg-[#00C853] text-white shadow-md hover:bg-[#00b248] active:scale-95 transition-transform"
              >
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-bold leading-snug text-white">
            {profile.full_name || 'RMG Worker'}
          </h2>
          <p className="mt-0.5 text-xs font-semibold text-emerald-300 tabular-nums">
            {t('profile.workerId')}: {displayWorkerId}
          </p>
          <p className="mt-1 truncate text-xs text-slate-300">
            {companyName} · {profile.branch}
          </p>
        </div>
      </div>

      {/* Details Row: Grade & Join Date */}
      <div className="relative z-10 mt-4 grid grid-cols-2 gap-3 border-t border-white/10 pt-3.5">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            {t('profile.grade')}
          </p>
          <p className="mt-0.5 truncate text-xs font-semibold text-white">{gradeName}</p>
        </div>
        <div className="min-w-0 text-right">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            {t('profile.joinDate')}
          </p>
          <p className="mt-0.5 truncate text-xs font-semibold text-white tabular-nums">
            {formatDateLocalized(profile.join_date, language)}
          </p>
        </div>
      </div>

      {/* Bottom Security Strip: QR + Barcode */}
      <div className="relative z-10 mt-4 flex items-center justify-between gap-3 rounded-2xl bg-white/95 px-3.5 py-2.5 text-[#1E293B]">
        {/* Deterministic QR SVG */}
        <div className="shrink-0 rounded-lg border border-slate-200 bg-white p-1" aria-hidden="true">
          <svg viewBox="0 0 11 11" className="h-10 w-10">
            {qrMatrix.map((row, r) =>
              row.map((filled, c) =>
                filled ? (
                  <rect key={`${r}-${c}`} x={c} y={r} width="0.92" height="0.92" fill="#1E293B" />
                ) : null
              )
            )}
          </svg>
        </div>

        {/* Barcode & Pass ID */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between text-[10px] font-bold tracking-wider text-slate-500 uppercase">
            <span>SHROMIKMATE RMG PASS</span>
            <span className="tabular-nums text-[#008f3b]">{displayWorkerId}</span>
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
                    fill="#1E293B"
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
