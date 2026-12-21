import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import { authenticateRequest, getAllowedEmails, HttpError } from './ai.ts';

type NodeReq = IncomingMessage & { body?: unknown; url?: string };
type NodeRes = ServerResponse;

const MAX_BODY_BYTES = 64 * 1024;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 15;
const OUTBOUND_TIMEOUT_MS = 10_000;

const ALLOWED_DISCORD_HOSTS = new Set([
  'discord.com',
  'discordapp.com',
  'ptb.discord.com',
  'canary.discord.com',
]);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TELEGRAM_CHAT_ID_RE = /^(-?\d{5,20}|@[a-zA-Z0-9_]{5,64})$/;

const rateBuckets = new Map<string, number[]>();

const DigestItemSchema = z.object({
  title: z.string().trim().min(1).max(160),
  detail: z.string().trim().max(240).optional(),
  category: z.string().trim().max(40).optional(),
  urgency: z.enum(['high', 'medium', 'low']).optional(),
});

const NotifyRequestSchema = z.object({
  channel: z.enum(['discord', 'telegram', 'email', 'all']),
  title: z.string().trim().min(1).max(140),
  message: z.string().trim().max(2000).optional(),
  items: z.array(DigestItemSchema).max(20).optional(),
  discordWebhookUrl: z.string().trim().max(500).optional(),
  telegramChatId: z.string().trim().max(80).optional(),
  emailTo: z.string().trim().max(200).optional(),
});

type NotifyPayload = z.infer<typeof NotifyRequestSchema>;

interface DeliveryOutcome {
  ok: boolean;
  skipped?: boolean;
  message: string;
}

function sendJson(res: NodeRes, status: number, body: Record<string, unknown>, extraHeaders?: Record<string, string>): void {
  if (res.writableEnded) return;
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (extraHeaders) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      res.setHeader(key, value);
    }
  }
  res.end(JSON.stringify(body));
}

function checkRateLimit(uid: string): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;

  if (rateBuckets.size > 500) {
    for (const [key, timestamps] of rateBuckets.entries()) {
      const active = timestamps.filter((t) => t > windowStart);
      if (active.length === 0) {
        rateBuckets.delete(key);
      } else {
        rateBuckets.set(key, active);
      }
    }
  }

  const kept = (rateBuckets.get(uid) ?? []).filter((t) => t > windowStart);
  if (kept.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = kept[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    rateBuckets.set(uid, kept);
    return { allowed: false, retryAfterSeconds };
  }
  kept.push(now);
  rateBuckets.set(uid, kept);
  return { allowed: true };
}

