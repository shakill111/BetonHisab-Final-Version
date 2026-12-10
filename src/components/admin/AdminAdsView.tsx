import React, { useState } from 'react';
import { ExternalLink, ImagePlus, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useApp } from '../../context/AppContext';
import type { AdPlacement, AdPlacementSlot } from '../../types/rmg';
import { normalizeAdPlacement } from '../../utils/adminAnalytics';

const PLACEMENT_OPTIONS: Array<{ value: AdPlacementSlot; label: string }> = [
  { value: 'dashboard', label: 'Dashboard' },
  { value: 'history', label: 'History' },
  { value: 'payslip', label: 'Pay Slip' },
];

export const AdminAdsView: React.FC = () => {
  const { ads, uploadAdImage, createAd, toggleAdActive, deleteAd } = useApp();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [targetUrl, setTargetUrl] = useState('/info');
  const [placement, setPlacement] = useState<AdPlacementSlot>('dashboard');
  const [isActive, setIsActive] = useState(true);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDeleteAd, setConfirmDeleteAd] = useState<AdPlacement | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const uploaded = await uploadAdImage(file);
      setImageUrl(uploaded);
      toast.success('Ad banner image uploaded.');
    } catch {
      toast.error('Could not upload image.');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error('Please enter an ad title.');
      return;
    }
    setSubmitting(true);
    try {
      await createAd({
        title: title.trim(),
        description: description.trim(),
        image_url: imageUrl.trim(),
        target_url: targetUrl.trim() || '/info',
        placement,
        is_active: isActive,
      });
      toast.success('Ad campaign published.');
      setTitle('');
      setDescription('');
      setImageUrl('');
      setTargetUrl('/info');
      setPlacement('dashboard');
      setIsActive(true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Create New Ad Form */}
      <section className="glossy-card rounded-3xl p-5">
        <h2 className="text-base font-bold text-[var(--text-primary)]">Add New Ad Placement</h2>
        <p className="mt-0.5 text-xs text-[var(--text-muted)]">
          Upload an image banner and target specific pages inside the worker app.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="ad-title" className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Headline / Title
            </label>
            <input
              id="ad-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Zero-Fee Salary Cashout Offer"
              className="app-input"
            />
          </div>

          <div>
            <label
              htmlFor="ad-placement"
              className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]"
            >
              Placement Screen
            </label>
            <select
              id="ad-placement"
              value={placement}
              onChange={(e) => setPlacement(e.target.value as AdPlacementSlot)}
              className="app-input"
            >
              {PLACEMENT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ad-target" className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Target URL (internal `/info` or external `https://...`)
            </label>
            <input
              id="ad-target"
              type="text"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://... or /info"
              className="app-input"
            />
          </div>

          <div>
            <label htmlFor="ad-desc" className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Short Description
            </label>
            <input
              id="ad-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional subtitle shown on native card"
              className="app-input"
            />
          </div>

          <div className="md:col-span-2 grid grid-cols-1 gap-4 sm:grid-cols-[1fr_auto] items-end">
            <div>
              <label htmlFor="ad-image-url" className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                Ad Image Upload (Storage bucket `ads`) or URL
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="ad-image-url"
                  type="text"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="Upload an image or paste image URL..."
                  className="app-input flex-1"
                />
                <label className="glossy-subcard inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-2xl px-4 text-xs font-bold text-[var(--text-primary)] hover:border-[#75E900]/60 transition-colors shrink-0">
                  <ImagePlus className="h-4 w-4 text-accent-neon" aria-hidden="true" />
                  <span>{uploadingImage ? 'Uploading...' : 'Upload Image'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 sm:justify-end">
              <label className="inline-flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 accent-[#75E900] dark:accent-[#B8FF35]"
                />
                <span>Active immediately</span>
              </label>

              <button
                type="submit"
                disabled={submitting || uploadingImage}
                className="liquid-neon-btn inline-flex min-h-[46px] items-center gap-2 rounded-2xl px-5 text-xs font-extrabold disabled:opacity-50"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Create Ad</span>
              </button>
            </div>
          </div>

          {imageUrl && (
            <div className="glossy-subcard md:col-span-2 flex items-center gap-3 rounded-2xl p-3">
              <img
                src={imageUrl}
                alt="Ad preview"
                className="h-14 w-28 rounded-xl object-cover border border-[var(--border-subtle)]"
              />
              <span className="text-xs font-medium text-[var(--text-muted)]">
                Preview ready for worker banner slot
              </span>
            </div>
          )}
        </form>
      </section>

      {/* Active Ads Table */}
      <section className="glossy-card overflow-hidden rounded-3xl">
        <div className="border-b border-[var(--border-subtle)] px-5 py-4">
          <h3 className="text-base font-bold text-[var(--text-primary)]">Configured Ad Campaigns</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                <th className="px-4 py-3">Banner</th>
                <th className="px-4 py-3">Campaign &amp; Target URL</th>
                <th className="px-4 py-3">Placement</th>
                <th className="px-4 py-3">Active</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {ads.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-[var(--text-muted)]">
                    No ads configured yet.
                  </td>
                </tr>
              ) : (
                ads.map((ad) => {
                  const slot = normalizeAdPlacement(ad.placement);
                  const slotLabel =
                    PLACEMENT_OPTIONS.find((o) => o.value === slot)?.label ?? 'Dashboard';

                  return (
                    <tr key={ad.id} className="hover:bg-[var(--bg-surface-2)]/65 transition-colors">
                      <td className="px-4 py-3">
                        {ad.image_url ? (
                          <img
                            src={ad.image_url}
                            alt={ad.title || 'Ad banner'}
                            className="h-12 w-24 rounded-xl border border-[var(--border-subtle)] object-cover"
                          />
                        ) : (
                          <div className="glossy-subcard flex h-12 w-24 items-center justify-center rounded-xl text-xs font-medium text-[var(--text-muted)]">
                            Text Card
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[var(--text-primary)]">
                          {ad.title || 'Sponsored Notice'}
                        </p>
                        <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-[var(--text-muted)]">
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          <span>{ad.target_url}</span>
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span className="glossy-subcard inline-flex rounded-lg px-2.5 py-1 text-xs font-bold text-[var(--text-secondary)]">
                          {slotLabel}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={ad.is_active}
                          aria-label={`Toggle ${ad.title || ad.id} active`}
                          onClick={async () => {
                            await toggleAdActive(ad.id);
                            toast.success(ad.is_active ? 'Ad paused.' : 'Ad activated.');
                          }}
                          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                            ad.is_active
                              ? 'bg-[#75E900] dark:bg-[#B8FF35]'
                              : 'bg-[var(--border-strong)]'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                              ad.is_active
                                ? 'translate-x-6 bg-[#090D0A]'
                                : 'translate-x-1 bg-white'
                            }`}
                          />
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteAd(ad)}
                          aria-label={`Delete ad ${ad.title || ad.id}`}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[#FF4545]/35 bg-[#FF4545]/10 px-2.5 text-xs font-bold text-[#FF4545] hover:bg-[#FF4545]/20 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {confirmDeleteAd && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090D0A]/70 px-4 backdrop-blur-xs"
        >
          <div className="glossy-card w-full max-w-sm rounded-3xl p-6 shadow-2xl">
            <h3 className="text-base font-bold text-[var(--text-primary)]">Delete Ad Campaign?</h3>
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              Remove{' '}
              <strong className="text-[var(--text-primary)]">
                {confirmDeleteAd.title || confirmDeleteAd.id}
              </strong>{' '}
              permanently?
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteAd(null)}
                className="glossy-subcard min-h-[42px] rounded-2xl px-4 text-xs font-bold text-[var(--text-primary)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = confirmDeleteAd;
                  setConfirmDeleteAd(null);
                  await deleteAd(target.id);
                  toast.success('Ad deleted.');
                }}
                className="liquid-red-btn min-h-[42px] rounded-2xl px-4 text-xs font-bold"
              >
                Delete Ad
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
