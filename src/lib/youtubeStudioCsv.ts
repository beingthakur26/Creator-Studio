import type { VideoReview } from '@/src/types/models';

export interface ParsedStudioReviewMetrics {
  videoId?: string;
  title?: string;
  views?: number;
  impressions?: number;
  ctr?: number;
  avgViewDurationSec?: number;
  avgPercentageViewed?: number;
  watchTimeHours?: number;
  subscribersGained?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  estimatedRevenue?: string;
  matchedRowCount: number;
  availableRows: { label: string; videoId?: string; metrics: Omit<ParsedStudioReviewMetrics, 'matchedRowCount' | 'availableRows'> }[];
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const clean = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

function parseNumber(raw?: string): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/[$,%\s,]/g, '').trim();
  if (!cleaned || cleaned === '—' || cleaned === '-') return undefined;
  const val = Number(cleaned);
  return Number.isFinite(val) ? val : undefined;
}

function parseDurationToSec(raw?: string): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^\d+(\.\d+)?$/.test(trimmed)) return Math.round(Number(trimmed));
  const parts = trimmed.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return undefined;
  if (parts.length === 3) return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]);
  if (parts.length === 2) return Math.round(parts[0] * 60 + parts[1]);
  return undefined;
}

function findColumnIndex(headers: string[], patterns: RegExp[]): number {
  for (const pat of patterns) {
    const idx = headers.findIndex((h) => pat.test(h));
    if (idx !== -1) return idx;
  }
  return -1;
}

export function parseYouTubeStudioCsv(
  csvText: string,
  targetVideoId?: string | null,
  targetTitle?: string
): ParsedStudioReviewMetrics {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new Error('CSV file must include a header row and at least one data row.');
  }

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const dataRows = rows.slice(1);

  const idxContent = findColumnIndex(headers, [/^content$/, /^video id$/, /^video$/]);
  const idxTitle = findColumnIndex(headers, [/^video title$/, /^title$/]);
  const idxViews = findColumnIndex(headers, [/^views$/]);
  const idxImpressions = findColumnIndex(headers, [/^impressions$/]);
  const idxCtr = findColumnIndex(headers, [/click-through rate/, /\bctr\b/]);
  const idxAvgDur = findColumnIndex(headers, [/average view duration/, /avg\.?\s*view duration/]);
  const idxAvgPct = findColumnIndex(headers, [/average percentage viewed/, /avg\.?\s*%\s*viewed/]);
  const idxWatchHrs = findColumnIndex(headers, [/watch time \(hours\)/, /watch time/]);
  const idxSubs = findColumnIndex(headers, [/^subscribers$/, /subscribers gained/]);
  const idxLikes = findColumnIndex(headers, [/^likes$/]);
  const idxComments = findColumnIndex(headers, [/comments added/, /^comments$/]);
  const idxShares = findColumnIndex(headers, [/^shares$/]);
  const idxRevenue = findColumnIndex(headers, [/estimated revenue/, /^revenue/]);

  const toMetrics = (cols: string[]) => {
    const get = (idx: number) => (idx >= 0 ? cols[idx] : undefined);
    const revenueRaw = get(idxRevenue);
    const videoIdRaw = get(idxContent);
    const titleRaw = get(idxTitle);

    return {
      videoId: videoIdRaw && videoIdRaw.toLowerCase() !== 'total' ? videoIdRaw : undefined,
      title: titleRaw,
      views: parseNumber(get(idxViews)),
      impressions: parseNumber(get(idxImpressions)),
      ctr: parseNumber(get(idxCtr)),
      avgViewDurationSec: parseDurationToSec(get(idxAvgDur)),
      avgPercentageViewed: parseNumber(get(idxAvgPct)),
      watchTimeHours: parseNumber(get(idxWatchHrs)),
      subscribersGained: parseNumber(get(idxSubs)),
      likes: parseNumber(get(idxLikes)),
      comments: parseNumber(get(idxComments)),
      shares: parseNumber(get(idxShares)),
      estimatedRevenue: revenueRaw?.trim() || undefined,
    };
  };

  const parsedRows = dataRows.map((cols) => {
    const metrics = toMetrics(cols);
    const label =
      metrics.title ||
      (cols[0] && cols[0].toLowerCase() === 'total' ? 'Total (channel/video summary)' : cols[0]) ||
      'Row';
    return { label, videoId: metrics.videoId, metrics };
  });

  // Prefer exact videoId match, then Total row, then title match, then first data row
  let chosen = parsedRows[0];
  if (targetVideoId) {
    const byId = parsedRows.find(
      (r) => r.videoId && r.videoId.toLowerCase() === targetVideoId.toLowerCase()
    );
    if (byId) chosen = byId;
  }
  if (chosen === parsedRows[0] && targetTitle) {
    const normTitle = targetTitle.trim().toLowerCase();
    const byTitle = parsedRows.find(
      (r) => r.metrics.title && r.metrics.title.trim().toLowerCase() === normTitle
    );
    if (byTitle) chosen = byTitle;
  }
  const totalRow = parsedRows.find((r) => (colsLabelIsTotal(r.label)));
  if (
    targetVideoId &&
    chosen === parsedRows[0] &&
    totalRow &&
    (!chosen.videoId || chosen.videoId.toLowerCase() !== targetVideoId.toLowerCase())
  ) {
    chosen = totalRow;
  }

  return {
    ...chosen.metrics,
    matchedRowCount: parsedRows.length,
    availableRows: parsedRows.slice(0, 50),
  };
}

function colsLabelIsTotal(label: string): boolean {
  return label.toLowerCase().startsWith('total');
}

export function applyMetricsToReviewShape(
  m: Omit<ParsedStudioReviewMetrics, 'matchedRowCount' | 'availableRows'>
): Partial<VideoReview> {
  return {
    views: m.views,
    impressions: m.impressions,
    ctr: m.ctr,
    avgViewDurationSec: m.avgViewDurationSec,
    avgPercentageViewed: m.avgPercentageViewed,
    watchTimeHours: m.watchTimeHours,
    subscribersGained: m.subscribersGained,
    likes: m.likes,
    comments: m.comments,
    shares: m.shares,
  };
}
