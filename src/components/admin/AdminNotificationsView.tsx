import React, { useMemo, useState } from 'react';
import {
  Bell,
  CalendarCheck,
  CalendarHeart,
  CheckCircle2,
  Clock,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useApp } from '../../context/AppContext';
import type { NotificationType } from '../../types/rmg';

const TYPE_OPTIONS: Array<{ value: NotificationType; label: string }> = [
  { value: 'holiday', label: 'Holiday & Festival' },
  { value: 'salary', label: 'Salary & Pay Slip' },
  { value: 'ot', label: 'Overtime Rule / Reminder' },
  { value: 'attendance', label: 'Attendance Notice' },
  { value: 'general', label: 'General Announcement' },
];

function getTypeIcon(type: NotificationType): React.ComponentType<{ className?: string }> {
  if (type === 'holiday') return CalendarHeart;
  if (type === 'salary') return CheckCircle2;
  if (type === 'ot') return Clock;
  if (type === 'attendance') return CalendarCheck;
  return Bell;
}

function getTypeAccentClass(type: NotificationType): string {
  if (type === 'holiday') {
    return 'bg-[#FF8A24]/15 text-[#C85A00] dark:text-[#FF8A24] border-[#FF8A24]/30';
  }
  if (type === 'salary') {
    return 'bg-[#B8FF35]/20 text-accent-neon border-[#75E900]/35';
  }
  if (type === 'ot') {
    return 'bg-[#090D0A] text-[#B8FF35] dark:bg-[#1B231E] border-[#28312A]';
  }
  if (type === 'attendance') {
    return 'bg-[#75E900]/15 text-accent-neon border-[#75E900]/30';
  }
  return 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)]';
}

export const AdminNotificationsView: React.FC = () => {
  const { notifications, broadcastGlobalNotification, dismissNotification } = useApp();

  const [type, setType] = useState<NotificationType>('holiday');
  const [title, setTitle] = useState('');
  const [titleBn, setTitleBn] = useState('');
  const [message, setMessage] = useState('');
  const [messageBn, setMessageBn] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const globalAlerts = useMemo(
    () => notifications.filter((n) => n.is_global),
    [notifications]
  );

  const applyEidPreset = () => {
    setType('holiday');
    setTitle('Government Holiday: Eid-ul-Fitr');
    setTitleBn('সরকারি ছুটি: ঈদুল ফিতর');
    setMessage(
      'Factory will remain closed for 3 days. Compensation duty scheduled for next Friday.'
    );
    setMessageBn('কারখানা ৩ দিন বন্ধ থাকবে। সমন্বয় ডিউটি আগামী শুক্রবার অনুষ্ঠিত হবে।');
  };

  const applySalaryPreset = () => {
    setType('salary');
    setTitle('Monthly Salary Disbursement Ready');
    setTitleBn('মাসিক বেতন পরিশোধ প্রস্তুত');
    setMessage(
      'Check your estimated net salary, OT hours, and generate your official pay slip today.'
    );
    setMessageBn(
      'আজই আপনার আনুমানিক নিট বেতন, ওটি ঘণ্টা যাচাই করুন এবং অফিশিয়াল পে-স্লিপ তৈরি করুন।'
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      toast.error('Please enter an English title and message for workers.');
      return;
    }

    setSubmitting(true);
    try {
      await broadcastGlobalNotification({
        title: title.trim(),
        title_bn: titleBn.trim() || title.trim(),
        message: message.trim(),
        message_bn: messageBn.trim() || message.trim(),
        type,
      });
      toast.success('Global notification published to all workers!');
      setTitle('');
      setTitleBn('');
      setMessage('');
      setMessageBn('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Compose Global Alert */}
      <section className="glossy-card rounded-3xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Publish Holiday &amp; Global Alert
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Broadcast a global announcement directly to every worker&apos;s notification tray.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={applyEidPreset}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-2xl border border-[#FF8A24]/35 bg-[#FF8A24]/12 px-3.5 text-xs font-bold text-[#C85A00] dark:text-[#FF8A24] hover:bg-[#FF8A24]/20 transition-colors"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Eid Holiday Preset</span>
            </button>
            <button
              type="button"
              onClick={applySalaryPreset}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-2xl border border-[#75E900]/40 bg-[#B8FF35]/18 px-3.5 text-xs font-bold text-accent-neon hover:bg-[#B8FF35]/28 transition-colors"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Salary Alert Preset</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="md:col-span-2">
            <label htmlFor="global-alert-type" className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Notification Category
            </label>
            <select
              id="global-alert-type"
              value={type}
              onChange={(e) => setType(e.target.value as NotificationType)}
              className="app-input max-w-xs"
            >
              {TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="global-title-en" className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Alert Title (English)
            </label>
            <input
              id="global-title-en"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Government Holiday: Eid-ul-Fitr"
              className="app-input"
            />
          </div>

          <div>
            <label htmlFor="global-title-bn" className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Alert Title (Bengali · Optional)
            </label>
            <input
              id="global-title-bn"
              type="text"
              value={titleBn}
              onChange={(e) => setTitleBn(e.target.value)}
              placeholder="যেমন: সরকারি ছুটি: ঈদুল ফিতর"
              className="app-input"
            />
          </div>

          <div>
            <label htmlFor="global-msg-en" className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Message (English)
            </label>
            <textarea
              id="global-msg-en"
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe holiday schedule, compensation duty dates, or bonus notices..."
              className="app-input min-h-[96px] py-3"
            />
          </div>

          <div>
            <label htmlFor="global-msg-bn" className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Message (Bengali · Optional)
            </label>
            <textarea
              id="global-msg-bn"
              rows={3}
              value={messageBn}
              onChange={(e) => setMessageBn(e.target.value)}
              placeholder="বাংলায় বিস্তারিত বার্তা লিখুন (ঐচ্ছিক)..."
              className="app-input min-h-[96px] py-3"
            />
          </div>

          <div className="md:col-span-2 flex justify-end pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="liquid-neon-btn inline-flex min-h-[46px] items-center gap-2 rounded-2xl px-6 text-sm font-extrabold disabled:opacity-60"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>{submitting ? 'Publishing...' : 'Push Global Notification'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Active Global Broadcasts */}
      <section className="glossy-card rounded-3xl p-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">Broadcast History</h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Active worker-wide announcements ({globalAlerts.length})
            </p>
          </div>
        </div>

        {globalAlerts.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-[var(--border-strong)] py-8 text-center text-xs text-[var(--text-muted)]">
            No global broadcasts pushed yet. Use a preset above or compose an announcement.
          </div>
        ) : (
          <ul className="mt-4 space-y-3">
            {globalAlerts.map((item) => {
              const Icon = getTypeIcon(item.type);
              const accentClass = getTypeAccentClass(item.type);
              return (
                <li
                  key={item.id}
                  className="glossy-subcard flex items-start justify-between gap-4 rounded-2xl p-4"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border ${accentClass}`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[var(--text-primary)]">{item.title}</p>
                      {item.title_bn !== item.title && (
                        <p className="mt-0.5 text-xs font-semibold text-accent-neon">{item.title_bn}</p>
                      )}
                      <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {item.message}
                      </p>
                      <p className="mt-1.5 text-[11px] font-semibold text-[var(--text-muted)] tabular-nums">
                        {item.type.toUpperCase()} · {item.created_at.slice(0, 10)}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={async () => {
                      await dismissNotification(item.id);
                      toast.success('Global broadcast removed.');
                    }}
                    aria-label={`Delete broadcast ${item.title}`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:border-[#FF4545]/40 hover:bg-[#FF4545]/10 hover:text-[#FF4545] transition-colors"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
