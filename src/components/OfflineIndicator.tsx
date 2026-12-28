import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      className="no-print fixed bottom-3 left-3 right-3 z-50 flex items-center justify-center gap-2 rounded-lg border border-[#F59E0B] bg-[#92400E] px-3.5 py-2 text-xs font-medium text-white shadow-lg sm:left-auto sm:right-4 sm:bottom-4 sm:w-auto"
      role="status"
      aria-live="polite"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>Offline mode — reconnect to sync with Google Sheets.</span>
    </div>
  );
}