export function validateDiscordWebhookUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_DISCORD_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    if (!parsed.pathname.startsWith('/api/webhooks/')) return null;
    if (parsed.username || parsed.password) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function canUseServerWebhookSecrets(allowedEmailsEnv: string | undefined): boolean {
  const entries = (allowedEmailsEnv || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return entries.length > 0;
}

async function readNotifyJsonBody(req: NodeReq): Promise<unknown> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > MAX_BODY_BYTES) {
        throw new HttpError(413, 'payload_too_large', 'Request body exceeds the 64 KB limit.');
      }
      try {
        return JSON.parse(req.body);
      } catch {
        throw new HttpError(400, 'invalid_json', 'Request body must be valid JSON.');
      }
    }
    if (Buffer.isBuffer(req.body)) {
      if (req.body.byteLength > MAX_BODY_BYTES) {
        throw new HttpError(413, 'payload_too_large', 'Request body exceeds the 64 KB limit.');
      }
      try {
        return JSON.parse(req.body.toString('utf8'));
      } catch {
        throw new HttpError(400, 'invalid_json', 'Request body must be valid JSON.');
      }
    }
    if (Buffer.byteLength(JSON.stringify(req.body), 'utf8') > MAX_BODY_BYTES) {
      throw new HttpError(413, 'payload_too_large', 'Request body exceeds the 64 KB limit.');
    }
    return req.body;
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string, 'utf8');
    totalBytes += buf.byteLength;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new HttpError(413, 'payload_too_large', 'Request body exceeds the 64 KB limit.');
    }
    chunks.push(buf);
  }
  if (chunks.length === 0) {
    throw new HttpError(400, 'invalid_json', 'Request body is required.');
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'invalid_json', 'Request body must be valid JSON.');
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatPlainText(payload: NotifyPayload): string {
  const lines = [payload.title];
  if (payload.message) lines.push('', payload.message);
  if (payload.items && payload.items.length > 0) {
    lines.push('');
    for (const item of payload.items) {
      const prefix = item.urgency === 'high' ? '[!]' : '•';
      const cat = item.category ? `[${item.category}] ` : '';
      lines.push(`${prefix} ${cat}${item.title}${item.detail ? ` — ${item.detail}` : ''}`);
    }
  }
  return lines.join('\n').slice(0, 3900);
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OUTBOUND_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function sendDiscord(payload: NotifyPayload, allowServerSecrets: boolean): Promise<DeliveryOutcome> {
  const userUrl = (payload.discordWebhookUrl || '').trim();
  const envUrl = (process.env.DISCORD_WEBHOOK_URL || '').trim();
  if (!userUrl && envUrl && !allowServerSecrets) {
    return {
      ok: false,
      skipped: true,
      message: 'Server Discord webhook requires ALLOWED_EMAILS to be configured on the server.',
    };
  }
  const rawUrl = userUrl || (allowServerSecrets ? envUrl : '');
  if (!rawUrl) {
    return {
      ok: false,
      skipped: true,
      message: 'No Discord webhook URL provided. Paste one in Notification settings or set DISCORD_WEBHOOK_URL.',
    };
  }
  const safeUrl = validateDiscordWebhookUrl(rawUrl);
  if (!safeUrl) {
    return {
      ok: false,
      message: 'Invalid Discord webhook URL. It must start with https://discord.com/api/webhooks/.',
    };
  }

  const fields = (payload.items ?? []).slice(0, 15).map((item) => ({
    name: `${item.urgency === 'high' ? '🔴 ' : item.urgency === 'medium' ? '🟡 ' : '🔵 '}${item.category ? `[${item.category}] ` : ''}${item.title}`.slice(0, 250),
    value: (item.detail || 'Action needed in Channel Studio').slice(0, 1000),
    inline: false,
  }));

  const body = {
    username: 'Channel Studio',
    embeds: [
      {
        title: payload.title.slice(0, 250),
        description: (payload.message || 'Live workspace alert digest').slice(0, 2000),
        color: 0x2563eb,
        ...(fields.length > 0 ? { fields } : {}),
        timestamp: new Date().toISOString(),
      },
    ],
  };

  try {
    const res = await fetchWithTimeout(safeUrl.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      return {
        ok: false,
        message: `Discord rejected the webhook (${res.status}). Check that the webhook still exists.`,
      };
    }
    return { ok: true, message: 'Sent to Discord.' };
  } catch (err: unknown) {
    return {
      ok: false,
      message: err instanceof Error && err.name === 'AbortError'
        ? 'Discord webhook timed out.'
        : 'Could not reach Discord webhook.',
    };
  }
}

async function sendTelegram(payload: NotifyPayload, allowServerSecrets: boolean): Promise<DeliveryOutcome> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (payload.telegramChatId || (allowServerSecrets ? process.env.TELEGRAM_CHAT_ID : '') || '').trim();

  if (!token) {
    return {
      ok: false,
      skipped: true,
      message: 'TELEGRAM_BOT_TOKEN is not configured on the server. Add it in Settings > Secrets.',
    };
  }
  if (!allowServerSecrets) {
    return {
      ok: false,
      skipped: true,
      message: 'Server Telegram delivery requires ALLOWED_EMAILS to be configured on the server.',
    };
  }
  if (!chatId || !TELEGRAM_CHAT_ID_RE.test(chatId)) {
    return {
      ok: false,
      message: 'Enter a valid Telegram chat ID (numeric ID or @channelname).',
    };
  }

  const endpoint = `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`;
  try {
    const res = await fetchWithTimeout(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: formatPlainText(payload),
        disable_web_page_preview: true,
      }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { description?: string } | null;
      return {
        ok: false,
        message: data?.description
          ? `Telegram error: ${data.description.slice(0, 160)}`
          : `Telegram rejected the message (${res.status}).`,
      };
    }
    return { ok: true, message: 'Sent to Telegram.' };
  } catch (err: unknown) {
    return {
      ok: false,
      message: err instanceof Error && err.name === 'AbortError'
        ? 'Telegram request timed out.'
        : 'Could not reach Telegram Bot API.',
    };
  }
}

async function sendEmail(payload: NotifyPayload, fallbackEmail: string, allowServerSecrets: boolean): Promise<DeliveryOutcome> {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const fromEmail = (process.env.NOTIFICATION_FROM_EMAIL || '').trim();
  const toEmail = (payload.emailTo || (allowServerSecrets ? process.env.NOTIFICATION_TO_EMAIL : '') || fallbackEmail || '').trim();

  if (!apiKey || !fromEmail) {
    return {
      ok: false,
      skipped: true,
      message: 'RESEND_API_KEY and NOTIFICATION_FROM_EMAIL are not configured in Settings > Secrets.',
    };
  }
  if (!allowServerSecrets) {
    return {
      ok: false,
      skipped: true,
      message: 'Server email delivery requires ALLOWED_EMAILS to be configured on the server.',
    };
  }
  if (!toEmail || !EMAIL_RE.test(toEmail)) {
    return {
      ok: false,
      message: 'Enter a valid recipient email address.',
    };
  }

  const itemsHtml =
    payload.items && payload.items.length > 0
      ? `<ul style="padding-left:18px;margin:16px 0;">${payload.items
          .map(
            (item) =>
              `<li style="margin:8px 0;"><strong>${escapeHtml(item.category ? `[${item.category}] ` : '')}${escapeHtml(item.title)}</strong>${item.detail ? `<br/><span style="color:#475569;font-size:13px;">${escapeHtml(item.detail)}</span>` : ''}</li>`
          )
          .join('')}</ul>`
      : '';

  const html = `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:600px;margin:0 auto;color:#0f172a;">
    <h2 style="margin:0 0 8px 0;font-size:20px;">${escapeHtml(payload.title)}</h2>
    ${payload.message ? `<p style="margin:0 0 12px 0;color:#334155;font-size:14px;">${escapeHtml(payload.message)}</p>` : ''}
    ${itemsHtml}
    <p style="margin-top:20px;font-size:12px;color:#64748b;">Sent from Channel Studio Notification Center</p>
  </div>`;

  try {
    const res = await fetchWithTimeout('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [toEmail],
        subject: payload.title.slice(0, 140),
        text: formatPlainText(payload),
        html,
      }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { message?: string } | null;
      return {
        ok: false,
        message: data?.message
          ? `Email provider error: ${data.message.slice(0, 160)}`
          : `Email delivery failed (${res.status}).`,
      };
    }
    return { ok: true, message: `Email sent to ${toEmail}.` };
  } catch (err: unknown) {
    return {
      ok: false,
      message: err instanceof Error && err.name === 'AbortError'
        ? 'Email request timed out.'
        : 'Could not reach email provider.',
    };
  }
}

