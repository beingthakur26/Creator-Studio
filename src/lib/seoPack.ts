import type { AssetItem, Channel, Video } from '@/src/types/models';

export interface SeoPackOptions {
  includeSummaryHook: boolean;
  includeChapters: boolean;
  includeSources: boolean;
  includeChannelLinks: boolean;
  includeCta: boolean;
  includeHashtags: boolean;
  includeDisclosure: boolean;
}

export interface SeoPackResult {
  description: string;
  aboveFoldPreview: string;
  hashtags: string[];
  tags: string[];
  tagString: string;
  tagChars: number;
  chaptersFound: number;
  hasRightsDisclosure: boolean;
}

const CHAPTER_LINE_RE = /^(?:[-*•]\s*)?(?:\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?)\s*[-–—:|]?\s*(.+)$/;

export function extractChaptersFromScript(text: string): string[] {
  if (!text) return [];
  const lines = text.split('\n');
  const chapters: string[] = [];
  const seen = new Set<string>();

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(CHAPTER_LINE_RE);
    if (!match) continue;
    const ts = match[1];
    const label = match[2].replace(/[#*_`]+/g, '').trim();
    if (!label || label.length > 90) continue;
    const key = `${ts} ${label.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    chapters.push(`${ts} ${label}`);
  }

  return chapters.slice(0, 30);
}

function toHashtag(raw: string): string | null {
  const cleaned = raw
    .replace(/^#+/, '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');

  if (cleaned.length < 2 || cleaned.length > 32) return null;
  return `#${cleaned}`;
}

export function buildSeoHashtags(tags: string[] = [], keywords: string[] = []): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const raw of [...keywords, ...tags]) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.toLowerCase() === 'legacy') continue;
    const ht = toHashtag(trimmed);
    if (!ht) continue;
    const lower = ht.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    result.push(ht);
    if (result.length >= 5) break;
  }
  return result;
}

export function countYouTubeTagsChars(tags: string[]): number {
  const clean = tags.map((t) => t.trim()).filter(Boolean);
  if (clean.length === 0) return 0;
  let total = 0;
  clean.forEach((tag, i) => {
    total += tag.length;
    if (tag.includes(' ')) total += 2; // YouTube counts quotes around multi-word tags
    if (i > 0) total += 1; // comma separator
  });
  return total;
}

function dedupeTags(tags: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of tags) {
    const t = raw.trim();
    if (!t || t.toLowerCase() === 'legacy') continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
    if (out.length >= 40) break;
  }
  return out;
}

const CHANNEL_LINK_LABELS: Record<string, string> = {
  instagram: 'Instagram',
  discord: 'Discord',
  x: 'X (Twitter)',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  website: 'Website',
  email: 'Business inquiries',
};

export function generateSeoPack({
  video,
  channel,
  scriptBody,
  linkedAssets = [],
  currentTagsText,
  options,
}: {
  video: Video;
  channel?: Channel;
  scriptBody?: string;
  linkedAssets?: AssetItem[];
  currentTagsText?: string;
  options: SeoPackOptions;
}): SeoPackResult {
  const blocks: string[] = [];

  if (options.includeSummaryHook) {
    const opening = [video.hook?.trim(), video.summary?.trim()].filter(Boolean);
    if (opening.length > 0) {
      blocks.push(opening.join('\n\n'));
    } else if (video.title.trim()) {
      blocks.push(video.title.trim());
    }
  }

  const chapterSource = [scriptBody || '', video.notes || ''].join('\n');
  const chapters = extractChaptersFromScript(chapterSource);
  if (options.includeChapters && chapters.length > 0) {
    blocks.push(`Chapters:\n${chapters.join('\n')}`);
  }

  if (options.includeCta) {
    const ctaText = (video.cta || channel?.bibleDetails?.ctaTemplate || '').trim();
    if (ctaText) {
      blocks.push(ctaText);
    }
  }

  if (options.includeSources) {
    const sourceLines: string[] = [];
    if (video.referenceUrl?.trim()) {
      sourceLines.push(`• Reference: ${video.referenceUrl.trim()}`);
    }
    for (const link of video.researchLinks || []) {
      if (!link.url?.trim()) continue;
      sourceLines.push(`• ${link.label?.trim() || 'Source'}: ${link.url.trim()}`);
    }
    if (sourceLines.length > 0) {
      blocks.push(`Sources & references:\n${sourceLines.join('\n')}`);
    }
  }

  if (options.includeChannelLinks && channel) {
    const linkLines: string[] = [];
    for (const link of channel.manualLinks || []) {
      if (!link.url?.trim()) continue;
      linkLines.push(`• ${link.label?.trim() || 'Link'}: ${link.url.trim()}`);
    }
    for (const link of channel.autoLinks || []) {
      if (!link.url?.trim()) continue;
      linkLines.push(`• ${CHANNEL_LINK_LABELS[link.type] || link.type}: ${link.url.trim()}`);
    }
    if (linkLines.length > 0) {
      blocks.push(`Links:\n${linkLines.join('\n')}`);
    }
  }

  const licensedAssets = linkedAssets.filter((a) => Boolean(a.license?.trim()));
  const hasRightsDisclosure = licensedAssets.length > 0;
  if (options.includeDisclosure && hasRightsDisclosure) {
    const creditLines = licensedAssets.map(
      (a) => `• ${a.name}: ${a.license!.trim()}${a.sourceUrl ? ` (${a.sourceUrl.trim()})` : ''}`
    );
    blocks.push(`Credits & licenses:\n${creditLines.join('\n')}`);
  }

  const parsedCurrentTags = (currentTagsText || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  const mergedTags = dedupeTags([
    ...parsedCurrentTags,
    ...(video.tags || []),
    ...(video.keywords || []),
  ]);

  const hashtags = buildSeoHashtags(mergedTags, video.keywords || []);
  if (options.includeHashtags && hashtags.length > 0) {
    blocks.push(hashtags.join(' '));
  }

  const description = blocks.join('\n\n').trim();
  const aboveFoldPreview = description.slice(0, 155);
  const tagString = mergedTags.join(', ');
  const tagChars = countYouTubeTagsChars(mergedTags);

  return {
    description,
    aboveFoldPreview,
    hashtags,
    tags: mergedTags,
    tagString,
    tagChars,
    chaptersFound: chapters.length,
    hasRightsDisclosure,
  };
}
