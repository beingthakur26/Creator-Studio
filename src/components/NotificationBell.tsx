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
        className="relative h-9 w-9 rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white/90 dark:bg-[#13161C]/90 backdrop-blur-md shadow-sm flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums leading-none shadow-sm">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] shadow-lg overflow-hidden z-50"
        >
          <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                <CheckCheck className="w-3 h-3" />
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
            {previewAlerts.length === 0 ? (
              <p className="px-3.5 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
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
                      'block px-3.5 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors',
                      !isRead && 'bg-blue-50/40 dark:bg-blue-950/15'
                    )}
                  >
                    <div className="flex items-start gap-2">
                      <span
                        className={cn(
                          'w-1.5 h-1.5 rounded-full mt-1.5 shrink-0',
                          alert.urgency === 'high'
                            ? 'bg-red-500'
                            : alert.urgency === 'medium'
                            ? 'bg-amber-500'
                            : 'bg-slate-400'
                        )}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {alert.title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {alert.detail}
                        </p>
                      </div>
                    </div>
                  </Link>
                );
              })
            )}
          </div>

          <div className="px-3.5 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0D11]/50">
            <Link
              to="/notifications"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center justify-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline py-0.5"
            >
              Open Notification Center
              <ExternalLink className="w-3 h-3" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
