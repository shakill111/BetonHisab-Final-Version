import React from 'react';
import toast from 'react-hot-toast';
import { CalendarHeart, CheckCircle2, Sparkles, XCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import type { AttendanceStatus } from '../types/rmg';
import { formatDateLocalized } from '../utils/dateHelpers';
import { BottomSheet } from './BottomSheet';

interface QuickAttendanceSheetProps {
  isOpen: boolean;
  onClose: () => void;
  targetDate: string;
}

interface QuickOption {
  id: string;
  status: AttendanceStatus;
  isHolidayAdjustment: boolean;
  labelKey: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  containerClass: string;
  iconWrapClass: string;
}

const OPTIONS: QuickOption[] = [
  {
    id: 'present-general',
    status: 'present',
    isHolidayAdjustment: false,
    labelKey: 'dashboard.presentGeneral',
    icon: CheckCircle2,
    containerClass:
      'border-emerald-200 bg-gradient-to-r from-emerald-50 to-green-50/70 text-emerald-950 hover:border-[#00C853]',
    iconWrapClass: 'bg-[#00C853] text-white',
  },
  {
    id: 'friday-duty',
    status: 'friday_duty',
    isHolidayAdjustment: false,
    labelKey: 'dashboard.fridayDuty',
    icon: Sparkles,
    containerClass:
      'border-blue-200 bg-gradient-to-r from-blue-50 to-sky-50/70 text-blue-950 hover:border-blue-500',
    iconWrapClass: 'bg-blue-600 text-white',
  },
  {
    id: 'holiday-adjust',
    status: 'holiday_duty',
    isHolidayAdjustment: true,
    labelKey: 'dashboard.holidayAdjust',
    icon: CalendarHeart,
    containerClass:
      'border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50/70 text-amber-950 hover:border-amber-500',
    iconWrapClass: 'bg-amber-500 text-white',
  },
  {
    id: 'absent',
    status: 'absent',
    isHolidayAdjustment: false,
    labelKey: 'dashboard.absentOption',
    icon: XCircle,
    containerClass:
      'border-red-200 bg-gradient-to-r from-red-50 to-rose-50/70 text-red-950 hover:border-[#EF4444]',
    iconWrapClass: 'bg-[#EF4444] text-white',
  },
];

export const QuickAttendanceSheet: React.FC<QuickAttendanceSheetProps> = ({
  isOpen,
  onClose,
  targetDate,
}) => {
  const { t } = useTranslation();
  const { language, attendance, markQuickAttendance } = useApp();

  const existing = attendance.find((a) => a.date === targetDate);

  const handleSelect = async (option: QuickOption) => {
    await markQuickAttendance({
      date: targetDate,
      status: option.status,
      isHolidayAdjustment: option.isHolidayAdjustment,
    });
    toast.success(t('dashboard.attendanceSaved'));
    onClose();
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={t('dashboard.markAttendance')}
      subtitle={formatDateLocalized(targetDate, language)}
    >
      <div className="space-y-3">
        {OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const isCurrent =
            existing?.status === opt.status &&
            Boolean(existing.is_holiday_adjustment) === opt.isHolidayAdjustment;

          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleSelect(opt)}
              className={`w-full min-h-[60px] rounded-2xl border-2 px-4 py-3 flex items-center justify-between gap-3 text-left active:scale-95 transition-transform ${opt.containerClass} ${
                isCurrent ? 'ring-2 ring-[#1E293B]/20' : ''
              }`}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <span
                  className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 shadow-xs ${opt.iconWrapClass}`}
                >
                  <Icon className="w-5 h-5" aria-hidden />
                </span>
                <span className="text-base font-bold truncate">{t(opt.labelKey)}</span>
              </div>
              {isCurrent && (
                <span className="text-xs font-semibold text-[#1E293B] shrink-0">✓</span>
              )}
            </button>
          );
        })}
      </div>
    </BottomSheet>
  );
};
