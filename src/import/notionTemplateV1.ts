import type { NotionDatabase, NotionImportResult, NotionPage } from '@/src/lib/notionImportParser';
import type {
  PipelineStage,
  PriorityLevel,
  Video,
  VideoFormat,
  VideoResearchLink,
} from '@/src/types/models';

// ============================================================================
// Constants & Mapping Rules (KuroFrame Notion Template v1)
// ============================================================================

export const NOTION_TEMPLATE_VERSION = 'kuroframe-v1';
export const MIN_REQUIRED_DATABASES = 3;

export function getDefaultPlanWindow(referenceDate: Date = new Date()): { start: string; end: string } {
  const start = new Date(
    Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth(), referenceDate.getUTCDate())
  );
  const end = new Date(start.getTime() + 29 * 86_400_000);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  return { start: fmt(start), end: fmt(end) };
}

const INITIAL_PLAN_WINDOW = getDefaultPlanWindow();
export const DEFAULT_PLAN_WINDOW_START = INITIAL_PLAN_WINDOW.start;
export const DEFAULT_PLAN_WINDOW_END = INITIAL_PLAN_WINDOW.end;

export type PlannedDateMode = 'none' | 'scheduled_or_published' | 'within_window';
export const DEFAULT_PLANNED_DATE_MODE: PlannedDateMode = 'none';

export const PLANNED_DATE_MODE_LABELS: Record<PlannedDateMode, string> = {
  none: 'None, import all as unscheduled',
  scheduled_or_published: 'Only Scheduled or Published items',
  within_window: 'Within the plan window',
};

export const BATCH_TAG_OPTIONS = ['Launch slate', 'Shortlist'] as const;

export const LIMITS = {
  VIDEO_ANGLE_MAX: 500,
  VIDEO_PILLAR_MAX: 60,
  VIDEO_TITLE_MAX: 200,
  VIDEO_HOOK_MAX: 2000,
  VIDEO_NOTES_MAX: 10000,
  VIDEO_EDIT_NOTES_MAX: 10000,
  SCRIPT_BODY_MAX: 80000,
  RESEARCH_LABEL_MAX: 160,
  RESEARCH_URL_MAX: 1000,
  RESEARCH_NOTE_MAX: 1000,
  RESEARCH_MAX_PER_VIDEO: 100,
  COMPETITOR_NOTES_MAX: 2000,
  CHANNEL_NOTE_TITLE_MAX: 200,
  CHANNEL_NOTE_BODY_MAX: 30000,
  CHANNEL_PILLARS_MAX: 12,
  CHANNEL_PILLAR_LEN_MAX: 60,
} as const;

export type TemplateDatabaseKey =
  | 'topics'
  | 'scripts'
  | 'research'
  | 'production'
  | 'publishing'
  | 'performance'
  | 'assets';

export type DatabaseMatchMethod = 'manual' | 'columns' | 'name';

export const TEMPLATE_DATABASES: { key: TemplateDatabaseKey; expectedName: string }[] = [
  { key: 'topics', expectedName: '01 — Topic Ideas' },
  { key: 'scripts', expectedName: '02 — Script Library' },
  { key: 'research', expectedName: '03 — Research Library' },
  { key: 'production', expectedName: '04 — Production Pipeline' },
  { key: 'publishing', expectedName: '05 — Publishing Calendar' },
  { key: 'performance', expectedName: '06 — Performance Log' },
  { key: 'assets', expectedName: '07 — Brand Asset Library' },
];

/**
 * Required column header signatures for column-first database detection.
 * Performance and Assets use unique header combinations if present, else fall back to name.
 */
export const DATABASE_REQUIRED_HEADERS: Record<
  Exclude<TemplateDatabaseKey, 'performance' | 'assets'>,
  readonly string[]
> = {
  topics: ['Topic', 'Content Pillar', 'Hook'],
  scripts: ['Script Title', 'Script Status'],
  research: ['Research Title', 'Source URL', 'Reliability'],
  production: ['Task / Video', 'Production Stage'],
  publishing: ['Video Title', 'Publishing Status'],
};

export const MAPPED_COLUMNS: Record<TemplateDatabaseKey, readonly string[]> = {
  topics: [
    'Topic',
    'Hook',
    'Core Angle',
    'Content Pillar',
    'Priority',
    'Content Format',
    'Research Link',
    'Status',
    'Target Audience',
    'Topic Score',
    'Originality',
    'Search Potential',
    'Topic ID',
    'Planned Publish Date',
  ],
  scripts: [
    'Title',
    'Script Title',
    'Name',
    'Related Topics',
    'Script Status',
    'Status',
    'Target Duration',
    'Language',
    'Target Upload Date',
  ],
  research: [
    'Research Title',
    'Title',
    'Name',
    'Related Topics',
    'Source URL',
    'Reliability',
    'Verification Status',
    'Source Type',
    'Evidence Summary',
  ],
  production: [
    'Task / Video',
    'Name',
    'Title',
    'Project',
    'Related Topics',
    'Production Stage',
    'Stage',
    'Notes',
    'QA Status',
    'Asset Status',
    'Start Date',
    'Deadline',
  ],
  publishing: [
    'Video Title',
    'Title',
    'Name',
    'Platform',
    'Status',
    'Publishing Status',
    'Related Topics',
    'Publish Date',
    'Scheduled Date',
    'Actual Published Date',
    'YouTube URL',
    'URL',
    'Published URL',
    'Link',
  ],
  performance: [],
  assets: [],
};

export interface StageMappingConfig {
  topicStatus: Record<string, PipelineStage>;
  productionStage: Record<string, PipelineStage>;
  scriptStatus: Record<string, PipelineStage>;
}

export const DEFAULT_STAGE_MAPPING: StageMappingConfig = {
  topicStatus: {
    Inbox: 'Idea',
    Shortlisted: 'Idea',
    Researching: 'Researching',
    Approved: 'Approved',
    'In Production': 'Scripting',
    Published: 'Published',
  },
  productionStage: {
    'Topic Approved': 'Approved',
    Research: 'Researching',
    'Script Writing': 'Scripting',
    Voiceover: 'Production',
    Editing: 'Editing',
    'Thumbnail & Metadata': 'Editing',
    'Quality Check': 'Editing',
    'Ready to Publish': 'Ready',
    Published: 'Published',
  },
  scriptStatus: {
    Outline: 'Scripting',
    Drafting: 'Scripting',
    Review: 'Scripting',
    Approved: 'Script Done',
    Recorded: 'Production',
  },
};

export const CHANNEL_HQ_PAGE_NAME = 'Channel HQ';
export const BRAND_PAGE_NAME = '07 — Brand & Asset Library';
export const COMPETITOR_PAGE_NAME = '03 — Competitor & Research';
export const PUBLISHING_PAGE_NAME = '05 — Publishing Calendar';

export const NON_YOUTUBE_FORMAT_KEYWORDS = ['reel', 'carousel', 'community'] as const;

export const COMPETITOR_TABLE_HEADING = '1. Competitor directory';
export const COMPETITOR_NOTE_HEADINGS = [
  'What KuroFrame should learn',
  'Current demand signals',
] as const;
export const PUBLISHING_NOTE_HEADINGS = ['Publishing strategy'] as const;
export const BRAND_NOTE_HEADINGS = [
  'Copyright and licensing requirements',
  'Asset organization',
] as const;

// ============================================================================
// Exported Types (consumed by the Review UI & future Apply step)
// ============================================================================

export type ImportDestination =
  | 'channel_settings'
  | 'videos'
  | 'scripts'
  | 'research_links'
  | 'competitors'
  | 'channel_notes';

export type ImportAction = 'create' | 'merge' | 'skip';

export type ImportWarningKind =
  | 'truncated'
  | 'invalid_url'
  | 'unresolved_relation'
  | 'unknown_status'
  | 'date_conflict'
  | 'duplicate_date'
  | 'duplicate_script'
  | 'prefix_mismatch'
  | 'language_mismatch'
  | 'missing_database'
  | 'over_length'
  | 'duplicate_video'
  | 'missing_field';

export interface ImportPlanWarning {
  id: string;
  kind: ImportWarningKind;
  blocking: boolean;
  sourceItem: string;
  message: string;
  itemId?: string;
}

export interface DetectedDatabaseInfo {
  key: TemplateDatabaseKey;
  expectedName: string;
  found: boolean;
  matchedBy: DatabaseMatchMethod | null;
  preferredFileName: string | null;
  usedAllCsv: boolean;
  rowCount: number;
  isEmpty: boolean;
  duplicateLinkedViewsIgnored: number;
  databaseId: string | null;
}

export interface UnrecognizedCsvInfo {
  databaseId: string;
  fileName: string;
  rawPath: string;
  rowCount: number;
  headers: string[];
  assignedTo: TemplateDatabaseKey | '';
}

export interface UnmappedColumnsEntry {
  databaseKey: TemplateDatabaseKey;
  databaseName: string;
  columns: string[];
}

export interface NotImportedEntry {
  id: string;
  category: string;
  count: number;
  reason: string;
  samples: string[];
}

export interface ChannelFieldPlan {
  field:
    | 'pillars'
    | 'bibleDetails.language'
    | 'bibleDetails.targetAudience'
    | 'bibleDetails.thumbnailStyle'
    | 'bibleDetails.extraNotes';
  label: string;
  mode: 'fill' | 'overwrite' | 'append_extra_notes' | 'skip_empty';
  existingValue: string;
  proposedValue: string;
  truncated?: boolean;
}

export interface ChannelLanguageDecision {
  notionLanguage: string;
  channelLanguage: string;
  differs: boolean;
  applyNotionLanguage: boolean;
}

export interface ProductionMergeSummary {
  matchedCount: number;
  sourceNames: string[];
  stage?: string;
  mappedStage?: PipelineStage;
  qaStatus?: string;
  assetStatus?: string;
  notes?: string;
  startDate?: string;
  deadline?: string;
}

export interface PlannedVideoData {
  key: string;
  title: string;
  hook?: string;
  angle?: string;
  pillar?: string;
  batchTag?: string;
  priority: PriorityLevel;
  format?: VideoFormat;
  targetLength?: number;
  referenceUrl?: string;
  stage: PipelineStage;
  publishAt?: string;
  publishedAt?: string;
  dateSource?: string;
  withheldDateNote?: string;
  youtubeUrl?: string;
  tags: string[];
  notes: string;
  editNotes: string;
  researchLinks: VideoResearchLink[];
  productionMerged?: ProductionMergeSummary;
  matchedExistingVideoId?: string;
  matchedExistingTitle?: string;
  matchReason?: 'youtube_url' | 'title';
  defaultAction: ImportAction;
  isDerivativeShort?: boolean;
  derivativeOf?: string;
  sourceTopicId?: string;
  notionHash: string;
}

export interface PlannedScriptData {
  key: string;
  title: string;
  videoKey: string | null;
  existingVideoId?: string | null;
  videoTitle: string | null;
  linkedVideoKind: 'plan' | 'existing' | 'none';
  linkedVideoOverridden?: boolean;
  defaultLinkedVideoValue: string;
  body: string;
  bodyLength: number;
  language?: string;
  label: string;
  scriptStatus?: string;
  stageCandidate?: PipelineStage;
  targetLength?: number;
  duplicateGroupKey?: string;
  isChosenLatest?: boolean;
  overLength: boolean;
  notionHash: string;
}

export interface PlannedCompetitorData {
  key: string;
  name: string;
  url: string;
  notes: string;
  watchlist: boolean;
}

export interface PlannedChannelNoteData {
  key: string;
  title: string;
  body: string;
  bodyLength: number;
  tags: string[];
  source: 'import';
  truncated: boolean;
}

export interface ImportPlanItem {
  id: string;
  sourceName: string;
  sourceDatabase: string;
  destination: ImportDestination;
  title: string;
  mappedShortFields: Record<string, string | number | boolean | null>;
  longBodyPreview?: string;
  action: ImportAction;
  defaultAction: ImportAction;
  selectedByDefault: boolean;
  blockingError: boolean;
  warnings: string[];
  duplicateMatch?: {
    videoId: string;
    videoTitle: string;
    reason: 'youtube_url' | 'title';
    isPublished: boolean;
  };
  videoData?: PlannedVideoData;
  scriptData?: PlannedScriptData;
  competitorData?: PlannedCompetitorData;
  noteData?: PlannedChannelNoteData;
  channelFields?: ChannelFieldPlan[];
  researchLinkData?: {
    videoKey: string;
    videoTitle: string;
    link: VideoResearchLink;
  };
}

export interface DuplicateScriptGroup {
  groupKey: string;
  normalizedTitle: string;
  displayTitle: string;
  options: {
    itemId: string;
    sourcePath: string;
    label: string;
    bodyLength: number;
    scriptStatus: string;
  }[];
  defaultChosenItemId: string;
}

export interface OtherPageOption {
  pageId: string;
  title: string;
  rawPath: string;
  folderPath: string[];
  bodyLength: number;
  previewText: string;
  selectedByDefault: boolean;
}

export interface ImportPlanCounts {
  ideas: number;
  derivativeShorts: number;
  scripts: number;
  researchRowsFound: number;
  researchRowsLinked: number;
  researchLinks: number;
  competitors: number;
  notes: number;
  channelFields: number;
  notImported: number;
  warnings: number;
  blockingErrors: number;
}

export interface ImportPlan {
  templateVersion: string;
  templateDetected: boolean;
  foundDatabaseCount: number;
  detectedDatabases: DetectedDatabaseInfo[];
  unrecognizedCsvs: UnrecognizedCsvInfo[];
  plannedDateMode: PlannedDateMode;
  planWindow: {
    start: string;
    end: string;
  };
  stageMapping: StageMappingConfig;
  channelLanguageDecision: ChannelLanguageDecision | null;
  researchSummary: {
    rowsFound: number;
    rowsLinked: number;
    totalLinks: number;
  };
  videoLinkOptions: {
    planned: { key: string; title: string }[];
    existing: { id: string; title: string }[];
  };
  summaryText: string;
  counts: ImportPlanCounts;
  items: ImportPlanItem[];
  channelFieldPlans: ChannelFieldPlan[];
  duplicateScriptGroups: DuplicateScriptGroup[];
  otherPages: OtherPageOption[];
  notImported: NotImportedEntry[];
  columnsNotMapped: UnmappedColumnsEntry[];
  warnings: ImportPlanWarning[];
  analyzedAt: string;
}

