import { z } from 'zod';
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
  | 'connectionTest';

export interface GeneratedIdea {
  title: string;
  hook: string;
  score: number;
  reason: string;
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
  channel: Pick<Channel, 'name' | 'niche' | 'language' | 'bible' | 'bibleDetails'>;
  title?: string;
  hook?: string;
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

const MODEL_STORAGE_KEY = 'cs_ai_model';

export function getPreferredAiModel(): string {
  try {
    return localStorage.getItem(MODEL_STORAGE_KEY) || 'gemini-helium';
  } catch {
    return 'gemini-helium';
  }
}

export function setPreferredAiModel(model: string): void {
  try {
    localStorage.setItem(MODEL_STORAGE_KEY, model);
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
  connectionTest: string;
}

export async function generate<T extends AiTask>(
  task: T,
  ctx: AiContext
): Promise<AiResultMap[T]> {
  const model = ctx.model || getPreferredAiModel();
  const response = await fetch('/api/ai/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: ctx.signal,
    body: JSON.stringify({
      task,
      model,
      channel: {
        name: ctx.channel.name,
        niche: ctx.channel.niche,
        language: ctx.channel.bibleDetails?.language?.trim() || ctx.channel.language,
        bible: formatChannelBible(ctx.channel),
        bibleDetails: ctx.channel.bibleDetails || undefined,
      },
      context: {
        title: ctx.title,
        hook: ctx.hook,
        notes: ctx.notes,
        currentScript: ctx.currentScript,
        selection: ctx.selection,
        instruction: ctx.instruction,
        competitorTitle: ctx.competitorTitle,
        views: ctx.views,
        medianViews: ctx.medianViews,
        age: ctx.age,
        outlierScore: ctx.outlierScore,
        weeklySummary: ctx.weeklySummary,
      },
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
    text?: string;
    data?: unknown;
  };

  if (!response.ok) {
    throw new Error(payload.error || `AI request failed (${response.status})`);
  }

  if (task === 'titles' || task === 'hooks' || task === 'thumbnailTextIdeas') {
    const parsed = StringListSchema.safeParse(payload.data);
    if (!parsed.success) {
      throw new Error('AI returned an unexpected list format. Please try again.');
    }
    return parsed.data.items as AiResultMap[T];
  }

  if (task === 'ideaGeneration') {
    const parsed = IdeaListSchema.safeParse(payload.data);
    if (!parsed.success) {
      throw new Error('AI returned an unexpected ideas format. Please try again.');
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
