import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initPWAServiceWorker } from './hooks/usePWAUpdate';
import './i18n';
import App from './App.tsx';
import './index.css';

initPWAServiceWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
