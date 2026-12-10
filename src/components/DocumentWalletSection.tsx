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
  { key: 'nid', icon: CreditCard, accent: 'text-blue-600 bg-blue-50 border-blue-100' },
  {
    key: 'appointment_letter',
    icon: FileBadge2,
    accent: 'text-emerald-600 bg-emerald-50 border-emerald-100',
  },
  { key: 'bank_account', icon: Landmark, accent: 'text-amber-600 bg-amber-50 border-amber-100' },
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
    <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-[0_8px_30px_rgb(0,0,0,0.04)] space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-[#1E293B]">{t('profile.myDocumentsTitle')}</h2>
          <p className="mt-0.5 text-xs text-slate-500">{t('profile.myDocumentsSubtitle')}</p>
        </div>
        <button
          type="button"
          disabled={isUploading}
          onClick={() => triggerUpload(selectedCategory)}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-2xl bg-[#00C853]/10 px-3 py-2 text-xs font-semibold text-[#008f3b] hover:bg-[#00C853]/15 active:scale-95 transition-transform disabled:opacity-60"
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
              className="flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-slate-100 bg-slate-50/70 p-2 text-center hover:border-[#00C853]/40 hover:bg-emerald-50/40 active:scale-95 transition-all"
            >
              <div className={`relative flex h-8 w-8 items-center justify-center rounded-xl border ${accent}`}>
                <Icon className="h-4 w-4" aria-hidden="true" />
                {count > 0 && (
                  <CheckCircle2
                    className="absolute -right-1.5 -top-1.5 h-3.5 w-3.5 rounded-full bg-white text-[#00C853]"
                    aria-hidden="true"
                  />
                )}
              </div>
              <span className="line-clamp-2 text-[11px] font-semibold leading-tight text-[#1E293B]">
                {t(`profile.docCategory.${key}`)}
              </span>
            </button>
          );
        })}
      </div>

      {/* Uploaded Document Cards Grid */}
      {documents.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 px-4 py-5 text-center">
          <FolderOpen className="h-6 w-6 text-slate-400" aria-hidden="true" />
          <p className="mt-1.5 text-xs text-slate-500">{t('profile.noDocsYet')}</p>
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
                className="flex flex-col justify-between gap-2.5 rounded-2xl border border-slate-100 bg-slate-50/70 p-3"
              >
                <div className="flex items-start gap-2.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
                    {isImage ? (
                      <img
                        src={doc.preview_url}
                        alt={doc.file_name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <FileText className="h-5 w-5 text-rose-500" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="inline-block rounded-xl border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-[#008f3b]">
                      {t(`profile.docCategory.${doc.category}`)}
                    </span>
                    <p className="mt-1 truncate text-xs font-semibold text-[#1E293B]">
                      {doc.file_name}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {formatDateLocalized(doc.uploaded_at.slice(0, 10), language)} ·{' '}
                      {formatSizeKb(doc.file_size)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(doc)}
                    className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-[#1E293B] hover:bg-slate-100 active:scale-95 transition-transform"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('profile.previewDoc')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(doc.id)}
                    aria-label={t('profile.deleteDoc')}
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-[#EF4444] hover:bg-rose-100 active:scale-95 transition-transform"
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
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
                <img
                  src={previewDoc.preview_url}
                  alt={previewDoc.file_name}
                  className="max-h-[55dvh] w-full object-contain"
                />
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center">
                <FileText className="h-12 w-12 text-rose-500" aria-hidden="true" />
                <p className="mt-2 text-sm font-semibold text-[#1E293B]">{previewDoc.file_name}</p>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {formatSizeKb(previewDoc.file_size)}
                </p>
                <a
                  href={previewDoc.preview_url}
                  download={previewDoc.file_name}
                  className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-2xl bg-[#00C853] px-4 py-2 text-xs font-semibold text-white hover:bg-[#00b248] active:scale-95 transition-transform"
                >
                  {previewDoc.file_name}
                </a>
              </div>
            )}

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleDelete(previewDoc.id)}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 text-sm font-semibold text-[#EF4444] hover:bg-rose-100 active:scale-95 transition-transform"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>{t('profile.deleteDoc')}</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="flex min-h-[44px] flex-1 items-center justify-center rounded-2xl bg-[#1E293B] px-4 text-sm font-semibold text-white hover:bg-slate-800 active:scale-95 transition-transform"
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
