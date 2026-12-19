import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import path from 'node:path';
import fs from 'node:fs';
import http from 'node:http';
import { z } from 'zod';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_MODELS = new Set(['gemini-helium', 'gemini-3.5-flash-lite']);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const RequestSchema = z.object({
  task: z.enum([
    'scriptDraft',
    'improveText',
    'titles',
    'hooks',
    'thumbnailTextIdeas',
    'ideaGeneration',
    'outlierExplanation',
    'weeklyReview',
    'connectionTest',
  ]),
  model: z.string().optional(),
  channel: z.object({
    name: z.string().max(120),
    niche: z.string().max(150),
    language: z.string().max(60),
    bible: z.string().max(15000),
    bibleDetails: z
      .object({
        tone: z.string().max(2000).optional(),
        scriptStructure: z.string().max(4000).optional(),
        bannedTopics: z.string().max(2000).optional(),
        titleStyle: z.string().max(2000).optional(),
        thumbnailStyle: z.string().max(2000).optional(),
        ctaTemplate: z.string().max(2000).optional(),
        language: z.string().max(60).optional(),
        targetAudience: z.string().max(2000).optional(),
        extraNotes: z.string().max(15000).optional(),
      })
      .optional(),
  }),
  context: z.record(z.string(), z.unknown()).default({}),
});

type AiTask = z.infer<typeof RequestSchema>['task'];

function buildSystemInstruction(channel: z.infer<typeof RequestSchema>['channel']): string {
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

  const bibleBlock =
    structuredSections.length > 0
      ? `Channel Bible:\n${structuredSections.join('\n')}`
      : channel.bible?.trim()
      ? `Channel Bible (tone, script rules, banned topics, title style):\n${channel.bible.trim()}`
      : 'Channel Bible: Maintain clear pacing, high retention hooks, grounded facts, and zero filler.';

  const effectiveLanguage = details?.language?.trim() || channel.language || 'English';

  return [
    `You are a senior YouTube scriptwriter and packaging strategist working exclusively for the channel "${channel.name}".`,
    `Niche: ${channel.niche || 'General creator content'}.`,
    `Language: ${effectiveLanguage}. Always write your output in this language.`,
    bibleBlock,
    'Never invent fake analytics or pretend to be an AI chatbot. Return only the requested deliverable.',
  ].join('\n\n');
}

function buildTaskPrompt(task: AiTask, context: Record<string, unknown>): string {
  const title = typeof context.title === 'string' ? context.title : '';
  const hook = typeof context.hook === 'string' ? context.hook : '';
  const notes = typeof context.notes === 'string' ? context.notes : '';
  const currentScript = typeof context.currentScript === 'string' ? context.currentScript : '';
  const selection = typeof context.selection === 'string' ? context.selection : '';
  const instruction = typeof context.instruction === 'string' ? context.instruction : '';
  const videoTitle = typeof context.competitorTitle === 'string' ? context.competitorTitle : '';
  const views = typeof context.views === 'number' ? context.views : 0;
  const medianViews = typeof context.medianViews === 'number' ? context.medianViews : 0;
  const age = typeof context.age === 'string' ? context.age : '';
  const outlierScore = typeof context.outlierScore === 'number' ? context.outlierScore : 0;
  const weeklySummary = typeof context.weeklySummary === 'string' ? context.weeklySummary : '';

  switch (task) {
    case 'scriptDraft':
      return [
        `Write a complete, retention-focused YouTube video script in clean Markdown.`,
        `Title: ${title}`,
        hook ? `Opening hook idea: ${hook}` : '',
        notes ? `Research / production notes:\n${notes}` : '',
        instruction ? `Extra guidance: ${instruction}` : '',
        'Include: # Title, ## Cold Open (0:00-0:30), ## Setup & Stakes, structured body sections with [B-ROLL] or [GRAPHIC] cues, and ## Payoff & Outro.',
      ].filter(Boolean).join('\n\n');

    case 'improveText':
      return [
        `Improve the following selected script excerpt for spoken rhythm, clarity, and retention. Preserve the factual meaning and channel voice. Return ONLY the revised excerpt in Markdown.`,
        title ? `Video title: ${title}` : '',
        instruction ? `Focus: ${instruction}` : 'Focus: tighter phrasing, stronger curiosity gap, natural spoken cadence.',
        `Selected text:\n${selection || currentScript.slice(0, 2000)}`,
      ].filter(Boolean).join('\n\n');

    case 'titles':
      return [
        `Generate exactly 10 compelling YouTube title options for this video. Keep most titles under 60 characters so they do not truncate on mobile. Avoid clickbait clichés or banned patterns from the channel bible.`,
        `Working title: ${title}`,
        hook ? `Hook: ${hook}` : '',
        notes ? `Notes: ${notes.slice(0, 1200)}` : '',
      ].filter(Boolean).join('\n\n');

    case 'hooks':
      return [
        `Generate exactly 5 distinct 15-to-30-second opening hooks for this YouTube video (mix bold claim, visual tension, contradiction, story open, and fast proof).`,
        `Title: ${title}`,
        notes ? `Notes: ${notes.slice(0, 1200)}` : '',
      ].filter(Boolean).join('\n\n');

    case 'thumbnailTextIdeas':
      return [
        `Generate exactly 10 punchy YouTube thumbnail text overlay concepts (2 to 4 words each, high contrast, complementary to the title without repeating it).`,
        `Title: ${title}`,
        hook ? `Hook: ${hook}` : '',
      ].filter(Boolean).join('\n\n');

    case 'ideaGeneration':
      return [
        `Generate exactly 10 fresh video ideas aligned with the channel bible and niche. Score each 1 to 5 for potential reach and explain why briefly.`,
        instruction ? `Direction / topic area: ${instruction}` : '',
      ].filter(Boolean).join('\n\n');

    case 'outlierExplanation':
      return [
        `Analyze why this competitor video outperformed its channel's median views. Cover: (1) core topic appeal, (2) title/packaging pattern, (3) likely format/pacing, and (4) one angle our channel could adapt without copying.`,
        `Competitor video title: ${videoTitle}`,
        `Views: ${views.toLocaleString()} (${outlierScore.toFixed(1)}x channel median${medianViews > 0 ? ` of ${Math.round(medianViews).toLocaleString()} views` : ''})`,
        age ? `Age / published: ${age}` : '',
      ].filter(Boolean).join('\n\n');

    case 'weeklyReview':
      return [
        `Write a concise, actionable weekly studio review covering pacing, bottlenecks, and top 3 priorities for next week.`,
        weeklySummary,
      ].join('\n\n');

    case 'connectionTest':
      return 'Reply with a single short sentence confirming the AI connection is working.';
  }
}

