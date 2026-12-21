import { Buffer } from 'node:buffer';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoogleGenAI } from '@google/genai';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { z } from 'zod';

const MAX_BODY_BYTES = 128 * 1024;
const REQUEST_TIMEOUT_MS = 25_000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const DEFAULT_RETRY_AFTER_SECONDS = 30;
const MAX_MESSAGES = 24;
const MAX_MESSAGE_CHARS = 24_000;
const MAX_SYSTEM_CHARS = 24_000;
const MAX_SCHEMA_CHARS = 20_000;
const MAX_TOOLS = 16;
const MODEL_NAME_PATTERN = /^[a-zA-Z0-9._:/-]{1,100}$/;
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_MODEL_ID_RE = /^gemini/i;
const EXTRA_ALLOWED_MODEL = DEFAULT_GEMINI_MODEL;
const MAX_TRANSIENT_RETRIES = 1;
const TRANSIENT_RETRY_DELAY_MS = 600;

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

const GROQ_CHAT_COMPLETIONS_URL = 'https://api.groq.com/openai/v1/chat/completions';

type RateBucket = { timestamps: number[] };
const rateBuckets = new Map<string, RateBucket>();

let cachedGeminiKey = '';
let cachedGeminiClient: GoogleGenAI | null = null;

function getGeminiClient(apiKey: string): GoogleGenAI {
  if (!cachedGeminiClient || cachedGeminiKey !== apiKey) {
    cachedGeminiKey = apiKey;
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedGeminiClient;
}

const MessageSchema = z.object({
  role: z.enum(['user', 'assistant', 'model', 'system', 'tool']),
  content: z.string().max(MAX_MESSAGE_CHARS),
  name: z.string().min(1).max(128).optional(),
  callId: z.string().min(1).max(128).optional(),
});

const ToolSchema = z.object({
  type: z.literal('function').optional(),
  name: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_.-]+$/),
  description: z.string().max(2000).optional(),
  parameters: z.record(z.string(), z.unknown()).optional(),
});

const AiRequestSchema = z.object({
  task: z.string().min(1).max(64).regex(/^[a-zA-Z0-9_.-]+$/),
  messages: z.array(MessageSchema).max(MAX_MESSAGES).optional(),
  system: z.string().max(MAX_SYSTEM_CHARS).optional(),
  responseSchema: z.record(z.string(), z.unknown()).optional(),
  tools: z.array(ToolSchema).max(MAX_TOOLS).optional(),
  model: z.string().trim().max(100).optional(),
});

type AiMessage = z.infer<typeof MessageSchema>;
type AiTool = z.infer<typeof ToolSchema>;

export interface AiToolCall {
  id?: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface AiUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  provider: 'gemini' | 'groq';
  model: string;
}

export interface AiResponsePayload {
  text?: string;
  json?: unknown;
  toolCalls?: AiToolCall[];
  usage?: AiUsage;
}

type NodeReq = IncomingMessage & { body?: unknown };
type NodeRes = ServerResponse;

export class HttpError extends Error {
  status: number;
  code: string;
  extra?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, extra?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sendJson(
  res: NodeRes,
  status: number,
  body: Record<string, unknown>,
  extraHeaders?: Record<string, string>
): void {
  if (res.writableEnded) return;
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (extraHeaders) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      res.setHeader(key, value);
    }
  }
  res.end(payload);
}

