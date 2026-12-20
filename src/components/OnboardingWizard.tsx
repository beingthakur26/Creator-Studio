import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  Database,
  Lightbulb,
  Loader2,
  Sparkles,
  Tv,
} from 'lucide-react';
import { useStudio } from '@/src/contexts/StudioContext';
import { loadDemoData } from '@/src/data/seedData';
import { CHANNEL_COLOR_PRESETS } from '@/src/lib/constants';
import { cn } from '@/src/lib/utils';

export function OnboardingWizard({ onDismiss }: { onDismiss: () => void }) {
  const { createChannel, openQuickAdd, refreshAll, notify } = useStudio();
  const navigate = useNavigate();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [niche, setNiche] = useState('');
  const [language, setLanguage] = useState('English');
  const [uploadsPerWeek, setUploadsPerWeek] = useState('2');
  const [color, setColor] = useState(CHANNEL_COLOR_PRESETS[0]);
  const [createdChannelId, setCreatedChannelId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLoadDemo() {
    setSeeding(true);
    setError(null);
    try {
      const result = await loadDemoData();
      await refreshAll();
      notify(`Loaded ${result.channels} sample channels and ${result.videos} ideas.`, 'success');
      onDismiss();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load demo workspace.');
    } finally {
      setSeeding(false);
    }
  }

  async function handleCreateFirstChannel(e: FormEvent) {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Enter a channel name.');
      return;
    }
    const cleanHandle = handle.trim() || `@${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '')}`;
    setSaving(true);
    setError(null);
    try {
      const created = await createChannel({
        name: cleanName.slice(0, 100),
        handle: cleanHandle.slice(0, 80),
        niche: niche.trim().slice(0, 120) || 'General creator content',
        language: language.trim().slice(0, 40) || 'English',
        color,
        status: 'active',
        uploadsPerWeek: Math.max(0, Math.min(28, Number(uploadsPerWeek) || 1)),
        uploadDays: [],
        stats: { subscribers: 0, totalViews: 0, videoCount: 0 },
      });
      setCreatedChannelId(created.id);
      setStep(3);
      notify(`Created "${created.name}".`, 'success');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create channel.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto py-8">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] shadow-sm overflow-hidden">
        {/* Progress bar */}
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <img src="/icon.svg" alt="" className="w-6 h-6 rounded-md" />
            <span className="font-display text-sm font-bold">Welcome to Channel Studio</span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-500">
            {[1, 2, 3].map((n) => (
              <span
                key={n}
                className={cn(
                  'w-6 h-1.5 rounded-full transition-colors',
                  step >= n ? 'bg-blue-600' : 'bg-slate-200 dark:bg-slate-800'
                )}
              />
            ))}
          </div>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          {step === 1 && (
            <div className="space-y-6">
              <div className="space-y-2">
                <h1 className="font-display text-2xl font-bold tracking-tight">
                  Your private multi-channel workspace
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Plan ideas, write versioned scripts, manage thumbnails, sync YouTube &amp; Google Drive, run post-publish reviews, and share read-only briefs with editors—all isolated to your Google account.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-1">
                  <Tv className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <p className="font-semibold">Unlimited channels</p>
                  <p className="text-slate-500 dark:text-slate-400">One calendar, pipeline, and bible per channel.</p>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-1">
                  <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <p className="font-semibold">AI script &amp; coach</p>
                  <p className="text-slate-500 dark:text-slate-400">Hook analyzer, Shorts finder, and post-mortem coach.</p>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-1">
                  <Bell className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <p className="font-semibold">Smart reminders</p>
                  <p className="text-slate-500 dark:text-slate-400">Browser, Discord, Telegram, and email digests.</p>
                </div>
              </div>

              {error && (
                <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  disabled={seeding}
                  onClick={() => void handleLoadDemo()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  {seeding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Database className="w-4 h-4" />}
                  {seeding ? 'Loading sample data…' : 'Explore with sample data'}
                </button>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                >
                  Create my first channel
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <form onSubmit={(e) => void handleCreateFirstChannel(e)} className="space-y-4">
              <div className="space-y-1">
                <h2 className="font-display text-xl font-bold tracking-tight">Create your first channel</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  You can connect your YouTube Channel ID and customize your Channel Bible anytime in Channel Settings.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="ob-name" className="block text-xs font-medium mb-1">
                    Channel name *
                  </label>
                  <input
                    id="ob-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Tech Explained"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="ob-handle" className="block text-xs font-medium mb-1">
                    Handle
                  </label>
                  <input
                    id="ob-handle"
                    type="text"
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                    placeholder="@techexplained"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="ob-niche" className="block text-xs font-medium mb-1">
                    Niche / topic
                  </label>
                  <input
                    id="ob-niche"
                    type="text"
                    value={niche}
                    onChange={(e) => setNiche(e.target.value)}
                    placeholder="e.g. Consumer tech reviews"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="ob-lang" className="block text-xs font-medium mb-1">
                    Primary language
                  </label>
                  <input
                    id="ob-lang"
                    type="text"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    placeholder="English"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium">Accent color</span>
                  <div className="flex items-center gap-2">
                    {CHANNEL_COLOR_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        aria-label={`Select color ${preset}`}
                        onClick={() => setColor(preset)}
                        style={{ backgroundColor: preset }}
                        className={cn(
                          'w-6 h-6 rounded-full transition-transform',
                          color === preset ? 'ring-2 ring-offset-2 ring-blue-500 scale-110' : 'opacity-80 hover:opacity-100'
                        )}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="ob-cadence" className="block text-xs font-medium mb-1">
                    Uploads / week
                  </label>
                  <input
                    id="ob-cadence"
                    type="number"
                    min={0}
                    max={28}
                    value={uploadsPerWeek}
                    onChange={(e) => setUploadsPerWeek(e.target.value)}
                    className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-1.5 text-sm font-mono"
                  />
                </div>
              </div>

              {error && (
                <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-4 py-2 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  {saving ? 'Creating…' : 'Create channel'}
                </button>
              </div>
            </form>
          )}

          {step === 3 && (
            <div className="space-y-5 text-center">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
              <div className="space-y-1">
                <h2 className="font-display text-2xl font-bold tracking-tight">Your studio is ready</h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Add your first video idea or jump straight into your new channel dashboard.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    onDismiss();
                    openQuickAdd(createdChannelId || undefined);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                >
                  <Lightbulb className="w-4 h-4" />
                  Add first idea
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDismiss();
                    if (createdChannelId) navigate(`/channel/${createdChannelId}/overview`);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Open channel overview
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
