import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Globe } from 'lucide-react';
import { useApp } from '../context/AppContext';

interface LanguageToggleProps {
  variant?: 'light' | 'dark';
}

export const LanguageToggle: React.FC<LanguageToggleProps> = ({ variant = 'light' }) => {
  const { language, setLanguage } = useApp();

  const toggleLanguage = () => {
    setLanguage(language === 'bn' ? 'en' : 'bn');
  };

  return (
    <button
      type="button"
      onClick={toggleLanguage}
      aria-label={language === 'bn' ? 'Switch language to English' : 'ভাষা বাংলায় পরিবর্তন করুন'}
      className={`min-h-[40px] px-3 rounded-2xl border text-xs font-semibold flex items-center gap-1.5 active:scale-95 transition-transform whitespace-nowrap shrink-0 ${
        variant === 'dark'
          ? 'border-slate-700 bg-slate-800/90 text-white hover:bg-slate-700'
          : 'border-slate-200 bg-white text-[#1E293B] hover:bg-slate-50 shadow-xs'
      }`}
    >
      <Globe className="w-3.5 h-3.5 text-[#00C853] shrink-0" aria-hidden="true" />
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={language}
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 4 }}
          transition={{ duration: 0.14 }}
          className="inline-block min-w-[34px] text-center"
        >
          {language === 'bn' ? 'বাংলা' : 'EN'}
        </motion.span>
      </AnimatePresence>
    </button>
  );
};
