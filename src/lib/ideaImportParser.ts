export type IdeaImportFormat = 'auto' | 'json' | 'single' | 'multiple' | 'script_draft';

export interface ParsedImportedIdea {
  tempId: string;
  selected: boolean;
  title: string;
  hook?: string;
  summary?: string;
  angle?: string;
  cta?: string;
  pillar?: string;
  format?: 'long' | 'short';
  targetLength?: number;
  keywords?: string[];
  notes?: string;
  referenceUrl?: string;
  scriptBody?: string;
}

export function normalizeIdeaTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectIdeaImportFormat(raw: string): Exclude<IdeaImportFormat, 'auto'> {
  const trimmed = raw.trim();
  if (!trimmed) return 'single';

  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      JSON.parse(trimmed);
      return 'json';
    } catch {
      // fall through to text heuristics
    }
  }

  const lower = trimmed.toLowerCase();
  const hasScriptCues =
    trimmed.length > 500 &&
    (/\b(intro|hook|segment|chapter|act\s+1|outro|call to action|voiceover|narrator)\s*:/i.test(trimmed) ||
      lower.includes('[b-roll]') ||
      lower.includes('[visual]'));
  if (hasScriptCues) return 'script_draft';

  const numberedItems = trimmed.match(/^\s*\d+[.)]\s+.+/gm);
  const headingItems = trimmed.match(/^#{1,3}\s+.+/gm);
  const dividerCount = (trimmed.match(/^\s*---+\s*$/gm) || []).length;
  if ((numberedItems && numberedItems.length >= 2) || (headingItems && headingItems.length >= 2) || dividerCount >= 1) {
    return 'multiple';
  }

  return 'single';
}

function makeTempId(idx: number): string {
  return `imp_${Date.now().toString(36)}_${idx}`;
}

function cleanString(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cleaned = value.trim();
  if (!cleaned) return undefined;
  return cleaned.slice(0, maxLen);
}

function cleanKeywords(value: unknown): string[] | undefined {
  if (Array.isArray(value)) {
    const out = value
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean)
      .slice(0, 30);
    return out.length > 0 ? out : undefined;
  }
  if (typeof value === 'string') {
    const out = value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 30);
    return out.length > 0 ? out : undefined;
  }
  return undefined;
}

function cleanFormat(value: unknown): 'long' | 'short' | undefined {
  if (typeof value !== 'string') return undefined;
  const lower = value.trim().toLowerCase();
  if (lower.includes('short') || lower === 'reel') return 'short';
  if (lower.includes('long') || lower === 'video') return 'long';
  return undefined;
}

function cleanNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return Math.min(1440, value);
  }
  if (typeof value === 'string') {
    const num = Number(value.replace(/[^0-9.]/g, ''));
    if (Number.isFinite(num) && num >= 0 && value.trim()) return Math.min(1440, num);
  }
  return undefined;
}

function mapJsonRecord(record: Record<string, unknown>, idx: number): ParsedImportedIdea | null {
  const title =
    cleanString(record.title, 200) ||
    cleanString(record.name, 200) ||
    cleanString(record.idea, 200) ||
    cleanString(record.topic, 200);
  if (!title) return null;

  return {
    tempId: makeTempId(idx),
    selected: true,
    title,
    hook: cleanString(record.hook, 2000),
    summary:
      cleanString(record.summary, 2000) ||
      cleanString(record.brief, 2000) ||
      cleanString(record.description, 2000) ||
      cleanString(record.concept, 2000),
    angle: cleanString(record.angle, 500),
    cta: cleanString(record.cta, 500),
    pillar: cleanString(record.pillar, 60) || cleanString(record.category, 60),
    format: cleanFormat(record.format),
    targetLength: cleanNumber(record.targetLength ?? record.lengthMinutes ?? record.duration),
    keywords: cleanKeywords(record.keywords ?? record.tags),
    notes:
      cleanString(record.notes, 4000) ||
      cleanString(record.researchNotes, 4000) ||
      cleanString(record.research, 4000),
    referenceUrl: cleanString(record.referenceUrl ?? record.url, 500),
    scriptBody:
      cleanString(record.script, 25000) ||
      cleanString(record.scriptBody, 25000) ||
      cleanString(record.scriptDraft, 25000),
  };
}

function extractLabeledFields(block: string): Partial<ParsedImportedIdea> {
  const out: Partial<ParsedImportedIdea> = {};
  const lines = block.split(/\r?\n/);
  const notesLines: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const match = line.match(
      /^(?:\*\*)?(title|hook|summary|concept|brief|description|angle|cta|pillar|category|format|length|target length|keywords|tags|notes|research)(?:\*\*)?\s*:\s*(.+)$/i
    );
    if (!match) {
      notesLines.push(rawLine);
      continue;
    }

    const key = match[1].toLowerCase();
    const val = match[2].replace(/^\*\*|\*\*$/g, '').trim();
    if (!val) continue;

    if (key === 'title' && !out.title) out.title = val.slice(0, 200);
    else if (key === 'hook' && !out.hook) out.hook = val.slice(0, 2000);
    else if (['summary', 'concept', 'brief', 'description'].includes(key) && !out.summary) {
      out.summary = val.slice(0, 2000);
    } else if (key === 'angle' && !out.angle) out.angle = val.slice(0, 500);
    else if (key === 'cta' && !out.cta) out.cta = val.slice(0, 500);
    else if (['pillar', 'category'].includes(key) && !out.pillar) out.pillar = val.slice(0, 60);
    else if (key === 'format' && !out.format) out.format = cleanFormat(val);
    else if (['length', 'target length'].includes(key) && out.targetLength === undefined) {
      out.targetLength = cleanNumber(val);
    } else if (['keywords', 'tags'].includes(key) && !out.keywords) {
      out.keywords = cleanKeywords(val);
    } else if (['notes', 'research'].includes(key)) {
      notesLines.push(val);
    }
  }

  const remaining = notesLines.join('\n').trim();
  if (remaining) out.notes = remaining.slice(0, 4000);
  return out;
}

