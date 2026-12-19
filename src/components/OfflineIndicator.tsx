import { WifiOff } from 'lucide-react';
import { useStudio } from '@/src/contexts/StudioContext';
import { useOnlineStatus } from '@/src/hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  const { queuedCount } = useStudio();

  if (isOnline && queuedCount === 0) return null;

  return (
    <div className="fixed bottom-20 md:bottom-4 left-4 z-40 flex items-center gap-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/90 px-3 py-2 text-xs font-medium text-amber-900 dark:text-amber-200 shadow-sm">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      {!isOnline
        ? queuedCount > 0
          ? `Offline · ${queuedCount} idea${queuedCount > 1 ? 's' : ''} queued`
          : 'Offline · cached shell active'
        : `Syncing ${queuedCount} queued idea${queuedCount > 1 ? 's' : ''}…`}
    </div>
  );
}