function getResponseFormat(task: AiTask): Record<string, unknown> | undefined {
  if (task === 'titles' || task === 'hooks' || task === 'thumbnailTextIdeas') {
    return {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        required: ['items'],
      },
    };
  }
  if (task === 'ideaGeneration') {
    return {
      type: 'text',
      mime_type: 'application/json',
      schema: {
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
      },
    };
  }
  return undefined;
}

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, aiConfigured: Boolean(process.env.GEMINI_API_KEY) });
});

app.post('/api/ai/generate', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  const parsed = RequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid AI request payload.', details: parsed.error.flatten() });
    return;
  }

  const { task, channel, context } = parsed.data;
  const requestedModel = parsed.data.model && ALLOWED_MODELS.has(parsed.data.model)
    ? parsed.data.model
    : 'gemini-helium';

  const systemInstruction =
    task === 'connectionTest'
      ? 'You are a connectivity check endpoint. Reply with one short plain-text confirmation sentence (under 15 words). No markdown.'
      : buildSystemInstruction(channel);
  const prompt = buildTaskPrompt(task, context);
  const responseFormat = getResponseFormat(task);

  try {
    const interaction = await ai.interactions.create({
      model: requestedModel,
      input: prompt,
      system_instruction: systemInstruction,
      ...(responseFormat ? { response_format: responseFormat as never } : {}),
      store: false,
    });

    const rawText = (interaction.output_text ?? '').trim();
    if (!rawText) {
      res.status(502).json({ error: 'The model returned an empty response. Please try again.' });
      return;
    }

    if (responseFormat) {
      let json: unknown;
      try {
        json = JSON.parse(rawText);
      } catch {
        res.status(502).json({ error: 'AI returned malformed JSON. Please retry.' });
        return;
      }
      res.json({ task, model: requestedModel, data: json, rawText });
      return;
    }

    res.json({ task, model: requestedModel, text: rawText });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    const status = typeof (err as { status?: unknown })?.status === 'number'
      ? (err as { status: number }).status
      : 500;

    if (status === 429 || message.includes('RESOURCE_EXHAUSTED') || message.toLowerCase().includes('rate limit')) {
      res.status(429).json({
        error: 'Rate limit reached. Please wait a few seconds and retry.',
      });
      return;
    }
    if (status === 403 || status === 400 && message.includes('API_KEY')) {
      res.status(403).json({
        error: 'API key error. Please check GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }
    console.error('Gemini API error:', message);
    res.status(status >= 400 && status < 600 ? status : 500).json({
      error: `AI generation failed: ${message.slice(0, 220)}`,
    });
  }
});

const NO_HMR_VITE_CLIENT = `
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const hot = {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
  return hot;
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`;

async function start() {
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);
  const disableHmr =
    process.env.DISABLE_HMR === 'true' ||
    Boolean(process.env.APP_URL && process.env.APP_URL.includes('.run.app'));

  if (!isProd) {
    if (disableHmr) {
      app.get('/@vite/client', (_req: Request, res: Response) => {
        res.type('application/javascript').send(NO_HMR_VITE_CLIENT);
      });
    }
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ...(disableHmr ? { ws: false as const } : {}),
        watch: disableHmr ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Channel Studio server listening on http://localhost:${port}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