export async function handleNotifyStatusRequest(req: NodeReq, res: NodeRes): Promise<void> {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'method_not_allowed', message: 'Use GET for /api/notify/status.' }, { Allow: 'GET' });
    return;
  }
  try {
    await authenticateRequest(req);
    const allowServerSecrets = getAllowedEmails().size > 0;
    sendJson(res, 200, {
      serverAllowlistConfigured: allowServerSecrets,
      discordEnvConfigured: allowServerSecrets && Boolean(process.env.DISCORD_WEBHOOK_URL?.trim()),
      telegramEnvConfigured: allowServerSecrets && Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
      telegramChatIdEnvConfigured: allowServerSecrets && Boolean(process.env.TELEGRAM_CHAT_ID?.trim()),
      emailEnvConfigured:
        allowServerSecrets &&
        Boolean(process.env.RESEND_API_KEY?.trim() && process.env.NOTIFICATION_FROM_EMAIL?.trim()),
      emailToEnvConfigured: allowServerSecrets && Boolean(process.env.NOTIFICATION_TO_EMAIL?.trim()),
    });
  } catch (err: unknown) {
    if (err instanceof HttpError) {
      sendJson(res, err.status, { error: err.code, message: err.message });
      return;
    }
    sendJson(res, 500, { error: 'internal_error', message: 'Failed to check notification status.' });
  }
}

export async function handleNotifyRequest(req: NodeReq, res: NodeRes): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'method_not_allowed', message: 'Use POST for /api/notify.' }, { Allow: 'POST' });
    return;
  }

  try {
    const user = await authenticateRequest(req);
    const rateCheck = checkRateLimit(user.uid);
    if (!rateCheck.allowed) {
      sendJson(
        res,
        429,
        {
          error: 'rate_limited',
          retryAfterSeconds: rateCheck.retryAfterSeconds,
          message: `Too many notification requests. Retry in ${rateCheck.retryAfterSeconds}s.`,
        },
        { 'Retry-After': String(rateCheck.retryAfterSeconds) }
      );
      return;
    }

    const rawBody = await readNotifyJsonBody(req);
    const parsed = NotifyRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      sendJson(res, 400, {
        error: 'invalid_request',
        message: 'Invalid notification payload.',
      });
      return;
    }

    const allowServerSecrets = getAllowedEmails().size > 0;
    const payload = parsed.data;
    const targets: Array<'discord' | 'telegram' | 'email'> =
      payload.channel === 'all' ? ['discord', 'telegram', 'email'] : [payload.channel];

    const results: Partial<Record<'discord' | 'telegram' | 'email', DeliveryOutcome>> = {};
    for (const target of targets) {
      if (target === 'discord') {
        results.discord = await sendDiscord(payload, allowServerSecrets);
      } else if (target === 'telegram') {
        results.telegram = await sendTelegram(payload, allowServerSecrets);
      } else if (target === 'email') {
        results.email = await sendEmail(payload, user.email, allowServerSecrets);
      }
    }

    const outcomes = Object.values(results).filter((o): o is DeliveryOutcome => Boolean(o));
    const deliveredCount = outcomes.filter((o) => o.ok).length;
    const ok = deliveredCount > 0;

    sendJson(res, ok ? 200 : 400, {
      ok,
      deliveredCount,
      results,
      message: ok
        ? `Delivered to ${deliveredCount} channel${deliveredCount === 1 ? '' : 's'}.`
        : outcomes[0]?.message || 'No delivery channel succeeded.',
    });
  } catch (err: unknown) {
    if (err instanceof HttpError) {
      sendJson(res, err.status, { error: err.code, message: err.message });
      return;
    }
    console.error('Unexpected /api/notify error:', err instanceof Error ? err.message : 'error');
    sendJson(res, 500, { error: 'internal_error', message: 'Failed to send notification.' });
  }
}

export default handleNotifyRequest;
