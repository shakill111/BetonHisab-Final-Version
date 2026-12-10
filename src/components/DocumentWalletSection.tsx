import React, { useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  CreditCard,
  Eye,
  FileBadge2,
  FileText,
  FolderOpen,
  Landmark,
  Trash2,
  Upload,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import type { DocumentCategory, WorkerDocument } from '../types/rmg';
import { formatDateLocalized, formatNumberLocalized } from '../utils/dateHelpers';
import { BottomSheet } from './BottomSheet';

const CATEGORY_META: Array<{
  key: DocumentCategory;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
}> = [
  {
    key: 'nid',
    icon: CreditCard,
    accent: 'text-accent-neon bg-[#75E900]/14 dark:bg-[#B8FF35]/14 border-[#75E900]/30',
  },
  {
    key: 'appointment_letter',
    icon: FileBadge2,
    accent: 'text-[#C85A00] dark:text-[#FF8A24] bg-[#FF8A24]/14 border-[#FF8A24]/30',
  },
  {
    key: 'bank_account',
    icon: Landmark,
    accent: 'text-[var(--text-primary)] bg-[var(--bg-surface)] border-[var(--border-strong)]',
  },
];

export const DocumentWalletSection: React.FC = () => {
  const { t } = useTranslation();
  const { documents, uploadDocument, deleteDocument, language } = useApp();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<DocumentCategory>('nid');
  const [isUploading, setIsUploading] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<WorkerDocument | null>(null);

  const triggerUpload = (category: DocumentCategory) => {
    setSelectedCategory(category);
    // Slight timeout ensures selectedCategory state commits cleanly before file picker returns
    setTimeout(() => {
      fileInputRef.current?.click();
    }, 0);
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 4 * 1024 * 1024) {
      toast.error(t('profile.docTooLargeError'));
      return;
    }

    setIsUploading(true);
    try {
      await uploadDocument({ category: selectedCategory, file });
      toast.success(t('profile.docUploadedToast'));
    } catch {
      toast.error(t('profile.docTooLargeError'));
    } finally {
      setIsUploading(false);
    }
  };

  const handleDelete = async (docId: string) => {
    await deleteDocument(docId);
    if (previewDoc?.id === docId) {
      setPreviewDoc(null);
    }
    toast.success(t('profile.docDeletedToast'));
  };

  const formatSizeKb = (bytes: number) => {
    const kb = Math.max(1, Math.round(bytes / 1024));
    return `${formatNumberLocalized(kb, language)} KB`;
  };

  return (
    <section className="rounded-3xl glossy-card p-5 space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm sm:text-base font-extrabold tracking-tight text-[var(--text-primary)]">{t('profile.myDocumentsTitle')}</h2>
          <p className="mt-0.5 text-xs font-medium text-[var(--text-muted)]">{t('profile.myDocumentsSubtitle')}</p>
        </div>
        <button
          type="button"
          disabled={isUploading}
          onClick={() => triggerUpload(selectedCategory)}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-2xl bg-[#75E900]/15 dark:bg-[#B8FF35]/15 border border-[#75E900]/35 px-3.5 py-2 text-[13px] font-extrabold text-accent-neon hover:bg-[#B8FF35]/25 active:scale-95 transition-all disabled:opacity-60"
        >
          <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{isUploading ? t('profile.uploadingDoc') : t('profile.uploadDocBtn')}</span>
        </button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,application/pdf"
        onChange={handleFileSelected}
        className="hidden"
        aria-label={t('profile.uploadDocBtn')}
      />

      {/* 3 Quick Category Upload Slots */}
      <div className="grid grid-cols-3 gap-2">
        {CATEGORY_META.map(({ key, icon: Icon, accent }) => {
          const count = documents.filter((d) => d.category === key).length;
          return (
            <button
              key={key}
              type="button"
              disabled={isUploading}
              onClick={() => triggerUpload(key)}
              className="flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl glossy-subcard p-2 text-center hover:border-[#75E900]/50 active:scale-95 transition-all"
            >
              <div className={`relative flex h-8 w-8 items-center justify-center rounded-xl border ${accent}`}>
                <Icon className="h-4 w-4" aria-hidden="true" />
                {count > 0 && (
                  <CheckCircle2
                    className="absolute -right-1.5 -top-1.5 h-3.5 w-3.5 rounded-full bg-[var(--bg-surface)] text-accent-neon"
                    aria-hidden="true"
                  />
                )}
              </div>
              <span className="line-clamp-2 text-xs font-bold leading-tight text-[var(--text-primary)]">
                {t(`profile.docCategory.${key}`)}
              </span>
            </button>
          );
        })}
      </div>

      {/* Uploaded Document Cards Grid */}
      {documents.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface-2)] px-4 py-5 text-center">
          <FolderOpen className="h-6 w-6 text-[var(--text-muted)]" aria-hidden="true" />
          <p className="mt-1.5 text-xs text-[var(--text-muted)]">{t('profile.noDocsYet')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {documents.map((doc) => {
            const isImage = doc.file_type.startsWith('image/');
            return (
              <motion.div
                key={doc.id}
                layout
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                className="flex flex-col justify-between gap-2.5 rounded-2xl glossy-subcard p-3"
              >
                <div className="flex items-start gap-2.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                    {isImage ? (
                      <img
                        src={doc.preview_url}
                        alt={doc.file_name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <FileText className="h-5 w-5 text-[#FF4545]" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider text-accent-neon">
                      {t(`profile.docCategory.${doc.category}`)}
                    </span>
                    <p className="mt-0.5 truncate text-xs font-bold text-[var(--text-primary)]">
                      {doc.file_name}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                      {formatDateLocalized(doc.uploaded_at.slice(0, 10), language)} ·{' '}
                      {formatSizeKb(doc.file_size)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(doc)}
                    className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-extrabold text-[var(--text-primary)] hover:border-[#75E900]/50 active:scale-95 transition-all"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('profile.previewDoc')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(doc.id)}
                    aria-label={t('profile.deleteDoc')}
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#FF4545]/35 bg-[#FF4545]/10 text-[#FF4545] hover:bg-[#FF4545]/20 active:scale-95 transition-all"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Preview BottomSheet */}
      <BottomSheet
        isOpen={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc ? t(`profile.docCategory.${previewDoc.category}`) : ''}
        subtitle={previewDoc?.file_name}
      >
        {previewDoc && (
          <div className="space-y-4">
            {previewDoc.file_type.startsWith('image/') ? (
              <div className="overflow-hidden rounded-2xl glossy-subcard">
                <img
                  src={previewDoc.preview_url}
                  alt={previewDoc.file_name}
                  className="max-h-[55dvh] w-full object-contain"
                />
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center rounded-2xl glossy-subcard p-6 text-center">
                <FileText className="h-12 w-12 text-[#FF4545]" aria-hidden="true" />
                <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">{previewDoc.file_name}</p>
                <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
                  {formatSizeKb(previewDoc.file_size)}
                </p>
                <a
                  href={previewDoc.preview_url}
                  download={previewDoc.file_name}
                  className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-2xl liquid-neon-btn px-4 py-2 text-sm font-extrabold"
                >
                  {previewDoc.file_name}
                </a>
              </div>
            )}

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleDelete(previewDoc.id)}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl border border-[#FF4545]/35 bg-[#FF4545]/10 px-4 text-[15px] font-extrabold text-[#FF4545] hover:bg-[#FF4545]/20 active:scale-95 transition-all"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>{t('profile.deleteDoc')}</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="flex min-h-[44px] flex-1 items-center justify-center rounded-2xl bg-[#090D0A] dark:bg-white px-4 text-[15px] font-extrabold text-white dark:text-[#090D0A] active:scale-95 transition-transform"
              >
                {t('common.close')}
              </button>
            </div>
          </div>
        )}
      </BottomSheet>
    </section>
  );
};
