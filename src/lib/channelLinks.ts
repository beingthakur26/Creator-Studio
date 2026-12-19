import type { AutoChannelLink, ChannelLinkPlatform } from '@/src/types/models';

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
  if (hostname === 'x.com' || hostname.endsWith('.x.com') || hostname === 'twitter.com' || hostname.endsWith('.twitter.com') || hostname === 't.co') {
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

/**
 * Extracts and classifies all URLs and email addresses from a YouTube channel description.
 */
export function parseDescriptionLinks(description: string): AutoChannelLink[] {
  if (!description || !description.trim()) return [];

  const seen = new Set<string>();
  const links: AutoChannelLink[] = [];

  const pushLink = (type: ChannelLinkPlatform, url: string) => {
    const dedupeKey = url.toLowerCase();
    if (seen.has(dedupeKey) || links.length >= MAX_AUTO_LINKS) return;
    seen.add(dedupeKey);
    links.push({ type, url });
  };

  // Match HTTP(S), www., and bare known social URLs first
  const withoutUrls = description.replace(URL_PATTERN, (match) => {
    const normalized = normalizeUrl(match);
    if (normalized) {
      pushLink(classifyChannelLink(normalized), normalized);
    }
    return ' ';
  });

  // Match remaining plain email addresses (outside already-matched mailto/URLs)
  const emailMatches = withoutUrls.match(EMAIL_PATTERN) || [];
  for (const email of emailMatches) {
    const cleaned = stripTrailingPunctuation(email.trim());
    const mailto = normalizeUrl(`mailto:${cleaned}`);
    if (mailto) {
      pushLink('email', mailto);
    }
  }

  return links;
}
