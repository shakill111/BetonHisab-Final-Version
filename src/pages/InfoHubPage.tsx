import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { BookOpen, PhoneCall, Scale, TableProperties } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { InfoHubHelplinesTab } from '../components/InfoHubHelplinesTab';
import { InfoHubLaborLawsTab } from '../components/InfoHubLaborLawsTab';
import { InfoHubWageBoardTab } from '../components/InfoHubWageBoardTab';

export type InfoHubTabKey = 'helplines' | 'laws' | 'wage-board';

const TABS: Array<{
  key: InfoHubTabKey;
  labelKey: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'helplines', labelKey: 'infoHub.tabs.helplines', icon: PhoneCall },
  { key: 'laws', labelKey: 'infoHub.tabs.laws', icon: Scale },
  { key: 'wage-board', labelKey: 'infoHub.tabs.wageBoard', icon: TableProperties },
];

export const InfoHubPage: React.FC<{ defaultTab?: InfoHubTabKey }> = ({
  defaultTab = 'helplines',
}) => {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramTab = searchParams.get('tab');

  const resolvedInitial: InfoHubTabKey =
    paramTab === 'laws' || paramTab === 'wage-board' || paramTab === 'helplines'
      ? paramTab
      : defaultTab;

  const [activeTab, setActiveTab] = useState<InfoHubTabKey>(resolvedInitial);

  useEffect(() => {
    if (paramTab === 'laws' || paramTab === 'wage-board' || paramTab === 'helplines') {
      setActiveTab(paramTab);
    }
  }, [paramTab]);

  const handleSelectTab = (tab: InfoHubTabKey) => {
    setActiveTab(tab);
    setSearchParams({ tab }, { replace: true });
  };

  return (
    <div className="space-y-4 pb-4">
      {/* Top Header */}
      <header className="px-1">
        <div className="flex items-center gap-3">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#090D0A] text-[#B8FF35] border border-[#B8FF35]/30 shadow-xs"
            aria-hidden="true"
          >
            <BookOpen className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-extrabold text-[var(--text-primary)] leading-tight">
              {t('infoHub.title')}
            </h1>
            <p className="mt-0.5 text-xs text-[var(--text-muted)] leading-relaxed">
              {t('infoHub.subtitle')}
            </p>
          </div>
        </div>
      </header>

      {/* Segmented Control (3 Tabs) */}
      <div
        role="tablist"
        aria-label={t('infoHub.title')}
        className="grid grid-cols-3 gap-1 rounded-2xl glossy-subcard p-1"
      >
        {TABS.map(({ key, labelKey, icon: Icon }) => {
          const isActive = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleSelectTab(key)}
              className={`relative min-h-[42px] rounded-xl px-2 py-2 text-[13px] sm:text-sm font-extrabold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ${
                isActive
                  ? 'text-[#B8FF35] dark:text-[#090D0A]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="info-hub-active-tab"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-xl bg-[#090D0A] dark:bg-[#B8FF35] shadow-sm"
                  aria-hidden="true"
                />
              )}
              <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="relative z-10 truncate">{t(labelKey)}</span>
            </button>
          );
        })}
      </div>

      {/* Animated Tab Panel */}
      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          role="tabpanel"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.16 }}
        >
          {activeTab === 'helplines' && <InfoHubHelplinesTab />}
          {activeTab === 'laws' && <InfoHubLaborLawsTab />}
          {activeTab === 'wage-board' && <InfoHubWageBoardTab />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
