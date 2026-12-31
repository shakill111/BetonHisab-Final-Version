import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initPWAServiceWorker } from './hooks/usePWAUpdate';
import {
  SW_RELOAD_GUARD_KEY,
  hasAnyUnsavedWork,
  safelyReadStorage,
  safelyWriteStorage,
  shouldAutoReloadForUpdate,
} from './utils/pwaLifecycle';
import './i18n';
import App from './App.tsx';
import './index.css';

window.addEventListener('vite:preloadError', (event) => {
  const storage = typeof window !== 'undefined' ? window.sessionStorage : null;
  const alreadyReloaded = safelyReadStorage(storage, SW_RELOAD_GUARD_KEY) === '1';
  if (
    shouldAutoReloadForUpdate({
      hasUnsavedChanges: hasAnyUnsavedWork(),
      isSubmitting: false,
      alreadyReloadedForBuild: alreadyReloaded,
    })
  ) {
    event.preventDefault();
    safelyWriteStorage(storage, SW_RELOAD_GUARD_KEY, '1');
    window.location.reload();
  }
});

initPWAServiceWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
