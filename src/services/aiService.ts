import { z } from 'zod';
import { auth } from '@/src/lib/firebase';
import type { Channel, ChannelBibleDetails } from '@/src/types/models';

export type AiTask =
  | 'scriptDraft'
  | 'improveText'
  | 'titles'
  | 'hooks'
  | 'thumbnailTextIdeas'
  | 'ideaGeneration'
  | 'outlierExplanation'
  | 'weeklyReview'
  | 'scriptAnalyze'
  | 'scriptToShorts'
  | 'postMortemCoach'
  | 'ideaExtract'
  | 'connectionTest';

export interface ExtractedIdeaItem {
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
  scriptBody?: string;
}

export interface GeneratedIdea {
  title: string;
  hook: string;
  score: number;
  reason: string;
}

export interface ScriptAnalysisResult {
  overallScore: number;
  hookScore: number;
  pacingScore: number;
  hookVerdict: string;
  rewrittenHook: string;
  strengths: string[];
  dropOffRisks: Array<{
    section: string;
    reason: string;
    fix: string;
  }>;
}

export interface ShortClipIdea {
  title: string;
  hookLine: string;
  estimatedDurationSec: number;
  sourceExcerpt: string;
  whyItWorks: string;
  cta: string;
}

export interface PostMortemResult {
  verdict: string;
  summary: string;
  ctrDiagnosis: string;
  retentionDiagnosis: string;
  whatWorked: string[];
  whatToImprove: string[];
  nextVideoActions: string[];
  experimentIdea: {
    hypothesis: string;
    change: string;
    metric: string;
  };
}

export interface AiMessage {
  role: 'user' | 'assistant' | 'model' | 'system' | 'tool';
  content: string;
  name?: string;
  callId?: string;
}

export interface AiToolDefinition {
  type?: 'function';
  name: string;
  description?: string;
  parameters?: Record<string, unknown>;
}

export interface AiToolCall {
  id?: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface AiUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  provider?: 'gemini' | 'groq';
  model?: string;
}

export interface AiEndpointResponse {
  text?: string;
  json?: unknown;
  toolCalls?: AiToolCall[];
  usage?: AiUsage;
}

export function formatChannelBible(
  channel: Pick<Channel, 'bible' | 'bibleDetails'>
): string {
  const details: ChannelBibleDetails | undefined = channel.bibleDetails;
  if (details) {
    const lines = [
      details.tone?.trim() ? `Tone: ${details.tone.trim()}` : '',
      details.targetAudience?.trim() ? `Target audience: ${details.targetAudience.trim()}` : '',
      details.language?.trim() ? `Language preference: ${details.language.trim()}` : '',
      details.scriptStructure?.trim() ? `Script structure: ${details.scriptStructure.trim()}` : '',
      details.bannedTopics?.trim() ? `Banned topics / rules: ${details.bannedTopics.trim()}` : '',
      details.titleStyle?.trim() ? `Title style: ${details.titleStyle.trim()}` : '',
      details.thumbnailStyle?.trim() ? `Thumbnail style: ${details.thumbnailStyle.trim()}` : '',
      details.ctaTemplate?.trim() ? `CTA template: ${details.ctaTemplate.trim()}` : '',
      details.extraNotes?.trim() ? `Extra notes:\n${details.extraNotes.trim()}` : '',
    ].filter(Boolean);
    if (lines.length > 0) {
      return lines.join('\n\n').slice(0, 15000);
    }
  }
  return (channel.bible || '').trim().slice(0, 15000);
}

export interface AiContext {
  channel: Pick<Channel, 'name' | 'niche' | 'language' | 'bible' | 'bibleDetails'> & {
    description?: string;
    pillars?: string[];
  };
  title?: string;
  hook?: string;
  summary?: string;
  angle?: string;
  cta?: string;
  keywords?: string[];
  targetLength?: number;
  researchLinks?: string[];
  notes?: string;
  currentScript?: string;
  selection?: string;
  instruction?: string;
  competitorTitle?: string;
  views?: number;
  medianViews?: number;
  age?: string;
  outlierScore?: number;
  weeklySummary?: string;
  model?: string;
  signal?: AbortSignal;
}

const StringListSchema = z.object({
  items: z.array(z.string().min(1)).min(1),
});

