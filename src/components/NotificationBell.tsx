import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, ExternalLink, X } from 'lucide-react';
import { useNotifications } from '@/src/contexts/NotificationContext';
import { useStudio } from '@/src/contexts/StudioContext';
import type { StudioAlertCategory } from '@/src/lib/studioAlerts';
import { cn, formatDateShort } from '@/src/lib/utils';
import {
  Badge,
  Button,
  ChannelAvatar,
  IconButton,
  Tabs,
  type BadgeVariant,
} from './ui/Primitives';

type OverlayFilter = 'all' | 'unread' | StudioAlertCategory;

const FILTER_ITEMS: { value: OverlayFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'review', label: 'Reviews due' },
  { value: 'deadline', label: 'Deadlines' },
  { value: 'task', label: 'Tasks' },
  { value: 'pipeline', label: 'Pipeline' },
  { value: 'snapshot', label: 'Snapshots' },
];

const CATEGORY_LABEL: Record<StudioAlertCategory, string> = {
  review: 'Review',
  deadline: 'Deadline',
  task: 'Task',
  pipeline: 'Pipeline',
  snapshot: 'Snapshot',
};

const URGENCY_VARIANT: Record<'high' | 'medium' | 'low', BadgeVariant> = {
  high: 'error',
  medium: 'warning',
  low: 'default',
};

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

const CLOSE_DURATION_MS = 180;

