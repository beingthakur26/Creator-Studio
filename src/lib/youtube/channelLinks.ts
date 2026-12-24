export type ChannelLinkPlatform =
  | 'instagram'
  | 'discord'
  | 'x'
  | 'facebook'
  | 'tiktok'
  | 'website'
  | 'email';

export interface AutoChannelLink {
  type: ChannelLinkPlatform;
  url: string;
}

const MAX_AUTO_LINKS = 50;
const MAX_URL_LENGTH = 500;

const EMAIL_PATTERN = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const URL_PATTERN =
  /(?:https?:\/\/|www\.)[^\s<>"'`)\]}]+|\b(?:instagram\.com|instagr\.am|discord\.gg|discord\.com|discordapp\.com|x\.com|twitter\.com|t\.co|facebook\.com|fb\.com|fb\.me|m\.facebook\.com|tiktok\.com|vm\.tiktok\.com)\/[^\s<>"'`)\]}]+/gi;

function stripTrailingPunctuation(raw: string): string {
  return raw.replace(/[.,;:!?'"\])}>]+$/g, '');
}

export function classifyChannelLink(rawUrl: string): ChannelLinkPlatform {
  const lower = rawUrl.trim().toLowerCase();
  if (lower.startsWith('mailto:') || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lower)) {
    return 'email';
  }

  let hostname = '';
  try {
    const normalized = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    hostname = new URL(normalized).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return 'website';
  }

  if (hostname === 'instagram.com' || hostname.endsWith('.instagram.com') || hostname === 'instagr.am') {
    return 'instagram';
  }
  if (
    hostname === 'discord.gg' ||
    hostname === 'discord.com' ||
    hostname.endsWith('.discord.com') ||
    hostname === 'discordapp.com'
  ) {
    return 'discord';
  }
  if (
    hostname === 'x.com' ||
    hostname.endsWith('.x.com') ||
    hostname === 'twitter.com' ||
    hostname.endsWith('.twitter.com') ||
    hostname === 't.co'
  ) {
    return 'x';
  }
  if (
    hostname === 'facebook.com' ||
    hostname.endsWith('.facebook.com') ||
    hostname === 'fb.com' ||
    hostname === 'fb.me'
  ) {
    return 'facebook';
  }
  if (hostname === 'tiktok.com' || hostname.endsWith('.tiktok.com') || hostname === 'vm.tiktok.com') {
    return 'tiktok';
  }

  return 'website';
}

function normalizeUrl(raw: string): string | null {
  const cleaned = stripTrailingPunctuation(raw.trim());
  if (!cleaned) return null;

  if (cleaned.toLowerCase().startsWith('mailto:')) {
    const email = cleaned.slice(7).trim();
    if (!email || !email.includes('@')) return null;
    const mailto = `mailto:${email}`;
    return mailto.length <= MAX_URL_LENGTH ? mailto : null;
  }

  const withProtocol = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    const serialized = parsed.toString();
    return serialized.length <= MAX_URL_LENGTH ? serialized : null;
  } catch {
    return null;
  }
}

export function parseDescriptionLinks(description?: string | null): AutoChannelLink[] {
  if (!description || !description.trim()) return [];
  const seen = new Set<string>();
  const results: AutoChannelLink[] = [];

  const urlMatches = description.match(URL_PATTERN) ?? [];
  for (const raw of urlMatches) {
    const url = normalizeUrl(raw);
    if (!url) continue;
    const key = url.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({ type: classifyChannelLink(url), url });
    if (results.length >= MAX_AUTO_LINKS) return results;
  }

  const emailMatches = description.match(EMAIL_PATTERN) ?? [];
  for (const rawEmail of emailMatches) {
    const url = normalizeUrl(`mailto:${rawEmail}`);
    if (!url) continue;
    const key = url.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({ type: 'email', url });
    if (results.length >= MAX_AUTO_LINKS) return results;
  }

  return results;
}
