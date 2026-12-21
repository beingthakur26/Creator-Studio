import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { handleAiRequest } from './api/ai.ts';
import { handleNotifyRequest, handleNotifyStatusRequest } from './api/notify.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// For local/AI Studio preview when FIREBASE_PROJECT_ID isn't explicitly set in env,
// seed it from the provisioned firebase-applet-config.json (api/ai.ts itself stays strictly env-driven).
if (!process.env.FIREBASE_PROJECT_ID) {
  try {
    const candidates = [
      path.resolve(__dirname, 'firebase-applet-config.json'),
      path.resolve(process.cwd(), 'firebase-applet-config.json'),
    ];
    const configPath = candidates.find((p) => fs.existsSync(p));
    if (configPath) {
      const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
      if (typeof raw.projectId === 'string' && raw.projectId.trim()) {
        process.env.FIREBASE_PROJECT_ID = raw.projectId.trim();
      }
    }
  } catch {
    // Leave unset so /api/ai reports the missing configuration clearly.
  }
}

const app = express();

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    aiConfigured: Boolean(process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY),
    notifyConfigured: Boolean(
      process.env.DISCORD_WEBHOOK_URL ||
      process.env.TELEGRAM_BOT_TOKEN ||
      (process.env.RESEND_API_KEY && process.env.NOTIFICATION_FROM_EMAIL)
    ),
  });
});

app.use(
  '/api/ai',
  express.json({ limit: '128kb' }),
  (err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (!err) {
      next();
      return;
    }
    const status = (err as { status?: number; type?: string })?.status;
    const type = (err as { type?: string })?.type;
    if (type === 'entity.too.large' || status === 413) {
      res.status(413).json({
        error: 'payload_too_large',
        message: 'Request body exceeds the 128 KB limit.',
      });
      return;
    }
    if (status === 400 || err instanceof SyntaxError) {
      res.status(400).json({
        error: 'invalid_json',
        message: 'Request body must be valid JSON.',
      });
      return;
    }
    next(err);
  }
);

app.all('/api/ai', (req: Request, res: Response) => {
  void handleAiRequest(req, res);
});

app.get('/api/notify/status', (req: Request, res: Response) => {
  void handleNotifyStatusRequest(req, res);
});

app.use(
  '/api/notify',
  express.json({ limit: '64kb' }),
  (err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (!err) {
      next();
      return;
    }
    const status = (err as { status?: number; type?: string })?.status;
    const type = (err as { type?: string })?.type;
    if (type === 'entity.too.large' || status === 413) {
      res.status(413).json({
        error: 'payload_too_large',
        message: 'Request body exceeds the 64 KB limit.',
      });
      return;
    }
    if (status === 400 || err instanceof SyntaxError) {
      res.status(400).json({
        error: 'invalid_json',
        message: 'Request body must be valid JSON.',
      });
      return;
    }
    next(err);
  }
);

app.all('/api/notify', (req: Request, res: Response) => {
  void handleNotifyRequest(req, res);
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
    const distCandidates = [
      path.resolve(__dirname, 'dist'),
      path.resolve(process.cwd(), 'dist'),
    ];
    const distDir = distCandidates.find((p) => fs.existsSync(p));
    if (distDir) {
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
