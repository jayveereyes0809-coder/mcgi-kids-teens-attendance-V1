import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { AppIcon } from './AppIcon';

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar' | 'inline';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
      return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  const buttonClasses =
    variant === 'sidebar'
      ? 'inline-flex w-full items-center justify-center gap-2 rounded-md border border-[#F5B82E]/50 bg-[#F5B82E]/15 px-3 py-2 text-xs font-semibold text-[#FCD34D] transition-colors hover:bg-[#F5B82E]/25 whitespace-nowrap'
      : variant === 'header'
        ? 'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-[#F5B82E]/70 bg-[#F5B82E] px-2.5 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#FCD34D] sm:h-9 sm:px-3 whitespace-nowrap'
        : 'inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[#1B437A]/25 bg-[#EDF4FF] px-2.5 py-1.5 text-[11px] font-semibold text-[#122F5C] transition-colors hover:bg-[#DBEAFE] whitespace-nowrap';

  return (
    <>
      <button type="button" onClick={handleClick} className={buttonClasses}>
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>{isIOS && !isInstallable ? 'Install App' : 'Install App'}</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-[#E4E7EC] bg-white p-5 text-[#0F172A] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <AppIcon size="sm" />
                <div>
                  <h2
                    id="ios-install-title"
                    className="text-sm font-bold text-[#122F5C]"
                  >
                    Install sa iPhone / iPad
                  </h2>
                  <p className="text-[11px] text-[#64748B]">
                    Safari Home Screen App
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close install instructions"
                className="rounded-md p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <ol className="mt-4 space-y-2.5 text-xs leading-relaxed text-[#334155]">
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#122F5C] text-[10px] font-bold text-white">
                  1
                </span>
                <span>
                  I-tap ang <strong>Share</strong> button{' '}
                  <Share className="inline h-3.5 w-3.5 align-text-bottom text-[#1D4ED8]" />{' '}
                  sa toolbar ng Safari.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#122F5C] text-[10px] font-bold text-white">
                  2
                </span>
                <span>
                  Mag-scroll pababa at piliin ang{' '}
                  <strong>Add to Home Screen</strong>.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#122F5C] text-[10px] font-bold text-white">
                  3
                </span>
                <span>
                  I-tap ang <strong>Add</strong> para lumabas sa home screen mo.
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 h-9 w-full rounded-md bg-[#122F5C] text-xs font-semibold text-white transition-colors hover:bg-[#1B437A]"
            >
              OK, Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