export function getAllowedEmails(): Set<string> {
  const raw = process.env.ALLOWED_EMAILS || '';
  return new Set(
    raw
      .split(',')
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function resolveGeminiModel(requestedModelRaw: string | undefined, envModelDefault: string | undefined): string | null {
  const envDefault = (envModelDefault || '').trim();
  const safeDefault = envDefault && MODEL_NAME_PATTERN.test(envDefault) ? envDefault : DEFAULT_GEMINI_MODEL;
  const allowedModels = new Set<string>([EXTRA_ALLOWED_MODEL, safeDefault]);
  const requested = (requestedModelRaw || '').trim();
  if (requested && allowedModels.has(requested) && MODEL_NAME_PATTERN.test(requested)) {
    return requested;
  }
  if (requested && !allowedModels.has(requested)) {
    return null;
  }
  return safeDefault;
}

export function resolveGroqModel(envGroqModel: string | undefined): string | null {
  const candidate = (envGroqModel || '').trim();
  if (!candidate) return null;
  if (!MODEL_NAME_PATTERN.test(candidate)) return null;
  if (GEMINI_MODEL_ID_RE.test(candidate)) return null;
  return candidate;
}

export function validateJsonAgainstSchema(value: unknown, schema: Record<string, unknown> | undefined): { valid: boolean; reason?: string } {
  if (!schema) return { valid: true };
  const expectedType = schema.type;
  if (expectedType === 'object') {
    if (!isPlainObject(value)) {
      return { valid: false, reason: 'Expected JSON object.' };
    }
    if (Array.isArray(schema.required)) {
      for (const reqKey of schema.required) {
        if (typeof reqKey === 'string' && !(reqKey in value)) {
          return { valid: false, reason: `Missing required field "${reqKey}".` };
        }
      }
    }
    if (isPlainObject(schema.properties)) {
      for (const [propKey, propSchema] of Object.entries(schema.properties)) {
        if (propKey in value && isPlainObject(propSchema)) {
          const propType = propSchema.type;
          const propVal = value[propKey];
          if (propType === 'array' && !Array.isArray(propVal)) {
            return { valid: false, reason: `Field "${propKey}" must be an array.` };
          }
          if (propType === 'string' && typeof propVal !== 'string') {
            return { valid: false, reason: `Field "${propKey}" must be a string.` };
          }
          if (propType === 'number' && (typeof propVal !== 'number' || !Number.isFinite(propVal))) {
            return { valid: false, reason: `Field "${propKey}" must be a number.` };
          }
          if (propType === 'boolean' && typeof propVal !== 'boolean') {
            return { valid: false, reason: `Field "${propKey}" must be a boolean.` };
          }
        }
      }
    }
  } else if (expectedType === 'array' && !Array.isArray(value)) {
    return { valid: false, reason: 'Expected JSON array.' };
  }
  return { valid: true };
}

function isTransientUpstreamError(err: unknown): boolean {
  if (err instanceof HttpError) {
    return err.status === 502 || err.status === 503 || err.status === 504;
  }
  const status = typeof (err as { status?: unknown })?.status === 'number'
    ? (err as { status: number }).status
    : undefined;
  if (status === 502 || status === 503 || status === 504) return true;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return msg.includes('overloaded') || msg.includes('unavailable') || msg.includes('econnreset') || msg.includes('fetch failed');
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractBearerToken(req: NodeReq): string | null {
  const header = req.headers.authorization;
  const value = Array.isArray(header) ? header[0] : header;
  if (!value) return null;
  const match = value.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
}

export async function authenticateRequest(req: NodeReq): Promise<{ uid: string; email: string }> {
  const token = extractBearerToken(req);
  if (!token) {
    throw new HttpError(401, 'unauthorized', 'Missing or invalid Authorization header.');
  }

  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  if (!projectId) {
    throw new HttpError(
      500,
      'server_misconfigured',
      'FIREBASE_PROJECT_ID is not configured on the server.'
    );
  }

  let payload: Record<string, unknown>;
  try {
    const verified = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      algorithms: ['RS256'],
    });
    payload = verified.payload as Record<string, unknown>;
  } catch {
    throw new HttpError(401, 'unauthorized', 'Invalid or expired Firebase ID token.');
  }

  const uid = typeof payload.sub === 'string' ? payload.sub.trim() : '';
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const emailVerified = payload.email_verified === true;

  if (!uid || !email || !emailVerified) {
    throw new HttpError(403, 'forbidden', 'A verified Google account email is required.');
  }

  const allowedEmails = getAllowedEmails();
  if (allowedEmails.size > 0 && !allowedEmails.has(email)) {
    throw new HttpError(403, 'forbidden', 'This account is not authorized to use this studio instance.');
  }

  return { uid, email };
}

function checkRateLimit(uid: string): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;

  if (rateBuckets.size > 500) {
    for (const [key, bucket] of rateBuckets.entries()) {
      const kept = bucket.timestamps.filter((t) => t > windowStart);
      if (kept.length === 0) {
        rateBuckets.delete(key);
      } else {
        bucket.timestamps = kept;
      }
    }
  }

  const bucket = rateBuckets.get(uid) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => t > windowStart);

  if (bucket.timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    rateBuckets.set(uid, bucket);
    return { allowed: false, retryAfterSeconds };
  }

  bucket.timestamps.push(now);
  rateBuckets.set(uid, bucket);
  return { allowed: true };
}

