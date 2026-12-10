import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  CalendarCheck,
  CalendarHeart,
  CheckCheck,
  CheckCircle2,
  Clock,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import type { NotificationType } from '../types/rmg';
import { formatDateLocalized } from '../utils/dateHelpers';
import { getNotificationLocalizedText } from '../utils/notificationEngine';
import { BottomSheet } from './BottomSheet';

interface NotificationsSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

function getNotificationVisuals(type: NotificationType, isRead: boolean): {
  Icon: React.ComponentType<{ className?: string }>;
  badgeClass: string;
} {
  if (type === 'holiday') {
    return {
      Icon: CalendarHeart,
      badgeClass: isRead
        ? 'bg-amber-50 text-amber-600'
        : 'bg-amber-500/15 text-amber-700',
    };
  }
  if (type === 'ot') {
    return {
      Icon: Clock,
      badgeClass: isRead
        ? 'bg-emerald-50 text-emerald-700'
        : 'bg-[#00C853]/15 text-[#008f3b]',
    };
  }
  if (type === 'salary') {
    return {
      Icon: CheckCircle2,
      badgeClass: isRead
        ? 'bg-teal-50 text-teal-700'
        : 'bg-teal-500/15 text-teal-700',
    };
  }
  if (type === 'attendance') {
    return {
      Icon: CalendarCheck,
      badgeClass: isRead
        ? 'bg-blue-50 text-blue-600'
        : 'bg-blue-500/15 text-blue-700',
    };
  }
  return {
    Icon: Bell,
    badgeClass: isRead
      ? 'bg-slate-200/70 text-slate-500'
      : 'bg-[#00C853]/15 text-[#008f3b]',
  };
}

export const NotificationsSheet: React.FC<NotificationsSheetProps> = ({ isOpen, onClose }) => {
  const { t } = useTranslation();
  const {
    language,
    notifications,
    unreadCount,
    markNotificationRead,
    markAllNotificationsRead,
    dismissNotification,
  } = useApp();

  // Automatically clear unread badges shortly after opening the notification tray
  useEffect(() => {
    if (!isOpen || unreadCount === 0) return;
    const timer = window.setTimeout(() => {
      markAllNotificationsRead();
    }, 650);
    return () => {
      window.clearTimeout(timer);
    };
  }, [isOpen, unreadCount, markAllNotificationsRead]);

  const handleDismiss = async (id: string) => {
    await dismissNotification(id);
    toast.success(t('dashboard.notificationDismissedToast'), { id: `dismiss-${id}` });
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={t('dashboard.notificationsTitle')}
    >
      <div className="space-y-3 overflow-x-hidden">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-medium text-slate-500">
            {t('dashboard.swipeToDismissHint')}
          </p>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllNotificationsRead}
              className="min-h-[36px] px-3 rounded-xl text-xs font-semibold text-[#008f3b] bg-[#00C853]/10 hover:bg-[#00C853]/15 active:scale-95 transition-transform inline-flex items-center gap-1.5 shrink-0"
            >
              <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('dashboard.markAllRead')}</span>
            </button>
          )}
        </div>

        {notifications.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
              <Bell className="w-5 h-5" aria-hidden="true" />
            </span>
            <p className="text-sm font-medium text-slate-500">{t('dashboard.noNotifications')}</p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            <AnimatePresence mode="popLayout" initial={false}>
              {notifications.map((item) => {
                const { title, message } = getNotificationLocalizedText(item, language);
                const { Icon, badgeClass } = getNotificationVisuals(item.type, item.is_read);
                const dateLabel = formatDateLocalized(item.created_at.slice(0, 10), language);

                return (
                  <motion.li
                    key={item.id}
                    layout="position"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, x: 140, scale: 0.94 }}
                    transition={{ duration: 0.2 }}
                    drag="x"
                    dragConstraints={{ left: -120, right: 120 }}
                    dragElastic={0.35}
                    dragSnapToOrigin
                    onDragEnd={(_event, info) => {
                      if (Math.abs(info.offset.x) > 75 || Math.abs(info.velocity.x) > 500) {
                        void handleDismiss(item.id);
                      }
                    }}
                    onClick={() => {
                      if (!item.is_read) {
                        markNotificationRead(item.id);
                      }
                    }}
                    className={`cursor-grab active:cursor-grabbing rounded-2xl border p-3.5 shadow-[0_6px_22px_rgba(15,23,42,0.05)] transition-colors ${
                      item.is_read
                        ? 'border-slate-100 bg-white'
                        : item.type === 'holiday'
                          ? 'border-amber-200/80 bg-amber-50/40'
                          : 'border-emerald-200/80 bg-emerald-50/40'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`mt-0.5 h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${badgeClass}`}
                      >
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-bold text-[#1E293B] leading-snug">
                                {title}
                              </p>
                              {!item.is_read && (
                                <span
                                  className="h-2 w-2 rounded-full bg-[#EF4444] shrink-0"
                                  aria-label="Unread"
                                />
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDismiss(item.id);
                            }}
                            aria-label={`${t('dashboard.dismissNotification')}: ${title}`}
                            className="flex h-8 w-8 -mr-1 -mt-1 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-700 active:scale-95 transition-transform"
                          >
                            <X className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>

                        <p className="mt-1 text-xs text-slate-600 leading-relaxed">{message}</p>

                        <p className="mt-1.5 text-[11px] font-medium text-slate-500 tabular-nums">
                          {item.is_global
                            ? `${t('dashboard.globalAlertBadge')} · ${dateLabel}`
                            : dateLabel}
                        </p>
                      </div>
                    </div>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        )}
      </div>
    </BottomSheet>
  );
};
