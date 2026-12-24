'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  FolderOpen,
  Link2,
  RefreshCw,
  Sparkles,
  Unlink,
  XCircle,
} from 'lucide-react';
import { runAiTask } from '@/services/aiClient';

interface IntegrationStatus {
  oauthConfigured: boolean;
  aiConfigured: boolean;
  youtubeApiConfigured: boolean;
  connected: boolean;
  googleEmail: string | null;
  scopes: string[];
  driveConnected: boolean;
  youtubeConnected: boolean;
  rootFolderId: string | null;
  rootFolderUrl: string | null;
}

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  webViewLink?: string;
}

export default function SettingsPage() {
  const [status, setStatus] = useState<IntegrationStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiResult, setAiResult] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const [driveFiles, setDriveFiles] = useState<DriveFile[]>([]);
  const [loadingDrive, setLoadingDrive] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [oauthBanner, setOauthBanner] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const g = params.get('google');
    const detail = params.get('detail');
    if (g && g !== 'connected') {
      setOauthBanner(`Google OAuth notice (${g})${detail ? `: ${detail}` : ''}`);
    }
  }, []);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/integrations/google/status');
      if (res.ok) {
        const data = (await res.json()) as IntegrationStatus;
        setStatus(data);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleTestAi = async () => {
    setAiTesting(true);
    setAiResult(null);
    setAiError(null);
    try {
      const res = await runAiTask('connectionTest');
      setAiResult(`${res.text} (${res.provider}: ${res.model})`);
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'AI test failed.');
    } finally {
      setAiTesting(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    await fetch('/api/integrations/google/disconnect', { method: 'POST' });
    setDriveFiles([]);
    await loadStatus();
  };

  const handleListDrive = async () => {
    setLoadingDrive(true);
    setDriveError(null);
    try {
      const res = await fetch('/api/integrations/drive/files');
      const data = (await res.json().catch(() => ({}))) as {
        files?: DriveFile[];
        message?: string;
      };
      if (!res.ok) {
        setDriveError(data.message || 'Could not list Google Drive files.');
        return;
      }
      setDriveFiles(data.files ?? []);
    } finally {
      setLoadingDrive(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-line-subtle pb-5">
        <Link
          href="/"
          className="mb-3 inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-fg-secondary transition-colors hover:text-fg"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Workspace
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-fg-secondary">
          Gemini AI, Google Drive, and YouTube integrations (kept separate from your Supabase login).
        </p>
      </div>

      {oauthBanner ? (
        <p className="rounded-xl border border-[var(--cs-danger)]/40 bg-[var(--cs-danger-soft)] px-4 py-2.5 text-xs text-fg">
          {oauthBanner}
        </p>
      ) : null}

      {loading ? (
        <div className="space-y-4" aria-busy="true">
          <div className="h-36 animate-pulse rounded-2xl border border-line-subtle bg-surface" />
          <div className="h-44 animate-pulse rounded-2xl border border-line-subtle bg-surface" />
        </div>
      ) : (
        <div className="space-y-5">
          {/* Gemini AI Card */}
          <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-fg">Gemini AI</h2>
                  <p className="mt-0.5 text-xs text-fg-secondary">
                    Powers script drafting, script analysis, titles, and competitor outlier explanations.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleTestAi()}
                disabled={aiTesting}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground hover:bg-accent-hover disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${aiTesting ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {aiTesting ? 'Testing…' : 'Test Gemini'}
              </button>
            </div>

            <div className="mt-4 flex items-center gap-2 font-mono text-xs">
              {status?.aiConfigured ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-500">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  GEMINI_API_KEY configured on server
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-fg-muted">
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  GEMINI_API_KEY not set in next-app/.env.local
                </span>
              )}
            </div>

            {aiResult ? (
              <p className="mt-3 rounded-xl border border-accent/40 bg-accent-soft px-3.5 py-2 text-xs text-fg">
                {aiResult}
              </p>
            ) : null}
            {aiError ? (
              <p className="mt-3 rounded-xl border border-[var(--cs-danger)]/40 bg-[var(--cs-danger-soft)] px-3.5 py-2 text-xs text-fg">
                {aiError}
              </p>
            ) : null}
          </section>

          {/* Google Drive & YouTube OAuth Card */}
          <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <Link2 className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-fg">
                    Google Drive &amp; YouTube OAuth
                  </h2>
                  <p className="mt-0.5 text-xs text-fg-secondary">
                    Refresh tokens are encrypted server-side in Supabase and never exposed to the browser.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {status?.connected ? (
                  <>
                    <a
                      href="/api/integrations/google/start?scope=all"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-fg hover:bg-surface-elevated"
                    >
                      Reconnect
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleDisconnectGoogle()}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--cs-danger)]/40 bg-[var(--cs-danger-soft)] px-3 py-1.5 text-xs font-medium text-[var(--cs-danger)]"
                    >
                      <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
                      Disconnect
                    </button>
                  </>
                ) : (
                  <a
                    href="/api/integrations/google/start?scope=all"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground hover:bg-accent-hover"
                  >
                    Connect Google (Drive + YouTube)
                  </a>
                )}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-line-subtle bg-canvas p-3">
                <p className="font-mono text-[11px] uppercase text-fg-muted">OAuth Status</p>
                <p className="mt-1 text-xs font-medium text-fg">
                  {status?.connected
                    ? `Connected (${status.googleEmail ?? 'Google account'})`
                    : status?.oauthConfigured
                      ? 'Not connected'
                      : 'GOOGLE_CLIENT_ID / SECRET not set'}
                </p>
              </div>
              <div className="rounded-xl border border-line-subtle bg-canvas p-3">
                <p className="font-mono text-[11px] uppercase text-fg-muted">Google Drive</p>
                <p className="mt-1 text-xs font-medium text-fg">
                  {status?.driveConnected ? 'Authorized' : 'Not authorized'}
                </p>
              </div>
              <div className="rounded-xl border border-line-subtle bg-canvas p-3">
                <p className="font-mono text-[11px] uppercase text-fg-muted">YouTube Data API</p>
                <p className="mt-1 text-xs font-medium text-fg">
                  {status?.youtubeApiConfigured
                    ? 'Server API key configured'
                    : 'YOUTUBE_API_KEY not set'}
                </p>
              </div>
            </div>

            {status?.driveConnected ? (
              <div className="mt-4 space-y-3 border-t border-line-subtle pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line-subtle bg-canvas px-3.5 py-2.5">
                  <div>
                    <p className="font-mono text-[11px] uppercase text-fg-muted">
                      Root Creator Studio Folder
                    </p>
                    <p className="text-xs text-fg-secondary">
                      {status.rootFolderUrl
                        ? 'Google Drive / Creator Studio / Channels'
                        : 'Not initialized yet'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {status.rootFolderUrl ? (
                      <a
                        href={status.rootFolderUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-lg border border-accent/40 bg-accent-soft px-3 py-1.5 text-xs font-medium text-accent hover:bg-accent/20"
                      >
                        Open Root Folder
                      </a>
                    ) : null}
                    <button
                      type="button"
                      onClick={async () => {
                        setDriveError(null);
                        const res = await fetch('/api/integrations/drive/ensure-root', {
                          method: 'POST',
                        });
                        const data = (await res.json().catch(() => ({}))) as { message?: string };
                        if (!res.ok) {
                          setDriveError(data.message || 'Failed to initialize root folder.');
                          return;
                        }
                        await loadStatus();
                      }}
                      className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-fg hover:bg-surface-elevated"
                    >
                      {status.rootFolderUrl ? 'Verify Folder' : 'Setup Root Folder'}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-fg">
                    <FolderOpen className="h-4 w-4 text-accent" aria-hidden="true" />
                    Google Drive Read Check
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleListDrive()}
                    disabled={loadingDrive}
                    className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-fg hover:bg-surface-elevated"
                  >
                    {loadingDrive ? 'Listing…' : 'List Recent Files'}
                  </button>
                </div>
                {driveError ? (
                  <p className="mt-2 text-xs text-[var(--cs-danger)]">{driveError}</p>
                ) : null}
                {driveFiles.length > 0 ? (
                  <ul className="mt-3 space-y-1.5">
                    {driveFiles.slice(0, 6).map((f) => (
                      <li
                        key={f.id}
                        className="flex items-center justify-between rounded-lg border border-line-subtle bg-canvas px-3 py-2 text-xs"
                      >
                        <span className="truncate font-medium text-fg">{f.name}</span>
                        {f.webViewLink ? (
                          <a
                            href={f.webViewLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono text-[11px] text-accent hover:underline"
                          >
                            Open
                          </a>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}
