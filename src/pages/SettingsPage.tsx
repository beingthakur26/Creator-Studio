import { useRef, useState, type ChangeEvent } from 'react';
import { Database, Download, Upload } from 'lucide-react';
import { PWAInstallButton } from '@/src/components/PWAInstallButton';
import { DataDangerZone } from '@/src/components/settings/DataDangerZone';
import { useAuth } from '@/src/contexts/AuthContext';
import { useStudio } from '@/src/contexts/StudioContext';
import { exportAllDataAsJson, importDataFromJson, type StudioExportBundle } from '@/src/data/exportImport';
import { loadDemoData } from '@/src/data/seedData';
import { useTheme, type ThemeMode } from '@/src/hooks/useTheme';
import { AI_MODELS, ALLOWED_EMAILS, IS_ALLOWLIST_CONFIGURED } from '@/src/lib/constants';
import { aiService } from '@/src/services/aiService';
import { youtubeService } from '@/src/services/youtubeService';

export function SettingsPage() {
  const { user } = useAuth();
  const { refreshAll, notify } = useStudio();
  const { mode, setMode } = useTheme();

  const [aiModel, setAiModel] = useState(aiService.getPreferredAiModel());
  const [seeding, setSeeding] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const ytStatus = youtubeService.getYouTubeKeyStatus();

  async function handleSeed() {
    setSeeding(true);
    try {
      const result = await loadDemoData();
      await refreshAll();
      notify(`Loaded ${result.channels} channels, ${result.videos} videos, and ${result.competitors} competitors.`, 'success');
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
      notify('Exported studio data as JSON.', 'success');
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
      const count = await importDataFromJson(parsed);
      await refreshAll();
      notify(`Imported ${count} records.`, 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Invalid JSON import file.', 'error');
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Account, AI preferences, backups, and demo data.
        </p>
      </div>

      {/* Profile & Allowlist */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-3">
        <h2 className="font-display text-sm font-semibold">Profile & access</h2>
        <div className="text-sm space-y-1">
          <p><span className="text-slate-500">Signed in:</span> {user?.displayName || 'Creator'} ({user?.email})</p>
          <p className="text-xs text-slate-500 leading-relaxed">
            {IS_ALLOWLIST_CONFIGURED
              ? `Allowlist active (${ALLOWED_EMAILS.length} email${ALLOWED_EMAILS.length === 1 ? '' : 's'} permitted via VITE_ALLOWED_EMAILS).`
              : 'VITE_ALLOWED_EMAILS is currently unset. Set it in your environment variables before public deployment to lock sign-in to your email.'}
          </p>
        </div>
      </section>

      {/* Appearance & PWA */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
        <h2 className="font-display text-sm font-semibold">Appearance & app</h2>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/70">
            {(['system', 'light', 'dark'] as ThemeMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize ${
                  mode === m ? 'bg-white dark:bg-[#13161C] shadow-sm text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          <PWAInstallButton />
        </div>
      </section>

      {/* AI Provider */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-3">
        <h2 className="font-display text-sm font-semibold">AI drafting</h2>
        <p className="text-xs text-slate-500">
          Powered server-side via the Gemini API. Every prompt automatically includes the active channel&apos;s bible, niche, and language.
        </p>
        <div className="max-w-sm">
          <label htmlFor="ai-model" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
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
              <option key={m.id} value={m.id}>{m.label}</option>
            ))}
          </select>
        </div>
      </section>

      {/* YouTube Data API status */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-2">
        <h2 className="font-display text-sm font-semibold">YouTube Data API (Phase 2)</h2>
        <p className="text-xs text-slate-500 leading-relaxed">{ytStatus.message}</p>
      </section>

      {/* Demo data & JSON Backup */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
        <h2 className="font-display text-sm font-semibold">Data & backup</h2>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeed()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Database className="w-4 h-4" />
            {seeding ? 'Loading…' : 'Load demo data'}
          </button>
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
    </div>
  );
}
