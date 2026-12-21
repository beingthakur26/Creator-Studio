import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  Gauge,
  Info,
  Keyboard,
  Loader2,
  Monitor,
  Moon,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Sun,
  Upload,
  XCircle,
} from 'lucide-react';
import { collection, getDocsFromServer, limit, query, where } from 'firebase/firestore';
import { PWAInstallButton } from '@/src/components/PWAInstallButton';
import { DataDangerZone } from '@/src/components/settings/DataDangerZone';
import { useAuth } from '@/src/contexts/AuthContext';
import { useStudio } from '@/src/contexts/StudioContext';
import {
  exportAllDataAsJson,
  importDataFromJsonDetailed,
  type StudioExportBundle,
} from '@/src/data/exportImport';
import { loadDemoData } from '@/src/data/seedData';
import { useTheme, type ThemeMode } from '@/src/hooks/useTheme';
import { AI_MODELS, ALLOWED_EMAILS, IS_ALLOWLIST_CONFIGURED } from '@/src/lib/constants';
import { db } from '@/src/lib/firebase';
import { aiService } from '@/src/services/aiService';
import {
  YOUTUBE_QUOTA_EVENT,
  youtubeService,
  type YouTubeDailyQuotaUsage,
} from '@/src/services/youtubeService';

type ConnectionState = 'idle' | 'testing' | 'pass' | 'fail';

interface ConnectionCheckResult {
  state: ConnectionState;
  message: string;
}

const CHANNEL_ID_PATTERN = /^UC[\w-]{22}$/;

const KEYBOARD_SHORTCUTS: { keys: string[]; label: string; description: string }[] = [
  {
    keys: ['N'],
    label: 'Quick add idea',
    description: 'Open the Quick Add modal for the active channel.',
  },
  {
    keys: ['/'],
    label: 'Focus search',
    description: 'Jump directly to the top search bar.',
  },
  {
    keys: ['G', 'D'],
    label: 'Go to dashboard',
    description: 'Press G then D within a second to return to All channels.',
  },
  {
    keys: ['Esc'],
    label: 'Close menu',
    description: 'Dismiss the open profile menu or popover.',
  },
];

const THEME_OPTIONS: { value: ThemeMode; label: string; Icon: typeof Monitor }[] = [
  { value: 'system', label: 'System', Icon: Monitor },
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
];