const IdeaListSchema = z.object({
  items: z.array(
    z.object({
      title: z.string().min(1),
      hook: z.string(),
      score: z.number().min(1).max(5),
      reason: z.string(),
    })
  ),
});

const ScriptAnalysisSchema = z.object({
  overallScore: z.number().min(1).max(10),
  hookScore: z.number().min(1).max(10),
  pacingScore: z.number().min(1).max(10),
  hookVerdict: z.string().min(1),
  rewrittenHook: z.string(),
  strengths: z.array(z.string()),
  dropOffRisks: z.array(
    z.object({
      section: z.string(),
      reason: z.string(),
      fix: z.string(),
    })
  ),
});

const ShortClipListSchema = z.object({
  items: z.array(
    z.object({
      title: z.string().min(1),
      hookLine: z.string(),
      estimatedDurationSec: z.number().min(5).max(180),
      sourceExcerpt: z.string(),
      whyItWorks: z.string(),
      cta: z.string(),
    })
  ),
});

const PostMortemSchema = z.object({
  verdict: z.string().min(1),
  summary: z.string().min(1),
  ctrDiagnosis: z.string(),
  retentionDiagnosis: z.string(),
  whatWorked: z.array(z.string()),
  whatToImprove: z.array(z.string()),
  nextVideoActions: z.array(z.string()),
  experimentIdea: z.object({
    hypothesis: z.string(),
    change: z.string(),
    metric: z.string(),
  }),
});

const ExtractedIdeaListSchema = z.object({
  items: z.array(
    z.object({
      title: z.string().min(1),
      hook: z.string().optional(),
      summary: z.string().optional(),
      angle: z.string().optional(),
      cta: z.string().optional(),
      pillar: z.string().optional(),
      format: z.enum(['long', 'short']).optional(),
      targetLength: z.number().min(0).max(1440).optional(),
      keywords: z.array(z.string()).optional(),
      notes: z.string().optional(),
      scriptBody: z.string().optional(),
    })
  ),
});

const MODEL_STORAGE_KEY = 'cs_ai_model';
const DEFAULT_MODEL_ID = '';
const LEGACY_MODEL_IDS = new Set(['gemini-helium']);

export function getPreferredAiModel(): string {
  try {
    const stored = localStorage.getItem(MODEL_STORAGE_KEY);
    if (!stored || LEGACY_MODEL_IDS.has(stored)) {
      if (stored) {
        localStorage.setItem(MODEL_STORAGE_KEY, DEFAULT_MODEL_ID);
      }
      return DEFAULT_MODEL_ID;
    }
    return stored;
  } catch {
    return DEFAULT_MODEL_ID;
  }
}

export function setPreferredAiModel(model: string): void {
  try {
    localStorage.setItem(MODEL_STORAGE_KEY, LEGACY_MODEL_IDS.has(model) ? DEFAULT_MODEL_ID : model);
  } catch {
    // ignore storage errors
  }
}

export interface AiResultMap {
  scriptDraft: string;
  improveText: string;
  titles: string[];
  hooks: string[];
  thumbnailTextIdeas: string[];
  ideaGeneration: GeneratedIdea[];
  outlierExplanation: string;
  weeklyReview: string;
  scriptAnalyze: ScriptAnalysisResult;
  scriptToShorts: ShortClipIdea[];
  postMortemCoach: PostMortemResult;
  ideaExtract: ExtractedIdeaItem[];
  connectionTest: string;
}