async function readJsonBody(req: NodeReq): Promise<unknown> {
  const rawContentLength = req.headers['content-length'];
  const contentLengthHeader = Array.isArray(rawContentLength) ? rawContentLength[0] : rawContentLength;
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      throw new HttpError(413, 'payload_too_large', 'Request body exceeds the 128 KB limit.');
    }
  }

  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > MAX_BODY_BYTES) {
        throw new HttpError(413, 'payload_too_large', 'Request body exceeds the 128 KB limit.');
      }
      try {
        return JSON.parse(req.body);
      } catch {
        throw new HttpError(400, 'invalid_json', 'Request body must be valid JSON.');
      }
    }
    if (Buffer.isBuffer(req.body)) {
      if (req.body.byteLength > MAX_BODY_BYTES) {
        throw new HttpError(413, 'payload_too_large', 'Request body exceeds the 128 KB limit.');
      }
      try {
        return JSON.parse(req.body.toString('utf8'));
      } catch {
        throw new HttpError(400, 'invalid_json', 'Request body must be valid JSON.');
      }
    }
    const serialized = JSON.stringify(req.body);
    if (Buffer.byteLength(serialized, 'utf8') > MAX_BODY_BYTES) {
      throw new HttpError(413, 'payload_too_large', 'Request body exceeds the 128 KB limit.');
    }
    return req.body;
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string, 'utf8');
    totalBytes += buf.byteLength;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new HttpError(413, 'payload_too_large', 'Request body exceeds the 128 KB limit.');
    }
    chunks.push(buf);
  }

  if (chunks.length === 0) {
    throw new HttpError(400, 'invalid_json', 'Request body is required.');
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'invalid_json', 'Request body must be valid JSON.');
  }
}

function isRateLimitError(err: unknown): boolean {
  const status = typeof (err as { status?: unknown })?.status === 'number'
    ? (err as { status: number }).status
    : undefined;
  if (status === 429) return true;
  const message = err instanceof Error ? err.message : String(err);
  const lower = message.toLowerCase();
  return message.includes('RESOURCE_EXHAUSTED') || lower.includes('rate limit') || lower.includes('429');
}

function parseRetryAfterSeconds(err: unknown): number {
  const raw = (err as { headers?: Record<string, string | undefined>; retryAfter?: unknown })?.headers?.['retry-after'];
  if (raw) {
    const asNum = Number(raw);
    if (Number.isFinite(asNum) && asNum > 0) return Math.min(300, Math.ceil(asNum));
  }
  return DEFAULT_RETRY_AFTER_SECONDS;
}

