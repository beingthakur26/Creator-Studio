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
import {
  Badge,
  Button,
  Card,
  SectionHeader,
  Select,
  type BadgeVariant,
} from '@/src/components/ui/Primitives';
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
import { cn } from '@/src/lib/utils';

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
      notify('Exported all 14 studio collections as JSON.', 'success');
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
    quotaPct >= 80 ? 'bg-danger' : quotaPct >= 50 ? 'bg-warning' : 'bg-success';

  const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0';
  const buildDate = typeof __BUILD_DATE__ !== 'undefined' ? __BUILD_DATE__ : '—';

  const allowlistStatusLabel = IS_ALLOWLIST_CONFIGURED
    ? isAllowed
      ? 'Permitted'
      : 'Blocked'
    : 'Public (isolated)';

  const allowlistVariant: BadgeVariant = IS_ALLOWLIST_CONFIGURED
    ? isAllowed
      ? 'success'
      : 'error'
    : 'success';

  return (
    <div className="max-w-3xl space-y-6">
      <SectionHeader
        size="page"
        title="Settings"
        description="Account access, appearance, AI defaults, connections, quota estimate, backups, and shortcuts."
      />

      {/* 1. Profile & access */}
      <Card padding="md" className="space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-fg-secondary" aria-hidden="true" />
          <h2 className="cs-card-title">Profile &amp; access</h2>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div className="min-w-0">
            <dt className="text-xs text-fg-secondary">Name</dt>
            <dd className="mt-0.5 font-medium text-fg truncate">
              {user?.displayName || 'Creator'}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-fg-secondary">Email</dt>
            <dd className="mt-0.5 font-mono text-xs text-fg truncate">
              {user?.email || '—'}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-fg-secondary">Allowlist status</dt>
            <dd className="mt-1">
              <Badge variant={allowlistVariant} size="sm">
                {allowlistStatusLabel}
              </Badge>
            </dd>
          </div>
        </dl>

        <p className="text-xs text-fg-secondary leading-relaxed">
          {IS_ALLOWLIST_CONFIGURED
            ? `Private allowlist active via VITE_ALLOWED_EMAILS (${ALLOWED_EMAILS.length} email${ALLOWED_EMAILS.length === 1 ? '' : 's'} permitted).`
            : 'Open to any verified Google account. Every user workspace is strictly isolated in Firestore by account ID. Set ALLOWED_EMAILS / VITE_ALLOWED_EMAILS anytime to switch back to invite-only.'}
        </p>
      </Card>

      {/* 2. Appearance */}
      <Card padding="md" className="space-y-4">
        <h2 className="cs-card-title">Appearance</h2>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="radiogroup"
            aria-label="Color theme"
            className="inline-flex items-center gap-1 p-1 rounded-[var(--cs-radius-button)] bg-surface-secondary border border-line-subtle"
          >
            {THEME_OPTIONS.map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={mode === value}
                onClick={() => setMode(value)}
                className={cn(
                  'inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-[var(--cs-radius-sm)] transition-colors',
                  mode === value
                    ? 'bg-surface shadow-[var(--cs-shadow-xs)] text-fg'
                    : 'text-fg-secondary hover:text-fg'
                )}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
          <PWAInstallButton />
        </div>
      </Card>

      {/* 3. AI */}
      <Card padding="md" className="space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-accent" aria-hidden="true" />
          <h2 className="cs-card-title">AI</h2>
        </div>
        <p className="text-xs text-fg-secondary leading-relaxed">
          Requests run server-side through the Gemini API. Every channel prompt automatically includes that channel&apos;s structured bible, niche, and language.
        </p>

        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <Select
            id="ai-model"
            label="Default model"
            wrapperClassName="flex-1 max-w-sm"
            value={aiModel}
            onChange={(e) => {
              setAiModel(e.target.value);
              aiService.setPreferredAiModel(e.target.value);
              notify('Saved preferred AI model.', 'success');
            }}
          >
            {AI_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </Select>

          <Button
            variant="outline"
            loading={aiTest.state === 'testing'}
            onClick={() => void handleTestAiSection()}
            leftIcon={<Sparkles className="w-4 h-4 text-accent" aria-hidden="true" />}
          >
            {aiTest.state === 'testing' ? 'Testing…' : 'Test AI'}
          </Button>
        </div>

        {aiTest.state !== 'idle' && (
          <div
            role={aiTest.state === 'fail' ? 'alert' : 'status'}
            className={cn(
              'flex items-start gap-2 rounded-[var(--cs-radius-button)] border px-3 py-2.5 text-xs leading-relaxed',
              aiTest.state === 'pass'
                ? 'border-[var(--cs-success-border)] bg-success-soft text-success-text'
                : aiTest.state === 'fail'
                ? 'border-[var(--cs-error-border)] bg-danger-soft text-danger-text'
                : 'border-line bg-surface-secondary text-fg-secondary'
            )}
          >
            {aiTest.state === 'pass' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            ) : aiTest.state === 'fail' ? (
              <XCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <Loader2 className="w-4 h-4 shrink-0 mt-0.5 animate-spin" aria-hidden="true" />
            )}
            <span className="break-words">{aiTest.message}</span>
          </div>
        )}
      </Card>

      {/* 4. Connections */}
      <Card padding="md" className="space-y-4">
        <div>
          <h2 className="cs-card-title">Connections</h2>
          <p className="mt-1 text-xs text-fg-secondary">
            Verify live access to Firestore, the YouTube Data API, and the Gemini backend.
          </p>
        </div>

        <div className="divide-y divide-line-subtle rounded-[var(--cs-radius-button)] border border-line">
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
      </Card>

      {/* 5. YouTube quota estimate */}
      <Card padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gauge className="w-4 h-4 text-fg-secondary" aria-hidden="true" />
            <h2 className="cs-card-title">YouTube quota estimate</h2>
          </div>
          <Badge variant="default" size="sm">
            Estimate for this browser
          </Badge>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-mono text-lg font-medium tabular-nums text-fg">
            {quotaUsage.used.toLocaleString()}{' '}
            <span className="text-sm font-normal text-fg-secondary">
              / {quotaUsage.limit.toLocaleString()} estimated units used today
            </span>
          </p>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleResetQuotaEstimate}
            leftIcon={<RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />}
          >
            Reset estimate
          </Button>
        </div>

        <div
          className="h-2 rounded-full bg-surface-secondary overflow-hidden"
          role="progressbar"
          aria-valuenow={quotaUsage.used}
          aria-valuemin={0}
          aria-valuemax={quotaUsage.limit}
          aria-label="Estimated YouTube API quota units used today"
        >
          <div
            className={cn('h-full rounded-full transition-all duration-300', quotaBarColor)}
            style={{ width: `${quotaPct}%` }}
          />
        </div>

        <p className="text-xs text-fg-secondary leading-relaxed">
          Counted locally in this browser for {quotaUsage.date} (Pacific time). Tracks 1 unit per{' '}
          <span className="font-mono">channels.list</span>,{' '}
          <span className="font-mono">playlistItems.list</span>, and{' '}
          <span className="font-mono">videos.list</span> call. Requests from other browsers or devices are not included. YouTube&apos;s official daily quota resets at midnight Pacific time.
        </p>
      </Card>

      {/* 6. Data & backup */}
      <Card padding="md" className="space-y-4">
        <div>
          <h2 className="cs-card-title">Data &amp; backup</h2>
          <p className="mt-1 text-xs text-fg-secondary leading-relaxed">
            Exports and imports all 14 collections: channels, videos, script versions, thumbnails, assets, competitors, competitor videos, channel snapshots, tasks, activity logs, channel notes (including repurposing links, templates &amp; sponsors), import batches, video reviews, and shared links.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Button
            variant="outline"
            loading={exporting}
            onClick={() => void handleExport()}
            leftIcon={<Download className="w-4 h-4" aria-hidden="true" />}
          >
            {exporting ? 'Exporting…' : 'Export JSON'}
          </Button>
          <Button
            variant="outline"
            loading={importing}
            onClick={() => fileRef.current?.click()}
            leftIcon={<Upload className="w-4 h-4" aria-hidden="true" />}
          >
            {importing ? 'Importing…' : 'Import JSON'}
          </Button>
          <Button
            variant="primary"
            loading={seeding}
            onClick={() => void handleSeed()}
            leftIcon={<Database className="w-4 h-4" aria-hidden="true" />}
          >
            {seeding ? 'Loading…' : 'Load demo data'}
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            onChange={(e) => void handleImport(e)}
            className="hidden"
          />
        </div>
      </Card>

      <DataDangerZone />

      {/* 7. Keyboard shortcuts */}
      <Card padding="md" className="space-y-3">
        <div className="flex items-center gap-2">
          <Keyboard className="w-4 h-4 text-fg-secondary" aria-hidden="true" />
          <h2 className="cs-card-title">Keyboard shortcuts</h2>
        </div>

        <div className="divide-y divide-line-subtle">
          {KEYBOARD_SHORTCUTS.map((item) => (
            <div
              key={item.label}
              className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm"
            >
              <div className="min-w-0">
                <p className="font-medium text-fg">{item.label}</p>
                <p className="text-xs text-fg-secondary">{item.description}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {item.keys.map((key, idx) => (
                  <span key={`${item.label}-${key}`} className="inline-flex items-center gap-1">
                    {idx > 0 && <span className="text-[11px] text-fg-muted">then</span>}
                    <kbd className="min-w-[1.75rem] px-2 py-1 text-center font-mono text-[11px] font-medium rounded-[var(--cs-radius-xs)] border border-line bg-surface-secondary text-fg">
                      {key}
                    </kbd>
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>

        <p className="text-xs text-fg-muted">
          Shortcuts are ignored while typing inside inputs, textareas, selects, or editable content.
        </p>
      </Card>

      {/* 8. About */}
      <Card padding="md" className="space-y-3">
        <div className="flex items-center gap-2">
          <Info className="w-4 h-4 text-fg-secondary" aria-hidden="true" />
          <h2 className="cs-card-title">About</h2>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div>
            <dt className="text-xs text-fg-secondary">App</dt>
            <dd className="mt-0.5 font-medium text-fg">Channel Studio</dd>
          </div>
          <div>
            <dt className="text-xs text-fg-secondary">Version</dt>
            <dd className="mt-0.5 font-mono text-fg">v{appVersion}</dd>
          </div>
          <div>
            <dt className="text-xs text-fg-secondary">Build date</dt>
            <dd className="mt-0.5 font-mono text-fg">{buildDate}</dd>
          </div>
        </dl>
      </Card>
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
  const variant: BadgeVariant =
    statusTone === 'ok'
      ? 'success'
      : statusTone === 'warn'
      ? 'warning'
      : statusTone === 'missing'
      ? 'error'
      : 'default';

  return (
    <div className="p-4 space-y-2.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-fg">{name}</span>
            <Badge variant={variant} size="sm">
              {statusLabel}
            </Badge>
          </div>
          <p className="text-xs text-fg-secondary leading-relaxed">{description}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          loading={result.state === 'testing'}
          onClick={onTest}
        >
          {result.state === 'testing' ? 'Testing…' : 'Test'}
        </Button>
      </div>

      {result.state !== 'idle' && (
        <div
          role={result.state === 'fail' ? 'alert' : 'status'}
          className={cn(
            'flex items-start gap-2 rounded-[var(--cs-radius-button)] border px-3 py-2 text-xs leading-relaxed',
            result.state === 'pass'
              ? 'border-[var(--cs-success-border)] bg-success-soft text-success-text'
              : result.state === 'fail'
              ? 'border-[var(--cs-error-border)] bg-danger-soft text-danger-text'
              : 'border-line bg-surface-secondary text-fg-secondary'
          )}
        >
          {result.state === 'pass' ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          ) : result.state === 'fail' ? (
            <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <Loader2 className="w-3.5 h-3.5 shrink-0 mt-0.5 animate-spin" aria-hidden="true" />
          )}
          <span className="break-words">{result.message}</span>
        </div>
      )}
    </div>
  );
}