export function parseIdeaImportLocally(
  raw: string,
  requestedFormat: IdeaImportFormat = 'auto'
): { detectedFormat: Exclude<IdeaImportFormat, 'auto'>; items: ParsedImportedIdea[]; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { detectedFormat: 'single', items: [], error: 'Paste text or JSON before parsing.' };
  }

  const effectiveFormat =
    requestedFormat === 'auto' ? detectIdeaImportFormat(trimmed) : requestedFormat;

  if (effectiveFormat === 'json') {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { ideas?: unknown }).ideas)
        ? (parsed as { ideas: unknown[] }).ideas
        : [parsed];
      const items = list
        .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
        .map((entry, idx) => mapJsonRecord(entry, idx))
        .filter((entry): entry is ParsedImportedIdea => Boolean(entry));
      if (items.length === 0) {
        return {
          detectedFormat: 'json',
          items: [],
          error: 'JSON parsed, but no items with a "title" field were found.',
        };
      }
      return { detectedFormat: 'json', items };
    } catch {
      return {
        detectedFormat: 'json',
        items: [],
        error: 'Invalid JSON syntax. Check brackets, quotes, and trailing commas.',
      };
    }
  }

  if (effectiveFormat === 'script_draft') {
    const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const firstHeading = lines[0]?.replace(/^#{1,3}\s+/, '').replace(/^(title|script)\s*:\s*/i, '').trim() || 'Imported script draft';
    return {
      detectedFormat: 'script_draft',
      items: [
        {
          tempId: makeTempId(0),
          selected: true,
          title: firstHeading.slice(0, 200),
          scriptBody: trimmed.slice(0, 25000),
        },
      ],
    };
  }

  if (effectiveFormat === 'multiple') {
    let chunks: string[] = [];
    if (/^\s*---+\s*$/m.test(trimmed)) {
      chunks = trimmed.split(/^\s*---+\s*$/m);
    } else if ((trimmed.match(/^#{1,3}\s+/gm) || []).length >= 2) {
      chunks = trimmed.split(/(?=^#{1,3}\s+)/m);
    } else {
      chunks = trimmed.split(/(?=^\s*\d+[.)]\s+)/m);
    }

    const items: ParsedImportedIdea[] = [];
    chunks.forEach((chunk, idx) => {
      const cleanedChunk = chunk.trim();
      if (!cleanedChunk) return;
      const lines = cleanedChunk.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const firstLine = (lines[0] || '')
        .replace(/^#{1,3}\s+/, '')
        .replace(/^\d+[.)]\s+/, '')
        .replace(/^\*\*|\*\*$/g, '')
        .trim();
      const bodyText = lines.slice(1).join('\n').trim();
      const labeled = extractLabeledFields(bodyText ? `${lines[0]}\n${bodyText}` : cleanedChunk);
      const title = (labeled.title || firstLine).replace(/^title\s*:\s*/i, '').trim();
      if (!title) return;
      items.push({
        tempId: makeTempId(idx),
        selected: true,
        title: title.slice(0, 200),
        hook: labeled.hook,
        summary: labeled.summary,
        angle: labeled.angle,
        cta: labeled.cta,
        pillar: labeled.pillar,
        format: labeled.format,
        targetLength: labeled.targetLength,
        keywords: labeled.keywords,
        notes: labeled.notes && labeled.notes !== firstLine ? labeled.notes : undefined,
      });
    });

    if (items.length === 0) {
      return {
        detectedFormat: 'multiple',
        items: [],
        error: 'Could not split this text into multiple ideas. Try numbering each idea or separating with ---.',
      };
    }
    return { detectedFormat: 'multiple', items };
  }

  // Single idea
  const labeled = extractLabeledFields(trimmed);
  const firstNonEmpty = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean)
    ?.replace(/^#{1,3}\s+/, '')
    .replace(/^\*\*|\*\*$/g, '');
  const title = (labeled.title || firstNonEmpty || '').slice(0, 200);
  if (!title) {
    return { detectedFormat: 'single', items: [], error: 'Could not detect a title from the pasted text.' };
  }
  const cleanNotes =
    labeled.notes && labeled.notes.trim() !== title.trim() ? labeled.notes : undefined;

  return {
    detectedFormat: 'single',
    items: [
      {
        tempId: makeTempId(0),
        selected: true,
        title,
        hook: labeled.hook,
        summary: labeled.summary,
        angle: labeled.angle,
        cta: labeled.cta,
        pillar: labeled.pillar,
        format: labeled.format,
        targetLength: labeled.targetLength,
        keywords: labeled.keywords,
        notes: cleanNotes,
      },
    ],
  };
}

export function findDuplicateVideoTitles(
  candidateTitle: string,
  existingVideos: { id: string; title: string; stage: string }[]
): { id: string; title: string; stage: string } | null {
  const norm = normalizeIdeaTitle(candidateTitle);
  if (!norm) return null;
  return (
    existingVideos.find((v) => {
      const existingNorm = normalizeIdeaTitle(v.title);
      return existingNorm === norm;
    }) || null
  );
}
