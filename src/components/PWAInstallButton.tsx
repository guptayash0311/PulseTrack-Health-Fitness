import React, { useState } from 'react';
import { Download, Share, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  variant?: 'drawer' | 'compact';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'drawer',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  const baseClass =
    variant === 'compact'
      ? 'inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-xl border border-[#E2E6E3] bg-white text-sm font-medium text-[#141816] hover:bg-[#EEF1EE] transition-colors whitespace-nowrap shrink-0'
      : 'w-full flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#059669] text-sm font-semibold text-white hover:bg-[#047857] transition-colors active:scale-[0.98] whitespace-nowrap shrink-0';

  if (isInstallable) {
    return (
      <button type="button" onClick={install} className={baseClass}>
        <Download className="w-4 h-4 shrink-0" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={baseClass}
        >
          <Share className="w-4 h-4 shrink-0" />
          <span>Install on iPhone</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4 animate-fade-in">
            <div className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl animate-sheet-up">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-[#141816]">
                  Add PulseTrack to Home Screen
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#525B56] hover:bg-[#EEF1EE]"
                  aria-label="Close install guide"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <ol className="mt-4 space-y-3 text-sm text-[#525B56] leading-relaxed">
                <li>
                  1. Tap the <strong className="text-[#141816]">Share</strong>{' '}
                  icon in your Safari toolbar.
                </li>
                <li>
                  2. Scroll down and choose{' '}
                  <strong className="text-[#141816]">Add to Home Screen</strong>
                  .
                </li>
                <li>
                  3. Tap <strong className="text-[#141816]">Add</strong> to
                  launch PulseTrack like a native app.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 w-full min-h-[44px] rounded-xl bg-[#141816] text-sm font-semibold text-white hover:bg-[#262C29] transition-colors"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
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