function withTimeout<T>(promise: Promise<T>, ms: number, controller: AbortController): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      controller.abort();
      reject(new HttpError(504, 'timeout', 'AI request timed out. Try a smaller request.'));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function buildGeminiInputAndSystem(
  task: string,
  system: string | undefined,
  messages: AiMessage[] | undefined
): { systemInstruction?: string; input: unknown } {
  const systemParts: string[] = [];
  if (system?.trim()) systemParts.push(system.trim());

  const nonSystemMessages: AiMessage[] = [];
  for (const msg of messages ?? []) {
    if (msg.role === 'system') {
      if (msg.content.trim()) systemParts.push(msg.content.trim());
    } else {
      nonSystemMessages.push(msg);
    }
  }

  const systemInstruction = systemParts.length > 0 ? systemParts.join('\n\n') : undefined;

  if (nonSystemMessages.length === 0) {
    return { systemInstruction, input: task };
  }

  if (nonSystemMessages.length === 1 && nonSystemMessages[0].role === 'user') {
    return { systemInstruction, input: nonSystemMessages[0].content };
  }

  const steps = nonSystemMessages.map((msg) => {
    if (msg.role === 'tool' && msg.callId && msg.name) {
      return {
        type: 'function_result',
        call_id: msg.callId,
        name: msg.name,
        result: msg.content,
      };
    }
    if (msg.role === 'assistant' || msg.role === 'model') {
      return {
        type: 'model_output',
        content: [{ type: 'text', text: msg.content }],
      };
    }
    return {
      type: 'user_input',
      content: [{ type: 'text', text: msg.content }],
    };
  });

  return { systemInstruction, input: steps };
}

function extractGeminiUsage(rawUsage: unknown, model: string): AiUsage {
  const usage: AiUsage = { provider: 'gemini', model };
  if (!isPlainObject(rawUsage)) return usage;

  const inputTokens =
    typeof rawUsage.total_input_tokens === 'number'
      ? rawUsage.total_input_tokens
      : typeof rawUsage.input_tokens === 'number'
      ? rawUsage.input_tokens
      : undefined;
  const outputTokens =
    typeof rawUsage.total_output_tokens === 'number'
      ? rawUsage.total_output_tokens
      : typeof rawUsage.output_tokens === 'number'
      ? rawUsage.output_tokens
      : undefined;
  const totalTokens =
    typeof rawUsage.total_tokens === 'number'
      ? rawUsage.total_tokens
      : inputTokens !== undefined && outputTokens !== undefined
      ? inputTokens + outputTokens
      : undefined;

  if (inputTokens !== undefined) usage.inputTokens = inputTokens;
  if (outputTokens !== undefined) usage.outputTokens = outputTokens;
  if (totalTokens !== undefined) usage.totalTokens = totalTokens;
  return usage;
}

async function callGemini(params: {
  apiKey: string;
  model: string;
  task: string;
  system?: string;
  messages?: AiMessage[];
  responseSchema?: Record<string, unknown>;
  tools?: AiTool[];
  controller: AbortController;
}): Promise<AiResponsePayload> {
  const client = getGeminiClient(params.apiKey);
  const { systemInstruction, input } = buildGeminiInputAndSystem(
    params.task,
    params.system,
    params.messages
  );

  const geminiTools =
    params.tools && params.tools.length > 0
      ? params.tools.map((tool) => ({
          type: 'function' as const,
          name: tool.name,
          ...(tool.description ? { description: tool.description } : {}),
          ...(tool.parameters ? { parameters: tool.parameters } : {}),
        }))
      : undefined;

  const requestPayload: Record<string, unknown> = {
    model: params.model,
    input,
    store: false,
  };
  if (systemInstruction) requestPayload.system_instruction = systemInstruction;
  if (params.responseSchema) {
    requestPayload.response_format = {
      type: 'text',
      mime_type: 'application/json',
      schema: params.responseSchema,
    };
  }
  if (geminiTools) {
    requestPayload.tools = geminiTools;
  }

  const interaction = await withTimeout(
    client.interactions.create(requestPayload as never),
    REQUEST_TIMEOUT_MS,
    params.controller
  );

  const text = (interaction.output_text ?? '').trim();
  const toolCalls: AiToolCall[] = [];

  for (const step of interaction.steps ?? []) {
    if (step && typeof step === 'object' && (step as { type?: string }).type === 'function_call') {
      const callStep = step as { id?: unknown; name?: unknown; arguments?: unknown };
      if (typeof callStep.name === 'string' && callStep.name.length > 0) {
        toolCalls.push({
          ...(typeof callStep.id === 'string' ? { id: callStep.id } : {}),
          name: callStep.name,
          arguments: isPlainObject(callStep.arguments) ? callStep.arguments : {},
        });
      }
    }
  }

  if (!text && toolCalls.length === 0) {
    throw new HttpError(502, 'empty_response', 'The model returned an empty response. Please try again.');
  }

  const result: AiResponsePayload = {
    usage: extractGeminiUsage((interaction as { usage?: unknown }).usage, params.model),
  };

  if (text) {
    result.text = text;
  }
  if (params.responseSchema && text) {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(text);
    } catch {
      throw new HttpError(502, 'invalid_json', 'AI returned malformed JSON. Please retry.');
    }
    const schemaCheck = validateJsonAgainstSchema(parsedJson, params.responseSchema);
    if (!schemaCheck.valid) {
      throw new HttpError(502, 'invalid_json_schema', `AI response did not match expected format: ${schemaCheck.reason}`);
    }
    result.json = parsedJson;
  }
  if (toolCalls.length > 0) {
    result.toolCalls = toolCalls;
  }

  return result;
}