function buildSystemInstruction(channel: AiContext['channel']): string {
  const details = channel.bibleDetails;
  const structuredSections = details
    ? [
        details.tone?.trim() ? `Tone: ${details.tone.trim()}` : '',
        details.targetAudience?.trim() ? `Target audience: ${details.targetAudience.trim()}` : '',
        details.scriptStructure?.trim() ? `Script structure: ${details.scriptStructure.trim()}` : '',
        details.bannedTopics?.trim() ? `Banned topics / avoid: ${details.bannedTopics.trim()}` : '',
        details.titleStyle?.trim() ? `Title style: ${details.titleStyle.trim()}` : '',
        details.thumbnailStyle?.trim() ? `Thumbnail style: ${details.thumbnailStyle.trim()}` : '',
        details.ctaTemplate?.trim() ? `CTA template: ${details.ctaTemplate.trim()}` : '',
        details.extraNotes?.trim() ? `Extra notes:\n${details.extraNotes.trim()}` : '',
      ].filter(Boolean)
    : [];

  const formattedBible = formatChannelBible(channel);
  const bibleBlock =
    structuredSections.length > 0
      ? `Channel Bible:\n${structuredSections.join('\n')}`
      : formattedBible
      ? `Channel Bible (tone, script rules, banned topics, title style):\n${formattedBible}`
      : 'Channel Bible: Maintain clear pacing, high retention hooks, grounded facts, and zero filler.';

  const effectiveLanguage = details?.language?.trim() || channel.language || 'English';
  const channelDesc = channel.description?.trim();
  const pillarsList = Array.isArray(channel.pillars) ? channel.pillars.filter(Boolean).slice(0, 12) : [];

  return [
    `You are a senior YouTube scriptwriter and packaging strategist working exclusively for the channel "${channel.name}".`,
    `Niche: ${channel.niche || 'General creator content'}.`,
    channelDesc ? `Channel positioning: ${channelDesc.slice(0, 800)}` : '',
    pillarsList.length > 0 ? `Content pillars: ${pillarsList.join(', ')}` : '',
    `Language: ${effectiveLanguage}. Always write your output in this language.`,
    bibleBlock,
    'Never invent fake analytics or pretend to be an AI chatbot. Return only the requested deliverable.',
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 22000);
}

