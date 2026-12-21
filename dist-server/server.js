// server.ts
import "dotenv/config";
import express from "express";
import path from "node:path";
import fs from "node:fs";
import http from "node:http";
import { fileURLToPath } from "node:url";

// api/ai.ts
import { Buffer as Buffer2 } from "node:buffer";
import { GoogleGenAI } from "@google/genai";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { z } from "zod";
var MAX_BODY_BYTES = 128 * 1024;
var REQUEST_TIMEOUT_MS = 25e3;
var RATE_LIMIT_WINDOW_MS = 6e4;
var RATE_LIMIT_MAX_REQUESTS = 20;
var DEFAULT_RETRY_AFTER_SECONDS = 30;
var MAX_MESSAGES = 24;
var MAX_MESSAGE_CHARS = 24e3;
var MAX_SYSTEM_CHARS = 24e3;
var MAX_SCHEMA_CHARS = 2e4;
var MAX_TOOLS = 16;
var MODEL_NAME_PATTERN = /^[a-zA-Z0-9._:/-]{1,100}$/;
var DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
var GEMINI_MODEL_ID_RE = /^gemini/i;
var EXTRA_ALLOWED_MODEL = DEFAULT_GEMINI_MODEL;
var MAX_TRANSIENT_RETRIES = 1;
var TRANSIENT_RETRY_DELAY_MS = 600;
var FIREBASE_JWKS = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com")
);
var GROQ_CHAT_COMPLETIONS_URL = "https://api.groq.com/openai/v1/chat/completions";
var rateBuckets = /* @__PURE__ */ new Map();
var cachedGeminiKey = "";
var cachedGeminiClient = null;
function getGeminiClient(apiKey) {
  if (!cachedGeminiClient || cachedGeminiKey !== apiKey) {
    cachedGeminiKey = apiKey;
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } }
    });
  }
  return cachedGeminiClient;
}
var MessageSchema = z.object({
  role: z.enum(["user", "assistant", "model", "system", "tool"]),
  content: z.string().max(MAX_MESSAGE_CHARS),
  name: z.string().min(1).max(128).optional(),
  callId: z.string().min(1).max(128).optional()
});
var ToolSchema = z.object({
  type: z.literal("function").optional(),
  name: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_.-]+$/),
  description: z.string().max(2e3).optional(),
  parameters: z.record(z.string(), z.unknown()).optional()
});
var AiRequestSchema = z.object({
  task: z.string().min(1).max(64).regex(/^[a-zA-Z0-9_.-]+$/),
  messages: z.array(MessageSchema).max(MAX_MESSAGES).optional(),
  system: z.string().max(MAX_SYSTEM_CHARS).optional(),
  responseSchema: z.record(z.string(), z.unknown()).optional(),
  tools: z.array(ToolSchema).max(MAX_TOOLS).optional(),
  model: z.string().trim().max(100).optional()
});
var HttpError = class extends Error {
  constructor(status, code, message, extra) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
};
function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function sendJson(res, status, body, extraHeaders) {
  if (res.writableEnded) return;
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (extraHeaders) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      res.setHeader(key, value);
    }
  }
  res.end(payload);
}
function getAllowedEmails() {
  const raw = process.env.ALLOWED_EMAILS || "";
  return new Set(
    raw.split(",").map((entry) => entry.trim().toLowerCase()).filter(Boolean)
  );
}
function resolveGeminiModel(requestedModelRaw, envModelDefault) {
  const envDefault = (envModelDefault || "").trim();
  const safeDefault = envDefault && MODEL_NAME_PATTERN.test(envDefault) ? envDefault : DEFAULT_GEMINI_MODEL;
  const allowedModels = /* @__PURE__ */ new Set([EXTRA_ALLOWED_MODEL, safeDefault]);
  const requested = (requestedModelRaw || "").trim();
  if (requested && allowedModels.has(requested) && MODEL_NAME_PATTERN.test(requested)) {
    return requested;
  }
  if (requested && !allowedModels.has(requested)) {
    return null;
  }
  return safeDefault;
}
function resolveGroqModel(envGroqModel) {
  const candidate = (envGroqModel || "").trim();
  if (!candidate) return null;
  if (!MODEL_NAME_PATTERN.test(candidate)) return null;
  if (GEMINI_MODEL_ID_RE.test(candidate)) return null;
  return candidate;
}
function validateJsonAgainstSchema(value, schema) {
  if (!schema) return { valid: true };
  const expectedType = schema.type;
  if (expectedType === "object") {
    if (!isPlainObject(value)) {
      return { valid: false, reason: "Expected JSON object." };
    }
    if (Array.isArray(schema.required)) {
      for (const reqKey of schema.required) {
        if (typeof reqKey === "string" && !(reqKey in value)) {
          return { valid: false, reason: `Missing required field "${reqKey}".` };
        }
      }
    }
    if (isPlainObject(schema.properties)) {
      for (const [propKey, propSchema] of Object.entries(schema.properties)) {
        if (propKey in value && isPlainObject(propSchema)) {
          const propType = propSchema.type;
          const propVal = value[propKey];
          if (propType === "array" && !Array.isArray(propVal)) {
            return { valid: false, reason: `Field "${propKey}" must be an array.` };
          }
          if (propType === "string" && typeof propVal !== "string") {
            return { valid: false, reason: `Field "${propKey}" must be a string.` };
          }
          if (propType === "number" && (typeof propVal !== "number" || !Number.isFinite(propVal))) {
            return { valid: false, reason: `Field "${propKey}" must be a number.` };
          }
          if (propType === "boolean" && typeof propVal !== "boolean") {
            return { valid: false, reason: `Field "${propKey}" must be a boolean.` };
          }
        }
      }
    }
  } else if (expectedType === "array" && !Array.isArray(value)) {
    return { valid: false, reason: "Expected JSON array." };
  }
  return { valid: true };
}
function isTransientUpstreamError(err) {
  if (err instanceof HttpError) {
    return err.status === 502 || err.status === 503 || err.status === 504;
  }
  const status = typeof err?.status === "number" ? err.status : void 0;
  if (status === 502 || status === 503 || status === 504) return true;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return msg.includes("overloaded") || msg.includes("unavailable") || msg.includes("econnreset") || msg.includes("fetch failed");
}
function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function extractBearerToken(req) {
  const header = req.headers.authorization;
  const value = Array.isArray(header) ? header[0] : header;
  if (!value) return null;
  const match = value.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
}
async function authenticateRequest(req) {
  const token = extractBearerToken(req);
  if (!token) {
    throw new HttpError(401, "unauthorized", "Missing or invalid Authorization header.");
  }
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  if (!projectId) {
    throw new HttpError(
      500,
      "server_misconfigured",
      "FIREBASE_PROJECT_ID is not configured on the server."
    );
  }
  let payload;
  try {
    const verified = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      algorithms: ["RS256"]
    });
    payload = verified.payload;
  } catch {
    throw new HttpError(401, "unauthorized", "Invalid or expired Firebase ID token.");
  }
  const uid = typeof payload.sub === "string" ? payload.sub.trim() : "";
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const emailVerified = payload.email_verified === true;
  if (!uid || !email || !emailVerified) {
    throw new HttpError(403, "forbidden", "A verified Google account email is required.");
  }
  const allowedEmails = getAllowedEmails();
  if (allowedEmails.size > 0 && !allowedEmails.has(email)) {
    throw new HttpError(403, "forbidden", "This account is not authorized to use this studio instance.");
  }
  return { uid, email };
}
function checkRateLimit(uid) {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  if (rateBuckets.size > 500) {
    for (const [key, bucket2] of rateBuckets.entries()) {
      const kept = bucket2.timestamps.filter((t) => t > windowStart);
      if (kept.length === 0) {
        rateBuckets.delete(key);
      } else {
        bucket2.timestamps = kept;
      }
    }
  }
  const bucket = rateBuckets.get(uid) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => t > windowStart);
  if (bucket.timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1e3));
    rateBuckets.set(uid, bucket);
    return { allowed: false, retryAfterSeconds };
  }
  bucket.timestamps.push(now);
  rateBuckets.set(uid, bucket);
  return { allowed: true };
}
async function readJsonBody(req) {
  const rawContentLength = req.headers["content-length"];
  const contentLengthHeader = Array.isArray(rawContentLength) ? rawContentLength[0] : rawContentLength;
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      throw new HttpError(413, "payload_too_large", "Request body exceeds the 128 KB limit.");
    }
  }
  if (req.body !== void 0) {
    if (typeof req.body === "string") {
      if (Buffer2.byteLength(req.body, "utf8") > MAX_BODY_BYTES) {
        throw new HttpError(413, "payload_too_large", "Request body exceeds the 128 KB limit.");
      }
      try {
        return JSON.parse(req.body);
      } catch {
        throw new HttpError(400, "invalid_json", "Request body must be valid JSON.");
      }
    }
    if (Buffer2.isBuffer(req.body)) {
      if (req.body.byteLength > MAX_BODY_BYTES) {
        throw new HttpError(413, "payload_too_large", "Request body exceeds the 128 KB limit.");
      }
      try {
        return JSON.parse(req.body.toString("utf8"));
      } catch {
        throw new HttpError(400, "invalid_json", "Request body must be valid JSON.");
      }
    }
    const serialized = JSON.stringify(req.body);
    if (Buffer2.byteLength(serialized, "utf8") > MAX_BODY_BYTES) {
      throw new HttpError(413, "payload_too_large", "Request body exceeds the 128 KB limit.");
    }
    return req.body;
  }
  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer2.isBuffer(chunk) ? chunk : Buffer2.from(chunk, "utf8");
    totalBytes += buf.byteLength;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new HttpError(413, "payload_too_large", "Request body exceeds the 128 KB limit.");
    }
    chunks.push(buf);
  }
  if (chunks.length === 0) {
    throw new HttpError(400, "invalid_json", "Request body is required.");
  }
  try {
    return JSON.parse(Buffer2.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "invalid_json", "Request body must be valid JSON.");
  }
}
function isRateLimitError(err) {
  const status = typeof err?.status === "number" ? err.status : void 0;
  if (status === 429) return true;
  const message = err instanceof Error ? err.message : String(err);
  const lower = message.toLowerCase();
  return message.includes("RESOURCE_EXHAUSTED") || lower.includes("rate limit") || lower.includes("429");
}
function parseRetryAfterSeconds(err) {
  const raw = err?.headers?.["retry-after"];
  if (raw) {
    const asNum = Number(raw);
    if (Number.isFinite(asNum) && asNum > 0) return Math.min(300, Math.ceil(asNum));
  }
  return DEFAULT_RETRY_AFTER_SECONDS;
}
function withTimeout(promise, ms, controller) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      controller.abort();
      reject(new HttpError(504, "timeout", "AI request timed out. Try a smaller request."));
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
function buildGeminiInputAndSystem(task, system, messages) {
  const systemParts = [];
  if (system?.trim()) systemParts.push(system.trim());
  const nonSystemMessages = [];
  for (const msg of messages ?? []) {
    if (msg.role === "system") {
      if (msg.content.trim()) systemParts.push(msg.content.trim());
    } else {
      nonSystemMessages.push(msg);
    }
  }
  const systemInstruction = systemParts.length > 0 ? systemParts.join("\n\n") : void 0;
  if (nonSystemMessages.length === 0) {
    return { systemInstruction, input: task };
  }
  if (nonSystemMessages.length === 1 && nonSystemMessages[0].role === "user") {
    return { systemInstruction, input: nonSystemMessages[0].content };
  }
  const steps = nonSystemMessages.map((msg) => {
    if (msg.role === "tool" && msg.callId && msg.name) {
      return {
        type: "function_result",
        call_id: msg.callId,
        name: msg.name,
        result: msg.content
      };
    }
    if (msg.role === "assistant" || msg.role === "model") {
      return {
        type: "model_output",
        content: [{ type: "text", text: msg.content }]
      };
    }
    return {
      type: "user_input",
      content: [{ type: "text", text: msg.content }]
    };
  });
  return { systemInstruction, input: steps };
}
function extractGeminiUsage(rawUsage, model) {
  const usage = { provider: "gemini", model };
  if (!isPlainObject(rawUsage)) return usage;
  const inputTokens = typeof rawUsage.total_input_tokens === "number" ? rawUsage.total_input_tokens : typeof rawUsage.input_tokens === "number" ? rawUsage.input_tokens : void 0;
  const outputTokens = typeof rawUsage.total_output_tokens === "number" ? rawUsage.total_output_tokens : typeof rawUsage.output_tokens === "number" ? rawUsage.output_tokens : void 0;
  const totalTokens = typeof rawUsage.total_tokens === "number" ? rawUsage.total_tokens : inputTokens !== void 0 && outputTokens !== void 0 ? inputTokens + outputTokens : void 0;
  if (inputTokens !== void 0) usage.inputTokens = inputTokens;
  if (outputTokens !== void 0) usage.outputTokens = outputTokens;
  if (totalTokens !== void 0) usage.totalTokens = totalTokens;
  return usage;
}
async function callGemini(params) {
  const client = getGeminiClient(params.apiKey);
  const { systemInstruction, input } = buildGeminiInputAndSystem(
    params.task,
    params.system,
    params.messages
  );
  const geminiTools = params.tools && params.tools.length > 0 ? params.tools.map((tool) => ({
    type: "function",
    name: tool.name,
    ...tool.description ? { description: tool.description } : {},
    ...tool.parameters ? { parameters: tool.parameters } : {}
  })) : void 0;
  const requestPayload = {
    model: params.model,
    input,
    store: false
  };
  if (systemInstruction) requestPayload.system_instruction = systemInstruction;
  if (params.responseSchema) {
    requestPayload.response_format = {
      type: "text",
      mime_type: "application/json",
      schema: params.responseSchema
    };
  }
  if (geminiTools) {
    requestPayload.tools = geminiTools;
  }
  const interaction = await withTimeout(
    client.interactions.create(requestPayload),
    REQUEST_TIMEOUT_MS,
    params.controller
  );
  const text = (interaction.output_text ?? "").trim();
  const toolCalls = [];
  for (const step of interaction.steps ?? []) {
    if (step && typeof step === "object" && step.type === "function_call") {
      const callStep = step;
      if (typeof callStep.name === "string" && callStep.name.length > 0) {
        toolCalls.push({
          ...typeof callStep.id === "string" ? { id: callStep.id } : {},
          name: callStep.name,
          arguments: isPlainObject(callStep.arguments) ? callStep.arguments : {}
        });
      }
    }
  }
  if (!text && toolCalls.length === 0) {
    throw new HttpError(502, "empty_response", "The model returned an empty response. Please try again.");
  }
  const result = {
    usage: extractGeminiUsage(interaction.usage, params.model)
  };
  if (text) {
    result.text = text;
  }
  if (params.responseSchema && text) {
    let parsedJson;
    try {
      parsedJson = JSON.parse(text);
    } catch {
      throw new HttpError(502, "invalid_json", "AI returned malformed JSON. Please retry.");
    }
    const schemaCheck = validateJsonAgainstSchema(parsedJson, params.responseSchema);
    if (!schemaCheck.valid) {
      throw new HttpError(502, "invalid_json_schema", `AI response did not match expected format: ${schemaCheck.reason}`);
    }
    result.json = parsedJson;
  }
  if (toolCalls.length > 0) {
    result.toolCalls = toolCalls;
  }
  return result;
}
async function callGroqFallback(params) {
  const groqMessages = [];
  const systemParts = [];
  if (params.system?.trim()) systemParts.push(params.system.trim());
  if (params.responseSchema) {
    systemParts.push(
      `Respond ONLY with valid JSON matching this JSON Schema:
${JSON.stringify(params.responseSchema)}`
    );
  }
  if (systemParts.length > 0) {
    groqMessages.push({ role: "system", content: systemParts.join("\n\n") });
  }
  const supplied = params.messages ?? [];
  if (supplied.length === 0) {
    groqMessages.push({ role: "user", content: params.task });
  } else {
    for (const msg of supplied) {
      if (msg.role === "model") {
        groqMessages.push({ role: "assistant", content: msg.content });
      } else if (msg.role === "tool") {
        groqMessages.push({
          role: "tool",
          ...msg.callId ? { tool_call_id: msg.callId } : {},
          content: msg.content
        });
      } else {
        groqMessages.push({ role: msg.role, content: msg.content });
      }
    }
  }
  const body = {
    model: params.model,
    messages: groqMessages
  };
  if (params.responseSchema) {
    body.response_format = { type: "json_object" };
  }
  if (params.tools && params.tools.length > 0) {
    body.tools = params.tools.map((tool) => ({
      type: "function",
      function: {
        name: tool.name,
        ...tool.description ? { description: tool.description } : {},
        ...tool.parameters ? { parameters: tool.parameters } : {}
      }
    }));
  }
  const response = await withTimeout(
    fetch(GROQ_CHAT_COMPLETIONS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body),
      signal: params.controller.signal
    }),
    REQUEST_TIMEOUT_MS,
    params.controller
  );
  if (response.status === 429) {
    const retryHeader = response.headers.get("retry-after");
    const retryAfterSeconds = retryHeader && Number.isFinite(Number(retryHeader)) && Number(retryHeader) > 0 ? Math.min(300, Math.ceil(Number(retryHeader))) : DEFAULT_RETRY_AFTER_SECONDS;
    throw new HttpError(
      429,
      "rate_limited",
      "Rate limit reached on both primary and fallback AI providers. Please wait and retry.",
      { retryAfterSeconds }
    );
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const errMsg = data?.error?.message || `Fallback AI provider failed (${response.status}).`;
    throw new HttpError(response.status >= 400 && response.status < 600 ? response.status : 502, "provider_error", errMsg.slice(0, 220));
  }
  const choiceMessage = data?.choices?.[0]?.message;
  const text = typeof choiceMessage?.content === "string" ? choiceMessage.content.trim() : "";
  const toolCalls = [];
  for (const tc of choiceMessage?.tool_calls ?? []) {
    const name = tc.function?.name;
    if (!name) continue;
    let parsedArgs = {};
    if (typeof tc.function?.arguments === "string" && tc.function.arguments.trim()) {
      try {
        const parsed = JSON.parse(tc.function.arguments);
        if (isPlainObject(parsed)) parsedArgs = parsed;
      } catch {
        parsedArgs = {};
      }
    }
    toolCalls.push({
      ...tc.id ? { id: tc.id } : {},
      name,
      arguments: parsedArgs
    });
  }
  if (!text && toolCalls.length === 0) {
    throw new HttpError(502, "empty_response", "The fallback model returned an empty response. Please try again.");
  }
  const result = {
    usage: {
      ...typeof data?.usage?.prompt_tokens === "number" ? { inputTokens: data.usage.prompt_tokens } : {},
      ...typeof data?.usage?.completion_tokens === "number" ? { outputTokens: data.usage.completion_tokens } : {},
      ...typeof data?.usage?.total_tokens === "number" ? { totalTokens: data.usage.total_tokens } : {},
      provider: "groq",
      model: params.model
    }
  };
  if (text) {
    result.text = text;
  }
  if (params.responseSchema && text) {
    let parsedJson;
    try {
      parsedJson = JSON.parse(text);
    } catch {
      throw new HttpError(502, "invalid_json", "Fallback AI returned malformed JSON. Please retry.");
    }
    const schemaCheck = validateJsonAgainstSchema(parsedJson, params.responseSchema);
    if (!schemaCheck.valid) {
      throw new HttpError(502, "invalid_json_schema", `Fallback AI response did not match expected format: ${schemaCheck.reason}`);
    }
    result.json = parsedJson;
  }
  if (toolCalls.length > 0) {
    result.toolCalls = toolCalls;
  }
  return result;
}
async function handleAiRequest(req, res) {
  if (req.method !== "POST") {
    sendJson(res, 405, { error: "method_not_allowed", message: "Use POST for /api/ai." }, { Allow: "POST" });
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
          error: "rate_limited",
          retryAfterSeconds: rateCheck.retryAfterSeconds,
          message: `Too many AI requests. Please retry in ${rateCheck.retryAfterSeconds} seconds.`
        },
        { "Retry-After": String(rateCheck.retryAfterSeconds) }
      );
      return;
    }
    const rawBody = await readJsonBody(req);
    const parsed = AiRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      sendJson(res, 400, {
        error: "invalid_request",
        message: "Invalid AI request payload.",
        details: parsed.error.flatten()
      });
      return;
    }
    const { task, messages, system, responseSchema, tools } = parsed.data;
    if (responseSchema && JSON.stringify(responseSchema).length > MAX_SCHEMA_CHARS) {
      sendJson(res, 400, {
        error: "invalid_request",
        message: "responseSchema exceeds maximum allowed size."
      });
      return;
    }
    const model = resolveGeminiModel(parsed.data.model, process.env.MODEL_DEFAULT);
    if (!model) {
      sendJson(res, 400, {
        error: "invalid_model",
        message: "Requested AI model is not permitted on this server."
      });
      return;
    }
    const geminiKey = process.env.GEMINI_API_KEY?.trim() || "";
    const groqKey = process.env.GROQ_API_KEY?.trim() || "";
    if (!geminiKey && !groqKey) {
      sendJson(res, 503, {
        error: "server_misconfigured",
        message: "Neither GEMINI_API_KEY nor GROQ_API_KEY is configured on the server."
      });
      return;
    }
    if (geminiKey) {
      let lastError;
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
            controller: geminiController
          });
          sendJson(res, 200, result);
          return;
        } catch (err2) {
          lastError = err2;
          if (isRateLimitError(err2)) {
            break;
          }
          if (attempt < MAX_TRANSIENT_RETRIES && isTransientUpstreamError(err2)) {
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
        const groqModel2 = resolveGroqModel(process.env.GROQ_MODEL);
        if (groqKey && groqModel2) {
          const groqController2 = new AbortController();
          const fallbackResult = await callGroqFallback({
            apiKey: groqKey,
            model: groqModel2,
            task,
            system,
            messages,
            responseSchema,
            tools,
            controller: groqController2
          });
          sendJson(res, 200, fallbackResult);
          return;
        }
        const retryAfterSeconds = parseRetryAfterSeconds(err);
        const fallbackNote = groqKey && !groqModel2 ? " (Groq fallback skipped because GROQ_MODEL is missing or invalid.)" : "";
        sendJson(
          res,
          429,
          {
            error: "rate_limited",
            retryAfterSeconds,
            message: `AI rate limit reached. Please retry in ${retryAfterSeconds} seconds.${fallbackNote}`
          },
          { "Retry-After": String(retryAfterSeconds) }
        );
        return;
      }
      const status = typeof err?.status === "number" ? err.status : 500;
      const message = err instanceof Error ? err.message : String(err);
      if (status === 403 || status === 400 && message.includes("API_KEY")) {
        throw new HttpError(403, "provider_auth_error", "AI provider key error. Check GEMINI_API_KEY on the server.");
      }
      console.error("Gemini API error:", message);
      throw new HttpError(
        status >= 400 && status < 600 ? status : 500,
        "provider_error",
        `AI generation failed: ${message.slice(0, 220)}`
      );
    }
    const groqModel = resolveGroqModel(process.env.GROQ_MODEL);
    if (!groqModel) {
      sendJson(res, 503, {
        error: "missing_groq_model",
        message: "GROQ_MODEL must be explicitly set to a valid Groq model ID (never a Gemini model ID)."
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
      controller: groqController
    });
    sendJson(res, 200, groqResult);
  } catch (err) {
    if (err instanceof HttpError) {
      const extraHeaders = err.status === 429 && typeof err.extra?.retryAfterSeconds === "number" ? { "Retry-After": String(err.extra.retryAfterSeconds) } : void 0;
      sendJson(
        res,
        err.status,
        {
          error: err.code,
          message: err.message,
          ...err.extra ?? {}
        },
        extraHeaders
      );
      return;
    }
    const message = err instanceof Error ? err.message : "Unexpected server error.";
    console.error("Unexpected /api/ai error:", message);
    sendJson(res, 500, {
      error: "internal_error",
      message: "Unexpected AI server error. Please try again."
    });
  }
}