export interface AnalyzeOptions {
  channel: {
    name?: string;
    pillars?: string[];
    language?: string;
    bibleDetails?: {
      language?: string;
      targetAudience?: string;
      thumbnailStyle?: string;
      extraNotes?: string;
    };
  };
  existingVideos: Pick<Video, 'id' | 'title' | 'stage' | 'youtubeUrl'>[];
  manualDbAssignments?: Record<string, TemplateDatabaseKey | ''>;
  plannedDateMode?: PlannedDateMode;
  planWindowStart?: string;
  planWindowEnd?: string;
  dateOverrides?: Record<string, string | null>;
  scriptVideoOverrides?: Record<string, string>;
  batchTagOverrides?: Record<string, string>;
  applyNotionLanguage?: boolean;
  stageMapping?: StageMappingConfig;
  extraNotePageIds?: string[];
  chosenScriptByGroup?: Record<string, string>;
}

// ============================================================================
// Pure Parsing & Normalization Helpers
// ============================================================================

const MONTHS: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

const NOTION_SEG_ID_RE = /(?:[\s_-]+[0-9a-fA-F]{32}(?:_all)?|^[0-9a-fA-F]{32}(?:_all)?)$/;

export function normalizeText(raw: string): string {
  return raw
    .replace(/[\u2012\u2013\u2014\u2015]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function normalizeTitle(raw: string): string {
  return normalizeText(
    raw
      .replace(/^#+\s*/, '')
      .replace(/[*_`~]/g, '')
  );
}

export function normalizeDbName(raw: string): string {
  return normalizeText(raw).replace(/\s*-\s*/g, ' - ');
}

export function simpleHash(input: string): string {
  // Deterministic 16-char hex FNV-1a (double-salted) for notionHash metadata
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${part1}${part2}`;
}

export function truncateWithFlag(
  value: string,
  maxLen: number
): { value: string; truncated: boolean } {
  if (value.length <= maxLen) return { value, truncated: false };
  return { value: value.slice(0, maxLen), truncated: true };
}

export function isValidHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
  if (!rawUrl) return null;
  try {
    const u = new URL(rawUrl.trim());
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      return id && id.length >= 6 ? id : null;
    }
    if (host.endsWith('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v) return v;
      const parts = u.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((p) => p === 'shorts' || p === 'embed' || p === 'live');
      if (markerIdx >= 0 && parts[markerIdx + 1]) return parts[markerIdx + 1];
    }
  } catch {
    return null;
  }
  return null;
}

export function normalizeUrlForMatch(rawUrl: string): string {
  const ytId = extractYouTubeVideoId(rawUrl);
  if (ytId) return `yt:${ytId}`;
  try {
    const u = new URL(rawUrl.trim());
    u.hash = '';
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    const path = u.pathname.replace(/\/+$/, '');
    return `${host}${path}${u.search}`.toLowerCase();
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

export interface ParsedNotionDate {
  raw: string;
  startIso: string;
  endIso?: string;
  dateKey: string; // YYYY-MM-DD
  hasTime: boolean;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseSingleNotionDate(part: string): { iso: string; dateKey: string; hasTime: boolean } | null {
  const cleaned = part.trim().replace(/\s+/g, ' ');
  if (!cleaned) return null;

  // ISO format: YYYY-MM-DD [HH:MM[:SS]]
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(cleaned);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    const hasTime = isoMatch[4] !== undefined;
    const hour = hasTime ? Number(isoMatch[4]) : 12;
    const min = hasTime ? Number(isoMatch[5]) : 0;
    const sec = isoMatch[6] ? Number(isoMatch[6]) : 0;
    const dt = new Date(Date.UTC(year, month, day, hour, min, sec));
    if (!Number.isNaN(dt.getTime())) {
      return {
        iso: dt.toISOString(),
        dateKey: `${year}-${pad2(month + 1)}-${pad2(day)}`,
        hasTime,
      };
    }
  }

  // Notion verbose format: "December 27, 2026 [3:30 PM | 15:30]"
  const verboseMatch =
    /^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})(?:\s+(\d{1,2}):(\d{2})(?:\s*(AM|PM))?)?$/i.exec(cleaned);
  if (verboseMatch) {
    const monthIdx = MONTHS[verboseMatch[1].toLowerCase()];
    if (monthIdx !== undefined) {
      const day = Number(verboseMatch[2]);
      const year = Number(verboseMatch[3]);
      let hasTime = false;
      let hour = 12;
      let min = 0;
      if (verboseMatch[4] !== undefined && verboseMatch[5] !== undefined) {
        hasTime = true;
        hour = Number(verboseMatch[4]);
        min = Number(verboseMatch[5]);
        const ampm = verboseMatch[6]?.toUpperCase();
        if (ampm === 'PM' && hour < 12) hour += 12;
        if (ampm === 'AM' && hour === 12) hour = 0;
      }
      const dt = new Date(Date.UTC(year, monthIdx, day, hour, min, 0));
      if (!Number.isNaN(dt.getTime())) {
        return {
          iso: dt.toISOString(),
          dateKey: `${year}-${pad2(monthIdx + 1)}-${pad2(day)}`,
          hasTime,
        };
      }
    }
  }

  // Day-first format: "27 December 2026"
  const dayFirstMatch = /^(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})$/i.exec(cleaned);
  if (dayFirstMatch) {
    const monthIdx = MONTHS[dayFirstMatch[2].toLowerCase()];
    if (monthIdx !== undefined) {
      const day = Number(dayFirstMatch[1]);
      const year = Number(dayFirstMatch[3]);
      const dt = new Date(Date.UTC(year, monthIdx, day, 12, 0, 0));
      if (!Number.isNaN(dt.getTime())) {
        return {
          iso: dt.toISOString(),
          dateKey: `${year}-${pad2(monthIdx + 1)}-${pad2(day)}`,
          hasTime: false,
        };
      }
    }
  }

  // Fallback to native Date.parse if recognizable
  const fallback = Date.parse(cleaned);
  if (!Number.isNaN(fallback)) {
    const dt = new Date(fallback);
    const hasTime = /\d{1,2}:\d{2}/.test(cleaned);
    const dateKey = `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
    return { iso: dt.toISOString(), dateKey, hasTime };
  }

  return null;
}

export function parseNotionDate(raw: string): ParsedNotionDate | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(/\s*(?:→|->)\s*/);
  const start = parseSingleNotionDate(parts[0]);
  if (!start) return null;
  const end = parts[1] ? parseSingleNotionDate(parts[1]) : null;
  return {
    raw: trimmed,
    startIso: start.iso,
    endIso: end?.iso,
    dateKey: start.dateKey,
    hasTime: start.hasTime,
  };
}

export interface ParsedRelationEntry {
  raw: string;
  title: string;
  path: string;
}

/**
 * Splits Notion relation cells like:
 *   "Title (with parens), comma (path/to/page.md), Other (path/other.md)"
 * Matches entries ending in ".md)" and splits on ".md), ".
 */
export function parseNotionRelations(raw: string): ParsedRelationEntry[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // Prefer splitting on ".md), " as exported by Notion
  if (/\.md\)/i.test(trimmed)) {
    const chunks = trimmed
      .split(/\.md\),\s*/i)
      .map((chunk, idx, arr) => {
        const clean = chunk.trim();
        if (!clean) return '';
        if (idx < arr.length - 1 || !/\.md\)$/i.test(clean)) {
          return /\.md\)$/i.test(clean) ? clean : `${clean}.md)`;
        }
        return clean;
      })
      .filter(Boolean);

    const results: ParsedRelationEntry[] = [];
    for (const chunk of chunks) {
      // Find the opening "(" matching the trailing ")" using balanced depth from the end,
      // so titles and paths containing nested parens (e.g. "Why (X, Y) (Topics/Why%20(X,%20Y).md)") parse accurately.
      let chosenIdx = -1;
      if (chunk.endsWith(')')) {
        let depth = 0;
        for (let i = chunk.length - 1; i >= 0; i--) {
          if (chunk[i] === ')') depth++;
          else if (chunk[i] === '(') {
            depth--;
            if (depth === 0) {
              chosenIdx = i;
              break;
            }
          }
        }
      }
      if (chosenIdx > 0) {
        const title = chunk.slice(0, chosenIdx).trim();
        const path = chunk.slice(chosenIdx + 1, chunk.length - 1).trim();
        results.push({ raw: chunk, title, path });
      } else {
        // Fallback when parentheses are unbalanced: find first "(" whose rest looks like a path
        const withoutClose = chunk.replace(/\)$/, '');
        let fallbackIdx = -1;
        for (let i = withoutClose.length - 1; i >= 0; i--) {
          if (withoutClose[i] === '(') {
            const candidatePath = withoutClose.slice(i + 1);
            if (candidatePath.includes('/') || /[0-9a-fA-F]{32}\.md$/i.test(candidatePath)) {
              fallbackIdx = i;
              if (!/[()]/.test(candidatePath)) break;
            }
          }
        }
        if (fallbackIdx > 0) {
          results.push({
            raw: chunk,
            title: withoutClose.slice(0, fallbackIdx).trim(),
            path: withoutClose.slice(fallbackIdx + 1).trim(),
          });
        } else {
          results.push({ raw: chunk, title: chunk.replace(/\.md\)$/i, '').trim(), path: '' });
        }
      }
    }
    return results;
  }

  // Fallback for plain comma-free relation label (no .md path)
  return [{ raw: trimmed, title: trimmed, path: '' }];
}

function decodePathForMatch(rawPath: string): string {
  const norm = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = norm.split('/').filter(Boolean);
  return parts
    .map((seg) => {
      try {
        return decodeURIComponent(seg);
      } catch {
        return seg;
      }
    })
    .join('/')
    .toLowerCase();
}

function strippedPathForMatch(rawPath: string): string {
  const decoded = decodePathForMatch(rawPath);
  return decoded
    .split('/')
    .map((seg) => {
      const extMatch = /\.(md|csv)$/i.exec(seg);
      const base = extMatch ? seg.slice(0, -extMatch[0].length) : seg;
      const stripped = base.replace(NOTION_SEG_ID_RE, '').trim();
      return extMatch ? `${stripped || base}${extMatch[0]}` : stripped || base;
    })
    .join('/');
}

interface PageIndex {
  byDecodedPath: Map<string, NotionPage>;
  byStrippedPath: Map<string, NotionPage>;
  byTailFile: Map<string, NotionPage>;
  byTitle: Map<string, NotionPage[]>;
}

function buildPageIndex(pages: NotionPage[]): PageIndex {
  const byDecodedPath = new Map<string, NotionPage>();
  const byStrippedPath = new Map<string, NotionPage>();
  const byTailFile = new Map<string, NotionPage>();
  const byTitle = new Map<string, NotionPage[]>();

  for (const page of pages) {
    const decoded = decodePathForMatch(page.rawPath);
    const stripped = strippedPathForMatch(page.rawPath);
    byDecodedPath.set(decoded, page);
    byStrippedPath.set(stripped, page);
    const fileName = decoded.split('/').pop() || decoded;
    if (!byTailFile.has(fileName)) byTailFile.set(fileName, page);
    const tKey = normalizeTitle(page.title);
    const list = byTitle.get(tKey) || [];
    list.push(page);
    byTitle.set(tKey, list);
  }

  return { byDecodedPath, byStrippedPath, byTailFile, byTitle };
}

function resolveRelationPage(rel: ParsedRelationEntry, idx: PageIndex): NotionPage | null {
  if (rel.path) {
    const dec = decodePathForMatch(rel.path);
    const exact = idx.byDecodedPath.get(dec);
    if (exact) return exact;

    const stripped = strippedPathForMatch(rel.path);
    const byStripped = idx.byStrippedPath.get(stripped);
    if (byStripped) return byStripped;

    const tail = dec.split('/').pop() || dec;
    const byTail = idx.byTailFile.get(tail);
    if (byTail) return byTail;

    // Suffix match for relative paths inside nested folders
    for (const [k, page] of idx.byDecodedPath.entries()) {
      if (k.endsWith(`/${dec}`) || dec.endsWith(`/${k}`)) return page;
    }
    for (const [k, page] of idx.byStrippedPath.entries()) {
      if (k.endsWith(`/${stripped}`) || stripped.endsWith(`/${k}`)) return page;
    }
  }

  // Fallback to exact normalized title
  const byTitle = idx.byTitle.get(normalizeTitle(rel.title));
  if (byTitle && byTitle.length > 0) return byTitle[0];
  return null;
}

function getProp(page: NotionPage | null | undefined, key: string): string {
  if (!page) return '';
  const target = normalizeText(key);
  const found = page.properties.find((p) => normalizeText(p.key) === target);
  return found?.value.trim() || '';
}

function getCell(row: Record<string, string>, candidates: string[]): string {
  const keys = Object.keys(row);
  for (const cand of candidates) {
    if (cand in row && row[cand] !== undefined) return String(row[cand]).trim();
    const target = normalizeText(cand);
    const matched = keys.find((k) => normalizeText(k) === target);
    if (matched && row[matched] !== undefined) return String(row[matched]).trim();
  }
  return '';
}

function headerSignature(headers: string[]): string {
  return headers
    .map((h) => normalizeText(h))
    .filter(Boolean)
    .sort()
    .join('|');
}

function parseMinutes(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const match = /^(\d+(?:\.\d+)?)/.exec(trimmed);
  if (!match) return undefined;
  const n = Number(match[1]);
  if (!Number.isFinite(n) || n < 0 || n > 1440) return undefined;
  return n;
}

function mapPriority(raw: string): PriorityLevel {
  const n = normalizeText(raw);
  if (n.startsWith('high') || n === 'p1' || n === 'urgent') return 'high';
  if (n.startsWith('low') || n === 'p3') return 'low';
  return 'med';
}

function mapFormat(raw: string): { format?: VideoFormat; excludedNonYouTube: boolean } {
  const n = normalizeText(raw);
  if (!n) return { excludedNonYouTube: false };
  for (const kw of NON_YOUTUBE_FORMAT_KEYWORDS) {
    if (n.includes(kw)) return { excludedNonYouTube: true };
  }
  if (n.includes('long')) return { format: 'long', excludedNonYouTube: false };
  if (n.includes('short')) return { format: 'short', excludedNonYouTube: false };
  return { excludedNonYouTube: false };
}

function lookupStage(
  table: Record<string, PipelineStage>,
  rawStatus: string
): { stage: PipelineStage | null; known: boolean } {
  const trimmed = rawStatus.trim();
  if (!trimmed) return { stage: null, known: true };
  if (trimmed in table) return { stage: table[trimmed], known: true };
  const target = normalizeText(trimmed);
  for (const [k, v] of Object.entries(table)) {
    if (normalizeText(k) === target) return { stage: v, known: true };
  }
  return { stage: null, known: false };
}

/**
 * Extracts a Markdown section under a heading containing `headingQuery`
 * (up to the next heading of same or higher level). Body is copied verbatim.
 */
export function extractMarkdownSection(
  body: string,
  headingQuery: string
): { heading: string; content: string } | null {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const q = normalizeText(headingQuery);
  let startIdx = -1;
  let headingLevel = 0;
  let matchedHeading = '';

  for (let i = 0; i < lines.length; i++) {
    const m = /^(#{1,6})\s+(.*)$/.exec(lines[i].trim());
    if (!m) continue;
    const hText = m[2].replace(/[*_`]/g, '').trim();
    if (normalizeText(hText).includes(q)) {
      startIdx = i + 1;
      headingLevel = m[1].length;
      matchedHeading = hText;
      break;
    }
  }
  if (startIdx === -1) return null;

  let endIdx = lines.length;
  for (let i = startIdx; i < lines.length; i++) {
    const m = /^(#{1,6})\s+/.exec(lines[i].trim());
    if (m && m[1].length <= headingLevel) {
      endIdx = i;
      break;
    }
  }

  const content = lines.slice(startIdx, endIdx).join('\n').trim();
  if (!content) return null;
  return { heading: matchedHeading, content };
}

function parseMarkdownLink(cell: string): { text: string; url: string } | null {
  const m = /\[([^\]]+)\]\(([^)]+)\)/.exec(cell);
  if (!m) return null;
  const text = m[1].trim();
  const url = m[2].trim();
  if (isValidHttpUrl(url)) return { text, url };
  return null;
}

