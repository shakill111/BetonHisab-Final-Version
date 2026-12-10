import React from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import { WAGE_BOARD_2023_GRADES } from '../data/infoHubData';
import { formatCurrencyBDT } from '../utils/dateHelpers';

export const InfoHubWageBoardTab: React.FC = () => {
  const { t } = useTranslation();
  const { language } = useApp();

  return (
    <div className="space-y-3.5">
      <section className="rounded-3xl border border-slate-200 bg-white shadow-[0_8px_30px_rgb(0,0,0,0.04)] overflow-hidden">
        {/* Financial Document Header */}
        <div className="border-b border-slate-200 bg-slate-50/80 px-5 py-4">
          <div className="flex items-start gap-3">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#1E293B] text-white"
              aria-hidden="true"
            >
              <FileSpreadsheet className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#1E293B] leading-snug">
                {t('infoHub.wageBoardTitle')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
                {t('infoHub.wageBoardSubtitle')}
              </p>
            </div>
          </div>
        </div>

        {/* Scrollable Financial Table (Grades 1 to 7) */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-[#1E293B] text-white">
                <th
                  scope="col"
                  className="sticky left-0 z-10 bg-[#1E293B] px-4 py-3 font-semibold whitespace-nowrap border-r border-slate-700"
                >
                  {t('infoHub.wageColumns.grade')}
                </th>
                <th scope="col" className="px-3.5 py-3 text-right font-semibold whitespace-nowrap">
                  {t('infoHub.wageColumns.basic')}
                </th>
                <th scope="col" className="px-3.5 py-3 text-right font-semibold whitespace-nowrap">
                  {t('infoHub.wageColumns.houseRent')}
                </th>
                <th scope="col" className="px-3.5 py-3 text-right font-semibold whitespace-nowrap">
                  {t('infoHub.wageColumns.medical')}
                </th>
                <th scope="col" className="px-3.5 py-3 text-right font-semibold whitespace-nowrap">
                  {t('infoHub.wageColumns.transport')}
                </th>
                <th scope="col" className="px-3.5 py-3 text-right font-semibold whitespace-nowrap">
                  {t('infoHub.wageColumns.food')}
                </th>
                <th
                  scope="col"
                  className="px-4 py-3 text-right font-bold whitespace-nowrap bg-emerald-950/60"
                >
                  {t('infoHub.wageColumns.totalGross')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {WAGE_BOARD_2023_GRADES.map((row, idx) => {
                const gradeLabel = language === 'bn' ? row.gradeLabel_bn : row.gradeLabel_en;
                const roleSummary = language === 'bn' ? row.roleSummary_bn : row.roleSummary_en;
                const rowBg = row.isMinimumFloor
                  ? 'bg-emerald-50'
                  : idx % 2 === 0
                  ? 'bg-white'
                  : 'bg-slate-50';

                const stickyBg = rowBg;

                return (
                  <tr key={row.gradeNumber} className={`${rowBg} transition-colors`}>
                    <th
                      scope="row"
                      className={`sticky left-0 z-10 ${stickyBg} px-4 py-3 border-r border-slate-200 align-top min-w-[165px]`}
                    >
                      <div className="font-bold text-[#1E293B] whitespace-nowrap">{gradeLabel}</div>
                      <div className="mt-0.5 text-[11px] font-normal text-slate-500 leading-snug">
                        {roleSummary}
                      </div>
                    </th>
                    <td className="px-3.5 py-3 text-right font-medium text-[#1E293B] tabular-nums whitespace-nowrap">
                      {formatCurrencyBDT(row.basic, language)}
                    </td>
                    <td className="px-3.5 py-3 text-right font-medium text-slate-700 tabular-nums whitespace-nowrap">
                      {formatCurrencyBDT(row.houseRent, language)}
                    </td>
                    <td className="px-3.5 py-3 text-right text-slate-600 tabular-nums whitespace-nowrap">
                      {formatCurrencyBDT(row.medical, language)}
                    </td>
                    <td className="px-3.5 py-3 text-right text-slate-600 tabular-nums whitespace-nowrap">
                      {formatCurrencyBDT(row.transport, language)}
                    </td>
                    <td className="px-3.5 py-3 text-right text-slate-600 tabular-nums whitespace-nowrap">
                      {formatCurrencyBDT(row.food, language)}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-[#008f3b] tabular-nums whitespace-nowrap bg-emerald-50/40">
                      {formatCurrencyBDT(row.totalGross, language)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <p className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 leading-relaxed">
        {t('infoHub.wageBoardNote')}
      </p>
    </div>
  );
};
