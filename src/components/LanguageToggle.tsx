import React from 'react';
import { motion } from 'motion/react';
import { Globe } from 'lucide-react';
import { useApp } from '../context/AppContext';

interface LanguageToggleProps {
  variant?: 'light' | 'dark';
}

export const LanguageToggle: React.FC<LanguageToggleProps> = ({ variant }) => {
  const { language, setLanguage } = useApp();

  const toggleLanguage = () => {
    setLanguage(language === 'bn' ? 'en' : 'bn');
  };

  const forceDark = variant === 'dark';

  return (
    <button
      type="button"
      onClick={toggleLanguage}
      aria-label={language === 'bn' ? 'Switch language to English' : 'ভাষা বাংলায় পরিবর্তন করুন'}
      className={`btn-sm app-press px-3 rounded-control flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
        forceDark
          ? 'bg-[#181C26] text-white'
          : 'bg-[var(--bg-surface-2)] text-[var(--text-primary)]'
      }`}
    >
      <Globe className="w-3.5 h-3.5 text-accent-neon shrink-0" aria-hidden="true" />
      <motion.span
        key={language}
        initial={{ opacity: 0, y: -2 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.07 }}
        className="inline-block min-w-[34px] text-center"
      >
        {language === 'bn' ? 'বাংলা' : 'EN'}
      </motion.span>
    </button>
  );
};