function buildTaskPrompt(task: AiTask, ctx: AiContext): string {
  const title = (ctx.title || '').slice(0, 300);
  const hook = (ctx.hook || '').slice(0, 1500);
  const notes = (ctx.notes || '').slice(0, 6000);
  const currentScript = (ctx.currentScript || '').slice(0, 4000);
  const selection = (ctx.selection || '').slice(0, 4000);
  const instruction = (ctx.instruction || '').slice(0, 1500);
  const videoTitle = (ctx.competitorTitle || '').slice(0, 300);
  const views = typeof ctx.views === 'number' ? ctx.views : 0;
  const medianViews = typeof ctx.medianViews === 'number' ? ctx.medianViews : 0;
  const age = (ctx.age || '').slice(0, 100);
  const outlierScore = typeof ctx.outlierScore === 'number' ? ctx.outlierScore : 0;
  const weeklySummary = (ctx.weeklySummary || '').slice(0, 8000);

  const summary = (ctx.summary || '').slice(0, 1500);
  const angle = (ctx.angle || '').slice(0, 500);
  const cta = (ctx.cta || '').slice(0, 400);
  const keywords = Array.isArray(ctx.keywords) ? ctx.keywords.filter(Boolean).slice(0, 25).join(', ') : '';
  const targetLength = typeof ctx.targetLength === 'number' && ctx.targetLength > 0 ? `${ctx.targetLength} min` : '';
  const researchLinks = Array.isArray(ctx.researchLinks)
    ? ctx.researchLinks.filter(Boolean).slice(0, 15).join('\n- ')
    : '';

  switch (task) {
    case 'scriptDraft':
      return [
        'Write a complete, retention-focused YouTube video script in clean Markdown.',
        `Title: ${title}`,
        hook ? `Opening hook idea: ${hook}` : '',
        summary ? `Concept summary: ${summary}` : '',
        angle ? `Unique angle: ${angle}` : '',
        targetLength ? `Target length: ${targetLength}` : '',
        keywords ? `Target keywords: ${keywords}` : '',
        cta ? `Planned CTA: ${cta}` : '',
        notes ? `Research / production notes:\n${notes}` : '',
        researchLinks ? `Reference sources:\n- ${researchLinks}` : '',
        instruction ? `Extra guidance: ${instruction}` : '',
        'Include: # Title, ## Cold Open (0:00-0:30), ## Setup & Stakes, structured body sections with [B-ROLL] or [GRAPHIC] cues, and ## Payoff & Outro.',
      ]
        .filter(Boolean)
        .join('\n\n');

    case 'improveText':
      return [
        'Improve the following selected script excerpt for spoken rhythm, clarity, and retention. Preserve the factual meaning and channel voice. Return ONLY the revised excerpt in Markdown.',
        title ? `Video title: ${title}` : '',
        instruction
          ? `Focus: ${instruction}`
          : 'Focus: tighter phrasing, stronger curiosity gap, natural spoken cadence.',
        `Selected text:\n${selection || currentScript.slice(0, 2000)}`,
      ]
        .filter(Boolean)
        .join('\n\n');

    case 'titles':
      return [
        'Generate exactly 10 compelling YouTube title options for this video. Keep most titles under 60 characters so they do not truncate on mobile. Avoid clickbait clichés or banned patterns from the channel bible.',
        `Working title: ${title}`,
        hook ? `Hook: ${hook}` : '',
        summary ? `Summary: ${summary}` : '',
        angle ? `Angle: ${angle}` : '',
        notes ? `Notes: ${notes.slice(0, 1200)}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

    case 'hooks':
      return [
        'Generate exactly 5 distinct 15-to-30-second opening hooks for this YouTube video (mix bold claim, visual tension, contradiction, story open, and fast proof).',
        `Title: ${title}`,
        summary ? `Summary: ${summary}` : '',
        angle ? `Angle: ${angle}` : '',
        notes ? `Notes: ${notes.slice(0, 1200)}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

    case 'thumbnailTextIdeas':
      return [
        'Generate exactly 10 punchy YouTube thumbnail text overlay concepts (2 to 4 words each, high contrast, complementary to the title without repeating it).',
        `Title: ${title}`,
        hook ? `Hook: ${hook}` : '',
        angle ? `Angle: ${angle}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

    case 'ideaGeneration':
      return [
        'Generate exactly 10 fresh video ideas aligned with the channel bible and niche. Score each 1 to 5 for potential reach and explain why briefly.',
        instruction ? `Direction / topic area: ${instruction}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

    case 'ideaExtract':
      return [
        'Extract structured YouTube video ideas from the pasted text below. CRITICAL RULE: Only extract information that is actually present in the text. Omit optional fields if they are not explicitly mentioned or clearly implied — NEVER fabricate missing hooks, pillars, keywords, durations, or scripts. If the text is a single script draft, return 1 item with scriptBody populated.',
        instruction ? `Format hint: ${instruction}` : '',
        `Pasted content:\n${notes.slice(0, 14000)}`,
      ]
        .filter(Boolean)
        .join('\n\n');

    case 'outlierExplanation':
      return [
        'Analyze why this competitor video outperformed its channel\'s median views. Cover: (1) core topic appeal, (2) title/packaging pattern, (3) likely format/pacing, and (4) one angle our channel could adapt without copying.',
        `Competitor video title: ${videoTitle}`,
        `Views: ${views.toLocaleString()} (${outlierScore.toFixed(1)}x channel median${medianViews > 0 ? ` of ${Math.round(medianViews).toLocaleString()} views` : ''})`,
        age ? `Age / published: ${age}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

    case 'weeklyReview':
      return [
        'Write a concise, actionable weekly studio review covering pacing, bottlenecks, and top 3 priorities for next week.',
        weeklySummary,
      ].join('\n\n');

    case 'scriptAnalyze':
      return [
        'Audit this YouTube script as a ruthless retention editor. Score overall (1-10), opening hook (1-10), and pacing (1-10). Identify exact drop-off risks with concrete fixes, list genuine strengths, and write one stronger rewritten 15-30s opening hook.',
        `Video title: ${title}`,
        hook ? `Current brief hook: ${hook}` : '',
        `Script:\n${(ctx.currentScript || '').slice(0, 14000)}`,
      ]
        .filter(Boolean)
        .join('\n\n');

    case 'scriptToShorts':
      return [
        'Find 3 to 5 high-retention standalone YouTube Shorts / Reels / TikTok clip concepts hidden inside this script. Each clip must work without context from the full video (15 to 60 seconds). Quote or closely paraphrase the exact source excerpt from the script.',
        `Full video title: ${title}`,
        `Script:\n${(ctx.currentScript || '').slice(0, 14000)}`,
      ]
        .filter(Boolean)
        .join('\n\n');

    case 'postMortemCoach':
      return [
        'You are a YouTube analytics coach doing a post-publish post-mortem. Rely ONLY on the metrics and notes actually provided below — NEVER invent or assume missing metrics are 0. If Impressions or CTR are missing, explicitly note that in ctrDiagnosis. Give a sharp verdict, summary, retention diagnosis, what worked, what to improve, 3 concrete next-video actions, and one testable experiment idea.',
        `Video title: ${title}`,
        hook ? `Opening hook: ${hook}` : '',
        notes ? `Metrics & review snapshots:\n${(ctx.notes || '').slice(0, 12000)}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

    case 'connectionTest':
      return 'Reply with a single short sentence confirming the AI connection is working.';
  }
}

function getResponseSchema(task: AiTask): Record<string, unknown> | undefined {
  if (task === 'titles' || task === 'hooks' || task === 'thumbnailTextIdeas') {
    return {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: { type: 'string' },
        },
      },
      required: ['items'],
    };
  }
  if (task === 'ideaGeneration') {
    return {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              hook: { type: 'string' },
              score: { type: 'number' },
              reason: { type: 'string' },
            },
            required: ['title', 'hook', 'score', 'reason'],
          },
        },
      },
      required: ['items'],
    };
  }
  if (task === 'scriptAnalyze') {
    return {
      type: 'object',
      properties: {
        overallScore: { type: 'number' },
        hookScore: { type: 'number' },
        pacingScore: { type: 'number' },
        hookVerdict: { type: 'string' },
        rewrittenHook: { type: 'string' },
        strengths: { type: 'array', items: { type: 'string' } },
        dropOffRisks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              section: { type: 'string' },
              reason: { type: 'string' },
              fix: { type: 'string' },
            },
            required: ['section', 'reason', 'fix'],
          },
        },
      },
      required: [
        'overallScore',
        'hookScore',
        'pacingScore',
        'hookVerdict',
        'rewrittenHook',
        'strengths',
        'dropOffRisks',
      ],
    };
  }
  if (task === 'scriptToShorts') {
    return {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              hookLine: { type: 'string' },
              estimatedDurationSec: { type: 'number' },
              sourceExcerpt: { type: 'string' },
              whyItWorks: { type: 'string' },
              cta: { type: 'string' },
            },
            required: ['title', 'hookLine', 'estimatedDurationSec', 'sourceExcerpt', 'whyItWorks', 'cta'],
          },
        },
      },
      required: ['items'],
    };
  }
  if (task === 'postMortemCoach') {
    return {
      type: 'object',
      properties: {
        verdict: { type: 'string' },
        summary: { type: 'string' },
        ctrDiagnosis: { type: 'string' },
        retentionDiagnosis: { type: 'string' },
        whatWorked: { type: 'array', items: { type: 'string' } },
        whatToImprove: { type: 'array', items: { type: 'string' } },
        nextVideoActions: { type: 'array', items: { type: 'string' } },
        experimentIdea: {
          type: 'object',
          properties: {
            hypothesis: { type: 'string' },
            change: { type: 'string' },
            metric: { type: 'string' },
          },
          required: ['hypothesis', 'change', 'metric'],
        },
      },
      required: [
        'verdict',
        'summary',
        'ctrDiagnosis',
        'retentionDiagnosis',
        'whatWorked',
        'whatToImprove',
        'nextVideoActions',
        'experimentIdea',
      ],
    };
  }
  if (task === 'ideaExtract') {
    return {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              hook: { type: 'string' },
              summary: { type: 'string' },
              angle: { type: 'string' },
              cta: { type: 'string' },
              pillar: { type: 'string' },
              format: { type: 'string', enum: ['long', 'short'] },
              targetLength: { type: 'number' },
              keywords: { type: 'array', items: { type: 'string' } },
              notes: { type: 'string' },
              scriptBody: { type: 'string' },
            },
            required: ['title'],
          },
        },
      },
      required: ['items'],
    };
  }
  return undefined;
}

