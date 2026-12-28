import { FileSpreadsheet, Printer, Users, WifiOff } from 'lucide-react';
import { APP_TITLE, CATEGORY_THEMES } from '../types/attendance';
import { isInAppBrowser } from '../lib/auth';
import { formatOfflineSavedTime, OfflineWorkspaceSnapshot } from '../lib/offlineStorage';
import { AppIcon } from './AppIcon';
import { PWAInstallButton } from './PWAInstallButton';
import { OfflineIndicator } from './OfflineIndicator';

interface SignedOutLandingProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
  offlineSnapshot: OfflineWorkspaceSnapshot | null;
  onContinueOffline: () => void;
}

export function SignedOutLanding({
  onSignIn,
  isSigningIn,
  notice,
  offlineSnapshot,
  onContinueOffline,
}: SignedOutLandingProps) {
  const inAppBrowser = isInAppBrowser();
  const isBrowserOffline =
    typeof navigator !== 'undefined' && !navigator.onLine;
  const hasSavedOfflineData =
    offlineSnapshot !== null &&
    (offlineSnapshot.records.length > 0 ||
      offlineSnapshot.masterlist.length > 0 ||
      offlineSnapshot.activeSheet !== null);

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#EDF4FF] via-[#F5F8FD] to-[#F2F6FC] text-[#0F172A]">
      <header className="border-b-2 border-[#E5A91C] bg-[#122F5C] text-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:h-16 sm:gap-8 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <AppIcon size="sm" />
            <span className="truncate font-display text-xs font-bold tracking-tight text-white sm:text-base">
              {APP_TITLE}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <span className="hidden text-xs text-[#CBD5E1] sm:inline whitespace-nowrap shrink-0">
              Attendance &amp; Masterlist Sheet Tool
            </span>
            <PWAInstallButton variant="header" />
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl grid-cols-1 items-stretch gap-8 px-4 py-8 sm:px-6 sm:py-14 lg:grid-cols-12 lg:gap-12 lg:py-24">
        <div className="flex flex-col justify-center lg:col-span-6">
          <div className="mb-5 flex items-center gap-4">
            <AppIcon size="lg" />
            <div>
              <p className="text-xs font-semibold tracking-wide text-[#1D4ED8]">
                Google Sheets &amp; Google Drive Workspace
              </p>
              <p className="font-display text-sm font-bold text-[#0F172A]">
                {APP_TITLE}
              </p>
            </div>
          </div>
          <h1 className="mt-3 text-balance text-3xl font-bold leading-tight tracking-tight text-[#0F172A] sm:text-4xl">
            Monitor Kids &amp; Teens attendance with a ready-to-print sheet.
          </h1>
          <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-[#475569]">
            Connect your Google account to create your{' '}
            <strong className="font-semibold text-[#0F172A]">
              {APP_TITLE}
            </strong>{' '}
            spreadsheet—or automatically continue using your existing priority
            sheet—with formatted Teens, Senior, and Junior sections and a synced
            Masterlist.
          </p>

          <div className="mt-8 flex flex-col items-start gap-3">
            <button
              type="button"
              onClick={onSignIn}
              disabled={isSigningIn}
              className="gsi-material-button"
            >
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    style={{ display: 'block' }}
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </div>
                <span>
                  {isSigningIn ? 'Signing in...' : 'Sign in with Google'}
                </span>
              </div>
            </button>

            {(hasSavedOfflineData || isBrowserOffline) && (
              <div className="flex flex-col items-start gap-1.5">
                <button
                  type="button"
                  onClick={onContinueOffline}
                  className="inline-flex h-10 items-center gap-2 rounded-md border border-[#122F5C]/25 bg-white px-4 text-xs font-semibold text-[#122F5C] shadow-xs transition-colors hover:bg-[#EDF4FF] whitespace-nowrap"
                >
                  <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#B45309]" />
                  <span>
                    {hasSavedOfflineData
                      ? 'Continue Offline (Saved Data)'
                      : 'Start Offline Mode'}
                  </span>
                </button>
                {hasSavedOfflineData && offlineSnapshot && (
                  <p className="max-w-md text-[11px] text-[#475569]">
                    Ready on this device: {offlineSnapshot.masterlist.length} Masterlist ·{' '}
                    {offlineSnapshot.records.length} entries
                    {offlineSnapshot.hasUnsavedChanges ? ' · May unsynced changes' : ''}
                    {offlineSnapshot.savedAt
                      ? ` (${formatOfflineSavedTime(offlineSnapshot.savedAt)})`
                      : ''}
                  </p>
                )}
              </div>
            )}

            {inAppBrowser && (
              <div
                className="max-w-md rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs leading-relaxed text-[#92400E]"
                role="note"
              >
                Mukhang nakabukas ito sa in-app browser (Messenger / Facebook / Viber). I-tap ang menu (<strong>•••</strong>) at piliin ang <strong>Open in Chrome / Safari</strong> para gumana ang Sign in with Google.
              </div>
            )}

            {notice && (
              <div
                className="max-w-md rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs leading-relaxed text-[#991B1B]"
                role="alert"
              >
                {notice}
              </div>
            )}

            <p className="max-w-md text-[11px] leading-relaxed text-[#64748B]">
              Bawat Google account na magsa-sign in ay gagawa at magme-maintain ng sariling{' '}
              <strong className="font-medium text-[#334155]">{APP_TITLE}</strong>{' '}
              spreadsheet sa sarili nitong Google Drive.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 border-t border-[#E4E7EC] pt-8 sm:grid-cols-3">
            <div>
              <FileSpreadsheet className="h-4 w-4 text-[#1B437A]" />
              <p className="mt-2 text-sm font-semibold text-[#0F172A]">
                Priority Sheet
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                Reuses your existing sheet automatically unless you create a new
                one.
              </p>
            </div>
            <div>
              <Users className="h-4 w-4 text-[#1B437A]" />
              <p className="mt-2 text-sm font-semibold text-[#0F172A]">
                Synced Masterlist
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                Pick a name to auto-fill age and category across Teens, Senior,
                and Junior.
              </p>
            </div>
            <div>
              <Printer className="h-4 w-4 text-[#1B437A]" />
              <p className="mt-2 text-sm font-semibold text-[#0F172A]">
                Print &amp; Send Ready
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                Clean Google Sheet tabs, print layout, and copyable text summary.
              </p>
            </div>
          </div>
        </div>

        {/* Structural layout blueprint (no fake names or counts) */}
        <div className="flex flex-col justify-center lg:col-span-6">
          <div className="rounded-lg border border-[#E4E7EC] bg-white p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#E4E7EC] pb-3">
              <span className="text-xs font-semibold text-[#0F172A]">
                Sheet Structure Blueprint
              </span>
              <span className="text-[11px] text-[#64748B]">
                ATTENDANCE · MASTERLIST · LOG
              </span>
            </div>

            <div className="mt-4 overflow-hidden border border-[#475569] sm:mt-5">
              <div className="bg-[#1B437A] px-3 py-2 text-center text-[11px] font-bold tracking-wide text-white sm:px-4 sm:text-xs">
                {APP_TITLE}
              </div>

              <div className="space-y-3 bg-white p-2.5 sm:space-y-4 sm:p-4">
                {(['TEENS', 'SENIOR', 'JUNIOR'] as const).map((cat) => {
                  const theme = CATEGORY_THEMES[cat];
                  return (
                    <div key={cat} className="border border-[#475569]">
                      <div className={`grid grid-cols-3 border-b border-[#CBD5E1] px-3 py-1.5 text-[11px] font-bold ${theme.headerBg}`}>
                        <span className={`col-span-2 ${theme.headerText}`}>{cat}</span>
                        <span className="text-right font-mono text-[#0F172A]">
                          DATE
                        </span>
                      </div>
                      <div className={`grid grid-cols-3 border-b border-[#475569] text-[10px] font-bold text-[#0F172A] ${theme.subHeaderBg}`}>
                        <div className="border-r border-[#CBD5E1] px-3 py-1">
                          FULL NAME
                        </div>
                        <div className="col-span-2 px-3 py-1 text-center">
                          GATHERING
                        </div>
                      </div>
                      <div className="grid grid-cols-3 bg-white px-3 py-2 text-[11px] text-[#94A3B8]">
                        <span className="border-r border-[#CBD5E1] pr-2">
                          Name field
                        </span>
                        <span className="col-span-2 pl-2">
                          Gathering - Via
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <p className="mt-3 text-xs text-[#64748B]">
              Only the <strong className="font-medium text-[#334155]">GATHERING</strong>{' '}
              header merges two cells. Blank spacing separates Teens, Senior,
              and Junior automatically.
            </p>
          </div>
        </div>
      </main>
      <OfflineIndicator />
    </div>
  );
}
