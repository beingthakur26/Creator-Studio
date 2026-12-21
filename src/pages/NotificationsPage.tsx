import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  Camera,
  CheckCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  Mail,
  MessageSquare,
  Send,
  XCircle,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  Input,
  SectionHeader,
  Select,
  Tabs,
  type BadgeVariant,
} from '@/src/components/ui/Primitives';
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

const URGENCY_VARIANT: Record<'high' | 'medium' | 'low', BadgeVariant> = {
  high: 'error',
  medium: 'warning',
  low: 'default',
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
      <SectionHeader
        size="page"
        title="Notification Center"
        description="Live review reminders, publish deadlines, overdue tasks, daily snapshots, and external delivery channels."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={unreadCount === 0}
              onClick={markAllRead}
              leftIcon={<CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />}
            >
              Mark all read
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={sendingChannel === 'all'}
              disabled={sendingChannel !== null && sendingChannel !== 'all'}
              onClick={() => void handleSendDigest('all')}
              leftIcon={<Send className="w-3.5 h-3.5" aria-hidden="true" />}
            >
              Send digest now
            </Button>
          </>
        }
      />

      {/* Live Alerts */}
      <Card padding="none" className="overflow-hidden">
        <div className="px-4 py-3 border-b border-line flex flex-wrap items-center justify-between gap-3">
          <Tabs<FilterTab>
            variant="segmented"
            ariaLabel="Notification categories"
            value={tab}
            onChange={setTab}
            items={FILTER_TABS.map((item) => ({
              value: item.key,
              label: item.label,
              count:
                item.key === 'all'
                  ? alerts.length
                  : alerts.filter((a) => a.category === item.key).length || undefined,
            }))}
          />
          <label className="inline-flex items-center gap-2 text-xs text-fg-secondary cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={onlyUnread}
              onChange={(e) => setOnlyUnread(e.target.checked)}
              className="rounded-[4px] border-line accent-[var(--cs-accent)]"
            />
            Unread only{' '}
            <span className="font-mono tabular-nums text-fg-muted">({unreadCount})</span>
          </label>
        </div>

        <div className="divide-y divide-line-subtle">
          {filtered.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-1">
              <p className="text-sm font-medium text-fg">All caught up</p>
              <p className="text-xs text-fg-secondary">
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
                    'px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors',
                    !isRead ? 'bg-accent-soft' : 'hover:bg-surface-hover/50'
                  )}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {!isRead && (
                        <span
                          aria-label="Unread"
                          className="w-2 h-2 rounded-full bg-accent shrink-0"
                        />
                      )}
                      <Badge variant={URGENCY_VARIANT[alert.urgency]} size="sm">
                        {CATEGORY_LABEL[alert.category]}
                      </Badge>
                      <Link
                        to={alert.href}
                        onClick={() => markRead(alert.id)}
                        className={cn(
                          'text-sm truncate hover:text-accent transition-colors',
                          !isRead ? 'font-semibold text-fg' : 'font-medium text-fg-secondary'
                        )}
                      >
                        {alert.title}
                      </Link>
                    </div>
                    <p className="text-xs text-fg-secondary">{alert.detail}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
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
                      onClick={() => markRead(alert.id)}
                      className="inline-flex items-center gap-1 h-8 px-3 rounded-[var(--cs-radius-button)] bg-surface-secondary border border-line text-xs font-medium text-fg hover:bg-surface-hover transition-colors"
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
      </Card>

      {/* Delivery Settings */}
      <div className="space-y-3">
        <SectionHeader
          size="section"
          title="Delivery settings"
          description="Control daily snapshots, browser notifications, and external digest routes."
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card padding="md" className="space-y-3.5">
            <div className="flex items-center gap-2">
              <Camera className="w-4 h-4 text-fg-secondary" aria-hidden="true" />
              <h3 className="cs-card-title">Auto daily snapshots</h3>
            </div>
            <p className="text-xs text-fg-secondary leading-relaxed">
              Automatically saves one snapshot per channel each day into your growth history when you open Channel Studio online.
            </p>
            <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer">
              <span className="text-xs font-medium text-fg">
                Enable automatic daily snapshots
              </span>
              <input
                type="checkbox"
                checked={prefs.autoDailySnapshots}
                onChange={(e) => updatePrefs({ autoDailySnapshots: e.target.checked })}
                className="rounded-[4px] border-line accent-[var(--cs-accent)]"
              />
            </label>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-line-subtle">
              <span className="font-mono text-[11px] text-fg-muted">
                Last check: {prefs.lastSnapshotCheckDate || 'Never'}
              </span>
              <Button
                variant="outline"
                size="sm"
                loading={runningSnapshots}
                onClick={() => void runSnapshotsNow()}
              >
                Run snapshots now
              </Button>
            </div>
            {lastSnapshotSummary && (
              <p className="text-xs text-success-text bg-success-soft border border-[var(--cs-success-border)] rounded-[var(--cs-radius-button)] px-3 py-2">
                {lastSnapshotSummary}
              </p>
            )}
          </Card>

          <Card padding="md" className="space-y-3.5">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-fg-secondary" aria-hidden="true" />
              <h3 className="cs-card-title">Browser &amp; schedule</h3>
            </div>
            <p className="text-xs text-fg-secondary leading-relaxed">
              Get native desktop alerts for urgent reviews and overdue deadlines. Permission:{' '}
              <span className="font-mono font-medium text-fg">{browserPermission}</span>.
            </p>
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-xs font-medium text-fg">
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
                className="rounded-[4px] border-line accent-[var(--cs-accent)]"
              />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {browserPermission !== 'granted' && browserPermission !== 'unsupported' && (
                <Button variant="secondary" size="sm" onClick={() => void handleEnableBrowser()}>
                  Allow browser alerts
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                disabled={browserPermission !== 'granted'}
                onClick={handleTestBrowser}
              >
                Send test alert
              </Button>
            </div>
            <div className="pt-2 border-t border-line-subtle flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="digest-interval"
                className="text-xs text-fg-secondary flex items-center gap-1.5"
              >
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                Auto digest on open
              </label>
              <Select
                id="digest-interval"
                size="sm"
                wrapperClassName="w-40"
                value={prefs.digestInterval}
                onChange={(e) =>
                  updatePrefs({ digestInterval: e.target.value as 'off' | '12h' | '24h' })
                }
                options={[
                  { value: 'off', label: 'Manual only' },
                  { value: '12h', label: 'Every 12 hours' },
                  { value: '24h', label: 'Daily (24 hours)' },
                ]}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="stall-days" className="text-xs text-fg-secondary">
                Flag stalled videos after (days)
              </label>
              <Input
                id="stall-days"
                size="sm"
                type="number"
                mono
                min={3}
                max={60}
                wrapperClassName="w-24"
                className="text-right"
                value={prefs.stallThresholdDays}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n) && n >= 3 && n <= 60) {
                    updatePrefs({ stallThresholdDays: Math.round(n) });
                  }
                }}
              />
            </div>
          </Card>
        </div>

        {/* External Delivery Channels */}
        <Card padding="md" className="space-y-4">
          <div>
            <h3 className="cs-card-title">
              External delivery channels (Discord, Telegram &amp; Email)
            </h3>
            <p className="mt-1 text-xs text-fg-secondary leading-relaxed">
              Dispatched through the server route so API tokens stay private in Settings &gt; Secrets.
              {prefs.lastDigestSentAt ? ` Last sent ${formatDateTime(prefs.lastDigestSentAt)}.` : ''}
            </p>
          </div>

          {deliveryFeedback && (
            <div
              role={deliveryFeedback.ok ? 'status' : 'alert'}
              className={cn(
                'flex items-start gap-2 rounded-[var(--cs-radius-button)] border px-3.5 py-2.5 text-xs',
                deliveryFeedback.ok
                  ? 'border-[var(--cs-success-border)] bg-success-soft text-success-text'
                  : 'border-[var(--cs-error-border)] bg-danger-soft text-danger-text'
              )}
            >
              {deliveryFeedback.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <XCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <span>{deliveryFeedback.text}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Discord */}
            <div className="rounded-[var(--cs-radius-button)] border border-line bg-surface-secondary/40 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-fg flex items-center gap-1.5">
                  <MessageSquare className="w-4 h-4 text-info-text" aria-hidden="true" />
                  Discord
                </span>
                <Badge
                  variant={
                    serverStatus?.discordEnvConfigured || prefs.discordWebhookUrl.trim()
                      ? 'success'
                      : 'default'
                  }
                  size="sm"
                >
                  {serverStatus?.discordEnvConfigured
                    ? 'Env set'
                    : prefs.discordWebhookUrl.trim()
                    ? 'Local URL'
                    : 'Not set'}
                </Badge>
              </div>
              <Input
                id="discord-webhook"
                label="Webhook URL"
                size="sm"
                type="url"
                value={prefs.discordWebhookUrl}
                onChange={(e) => updatePrefs({ discordWebhookUrl: e.target.value })}
                placeholder="https://discord.com/api/webhooks/…"
              />
              <Button
                variant="outline"
                size="sm"
                fullWidth
                loading={sendingChannel === 'discord'}
                disabled={sendingChannel !== null && sendingChannel !== 'discord'}
                onClick={() => void handleSendTestMessage('discord')}
              >
                Test Discord
              </Button>
            </div>

            {/* Telegram */}
            <div className="rounded-[var(--cs-radius-button)] border border-line bg-surface-secondary/40 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-fg flex items-center gap-1.5">
                  <Send className="w-4 h-4 text-info-text" aria-hidden="true" />
                  Telegram
                </span>
                <Badge
                  variant={serverStatus?.telegramEnvConfigured ? 'success' : 'warning'}
                  size="sm"
                >
                  {serverStatus?.telegramEnvConfigured ? 'Bot ready' : 'Needs token'}
                </Badge>
              </div>
              <Input
                id="telegram-chat"
                label="Chat ID or @channel"
                size="sm"
                type="text"
                mono
                value={prefs.telegramChatId}
                onChange={(e) => updatePrefs({ telegramChatId: e.target.value })}
                placeholder="123456789 or @mychannel"
              />
              <Button
                variant="outline"
                size="sm"
                fullWidth
                loading={sendingChannel === 'telegram'}
                disabled={sendingChannel !== null && sendingChannel !== 'telegram'}
                onClick={() => void handleSendTestMessage('telegram')}
              >
                Test Telegram
              </Button>
            </div>

            {/* Email */}
            <div className="rounded-[var(--cs-radius-button)] border border-line bg-surface-secondary/40 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-fg flex items-center gap-1.5">
                  <Mail className="w-4 h-4 text-success-text" aria-hidden="true" />
                  Email
                </span>
                <Badge
                  variant={serverStatus?.emailEnvConfigured ? 'success' : 'warning'}
                  size="sm"
                >
                  {serverStatus?.emailEnvConfigured ? 'Resend ready' : 'Needs key'}
                </Badge>
              </div>
              <Input
                id="email-to"
                label="Recipient email"
                size="sm"
                type="email"
                value={prefs.emailTo}
                onChange={(e) => updatePrefs({ emailTo: e.target.value })}
                placeholder="you@domain.com"
              />
              <Button
                variant="outline"
                size="sm"
                fullWidth
                loading={sendingChannel === 'email'}
                disabled={sendingChannel !== null && sendingChannel !== 'email'}
                onClick={() => void handleSendTestMessage('email')}
              >
                Test Email
              </Button>
            </div>
          </div>

          <p className="text-[11px] text-fg-muted leading-relaxed">
            For Telegram and Email, set <span className="font-mono">TELEGRAM_BOT_TOKEN</span> or{' '}
            <span className="font-mono">RESEND_API_KEY</span> +{' '}
            <span className="font-mono">NOTIFICATION_FROM_EMAIL</span> in{' '}
            <strong className="font-medium text-fg-secondary">Settings &gt; Secrets</strong>. For
            always-on scheduled digests while the browser is closed, point a daily cron job at your
            deployed backend.
          </p>
        </Card>
      </div>
    </div>
  );
}
