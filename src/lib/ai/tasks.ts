export const AI_TASKS = [
  'scriptDraft',
  'improveText',
  'titles',
  'hooks',
  'thumbnailTextIdeas',
  'ideaGeneration',
  'outlierExplanation',
  'weeklyReview',
  'scriptAnalyze',
  'scriptToShorts',
  'postMortemCoach',
  'ideaExtract',
  'connectionTest',
] as const;

export type AiTask = (typeof AI_TASKS)[number];

export interface AiTaskContext {
  channelName?: string;
  channelNiche?: string;
  channelLanguage?: string;
  channelPillars?: string[];
  channelBible?: string;
  workingTitle?: string;
  title?: string;
  description?: string;
  scriptBody?: string;
  userPrompt?: string;
  competitorName?: string;
  competitorVideoTitle?: string;
  competitorViews?: number;
  competitorMedianViews?: number;
  competitorOutlierScore?: number;
}

export function formatChannelBible(ctx: AiTaskContext): string {
  const parts: string[] = [];
  if (ctx.channelName) parts.push(`Channel: ${ctx.channelName}`);
  if (ctx.channelNiche) parts.push(`Niche: ${ctx.channelNiche}`);
  if (ctx.channelLanguage) parts.push(`Language: ${ctx.channelLanguage}`);
  if (ctx.channelPillars?.length) parts.push(`Pillars: ${ctx.channelPillars.join(', ')}`);
  if (ctx.channelBible) parts.push(`Channel Bible:\n${ctx.channelBible}`);
  return parts.join('\n');
}

export function buildServerPrompt(task: AiTask, ctx: AiTaskContext): {
  system: string;
  prompt: string;
  responseSchema?: Record<string, unknown>;
} {
  const bible = formatChannelBible(ctx);
  const system = [
    'You are a focused YouTube production assistant for Creator Studio.',
    'Follow the channel voice and constraints. Be concise, practical, and never fabricate analytics.',
    bible ? `\nChannel Context:\n${bible}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  switch (task) {
    case 'connectionTest':
      return {
        system,
        prompt: 'Reply with a single short sentence confirming Gemini AI is connected.',
      };

    case 'scriptDraft':
      return {
        system,
        prompt: [
          `Draft a structured YouTube script in Markdown.`,
          ctx.workingTitle ? `Working Title: ${ctx.workingTitle}` : '',
          ctx.title ? `Main YouTube Title: ${ctx.title}` : '',
          ctx.description ? `Description: ${ctx.description}` : '',
          ctx.userPrompt ? `Creator instructions: ${ctx.userPrompt}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
      };

    case 'improveText':
      return {
        system,
        prompt: [
          `Improve the clarity, hook, pacing, and flow of this script while preserving the creator's voice. Return Markdown only.`,
          ctx.userPrompt ? `Focus: ${ctx.userPrompt}` : '',
          `\nScript:\n${ctx.scriptBody || ''}`,
        ]
          .filter(Boolean)
          .join('\n'),
      };

    case 'titles':
      return {
        system,
        prompt: `Generate 6 compelling YouTube title options for:\nWorking Title: ${ctx.workingTitle || ''}\nCurrent Title: ${ctx.title || ''}\nDescription: ${ctx.description || ''}`,
        responseSchema: {
          type: 'object',
          required: ['titles'],
          properties: {
            titles: { type: 'array', items: { type: 'string' } },
          },
        },
      };

    case 'hooks':
      return {
        system,
        prompt: `Generate 4 strong 30-second opening hooks for: ${ctx.title || ctx.workingTitle || ''}`,
        responseSchema: {
          type: 'object',
          required: ['hooks'],
          properties: {
            hooks: { type: 'array', items: { type: 'string' } },
          },
        },
      };

    case 'thumbnailTextIdeas':
      return {
        system,
        prompt: `Suggest 5 short (2-4 word) high-contrast thumbnail text overlays for: ${ctx.title || ctx.workingTitle || ''}`,
        responseSchema: {
          type: 'object',
          required: ['overlays'],
          properties: {
            overlays: { type: 'array', items: { type: 'string' } },
          },
        },
      };

    case 'ideaGeneration':
      return {
        system,
        prompt: `Generate 5 original YouTube video ideas aligned with this channel. ${ctx.userPrompt || ''}`,
        responseSchema: {
          type: 'object',
          required: ['ideas'],
          properties: {
            ideas: {
              type: 'array',
              items: {
                type: 'object',
                required: ['title', 'hook', 'reason'],
                properties: {
                  title: { type: 'string' },
                  hook: { type: 'string' },
                  reason: { type: 'string' },
                },
              },
            },
          },
        },
      };

    case 'outlierExplanation':
      return {
        system,
        prompt: [
          `Explain why this competitor video outperformed their channel median, and suggest 2 angles the creator can adapt.`,
          `Competitor: ${ctx.competitorName || ''}`,
          `Video Title: ${ctx.competitorVideoTitle || ''}`,
          `Views: ${ctx.competitorViews ?? 0} vs Median: ${ctx.competitorMedianViews ?? 0} (${ctx.competitorOutlierScore ?? 0}x)`,
        ].join('\n'),
      };

    case 'weeklyReview':
      return {
        system,
        prompt: `Summarize weekly channel priorities and recommended next scripts. ${ctx.userPrompt || ''}`,
      };

    case 'scriptAnalyze':
      return {
        system,
        prompt: `Analyze this YouTube script for hook strength, pacing, retention risks, and concrete fixes:\n\n${ctx.scriptBody || ''}`,
      };

    case 'scriptToShorts':
      return {
        system,
        prompt: `Extract 3 standalone YouTube Shorts / Reels clip concepts from this script:\n\n${ctx.scriptBody || ''}`,
      };

    case 'postMortemCoach':
      return {
        system,
        prompt: `Provide a post-publish performance coaching review based on:\n${ctx.userPrompt || ''}`,
      };

    case 'ideaExtract':
      return {
        system,
        prompt: `Extract structured YouTube video ideas from the following notes:\n\n${ctx.userPrompt || ''}`,
      };
  }
}
