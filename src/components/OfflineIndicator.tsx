import { WifiOff } from 'lucide-react';
import { useStudio } from '@/src/contexts/StudioContext';
import { useOnlineStatus } from '@/src/hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  const { queuedCount } = useStudio();

  if (isOnline && queuedCount === 0) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 md:bottom-4 left-4 z-[var(--cs-z-toast)] flex items-center gap-2 rounded-[var(--cs-radius-button)] border border-[var(--cs-warning-border)] bg-surface px-3 py-2 text-xs font-medium text-warning-text shadow-[var(--cs-shadow-sm)]"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      {!isOnline
        ? queuedCount > 0
          ? `Offline · ${queuedCount} idea${queuedCount > 1 ? 's' : ''} queued`
          : 'Offline · cached shell active'
        : `Syncing ${queuedCount} queued idea${queuedCount > 1 ? 's' : ''}…`}
    </div>
  );
}