async function callGroqFallback(params: {
  apiKey: string;
  model: string;
  task: string;
  system?: string;
  messages?: AiMessage[];
  responseSchema?: Record<string, unknown>;
  tools?: AiTool[];
  controller: AbortController;
}): Promise<AiResponsePayload> {
  const groqMessages: Array<Record<string, unknown>> = [];
  const systemParts: string[] = [];
  if (params.system?.trim()) systemParts.push(params.system.trim());
  if (params.responseSchema) {
    systemParts.push(
      `Respond ONLY with valid JSON matching this JSON Schema:\n${JSON.stringify(params.responseSchema)}`
    );
  }
  if (systemParts.length > 0) {
    groqMessages.push({ role: 'system', content: systemParts.join('\n\n') });
  }

  const supplied = params.messages ?? [];
  if (supplied.length === 0) {
    groqMessages.push({ role: 'user', content: params.task });
  } else {
    for (const msg of supplied) {
      if (msg.role === 'model') {
        groqMessages.push({ role: 'assistant', content: msg.content });
      } else if (msg.role === 'tool') {
        groqMessages.push({
          role: 'tool',
          ...(msg.callId ? { tool_call_id: msg.callId } : {}),
          content: msg.content,
        });
      } else {
        groqMessages.push({ role: msg.role, content: msg.content });
      }
    }
  }

  const body: Record<string, unknown> = {
    model: params.model,
    messages: groqMessages,
  };
  if (params.responseSchema) {
    body.response_format = { type: 'json_object' };
  }
  if (params.tools && params.tools.length > 0) {
    body.tools = params.tools.map((tool) => ({
      type: 'function',
      function: {
        name: tool.name,
        ...(tool.description ? { description: tool.description } : {}),
        ...(tool.parameters ? { parameters: tool.parameters } : {}),
      },
    }));
  }

  const response = await withTimeout(
    fetch(GROQ_CHAT_COMPLETIONS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: params.controller.signal,
    }),
    REQUEST_TIMEOUT_MS,
    params.controller
  );

  if (response.status === 429) {
    const retryHeader = response.headers.get('retry-after');
    const retryAfterSeconds =
      retryHeader && Number.isFinite(Number(retryHeader)) && Number(retryHeader) > 0
        ? Math.min(300, Math.ceil(Number(retryHeader)))
        : DEFAULT_RETRY_AFTER_SECONDS;
    throw new HttpError(
      429,
      'rate_limited',
      'Rate limit reached on both primary and fallback AI providers. Please wait and retry.',
      { retryAfterSeconds }
    );
  }

  const data = (await response.json().catch(() => null)) as {
    error?: { message?: string };
    choices?: Array<{
      message?: {
        content?: string | null;
        tool_calls?: Array<{
          id?: string;
          function?: { name?: string; arguments?: string };
        }>;
      };
    }>;
    usage?: {
      prompt_tokens?: number;
      completion_tokens?: number;
      total_tokens?: number;
    };
  } | null;

  if (!response.ok) {
    const errMsg = data?.error?.message || `Fallback AI provider failed (${response.status}).`;
    throw new HttpError(response.status >= 400 && response.status < 600 ? response.status : 502, 'provider_error', errMsg.slice(0, 220));
  }

  const choiceMessage = data?.choices?.[0]?.message;
  const text = typeof choiceMessage?.content === 'string' ? choiceMessage.content.trim() : '';
  const toolCalls: AiToolCall[] = [];

  for (const tc of choiceMessage?.tool_calls ?? []) {
    const name = tc.function?.name;
    if (!name) continue;
    let parsedArgs: Record<string, unknown> = {};
    if (typeof tc.function?.arguments === 'string' && tc.function.arguments.trim()) {
      try {
        const parsed = JSON.parse(tc.function.arguments);
        if (isPlainObject(parsed)) parsedArgs = parsed;
      } catch {
        parsedArgs = {};
      }
    }
    toolCalls.push({
      ...(tc.id ? { id: tc.id } : {}),
      name,
      arguments: parsedArgs,
    });
  }

  if (!text && toolCalls.length === 0) {
    throw new HttpError(502, 'empty_response', 'The fallback model returned an empty response. Please try again.');
  }

  const result: AiResponsePayload = {
    usage: {
      ...(typeof data?.usage?.prompt_tokens === 'number' ? { inputTokens: data.usage.prompt_tokens } : {}),
      ...(typeof data?.usage?.completion_tokens === 'number' ? { outputTokens: data.usage.completion_tokens } : {}),
      ...(typeof data?.usage?.total_tokens === 'number' ? { totalTokens: data.usage.total_tokens } : {}),
      provider: 'groq',
      model: params.model,
    },
  };

  if (text) {
    result.text = text;
  }
  if (params.responseSchema && text) {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(text);
    } catch {
      throw new HttpError(502, 'invalid_json', 'Fallback AI returned malformed JSON. Please retry.');
    }
    const schemaCheck = validateJsonAgainstSchema(parsedJson, params.responseSchema);
    if (!schemaCheck.valid) {
      throw new HttpError(502, 'invalid_json_schema', `Fallback AI response did not match expected format: ${schemaCheck.reason}`);
    }
    result.json = parsedJson;
  }
  if (toolCalls.length > 0) {
    result.toolCalls = toolCalls;
  }

  return result;
}

