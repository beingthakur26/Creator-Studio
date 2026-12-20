import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  Camera,
  CheckCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  Mail,
  MessageSquare,
  Send,
  XCircle,
} from 'lucide-react';
import { useNotifications } from '@/src/contexts/NotificationContext';
import { useStudio } from '@/src/contexts/StudioContext';
import {
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
  showBrowserNotification,
  type StudioAlertCategory,
} from '@/src/lib/studioAlerts';
import {
  fetchNotifyStatus,
  sendExternalNotification,
  type DeliveryChannel,
  type NotifyStatusResponse,
} from '@/src/services/notifyService';
import { cn, formatDateTime } from '@/src/lib/utils';

type FilterTab = 'all' | StudioAlertCategory;

const FILTER_TABS: { key: FilterTab; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'review', label: 'Reviews due' },
  { key: 'deadline', label: 'Deadlines' },
  { key: 'task', label: 'Tasks' },
  { key: 'pipeline', label: 'Pipeline' },
  { key: 'snapshot', label: 'Snapshots' },
];

const URGENCY_BADGE: Record<'high' | 'medium' | 'low', string> = {
  high: 'bg-red-500/12 text-red-700 dark:text-red-300 border-red-500/20',
  medium: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/20',
  low: 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20',
};

const CATEGORY_LABEL: Record<StudioAlertCategory, string> = {
  review: 'Review',
  deadline: 'Deadline',
  task: 'Task',
  pipeline: 'Pipeline',
  snapshot: 'Snapshot',
};