async function callAiEndpoint(
  body: {
    task: string;
    messages?: AiMessage[];
    system?: string;
    responseSchema?: Record<string, unknown>;
    tools?: AiToolDefinition[];
    model?: string;
  },
  signal?: AbortSignal
): Promise<AiEndpointResponse> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to use AI features.');
  }
  const idToken = await user.getIdToken();
  const maxRetries = 1;

  let response: Response | null = null;
  let lastFetchError: unknown = null;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      response = await fetch('/api/ai', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        signal,
        body: JSON.stringify(body),
      });
      if (
        attempt < maxRetries &&
        (response.status === 502 || response.status === 503 || response.status === 504) &&
        !signal?.aborted
      ) {
        await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
        continue;
      }
      break;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      lastFetchError = err;
      if (attempt < maxRetries && !signal?.aborted) {
        await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
        continue;
      }
      throw lastFetchError;
    }
  }

  if (!response) {
    throw lastFetchError instanceof Error ? lastFetchError : new Error('AI request failed.');
  }

  const payload = (await response.json().catch(() => ({}))) as AiEndpointResponse & {
    error?: string;
    message?: string;
    retryAfterSeconds?: number;
  };

  if (!response.ok) {
    if (response.status === 429 && payload.error === 'rate_limited') {
      const wait =
        typeof payload.retryAfterSeconds === 'number'
          ? ` Try again in ${payload.retryAfterSeconds}s.`
          : ' Please wait a few seconds and retry.';
      throw new Error(payload.message || `Rate limit reached.${wait}`);
    }
    throw new Error(payload.message || payload.error || `AI request failed (${response.status})`);
  }

  return payload;
}