export function SettingsPage() {
  const { user, isAllowed } = useAuth();
  const { channels, refreshAll, notify } = useStudio();
  const { mode, setMode } = useTheme();

  const [aiModel, setAiModel] = useState(aiService.getPreferredAiModel());
  const [aiTest, setAiTest] = useState<ConnectionCheckResult>({
    state: 'idle',
    message: '',
  });

  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);
  const [firebaseCheck, setFirebaseCheck] = useState<ConnectionCheckResult>({
    state: 'idle',
    message: '',
  });
  const [youtubeCheck, setYoutubeCheck] = useState<ConnectionCheckResult>({
    state: 'idle',
    message: '',
  });
  const [geminiCheck, setGeminiCheck] = useState<ConnectionCheckResult>({
    state: 'idle',
    message: '',
  });

  const [quotaUsage, setQuotaUsage] = useState<YouTubeDailyQuotaUsage>(() =>
    youtubeService.getDailyQuotaUsage()
  );

  const [seeding, setSeeding] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const ytKeyStatus = youtubeService.getYouTubeKeyStatus();

  const testChannel = useMemo(
    () =>
      channels.find(
        (c) =>
          typeof c.youtubeChannelId === 'string' &&
          CHANNEL_ID_PATTERN.test(c.youtubeChannelId.trim())
      ),
    [channels]
  );

  useEffect(() => {
    const controller = new AbortController();
    aiService
      .checkAiHealth(controller.signal)
      .then((res) => setGeminiConfigured(res.aiConfigured))
      .catch(() => setGeminiConfigured(null));
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const syncQuota = () => setQuotaUsage(youtubeService.getDailyQuotaUsage());
    syncQuota();
    window.addEventListener(YOUTUBE_QUOTA_EVENT, syncQuota);
    window.addEventListener('storage', syncQuota);
    return () => {
      window.removeEventListener(YOUTUBE_QUOTA_EVENT, syncQuota);
      window.removeEventListener('storage', syncQuota);
    };
  }, []);

  async function handleTestAiSection() {
    setAiTest({ state: 'testing', message: `Sending prompt to ${aiModel}…` });
    const started = performance.now();
    try {
      const reply = await aiService.testAiConnection(aiModel);
      const ms = Math.round(performance.now() - started);
      setAiTest({
        state: 'pass',
        message: `${reply.trim()} (${ms} ms)`,
      });
    } catch (err: unknown) {
      setAiTest({
        state: 'fail',
        message: err instanceof Error ? err.message : 'AI test failed.',
      });
    }
  }

  async function handleTestFirebase() {
    if (!user?.uid) {
      setFirebaseCheck({
        state: 'fail',
        message: 'Fail — You are not signed in to Firebase Auth.',
      });
      return;
    }
    setFirebaseCheck({ state: 'testing', message: 'Reading one document from Firestore…' });
    const started = performance.now();
    try {
      const snap = await getDocsFromServer(
        query(collection(db, 'channels'), where('userId', '==', user.uid), limit(1))
      );
      const ms = Math.round(performance.now() - started);
      setFirebaseCheck({
        state: 'pass',
        message: `Pass — Connected to Firestore and read ${snap.size} document${snap.size === 1 ? '' : 's'} (${ms} ms).`,
      });
    } catch (err: unknown) {
      const detail = err instanceof Error ? err.message : 'Unknown Firestore error.';
      setFirebaseCheck({
        state: 'fail',
        message: `Fail — ${detail}`,
      });
    }
  }

  async function handleTestYouTube() {
    if (!ytKeyStatus.apiKeyConfigured) {
      setYoutubeCheck({
        state: 'fail',
        message: 'Fail — VITE_YOUTUBE_API_KEY is not configured in environment variables.',
      });
      return;
    }
    if (!testChannel?.youtubeChannelId) {
      setYoutubeCheck({
        state: 'fail',
        message:
          'Fail — No channel in your workspace has a valid YouTube channel ID (UC...). Link a channel first to run the 1-unit test.',
      });
      return;
    }
    setYoutubeCheck({
      state: 'testing',
      message: `Calling channels.list for ${testChannel.name} (1 quota unit)…`,
    });
    const started = performance.now();
    try {
      const res = await youtubeService.testYouTubeConnection(testChannel.youtubeChannelId);
      const ms = Math.round(performance.now() - started);
      setQuotaUsage(youtubeService.getDailyQuotaUsage());
      setYoutubeCheck({
        state: 'pass',
        message: `Pass — Resolved "${res.title}"${res.handle ? ` (${res.handle})` : ''} via channels.list in ${ms} ms (1 unit).`,
      });
    } catch (err: unknown) {
      setQuotaUsage(youtubeService.getDailyQuotaUsage());
      const detail = err instanceof Error ? err.message : 'YouTube API request failed.';
      setYoutubeCheck({
        state: 'fail',
        message: `Fail — ${detail}`,
      });
    }
  }

  async function handleTestGemini() {
    setGeminiCheck({
      state: 'testing',
      message: `Checking server health and sending test prompt to ${aiModel}…`,
    });
    const started = performance.now();
    try {
      const health = await aiService.checkAiHealth();
      setGeminiConfigured(health.aiConfigured);
      if (!health.aiConfigured) {
        setGeminiCheck({
          state: 'fail',
          message: 'Fail — GEMINI_API_KEY is not configured on the server.',
        });
        return;
      }
      const reply = await aiService.testAiConnection(aiModel);
      const ms = Math.round(performance.now() - started);
      setGeminiCheck({
        state: 'pass',
        message: `Pass — ${reply.trim()} (${ms} ms, ${aiModel}).`,
      });
    } catch (err: unknown) {
      const detail = err instanceof Error ? err.message : 'Gemini request failed.';
      setGeminiCheck({
        state: 'fail',
        message: `Fail — ${detail}`,
      });
    }
  }

  function handleResetQuotaEstimate() {
    youtubeService.resetDailyQuotaEstimate();
    setQuotaUsage(youtubeService.getDailyQuotaUsage());
    notify('Reset local YouTube quota estimate for today.', 'info');
  }

  async function handleSeed() {
    setSeeding(true);
    try {
      const result = await loadDemoData();
      await refreshAll();
      notify(
        `Loaded ${result.channels} channels, ${result.videos} videos, and ${result.competitors} competitors.`,
        'success'
      );
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to load demo data.', 'error');
    } finally {
      setSeeding(false);
    }
  }

  async function handleExport() {
    setExporting(true);
    try {
      const bundle = await exportAllDataAsJson();
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `channel-studio-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      notify('Exported all studio collections as JSON.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Export failed.', 'error');
    } finally {
      setExporting(false);
    }
  }

  async function handleImport(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<StudioExportBundle>;
      const report = await importDataFromJsonDetailed(parsed);
      await refreshAll();
      if (report.skippedCount > 0) {
        notify(
          `Imported ${report.importedCount} records (${report.skippedCount} skipped — check record IDs/fields).`,
          'info'
        );
      } else {
        notify(`Imported ${report.importedCount} records.`, 'success');
      }
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Invalid JSON import file.', 'error');
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const quotaPct = Math.min(100, (quotaUsage.used / quotaUsage.limit) * 100);
  const quotaBarColor =
    quotaPct >= 80
      ? 'bg-red-500'
      : quotaPct >= 50
      ? 'bg-amber-500'
      : 'bg-emerald-500';

  const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0';
  const buildDate = typeof __BUILD_DATE__ !== 'undefined' ? __BUILD_DATE__ : '—';

  const allowlistStatusLabel = IS_ALLOWLIST_CONFIGURED
    ? isAllowed
      ? 'Permitted'
      : 'Blocked'
    : 'Public (isolated)';

  const allowlistBadgeClass = IS_ALLOWLIST_CONFIGURED
    ? isAllowed
      ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
      : 'bg-red-500/12 text-red-700 dark:text-red-300 border-red-500/20'
    : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/20';

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Account access, appearance, AI defaults, connections, quota estimate, backups, and shortcuts.
        </p>
      </div>

      {/* 1. Profile and access */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-slate-500" />
          <h2 className="font-display text-sm font-semibold">Profile & access</h2>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div className="min-w-0">
            <dt className="text-xs text-slate-500 dark:text-slate-400">Name</dt>
            <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100 truncate">
              {user?.displayName || 'Creator'}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-slate-500 dark:text-slate-400">Email</dt>
            <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100 truncate">
              {user?.email || '—'}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-slate-500 dark:text-slate-400">Allowlist status</dt>
            <dd className="mt-1">
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-md border text-xs font-medium ${allowlistBadgeClass}`}
              >
                {allowlistStatusLabel}
              </span>
            </dd>
          </div>
        </dl>

        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          {IS_ALLOWLIST_CONFIGURED
            ? `Private allowlist active via VITE_ALLOWED_EMAILS (${ALLOWED_EMAILS.length} email${ALLOWED_EMAILS.length === 1 ? '' : 's'} permitted).`
            : 'Open to any verified Google account. Every user workspace is strictly isolated in Firestore by account ID. Set ALLOWED_EMAILS / VITE_ALLOWED_EMAILS anytime to switch back to invite-only.'}
        </p>
      </section>

      {/* 2. Appearance */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-sm font-semibold">Appearance</h2>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="radiogroup"
            aria-label="Color theme"
            className="inline-flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/70"
          >
            {THEME_OPTIONS.map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={mode === value}
                onClick={() => setMode(value)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  mode === value
                    ? 'bg-white dark:bg-[#13161C] shadow-sm text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>
          <PWAInstallButton />
        </div>
      </section>

      {/* 3. AI */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <h2 className="font-display text-sm font-semibold">AI</h2>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          Requests run server-side through the Gemini API. Every channel prompt automatically includes that channel&apos;s structured bible, niche, and language.
        </p>

        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="flex-1 max-w-sm">
            <label
              htmlFor="ai-model"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
            >
              Default model
            </label>
            <select
              id="ai-model"
              value={aiModel}
              onChange={(e) => {
                setAiModel(e.target.value);
                aiService.setPreferredAiModel(e.target.value);
                notify('Saved preferred AI model.', 'success');
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
            >
              {AI_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={aiTest.state === 'testing'}
            onClick={() => void handleTestAiSection()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {aiTest.state === 'testing' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            )}
            {aiTest.state === 'testing' ? 'Testing…' : 'Test AI'}
          </button>
        </div>

        {aiTest.state !== 'idle' && (
          <div
            role={aiTest.state === 'fail' ? 'alert' : 'status'}
            className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs leading-relaxed ${
              aiTest.state === 'pass'
                ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                : aiTest.state === 'fail'
                ? 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-200'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0D11] text-slate-600 dark:text-slate-300'
            }`}
          >
            {aiTest.state === 'pass' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : aiTest.state === 'fail' ? (
              <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <Loader2 className="w-4 h-4 shrink-0 mt-0.5 animate-spin" />
            )}
            <span className="break-words">{aiTest.message}</span>
          </div>
        )}
      </section>

      {/* 4. Connections */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
        <div>
          <h2 className="font-display text-sm font-semibold">Connections</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Verify live access to Firestore, the YouTube Data API, and the Gemini backend.
          </p>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
          <ConnectionRow
            name="Firebase Firestore"
            statusLabel={user ? 'Signed in' : 'Signed out'}
            statusTone={user ? 'ok' : 'warn'}
            description="Reads one owned channel document from the server to verify database connectivity and rules."
            result={firebaseCheck}
            onTest={() => void handleTestFirebase()}
          />

          <ConnectionRow
            name="YouTube API key"
            statusLabel={ytKeyStatus.apiKeyConfigured ? 'Configured' : 'Missing'}
            statusTone={ytKeyStatus.apiKeyConfigured ? 'ok' : 'missing'}
            description={
              testChannel
                ? `Runs one channels.list call (1 quota unit) using "${testChannel.name}".`
                : 'Runs one channels.list call (1 quota unit) using an existing linked channel ID from your data.'
            }
            result={youtubeCheck}
            onTest={() => void handleTestYouTube()}
          />

          <ConnectionRow
            name="Gemini API"
            statusLabel={
              geminiConfigured === null
                ? 'Checking…'
                : geminiConfigured
                ? 'Configured'
                : 'Missing'
            }
            statusTone={
              geminiConfigured === null
                ? 'neutral'
                : geminiConfigured
                ? 'ok'
                : 'missing'
            }
            description={`Checks /api/health and sends a tiny prompt using ${aiModel}.`}
            result={geminiCheck}
            onTest={() => void handleTestGemini()}
          />
        </div>
      </section>

      {/* 5. YouTube quota estimate */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gauge className="w-4 h-4 text-slate-500" />
            <h2 className="font-display text-sm font-semibold">YouTube quota estimate</h2>
          </div>
          <span className="inline-flex items-center px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-[11px] font-medium text-slate-600 dark:text-slate-300">
            Estimate for this browser
          </span>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {quotaUsage.used.toLocaleString()}{' '}
            <span className="text-sm font-normal text-slate-500 dark:text-slate-400">
              / {quotaUsage.limit.toLocaleString()} estimated units used today
            </span>
          </p>
          <button
            type="button"
            onClick={handleResetQuotaEstimate}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset estimate
          </button>
        </div>

        <div
          className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
          role="progressbar"
          aria-valuenow={quotaUsage.used}
          aria-valuemin={0}
          aria-valuemax={quotaUsage.limit}
          aria-label="Estimated YouTube API quota units used today"
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${quotaBarColor}`}
            style={{ width: `${quotaPct}%` }}
          />
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          Counted locally in this browser for {quotaUsage.date} (Pacific time). Tracks 1 unit per{' '}
          <span className="font-mono">channels.list</span>,{' '}
          <span className="font-mono">playlistItems.list</span>, and{' '}
          <span className="font-mono">videos.list</span> call. Requests from other browsers or devices are not included. YouTube&apos;s official daily quota resets at midnight Pacific time.
        </p>
      </section>

      {/* 6. Data and backup */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
        <div>
          <h2 className="font-display text-sm font-semibold">Data & backup</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Exports and imports all 13 collections: channels, videos, script versions, thumbnails, assets, competitors, competitor videos, channel snapshots, tasks, activity logs, channel notes (including repurposing links, templates &amp; sponsors), import batches, and video reviews.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            {exporting ? 'Exporting…' : 'Export JSON'}
          </button>
          <button
            type="button"
            disabled={importing}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <Upload className="w-4 h-4" />
            {importing ? 'Importing…' : 'Import JSON'}
          </button>
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeed()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Database className="w-4 h-4" />
            {seeding ? 'Loading…' : 'Load demo data'}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            onChange={(e) => void handleImport(e)}
            className="hidden"
          />
        </div>
      </section>

      <DataDangerZone />

      {/* 7. Keyboard shortcuts */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Keyboard className="w-4 h-4 text-slate-500" />
          <h2 className="font-display text-sm font-semibold">Keyboard shortcuts</h2>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {KEYBOARD_SHORTCUTS.map((item) => (
            <div
              key={item.label}
              className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm"
            >
              <div className="min-w-0">
                <p className="font-medium text-slate-900 dark:text-slate-100">{item.label}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{item.description}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {item.keys.map((key, idx) => (
                  <span key={`${item.label}-${key}`} className="inline-flex items-center gap-1">
                    {idx > 0 && <span className="text-[11px] text-slate-400">then</span>}
                    <kbd className="min-w-[1.75rem] px-2 py-1 text-center font-mono text-[11px] font-semibold rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D11] text-slate-700 dark:text-slate-200 shadow-xs">
                      {key}
                    </kbd>
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          Shortcuts are ignored while typing inside inputs, textareas, selects, or editable content.
        </p>
      </section>

      {/* 8. About */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Info className="w-4 h-4 text-slate-500" />
          <h2 className="font-display text-sm font-semibold">About</h2>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">App</dt>
            <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
              Channel Studio
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Version</dt>
            <dd className="mt-0.5 font-mono text-slate-900 dark:text-slate-100">
              v{appVersion}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Build date</dt>
            <dd className="mt-0.5 font-mono text-slate-900 dark:text-slate-100">
              {buildDate}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}

function ConnectionRow({
  name,
  statusLabel,
  statusTone,
  description,
  result,
  onTest,
}: {
  name: string;
  statusLabel: string;
  statusTone: 'ok' | 'warn' | 'missing' | 'neutral';
  description: string;
  result: ConnectionCheckResult;
  onTest: () => void;
}) {
  const badgeClasses =
    statusTone === 'ok'
      ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
      : statusTone === 'warn'
      ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/20'
      : statusTone === 'missing'
      ? 'bg-red-500/12 text-red-700 dark:text-red-300 border-red-500/20'
      : 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20';

  return (
    <div className="p-4 space-y-2.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-slate-900 dark:text-slate-100">{name}</span>
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium ${badgeClasses}`}
            >
              {statusLabel}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {description}
          </p>
        </div>
        <button
          type="button"
          disabled={result.state === 'testing'}
          onClick={onTest}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {result.state === 'testing' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          {result.state === 'testing' ? 'Testing…' : 'Test'}
        </button>
      </div>

      {result.state !== 'idle' && (
        <div
          role={result.state === 'fail' ? 'alert' : 'status'}
          className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed ${
            result.state === 'pass'
              ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
              : result.state === 'fail'
              ? 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-200'
              : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0D11] text-slate-600 dark:text-slate-300'
          }`}
        >
          {result.state === 'pass' ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          ) : result.state === 'fail' ? (
            <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          ) : (
            <Loader2 className="w-3.5 h-3.5 shrink-0 mt-0.5 animate-spin" />
          )}
          <span className="break-words">{result.message}</span>
        </div>
      )}
    </div>
  );
}
