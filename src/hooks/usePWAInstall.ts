import { useCallback, useEffect, useState } from 'react';
import {
  readA2HSDismissedAt,
  recordSessionVisit,
  saveA2HSDismissedAt,
  shouldShowA2HSPrompt,
} from '../utils/a2hsEngine';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [visitCount, setVisitCount] = useState(1);
  const [dismissedAt, setDismissedAt] = useState<number | null>(() => readA2HSDismissedAt());

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));

    setVisitCount(recordSessionVisit());

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = useCallback(async () => {
    if (!deferredPrompt) return false;
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      setDeferredPrompt(null);
    }
  }, [deferredPrompt]);

  const dismissA2HS = useCallback(() => {
    const now = Date.now();
    saveA2HSDismissedAt(now);
    setDismissedAt(now);
  }, []);

  const shouldPromptA2HS = shouldShowA2HSPrompt({
    visitCount,
    isInstalled,
    isInstallable: !!deferredPrompt,
    isIOS,
    dismissedAt,
  });

  return {
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
    visitCount,
    shouldPromptA2HS,
    install,
    dismissA2HS,
  };
}
