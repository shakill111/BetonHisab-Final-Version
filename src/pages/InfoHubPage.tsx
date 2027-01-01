import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { BookOpen, Megaphone, PhoneCall, Scale, TableProperties, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { InfoHintButton } from '../components/InfoHintButton';
import { InfoHubGuidesTab } from '../components/InfoHubGuidesTab';
import { InfoHubHelplinesTab } from '../components/InfoHubHelplinesTab';
import { InfoHubLaborLawsTab } from '../components/InfoHubLaborLawsTab';
import { InfoHubWageBoardTab } from '../components/InfoHubWageBoardTab';
import { useApp } from '../context/AppContext';
import { fetchPublishedContentItems } from '../services/platformConfigService';
import type { ContentItem } from '../types/admin';

export type InfoHubTabKey = 'helplines' | 'laws' | 'wage-board' | 'guides';

const TABS: Array<{
  key: InfoHubTabKey;
  labelKey?: string;
  labelBn?: string;
  labelEn?: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'helplines', labelKey: 'infoHub.tabs.helplines', icon: PhoneCall },
  { key: 'laws', labelKey: 'infoHub.tabs.laws', icon: Scale },
  { key: 'wage-board', labelKey: 'infoHub.tabs.wageBoard', icon: TableProperties },
  { key: 'guides', labelBn: 'নোটিশ ও FAQ', labelEn: 'Notices & FAQ', icon: Megaphone },
];

export const InfoHubPage: React.FC<{ defaultTab?: InfoHubTabKey }> = ({
  defaultTab = 'helplines',
}) => {
  const { t } = useTranslation();
  const { language } = useApp();
  const isBn = language === 'bn';
  const [searchParams, setSearchParams] = useSearchParams();
  const paramTab = searchParams.get('tab');

  const resolvedInitial: InfoHubTabKey =
    paramTab === 'laws' || paramTab === 'wage-board' || paramTab === 'helplines' || paramTab === 'guides'
      ? paramTab
      : defaultTab;

  const [activeTab, setActiveTab] = useState<InfoHubTabKey>(resolvedInitial);
  const [latestNotice, setLatestNotice] = useState<ContentItem | null>(null);
  const [noticeDismissed, setNoticeDismissed] = useState(false);

  useEffect(() => {
    if (paramTab === 'laws' || paramTab === 'wage-board' || paramTab === 'helplines' || paramTab === 'guides') {
      setActiveTab(paramTab);
    } else {
      setActiveTab(defaultTab);
    }
  }, [paramTab, defaultTab]);

  useEffect(() => {
    let active = true;
    void fetchPublishedContentItems(['notice']).then((rows) => {
      if (!active) return;
      setLatestNotice(rows[0] ?? null);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSelectTab = (tab: InfoHubTabKey) => {
    if (tab === activeTab) return;
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  return (
    <div className="space-y-4 pb-4">
      {/* Top Header */}
      <header className="px-1">
        <div className="flex items-center gap-3">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-chip bg-[#0C0E12] text-[#B8FF35] shadow-xs"
            aria-hidden="true"
          >
            <BookOpen className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)] leading-tight">
                {t('infoHub.title')}
              </h1>
              <InfoHintButton
                title={t('infoHub.guideInfoTitle')}
                body={t('infoHub.guideInfoBody')}
                ariaLabel={t('infoHub.guideInfoTitle')}
              />
            </div>
            <p className="mt-0.5 text-xs sm:text-[13px] font-medium text-[var(--text-muted)] leading-relaxed">
              {t('infoHub.subtitle')}
            </p>
          </div>
        </div>
      </header>

      {/* Latest published CMS Notice banner */}
      {latestNotice && !noticeDismissed && activeTab !== 'guides' && (
        <div className="rounded-card border border-[#5EC200]/45 dark:border-[#B8FF35]/35 bg-[var(--bg-surface)] dark:bg-[#12151B] px-4 py-3 flex items-start justify-between gap-3">
          <button
            type="button"
            onClick={() => handleSelectTab('guides')}
            className="text-left min-w-0 flex-1 flex items-start gap-2.5"
          >
            <Megaphone className="h-4 w-4 text-accent-neon shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                {isBn && latestNotice.title_bn ? latestNotice.title_bn : latestNotice.title_en}
              </p>
              <p className="text-[11px] text-[var(--text-secondary)] truncate">
                {isBn ? 'বিস্তারিত দেখতে ট্যাপ করুন →' : 'Tap to read full notice →'}
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setNoticeDismissed(true)}
            aria-label={isBn ? 'নোটিশ বন্ধ করুন' : 'Dismiss notice'}
            className="shrink-0 rounded-control p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Segmented Control (4 Tabs) */}
      <div
        role="tablist"
        aria-label={t('infoHub.title')}
        className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-control bg-[var(--bg-surface-2)] p-1"
      >
        {TABS.map(({ key, labelKey, labelBn, labelEn, icon: Icon }) => {
          const isActive = activeTab === key;
          const label = labelKey ? t(labelKey) : isBn ? labelBn : labelEn;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleSelectTab(key)}
              className={`relative min-h-[var(--btn-h-sm)] rounded-[calc(var(--radius-control)-4px)] px-2 py-2 text-[length:var(--btn-text-xs)] sm:text-[length:var(--btn-text-sm)] font-bold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ${
                isActive
                  ? 'text-[#B8FF35]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="info-hub-active-tab"
                  transition={{ type: 'spring', stiffness: 620, damping: 38, mass: 0.7 }}
                  className="app-btn-selected absolute inset-0 rounded-[calc(var(--radius-control)-4px)]"
                  aria-hidden="true"
                />
              )}
              <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="relative z-10 truncate">{label}</span>
            </button>
          );
        })}
      </div>

      {/* Instant Animated Tab Panel */}
      <motion.div
        key={activeTab}
        role="tabpanel"
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.08, ease: [0.2, 0, 0, 1] }}
      >
        {activeTab === 'helplines' && <InfoHubHelplinesTab />}
        {activeTab === 'laws' && <InfoHubLaborLawsTab />}
        {activeTab === 'wage-board' && <InfoHubWageBoardTab />}
        {activeTab === 'guides' && <InfoHubGuidesTab />}
      </motion.div>
    </div>
  );
};
