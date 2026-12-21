import { auth } from '@/src/lib/firebase';

export type DeliveryChannel = 'discord' | 'telegram' | 'email' | 'all';

export interface NotifyDigestItem {
  title: string;
  detail?: string;
  category?: string;
  urgency?: 'high' | 'medium' | 'low';
}

export interface NotifyStatusResponse {
  serverAllowlistConfigured?: boolean;
  discordEnvConfigured: boolean;
  telegramEnvConfigured: boolean;
  telegramChatIdEnvConfigured: boolean;
  emailEnvConfigured: boolean;
  emailToEnvConfigured: boolean;
}

export interface DeliveryOutcome {
  ok: boolean;
  skipped?: boolean;
  message: string;
}

export interface SendNotificationResponse {
  ok: boolean;
  deliveredCount: number;
  results: Partial<Record<'discord' | 'telegram' | 'email', DeliveryOutcome>>;
  message: string;
}

async function getIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to send notifications.');
  return user.getIdToken();
}

export async function fetchNotifyStatus(signal?: AbortSignal): Promise<NotifyStatusResponse> {
  const token = await getIdToken();
  const res = await fetch('/api/notify/status', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
    signal,
  });
  const data = (await res.json().catch(() => ({}))) as NotifyStatusResponse & { message?: string };
  if (!res.ok) {
    throw new Error(data.message || `Failed to load notification status (${res.status}).`);
  }
  return data;
}

export async function sendExternalNotification(input: {
  channel: DeliveryChannel;
  title: string;
  message?: string;
  items?: NotifyDigestItem[];
  discordWebhookUrl?: string;
  telegramChatId?: string;
  emailTo?: string;
}): Promise<SendNotificationResponse> {
  const token = await getIdToken();
  const res = await fetch('/api/notify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<SendNotificationResponse> & {
    message?: string;
  };
  if (!res.ok && !data.results) {
    throw new Error(data.message || `Notification delivery failed (${res.status}).`);
  }
  return {
    ok: Boolean(data.ok),
    deliveredCount: data.deliveredCount ?? 0,
    results: data.results ?? {},
    message: data.message || (data.ok ? 'Notification sent.' : 'Notification delivery failed.'),
  };
}
