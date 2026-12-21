import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, ExternalLink } from 'lucide-react';
import { useNotifications } from '@/src/contexts/NotificationContext';
import { cn } from '@/src/lib/utils';

export function NotificationBell() {
  const { alerts, unreadCount, readIds, markRead, markAllRead } = useNotifications();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const previewAlerts = alerts.slice(0, 6);

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
        title="Notifications"
        aria-expanded={open}
        aria-haspopup="menu"
        className="relative h-9 w-9 rounded-[var(--cs-radius-button)] border border-line bg-surface hover:bg-surface-hover hover:border-line-strong flex items-center justify-center text-fg-secondary hover:text-fg transition-colors"
      >
        <Bell className="w-4 h-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-accent text-accent-fg font-mono text-[10px] font-medium flex items-center justify-center tabular-nums leading-none shadow-[var(--cs-shadow-xs)]">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-[var(--cs-radius-card)] border border-line bg-surface shadow-[var(--cs-shadow-lg)] overflow-hidden z-[var(--cs-z-popover)]"
        >
          <div className="px-4 py-3 border-b border-line-subtle flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-fg">
              Notifications{' '}
              {unreadCount > 0 && (
                <span className="font-mono font-medium text-fg-secondary tabular-nums">
                  ({unreadCount})
                </span>
              )}
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline underline-offset-2"
              >
                <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-line-subtle">
            {previewAlerts.length === 0 ? (
              <p className="px-4 py-7 text-center text-xs text-fg-secondary">
                All clear — no active reminders.
              </p>
            ) : (
              previewAlerts.map((alert) => {
                const isRead = readIds.has(alert.id);
                return (
                  <Link
                    key={alert.id}
                    to={alert.href}
                    role="menuitem"
                    onClick={() => {
                      markRead(alert.id);
                      setOpen(false);
                    }}
                    className={cn(
                      'block px-4 py-3 hover:bg-surface-hover transition-colors',
                      !isRead && 'bg-accent-soft'
                    )}
                  >
                    <div className="flex items-start gap-2.5">
                      <span
                        aria-hidden="true"
                        className={cn(
                          'w-1.5 h-1.5 rounded-full mt-1.5 shrink-0',
                          alert.urgency === 'high'
                            ? 'bg-danger'
                            : alert.urgency === 'medium'
                            ? 'bg-warning'
                            : 'bg-fg-muted'
                        )}
                      />
                      <div className="min-w-0 flex-1">
                        <p
                          className={cn(
                            'text-xs truncate',
                            !isRead ? 'font-semibold text-fg' : 'font-medium text-fg-secondary'
                          )}
                        >
                          {alert.title}
                        </p>
                        <p className="text-[11px] text-fg-secondary truncate mt-0.5">
                          {alert.detail}
                        </p>
                      </div>
                    </div>
                  </Link>
                );
              })
            )}
          </div>

          <div className="px-4 py-2.5 border-t border-line-subtle bg-surface-secondary/60">
            <Link
              to="/notifications"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center justify-center gap-1.5 text-xs font-medium text-fg hover:text-accent transition-colors py-0.5"
            >
              Open Notification Center
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
