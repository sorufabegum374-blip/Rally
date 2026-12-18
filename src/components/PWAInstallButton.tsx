import React, { useState } from 'react';
import { Download, Share2, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { canInstall, isInstalled, isIos, installApp } = usePWAInstall();
  const [showIosGuide, setShowIosGuide] = useState(false);

  if (isInstalled) return null;

  if (canInstall) {
    return (
      <button
        onClick={() => {
          void installApp();
        }}
        className="flex items-center gap-2 rounded-lg border border-amber-400/50 bg-[#0a0f18]/85 px-4 py-3.5 font-display text-sm font-semibold text-amber-200 transition-colors hover:bg-amber-500/20"
      >
        <Download className="h-4 w-4 text-amber-400" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIos) {
    return (
      <>
        <button
          onClick={() => setShowIosGuide(true)}
          className="flex items-center gap-2 rounded-lg border border-white/25 bg-[#0a0f18]/80 px-4 py-3.5 font-display text-sm font-semibold text-slate-100 transition-colors hover:border-amber-400/60"
        >
          <Share2 className="h-4 w-4 text-amber-400" />
          <span>Add to Home</span>
        </button>

        {showIosGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <div className="relative w-full max-w-sm rounded-xl border border-white/15 bg-[#0e1420] p-5 text-left shadow-2xl">
              <button
                onClick={() => setShowIosGuide(false)}
                className="absolute right-3 top-3 rounded-lg p-1 text-slate-400 hover:text-white"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
              <h3 className="font-display text-lg font-bold text-white">Install Earth Horizon</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                Tap the Share button in Safari, then choose <span className="font-semibold text-amber-300">Add to Home Screen</span> to launch Earth Horizon fullscreen in landscape.
              </p>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
