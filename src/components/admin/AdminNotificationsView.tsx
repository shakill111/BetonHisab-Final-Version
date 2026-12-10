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
  if (type === 'holiday') return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
  if (type === 'salary') return 'bg-teal-500/15 text-teal-400 border-teal-500/30';
  if (type === 'ot') return 'bg-[#00C853]/15 text-[#00C853] border-[#00C853]/30';
  if (type === 'attendance') return 'bg-blue-500/15 text-blue-400 border-blue-500/30';
  return 'bg-slate-700/60 text-slate-300 border-slate-700';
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
      <section className="rounded-2xl border border-slate-800 bg-[#111827] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Publish Holiday &amp; Global Alert
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Broadcast a global announcement directly to every worker&apos;s notification tray.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={applyEidPreset}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 text-xs font-semibold text-amber-300 hover:bg-amber-500/20"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Eid Holiday Preset</span>
            </button>
            <button
              type="button"
              onClick={applySalaryPreset}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#00C853]/30 bg-[#00C853]/10 px-3 text-xs font-semibold text-[#00C853] hover:bg-[#00C853]/20"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Salary Alert Preset</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="md:col-span-2">
            <label htmlFor="global-alert-type" className="mb-1.5 block text-xs font-medium text-slate-300">
              Notification Category
            </label>
            <select
              id="global-alert-type"
              value={type}
              onChange={(e) => setType(e.target.value as NotificationType)}
              className="w-full max-w-xs min-h-[42px] rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-sm text-slate-100 focus:border-[#00C853] focus:outline-none"
            >
              {TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="global-title-en" className="mb-1.5 block text-xs font-medium text-slate-300">
              Alert Title (English)
            </label>
            <input
              id="global-title-en"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Government Holiday: Eid-ul-Fitr"
              className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#00C853] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="global-title-bn" className="mb-1.5 block text-xs font-medium text-slate-300">
              Alert Title (Bengali · Optional)
            </label>
            <input
              id="global-title-bn"
              type="text"
              value={titleBn}
              onChange={(e) => setTitleBn(e.target.value)}
              placeholder="যেমন: সরকারি ছুটি: ঈদুল ফিতর"
              className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#00C853] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="global-msg-en" className="mb-1.5 block text-xs font-medium text-slate-300">
              Message (English)
            </label>
            <textarea
              id="global-msg-en"
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe holiday schedule, compensation duty dates, or bonus notices..."
              className="w-full rounded-xl border border-slate-700 bg-slate-900 p-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#00C853] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="global-msg-bn" className="mb-1.5 block text-xs font-medium text-slate-300">
              Message (Bengali · Optional)
            </label>
            <textarea
              id="global-msg-bn"
              rows={3}
              value={messageBn}
              onChange={(e) => setMessageBn(e.target.value)}
              placeholder="বাংলায় বিস্তারিত বার্তা লিখুন (ঐচ্ছিক)..."
              className="w-full rounded-xl border border-slate-700 bg-slate-900 p-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#00C853] focus:outline-none"
            />
          </div>

          <div className="md:col-span-2 flex justify-end pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#00C853] px-5 text-sm font-bold text-slate-950 hover:bg-[#00e25f] disabled:opacity-60"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>{submitting ? 'Publishing...' : 'Push Global Notification'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Active Global Broadcasts */}
      <section className="rounded-2xl border border-slate-800 bg-[#111827] p-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Broadcast History</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Active worker-wide announcements ({globalAlerts.length})
            </p>
          </div>
        </div>

        {globalAlerts.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-800 py-8 text-center text-xs text-slate-400">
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
                  className="flex items-start justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/70 p-4"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${accentClass}`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-100">{item.title}</p>
                      {item.title_bn !== item.title && (
                        <p className="mt-0.5 text-xs text-emerald-300/90">{item.title_bn}</p>
                      )}
                      <p className="mt-1 text-xs leading-relaxed text-slate-300">{item.message}</p>
                      <p className="mt-1.5 text-[11px] font-medium text-slate-500 tabular-nums">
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
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-700 text-slate-400 hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-400"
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
