import type { Video } from '@/src/types/models';

export type VideoFormatLabel = 'Short' | 'Long';

export function isSafeVideoHref(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function parseIsoDurationSeconds(iso?: string): number | null {
  if (!iso) return null;
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i.exec(iso.trim());
  if (!match) return null;
  if (!match[1] && !match[2] && !match[3]) return null;
  const hours = Number(match[1] || 0);
  const mins = Number(match[2] || 0);
  const secs = Number(match[3] || 0);
  return hours * 3600 + mins * 60 + secs;
}

export function formatVideoDuration(iso?: string): string {
  const total = parseIsoDurationSeconds(iso);
  if (total === null) return '';
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) return `${hours}:${pad(mins)}:${pad(secs)}`;
  return `${mins}:${pad(secs)}`;
}

export function getVideoFormat(iso?: string): VideoFormatLabel | null {
  const total = parseIsoDurationSeconds(iso);
  if (total === null) return null;
  return total <= 180 ? 'Short' : 'Long';
}

export function getVideoEngagementPct(video: Video): number | null {
  const views = video.performance?.views ?? 0;
  if (views <= 0) return null;
  const likes = video.performance?.likes ?? 0;
  const comments = video.performance?.comments ?? 0;
  return ((likes + comments) / views) * 100;
}

export function getVideoYouTubeHref(video: Video): string {
  if (video.youtubeUrl && isSafeVideoHref(video.youtubeUrl)) return video.youtubeUrl;
  if (video.youtubeVideoId) {
    return `https://www.youtube.com/watch?v=${encodeURIComponent(video.youtubeVideoId)}`;
  }
  return '';
}

export function getVideoThumbnailUrl(video: Video): string {
  if (video.thumbnailUrl && isSafeVideoHref(video.thumbnailUrl)) return video.thumbnailUrl;
  if (video.youtubeVideoId) {
    return `https://i.ytimg.com/vi/${encodeURIComponent(video.youtubeVideoId)}/hqdefault.jpg`;
  }
  return '';
}

export function openInNewTab(url: string): void {
  if (!isSafeVideoHref(url)) return;
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.click();
}
