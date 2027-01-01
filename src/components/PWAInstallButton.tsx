import React, { useState } from 'react';
import { Download, Share, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  variant?: 'drawer' | 'compact' | 'hero';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'drawer',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const isInAppBrowser =
    typeof navigator !== 'undefined' &&
    /linkedinapp|fban|fbav|instagram|whatsapp|line\/|twitter/i.test(
      navigator.userAgent,
    );

  const baseClass =
    variant === 'hero'
      ? 'w-full min-h-[50px] rounded-2xl border border-white/25 bg-white/10 backdrop-blur-xs px-6 text-[15px] font-semibold text-white flex items-center justify-center gap-2 hover:bg-white/18 transition-all active:scale-[0.98] whitespace-nowrap'
      : variant === 'compact'
        ? 'inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-xl border border-white/20 bg-white/10 text-sm font-medium text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0'
        : 'w-full flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#059669] text-sm font-semibold text-white hover:bg-[#047857] transition-colors active:scale-[0.98] whitespace-nowrap shrink-0';

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button type="button" onClick={handleClick} className={baseClass}>
        {isIOS && !isInstallable ? (
          <Share className="w-4 h-4 shrink-0" />
        ) : (
          <Download className="w-4 h-4 shrink-0" />
        )}
        <span>
          {isInstallable
            ? 'Install App'
            : isIOS
              ? 'Install on iPhone'
              : 'Install Mobile App'}
        </span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4 animate-fade-in text-[#141816]"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-2xl animate-sheet-up text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-lg font-bold text-[#141816]">
                Install PulseTrack
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-[#525B56] hover:bg-[#EEF1EE]"
                aria-label="Close install guide"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isInAppBrowser && (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 leading-relaxed">
                You are viewing inside an in-app browser. Tap the menu (
                <strong>⋮</strong> or <strong>⋯</strong>) and choose{' '}
                <strong>Open in Chrome / Safari</strong> first to install.
              </div>
            )}

            {isIOS ? (
              <ol className="mt-4 space-y-3 text-sm text-[#525B56] leading-relaxed">
                <li>
                  1. Open this link in{' '}
                  <strong className="text-[#141816]">Safari</strong>.
                </li>
                <li>
                  2. Tap the <strong className="text-[#141816]">Share</strong>{' '}
                  icon in your toolbar.
                </li>
                <li>
                  3. Scroll down and tap{' '}
                  <strong className="text-[#141816]">Add to Home Screen</strong>
                  , then <strong className="text-[#141816]">Add</strong>.
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-3 text-sm text-[#525B56] leading-relaxed">
                <li>
                  1. On <strong className="text-[#141816]">Android Chrome</strong>
                  , tap the <strong className="text-[#141816]">⋮ menu</strong>{' '}
                  at the top right and select{' '}
                  <strong className="text-[#141816]">Install app</strong> or{' '}
                  <strong className="text-[#141816]">Add to Home screen</strong>.
                </li>
                <li>
                  2. On <strong className="text-[#141816]">Desktop Chrome / Edge</strong>
                  , click the install icon in the right side of the address bar.
                </li>
                <li>
                  3. Once installed, PulseTrack launches full-screen like a
                  native app and works offline.
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full min-h-[44px] rounded-xl bg-[#141816] text-sm font-semibold text-white hover:bg-[#262C29] transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-xl bg-[#141816] px-4 py-2.5 text-xs font-medium text-white shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
      <span className="whitespace-nowrap">Offline · Showing cached view</span>
    </div>
  );
};
