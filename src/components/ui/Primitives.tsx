import { useState, type ReactNode } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { PERMISSION_SUMMARY_MARKER } from '@/src/data/firestoreDebug';
import { cn } from '@/src/lib/utils';

export function ChannelAvatar({
  src,
  name,
  color,
  size = 'md',
}: {
  src?: string;
  name: string;
  color: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}) {
  const [failed, setFailed] = useState(false);
  const dims =
    size === 'xs'
      ? 'w-5 h-5 text-[10px]'
      : size === 'sm'
      ? 'w-7 h-7 text-xs'
      : size === 'lg'
      ? 'w-14 h-14 text-lg'
      : 'w-9 h-9 text-sm';

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={cn(dims, 'rounded-lg object-cover shrink-0 bg-slate-200 dark:bg-slate-800')}
      />
    );
  }

  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <div
      className={cn(
        dims,
        'rounded-lg shrink-0 flex items-center justify-center font-display font-semibold text-white select-none'
      )}
      style={{ backgroundColor: color || '#2563EB' }}
      aria-label={name}
    >
      {initials || 'C'}
    </div>
  );
}

export function AiBadge() {
  return (
    <span className="inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-semibold tracking-wide rounded bg-blue-500/12 text-blue-700 dark:text-blue-300 whitespace-nowrap shrink-0">
      AI
    </span>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/50 dark:bg-[#13161C]/50 p-8 text-center">
      <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
        {title}
      </h3>
      <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 px-4 py-2 text-sm font-medium rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900 hover:opacity-90 transition-opacity whitespace-nowrap"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

function parseBannerMessage(message: string): { text: string; permissionSummary?: string } {
  const trimmed = message.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { permissionSummary?: unknown };
      if (typeof parsed?.permissionSummary === 'string' && parsed.permissionSummary.trim()) {
        return { text: message, permissionSummary: parsed.permissionSummary.trim() };
      }
    } catch {
      // Not JSON — fall through to marker check
    }
  }
  const idx = message.indexOf(PERMISSION_SUMMARY_MARKER);
  if (idx !== -1) {
    return {
      text: message.slice(0, idx).trimEnd(),
      permissionSummary: message.slice(idx + PERMISSION_SUMMARY_MARKER.length).trim(),
    };
  }
  return { text: message };
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  const { text, permissionSummary } = parseBannerMessage(message);

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-800 dark:text-red-200"
    >
      <div className="flex items-start gap-2 min-w-0">
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
        <div className="min-w-0">
          <span className="break-words">{text}</span>
          {permissionSummary && (
            <div className="mt-1 text-xs font-mono opacity-90 break-words">
              {permissionSummary}
            </div>
          )}
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="text-xs font-medium underline underline-offset-2 hover:opacity-80 shrink-0"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function LoadingRows({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="h-12 rounded-lg bg-slate-200/70 dark:bg-slate-800/60 animate-pulse"
        />
      ))}
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          'w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] shadow-xl max-h-[90vh] flex flex-col',
          maxWidth
        )}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
