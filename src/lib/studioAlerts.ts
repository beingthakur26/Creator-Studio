import type {
  Channel,
  ChannelSnapshot,
  StudioTask,
  Video,
  VideoReview,
  VideoReviewWindow,
} from '@/src/types/models';
import { ACTIVE_PRODUCTION_STAGES } from '@/src/lib/constants';
import { toDateInputValue } from '@/src/lib/utils';

export type StudioAlertCategory = 'review' | 'deadline' | 'task' | 'pipeline' | 'snapshot';
export type StudioAlertUrgency = 'high' | 'medium' | 'low';

export interface StudioAlert {
  id: string;
  category: StudioAlertCategory;
  urgency: StudioAlertUrgency;
  title: string;
  detail: string;
  href: string;
  channelId?: string;
  videoId?: string;
  timestamp: string;
}

export interface NotificationPrefs {
  browserEnabled: boolean;
  autoDailySnapshots: boolean;
  digestInterval: 'off' | '12h' | '24h';
  discordWebhookUrl: string;
  telegramChatId: string;
  emailTo: string;
  stallThresholdDays: number;
  lastDigestSentAt: string;
  lastSnapshotCheckDate: string;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  browserEnabled: false,
  autoDailySnapshots: true,
  digestInterval: 'off',
  discordWebhookUrl: '',
  telegramChatId: '',
  emailTo: '',
  stallThresholdDays: 7,
  lastDigestSentAt: '',
  lastSnapshotCheckDate: '',
};

const PREFS_KEY = 'cs_notification_prefs_v1';
const READ_IDS_KEY = 'cs_notification_read_ids_v1';
const BROWSER_SENT_KEY = 'cs_notification_browser_sent_v1';

const DAY_MS = 86_400_000;

export function loadNotificationPrefs(): NotificationPrefs {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_NOTIFICATION_PREFS };
    const parsed = JSON.parse(raw) as Partial<NotificationPrefs>;
    return {
      browserEnabled: Boolean(parsed.browserEnabled),
      autoDailySnapshots: parsed.autoDailySnapshots !== false,
      digestInterval:
        parsed.digestInterval === '12h' || parsed.digestInterval === '24h'
          ? parsed.digestInterval
          : 'off',
      discordWebhookUrl: typeof parsed.discordWebhookUrl === 'string' ? parsed.discordWebhookUrl : '',
      telegramChatId: typeof parsed.telegramChatId === 'string' ? parsed.telegramChatId : '',
      emailTo: typeof parsed.emailTo === 'string' ? parsed.emailTo : '',
      stallThresholdDays:
        typeof parsed.stallThresholdDays === 'number' && parsed.stallThresholdDays >= 3 && parsed.stallThresholdDays <= 60
          ? Math.round(parsed.stallThresholdDays)
          : 7,
      lastDigestSentAt: typeof parsed.lastDigestSentAt === 'string' ? parsed.lastDigestSentAt : '',
      lastSnapshotCheckDate:
        typeof parsed.lastSnapshotCheckDate === 'string' ? parsed.lastSnapshotCheckDate : '',
    };
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
}