export async function handleAiRequest(req: NodeReq, res: NodeRes): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'method_not_allowed', message: 'Use POST for /api/ai.' }, { Allow: 'POST' });
    return;
  }

  try {
    const user = await authenticateRequest(req);

    const rateCheck = checkRateLimit(user.uid);
    if (!rateCheck.allowed) {
      sendJson(
        res,
        429,
        {
          error: 'rate_limited',
          retryAfterSeconds: rateCheck.retryAfterSeconds,
          message: `Too many AI requests. Please retry in ${rateCheck.retryAfterSeconds} seconds.`,
        },
        { 'Retry-After': String(rateCheck.retryAfterSeconds) }
      );
      return;
    }

    const rawBody = await readJsonBody(req);
    const parsed = AiRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      sendJson(res, 400, {
        error: 'invalid_request',
        message: 'Invalid AI request payload.',
        details: parsed.error.flatten(),
      });
      return;
    }

    const { task, messages, system, responseSchema, tools } = parsed.data;

    if (responseSchema && JSON.stringify(responseSchema).length > MAX_SCHEMA_CHARS) {
      sendJson(res, 400, {
        error: 'invalid_request',
        message: 'responseSchema exceeds maximum allowed size.',
      });
      return;
    }

    const model = resolveGeminiModel(parsed.data.model, process.env.MODEL_DEFAULT);
    if (!model) {
      sendJson(res, 400, {
        error: 'invalid_model',
        message: 'Requested AI model is not permitted on this server.',
      });
      return;
    }

    const geminiKey = process.env.GEMINI_API_KEY?.trim() || '';
    const groqKey = process.env.GROQ_API_KEY?.trim() || '';
    if (!geminiKey && !groqKey) {
      sendJson(res, 503, {
        error: 'server_misconfigured',
        message: 'Neither GEMINI_API_KEY nor GROQ_API_KEY is configured on the server.',
      });
      return;
    }

    if (geminiKey) {
      let lastError: unknown;
      for (let attempt = 0; attempt <= MAX_TRANSIENT_RETRIES; attempt += 1) {
        const geminiController = new AbortController();
        try {
          const result = await callGemini({
            apiKey: geminiKey,
            model,
            task,
            system,
            messages,
            responseSchema,
            tools,
            controller: geminiController,
          });
          sendJson(res, 200, result as Record<string, unknown>);
          return;
        } catch (err: unknown) {
          lastError = err;
          if (isRateLimitError(err)) {
            break;
          }
          if (attempt < MAX_TRANSIENT_RETRIES && isTransientUpstreamError(err)) {
            await sleepMs(TRANSIENT_RETRY_DELAY_MS * (attempt + 1));
            continue;
          }
          break;
        }
      }

      const err = lastError;
      if (err instanceof HttpError) {
        throw err;
      }
      if (isRateLimitError(err)) {
        const groqModel = resolveGroqModel(process.env.GROQ_MODEL);
        if (groqKey && groqModel) {
          const groqController = new AbortController();
          const fallbackResult = await callGroqFallback({
            apiKey: groqKey,
            model: groqModel,
            task,
            system,
            messages,
            responseSchema,
            tools,
            controller: groqController,
          });
          sendJson(res, 200, fallbackResult as Record<string, unknown>);
          return;
        }
        const retryAfterSeconds = parseRetryAfterSeconds(err);
        const fallbackNote =
          groqKey && !groqModel
            ? ' (Groq fallback skipped because GROQ_MODEL is missing or invalid.)'
            : '';
        sendJson(
          res,
          429,
          {
            error: 'rate_limited',
            retryAfterSeconds,
            message: `AI rate limit reached. Please retry in ${retryAfterSeconds} seconds.${fallbackNote}`,
          },
          { 'Retry-After': String(retryAfterSeconds) }
        );
        return;
      }
      const status =
        typeof (err as { status?: unknown })?.status === 'number'
          ? (err as { status: number }).status
          : 500;
      const message = err instanceof Error ? err.message : String(err);
      if (status === 403 || (status === 400 && message.includes('API_KEY'))) {
        throw new HttpError(403, 'provider_auth_error', 'AI provider key error. Check GEMINI_API_KEY on the server.');
      }
      console.error('Gemini API error:', message);
      throw new HttpError(
        status >= 400 && status < 600 ? status : 500,
        'provider_error',
        `AI generation failed: ${message.slice(0, 220)}`
      );
    }

    // Only Groq is configured — require an explicit non-Gemini GROQ_MODEL
    const groqModel = resolveGroqModel(process.env.GROQ_MODEL);
    if (!groqModel) {
      sendJson(res, 503, {
        error: 'missing_groq_model',
        message: 'GROQ_MODEL must be explicitly set to a valid Groq model ID (never a Gemini model ID).',
      });
      return;
    }
    const groqController = new AbortController();
    const groqResult = await callGroqFallback({
      apiKey: groqKey,
      model: groqModel,
      task,
      system,
      messages,
      responseSchema,
      tools,
      controller: groqController,
    });
    sendJson(res, 200, groqResult as Record<string, unknown>);
  } catch (err: unknown) {
    if (err instanceof HttpError) {
      const extraHeaders =
        err.status === 429 && typeof err.extra?.retryAfterSeconds === 'number'
          ? { 'Retry-After': String(err.extra.retryAfterSeconds) }
          : undefined;
      sendJson(
        res,
        err.status,
        {
          error: err.code,
          message: err.message,
          ...(err.extra ?? {}),
        },
        extraHeaders
      );
      return;
    }
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    console.error('Unexpected /api/ai error:', message);
    sendJson(res, 500, {
      error: 'internal_error',
      message: 'Unexpected AI server error. Please try again.',
    });
  }
}

export default handleAiRequest;