export function NotificationsPage() {
  const {
    alerts,
    unreadCount,
    readIds,
    prefs,
    updatePrefs,
    markRead,
    markAllRead,
    runningSnapshots,
    lastSnapshotSummary,
    runSnapshotsNow,
    sendDigest,
  } = useNotifications();
  const { notify } = useStudio();

  const [tab, setTab] = useState<FilterTab>('all');
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [browserPermission, setBrowserPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getBrowserNotificationPermission()
  );

  const [serverStatus, setServerStatus] = useState<NotifyStatusResponse | null>(null);
  const [sendingChannel, setSendingChannel] = useState<DeliveryChannel | 'test_browser' | null>(null);
  const [deliveryFeedback, setDeliveryFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchNotifyStatus(controller.signal)
      .then((res) => setServerStatus(res))
      .catch(() => setServerStatus(null));
    return () => controller.abort();
  }, []);

  const filtered = useMemo(
    () =>
      alerts.filter((a) => {
        if (tab !== 'all' && a.category !== tab) return false;
        if (onlyUnread && readIds.has(a.id)) return false;
        return true;
      }),
    [alerts, tab, onlyUnread, readIds]
  );

  async function handleEnableBrowser() {
    const res = await requestBrowserNotificationPermission();
    setBrowserPermission(res);
    if (res === 'granted') {
      updatePrefs({ browserEnabled: true });
      showBrowserNotification('Channel Studio', 'Desktop notifications are enabled.', 'cs-enabled');
      notify('Browser notifications enabled.', 'success');
    } else if (res === 'denied') {
      updatePrefs({ browserEnabled: false });
      notify('Notifications are blocked in your browser settings.', 'error');
    }
  }

  function handleTestBrowser() {
    setSendingChannel('test_browser');
    const ok = showBrowserNotification(
      'Channel Studio Test',
      `You have ${unreadCount} unread studio alert${unreadCount === 1 ? '' : 's'}.`,
      'cs-test'
    );
    if (ok) {
      notify('Sent test browser notification.', 'success');
    } else {
      notify('Enable browser notification permission first.', 'error');
    }
    setSendingChannel(null);
  }

  async function handleSendDigest(channel: DeliveryChannel) {
    setSendingChannel(channel);
    setDeliveryFeedback(null);
    try {
      const res = await sendDigest(channel);
      setDeliveryFeedback({ ok: res.ok, text: res.message });
      notify(res.message, res.ok ? 'success' : 'error');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Delivery failed.';
      setDeliveryFeedback({ ok: false, text: msg });
      notify(msg, 'error');
    } finally {
      setSendingChannel(null);
    }
  }

  async function handleSendTestMessage(channel: 'discord' | 'telegram' | 'email') {
    setSendingChannel(channel);
    setDeliveryFeedback(null);
    try {
      const res = await sendExternalNotification({
        channel,
        title: 'Channel Studio Test Alert',
        message: 'Your external notification channel is connected and working.',
        ...(prefs.discordWebhookUrl.trim() ? { discordWebhookUrl: prefs.discordWebhookUrl.trim() } : {}),
        ...(prefs.telegramChatId.trim() ? { telegramChatId: prefs.telegramChatId.trim() } : {}),
        ...(prefs.emailTo.trim() ? { emailTo: prefs.emailTo.trim() } : {}),
      });
      const detail = res.results[channel]?.message || res.message;
      setDeliveryFeedback({ ok: res.ok, text: detail });
      notify(detail, res.ok ? 'success' : 'error');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Test failed.';
      setDeliveryFeedback({ ok: false, text: msg });
      notify(msg, 'error');
    } finally {
      setSendingChannel(null);
    }
  }

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight flex items-center gap-2">
            <Bell className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            Notification Center
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Live review reminders, publish deadlines, overdue tasks, daily snapshots, and external delivery channels.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={unreadCount === 0}
            onClick={markAllRead}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            Mark all read
          </button>
          <button
            type="button"
            disabled={sendingChannel !== null}
            onClick={() => void handleSendDigest('all')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {sendingChannel === 'all' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            Send digest now
          </button>
        </div>
      </div>

      {/* Live Alerts */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            {FILTER_TABS.map((item) => {
              const count =
                item.key === 'all'
                  ? alerts.length
                  : alerts.filter((a) => a.category === item.key).length;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={cn(
                    'px-2.5 py-1 text-xs font-medium rounded-lg transition-colors',
                    tab === item.key
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  )}
                >
                  {item.label}
                  {count > 0 && <span className="ml-1.5 font-mono opacity-75">{count}</span>}
                </button>
              );
            })}
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyUnread}
              onChange={(e) => setOnlyUnread(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700"
            />
            Unread only ({unreadCount})
          </label>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {filtered.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-1">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">All caught up</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No {onlyUnread ? 'unread ' : ''}alerts match this filter right now.
              </p>
            </div>
          ) : (
            filtered.map((alert) => {
              const isRead = readIds.has(alert.id);
              return (
                <div
                  key={alert.id}
                  className={cn(
                    'px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors',
                    !isRead && 'bg-blue-50/40 dark:bg-blue-950/15'
                  )}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {!isRead && <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />}
                      <span
                        className={cn(
                          'inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-semibold uppercase tracking-wide',
                          URGENCY_BADGE[alert.urgency]
                        )}
                      >
                        {CATEGORY_LABEL[alert.category]}
                      </span>
                      <Link
                        to={alert.href}
                        onClick={() => markRead(alert.id)}
                        className="text-sm font-medium text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 truncate"
                      >
                        {alert.title}
                      </Link>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{alert.detail}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!isRead && (
                      <button
                        type="button"
                        onClick={() => markRead(alert.id)}
                        className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        Mark read
                      </button>
                    )}
                    <Link
                      to={alert.href}
                      onClick={() => markRead(alert.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700"
                    >
                      Open
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Auto Daily Snapshots & Browser Notifications */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="font-display text-sm font-semibold">Auto daily snapshots</h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Automatically saves one snapshot per channel each day into your growth history when you open Channel Studio online.
          </p>
          <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer">
            <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
              Enable automatic daily snapshots
            </span>
            <input
              type="checkbox"
              checked={prefs.autoDailySnapshots}
              onChange={(e) => updatePrefs({ autoDailySnapshots: e.target.checked })}
              className="rounded border-slate-300 dark:border-slate-700"
            />
          </label>
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] font-mono text-slate-500">
              Last check: {prefs.lastSnapshotCheckDate || 'Never'}
            </span>
            <button
              type="button"
              disabled={runningSnapshots}
              onClick={() => void runSnapshotsNow()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              {runningSnapshots && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Run snapshots now
            </button>
          </div>
          {lastSnapshotSummary && (
            <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 rounded-lg px-3 py-2">
              {lastSnapshotSummary}
            </p>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="font-display text-sm font-semibold">Browser &amp; schedule</h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Get native desktop alerts for urgent reviews and overdue deadlines. Permission:{' '}
            <span className="font-mono font-medium">{browserPermission}</span>.
          </p>
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
              Desktop alerts for high-priority items
            </span>
            <input
              type="checkbox"
              checked={prefs.browserEnabled && browserPermission === 'granted'}
              onChange={(e) => {
                if (e.target.checked && browserPermission !== 'granted') {
                  void handleEnableBrowser();
                } else {
                  updatePrefs({ browserEnabled: e.target.checked });
                }
              }}
              className="rounded border-slate-300 dark:border-slate-700"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {browserPermission !== 'granted' && browserPermission !== 'unsupported' && (
              <button
                type="button"
                onClick={() => void handleEnableBrowser()}
                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900"
              >
                Allow browser alerts
              </button>
            )}
            <button
              type="button"
              disabled={browserPermission !== 'granted'}
              onClick={handleTestBrowser}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              Send test alert
            </button>
          </div>
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="digest-interval" className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              Auto digest on open
            </label>
            <select
              id="digest-interval"
              value={prefs.digestInterval}
              onChange={(e) =>
                updatePrefs({ digestInterval: e.target.value as 'off' | '12h' | '24h' })
              }
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-2.5 py-1 text-xs"
            >
              <option value="off">Manual only</option>
              <option value="12h">Every 12 hours</option>
              <option value="24h">Daily (24 hours)</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="stall-days" className="text-xs text-slate-600 dark:text-slate-400">
              Flag stalled videos after (days)
            </label>
            <input
              id="stall-days"
              type="number"
              min={3}
              max={60}
              value={prefs.stallThresholdDays}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n) && n >= 3 && n <= 60) {
                  updatePrefs({ stallThresholdDays: Math.round(n) });
                }
              }}
              className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-2.5 py-1 text-xs font-mono text-right"
            />
          </div>
        </section>
      </div>

      {/* External Delivery Channels */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold">
              External delivery channels (Discord, Telegram &amp; Email)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Dispatched through the server route so API tokens stay private in Settings &gt; Secrets.
              {prefs.lastDigestSentAt ? ` Last sent ${formatDateTime(prefs.lastDigestSentAt)}.` : ''}
            </p>
          </div>
        </div>

        {deliveryFeedback && (
          <div
            role={deliveryFeedback.ok ? 'status' : 'alert'}
            className={cn(
              'flex items-start gap-2 rounded-lg border px-3 py-2 text-xs',
              deliveryFeedback.ok
                ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                : 'border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 text-red-800 dark:text-red-200'
            )}
          >
            {deliveryFeedback.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{deliveryFeedback.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Discord */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium flex items-center gap-1.5">
                <MessageSquare className="w-4 h-4 text-indigo-500" />
                Discord
              </span>
              <span
                className={cn(
                  'px-2 py-0.5 rounded border text-[10px] font-medium',
                  serverStatus?.discordEnvConfigured || prefs.discordWebhookUrl.trim()
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
                    : 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20'
                )}
              >
                {serverStatus?.discordEnvConfigured
                  ? 'Env set'
                  : prefs.discordWebhookUrl.trim()
                  ? 'Local URL'
                  : 'Not set'}
              </span>
            </div>
            <div>
              <label htmlFor="discord-webhook" className="block text-[11px] text-slate-500 mb-1">
                Webhook URL (stored in this browser)
              </label>
              <input
                id="discord-webhook"
                type="url"
                value={prefs.discordWebhookUrl}
                onChange={(e) => updatePrefs({ discordWebhookUrl: e.target.value })}
                placeholder="https://discord.com/api/webhooks/…"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-2.5 py-1.5 text-xs"
              />
            </div>
            <button
              type="button"
              disabled={sendingChannel !== null}
              onClick={() => void handleSendTestMessage('discord')}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              {sendingChannel === 'discord' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Test Discord
            </button>
          </div>

          {/* Telegram */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium flex items-center gap-1.5">
                <Send className="w-4 h-4 text-sky-500" />
                Telegram
              </span>
              <span
                className={cn(
                  'px-2 py-0.5 rounded border text-[10px] font-medium',
                  serverStatus?.telegramEnvConfigured
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
                    : 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/20'
                )}
              >
                {serverStatus?.telegramEnvConfigured ? 'Bot ready' : 'Needs token'}
              </span>
            </div>
            <div>
              <label htmlFor="telegram-chat" className="block text-[11px] text-slate-500 mb-1">
                Chat ID or @channel (optional override)
              </label>
              <input
                id="telegram-chat"
                type="text"
                value={prefs.telegramChatId}
                onChange={(e) => updatePrefs({ telegramChatId: e.target.value })}
                placeholder="123456789 or @mychannel"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
            <button
              type="button"
              disabled={sendingChannel !== null}
              onClick={() => void handleSendTestMessage('telegram')}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              {sendingChannel === 'telegram' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Test Telegram
            </button>
          </div>

          {/* Email */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium flex items-center gap-1.5">
                <Mail className="w-4 h-4 text-emerald-500" />
                Email
              </span>
              <span
                className={cn(
                  'px-2 py-0.5 rounded border text-[10px] font-medium',
                  serverStatus?.emailEnvConfigured
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
                    : 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/20'
                )}
              >
                {serverStatus?.emailEnvConfigured ? 'Resend ready' : 'Needs key'}
              </span>
            </div>
            <div>
              <label htmlFor="email-to" className="block text-[11px] text-slate-500 mb-1">
                Recipient email (defaults to account email)
              </label>
              <input
                id="email-to"
                type="email"
                value={prefs.emailTo}
                onChange={(e) => updatePrefs({ emailTo: e.target.value })}
                placeholder="you@domain.com"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-2.5 py-1.5 text-xs"
              />
            </div>
            <button
              type="button"
              disabled={sendingChannel !== null}
              onClick={() => void handleSendTestMessage('email')}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              {sendingChannel === 'email' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Test Email
            </button>
          </div>
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          For Telegram and Email, set <span className="font-mono">TELEGRAM_BOT_TOKEN</span> or{' '}
          <span className="font-mono">RESEND_API_KEY</span> + <span className="font-mono">NOTIFICATION_FROM_EMAIL</span> in{' '}
          <strong>Settings &gt; Secrets</strong>. For always-on scheduled digests while the browser is closed, point a daily cron job at your deployed backend.
        </p>
      </section>
    </div>
  );
}