function splitMarkdownTableRow(line: string): string[] {
  let inner = line.trim();
  if (inner.startsWith('|')) inner = inner.slice(1);
  if (inner.endsWith('|')) inner = inner.slice(0, -1);
  return inner.split('|').map((c) => c.trim());
}

export function parseMarkdownTable(sectionContent: string): {
  headers: string[];
  rows: Record<string, string>[];
} {
  const lines = sectionContent.split('\n').map((l) => l.trim());
  let headerIdx = -1;
  for (let i = 0; i < lines.length - 1; i++) {
    if (lines[i].includes('|') && /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/.test(lines[i + 1])) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) return { headers: [], rows: [] };
  const headers = splitMarkdownTableRow(lines[headerIdx]);
  const rows: Record<string, string>[] = [];
  for (let i = headerIdx + 2; i < lines.length; i++) {
    if (!lines[i].includes('|')) break;
    const cells = splitMarkdownTableRow(lines[i]);
    if (cells.every((c) => !c)) continue;
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = cells[idx] ?? '';
    });
    rows.push(obj);
  }
  return { headers, rows };
}

function parseIdentityBullets(text: string): { key: string; value: string }[] {
  const bullets: { key: string; value: string }[] = [];
  for (const rawLine of text.replace(/\r\n/g, '\n').split('\n')) {
    const line = rawLine.trim();
    const m = /^[-*]\s+\*{0,2}([^:*]+?)\*{0,2}\s*:\s*(.+)$/.exec(line);
    if (m) {
      bullets.push({
        key: m[1].replace(/[*_`]/g, '').trim(),
        value: m[2].replace(/^\*+|\*+$/g, '').trim(),
      });
    }
  }
  return bullets;
}

function parseNumberedList(sectionText: string): string[] {
  const items: string[] = [];
  for (const rawLine of sectionText.replace(/\r\n/g, '\n').split('\n')) {
    const line = rawLine.trim();
    const m = /^\d+[.)]\s+(.*)$/.exec(line);
    if (m) {
      const cleaned = m[1]
        .replace(/^\*\*(.+?)\*\*(?:\s*[—:-]\s*.*)?$/, '$1')
        .replace(/[*_`]/g, '')
        .trim();
      if (cleaned) items.push(cleaned);
    }
  }
  return items;
}

function inPlanWindow(dateKey: string, start: string, end: string): boolean {
  if (!dateKey || !start || !end) return false;
  return dateKey >= start && dateKey <= end;
}

function findPageByName(pages: NotionPage[], expectedName: string): NotionPage | null {
  const target = normalizeDbName(expectedName);
  return (
    pages.find((p) => normalizeDbName(p.title) === target) ||
    pages.find((p) => normalizeDbName(p.title).includes(target)) ||
    null
  );
}

// ============================================================================
// Batch Tag & VIDEO Prefix Helpers
// ============================================================================

export function detectBatchTag(title: string): string | undefined {
  const trimmed = title.trim();
  if (/^[A-Z]+-N\d+/.test(trimmed)) return 'Launch slate';
  if (/^[A-Z]+-\d+/.test(trimmed)) return 'Shortlist';
  return undefined;
}

export function extractVideoPrefix(text: string): { normalized: string; display: string } | null {
  const m = /\bVIDEO\s*0*(\d+)\b/i.exec(text);
  if (!m) return null;
  const num = Number(m[1]);
  if (!Number.isFinite(num)) return null;
  return {
    normalized: `VIDEO ${num}`,
    display: m[0].replace(/\s+/g, ' ').toUpperCase(),
  };
}

// ============================================================================
// Template Detection (Columns first, name fallback, manual override)
// ============================================================================

function matchDatabaseByColumns(headers: string[]): TemplateDatabaseKey | null {
  const normSet = new Set(headers.map((h) => normalizeText(h)).filter(Boolean));
  const hasAll = (required: readonly string[]) =>
    required.every((col) => normSet.has(normalizeText(col)));

  // Check primary 5 databases by exact required columns
  if (hasAll(DATABASE_REQUIRED_HEADERS.topics)) return 'topics';
  if (hasAll(DATABASE_REQUIRED_HEADERS.scripts)) return 'scripts';
  if (hasAll(DATABASE_REQUIRED_HEADERS.research)) return 'research';
  if (hasAll(DATABASE_REQUIRED_HEADERS.production)) return 'production';
  if (hasAll(DATABASE_REQUIRED_HEADERS.publishing)) return 'publishing';

  // Performance: unique analytics headers (avoiding overlap with publishing/scripts/production)
  const hasViews = normSet.has('views') || normSet.has('total views');
  const hasAnalyticsSignal =
    normSet.has('ctr') ||
    normSet.has('impressions') ||
    normSet.has('watch time') ||
    normSet.has('watch time (hrs)') ||
    normSet.has('watch time (hours)') ||
    normSet.has('avg view duration') ||
    normSet.has('average view duration') ||
    normSet.has('retention');
  if (hasViews && hasAnalyticsSignal) return 'performance';

  // Assets: unique brand-asset / rights headers
  const hasAssetName =
    normSet.has('asset name') || normSet.has('asset title') || normSet.has('asset');
  const hasAssetSignal =
    normSet.has('license') ||
    normSet.has('license / rights') ||
    normSet.has('rights') ||
    normSet.has('rights status') ||
    normSet.has('usage rights') ||
    normSet.has('asset type');
  if (hasAssetName && hasAssetSignal) return 'assets';

  return null;
}

function matchDatabaseByName(db: NotionDatabase, expectedName: string): boolean {
  const target = normalizeDbName(expectedName);
  const n = normalizeDbName(db.name);
  return n === target || n.startsWith(target);
}

function pickPreferredCandidate(candidates: NotionDatabase[]): NotionDatabase {
  const nonEmpty = candidates.filter((db) => db.rows.length > 0);
  const allCsvMatches = nonEmpty.filter((db) => /_all\.csv$/i.test(db.rawPath));
  if (allCsvMatches.length > 0) return allCsvMatches[0];
  if (nonEmpty.length > 0) return nonEmpty[0];
  return candidates[0];
}

export function detectTemplateDatabases(
  parsed: NotionImportResult,
  manualDbAssignments: Record<string, TemplateDatabaseKey | ''> = {}
): {
  detected: DetectedDatabaseInfo[];
  dbByKey: Partial<Record<TemplateDatabaseKey, NotionDatabase>>;
  unrecognizedCsvs: UnrecognizedCsvInfo[];
  foundCount: number;
  linkedViewDuplicates: string[];
  emptyDatabases: string[];
} {
  const assignedKeyByDbId = new Map<string, { key: TemplateDatabaseKey; method: DatabaseMatchMethod }>();
  const candidatesByKey = new Map<TemplateDatabaseKey, NotionDatabase[]>();

  const pushCandidate = (key: TemplateDatabaseKey, db: NotionDatabase, method: DatabaseMatchMethod) => {
    const list = candidatesByKey.get(key) || [];
    list.push(db);
    candidatesByKey.set(key, list);
    assignedKeyByDbId.set(db.id, { key, method });
  };

  // Pass 1: manual overrides from the user
  for (const db of parsed.databases) {
    const manualKey = manualDbAssignments[db.id];
    if (manualKey) {
      pushCandidate(manualKey, db, 'manual');
    }
  }

  // Pass 2: column-based detection for unassigned CSVs
  for (const db of parsed.databases) {
    if (assignedKeyByDbId.has(db.id)) continue;
    const colKey = matchDatabaseByColumns(db.headers);
    if (colKey) {
      pushCandidate(colKey, db, 'columns');
    }
  }

  // Pass 3: name-based fallback ONLY for keys without a manual/column match
  for (const spec of TEMPLATE_DATABASES) {
    const existing = candidatesByKey.get(spec.key);
    if (existing && existing.some((d) => d.rows.length > 0)) continue;
    const nameMatches = parsed.databases.filter(
      (db) => !assignedKeyByDbId.has(db.id) && matchDatabaseByName(db, spec.expectedName)
    );
    if (nameMatches.length > 0) {
      for (const db of nameMatches) {
        pushCandidate(spec.key, db, 'name');
      }
    }
  }

  const detected: DetectedDatabaseInfo[] = [];
  const dbByKey: Partial<Record<TemplateDatabaseKey, NotionDatabase>> = {};
  const linkedViewDuplicates: string[] = [];
  const emptyDatabases: string[] = [];
  const usedOrDupDbIds = new Set<string>();
  let foundCount = 0;

  for (const spec of TEMPLATE_DATABASES) {
    const matching = candidatesByKey.get(spec.key) || [];

    if (matching.length === 0) {
      detected.push({
        key: spec.key,
        expectedName: spec.expectedName,
        found: false,
        matchedBy: null,
        preferredFileName: null,
        usedAllCsv: false,
        rowCount: 0,
        isEmpty: false,
        duplicateLinkedViewsIgnored: 0,
        databaseId: null,
      });
      continue;
    }

    foundCount++;
    // Prefer manual over columns over name, and _all.csv within the same priority
    const priorityOf = (db: NotionDatabase) => {
      const m = assignedKeyByDbId.get(db.id)?.method;
      const methodRank = m === 'manual' ? 3 : m === 'columns' ? 2 : 1;
      const allRank = /_all\.csv$/i.test(db.rawPath) ? 1 : 0;
      const nonEmptyRank = db.rows.length > 0 ? 1 : 0;
      return nonEmptyRank * 100 + methodRank * 10 + allRank;
    };
    const ordered = [...matching].sort((a, b) => priorityOf(b) - priorityOf(a));
    const chosen = ordered[0] || pickPreferredCandidate(matching);
    const chosenSig = headerSignature(chosen.headers);
    const chosenMethod = assignedKeyByDbId.get(chosen.id)?.method || 'name';
    usedOrDupDbIds.add(chosen.id);
    let dupIgnored = 0;

    for (const candidate of matching) {
      if (candidate.id === chosen.id) continue;
      if (candidate.rows.length === 0) continue;
      if (headerSignature(candidate.headers) === chosenSig) {
        dupIgnored++;
        usedOrDupDbIds.add(candidate.id);
        linkedViewDuplicates.push(candidate.rawPath);
      } else if (manualDbAssignments[candidate.id]) {
        // User explicitly assigned another CSV with different headers — leave visible in unrecognizedCsvs
      }
    }

    if (chosen.rows.length === 0) {
      emptyDatabases.push(spec.expectedName);
    } else {
      dbByKey[spec.key] = chosen;
    }

    detected.push({
      key: spec.key,
      expectedName: spec.expectedName,
      found: true,
      matchedBy: chosenMethod,
      preferredFileName: chosen.rawPath.split('/').pop() || chosen.rawPath,
      usedAllCsv: /_all\.csv$/i.test(chosen.rawPath),
      rowCount: chosen.rows.length,
      isEmpty: chosen.rows.length === 0,
      duplicateLinkedViewsIgnored: dupIgnored,
      databaseId: chosen.id,
    });
  }

  // Build unrecognized CSV list: every CSV with rows that wasn't matched (or was manually assigned so user can adjust/clear)
  const unrecognizedCsvs: UnrecognizedCsvInfo[] = [];
  for (const db of parsed.databases) {
    if (db.rows.length === 0) continue;
    const isManuallyAssigned = Boolean(manualDbAssignments[db.id]);
    const isAutoMatchedOrDup = usedOrDupDbIds.has(db.id) && !isManuallyAssigned;
    if (isAutoMatchedOrDup) continue;
    // If it was auto-matched to a key's non-chosen duplicate with different headers, still surface it
    unrecognizedCsvs.push({
      databaseId: db.id,
      fileName: db.rawPath.split('/').pop() || db.name,
      rawPath: db.rawPath,
      rowCount: db.rows.length,
      headers: db.headers,
      assignedTo: manualDbAssignments[db.id] || '',
    });
  }

  return { detected, dbByKey, unrecognizedCsvs, foundCount, linkedViewDuplicates, emptyDatabases };
}

// ============================================================================
// Main Pure Analyzer
// ============================================================================

export function analyzeNotionExport(
  parsed: NotionImportResult,
  options: AnalyzeOptions
): ImportPlan {
  const plannedDateMode: PlannedDateMode = options.plannedDateMode || DEFAULT_PLANNED_DATE_MODE;
  const rollingWindow = getDefaultPlanWindow();
  const planWindowStart = options.planWindowStart || rollingWindow.start;
  const planWindowEnd = options.planWindowEnd || rollingWindow.end;
  const stageMapping: StageMappingConfig = options.stageMapping || DEFAULT_STAGE_MAPPING;
  const extraNotePageIdSet = new Set(options.extraNotePageIds || []);
  const chosenScriptByGroup = options.chosenScriptByGroup || {};
  const manualDbAssignments = options.manualDbAssignments || {};
  const dateOverrides = options.dateOverrides || {};
  const scriptVideoOverrides = options.scriptVideoOverrides || {};
  const batchTagOverrides = options.batchTagOverrides || {};
  const applyNotionLanguage = Boolean(options.applyNotionLanguage);

  const warnings: ImportPlanWarning[] = [];
  let warnSeq = 0;
  const addWarning = (
    kind: ImportWarningKind,
    sourceItem: string,
    message: string,
    opts?: { blocking?: boolean; itemId?: string }
  ) => {
    warnings.push({
      id: `aw-${++warnSeq}`,
      kind,
      blocking: Boolean(opts?.blocking),
      sourceItem,
      message,
      itemId: opts?.itemId,
    });
  };

  // A. Template Detection (columns first, name fallback, manual override)
  const {
    detected,
    dbByKey,
    unrecognizedCsvs,
    foundCount,
    linkedViewDuplicates,
    emptyDatabases,
  } = detectTemplateDatabases(parsed, manualDbAssignments);

  // Warn for each expected database not found
  for (const dbInfo of detected) {
    if (!dbInfo.found) {
      addWarning(
        'missing_database',
        dbInfo.expectedName,
        `Expected database "${dbInfo.expectedName}" was not found (checked by columns and name).`
      );
    }
  }

  if (foundCount < MIN_REQUIRED_DATABASES) {
    return {
      templateVersion: NOTION_TEMPLATE_VERSION,
      templateDetected: false,
      foundDatabaseCount: foundCount,
      detectedDatabases: detected,
      unrecognizedCsvs,
      plannedDateMode,
      planWindow: { start: planWindowStart, end: planWindowEnd },
      stageMapping,
      channelLanguageDecision: null,
      researchSummary: { rowsFound: 0, rowsLinked: 0, totalLinks: 0 },
      videoLinkOptions: { planned: [], existing: [] },
      summaryText: `Unknown template — found only ${foundCount} of ${TEMPLATE_DATABASES.length} expected KuroFrame Notion Template v1 databases (at least ${MIN_REQUIRED_DATABASES} required). You can manually assign CSV files below.`,
      counts: {
        ideas: 0,
        derivativeShorts: 0,
        scripts: 0,
        researchRowsFound: 0,
        researchRowsLinked: 0,
        researchLinks: 0,
        competitors: 0,
        notes: 0,
        channelFields: 0,
        notImported: 0,
        warnings: warnings.length,
        blockingErrors: 0,
      },
      items: [],
      channelFieldPlans: [],
      duplicateScriptGroups: [],
      otherPages: [],
      notImported: [],
      columnsNotMapped: [],
      warnings,
      analyzedAt: new Date().toISOString(),
    };
  }

  const pageIndex = buildPageIndex(parsed.pages);
  const consumedPageIds = new Set<string>();
  const markConsumed = (page: NotionPage | null | undefined) => {
    if (page) consumedPageIds.add(page.id);
  };

  // Track unmapped columns across detected databases
  const columnsNotMapped: UnmappedColumnsEntry[] = [];
  for (const spec of TEMPLATE_DATABASES) {
    const db = dbByKey[spec.key];
    if (!db) continue;
    const mappedSet = new Set(MAPPED_COLUMNS[spec.key].map((c) => normalizeText(c)));
    const unmapped = db.headers.filter((h) => !mappedSet.has(normalizeText(h)));
    if (unmapped.length > 0) {
      columnsNotMapped.push({
        databaseKey: spec.key,
        databaseName: spec.expectedName,
        columns: unmapped,
      });
    }
  }

  // Track "Not imported" buckets
  const notImportedBuckets = new Map<string, { reason: string; samples: string[]; count: number }>();
  const addNotImported = (category: string, reason: string, sample?: string) => {
    const existing = notImportedBuckets.get(category) || { reason, samples: [], count: 0 };
    existing.count += 1;
    if (sample && existing.samples.length < 10) existing.samples.push(sample);
    notImportedBuckets.set(category, existing);
  };

  for (const dupPath of linkedViewDuplicates) {
    addNotImported(
      'Linked-view duplicate CSVs',
      'Duplicate CSV sharing the same header set as the preferred _all.csv export.',
      dupPath
    );
  }
  for (const emptyDb of emptyDatabases) {
    addNotImported('Empty databases', 'CSV has 0 data rows.', emptyDb);
  }

  const items: ImportPlanItem[] = [];

  // Index existing channel videos for duplicate detection
  const existingByUrl = new Map<string, Pick<Video, 'id' | 'title' | 'stage' | 'youtubeUrl'>>();
  const existingByTitle = new Map<string, Pick<Video, 'id' | 'title' | 'stage' | 'youtubeUrl'>>();
  for (const v of options.existingVideos) {
    if (v.youtubeUrl) {
      existingByUrl.set(normalizeUrlForMatch(v.youtubeUrl), v);
    }
    const tKey = normalizeTitle(v.title);
    if (tKey && !existingByTitle.has(tKey)) {
      existingByTitle.set(tKey, v);
    }
  }

  // --------------------------------------------------------------------------
  // 1. CHANNEL (from Channel HQ + 07 — Brand & Asset Library)
  // --------------------------------------------------------------------------
  const channelHqPage = findPageByName(parsed.pages, CHANNEL_HQ_PAGE_NAME);
  const brandPage = findPageByName(parsed.pages, BRAND_PAGE_NAME);
  markConsumed(channelHqPage);
  markConsumed(brandPage);

  const channelFieldPlans: ChannelFieldPlan[] = [];
  const extraNotesParts: string[] = [];
  let proposedLanguage = '';
  let proposedAudience = '';
  let proposedThumbStyle = '';
  let proposedPillars: string[] = [];

  if (channelHqPage) {
    const bullets = parseIdentityBullets(channelHqPage.bodyText);
    for (const b of bullets) {
      const kNorm = normalizeText(b.key);
      if (kNorm.includes('primary language') && !proposedLanguage) {
        proposedLanguage = b.value.slice(0, 60);
      } else if ((kNorm.includes('primary market') || kNorm.includes('target audience')) && !proposedAudience) {
        proposedAudience = b.value.slice(0, 2000);
      } else {
        extraNotesParts.push(`${b.key}: ${b.value}`);
      }
    }
    const pillarsSection = extractMarkdownSection(channelHqPage.bodyText, 'Content pillars');
    if (pillarsSection) {
      proposedPillars = parseNumberedList(pillarsSection.content)
        .map((p) => p.slice(0, LIMITS.CHANNEL_PILLAR_LEN_MAX))
        .slice(0, LIMITS.CHANNEL_PILLARS_MAX);
    }
    const paletteSection = extractMarkdownSection(channelHqPage.bodyText, 'palette');
    if (paletteSection) {
      extraNotesParts.push(`Palette:\n${paletteSection.content}`);
    }
  }

  if (brandPage) {
    const bullets = parseIdentityBullets(brandPage.bodyText);
    for (const b of bullets) {
      const kNorm = normalizeText(b.key);
      if (kNorm.includes('primary language') && !proposedLanguage) {
        proposedLanguage = b.value.slice(0, 60);
      } else if ((kNorm.includes('primary market') || kNorm.includes('target audience')) && !proposedAudience) {
        proposedAudience = b.value.slice(0, 2000);
      } else if (!extraNotesParts.some((p) => p.startsWith(`${b.key}:`))) {
        extraNotesParts.push(`${b.key}: ${b.value}`);
      }
    }
    const thumbSection = extractMarkdownSection(brandPage.bodyText, 'Thumbnail guidelines');
    if (thumbSection) {
      proposedThumbStyle = thumbSection.content.slice(0, 2000);
    }
    const paletteSection = extractMarkdownSection(brandPage.bodyText, 'palette');
    if (paletteSection && !extraNotesParts.some((p) => p.startsWith('Palette:'))) {
      extraNotesParts.push(`Palette:\n${paletteSection.content}`);
    }
    if (proposedPillars.length === 0) {
      const pillarsSection = extractMarkdownSection(brandPage.bodyText, 'Content pillars');
      if (pillarsSection) {
        proposedPillars = parseNumberedList(pillarsSection.content)
          .map((p) => p.slice(0, LIMITS.CHANNEL_PILLAR_LEN_MAX))
          .slice(0, LIMITS.CHANNEL_PILLARS_MAX);
      }
    }
  }

  const existingPillars = options.channel.pillars || [];
  const existingLang = (options.channel.bibleDetails?.language || options.channel.language || '').trim();
  const existingAud = (options.channel.bibleDetails?.targetAudience || '').trim();
  const existingThumb = (options.channel.bibleDetails?.thumbnailStyle || '').trim();
  const existingExtra = (options.channel.bibleDetails?.extraNotes || '').trim();

  if (proposedPillars.length > 0) {
    channelFieldPlans.push({
      field: 'pillars',
      label: 'Content pillars',
      mode: existingPillars.length === 0 ? 'fill' : 'append_extra_notes',
      existingValue: existingPillars.join(', '),
      proposedValue: proposedPillars.join(', '),
    });
    if (existingPillars.length > 0) {
      extraNotesParts.push(`Content pillars (Notion):\n${proposedPillars.map((p) => `- ${p}`).join('\n')}`);
    }
  }
  let channelLanguageDecision: ChannelLanguageDecision | null = null;
  const channelItemWarnings: string[] = [];

  if (proposedLanguage) {
    const langDiffers =
      Boolean(existingLang) && normalizeText(existingLang) !== normalizeText(proposedLanguage);
    channelLanguageDecision = {
      notionLanguage: proposedLanguage,
      channelLanguage: existingLang,
      differs: langDiffers,
      applyNotionLanguage,
    };

    if (langDiffers) {
      const msg = `Channel language is "${existingLang}" while Notion language is "${proposedLanguage}".${
        applyNotionLanguage
          ? ' Will update channel language to Notion value.'
          : ' Channel language will NOT be changed unless you tick the checkbox.'
      }`;
      channelItemWarnings.push(msg);
      addWarning('language_mismatch', 'Channel settings', msg, { itemId: 'ch-settings-plan' });
    }

    channelFieldPlans.push({
      field: 'bibleDetails.language',
      label: 'Language',
      mode: !existingLang
        ? 'fill'
        : applyNotionLanguage
        ? 'overwrite'
        : 'skip_empty',
      existingValue: existingLang,
      proposedValue: proposedLanguage,
    });
  }
  if (proposedAudience) {
    channelFieldPlans.push({
      field: 'bibleDetails.targetAudience',
      label: 'Target audience',
      mode: !existingAud ? 'fill' : 'append_extra_notes',
      existingValue: existingAud,
      proposedValue: proposedAudience,
    });
    if (existingAud) {
      extraNotesParts.push(`Target audience / market: ${proposedAudience}`);
    }
  }
  if (proposedThumbStyle) {
    channelFieldPlans.push({
      field: 'bibleDetails.thumbnailStyle',
      label: 'Thumbnail style',
      mode: !existingThumb ? 'fill' : 'append_extra_notes',
      existingValue: existingThumb,
      proposedValue: proposedThumbStyle,
    });
    if (existingThumb) {
      extraNotesParts.push(`Thumbnail guidelines:\n${proposedThumbStyle}`);
    }
  }

  if (extraNotesParts.length > 0) {
    const combinedExtra = `Imported from Notion\n${extraNotesParts.join('\n\n')}`;
    const trunc = truncateWithFlag(combinedExtra, 15000);
    if (trunc.truncated) {
      addWarning('truncated', 'Channel settings', 'Imported extraNotes truncated to 15,000 characters.');
    }
    channelFieldPlans.push({
      field: 'bibleDetails.extraNotes',
      label: 'Extra notes',
      mode: 'append_extra_notes',
      existingValue: existingExtra ? `${existingExtra.slice(0, 120)}${existingExtra.length > 120 ? '…' : ''}` : '',
      proposedValue: trunc.value,
      truncated: trunc.truncated,
    });
  }

  if (channelFieldPlans.length > 0) {
    items.push({
      id: 'ch-settings-plan',
      sourceName: [channelHqPage?.title, brandPage?.title].filter(Boolean).join(' + ') || 'Channel HQ',
      sourceDatabase: 'Channel pages',
      destination: 'channel_settings',
      title: `Channel settings (${channelFieldPlans.length} field${channelFieldPlans.length === 1 ? '' : 's'})`,
      mappedShortFields: Object.fromEntries(
        channelFieldPlans.map((fp) => [
          fp.label,
          fp.mode === 'fill'
            ? `Fill: ${fp.proposedValue.slice(0, 80)}`
            : fp.mode === 'overwrite'
            ? `Set to: ${fp.proposedValue.slice(0, 80)}`
            : fp.mode === 'skip_empty'
            ? `Keep "${fp.existingValue || '—'}" (Notion: ${fp.proposedValue.slice(0, 60)})`
            : 'Append to extraNotes',
        ])
      ),
      action: 'merge',
      defaultAction: 'merge',
      selectedByDefault: true,
      blockingError: false,
      warnings: [
        ...channelItemWarnings,
        ...channelFieldPlans.filter((f) => f.truncated).map((f) => `${f.label} truncated`),
      ],
      channelFields: channelFieldPlans,
    });
  }

  // --------------------------------------------------------------------------
  // 2. IDEAS (from 01 — Topic Ideas)
  // --------------------------------------------------------------------------
  interface WorkingVideo {
    key: string;
    title: string;
    normalizedTitle: string;
    topicId: string;
    hook: string;
    angle: string;
    pillar: string;
    batchTag?: string;
    priority: PriorityLevel;
    format?: VideoFormat;
    targetLength?: number;
    referenceUrl?: string;
    stage: PipelineStage;
    topicStatus: string;
    stageOverridePriority: number; // 1=topic, 2=script, 3=production, 4=publishing
    publishingStatus: string;
    topicDate: ParsedNotionDate | null;
    scriptDate: ParsedNotionDate | null;
    publishingDate: ParsedNotionDate | null;
    publishingDateLabel?: string;
    actualPublishedDate: ParsedNotionDate | null;
    youtubeUrl: string;
    notesLines: string[];
    editNotesParts: string[];
    tags: string[];
    researchLinks: VideoResearchLink[];
    productionMerged?: ProductionMergeSummary;
    itemWarnings: string[];
    isDerivativeShort: boolean;
    derivativeOf?: string;
  }

  const workingVideos: WorkingVideo[] = [];
  const videoByTitle = new Map<string, WorkingVideo>();
  const videoByPageId = new Map<string, WorkingVideo>();
  let rejectedTopicCount = 0;
  let nonYouTubeCount = 0;

  const topicDb = dbByKey.topics;
  if (topicDb) {
    topicDb.rows.forEach((row, idx) => {
      const title = getCell(row, ['Topic', 'Title', 'Name']);
      if (!title) return;

      // Match corresponding markdown page (optional)
      const matchedPages = pageIndex.byTitle.get(normalizeTitle(title));
      const rowPage = matchedPages?.find((p) => !consumedPageIds.has(p.id)) || null;
      markConsumed(rowPage);

      const status = getCell(row, ['Status']);
      if (normalizeText(status) === 'rejected') {
        rejectedTopicCount++;
        addNotImported('Rejected topics', 'Topic Status is "Rejected".', title);
        return;
      }

      const rawFormat = getCell(row, ['Content Format', 'Format']);
      const { format, excludedNonYouTube } = mapFormat(rawFormat);
      if (excludedNonYouTube) {
        nonYouTubeCount++;
        addNotImported('Non-YouTube formats', 'Non-YouTube format (Reel, Carousel, or Community).', `${title} (${rawFormat})`);
        return;
      }

      const itemWarnings: string[] = [];
      const key = `vid_${idx + 1}`;
      const rawAngle = getCell(row, ['Core Angle', 'Angle']);
      const angleTrunc = truncateWithFlag(rawAngle, LIMITS.VIDEO_ANGLE_MAX);
      if (angleTrunc.truncated) {
        const msg = `Core Angle truncated to ${LIMITS.VIDEO_ANGLE_MAX} characters.`;
        itemWarnings.push(msg);
        addWarning('truncated', title, msg, { itemId: key });
      }

      const rawPillar = getCell(row, ['Content Pillar', 'Pillar']);
      const pillarTrunc = truncateWithFlag(rawPillar, LIMITS.VIDEO_PILLAR_MAX);
      if (pillarTrunc.truncated) {
        const msg = `Pillar truncated to ${LIMITS.VIDEO_PILLAR_MAX} characters.`;
        itemWarnings.push(msg);
        addWarning('truncated', title, msg, { itemId: key });
      }

      const rawHook = getCell(row, ['Hook']);
      const hookTrunc = truncateWithFlag(rawHook, LIMITS.VIDEO_HOOK_MAX);
      if (hookTrunc.truncated) {
        const msg = `Hook truncated to ${LIMITS.VIDEO_HOOK_MAX} characters.`;
        itemWarnings.push(msg);
        addWarning('truncated', title, msg, { itemId: key });
      }

      const rawTitleTrunc = truncateWithFlag(title, LIMITS.VIDEO_TITLE_MAX);
      if (rawTitleTrunc.truncated) {
        const msg = `Title truncated to ${LIMITS.VIDEO_TITLE_MAX} characters.`;
        itemWarnings.push(msg);
        addWarning('truncated', title, msg, { itemId: key });
      }

      const rawRef = getCell(row, ['Research Link']);
      let referenceUrl: string | undefined;
      const notesLines: string[] = [];
      if (rawRef) {
        if (isValidHttpUrl(rawRef)) {
          referenceUrl = rawRef.slice(0, 500);
        } else {
          const msg = `Invalid Research Link URL moved to notes: "${rawRef}"`;
          itemWarnings.push(msg);
          addWarning('invalid_url', title, msg, { itemId: key });
          notesLines.push(`Research Link (invalid URL): ${rawRef}`);
        }
      }

      // Extra raw metadata appended into notes as plain text (no rescaling)
      const metaPairs: [string, string][] = [
        ['Target Audience', getCell(row, ['Target Audience'])],
        ['Topic Score', getCell(row, ['Topic Score'])],
        ['Originality', getCell(row, ['Originality'])],
        ['Search Potential', getCell(row, ['Search Potential'])],
        ['Topic ID', getCell(row, ['Topic ID'])],
      ];
      for (const [label, val] of metaPairs) {
        if (val) notesLines.push(`${label}: ${val}`);
      }

      const { stage: mappedStage, known } = lookupStage(stageMapping.topicStatus, status);
      let stage: PipelineStage = mappedStage || 'Idea';
      if (status && !known) {
        stage = 'Idea';
        const msg = `Unknown Topic Status "${status}" — defaulted to Idea.`;
        itemWarnings.push(msg);
        addWarning('unknown_status', title, msg, { itemId: key });
      }

      const rawDate = getCell(row, ['Planned Publish Date']);
      const topicDate = parseNotionDate(rawDate);
      if (rawDate && !topicDate) {
        const msg = `Unrecognized Planned Publish Date: "${rawDate}"`;
        itemWarnings.push(msg);
        addWarning('missing_field', title, msg, { itemId: key });
      }

      const autoBatchTag = detectBatchTag(title);
      const effectiveBatchTag =
        key in batchTagOverrides ? batchTagOverrides[key].trim() || undefined : autoBatchTag;

      const wv: WorkingVideo = {
        key,
        title: rawTitleTrunc.value,
        normalizedTitle: normalizeTitle(title),
        topicId: getCell(row, ['Topic ID']),
        hook: hookTrunc.value,
        angle: angleTrunc.value,
        pillar: pillarTrunc.value,
        batchTag: effectiveBatchTag,
        priority: mapPriority(getCell(row, ['Priority'])),
        format,
        referenceUrl,
        stage,
        topicStatus: status,
        stageOverridePriority: 1,
        publishingStatus: '',
        topicDate,
        scriptDate: null,
        publishingDate: null,
        actualPublishedDate: null,
        youtubeUrl: '',
        notesLines,
        editNotesParts: [],
        tags: [],
        researchLinks: [],
        itemWarnings,
        isDerivativeShort: false,
      };
      workingVideos.push(wv);
      videoByTitle.set(wv.normalizedTitle, wv);
      if (rowPage) videoByPageId.set(rowPage.id, wv);
    });
  }

  function resolveLinkedVideos(rawCell: string, sourceLabel: string): {
    videos: WorkingVideo[];
    unresolved: string[];
  } {
    if (!rawCell.trim()) return { videos: [], unresolved: [] };
    const entries = parseNotionRelations(rawCell);
    const matched: WorkingVideo[] = [];
    const seenKeys = new Set<string>();
    const unresolved: string[] = [];

    for (const rel of entries) {
      const page = resolveRelationPage(rel, pageIndex);
      let wv: WorkingVideo | undefined;
      if (page) wv = videoByPageId.get(page.id);
      if (!wv) wv = videoByTitle.get(normalizeTitle(rel.title));
      if (!wv && page) wv = videoByTitle.get(normalizeTitle(page.title));

      if (wv && !seenKeys.has(wv.key)) {
        seenKeys.add(wv.key);
        matched.push(wv);
      } else if (!wv) {
        unresolved.push(rel.title || rel.raw);
        addWarning(
          'unresolved_relation',
          sourceLabel,
          `Could not match related topic "${rel.title || rel.raw}".`
        );
      }
    }
    return { videos: matched, unresolved };
  }

  // --------------------------------------------------------------------------
  // 3. PRODUCTION (from 04 — Production Pipeline)
  // --------------------------------------------------------------------------
  const prodDb = dbByKey.production;
  if (prodDb) {
    prodDb.rows.forEach((row) => {
      const name = getCell(row, ['Task / Video', 'Name', 'Title', 'Project']);
      const matchedPages = name ? pageIndex.byTitle.get(normalizeTitle(name)) : undefined;
      const rowPage = matchedPages?.find((p) => !consumedPageIds.has(p.id)) || null;
      markConsumed(rowPage);

      const relCell = getCell(row, ['Related Topics']) || getProp(rowPage, 'Related Topics');
      const { videos: targets } = resolveLinkedVideos(relCell, name || 'Production Pipeline row');

      const prodStageRaw = getCell(row, ['Production Stage', 'Stage']);
      const { stage: mappedStage, known } = lookupStage(stageMapping.productionStage, prodStageRaw);
      if (prodStageRaw && !known) {
        addWarning(
          'unknown_status',
          name || 'Production row',
          `Unknown Production Stage "${prodStageRaw}".`
        );
      }

      const rawNotes = getCell(row, ['Notes']);
      const qaStatus = getCell(row, ['QA Status']);
      const assetStatus = getCell(row, ['Asset Status']);
      const startDate = getCell(row, ['Start Date']);
      const deadline = getCell(row, ['Deadline']);

      const prodNotesLines: string[] = [];
      for (const [label, val] of [
        ['Notes', rawNotes],
        ['QA Status', qaStatus],
        ['Asset Status', assetStatus],
        ['Start Date', startDate],
        ['Deadline', deadline],
      ] as const) {
        if (val) prodNotesLines.push(`${label}: ${val}`);
      }

      const pageBody = rowPage?.bodyText.trim() || '';

      for (const target of targets) {
        if (mappedStage && target.stageOverridePriority <= 3) {
          target.stage = mappedStage;
          target.stageOverridePriority = 3;
        }
        if (prodNotesLines.length > 0) {
          target.notesLines.push('— Production —', ...prodNotesLines);
        }
        if (pageBody) {
          target.editNotesParts.push(pageBody);
        }
        const prev = target.productionMerged;
        const sourceLabel = name || 'Production row';
        const combinedNotes = [prev?.notes, rawNotes].filter(Boolean).join(' | ');
        target.productionMerged = {
          matchedCount: (prev?.matchedCount || 0) + 1,
          sourceNames: [...(prev?.sourceNames || []), sourceLabel],
          stage: prodStageRaw || prev?.stage,
          mappedStage: mappedStage || prev?.mappedStage,
          qaStatus: qaStatus || prev?.qaStatus,
          assetStatus: assetStatus || prev?.assetStatus,
          notes: combinedNotes || undefined,
          startDate: startDate || prev?.startDate,
          deadline: deadline || prev?.deadline,
        };
      }
    });
  }

  // Index working videos and existing videos by ID/key for script overrides
  const workingVideoByKey = new Map<string, WorkingVideo>();
  for (const wv of workingVideos) workingVideoByKey.set(wv.key, wv);
  const existingVideoById = new Map<string, Pick<Video, 'id' | 'title' | 'stage' | 'youtubeUrl'>>();
  for (const v of options.existingVideos) existingVideoById.set(v.id, v);

  // --------------------------------------------------------------------------
  // 4. SCRIPTS (from 02 — Script Library)
  // --------------------------------------------------------------------------
  const scriptDb = dbByKey.scripts;
  const rawScriptItems: {
    itemId: string;
    title: string;
    normalizedTitle: string;
    sourcePath: string;
    body: string;
    language: string;
    label: string;
    scriptStatus: string;
    stageCandidate?: PipelineStage;
    targetLength?: number;
    targetUploadDate: ParsedNotionDate | null;
    defaultVideo: WorkingVideo | null;
    effectivePlannedVideo: WorkingVideo | null;
    effectiveExistingVideo: Pick<Video, 'id' | 'title' | 'stage' | 'youtubeUrl'> | null;
    linkedVideoKind: 'plan' | 'existing' | 'none';
    linkedVideoOverridden: boolean;
  }[] = [];

  if (scriptDb) {
    scriptDb.rows.forEach((row, idx) => {
      const title = getCell(row, ['Script Title', 'Title', 'Name']);
      if (!title) return;
      const itemId = `scr_${idx + 1}`;
      const matchedPages = pageIndex.byTitle.get(normalizeTitle(title));
      const rowPage = matchedPages?.find((p) => !consumedPageIds.has(p.id)) || null;
      markConsumed(rowPage);

      const relCell = getCell(row, ['Related Topics']) || getProp(rowPage, 'Related Topics');
      const { videos: targets } = resolveLinkedVideos(relCell, title);
      const defaultVideo = targets[0] || null;

      // Apply manual Linked video dropdown override if present
      const hasOverride = Object.prototype.hasOwnProperty.call(scriptVideoOverrides, itemId);
      let effectivePlannedVideo: WorkingVideo | null = defaultVideo;
      let effectiveExistingVideo: Pick<Video, 'id' | 'title' | 'stage' | 'youtubeUrl'> | null = null;
      let linkedVideoKind: 'plan' | 'existing' | 'none' = defaultVideo ? 'plan' : 'none';

      if (hasOverride) {
        const val = scriptVideoOverrides[itemId] || '';
        if (val.startsWith('plan:')) {
          const pv = workingVideoByKey.get(val.slice(5)) || null;
          effectivePlannedVideo = pv;
          effectiveExistingVideo = null;
          linkedVideoKind = pv ? 'plan' : 'none';
        } else if (val.startsWith('existing:')) {
          const ev = existingVideoById.get(val.slice(9)) || null;
          effectivePlannedVideo = null;
          effectiveExistingVideo = ev;
          linkedVideoKind = ev ? 'existing' : 'none';
        } else {
          effectivePlannedVideo = null;
          effectiveExistingVideo = null;
          linkedVideoKind = 'none';
        }
      }

      const scriptStatus = getCell(row, ['Script Status', 'Status']);
      const { stage: stageCandidate, known } = lookupStage(stageMapping.scriptStatus, scriptStatus);
      if (scriptStatus && !known) {
        addWarning('unknown_status', title, `Unknown Script Status "${scriptStatus}".`, { itemId });
      }

      const targetLength = parseMinutes(getCell(row, ['Target Duration']));
      const language = getCell(row, ['Language']);
      const labelParts = [language, title].filter(Boolean);
      const label = labelParts.join(' — ').slice(0, 120) || 'Imported script';

      const targetUploadDate = parseNotionDate(getCell(row, ['Target Upload Date']));

      if (effectivePlannedVideo) {
        if (stageCandidate && effectivePlannedVideo.stageOverridePriority <= 2) {
          effectivePlannedVideo.stage = stageCandidate;
          effectivePlannedVideo.stageOverridePriority = 2;
        }
        if (targetLength !== undefined && effectivePlannedVideo.targetLength === undefined) {
          effectivePlannedVideo.targetLength = targetLength;
        }
        if (targetUploadDate && !effectivePlannedVideo.scriptDate) {
          effectivePlannedVideo.scriptDate = targetUploadDate;
        }
      }

      rawScriptItems.push({
        itemId,
        title,
        normalizedTitle: normalizeTitle(title),
        sourcePath: rowPage?.rawPath || scriptDb.rawPath,
        body: rowPage?.bodyText ?? '',
        language,
        label,
        scriptStatus,
        stageCandidate: stageCandidate || undefined,
        targetLength,
        targetUploadDate,
        defaultVideo,
        effectivePlannedVideo,
        effectiveExistingVideo,
        linkedVideoKind,
        linkedVideoOverridden: hasOverride,
      });
    });
  }

  // --------------------------------------------------------------------------
  // 5. RESEARCH (from detected research DB — linked via "Related Topics")
  // --------------------------------------------------------------------------
  const researchDb = dbByKey.research;
  const unlinkedResearchLines: string[] = [];
  const overflowResearchByVideo = new Map<string, { videoTitle: string; lines: string[] }>();
  let researchRowsFound = 0;
  let researchRowsLinked = 0;
  let researchLinkCount = 0;

  if (researchDb) {
    researchRowsFound = researchDb.rows.length;
    const researchSourceLabel = researchDb.rawPath.split('/').pop() || '03 — Research Library';

    researchDb.rows.forEach((row, idx) => {
      const title = getCell(row, ['Research Title', 'Title', 'Name']) || `Research #${idx + 1}`;
      const matchedPages = pageIndex.byTitle.get(normalizeTitle(title));
      const rowPage = matchedPages?.find((p) => !consumedPageIds.has(p.id)) || null;
      markConsumed(rowPage);

      const relCell = getCell(row, ['Related Topics']) || getProp(rowPage, 'Related Topics');
      const { videos: targets } = resolveLinkedVideos(relCell, title);

      const rawUrl = getCell(row, ['Source URL', 'URL']);
      const reliability = getCell(row, ['Reliability']);
      const verStatus = getCell(row, ['Verification Status']);
      const sourceType = getCell(row, ['Source Type']);
      const evidence = getCell(row, ['Evidence Summary']);

      const metaLeft = [reliability, verStatus, sourceType].filter(Boolean).join(' · ');
      let rawNote = metaLeft && evidence ? `${metaLeft} — ${evidence}` : metaLeft || evidence;

      let url = '';
      const itemWarnings: string[] = [];
      if (rawUrl) {
        if (isValidHttpUrl(rawUrl)) {
          const urlTrunc = truncateWithFlag(rawUrl, LIMITS.RESEARCH_URL_MAX);
          url = urlTrunc.value;
          if (urlTrunc.truncated) {
            const msg = `Source URL truncated to ${LIMITS.RESEARCH_URL_MAX} characters.`;
            itemWarnings.push(msg);
            addWarning('truncated', title, msg);
          }
        } else {
          const msg = `Invalid Source URL moved to note: "${rawUrl}"`;
          itemWarnings.push(msg);
          addWarning('invalid_url', title, msg);
          rawNote = rawNote ? `${rawNote} (URL: ${rawUrl})` : `URL: ${rawUrl}`;
        }
      }

      const labelTrunc = truncateWithFlag(title, LIMITS.RESEARCH_LABEL_MAX);
      if (labelTrunc.truncated) {
        const msg = `Research Title truncated to ${LIMITS.RESEARCH_LABEL_MAX} characters.`;
        itemWarnings.push(msg);
        addWarning('truncated', title, msg);
      }

      const noteTrunc = truncateWithFlag(rawNote, LIMITS.RESEARCH_NOTE_MAX);
      if (noteTrunc.truncated) {
        const msg = `Research note truncated to ${LIMITS.RESEARCH_NOTE_MAX} characters.`;
        itemWarnings.push(msg);
        addWarning('truncated', title, msg);
      }

      if (targets.length === 0) {
        unlinkedResearchLines.push(
          `- **${title}**${url ? ` (${url})` : ''}${rawNote ? `\n  ${rawNote}` : ''}`
        );
        return;
      }

      researchRowsLinked++;
      for (const target of targets) {
        const link: VideoResearchLink = {
          id: `rsl_${idx + 1}_${target.key}`,
          label: labelTrunc.value,
          url,
          note: noteTrunc.value || undefined,
        };
        if (target.researchLinks.length >= LIMITS.RESEARCH_MAX_PER_VIDEO) {
          const ov = overflowResearchByVideo.get(target.key) || {
            videoTitle: target.title,
            lines: [],
          };
          ov.lines.push(`- **${title}**${url ? ` (${url})` : ''}${rawNote ? `\n  ${rawNote}` : ''}`);
          overflowResearchByVideo.set(target.key, ov);
          addWarning(
            'over_length',
            target.title,
            `More than ${LIMITS.RESEARCH_MAX_PER_VIDEO} research links — "${title}" moved to overflow channel note.`
          );
        } else {
          target.researchLinks.push(link);
          researchLinkCount++;
          items.push({
            id: `res_${researchLinkCount}`,
            sourceName: title,
            sourceDatabase: researchSourceLabel,
            destination: 'research_links',
            title: labelTrunc.value,
            mappedShortFields: {
              'Linked video': target.title,
              URL: url || '(invalid / empty — in note)',
              Note: noteTrunc.value || '—',
            },
            action: 'create',
            defaultAction: 'create',
            selectedByDefault: true,
            blockingError: false,
            warnings: itemWarnings,
            researchLinkData: {
              videoKey: target.key,
              videoTitle: target.title,
              link,
            },
          });
        }
      }
    });
  }

  // --------------------------------------------------------------------------
  // 6. PUBLISHING (from 05 — Publishing Calendar)
  // --------------------------------------------------------------------------
  const pubDb = dbByKey.publishing;
  let excludedInstagramCount = 0;
  let excludedCancelledCount = 0;
  const pubRowsByPrefix = new Map<
    string,
    { displayPrefix: string; pubTitle: string; linkedVideoKey: string | null; linkedVideoTitle: string | null }[]
  >();

  if (pubDb) {
    pubDb.rows.forEach((row, idx) => {
      const title = getCell(row, ['Video Title', 'Title', 'Name']) || `Publishing #${idx + 1}`;
      const matchedPages = pageIndex.byTitle.get(normalizeTitle(title));
      const rowPage = matchedPages?.find((p) => !consumedPageIds.has(p.id)) || null;
      markConsumed(rowPage);

      const platform = getCell(row, ['Platform']);
      const pubStatus = getCell(row, ['Publishing Status', 'Status']);

      if (normalizeText(platform).includes('instagram')) {
        excludedInstagramCount++;
        addNotImported('Instagram publishing rows', 'Platform is "Instagram".', title);
        return;
      }
      if (normalizeText(pubStatus) === 'cancelled' || normalizeText(pubStatus) === 'canceled') {
        excludedCancelledCount++;
        addNotImported('Cancelled publishing rows', 'Publishing Status is "Cancelled".', title);
        return;
      }

      const relCell = getCell(row, ['Related Topics']) || getProp(rowPage, 'Related Topics');
      const { videos: targets } = resolveLinkedVideos(relCell, title);
      const linkedTopic = targets[0] || null;

      // Record "VIDEO nn" prefix for script-vs-publishing cross-check
      const pubPrefix = extractVideoPrefix(title) || (linkedTopic ? extractVideoPrefix(linkedTopic.title) : null);
      if (pubPrefix) {
        const list = pubRowsByPrefix.get(pubPrefix.normalized) || [];
        list.push({
          displayPrefix: pubPrefix.display,
          pubTitle: title,
          linkedVideoKey: linkedTopic?.key || null,
          linkedVideoTitle: linkedTopic?.title || null,
        });
        pubRowsByPrefix.set(pubPrefix.normalized, list);
      }

      const rawScheduledCol = getCell(row, ['Scheduled Date']);
      const rawPublishCol = getCell(row, ['Publish Date']);
      const rawScheduled = rawScheduledCol || rawPublishCol;
      const pubDateLabel = rawScheduledCol
        ? 'Publishing Calendar — Scheduled Date'
        : 'Publishing Calendar — Publish Date';
      const rawActual = getCell(row, ['Actual Published Date']);
      const scheduledDate = parseNotionDate(rawScheduled);
      const actualDate = parseNotionDate(rawActual);
      const rawUrl = getCell(row, ['YouTube URL', 'Published URL', 'URL', 'Link']);
      const validUrl = isValidHttpUrl(rawUrl) ? rawUrl.slice(0, 300) : '';
      if (rawUrl && !validUrl) {
        addWarning('invalid_url', title, `Invalid YouTube URL in Publishing Calendar: "${rawUrl}"`);
      }

      const isShort = normalizeText(platform).includes('short');
      const normStatus = normalizeText(pubStatus);

      if (isShort) {
        const shortKey = `vid_short_${idx + 1}`;
        const shortStage: PipelineStage =
          normStatus === 'published'
            ? 'Published'
            : normStatus === 'scheduled'
            ? 'Scheduled'
            : 'Idea';

        const notesLines = linkedTopic ? [`Derivative of: ${linkedTopic.title}`] : [];
        const autoBatchTag = detectBatchTag(title);
        const effectiveBatchTag =
          shortKey in batchTagOverrides
            ? batchTagOverrides[shortKey].trim() || undefined
            : autoBatchTag;

        const shortWv: WorkingVideo = {
          key: shortKey,
          title: title.slice(0, LIMITS.VIDEO_TITLE_MAX),
          normalizedTitle: normalizeTitle(title),
          topicId: '',
          hook: '',
          angle: '',
          pillar: linkedTopic?.pillar || '',
          batchTag: effectiveBatchTag,
          priority: linkedTopic?.priority || 'med',
          format: 'short',
          stage: shortStage,
          topicStatus: pubStatus,
          stageOverridePriority: 4,
          publishingStatus: pubStatus,
          topicDate: null,
          scriptDate: null,
          publishingDate: scheduledDate,
          publishingDateLabel: pubDateLabel,
          actualPublishedDate: actualDate,
          youtubeUrl: validUrl,
          notesLines,
          editNotesParts: [],
          tags: ['derivative'],
          researchLinks: [],
          itemWarnings: [],
          isDerivativeShort: true,
          derivativeOf: linkedTopic?.title,
        };
        workingVideos.push(shortWv);
        workingVideoByKey.set(shortWv.key, shortWv);
        return;
      }

      if (linkedTopic) {
        if (scheduledDate) {
          linkedTopic.publishingDate = scheduledDate;
          linkedTopic.publishingDateLabel = pubDateLabel;
        }
        if (actualDate) linkedTopic.actualPublishedDate = actualDate;
        if (validUrl) linkedTopic.youtubeUrl = validUrl;
        linkedTopic.publishingStatus = pubStatus;
        if (normStatus === 'scheduled') {
          linkedTopic.stage = 'Scheduled';
          linkedTopic.stageOverridePriority = 4;
        } else if (normStatus === 'published') {
          linkedTopic.stage = 'Published';
          linkedTopic.stageOverridePriority = 4;
        }
      }
    });
  }

  // Emit Script ImportPlanItems now that Publishing rows are indexed for "VIDEO nn" prefix cross-check
  const scriptGroups = new Map<string, number[]>();
  rawScriptItems.forEach((sc, idx) => {
    const list = scriptGroups.get(sc.normalizedTitle) || [];
    list.push(idx);
    scriptGroups.set(sc.normalizedTitle, list);
  });

  const duplicateScriptGroups: DuplicateScriptGroup[] = [];
  rawScriptItems.forEach((sc) => {
    const itemId = sc.itemId;
    const groupIdxs = scriptGroups.get(sc.normalizedTitle) || [];
    const isDup = groupIdxs.length > 1;
    const groupKey = isDup ? `dup_${sc.normalizedTitle}` : undefined;
    const overLength = sc.body.length > LIMITS.SCRIPT_BODY_MAX;
    const itemWarnings: string[] = [];

    // Re-check plan: overrides in case they point to a derivative Short created in the Publishing pass
    if (sc.linkedVideoOverridden && sc.linkedVideoKind === 'none') {
      const val = scriptVideoOverrides[itemId] || '';
      if (val.startsWith('plan:')) {
        const pv = workingVideoByKey.get(val.slice(5)) || null;
        if (pv) {
          sc.effectivePlannedVideo = pv;
          sc.linkedVideoKind = 'plan';
        }
      }
    }

    const effectiveVideoTitle =
      sc.linkedVideoKind === 'plan'
        ? sc.effectivePlannedVideo?.title || null
        : sc.linkedVideoKind === 'existing'
        ? sc.effectiveExistingVideo?.title || null
        : null;

    if (overLength) {
      const msg = `Script body is ${sc.body.length.toLocaleString()} chars (exceeds ${LIMITS.SCRIPT_BODY_MAX.toLocaleString()} limit).`;
      itemWarnings.push(msg);
      addWarning('over_length', sc.title, msg, { blocking: true, itemId });
    }
    if (sc.linkedVideoKind === 'none') {
      const msg = 'No linked video selected — script cannot be attached to a video automatically.';
      itemWarnings.push(msg);
      addWarning('unresolved_relation', sc.title, msg, { itemId });
    }

    // Check "VIDEO nn" prefix mismatch against Publishing Calendar rows
    const scriptPrefix =
      extractVideoPrefix(sc.title) ||
      (effectiveVideoTitle ? extractVideoPrefix(effectiveVideoTitle) : null);
    if (scriptPrefix && pubRowsByPrefix.has(scriptPrefix.normalized)) {
      const matchingPubRows = pubRowsByPrefix.get(scriptPrefix.normalized) || [];
      for (const pubRow of matchingPubRows) {
        const pubRefTitle = pubRow.linkedVideoTitle || pubRow.pubTitle;
        const differsByKey =
          sc.linkedVideoKind === 'plan' && pubRow.linkedVideoKey
            ? sc.effectivePlannedVideo?.key !== pubRow.linkedVideoKey
            : normalizeTitle(effectiveVideoTitle || '') !== normalizeTitle(pubRefTitle);
        if (effectiveVideoTitle && differsByKey) {
          const msg = `${scriptPrefix.display} mismatch: script links to "${effectiveVideoTitle}", but Publishing row "${pubRow.pubTitle}" links to "${pubRefTitle}".`;
          itemWarnings.push(msg);
          addWarning('prefix_mismatch', sc.title, msg, { itemId });
        }
      }
    }

    if (isDup) {
      itemWarnings.push('Duplicate script title — choose which version is latest.');
    }

    const defaultChosenId = isDup ? rawScriptItems[groupIdxs[groupIdxs.length - 1]].itemId : itemId;
    const chosenId = groupKey ? chosenScriptByGroup[groupKey] || defaultChosenId : itemId;
    const isChosenLatest = chosenId === itemId;
    const defaultLinkedVideoValue = sc.defaultVideo ? `plan:${sc.defaultVideo.key}` : '';

    items.push({
      id: itemId,
      sourceName: sc.title,
      sourceDatabase: '02 — Script Library',
      destination: 'scripts',
      title: sc.title,
      mappedShortFields: {
        'Linked video':
          sc.linkedVideoKind === 'existing'
            ? `${effectiveVideoTitle} (existing)`
            : effectiveVideoTitle || 'Unlinked',
        Label: sc.label,
        Status: sc.scriptStatus || '—',
        'Stage candidate': sc.stageCandidate || '—',
        'Target duration (min)': sc.targetLength ?? '—',
        'Body length (chars)': sc.body.length,
        ...(isDup ? { 'Version choice': isChosenLatest ? 'Latest (highest version)' : 'Older version' } : {}),
      },
      longBodyPreview: sc.body.slice(0, 300),
      action: 'create',
      defaultAction: 'create',
      selectedByDefault: !overLength,
      blockingError: overLength,
      warnings: itemWarnings,
      scriptData: {
        key: itemId,
        title: sc.title,
        videoKey: sc.effectivePlannedVideo?.key || null,
        existingVideoId: sc.effectiveExistingVideo?.id || null,
        videoTitle: effectiveVideoTitle,
        linkedVideoKind: sc.linkedVideoKind,
        linkedVideoOverridden: sc.linkedVideoOverridden,
        defaultLinkedVideoValue,
        body: sc.body,
        bodyLength: sc.body.length,
        language: sc.language || undefined,
        label: sc.label,
        scriptStatus: sc.scriptStatus || undefined,
        stageCandidate: sc.stageCandidate,
        targetLength: sc.targetLength,
        duplicateGroupKey: groupKey,
        isChosenLatest,
        overLength,
        notionHash: simpleHash(`${sc.title}|${sc.body}`),
      },
    });
  });

  for (const [normTitle, idxs] of scriptGroups.entries()) {
    if (idxs.length <= 1) continue;
    const groupKey = `dup_${normTitle}`;
    const defaultChosenItemId = rawScriptItems[idxs[idxs.length - 1]].itemId;
    const displayTitle = rawScriptItems[idxs[0]].title;
    addWarning(
      'duplicate_script',
      displayTitle,
      `Found ${idxs.length} script pages with the same normalized title "${displayTitle}". Both will be imported as versions; choose which gets the highest version.`
    );
    duplicateScriptGroups.push({
      groupKey,
      normalizedTitle: normTitle,
      displayTitle,
      options: idxs.map((i) => ({
        itemId: rawScriptItems[i].itemId,
        sourcePath: rawScriptItems[i].sourcePath,
        label: rawScriptItems[i].label,
        bodyLength: rawScriptItems[i].body.length,
        scriptStatus: rawScriptItems[i].scriptStatus || '—',
      })),
      defaultChosenItemId: chosenScriptByGroup[groupKey] || defaultChosenItemId,
    });
  }

  // --------------------------------------------------------------------------
  // 7. DATES, BATCH TAGS & DUPLICATE DETECTION -> Emit Video ImportPlanItems
  // --------------------------------------------------------------------------
  let derivativeShortCount = 0;
  const videosByPlannedDate = new Map<string, { key: string; title: string }[]>();

  interface PreparedVideo {
    wv: WorkingVideo;
    publishAt: string;
    publishedAt: string;
    dateSource: string;
    withheldDateNote?: string;
    notesTrunc: { value: string; truncated: boolean };
    editNotesTrunc: { value: string; truncated: boolean };
    matchedExisting?: Pick<Video, 'id' | 'title' | 'stage' | 'youtubeUrl'>;
    matchReason?: 'youtube_url' | 'title';
    defaultAction: ImportAction;
  }

  const preparedVideos: PreparedVideo[] = [];

  for (const wv of workingVideos) {
    if (wv.isDerivativeShort) derivativeShortCount++;

    // Detect date conflicts among distinct Notion sources
    const dateCandidates: { source: string; date: ParsedNotionDate }[] = [];
    if (wv.publishingDate) {
      dateCandidates.push({
        source: wv.publishingDateLabel || 'Publishing Calendar — Scheduled Date',
        date: wv.publishingDate,
      });
    }
    if (wv.scriptDate) {
      dateCandidates.push({ source: 'Script — Target Upload Date', date: wv.scriptDate });
    }
    if (wv.topicDate) {
      dateCandidates.push({ source: 'Topic — Planned Publish Date', date: wv.topicDate });
    }

    const distinctDateKeys = Array.from(new Set(dateCandidates.map((c) => c.date.dateKey)));
    if (distinctDateKeys.length > 1) {
      const msg = `Date conflict: ${dateCandidates
        .map((c) => `${c.source} (${c.date.raw})`)
        .join(' vs ')} — using ${dateCandidates[0].source}.`;
      wv.itemWarnings.push(msg);
      addWarning('date_conflict', wv.title, msg, { itemId: wv.key });
    }

    const chosenCandidate = dateCandidates[0] || null;
    const chosenDate = chosenCandidate?.date || null;
    const normPubStatus = normalizeText(wv.publishingStatus);
    const isSchedOrPub =
      normPubStatus === 'scheduled' ||
      normPubStatus === 'published' ||
      wv.stage === 'Scheduled' ||
      wv.stage === 'Published';

    let publishAt = '';
    let dateSource = 'None';
    let withheldDateNote: string | undefined;

    const hasDateOverride = Object.prototype.hasOwnProperty.call(dateOverrides, wv.key);
    if (hasDateOverride) {
      const overrideVal = dateOverrides[wv.key];
      if (overrideVal) {
        publishAt = `${overrideVal}T12:00:00.000Z`;
        dateSource = 'Manual override';
      } else {
        publishAt = '';
        dateSource = 'Cleared manually';
      }
    } else if (chosenDate && chosenCandidate) {
      if (plannedDateMode === 'none') {
        publishAt = '';
        withheldDateNote = `Planned in Notion: ${chosenDate.raw}`;
        dateSource = `Unscheduled mode (Notion: ${chosenCandidate.source} · ${chosenDate.dateKey})`;
        wv.notesLines.push(withheldDateNote);
      } else if (plannedDateMode === 'scheduled_or_published') {
        if (isSchedOrPub) {
          publishAt = chosenDate.startIso;
          dateSource = chosenCandidate.source;
        } else {
          publishAt = '';
          withheldDateNote = `Planned in Notion: ${chosenDate.raw}`;
          dateSource = `Withheld — not Scheduled/Published (Notion: ${chosenCandidate.source} · ${chosenDate.dateKey})`;
          wv.notesLines.push(withheldDateNote);
        }
      } else {
        // within_window
        if (isSchedOrPub || inPlanWindow(chosenDate.dateKey, planWindowStart, planWindowEnd)) {
          publishAt = chosenDate.startIso;
          dateSource = chosenCandidate.source;
        } else {
          publishAt = '';
          withheldDateNote = `Planned in Notion: ${chosenDate.raw}`;
          dateSource = `Outside plan window (Notion: ${chosenCandidate.source} · ${chosenDate.dateKey})`;
          wv.notesLines.push(withheldDateNote);
        }
      }
    }

    if (publishAt) {
      const dateKey = publishAt.slice(0, 10);
      const list = videosByPlannedDate.get(dateKey) || [];
      list.push({ key: wv.key, title: wv.title });
      videosByPlannedDate.set(dateKey, list);
    }

    const publishedAt =
      normPubStatus === 'published' && wv.actualPublishedDate ? wv.actualPublishedDate.startIso : '';

    // Notes & editNotes truncation
    const notesTrunc = truncateWithFlag(wv.notesLines.join('\n'), LIMITS.VIDEO_NOTES_MAX);
    if (notesTrunc.truncated) {
      const msg = `Notes truncated to ${LIMITS.VIDEO_NOTES_MAX} characters.`;
      wv.itemWarnings.push(msg);
      addWarning('truncated', wv.title, msg, { itemId: wv.key });
    }
    const editNotesTrunc = truncateWithFlag(
      wv.editNotesParts.join('\n\n'),
      LIMITS.VIDEO_EDIT_NOTES_MAX
    );
    if (editNotesTrunc.truncated) {
      const msg = `Edit notes truncated to ${LIMITS.VIDEO_EDIT_NOTES_MAX} characters.`;
      wv.itemWarnings.push(msg);
      addWarning('truncated', wv.title, msg, { itemId: wv.key });
    }

    // Duplicate detection against existing Firestore videos
    let matchedExisting: Pick<Video, 'id' | 'title' | 'stage' | 'youtubeUrl'> | undefined;
    let matchReason: 'youtube_url' | 'title' | undefined;
    if (wv.youtubeUrl) {
      const urlHit = existingByUrl.get(normalizeUrlForMatch(wv.youtubeUrl));
      if (urlHit) {
        matchedExisting = urlHit;
        matchReason = 'youtube_url';
      }
    }
    if (!matchedExisting) {
      const titleHit = existingByTitle.get(wv.normalizedTitle);
      if (titleHit) {
        matchedExisting = titleHit;
        matchReason = 'title';
      }
    }

    let defaultAction: ImportAction = 'create';
    if (matchedExisting && matchReason) {
      const isPubExisting =
        matchedExisting.stage === 'Published' || matchedExisting.stage === 'Analyzed';
      defaultAction = matchReason === 'youtube_url' && isPubExisting ? 'merge' : 'skip';
      wv.itemWarnings.push(
        `Matches existing video "${matchedExisting.title}" by ${
          matchReason === 'youtube_url' ? 'YouTube URL' : 'title'
        }.`
      );
      addWarning(
        'duplicate_video',
        wv.title,
        `Duplicate match with existing "${matchedExisting.title}" (${matchReason === 'youtube_url' ? 'URL' : 'title'}). Default: ${defaultAction}.`,
        { itemId: wv.key }
      );
    }

    preparedVideos.push({
      wv,
      publishAt,
      publishedAt,
      dateSource,
      withheldDateNote,
      notesTrunc,
      editNotesTrunc,
      matchedExisting,
      matchReason,
      defaultAction,
    });
  }

  // Flag duplicate planned dates across videos
  for (const [dateKey, vids] of videosByPlannedDate.entries()) {
    if (vids.length < 2) continue;
    const names = vids.map((v) => v.title).join(', ');
    const msg = `${vids.length} videos share planned date ${dateKey}: ${names}.`;
    addWarning('duplicate_date', dateKey, msg);
    for (const v of vids) {
      const pv = preparedVideos.find((p) => p.wv.key === v.key);
      if (pv) pv.wv.itemWarnings.push(`Same planned date (${dateKey}) as another video.`);
    }
  }

  for (const pv of preparedVideos) {
    const {
      wv,
      publishAt,
      publishedAt,
      dateSource,
      withheldDateNote,
      notesTrunc,
      editNotesTrunc,
      matchedExisting,
      matchReason,
      defaultAction,
    } = pv;

    const notionHash = simpleHash(
      `${wv.title}|${wv.hook}|${wv.angle}|${wv.pillar}|${wv.stage}|${publishAt}|${wv.batchTag || ''}`
    );

    items.push({
      id: wv.key,
      sourceName: wv.title,
      sourceDatabase: wv.isDerivativeShort ? '05 — Publishing Calendar' : '01 — Topic Ideas',
      destination: 'videos',
      title: wv.title,
      mappedShortFields: {
        Stage: wv.stage,
        Format: wv.format || '—',
        Priority: wv.priority,
        Pillar: wv.pillar || '—',
        'Batch tag': wv.batchTag || '—',
        'Target length (min)': wv.targetLength ?? '—',
        'Publish at': publishAt ? publishAt.slice(0, 10) : '(unscheduled)',
        'Date source': dateSource,
        ...(publishedAt ? { 'Published at': publishedAt.slice(0, 10) } : {}),
        ...(wv.productionMerged
          ? {
              Production: `Merged (${wv.productionMerged.stage || 'no stage'}${
                wv.productionMerged.qaStatus ? ` · QA: ${wv.productionMerged.qaStatus}` : ''
              })`,
            }
          : { Production: 'Not merged' }),
        ...(wv.productionMerged?.notes ? { 'Production notes': wv.productionMerged.notes } : {}),
        ...(wv.youtubeUrl ? { 'YouTube URL': wv.youtubeUrl } : {}),
        ...(wv.referenceUrl ? { 'Reference URL': wv.referenceUrl } : {}),
        ...(wv.tags.length > 0 ? { Tags: wv.tags.join(', ') } : {}),
        'Research links': wv.researchLinks.length,
        ...(wv.angle ? { Angle: wv.angle } : {}),
        ...(wv.hook ? { Hook: wv.hook } : {}),
      },
      longBodyPreview: notesTrunc.value.slice(0, 300),
      action: defaultAction,
      defaultAction,
      selectedByDefault: true,
      blockingError: false,
      warnings: wv.itemWarnings,
      duplicateMatch:
        matchedExisting && matchReason
          ? {
              videoId: matchedExisting.id,
              videoTitle: matchedExisting.title,
              reason: matchReason,
              isPublished:
                matchedExisting.stage === 'Published' || matchedExisting.stage === 'Analyzed',
            }
          : undefined,
      videoData: {
        key: wv.key,
        title: wv.title,
        hook: wv.hook || undefined,
        angle: wv.angle || undefined,
        pillar: wv.pillar || undefined,
        batchTag: wv.batchTag,
        priority: wv.priority,
        format: wv.format,
        targetLength: wv.targetLength,
        referenceUrl: wv.referenceUrl,
        stage: wv.stage,
        publishAt: publishAt || undefined,
        publishedAt: publishedAt || undefined,
        dateSource,
        withheldDateNote,
        youtubeUrl: wv.youtubeUrl || undefined,
        tags: wv.tags,
        notes: notesTrunc.value,
        editNotes: editNotesTrunc.value,
        researchLinks: wv.researchLinks,
        productionMerged: wv.productionMerged,
        matchedExistingVideoId: matchedExisting?.id,
        matchedExistingTitle: matchedExisting?.title,
        matchReason,
        defaultAction,
        isDerivativeShort: wv.isDerivativeShort,
        derivativeOf: wv.derivativeOf,
        sourceTopicId: wv.topicId || undefined,
        notionHash,
      },
    });
  }

  // --------------------------------------------------------------------------
  // 8. COMPETITORS (from "03 — Competitor & Research" table)
  // --------------------------------------------------------------------------
  const competitorPage = findPageByName(parsed.pages, COMPETITOR_PAGE_NAME);
  markConsumed(competitorPage);
  const competitorsWithoutUrlLines: string[] = [];

  if (competitorPage) {
    const dirSection = extractMarkdownSection(competitorPage.bodyText, COMPETITOR_TABLE_HEADING);
    if (dirSection) {
      const table = parseMarkdownTable(dirSection.content);
      table.rows.forEach((row, idx) => {
        const channelCell = getCell(row, ['Channel']);
        const segment = getCell(row, ['Segment / format', 'Segment', 'Format']);
        const snapshot = getCell(row, ['Public evidence snapshot', 'Evidence snapshot', 'Snapshot']);
        const why = getCell(row, ['Why KuroFrame should study it', 'Why study', 'Why']);
        if (!channelCell) return;

        const link = parseMarkdownLink(channelCell);
        if (!link) {
          competitorsWithoutUrlLines.push(
            `- **${channelCell}**${segment ? ` — Segment: ${segment}` : ''}${why ? ` | Why: ${why}` : ''}`
          );
          return;
        }

        const rawNotes = [segment ? `Segment: ${segment}` : '', why ? `Why: ${why}` : '']
          .filter(Boolean)
          .join(' ');
        const notesTrunc = truncateWithFlag(rawNotes, LIMITS.COMPETITOR_NOTES_MAX);
        const itemWarnings: string[] = [];
        if (notesTrunc.truncated) {
          const msg = `Competitor notes truncated to ${LIMITS.COMPETITOR_NOTES_MAX} characters.`;
          itemWarnings.push(msg);
          addWarning('truncated', link.text, msg);
        }

        const watchlist =
          /audit\s*(?:is\s*)?(?:still\s*)?required|needs?\s*audit|audit\s*needed|pending\s*audit/i.test(
            snapshot
          );

        const cmpKey = `cmp_${idx + 1}`;
        items.push({
          id: cmpKey,
          sourceName: link.text,
          sourceDatabase: COMPETITOR_PAGE_NAME,
          destination: 'competitors',
          title: link.text.slice(0, 140),
          mappedShortFields: {
            URL: link.url,
            Watchlist: watchlist,
            Segment: segment || '—',
            Notes: notesTrunc.value.slice(0, 160) || '—',
          },
          action: 'create',
          defaultAction: 'create',
          selectedByDefault: true,
          blockingError: false,
          warnings: itemWarnings,
          competitorData: {
            key: cmpKey,
            name: link.text.slice(0, 140),
            url: link.url.slice(0, 500),
            notes: notesTrunc.value,
            watchlist,
          },
        });
      });
    }
  }

  // --------------------------------------------------------------------------
  // 9. NOTES (verbatim sections + unlinked/overflow research + URL-less competitors)
  // --------------------------------------------------------------------------
  const addChannelNoteItem = (
    key: string,
    title: string,
    body: string,
    sourceDb: string,
    tags: string[],
    selectedByDefault = true
  ) => {
    const cleanTitle = title.trim().slice(0, LIMITS.CHANNEL_NOTE_TITLE_MAX) || 'Imported note';
    const bodyTrunc = truncateWithFlag(body, LIMITS.CHANNEL_NOTE_BODY_MAX);
    const itemWarnings: string[] = [];
    if (bodyTrunc.truncated) {
      const msg = `Note body truncated from ${body.length.toLocaleString()} to ${LIMITS.CHANNEL_NOTE_BODY_MAX.toLocaleString()} characters.`;
      itemWarnings.push(msg);
      addWarning('truncated', cleanTitle, msg, { itemId: key });
    }
    items.push({
      id: key,
      sourceName: cleanTitle,
      sourceDatabase: sourceDb,
      destination: 'channel_notes',
      title: cleanTitle,
      mappedShortFields: {
        Tags: tags.join(', ') || '—',
        'Body length (chars)': body.length,
        Truncated: bodyTrunc.truncated,
      },
      longBodyPreview: bodyTrunc.value.slice(0, 300),
      action: 'create',
      defaultAction: 'create',
      selectedByDefault,
      blockingError: false,
      warnings: itemWarnings,
      noteData: {
        key,
        title: cleanTitle,
        body: bodyTrunc.value,
        bodyLength: body.length,
        tags,
        source: 'import',
        truncated: bodyTrunc.truncated,
      },
    });
  };

  let noteSeq = 0;
  if (competitorPage) {
    for (const h of COMPETITOR_NOTE_HEADINGS) {
      const sec = extractMarkdownSection(competitorPage.bodyText, h);
      if (sec) {
        addChannelNoteItem(
          `note_${++noteSeq}`,
          sec.heading,
          sec.content,
          COMPETITOR_PAGE_NAME,
          ['notion-import', 'competitors']
        );
      }
    }
  }

  const publishingPage = findPageByName(parsed.pages, PUBLISHING_PAGE_NAME);
  markConsumed(publishingPage);
  if (publishingPage) {
    for (const h of PUBLISHING_NOTE_HEADINGS) {
      const sec = extractMarkdownSection(publishingPage.bodyText, h);
      if (sec) {
        addChannelNoteItem(
          `note_${++noteSeq}`,
          sec.heading,
          sec.content,
          PUBLISHING_PAGE_NAME,
          ['notion-import', 'publishing']
        );
      }
    }
  }

  if (brandPage) {
    for (const h of BRAND_NOTE_HEADINGS) {
      const sec = extractMarkdownSection(brandPage.bodyText, h);
      if (sec) {
        addChannelNoteItem(
          `note_${++noteSeq}`,
          sec.heading,
          sec.content,
          BRAND_PAGE_NAME,
          ['notion-import', 'brand']
        );
      }
    }
  }

  if (unlinkedResearchLines.length > 0) {
    addChannelNoteItem(
      `note_${++noteSeq}`,
      'Research (unlinked)',
      unlinkedResearchLines.join('\n\n'),
      '03 — Research Library',
      ['notion-import', 'research', 'unlinked']
    );
  }

  for (const [vidKey, ov] of overflowResearchByVideo.entries()) {
    addChannelNoteItem(
      `note_ov_${vidKey}`,
      `Research (overflow) — ${ov.videoTitle}`,
      ov.lines.join('\n\n'),
      '03 — Research Library',
      ['notion-import', 'research', 'overflow']
    );
  }

  if (competitorsWithoutUrlLines.length > 0) {
    addChannelNoteItem(
      `note_${++noteSeq}`,
      'Competitors without URL',
      competitorsWithoutUrlLines.join('\n\n'),
      COMPETITOR_PAGE_NAME,
      ['notion-import', 'competitors']
    );
  }

  // --------------------------------------------------------------------------
  // 10. NOT IMPORTED & "OTHER PAGES" CHECKLIST
  // --------------------------------------------------------------------------
  const otherPages: OtherPageOption[] = [];
  for (const page of parsed.pages) {
    if (consumedPageIds.has(page.id)) continue;

    const norm = normalizeText(`${page.title} ${page.folderPath.join(' ')}`);
    if (/checklist|qa check|editing check|production check/.test(norm)) {
      addNotImported(
        'Production / editing / QA checklists',
        'Template checklist page excluded by default.',
        page.title
      );
      continue;
    }
    if (/analytics method|measurement framework|metrics method/.test(norm)) {
      addNotImported(
        'Analytics method text',
        'Reference analytics documentation excluded by default.',
        page.title
      );
      continue;
    }

    const ticked = extraNotePageIdSet.has(page.id);
    otherPages.push({
      pageId: page.id,
      title: page.title,
      rawPath: page.rawPath,
      folderPath: page.folderPath,
      bodyLength: page.bodyText.length,
      previewText: page.previewText,
      selectedByDefault: ticked,
    });

    if (ticked) {
      addChannelNoteItem(
        `note_other_${page.id}`,
        page.title,
        page.bodyText,
        'Other Notion page',
        ['notion-import', 'extra']
      );
    }
  }

  const notImported: NotImportedEntry[] = Array.from(notImportedBuckets.entries()).map(
    ([category, val], idx) => ({
      id: `ni_${idx + 1}`,
      category,
      count: val.count,
      reason: val.reason,
      samples: val.samples,
    })
  );

  // Build final counts & plain rule-based summary
  const ideasCount = workingVideos.filter((v) => !v.isDerivativeShort).length;
  const scriptsCount = rawScriptItems.length;
  const competitorsCount = items.filter((i) => i.destination === 'competitors').length;
  const notesCount = items.filter((i) => i.destination === 'channel_notes').length;
  const notImportedTotal = notImported.reduce((s, e) => s + e.count, 0);
  const blockingErrors = items.filter((i) => i.blockingError).length;

  const summaryParts = [
    `Found ${topicDb ? topicDb.rows.length : 0} topic rows (${ideasCount} videos to import${rejectedTopicCount ? `, ${rejectedTopicCount} rejected skipped` : ''}${nonYouTubeCount ? `, ${nonYouTubeCount} non-YouTube excluded` : ''})`,
    `${derivativeShortCount} derivative YouTube Short${derivativeShortCount === 1 ? '' : 's'}`,
    `${scriptsCount} script${scriptsCount === 1 ? '' : 's'}`,
    `${researchRowsFound} research row${researchRowsFound === 1 ? '' : 's'} (${researchRowsLinked} linked, ${researchLinkCount} link${researchLinkCount === 1 ? '' : 's'})`,
    `${competitorsCount} competitor${competitorsCount === 1 ? '' : 's'}`,
    `${notesCount} note${notesCount === 1 ? '' : 's'}`,
    `${channelFieldPlans.length} channel setting update${channelFieldPlans.length === 1 ? '' : 's'}`,
  ];
  if (excludedInstagramCount > 0 || excludedCancelledCount > 0) {
    const pubSkipped: string[] = [];
    if (excludedInstagramCount) pubSkipped.push(`${excludedInstagramCount} Instagram`);
    if (excludedCancelledCount) pubSkipped.push(`${excludedCancelledCount} cancelled`);
    summaryParts.push(`${pubSkipped.join(' and ')} publishing rows skipped`);
  }

  return {
    templateVersion: NOTION_TEMPLATE_VERSION,
    templateDetected: true,
    foundDatabaseCount: foundCount,
    detectedDatabases: detected,
    unrecognizedCsvs,
    plannedDateMode,
    planWindow: { start: planWindowStart, end: planWindowEnd },
    stageMapping,
    channelLanguageDecision,
    researchSummary: {
      rowsFound: researchRowsFound,
      rowsLinked: researchRowsLinked,
      totalLinks: researchLinkCount,
    },
    videoLinkOptions: {
      planned: workingVideos.map((v) => ({ key: v.key, title: v.title })),
      existing: options.existingVideos.map((v) => ({ id: v.id, title: v.title })),
    },
    summaryText: `${summaryParts.join(', ')}.`,
    counts: {
      ideas: ideasCount,
      derivativeShorts: derivativeShortCount,
      scripts: scriptsCount,
      researchRowsFound,
      researchRowsLinked,
      researchLinks: researchLinkCount,
      competitors: competitorsCount,
      notes: notesCount,
      channelFields: channelFieldPlans.length,
      notImported: notImportedTotal,
      warnings: warnings.length,
      blockingErrors,
    },
    items,
    channelFieldPlans,
    duplicateScriptGroups,
    otherPages,
    notImported,
    columnsNotMapped,
    warnings,
    analyzedAt: new Date().toISOString(),
  };
}

/**
 * Strips long text bodies for safe inspection JSON download.
 */
export function buildPlanSummaryJson(
  plan: ImportPlan,
  selectedIds: Set<string>,
  actionOverrides: Record<string, ImportAction>
): Record<string, unknown> {
  return {
    templateVersion: plan.templateVersion,
    analyzedAt: plan.analyzedAt,
    plannedDateMode: plan.plannedDateMode,
    planWindow: plan.planWindow,
    channelLanguageDecision: plan.channelLanguageDecision,
    researchSummary: plan.researchSummary,
    summaryText: plan.summaryText,
    counts: plan.counts,
    detectedDatabases: plan.detectedDatabases.map((db) => ({
      key: db.key,
      expectedName: db.expectedName,
      found: db.found,
      matchedBy: db.matchedBy,
      preferredFileName: db.preferredFileName,
      usedAllCsv: db.usedAllCsv,
      rowCount: db.rowCount,
      isEmpty: db.isEmpty,
      duplicateLinkedViewsIgnored: db.duplicateLinkedViewsIgnored,
    })),
    unrecognizedCsvs: plan.unrecognizedCsvs,
    columnsNotMapped: plan.columnsNotMapped,
    notImported: plan.notImported,
    warnings: plan.warnings,
    items: plan.items.map((item) => ({
      id: item.id,
      title: item.title,
      sourceName: item.sourceName,
      sourceDatabase: item.sourceDatabase,
      destination: item.destination,
      selected: selectedIds.has(item.id),
      action: actionOverrides[item.id] || item.action,
      blockingError: item.blockingError,
      mappedShortFields: item.mappedShortFields,
      warnings: item.warnings,
      ...(item.duplicateMatch ? { duplicateMatch: item.duplicateMatch } : {}),
      ...(item.videoData
        ? {
            plannedDate: item.videoData.publishAt ? item.videoData.publishAt.slice(0, 10) : null,
            dateSource: item.videoData.dateSource || 'None',
            batchTag: item.videoData.batchTag || null,
            productionMerged: item.videoData.productionMerged || null,
          }
        : {}),
      ...(item.scriptData
        ? {
            linkedVideo: {
              kind: item.scriptData.linkedVideoKind,
              id:
                item.scriptData.linkedVideoKind === 'plan'
                  ? item.scriptData.videoKey
                  : item.scriptData.linkedVideoKind === 'existing'
                  ? item.scriptData.existingVideoId
                  : null,
              title: item.scriptData.videoTitle,
              overridden: Boolean(item.scriptData.linkedVideoOverridden),
            },
          }
        : {}),
    })),
  };
}
