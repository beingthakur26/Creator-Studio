import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { snapshotRepo, videoReviewRepo } from '@/src/data/repositories';
import { useAuth } from '@/src/contexts/AuthContext';
import { useStudio } from '@/src/contexts/StudioContext';
import {
  buildStudioAlerts,
  getBrowserNotificationPermission,
  loadBrowserSentIds,
  loadNotificationPrefs,
  loadReadAlertIds,
  saveBrowserSentIds,
  saveNotificationPrefs,
  saveReadAlertIds,
  showBrowserNotification,
  type NotificationPrefs,
  type StudioAlert,
} from '@/src/lib/studioAlerts';
import { toDateInputValue } from '@/src/lib/utils';
import {
  sendExternalNotification,
  type DeliveryChannel,
  type SendNotificationResponse,
} from '@/src/services/notifyService';
import type { VideoReview } from '@/src/types/models';

interface NotificationContextValue {
  alerts: StudioAlert[];
  unreadCount: number;
  readIds: Set<string>;
  prefs: NotificationPrefs;
  updatePrefs: (patch: Partial<NotificationPrefs>) => void;
  markRead: (id: string) => void;
  markAllRead: () => void;
  refreshReviewsForAlerts: () => Promise<void>;
  runningSnapshots: boolean;
  lastSnapshotSummary: string | null;
  runSnapshotsNow: () => Promise<number>;
  sendDigest: (channel: DeliveryChannel) => Promise<SendNotificationResponse>;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { user, isAllowed } = useAuth();
  const { channels, videos, tasks, snapshots, loading: studioLoading, refreshAll, notify } = useStudio();

  const [reviews, setReviews] = useState<VideoReview[]>([]);
  const [prefs, setPrefs] = useState<NotificationPrefs>(() => loadNotificationPrefs());
  const [readIds, setReadIds] = useState<Set<string>>(() => loadReadAlertIds());
  const [runningSnapshots, setRunningSnapshots] = useState(false);
  const [lastSnapshotSummary, setLastSnapshotSummary] = useState<string | null>(null);
  const autoSnapshotRanRef = useRef<string>('');
  const autoDigestRanRef = useRef(false);

  const refreshReviewsForAlerts = useCallback(async () => {
    if (!user || !isAllowed) {
      setReviews([]);
      return;
    }
    try {
      const list = await videoReviewRepo.listAll();
      setReviews(list);
    } catch {
      // keep existing state cleanly
    }
  }, [user, isAllowed]);

  useEffect(() => {
    if (!user || !isAllowed) {
      setReviews([]);
      return;
    }
    void refreshReviewsForAlerts();
  }, [user, isAllowed, refreshReviewsForAlerts]);

