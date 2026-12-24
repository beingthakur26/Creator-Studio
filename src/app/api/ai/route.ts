import { Buffer } from 'node:buffer';
import { GoogleGenAI } from '@google/genai';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { AI_TASKS, buildServerPrompt, type AiTask } from '@/lib/ai/tasks';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const MAX_BODY_BYTES = 128 * 1024;
const REQUEST_TIMEOUT_MS = 25_000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const MODEL_NAME_PATTERN = /^[a-zA-Z0-9._:/-]{1,100}$/;
const GROQ_CHAT_COMPLETIONS_URL = 'https://api.groq.com/openai/v1/chat/completions';

const rateBuckets = new Map<string, number[]>();

const AiRouteSchema = z.object({
  task: z.enum(AI_TASKS),
  context: z
    .object({
      channelName: z.string().max(120).optional(),
      channelNiche: z.string().max(140).optional(),
      channelLanguage: z.string().max(60).optional(),
      channelPillars: z.array(z.string().max(60)).max(12).optional(),
      channelBible: z.string().max(8000).optional(),
      workingTitle: z.string().max(240).optional(),
      title: z.string().max(240).optional(),
      description: z.string().max(8000).optional(),
      scriptBody: z.string().max(60000).optional(),
      userPrompt: z.string().max(12000).optional(),
      competitorName: z.string().max(140).optional(),
      competitorVideoTitle: z.string().max(240).optional(),
      competitorViews: z.number().optional(),
      competitorMedianViews: z.number().optional(),
      competitorOutlierScore: z.number().optional(),
    })
    .default({}),
  model: z.string().trim().max(100).optional(),
});

function checkRateLimit(uid: string): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const kept = (rateBuckets.get(uid) ?? []).filter((t) => t > windowStart);
  if (kept.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = kept[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    rateBuckets.set(uid, kept);
    return { allowed: false, retryAfterSeconds };
  }
  kept.push(now);
  rateBuckets.set(uid, kept);
  return { allowed: true };
}

function resolveGeminiModel(requested: string | undefined): string {
  const envDefault = (process.env.MODEL_DEFAULT ?? '').trim();
  const safeDefault =
    envDefault && MODEL_NAME_PATTERN.test(envDefault) ? envDefault : DEFAULT_GEMINI_MODEL;
  const reqModel = (requested ?? '').trim();
  if (reqModel && (reqModel === safeDefault || reqModel === DEFAULT_GEMINI_MODEL)) {
    return reqModel;
  }
  return safeDefault;
}

function isTransient(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  if (status === 502 || status === 503 || status === 504) return true;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return msg.includes('overloaded') || msg.includes('unavailable') || msg.includes('fetch failed');
}

function isRateLimit(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  if (status === 429) return true;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return msg.includes('resource_exhausted') || msg.includes('429') || msg.includes('rate limit');
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error('AI request timed out.')), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function callGemini(params: {
  apiKey: string;
  model: string;
  system: string;
  prompt: string;
  responseSchema?: Record<string, unknown>;
}) {
  const client = new GoogleGenAI({ apiKey: params.apiKey });
  const payload: Record<string, unknown> = {
    model: params.model,
    input: params.prompt,
    system_instruction: params.system,
    store: false,
  };
  if (params.responseSchema) {
    payload.response_format = {
      type: 'text',
      mime_type: 'application/json',
      schema: params.responseSchema,
    };
  }

  const interaction = await withTimeout(
    client.interactions.create(payload as never),
    REQUEST_TIMEOUT_MS
  );
  const text = (interaction.output_text ?? '').trim();
  if (!text) {
    throw new Error('Gemini returned an empty response.');
  }

  let json: unknown;
  if (params.responseSchema) {
    json = JSON.parse(text);
  }
  return { text, json, provider: 'gemini' as const, model: params.model };
}

async function callGroqFallback(params: {
  apiKey: string;
  model: string;
  system: string;
  prompt: string;
  responseSchema?: Record<string, unknown>;
}) {
  const sys = params.responseSchema
    ? `${params.system}\n\nRespond ONLY with valid JSON matching:\n${JSON.stringify(params.responseSchema)}`
    : params.system;

  const res = await withTimeout(
    fetch(GROQ_CHAT_COMPLETIONS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: params.model,
        messages: [
          { role: 'system', content: sys },
          { role: 'user', content: params.prompt },
        ],
        ...(params.responseSchema ? { response_format: { type: 'json_object' } } : {}),
      }),
    }),
    REQUEST_TIMEOUT_MS
  );

  const data = (await res.json().catch(() => null)) as {
    error?: { message?: string };
    choices?: Array<{ message?: { content?: string } }>;
  } | null;

  if (!res.ok) {
    throw new Error(data?.error?.message || `Groq fallback failed (${res.status}).`);
  }

  const text = (data?.choices?.[0]?.message?.content ?? '').trim();
  if (!text) {
    throw new Error('Fallback model returned an empty response.');
  }

  const json = params.responseSchema ? JSON.parse(text) : undefined;
  return { text, json, provider: 'groq' as const, model: params.model };
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: 'unauthorized', message: 'Sign in required to use AI.' },
        { status: 401 }
      );
    }

    const rate = checkRateLimit(user.id);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: 'rate_limited',
          retryAfterSeconds: rate.retryAfterSeconds,
          message: `Rate limit reached. Retry in ${rate.retryAfterSeconds}s.`,
        },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const rawText = await req.text();
    if (Buffer.byteLength(rawText, 'utf8') > MAX_BODY_BYTES) {
      return NextResponse.json(
        { error: 'payload_too_large', message: 'Request exceeds 128 KB limit.' },
        { status: 413 }
      );
    }

    const parsed = AiRouteSchema.safeParse(JSON.parse(rawText || '{}'));
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'invalid_request', message: 'Invalid AI request payload.' },
        { status: 400 }
      );
    }

    const geminiKey = (process.env.GEMINI_API_KEY ?? '').trim();
    if (!geminiKey) {
      return NextResponse.json(
        {
          error: 'ai_not_configured',
          message: 'GEMINI_API_KEY is not configured in next-app/.env.local.',
        },
        { status: 503 }
      );
    }

    const model = resolveGeminiModel(parsed.data.model);
    const { system, prompt, responseSchema } = buildServerPrompt(
      parsed.data.task as AiTask,
      parsed.data.context
    );

    try {
      let attempt = 0;
      while (true) {
        try {
          const result = await callGemini({
            apiKey: geminiKey,
            model,
            system,
            prompt,
            responseSchema,
          });
          return NextResponse.json(result);
        } catch (err) {
          if (attempt < 1 && isTransient(err)) {
            attempt += 1;
            await new Promise((r) => setTimeout(r, 600));
            continue;
          }
          throw err;
        }
      }
    } catch (err) {
      const groqKey = (process.env.GROQ_API_KEY ?? '').trim();
      const groqModel = (process.env.GROQ_MODEL ?? '').trim();
      if (isRateLimit(err) && groqKey && groqModel && !/^gemini/i.test(groqModel)) {
        const fallbackResult = await callGroqFallback({
          apiKey: groqKey,
          model: groqModel,
          system,
          prompt,
          responseSchema,
        });
        return NextResponse.json(fallbackResult);
      }

      const msg = err instanceof Error ? err.message : 'AI request failed.';
      return NextResponse.json(
        { error: 'ai_error', message: msg },
        { status: isRateLimit(err) ? 429 : 502 }
      );
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unexpected AI route error.';
    return NextResponse.json({ error: 'internal_error', message: msg }, { status: 500 });
  }
}
