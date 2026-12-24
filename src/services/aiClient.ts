import type { AiTask, AiTaskContext } from '@/lib/ai/tasks';

export interface AiClientResponse {
  text: string;
  json?: unknown;
  provider: 'gemini' | 'groq';
  model: string;
}

export async function runAiTask(
  task: AiTask,
  context: AiTaskContext = {}
): Promise<AiClientResponse> {
  const res = await fetch('/api/ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ task, context }),
  });

  const payload = (await res.json().catch(() => ({}))) as Partial<AiClientResponse> & {
    message?: string;
  };

  if (!res.ok || !payload.text) {
    throw new Error(payload.message || `AI request failed (${res.status}).`);
  }

  return {
    text: payload.text,
    json: payload.json,
    provider: payload.provider ?? 'gemini',
    model: payload.model ?? 'gemini-3.5-flash-lite',
  };
}
