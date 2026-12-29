import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Download, X, Share, PlusSquare, MonitorDown, Smartphone } from 'lucide-react';
import { useOnlineStatus } from './OfflineIndicator';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface DownloadAppPopupProps {
  appIcon?: string;
  appName?: string;
  enabled?: boolean;
}

const INSTALLED_STORAGE_KEY = 'plus-launcher-app-installed';
const NEXT_PROMPT_STORAGE_KEY = 'plus-launcher-download-next-at';

const MIN_REMIND_MS = 5 * 60 * 1000;  // 5 minutes
const MAX_REMIND_MS = 15 * 60 * 1000; // 15 minutes
const INITIAL_DELAY_MS = 2500;        // Brief delay on initial load

// Capture beforeinstallprompt at module load so events fired on the login screen aren't missed
let capturedInstallPrompt: BeforeInstallPromptEvent | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    capturedInstallPrompt = e as BeforeInstallPromptEvent;
  });
}

function getRandomRemindDelayMs(): number {
  return Math.floor(MIN_REMIND_MS + Math.random() * (MAX_REMIND_MS - MIN_REMIND_MS));
}

function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

const DownloadAppPopup: React.FC<DownloadAppPopupProps> = ({
  appIcon,
  appName = 'Plus+Launcher',
  enabled = true,
}) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => capturedInstallPrompt
  );
  const isOnline = useOnlineStatus();
  const [isInstalled, setIsInstalled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return isRunningStandalone() || localStorage.getItem(INSTALLED_STORAGE_KEY) === 'true';
  });
  const [isIOS, setIsIOS] = useState<boolean>(false);
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [showInstructions, setShowInstructions] = useState<boolean>(false);
  const [isInstalling, setIsInstalling] = useState<boolean>(false);

  const timerRef = useRef<number | null>(null);

  const clearScheduledTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const scheduleNextPrompt = useCallback(
    (delayMs: number) => {
      clearScheduledTimer();
      const targetTime = Date.now() + delayMs;
      try {
        localStorage.setItem(NEXT_PROMPT_STORAGE_KEY, String(targetTime));
      } catch {
        // Ignore storage quota errors
      }
      timerRef.current = window.setTimeout(() => {
        if (!isRunningStandalone() && localStorage.getItem(INSTALLED_STORAGE_KEY) !== 'true') {
          setShowInstructions(false);
          setIsOpen(true);
        }
      }, delayMs);
    },
    [clearScheduledTimer]
  );

  // Detect platform & listen for PWA install events
  useEffect(() => {
    const standalone = isRunningStandalone();
    if (standalone) {
      setIsInstalled(true);
      try {
        localStorage.setItem(INSTALLED_STORAGE_KEY, 'true');
      } catch {
        // Ignore storage errors
      }
      return;
    }

    const ua = window.navigator.userAgent.toLowerCase();
    const iosDevice =
      /iphone|ipad|ipod/.test(ua) ||
      (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
    setIsIOS(iosDevice);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      capturedInstallPrompt = e as BeforeInstallPromptEvent;
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      clearScheduledTimer();
      setIsInstalled(true);
      setIsOpen(false);
      capturedInstallPrompt = null;
      setDeferredPrompt(null);
      try {
        localStorage.setItem(INSTALLED_STORAGE_KEY, 'true');
        localStorage.removeItem(NEXT_PROMPT_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, [clearScheduledTimer]);

  // Schedule popup display & re-prompt check on tab focus/visibility change
  useEffect(() => {
    if (!enabled || isInstalled) {
      clearScheduledTimer();
      setIsOpen(false);
      return;
    }

    if (isOpen) {
      clearScheduledTimer();
      return;
    }

    const checkAndSchedule = () => {
      clearScheduledTimer();
      if (isRunningStandalone() || localStorage.getItem(INSTALLED_STORAGE_KEY) === 'true') {
        setIsInstalled(true);
        setIsOpen(false);
        return;
      }

      const rawNextAt = localStorage.getItem(NEXT_PROMPT_STORAGE_KEY);
      const nextAt = rawNextAt ? parseInt(rawNextAt, 10) : NaN;
      const now = Date.now();

      if (!Number.isNaN(nextAt) && nextAt > now) {
        const remaining = nextAt - now;
        timerRef.current = window.setTimeout(() => {
          setShowInstructions(false);
          setIsOpen(true);
        }, remaining);
      } else {
        timerRef.current = window.setTimeout(() => {
          setShowInstructions(false);
          setIsOpen(true);
        }, INITIAL_DELAY_MS);
      }
    };

    checkAndSchedule();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !isOpen) {
        const rawNextAt = localStorage.getItem(NEXT_PROMPT_STORAGE_KEY);
        const nextAt = rawNextAt ? parseInt(rawNextAt, 10) : NaN;
        if (!Number.isNaN(nextAt) && Date.now() >= nextAt) {
          clearScheduledTimer();
          setShowInstructions(false);
          setIsOpen(true);
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearScheduledTimer();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [enabled, isInstalled, isOpen, clearScheduledTimer]);

  const handleDecline = () => {
    setIsOpen(false);
    setShowInstructions(false);
    const delayMs = getRandomRemindDelayMs();
    scheduleNextPrompt(delayMs);
  };

  const handleInstall = async () => {
    if (deferredPrompt) {
      try {
        setIsInstalling(true);
        await deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') {
          clearScheduledTimer();
          setIsInstalled(true);
          setIsOpen(false);
          capturedInstallPrompt = null;
          setDeferredPrompt(null);
          try {
            localStorage.setItem(INSTALLED_STORAGE_KEY, 'true');
            localStorage.removeItem(NEXT_PROMPT_STORAGE_KEY);
          } catch {
            // Ignore storage errors
          }
        } else {
          capturedInstallPrompt = null;
          setDeferredPrompt(null);
          handleDecline();
        }
      } catch {
        setShowInstructions(true);
      } finally {
        setIsInstalling(false);
      }
      return;
    }

    // Fallback when native beforeinstallprompt isn't available (iOS Safari or unsupported browser)
    setShowInstructions(true);
  };

  if (!enabled || isInstalled || !isOpen) {
    return null;
  }

  return (
    <div
      className={`fixed ${isOnline ? 'bottom-4' : 'bottom-16 sm:bottom-4'} inset-x-4 z-50 flex justify-center pointer-events-none animate-in fade-in slide-in-from-bottom-4 duration-300`}
      role="dialog"
      aria-live="polite"
      aria-labelledby="download-app-title"
    >
      <div className="pointer-events-auto relative w-full max-w-md rounded-2xl bg-gray-900/95 backdrop-blur-xl border border-white/15 p-3.5 text-white shadow-2xl shadow-black/50 overflow-hidden">
        {/* Soft colorful ambient glow matching the app icon */}
        <div className="absolute -bottom-12 left-1/2 -translate-x-1/2 w-56 h-24 rounded-full bg-gradient-to-r from-cyan-500/20 via-purple-500/25 to-pink-500/20 blur-2xl pointer-events-none" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="p-0.5 rounded-xl bg-gradient-to-br from-cyan-400/50 via-purple-500/50 to-pink-500/50 shadow-md shadow-purple-500/20 shrink-0">
            <img
              src={appIcon || '/icon-192.png?v=2'}
              alt={appName}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-[10px] object-cover bg-gray-950"
            />
          </div>

          <div className="flex-1 min-w-0">
            <h2 id="download-app-title" className="text-sm font-bold tracking-tight text-white truncate">
              Download {appName}
            </h2>
            {!showInstructions && (
              <p className="text-[11px] text-gray-300 leading-snug line-clamp-1">
                Install for quick one-tap full-screen launch.
              </p>
            )}
          </div>

          {!showInstructions && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={handleInstall}
                disabled={isInstalling}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:via-indigo-500 hover:to-purple-500 active:scale-[0.98] px-3 py-1.5 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 transition-all cursor-pointer disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isInstalling ? 'Opening...' : 'Download'}</span>
              </button>
              <button
                onClick={handleDecline}
                aria-label="Decline download prompt"
                title="Not now"
                className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {showInstructions && (
            <button
              onClick={handleDecline}
              aria-label="Close download prompt"
              className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {showInstructions && (
          <div className="relative z-10 mt-3 space-y-2.5">
            {isIOS ? (
              <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 space-y-1.5 text-xs text-gray-200">
                <div className="flex items-center gap-1.5 text-blue-300 font-semibold">
                  <Smartphone className="w-3.5 h-3.5 shrink-0" />
                  <span>Install on iPhone or iPad</span>
                </div>
                <ol className="space-y-1.5 text-gray-300">
                  <li className="flex items-center gap-2">
                    <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-white/10 text-[10px] font-bold shrink-0">
                      1
                    </span>
                    <span className="flex items-center gap-1 flex-wrap">
                      Tap <Share className="w-3 h-3 text-blue-400 inline" /> <strong>Share</strong> in Safari
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-white/10 text-[10px] font-bold shrink-0">
                      2
                    </span>
                    <span className="flex items-center gap-1 flex-wrap">
                      Choose <PlusSquare className="w-3 h-3 text-blue-400 inline" /> <strong>Add to Home Screen</strong>
                    </span>
                  </li>
                </ol>
              </div>
            ) : (
              <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 space-y-1 text-xs text-gray-200">
                <div className="flex items-center gap-1.5 text-blue-300 font-semibold">
                  <MonitorDown className="w-3.5 h-3.5 shrink-0" />
                  <span>Install from your browser</span>
                </div>
                <p className="text-gray-300 leading-relaxed">
                  Open your browser menu or address bar install icon and select{' '}
                  <strong className="text-white">Install {appName}</strong> or{' '}
                  <strong className="text-white">Add to Home Screen</strong>.
                </p>
              </div>
            )}

            <button
              onClick={handleDecline}
              className="w-full rounded-lg bg-white/10 hover:bg-white/15 border border-white/10 px-3 py-1.5 text-xs font-medium text-white transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default DownloadAppPopup;