// api/notify.ts
import { z as z2 } from "zod";
var MAX_BODY_BYTES2 = 64 * 1024;
var RATE_LIMIT_WINDOW_MS2 = 6e4;
var RATE_LIMIT_MAX_REQUESTS2 = 15;
var OUTBOUND_TIMEOUT_MS = 1e4;
var ALLOWED_DISCORD_HOSTS = /* @__PURE__ */ new Set([
  "discord.com",
  "discordapp.com",
  "ptb.discord.com",
  "canary.discord.com"
]);
var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
var TELEGRAM_CHAT_ID_RE = /^(-?\d{5,20}|@[a-zA-Z0-9_]{5,64})$/;
var rateBuckets2 = /* @__PURE__ */ new Map();
var DigestItemSchema = z2.object({
  title: z2.string().trim().min(1).max(160),
  detail: z2.string().trim().max(240).optional(),
  category: z2.string().trim().max(40).optional(),
  urgency: z2.enum(["high", "medium", "low"]).optional()
});
var NotifyRequestSchema = z2.object({
  channel: z2.enum(["discord", "telegram", "email", "all"]),
  title: z2.string().trim().min(1).max(140),
  message: z2.string().trim().max(2e3).optional(),
  items: z2.array(DigestItemSchema).max(20).optional(),
  discordWebhookUrl: z2.string().trim().max(500).optional(),
  telegramChatId: z2.string().trim().max(80).optional(),
  emailTo: z2.string().trim().max(200).optional()
});
function sendJson2(res, status, body, extraHeaders) {
  if (res.writableEnded) return;
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (extraHeaders) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      res.setHeader(key, value);
    }
  }
  res.end(JSON.stringify(body));
}
function checkRateLimit2(uid) {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS2;
  if (rateBuckets2.size > 500) {
    for (const [key, timestamps] of rateBuckets2.entries()) {
      const active = timestamps.filter((t) => t > windowStart);
      if (active.length === 0) {
        rateBuckets2.delete(key);
      } else {
        rateBuckets2.set(key, active);
      }
    }
  }
  const kept = (rateBuckets2.get(uid) ?? []).filter((t) => t > windowStart);
  if (kept.length >= RATE_LIMIT_MAX_REQUESTS2) {
    const oldest = kept[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS2 - now) / 1e3));
    rateBuckets2.set(uid, kept);
    return { allowed: false, retryAfterSeconds };
  }
  kept.push(now);
  rateBuckets2.set(uid, kept);
  return { allowed: true };
}
function validateDiscordWebhookUrl(raw) {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return null;
    if (!ALLOWED_DISCORD_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    if (!parsed.pathname.startsWith("/api/webhooks/")) return null;
    if (parsed.username || parsed.password) return null;
    return parsed;
  } catch {
    return null;
  }
}
async function readNotifyJsonBody(req) {
  if (req.body !== void 0) {
    if (typeof req.body === "string") {
      if (Buffer.byteLength(req.body, "utf8") > MAX_BODY_BYTES2) {
        throw new HttpError(413, "payload_too_large", "Request body exceeds the 64 KB limit.");
      }
      try {
        return JSON.parse(req.body);
      } catch {
        throw new HttpError(400, "invalid_json", "Request body must be valid JSON.");
      }
    }
    if (Buffer.isBuffer(req.body)) {
      if (req.body.byteLength > MAX_BODY_BYTES2) {
        throw new HttpError(413, "payload_too_large", "Request body exceeds the 64 KB limit.");
      }
      try {
        return JSON.parse(req.body.toString("utf8"));
      } catch {
        throw new HttpError(400, "invalid_json", "Request body must be valid JSON.");
      }
    }
    if (Buffer.byteLength(JSON.stringify(req.body), "utf8") > MAX_BODY_BYTES2) {
      throw new HttpError(413, "payload_too_large", "Request body exceeds the 64 KB limit.");
    }
    return req.body;
  }
  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, "utf8");
    totalBytes += buf.byteLength;
    if (totalBytes > MAX_BODY_BYTES2) {
      throw new HttpError(413, "payload_too_large", "Request body exceeds the 64 KB limit.");
    }
    chunks.push(buf);
  }
  if (chunks.length === 0) {
    throw new HttpError(400, "invalid_json", "Request body is required.");
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "invalid_json", "Request body must be valid JSON.");
  }
}
function escapeHtml(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function formatPlainText(payload) {
  const lines = [payload.title];
  if (payload.message) lines.push("", payload.message);
  if (payload.items && payload.items.length > 0) {
    lines.push("");
    for (const item of payload.items) {
      const prefix = item.urgency === "high" ? "[!]" : "\u2022";
      const cat = item.category ? `[${item.category}] ` : "";
      lines.push(`${prefix} ${cat}${item.title}${item.detail ? ` \u2014 ${item.detail}` : ""}`);
    }
  }
  return lines.join("\n").slice(0, 3900);
}
async function fetchWithTimeout(url, init) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OUTBOUND_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
async function sendDiscord(payload, allowServerSecrets) {
  const userUrl = (payload.discordWebhookUrl || "").trim();
  const envUrl = (process.env.DISCORD_WEBHOOK_URL || "").trim();
  if (!userUrl && envUrl && !allowServerSecrets) {
    return {
      ok: false,
      skipped: true,
      message: "Server Discord webhook requires ALLOWED_EMAILS to be configured on the server."
    };
  }
  const rawUrl = userUrl || (allowServerSecrets ? envUrl : "");
  if (!rawUrl) {
    return {
      ok: false,
      skipped: true,
      message: "No Discord webhook URL provided. Paste one in Notification settings or set DISCORD_WEBHOOK_URL."
    };
  }
  const safeUrl = validateDiscordWebhookUrl(rawUrl);
  if (!safeUrl) {
    return {
      ok: false,
      message: "Invalid Discord webhook URL. It must start with https://discord.com/api/webhooks/."
    };
  }
  const fields = (payload.items ?? []).slice(0, 15).map((item) => ({
    name: `${item.urgency === "high" ? "\u{1F534} " : item.urgency === "medium" ? "\u{1F7E1} " : "\u{1F535} "}${item.category ? `[${item.category}] ` : ""}${item.title}`.slice(0, 250),
    value: (item.detail || "Action needed in Channel Studio").slice(0, 1e3),
    inline: false
  }));
  const body = {
    username: "Channel Studio",
    embeds: [
      {
        title: payload.title.slice(0, 250),
        description: (payload.message || "Live workspace alert digest").slice(0, 2e3),
        color: 2450411,
        ...fields.length > 0 ? { fields } : {},
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      }
    ]
  };
  try {
    const res = await fetchWithTimeout(safeUrl.toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      return {
        ok: false,
        message: `Discord rejected the webhook (${res.status}). Check that the webhook still exists.`
      };
    }
    return { ok: true, message: "Sent to Discord." };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error && err.name === "AbortError" ? "Discord webhook timed out." : "Could not reach Discord webhook."
    };
  }
}
async function sendTelegram(payload, allowServerSecrets) {
  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const chatId = (payload.telegramChatId || (allowServerSecrets ? process.env.TELEGRAM_CHAT_ID : "") || "").trim();
  if (!token) {
    return {
      ok: false,
      skipped: true,
      message: "TELEGRAM_BOT_TOKEN is not configured on the server. Add it in Settings > Secrets."
    };
  }
  if (!allowServerSecrets) {
    return {
      ok: false,
      skipped: true,
      message: "Server Telegram delivery requires ALLOWED_EMAILS to be configured on the server."
    };
  }
  if (!chatId || !TELEGRAM_CHAT_ID_RE.test(chatId)) {
    return {
      ok: false,
      message: "Enter a valid Telegram chat ID (numeric ID or @channelname)."
    };
  }
  const endpoint = `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`;
  try {
    const res = await fetchWithTimeout(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: formatPlainText(payload),
        disable_web_page_preview: true
      })
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      return {
        ok: false,
        message: data?.description ? `Telegram error: ${data.description.slice(0, 160)}` : `Telegram rejected the message (${res.status}).`
      };
    }
    return { ok: true, message: "Sent to Telegram." };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error && err.name === "AbortError" ? "Telegram request timed out." : "Could not reach Telegram Bot API."
    };
  }
}
async function sendEmail(payload, fallbackEmail, allowServerSecrets) {
  const apiKey = (process.env.RESEND_API_KEY || "").trim();
  const fromEmail = (process.env.NOTIFICATION_FROM_EMAIL || "").trim();
  const toEmail = (payload.emailTo || (allowServerSecrets ? process.env.NOTIFICATION_TO_EMAIL : "") || fallbackEmail || "").trim();
  if (!apiKey || !fromEmail) {
    return {
      ok: false,
      skipped: true,
      message: "RESEND_API_KEY and NOTIFICATION_FROM_EMAIL are not configured in Settings > Secrets."
    };
  }
  if (!allowServerSecrets) {
    return {
      ok: false,
      skipped: true,
      message: "Server email delivery requires ALLOWED_EMAILS to be configured on the server."
    };
  }
  if (!toEmail || !EMAIL_RE.test(toEmail)) {
    return {
      ok: false,
      message: "Enter a valid recipient email address."
    };
  }
  const itemsHtml = payload.items && payload.items.length > 0 ? `<ul style="padding-left:18px;margin:16px 0;">${payload.items.map(
    (item) => `<li style="margin:8px 0;"><strong>${escapeHtml(item.category ? `[${item.category}] ` : "")}${escapeHtml(item.title)}</strong>${item.detail ? `<br/><span style="color:#475569;font-size:13px;">${escapeHtml(item.detail)}</span>` : ""}</li>`
  ).join("")}</ul>` : "";
  const html = `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:600px;margin:0 auto;color:#0f172a;">
    <h2 style="margin:0 0 8px 0;font-size:20px;">${escapeHtml(payload.title)}</h2>
    ${payload.message ? `<p style="margin:0 0 12px 0;color:#334155;font-size:14px;">${escapeHtml(payload.message)}</p>` : ""}
    ${itemsHtml}
    <p style="margin-top:20px;font-size:12px;color:#64748b;">Sent from Channel Studio Notification Center</p>
  </div>`;
  try {
    const res = await fetchWithTimeout("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [toEmail],
        subject: payload.title.slice(0, 140),
        text: formatPlainText(payload),
        html
      })
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      return {
        ok: false,
        message: data?.message ? `Email provider error: ${data.message.slice(0, 160)}` : `Email delivery failed (${res.status}).`
      };
    }
    return { ok: true, message: `Email sent to ${toEmail}.` };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error && err.name === "AbortError" ? "Email request timed out." : "Could not reach email provider."
    };
  }
}
async function handleNotifyStatusRequest(req, res) {
  if (req.method !== "GET") {
    sendJson2(res, 405, { error: "method_not_allowed", message: "Use GET for /api/notify/status." }, { Allow: "GET" });
    return;
  }
  try {
    await authenticateRequest(req);
    const allowServerSecrets = getAllowedEmails().size > 0;
    sendJson2(res, 200, {
      serverAllowlistConfigured: allowServerSecrets,
      discordEnvConfigured: allowServerSecrets && Boolean(process.env.DISCORD_WEBHOOK_URL?.trim()),
      telegramEnvConfigured: allowServerSecrets && Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
      telegramChatIdEnvConfigured: allowServerSecrets && Boolean(process.env.TELEGRAM_CHAT_ID?.trim()),
      emailEnvConfigured: allowServerSecrets && Boolean(process.env.RESEND_API_KEY?.trim() && process.env.NOTIFICATION_FROM_EMAIL?.trim()),
      emailToEnvConfigured: allowServerSecrets && Boolean(process.env.NOTIFICATION_TO_EMAIL?.trim())
    });
  } catch (err) {
    if (err instanceof HttpError) {
      sendJson2(res, err.status, { error: err.code, message: err.message });
      return;
    }
    sendJson2(res, 500, { error: "internal_error", message: "Failed to check notification status." });
  }
}
async function handleNotifyRequest(req, res) {
  if (req.method !== "POST") {
    sendJson2(res, 405, { error: "method_not_allowed", message: "Use POST for /api/notify." }, { Allow: "POST" });
    return;
  }
  try {
    const user = await authenticateRequest(req);
    const rateCheck = checkRateLimit2(user.uid);
    if (!rateCheck.allowed) {
      sendJson2(
        res,
        429,
        {
          error: "rate_limited",
          retryAfterSeconds: rateCheck.retryAfterSeconds,
          message: `Too many notification requests. Retry in ${rateCheck.retryAfterSeconds}s.`
        },
        { "Retry-After": String(rateCheck.retryAfterSeconds) }
      );
      return;
    }
    const rawBody = await readNotifyJsonBody(req);
    const parsed = NotifyRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      sendJson2(res, 400, {
        error: "invalid_request",
        message: "Invalid notification payload."
      });
      return;
    }
    const allowServerSecrets = getAllowedEmails().size > 0;
    const payload = parsed.data;
    const targets = payload.channel === "all" ? ["discord", "telegram", "email"] : [payload.channel];
    const results = {};
    for (const target of targets) {
      if (target === "discord") {
        results.discord = await sendDiscord(payload, allowServerSecrets);
      } else if (target === "telegram") {
        results.telegram = await sendTelegram(payload, allowServerSecrets);
      } else if (target === "email") {
        results.email = await sendEmail(payload, user.email, allowServerSecrets);
      }
    }
    const outcomes = Object.values(results).filter((o) => Boolean(o));
    const deliveredCount = outcomes.filter((o) => o.ok).length;
    const ok = deliveredCount > 0;
    sendJson2(res, ok ? 200 : 400, {
      ok,
      deliveredCount,
      results,
      message: ok ? `Delivered to ${deliveredCount} channel${deliveredCount === 1 ? "" : "s"}.` : outcomes[0]?.message || "No delivery channel succeeded."
    });
  } catch (err) {
    if (err instanceof HttpError) {
      sendJson2(res, err.status, { error: err.code, message: err.message });
      return;
    }
    console.error("Unexpected /api/notify error:", err instanceof Error ? err.message : "error");
    sendJson2(res, 500, { error: "internal_error", message: "Failed to send notification." });
  }
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
if (!process.env.FIREBASE_PROJECT_ID) {
  try {
    const candidates = [
      path.resolve(__dirname, "firebase-applet-config.json"),
      path.resolve(process.cwd(), "firebase-applet-config.json")
    ];
    const configPath = candidates.find((p) => fs.existsSync(p));
    if (configPath) {
      const raw = JSON.parse(fs.readFileSync(configPath, "utf8"));
      if (typeof raw.projectId === "string" && raw.projectId.trim()) {
        process.env.FIREBASE_PROJECT_ID = raw.projectId.trim();
      }
    }
  } catch {
  }
}
var app = express();
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    aiConfigured: Boolean(process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY),
    notifyConfigured: Boolean(
      process.env.DISCORD_WEBHOOK_URL || process.env.TELEGRAM_BOT_TOKEN || process.env.RESEND_API_KEY && process.env.NOTIFICATION_FROM_EMAIL
    )
  });
});
app.use(
  "/api/ai",
  express.json({ limit: "128kb" }),
  (err, _req, res, next) => {
    if (!err) {
      next();
      return;
    }
    const status = err?.status;
    const type = err?.type;
    if (type === "entity.too.large" || status === 413) {
      res.status(413).json({
        error: "payload_too_large",
        message: "Request body exceeds the 128 KB limit."
      });
      return;
    }
    if (status === 400 || err instanceof SyntaxError) {
      res.status(400).json({
        error: "invalid_json",
        message: "Request body must be valid JSON."
      });
      return;
    }
    next(err);
  }
);
app.all("/api/ai", (req, res) => {
  void handleAiRequest(req, res);
});
app.get("/api/notify/status", (req, res) => {
  void handleNotifyStatusRequest(req, res);
});
app.use(
  "/api/notify",
  express.json({ limit: "64kb" }),
  (err, _req, res, next) => {
    if (!err) {
      next();
      return;
    }
    const status = err?.status;
    const type = err?.type;
    if (type === "entity.too.large" || status === 413) {
      res.status(413).json({
        error: "payload_too_large",
        message: "Request body exceeds the 64 KB limit."
      });
      return;
    }
    if (status === 400 || err instanceof SyntaxError) {
      res.status(400).json({
        error: "invalid_json",
        message: "Request body must be valid JSON."
      });
      return;
    }
    next(err);
  }
);
app.all("/api/notify", (req, res) => {
  void handleNotifyRequest(req, res);
});
var NO_HMR_VITE_CLIENT = `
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
  const port = Number(process.env.PORT || 3e3);
  const isProd = process.env.NODE_ENV === "production";
  const httpServer = http.createServer(app);
  const disableHmr = process.env.DISABLE_HMR === "true" || Boolean(process.env.APP_URL && process.env.APP_URL.includes(".run.app"));
  if (!isProd) {
    if (disableHmr) {
      app.get("/@vite/client", (_req, res) => {
        res.type("application/javascript").send(NO_HMR_VITE_CLIENT);
      });
    }
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ...disableHmr ? { ws: false } : {},
        watch: disableHmr ? null : {}
      },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distCandidates = [
      path.resolve(__dirname, "dist"),
      path.resolve(process.cwd(), "dist")
    ];
    const distDir = distCandidates.find((p) => fs.existsSync(p));
    if (distDir) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }
  httpServer.listen(port, "0.0.0.0", () => {
    console.log(`Channel Studio server listening on http://localhost:${port}`);
  });
}
start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
