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
      <section className="rounded-3xl glossy-card overflow-hidden">
        {/* Financial Document Header */}
        <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-5 py-4">
          <div className="flex items-start gap-3">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#090D0A] text-[#B8FF35] border border-[#B8FF35]/30"
              aria-hidden="true"
            >
              <FileSpreadsheet className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold tracking-tight text-[var(--text-primary)] leading-snug">
                {t('infoHub.wageBoardTitle')}
              </h2>
              <p className="mt-0.5 text-xs font-medium text-[var(--text-muted)] leading-relaxed">
                {t('infoHub.wageBoardSubtitle')}
              </p>
            </div>
          </div>
        </div>

        {/* Scrollable Financial Table (Grades 1 to 7) */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-[#28312A] bg-[#090D0A] text-white">
                <th
                  scope="col"
                  className="sticky left-0 z-10 bg-[#090D0A] px-4 py-3 font-semibold whitespace-nowrap border-r border-[#28312A]"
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
                  className="px-4 py-3 text-right font-extrabold whitespace-nowrap bg-[#141A16] text-[#B8FF35]"
                >
                  {t('infoHub.wageColumns.totalGross')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {WAGE_BOARD_2023_GRADES.map((row, idx) => {
                const gradeLabel = language === 'bn' ? row.gradeLabel_bn : row.gradeLabel_en;
                const roleSummary = language === 'bn' ? row.roleSummary_bn : row.roleSummary_en;
                const rowBg = row.isMinimumFloor
                  ? 'bg-[#EEF9D8] dark:bg-[#1A2611]'
                  : idx % 2 === 0
                  ? 'bg-[var(--bg-surface)]'
                  : 'bg-[var(--bg-surface-2)]';

                return (
                  <tr key={row.gradeNumber} className={`${rowBg} transition-colors`}>
                    <th
                      scope="row"
                      className={`sticky left-0 z-10 ${rowBg} px-4 py-3 border-r border-[var(--border-subtle)] align-top min-w-[165px]`}
                    >
                      <div className="font-bold text-[var(--text-primary)] whitespace-nowrap">{gradeLabel}</div>
                      <div className="mt-0.5 text-[11px] font-normal text-[var(--text-muted)] leading-snug">
                        {roleSummary}
                      </div>
                    </th>
                    <td className="px-3.5 py-3 text-right font-semibold text-[var(--text-primary)] tabular-nums whitespace-nowrap">
                      {formatCurrencyBDT(row.basic, language)}
                    </td>
                    <td className="px-3.5 py-3 text-right font-medium text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                      {formatCurrencyBDT(row.houseRent, language)}
                    </td>
                    <td className="px-3.5 py-3 text-right text-[var(--text-muted)] tabular-nums whitespace-nowrap">
                      {formatCurrencyBDT(row.medical, language)}
                    </td>
                    <td className="px-3.5 py-3 text-right text-[var(--text-muted)] tabular-nums whitespace-nowrap">
                      {formatCurrencyBDT(row.transport, language)}
                    </td>
                    <td className="px-3.5 py-3 text-right text-[var(--text-muted)] tabular-nums whitespace-nowrap">
                      {formatCurrencyBDT(row.food, language)}
                    </td>
                    <td className="px-4 py-3 text-right font-extrabold text-accent-neon tabular-nums whitespace-nowrap bg-[#75E900]/8 dark:bg-[#B8FF35]/8">
                      {formatCurrencyBDT(row.totalGross, language)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <p className="rounded-2xl glossy-card px-4 py-3 text-xs text-[var(--text-secondary)] leading-relaxed">
        {t('infoHub.wageBoardNote')}
      </p>
    </div>
  );
};
