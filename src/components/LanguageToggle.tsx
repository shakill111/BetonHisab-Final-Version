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
      className={`btn-sm app-press px-3 rounded-control border flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
        forceDark
          ? 'border-white/14 bg-[#14171F] text-white hover:border-[#B8FF35]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
          : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[#75E900]/60 dark:hover:border-[#B8FF35]/50 shadow-[inset_0_1px_0_var(--specular-top),0_1px_2px_rgba(10,12,18,0.05)]'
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