export function saveNotificationPrefs(prefs: NotificationPrefs): void {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function loadReadAlertIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(READ_IDS_KEY);
    if (!raw) return new Set();
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list) ? new Set(list.filter((x): x is string => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export function saveReadAlertIds(ids: Set<string>): void {
  try {
    window.localStorage.setItem(READ_IDS_KEY, JSON.stringify(Array.from(ids).slice(-500)));
  } catch {
    // ignore
  }
}

export function loadBrowserSentIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(BROWSER_SENT_KEY);
    if (!raw) return new Set();
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list) ? new Set(list.filter((x): x is string => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export function saveBrowserSentIds(ids: Set<string>): void {
  try {
    window.localStorage.setItem(BROWSER_SENT_KEY, JSON.stringify(Array.from(ids).slice(-300)));
  } catch {
    // ignore
  }
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.requestPermission();
}

export function showBrowserNotification(title: string, body: string, tag?: string): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  try {
    new Notification(title, {
      body,
      tag: tag || 'channel-studio',
      icon: '/icon.svg',
    });
    return true;
  } catch {
    return false;
  }
}

function parseDateMs(value?: string): number | null {
  if (!value) return null;
  const normalized = value.length === 10 ? `${value}T12:00:00` : value;
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? ms : null;
}

export function buildStudioAlerts(params: {
  channels: Channel[];
  videos: Video[];
  tasks: StudioTask[];
  snapshots: ChannelSnapshot[];
  reviews: VideoReview[];
  stallThresholdDays?: number;
  now?: Date;
}): StudioAlert[] {
  const {
    channels,
    videos,
    tasks,
    snapshots,
    reviews,
    stallThresholdDays = 7,
    now = new Date(),
  } = params;

  const nowMs = now.getTime();
  const todayStr = toDateInputValue(now.toISOString());
  const channelMap = new Map(channels.map((c) => [c.id, c]));
  const reviewKeys = new Set(reviews.map((r) => `${r.videoId}:${r.window}`));
  const alerts: StudioAlert[] = [];

  // 1. 48h / 7d / 28d Post-publish reviews due
  const reviewWindows: { key: VideoReviewWindow; hours: number; label: string }[] = [
    { key: '48h', hours: 48, label: '48h' },
    { key: '7d', hours: 24 * 7, label: '7d' },
    { key: '28d', hours: 24 * 28, label: '28d' },
  ];

  for (const video of videos) {
    if (video.stage !== 'Published' && video.stage !== 'Analyzed') continue;
    const isLegacy = (video.tags || []).some((t) => t.toLowerCase() === 'legacy');
    if (isLegacy) continue;
    const pubMs = parseDateMs(video.publishedAt || video.publishAt);
    if (!pubMs) continue;
    const ageHours = (nowMs - pubMs) / 3_600_000;
    if (ageHours < 48 || ageHours > 24 * 90) continue;

    // Surface the most urgent missing window that has passed
    for (const w of reviewWindows) {
      if (ageHours >= w.hours && !reviewKeys.has(`${video.id}:${w.key}`)) {
        const ch = channelMap.get(video.channelId);
        const daysOld = Math.floor(ageHours / 24);
        alerts.push({
          id: `rev_${video.id}_${w.key}`,
          category: 'review',
          urgency: w.key === '48h' ? 'high' : w.key === '7d' ? 'medium' : 'low',
          title: `${w.label} review due: ${video.title}`,
          detail: `${ch?.name || 'Channel'} · Published ${daysOld}d ago`,
          href: `/channel/${video.channelId}/ideas/${video.id}?section=reviews`,
          channelId: video.channelId,
          videoId: video.id,
          timestamp: video.publishedAt || video.publishAt || now.toISOString(),
        });
      }
    }
  }

  // 2. Upcoming & overdue publish deadlines
  for (const video of videos) {
    if (video.stage === 'Published' || video.stage === 'Analyzed') continue;
    const pubMs = parseDateMs(video.publishAt);
    if (!pubMs) continue;
    const deltaDays = (pubMs - nowMs) / DAY_MS;
    if (deltaDays > 3 || deltaDays < -30) continue;

    const ch = channelMap.get(video.channelId);
    const isOverdue = deltaDays < -0.5;
    const isToday = Math.abs(deltaDays) <= 0.5;
    alerts.push({
      id: `dl_${video.id}_${toDateInputValue(video.publishAt || '')}`,
      category: 'deadline',
      urgency: isOverdue ? 'high' : isToday ? 'high' : 'medium',
      title: isOverdue
        ? `Overdue publish: ${video.title}`
        : isToday
        ? `Publishing today: ${video.title}`
        : `Publish in ${Math.ceil(deltaDays)}d: ${video.title}`,
      detail: `${ch?.name || 'Channel'} · Stage: ${video.stage}`,
      href: `/channel/${video.channelId}/ideas/${video.id}`,
      channelId: video.channelId,
      videoId: video.id,
      timestamp: video.publishAt || now.toISOString(),
    });
  }

  // 3. Overdue & due-soon tasks
  for (const task of tasks) {
    if (task.done || !task.dueDate) continue;
    const dueMs = parseDateMs(task.dueDate);
    if (!dueMs) continue;
    const deltaDays = (dueMs - nowMs) / DAY_MS;
    if (deltaDays > 2 || deltaDays < -30) continue;

    const ch = task.channelId ? channelMap.get(task.channelId) : undefined;
    const isOverdue = task.dueDate.slice(0, 10) < todayStr;
    const isToday = task.dueDate.slice(0, 10) === todayStr;
    alerts.push({
      id: `tsk_${task.id}_${task.dueDate.slice(0, 10)}`,
      category: 'task',
      urgency: isOverdue ? 'high' : isToday ? 'medium' : 'low',
      title: isOverdue
        ? `Overdue task: ${task.title}`
        : isToday
        ? `Task due today: ${task.title}`
        : `Task due ${task.dueDate.slice(0, 10)}: ${task.title}`,
      detail: ch ? ch.name : 'Global studio task',
      href: task.videoId && task.channelId ? `/channel/${task.channelId}/ideas/${task.videoId}` : '/tasks',
      channelId: task.channelId,
      videoId: task.videoId,
      timestamp: task.dueDate,
    });
  }

  // 4. Stalled active production videos
  for (const video of videos) {
    if (!ACTIVE_PRODUCTION_STAGES.includes(video.stage)) continue;
    if (video.stage === 'Scheduled') continue;
    const changedMs = parseDateMs(video.stageChangedAt || video.updatedAt);
    if (!changedMs) continue;
    const daysStuck = Math.floor((nowMs - changedMs) / DAY_MS);
    if (daysStuck < stallThresholdDays) continue;

    const ch = channelMap.get(video.channelId);
    alerts.push({
      id: `stl_${video.id}_${video.stage}`,
      category: 'pipeline',
      urgency: daysStuck >= stallThresholdDays * 2 ? 'medium' : 'low',
      title: `Stalled ${daysStuck}d in ${video.stage}: ${video.title}`,
      detail: ch?.name || 'Channel',
      href: `/channel/${video.channelId}/ideas/${video.id}`,
      channelId: video.channelId,
      videoId: video.id,
      timestamp: video.stageChangedAt || video.updatedAt,
    });
  }

  // 5. Missing today's snapshot
  const snappedToday = new Set(
    snapshots.filter((s) => s.date === todayStr).map((s) => s.channelId)
  );
  const missingChannels = channels.filter(
    (c) =>
      !snappedToday.has(c.id) &&
      ((c.subscriberCount ?? c.stats?.subscribers ?? 0) > 0 ||
        (c.viewCount ?? c.stats?.totalViews ?? 0) > 0 ||
        (c.videoCount ?? c.stats?.videoCount ?? 0) > 0)
  );
  if (missingChannels.length > 0) {
    alerts.push({
      id: `snp_missing_${todayStr}`,
      category: 'snapshot',
      urgency: 'low',
      title: `${missingChannels.length} channel${missingChannels.length === 1 ? '' : 's'} missing today's snapshot`,
      detail: missingChannels.map((c) => c.name).slice(0, 4).join(', '),
      href: '/notifications',
      timestamp: now.toISOString(),
    });
  }

  const urgencyRank: Record<StudioAlertUrgency, number> = { high: 0, medium: 1, low: 2 };
  return alerts.sort((a, b) => {
    const u = urgencyRank[a.urgency] - urgencyRank[b.urgency];
    if (u !== 0) return u;
    return a.title.localeCompare(b.title);
  });
}
