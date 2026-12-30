import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  Bug,
  CalendarCheck,
  CalendarHeart,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  Clock,
  LifeBuoy,
  MessageSquarePlus,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import { useOverlayHistory } from '../context/OverlayHistoryContext';
import { useIsDesktopViewport } from '../hooks/useIsDesktopViewport';
import { fetchMySupportTicketsForNotifications } from '../services/supportService';
import type { SupportTicketCategory } from '../types/admin';
import type { NotificationType } from '../types/rmg';
import { formatDateLocalized, formatNumberLocalized } from '../utils/dateHelpers';
import { getNotificationLocalizedText } from '../utils/notificationEngine';
import {
  SUPPORT_COUNTS_UPDATED_EVENT,
  buildWorkerSupportNotifications,
  formatTicketAge,
  getTicketCategoryLabel,
  getTicketStatusMeta,
  getWorkerSeenRepliesMap,
  markAllWorkerRepliesSeen,
  markTicketReplySeen,
  type WorkerSupportNotificationItem,
  type WorkerSupportNotificationSource,
} from '../utils/supportHelpers';
import { BottomSheet } from './BottomSheet';

interface NotificationsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  historyId?: string;
  onRestore?: () => void;
}

function getNotificationVisuals(type: NotificationType, isRead: boolean): {
  Icon: React.ComponentType<{ className?: string }>;
  badgeClass: string;
} {
  if (type === 'holiday') {
    return {
      Icon: CalendarHeart,
      badgeClass: isRead
        ? 'bg-[#FF8A24]/12 text-[#C85A00] dark:text-[#FF8A24]'
        : 'bg-[#FF8A24] text-[#0C0E12]',
    };
  }
  if (type === 'ot') {
    return {
      Icon: Clock,
      badgeClass: isRead
        ? 'bg-[#0C0E12] text-[#B8FF35] border border-[#B8FF35]/25 dark:bg-[#B8FF35]/14 dark:border-[#B8FF35]/20'
        : 'bg-[#7CE600] dark:bg-[#B8FF35] text-[#0C0E12]',
    };
  }
  if (type === 'salary') {
    return {
      Icon: CheckCircle2,
      badgeClass: isRead
        ? 'bg-[#0C0E12] text-[#B8FF35] border border-[#B8FF35]/25 dark:bg-[#B8FF35]/14 dark:border-[#B8FF35]/20'
        : 'bg-[#0C0E12] dark:bg-[#B8FF35] text-[#B8FF35] dark:text-[#0C0E12]',
    };
  }
  if (type === 'attendance') {
    return {
      Icon: CalendarCheck,
      badgeClass: isRead
        ? 'bg-[var(--bg-surface-2)] text-[var(--text-secondary)]'
        : 'bg-[#0C0E12] text-[#B8FF35] border border-[#B8FF35]/30 dark:bg-[#B8FF35]/20',
    };
  }
  return {
    Icon: Bell,
    badgeClass: isRead
      ? 'bg-[var(--bg-surface-2)] text-[var(--text-muted)]'
      : 'bg-[#0C0E12] text-[#B8FF35] border border-[#B8FF35]/30 dark:bg-[#B8FF35]/20',
  };
}

function getSupportCategoryVisuals(
  category: SupportTicketCategory,
  isUnread: boolean
): {
  Icon: React.ComponentType<{ className?: string }>;
  badgeClass: string;
} {
  if (category === 'bug_report') {
    return {
      Icon: Bug,
      badgeClass: isUnread
        ? 'bg-[#FF8A24] text-[#0C0E12]'
        : 'bg-[#FF8A24]/14 text-[#A64700] dark:text-[#FF9E44]',
    };
  }
  if (category === 'feedback' || category === 'feature_request') {
    return {
      Icon: MessageSquarePlus,
      badgeClass: isUnread
        ? 'bg-[#3B82F6] text-white'
        : 'bg-[#3B82F6]/14 text-[#1D4ED8] dark:text-[#60A5FA]',
    };
  }
  return {
    Icon: LifeBuoy,
    badgeClass: isUnread
      ? 'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#0C0E12]'
      : 'bg-[#75E900]/14 text-[#2E7D00] dark:text-[#B8FF35]',
  };
}