export async function generate<T extends AiTask>(
  task: T,
  ctx: AiContext
): Promise<AiResultMap[T]> {
  const model = ctx.model || getPreferredAiModel();
  const system =
    task === 'connectionTest'
      ? 'You are a connectivity check endpoint. Reply with one short plain-text confirmation sentence (under 15 words). No markdown.'
      : buildSystemInstruction(ctx.channel);
  const prompt = buildTaskPrompt(task, ctx);
  const responseSchema = getResponseSchema(task);

  const payload = await callAiEndpoint(
    {
      task,
      system,
      messages: [{ role: 'user', content: prompt }],
      ...(responseSchema ? { responseSchema } : {}),
      ...(model ? { model } : {}),
    },
    ctx.signal
  );

  if (task === 'titles' || task === 'hooks' || task === 'thumbnailTextIdeas') {
    const parsed = StringListSchema.safeParse(payload.json);
    if (!parsed.success) {
      throw new Error('AI returned an unexpected list format. Please try again.');
    }
    return parsed.data.items as AiResultMap[T];
  }

  if (task === 'ideaGeneration') {
    const parsed = IdeaListSchema.safeParse(payload.json);
    if (!parsed.success) {
      throw new Error('AI returned an unexpected ideas format. Please try again.');
    }
    return parsed.data.items as AiResultMap[T];
  }

  if (task === 'scriptAnalyze') {
    const parsed = ScriptAnalysisSchema.safeParse(payload.json);
    if (!parsed.success) {
      throw new Error('AI returned an unexpected script analysis format. Please try again.');
    }
    return parsed.data as AiResultMap[T];
  }

  if (task === 'scriptToShorts') {
    const parsed = ShortClipListSchema.safeParse(payload.json);
    if (!parsed.success) {
      throw new Error('AI returned an unexpected Shorts list format. Please try again.');
    }
    return parsed.data.items as AiResultMap[T];
  }

  if (task === 'postMortemCoach') {
    const parsed = PostMortemSchema.safeParse(payload.json);
    if (!parsed.success) {
      throw new Error('AI returned an unexpected post-mortem format. Please try again.');
    }
    return parsed.data as AiResultMap[T];
  }

  if (task === 'ideaExtract') {
    const parsed = ExtractedIdeaListSchema.safeParse(payload.json);
    if (!parsed.success) {
      throw new Error('AI returned an unexpected extracted-ideas format. Please try again.');
    }
    return parsed.data.items as AiResultMap[T];
  }

  if (typeof payload.text !== 'string' || !payload.text.trim()) {
    throw new Error('AI returned an empty response. Please try again.');
  }
  return payload.text as AiResultMap[T];
}

export async function checkAiHealth(signal?: AbortSignal): Promise<{ ok: boolean; aiConfigured: boolean }> {
  const response = await fetch('/api/health', { signal });
  if (!response.ok) {
    throw new Error(`Health check failed (${response.status})`);
  }
  const payload = (await response.json().catch(() => ({}))) as {
    ok?: boolean;
    aiConfigured?: boolean;
  };
  return {
    ok: Boolean(payload.ok),
    aiConfigured: Boolean(payload.aiConfigured),
  };
}

export async function testAiConnection(model?: string, signal?: AbortSignal): Promise<string> {
  return generate('connectionTest', {
    channel: {
      name: 'Studio Connection Check',
      niche: 'System check',
      language: 'English',
      bible: '',
    },
    model,
    signal,
  });
}

export const aiService = {
  generate,
  checkAiHealth,
  testAiConnection,
  getPreferredAiModel,
  setPreferredAiModel,
};
