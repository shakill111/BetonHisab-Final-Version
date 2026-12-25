import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { readNonSensitiveLanguage } from '../utils/authSessionHelpers';
import bn from './bn.json';
import en from './en.json';

const initialLanguage =
  typeof window !== 'undefined'
    ? readNonSensitiveLanguage(window.localStorage) ?? 'bn'
    : 'bn';

i18n.use(initReactI18next).init({
  resources: {
    bn: { translation: bn },
    en: { translation: en },
  },
  lng: initialLanguage,
  fallbackLng: 'en',
  interpolation: {
    escapeValue: false,
  },
});

export default i18n;