  const updatePrefs = useCallback((patch: Partial<NotificationPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveNotificationPrefs(next);
      return next;
    });
  }, []);

  const alerts = useMemo(
    () =>
      buildStudioAlerts({
        channels,
        videos,
        tasks,
        snapshots,
        reviews,
        stallThresholdDays: prefs.stallThresholdDays,
      }),
    [channels, videos, tasks, snapshots, reviews, prefs.stallThresholdDays]
  );

  const unreadCount = useMemo(
    () => alerts.filter((a) => !readIds.has(a.id)).length,
    [alerts, readIds]
  );

  const markRead = useCallback((id: string) => {
    setReadIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      saveReadAlertIds(next);
      return next;
    });
  }, []);

  const markAllRead = useCallback(() => {
    setReadIds((prev) => {
      const next = new Set(prev);
      for (const a of alerts) next.add(a.id);
      saveReadAlertIds(next);
      return next;
    });
  }, [alerts]);

  const runSnapshotsNow = useCallback(async (): Promise<number> => {
    if (runningSnapshots || channels.length === 0) return 0;
    const today = toDateInputValue(new Date().toISOString());
    const snappedToday = new Set(
      snapshots.filter((s) => s.date === today).map((s) => s.channelId)
    );
    const candidates = channels.filter((ch) => {
      if (snappedToday.has(ch.id)) return false;
      const subs = ch.subscriberCount ?? ch.stats?.subscribers ?? 0;
      const views = ch.viewCount ?? ch.stats?.totalViews ?? 0;
      const count = ch.videoCount ?? ch.stats?.videoCount ?? 0;
      return subs > 0 || views > 0 || count > 0;
    });

    if (candidates.length === 0) {
      setLastSnapshotSummary(`All ${channels.length} channels already have today's snapshot (${today}).`);
      return 0;
    }

    setRunningSnapshots(true);
    let captured = 0;
    try {
      for (const ch of candidates) {
        const subs = ch.subscriberCount ?? ch.stats?.subscribers ?? 0;
        const views = ch.viewCount ?? ch.stats?.totalViews ?? 0;
        const videoCount = ch.videoCount ?? ch.stats?.videoCount ?? 0;
        await snapshotRepo.upsertDaily(ch.id, today, {
          subscribers: subs,
          totalViews: views,
          videoCount,
        });
        captured += 1;
      }
      if (captured > 0) {
        await refreshAll();
        updatePrefs({ lastSnapshotCheckDate: today });
        setLastSnapshotSummary(`Captured daily snapshot for ${captured} channel${captured === 1 ? '' : 's'} (${today}).`);
        notify(`Captured daily snapshot for ${captured} channel${captured === 1 ? '' : 's'}.`, 'success');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Auto-snapshot failed.';
      setLastSnapshotSummary(msg);
      notify(msg, 'error');
    } finally {
      setRunningSnapshots(false);
    }
    return captured;
  }, [runningSnapshots, channels, snapshots, refreshAll, updatePrefs, notify]);

  // Automatic daily snapshots once per calendar day when online and workspace has loaded
  useEffect(() => {
    if (!user || !isAllowed || studioLoading || channels.length === 0) return;
    if (!prefs.autoDailySnapshots) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const today = toDateInputValue(new Date().toISOString());
    if (prefs.lastSnapshotCheckDate === today || autoSnapshotRanRef.current === today) return;

    autoSnapshotRanRef.current = today;
    void runSnapshotsNow();
  }, [user, isAllowed, studioLoading, channels.length, prefs.autoDailySnapshots, prefs.lastSnapshotCheckDate, runSnapshotsNow]);

  // Browser desktop notification dispatch for new high-urgency alerts
  useEffect(() => {
    if (!prefs.browserEnabled) return;
    if (getBrowserNotificationPermission() !== 'granted') return;
    const sent = loadBrowserSentIds();
    const highAlerts = alerts.filter((a) => a.urgency === 'high' && !sent.has(a.id) && !readIds.has(a.id));
    if (highAlerts.length === 0) return;

    const first = highAlerts[0];
    const extra = highAlerts.length > 1 ? ` (+${highAlerts.length - 1} more)` : '';
    const shown = showBrowserNotification(
      `Channel Studio · ${highAlerts.length} urgent alert${highAlerts.length === 1 ? '' : 's'}`,
      `${first.title}${extra}`,
      'cs-urgent-digest'
    );
    if (shown) {
      for (const a of highAlerts) sent.add(a.id);
      saveBrowserSentIds(sent);
    }
  }, [alerts, readIds, prefs.browserEnabled]);

  const sendDigest = useCallback(
    async (channel: DeliveryChannel): Promise<SendNotificationResponse> => {
      const top = alerts.slice(0, 15);
      const summary =
        top.length === 0
          ? 'All clear — no pending reviews, overdue deadlines, or stalled videos.'
          : `${top.length} active studio alert${top.length === 1 ? '' : 's'} (${top.filter((a) => a.urgency === 'high').length} high priority).`;
      const result = await sendExternalNotification({
        channel,
        title: `Channel Studio Digest (${toDateInputValue(new Date().toISOString())})`,
        message: summary,
        items: top.map((a) => ({
          title: a.title,
          detail: a.detail,
          category: a.category,
          urgency: a.urgency,
        })),
        ...(prefs.discordWebhookUrl.trim() ? { discordWebhookUrl: prefs.discordWebhookUrl.trim() } : {}),
        ...(prefs.telegramChatId.trim() ? { telegramChatId: prefs.telegramChatId.trim() } : {}),
        ...(prefs.emailTo.trim() ? { emailTo: prefs.emailTo.trim() } : {}),
      });
      if (result.ok) {
        updatePrefs({ lastDigestSentAt: new Date().toISOString() });
      }
      return result;
    },
    [alerts, prefs.discordWebhookUrl, prefs.telegramChatId, prefs.emailTo, updatePrefs]
  );

  // Automatic scheduled digest trigger when opening the app after interval has elapsed
  useEffect(() => {
    if (!user || !isAllowed || studioLoading || autoDigestRanRef.current) return;
    if (prefs.digestInterval === 'off' || alerts.length === 0) return;
    const intervalMs = prefs.digestInterval === '12h' ? 12 * 3_600_000 : 24 * 3_600_000;
    const lastMs = prefs.lastDigestSentAt ? Date.parse(prefs.lastDigestSentAt) : 0;
    if (lastMs && Date.now() - lastMs < intervalMs) return;
    autoDigestRanRef.current = true;
    void sendDigest('all').catch(() => {
      // ignore background delivery failures silently so login is never disrupted
    });
  }, [user, isAllowed, studioLoading, prefs.digestInterval, prefs.lastDigestSentAt, alerts.length, sendDigest]);

  const value = useMemo<NotificationContextValue>(
    () => ({
      alerts,
      unreadCount,
      readIds,
      prefs,
      updatePrefs,
      markRead,
      markAllRead,
      refreshReviewsForAlerts,
      runningSnapshots,
      lastSnapshotSummary,
      runSnapshotsNow,
      sendDigest,
    }),
    [
      alerts,
      unreadCount,
      readIds,
      prefs,
      updatePrefs,
      markRead,
      markAllRead,
      refreshReviewsForAlerts,
      runningSnapshots,
      lastSnapshotSummary,
      runSnapshotsNow,
      sendDigest,
    ]
  );

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('useNotifications must be used inside NotificationProvider');
  return ctx;
}