export const NotificationsSheet: React.FC<NotificationsSheetProps> = ({
  isOpen,
  onClose,
  historyId = 'notifications-sheet',
  onRestore,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isDesktop = useIsDesktopViewport();
  const overlayHistory = useOverlayHistory();
  const {
    user,
    isDemoAccount,
    language,
    notifications,
    unreadCount,
    markNotificationRead,
    markAllNotificationsRead,
    dismissNotification,
  } = useApp();
  const isBn = language === 'bn';

  const [supportTickets, setSupportTickets] = useState<WorkerSupportNotificationSource[]>([]);
  const [seenMap, setSeenMap] = useState<Record<string, string>>({});

  const loadSupportNotifications = useCallback(async () => {
    if (isDemoAccount || !user?.id) {
      setSupportTickets([]);
      setSeenMap({});
      return;
    }
    setSeenMap(getWorkerSeenRepliesMap(user.id));
    const list = await fetchMySupportTicketsForNotifications({
      userId: user.id,
      isDemo: isDemoAccount,
    });
    setSupportTickets(list);
  }, [isDemoAccount, user?.id]);

  useEffect(() => {
    if (!isOpen) return;
    void loadSupportNotifications();

    const handleSync = () => {
      if (user?.id) {
        setSeenMap(getWorkerSeenRepliesMap(user.id));
      }
      void loadSupportNotifications();
    };
    window.addEventListener(SUPPORT_COUNTS_UPDATED_EVENT, handleSync);
    window.addEventListener('focus', handleSync);
    return () => {
      window.removeEventListener(SUPPORT_COUNTS_UPDATED_EVENT, handleSync);
      window.removeEventListener('focus', handleSync);
    };
  }, [isOpen, loadSupportNotifications, user?.id]);

  const supportNotifications = useMemo(
    () => buildWorkerSupportNotifications(supportTickets, seenMap, 12),
    [seenMap, supportTickets]
  );
  const supportUnreadCount = useMemo(
    () => supportNotifications.filter((item) => item.isUnread).length,
    [supportNotifications]
  );
  const combinedUnreadCount = unreadCount + supportUnreadCount;

  // Automatically clear regular local notification badges shortly after opening the tray.
  // Support replies intentionally remain unread until clicked or explicitly marked read.
  useEffect(() => {
    if (!isOpen || unreadCount === 0) return;
    const timer = window.setTimeout(() => {
      markAllNotificationsRead();
    }, 650);
    return () => {
      window.clearTimeout(timer);
    };
  }, [isOpen, unreadCount, markAllNotificationsRead]);

  const handleMarkAllRead = () => {
    if (unreadCount > 0) {
      markAllNotificationsRead();
    }
    if (user?.id && supportTickets.length > 0 && supportUnreadCount > 0) {
      setSeenMap(markAllWorkerRepliesSeen(user.id, supportTickets));
    }
  };

  const handleOpenSupportNotification = (item: WorkerSupportNotificationItem) => {
    if (user?.id) {
      setSeenMap(
        markTicketReplySeen(user.id, {
          id: item.id,
          status: item.status,
          admin_response: item.admin_response,
          updated_at: item.updatedAt,
        })
      );
    }
    overlayHistory?.prepareRouteExit();
    onClose();
    navigate(item.href);
  };

  const handleDismiss = async (id: string) => {
    await dismissNotification(id);
    toast.success(t('dashboard.notificationDismissedToast'), { id: `dismiss-${id}` });
  };

  const hasAnyItem = notifications.length > 0 || supportNotifications.length > 0;

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={t('dashboard.notificationsTitle')}
      historyId={historyId}
      onRestore={onRestore}
    >
      <div className="space-y-4 overflow-x-hidden">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-medium text-[var(--text-muted)]">
            {supportNotifications.length > 0 && notifications.length === 0
              ? isBn
                ? 'ক্লিক করলে সরাসরি সংশ্লিষ্ট বিভাগ ও টিকেট খুলবে'
                : 'Tap an alert to open its category and ticket'
              : t('dashboard.swipeToDismissHint')}
          </p>
          {combinedUnreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="btn-sm app-btn-dark px-3.5 inline-flex items-center gap-1.5 shrink-0"
            >
              <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('dashboard.markAllRead')}</span>
            </button>
          )}
        </div>

        {!hasAnyItem ? (
          <div className="py-10 text-center space-y-2">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-chip bg-[#0C0E12] text-[#B8FF35]">
              <Bell className="w-5 h-5" aria-hidden="true" />
            </span>
            <p className="text-sm font-medium text-[var(--text-muted)]">{t('dashboard.noNotifications')}</p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Support, Feedback & Bug Updates */}
            {supportNotifications.length > 0 && (
              <section className="space-y-2" aria-label={isBn ? 'সাপোর্ট, ফিডব্যাক ও বাগ আপডেট' : 'Support, Feedback & Bug Updates'}>
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <h3 className="text-xs font-bold text-[var(--text-secondary)]">
                    {isBn ? 'সাপোর্ট, ফিডব্যাক ও বাগ আপডেট' : 'Support, Feedback & Bug Updates'}
                  </h3>
                  {supportUnreadCount > 0 && (
                    <span className="text-[11px] font-bold text-[#2E7D00] dark:text-[#B8FF35] tabular-nums">
                      {isBn
                        ? `${formatNumberLocalized(supportUnreadCount, language)}টি নতুন`
                        : `${supportUnreadCount} new`}
                    </span>
                  )}
                </div>

                <ul className="space-y-2">
                  {supportNotifications.map((item) => {
                    const { Icon, badgeClass } = getSupportCategoryVisuals(item.category, item.isUnread);
                    const categoryLabel = getTicketCategoryLabel(item.category, isBn);
                    const statusMeta = getTicketStatusMeta(item.status, isBn);
                    const ageLabel = item.updatedAt
                      ? formatTicketAge(item.updatedAt, isBn) ||
                        formatDateLocalized(item.updatedAt.slice(0, 10), language)
                      : '';
                    const bodyLine =
                      item.previewText ||
                      (isBn
                        ? `আপনার টিকেটের স্ট্যাটাস এখন: ${statusMeta.label}`
                        : `Ticket status updated to: ${statusMeta.label}`);

                    return (
                      <li key={`sup-${item.id}`}>
                        <button
                          type="button"
                          onClick={() => handleOpenSupportNotification(item)}
                          className={`w-full text-left rounded-card border p-3.5 transition-colors hover:border-[#75E900]/65 active:scale-[0.99] ${
                            item.isUnread
                              ? 'border-[#75E900]/55 dark:border-[#B8FF35]/45 bg-[#75E900]/10 dark:bg-[#B8FF35]/8'
                              : 'glossy-card'
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <span
                              className={`mt-0.5 h-9 w-9 rounded-chip flex items-center justify-center shrink-0 ${badgeClass}`}
                              aria-hidden="true"
                            >
                              <Icon className="w-4 h-4" />
                            </span>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-sm font-bold text-[var(--text-primary)] leading-snug line-clamp-1">
                                  {item.subject}
                                </p>
                                <ChevronRight
                                  className="h-4 w-4 shrink-0 text-[var(--text-muted)] mt-0.5"
                                  aria-hidden="true"
                                />
                              </div>

                              <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed line-clamp-2">
                                {bodyLine}
                              </p>

                              <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
                                <span className="font-semibold text-[var(--text-secondary)]">
                                  {categoryLabel}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{statusMeta.label}</span>
                                {ageLabel && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{ageLabel}</span>
                                  </>
                                )}
                                {item.isUnread && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-bold text-[#2E7D00] dark:text-[#B8FF35]">
                                      {item.kind === 'reply'
                                        ? isBn
                                          ? 'নতুন উত্তর'
                                          : 'New reply'
                                        : isBn
                                          ? 'আপডেট হয়েছে'
                                          : 'Updated'}
                                    </span>
                                  </>
                                )}
                              </p>
                            </div>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {/* Regular App Notifications */}
            {notifications.length > 0 && (
              <section className="space-y-2">
                {supportNotifications.length > 0 && (
                  <h3 className="px-0.5 text-xs font-bold text-[var(--text-secondary)]">
                    {isBn ? 'অন্যান্য বিজ্ঞপ্তি' : 'Other Alerts'}
                  </h3>
                )}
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
                          exit={{ opacity: 0, x: 140, scale: 0.94, pointerEvents: 'none' }}
                          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                          drag={isDesktop ? false : 'x'}
                          dragConstraints={{ left: -120, right: 120 }}
                          dragElastic={0.35}
                          dragSnapToOrigin
                          onDragEnd={(_event, info) => {
                            if (isDesktop) return;
                            if (Math.abs(info.offset.x) > 75 || Math.abs(info.velocity.x) > 500) {
                              void handleDismiss(item.id);
                            }
                          }}
                          onClick={() => {
                            if (!item.is_read) {
                              markNotificationRead(item.id);
                            }
                          }}
                          style={{
                            touchAction: isDesktop ? 'auto' : 'pan-y',
                            willChange: 'transform, opacity',
                          }}
                          className={`${isDesktop ? '' : 'cursor-grab active:cursor-grabbing '}rounded-card border p-3.5 transition-colors ${
                            item.is_read
                              ? 'glossy-card'
                              : item.type === 'holiday'
                                ? 'border-[#FF8A24]/45 bg-[#FF8A24]/8'
                                : 'border-[#75E900]/45 dark:border-[#B8FF35]/40 bg-[#75E900]/8 dark:bg-[#B8FF35]/8'
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <span
                              className={`mt-0.5 h-9 w-9 rounded-chip flex items-center justify-center shrink-0 ${badgeClass}`}
                            >
                              <Icon className="w-4 h-4" aria-hidden="true" />
                            </span>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <p className="text-sm font-bold text-[var(--text-primary)] leading-snug">
                                      {title}
                                    </p>
                                    {!item.is_read && (
                                      <span
                                        className="h-2 w-2 rounded-full bg-[#FF4545] shrink-0"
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
                                  className="flex h-8 w-8 -mr-1 -mt-1 shrink-0 items-center justify-center rounded-control text-[var(--text-muted)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)] active:scale-[0.98] transition-transform"
                                >
                                  <X className="w-4 h-4" aria-hidden="true" />
                                </button>
                              </div>

                              <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed">{message}</p>

                              <p className="mt-1.5 text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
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
              </section>
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
};