function formatAlertTimestamp(iso?: string): string {
  if (!iso) return '';
  const ts = Date.parse(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (!Number.isFinite(ts)) return '';
  const diffMs = Date.now() - ts;
  const absMins = Math.floor(Math.abs(diffMs) / 60_000);
  if (absMins < 1) return 'Just now';
  if (absMins < 60) return diffMs >= 0 ? `${absMins}m ago` : `in ${absMins}m`;
  const absHours = Math.floor(absMins / 60);
  if (absHours < 24) return diffMs >= 0 ? `${absHours}h ago` : `in ${absHours}h`;
  return formatDateShort(iso);
}

export function NotificationBell() {
  const { alerts, unreadCount, readIds, markRead, markAllRead } = useNotifications();
  const { channels } = useStudio();

  const [mounted, setMounted] = useState(false);
  const [closing, setClosing] = useState(false);
  const [filter, setFilter] = useState<OverlayFilter>('all');

  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const titleId = useId();

  const channelMap = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);

  const openPanel = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setClosing(false);
    setMounted(true);
  }, []);

  const closePanel = useCallback(() => {
    if (!mounted || closing) return;
    setClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      setMounted(false);
      setClosing(false);
      closeTimerRef.current = null;
      triggerRef.current?.focus();
    }, CLOSE_DURATION_MS);
  }, [mounted, closing]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  // Scroll lock, focus management, focus trap, and Escape handling
  useEffect(() => {
    if (!mounted) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const rafId = requestAnimationFrame(() => {
      const firstFocusable = dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      if (firstFocusable) firstFocusable.focus();
      else dialogRef.current?.focus();
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closePanel();
        return;
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);

        if (focusables.length === 0) {
          e.preventDefault();
          dialogRef.current.focus();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (e.shiftKey) {
          if (active === first || !dialogRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last || !dialogRef.current.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(rafId);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mounted, closePanel]);

  const filterCounts = useMemo(() => {
    const counts: Record<OverlayFilter, number> = {
      all: alerts.length,
      unread: 0,
      review: 0,
      deadline: 0,
      task: 0,
      pipeline: 0,
      snapshot: 0,
    };
    for (const a of alerts) {
      counts[a.category] += 1;
      if (!readIds.has(a.id)) counts.unread += 1;
    }
    return counts;
  }, [alerts, readIds]);

  const filteredAlerts = useMemo(() => {
    return alerts.filter((a) => {
      if (filter === 'all') return true;
      if (filter === 'unread') return !readIds.has(a.id);
      return a.category === filter;
    });
  }, [alerts, filter, readIds]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => (mounted && !closing ? closePanel() : openPanel())}
        aria-label={
          unreadCount > 0
            ? `Open Notification Centre (${unreadCount} unread)`
            : 'Open Notification Centre'
        }
        title="Notification Centre"
        aria-haspopup="dialog"
        aria-expanded={mounted && !closing}
        className="relative h-9 w-9 rounded-[var(--cs-radius-button)] border border-line bg-surface hover:bg-surface-hover hover:border-line-strong active:scale-[0.97] flex items-center justify-center text-fg-secondary hover:text-fg transition-[background-color,border-color,color,transform] duration-[var(--cs-duration-fast)] shrink-0"
      >
        <Bell className="w-4 h-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-accent text-accent-fg font-mono text-[10px] font-medium flex items-center justify-center tabular-nums leading-none shadow-[var(--cs-shadow-xs)]">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {mounted &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className={cn(
              'fixed inset-0 z-[var(--cs-z-modal)] flex items-center justify-center bg-[var(--cs-overlay)] backdrop-blur-[3px] p-3 md:p-6',
              closing ? 'cs-backdrop-out' : 'cs-backdrop-in'
            )}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) closePanel();
            }}
          >
            <div
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              tabIndex={-1}
              className={cn(
                'flex flex-col w-[calc(100%-24px)] h-[calc(100%-24px)] md:w-[88vw] md:h-[80vh] md:max-h-[850px] lg:w-[68vw] lg:min-w-[640px] lg:max-w-[1000px] lg:h-[78vh] rounded-[var(--cs-radius-modal)] border border-line bg-surface text-fg shadow-[var(--cs-shadow-lg)] overflow-hidden focus:outline-none',
                closing ? 'cs-panel-out' : 'cs-panel-in'
              )}
            >
              {/* Fixed Panel Header */}
              <div className="px-5 py-4 border-b border-line flex items-center justify-between gap-4 shrink-0 bg-surface">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-[var(--cs-radius-button)] border border-line bg-surface-secondary flex items-center justify-center text-fg shrink-0">
                    <Bell className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 id={titleId} className="cs-section-title truncate">
                        Notification Centre
                      </h2>
                      <Badge variant="default" size="sm" mono>
                        {alerts.length} total
                      </Badge>
                      {unreadCount > 0 && (
                        <Badge variant="accent" size="sm" mono>
                          {unreadCount} unread
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-fg-secondary mt-0.5 truncate">
                      Reviews due, publishing deadlines, overdue tasks, pipeline alerts, and snapshots.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={unreadCount === 0}
                    onClick={markAllRead}
                    leftIcon={<CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />}
                    className="hidden sm:inline-flex"
                  >
                    Mark all as read
                  </Button>
                  <IconButton
                    label="Close Notification Centre"
                    title="Close (Esc)"
                    variant="ghost"
                    size="sm"
                    onClick={closePanel}
                    className="h-9 w-9"
                    icon={<X className="w-4 h-4" aria-hidden="true" />}
                  />
                </div>
              </div>

              {/* Filter Bar */}
              <div className="px-5 py-3 border-b border-line-subtle flex items-center justify-between gap-3 shrink-0 bg-surface-secondary/40">
                <Tabs<OverlayFilter>
                  variant="segmented"
                  ariaLabel="Filter notifications"
                  value={filter}
                  onChange={setFilter}
                  items={FILTER_ITEMS.map((item) => ({
                    value: item.value,
                    label: item.label,
                    count: filterCounts[item.value],
                  }))}
                />
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="sm:hidden text-xs font-medium text-accent hover:underline underline-offset-2 whitespace-nowrap shrink-0"
                  >
                    Mark all read
                  </button>
                )}
              </div>

              {/* Independently Scrollable Notification List */}
              <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-line-subtle">
                {filteredAlerts.length === 0 ? (
                  <div className="h-full min-h-[240px] flex flex-col items-center justify-center px-6 py-12 text-center">
                    <div className="w-11 h-11 rounded-full border border-line bg-surface-secondary flex items-center justify-center text-fg-muted mb-3">
                      <Bell className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <p className="text-sm font-semibold text-fg">All caught up</p>
                    <p className="text-xs text-fg-secondary mt-1 max-w-sm leading-relaxed">
                      {filter === 'all'
                        ? 'There are no active notifications right now.'
                        : 'No notifications match the selected filter.'}
                    </p>
                  </div>
                ) : (
                  filteredAlerts.map((alert) => {
                    const isRead = readIds.has(alert.id);
                    const ch = alert.channelId ? channelMap.get(alert.channelId) : undefined;
                    const tsLabel = formatAlertTimestamp(alert.timestamp);

                    return (
                      <div
                        key={alert.id}
                        className={cn(
                          'px-5 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 transition-colors duration-[var(--cs-duration-fast)]',
                          !isRead
                            ? 'bg-surface-elevated/90 hover:bg-surface-hover'
                            : 'bg-surface hover:bg-surface-hover/50'
                        )}
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <span
                            aria-label={isRead ? undefined : 'Unread'}
                            className={cn(
                              'w-2 h-2 rounded-full mt-2 shrink-0',
                              !isRead ? 'bg-accent' : 'bg-transparent'
                            )}
                          />

                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant={URGENCY_VARIANT[alert.urgency]} size="sm">
                                {CATEGORY_LABEL[alert.category]}
                              </Badge>
                              {ch && (
                                <span className="inline-flex items-center gap-1.5 text-xs text-fg-secondary">
                                  <ChannelAvatar
                                    src={ch.avatarUrl}
                                    name={ch.name}
                                    color={ch.color}
                                    size="xs"
                                  />
                                  <span className="truncate max-w-[160px]">{ch.name}</span>
                                </span>
                              )}
                              {tsLabel && (
                                <span className="font-mono text-[11px] text-fg-muted tabular-nums">
                                  {tsLabel}
                                </span>
                              )}
                            </div>

                            <div>
                              <Link
                                to={alert.href}
                                onClick={() => {
                                  markRead(alert.id);
                                  closePanel();
                                }}
                                className={cn(
                                  'text-sm leading-snug hover:text-accent transition-colors block',
                                  !isRead ? 'font-semibold text-fg' : 'font-medium text-fg-secondary'
                                )}
                              >
                                {alert.title}
                              </Link>
                              <p className="text-[13px] text-fg-secondary leading-relaxed mt-0.5">
                                {alert.detail}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 pl-5 sm:pl-0">
                          {!isRead && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => markRead(alert.id)}
                            >
                              Mark read
                            </Button>
                          )}
                          <Link
                            to={alert.href}
                            onClick={() => {
                              markRead(alert.id);
                              closePanel();
                            }}
                            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[var(--cs-radius-button)] border border-line bg-surface-secondary hover:bg-surface-hover hover:border-line-strong text-xs font-medium text-fg transition-colors whitespace-nowrap"
                          >
                            Open
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </Link>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Fixed Footer */}
              <div className="px-5 py-3.5 border-t border-line bg-surface-secondary/50 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <span className="font-mono text-[11px] text-fg-muted tabular-nums">
                  Showing {filteredAlerts.length} of {alerts.length}
                </span>

                <Link
                  to="/notifications"
                  onClick={closePanel}
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-[var(--cs-radius-button)] border border-line bg-surface hover:bg-surface-hover hover:border-line-strong text-xs font-medium text-fg transition-colors"
                >
                  Open full Notification Centre
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
