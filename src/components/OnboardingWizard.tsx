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

  const fieldClass =
    'w-full rounded-[var(--cs-radius-input)] border border-line bg-surface px-3 py-2 text-sm text-fg placeholder:text-fg-muted hover:border-line-strong focus:border-[var(--cs-focus-ring)] focus:outline-none focus-visible:outline-2 focus-visible:outline-[var(--cs-focus-ring)] transition-colors';

  return (
    <div className="max-w-2xl mx-auto py-8">
      <div className="rounded-[var(--cs-radius-card)] border border-line bg-surface shadow-[var(--cs-shadow-sm)] overflow-hidden">
        {/* Progress bar */}
        <div className="px-6 py-4 border-b border-line-subtle flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <img src="/icon.svg" alt="" className="w-6 h-6 rounded-[6px] border border-line-subtle" />
            <span className="font-display text-sm font-semibold text-fg">Welcome to Channel Studio</span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] font-mono text-fg-muted" aria-label={`Step ${step} of 3`}>
            {[1, 2, 3].map((n) => (
              <span
                key={n}
                className={cn(
                  'w-6 h-1.5 rounded-full transition-colors',
                  step >= n ? 'bg-accent' : 'bg-surface-secondary border border-line-subtle'
                )}
              />
            ))}
          </div>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          {step === 1 && (
            <div className="space-y-6">
              <div className="space-y-2">
                <h1 className="font-display text-2xl font-bold tracking-tight text-fg">
                  Your private multi-channel workspace
                </h1>
                <p className="text-sm text-fg-secondary leading-relaxed">
                  Plan ideas, write versioned scripts, manage thumbnails, sync YouTube &amp; Google Drive, run post-publish reviews, and share read-only briefs with editors—all isolated to your Google account.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-[var(--cs-radius-button)] border border-line-subtle bg-surface-secondary/50 p-3.5 space-y-1">
                  <Tv className="w-4 h-4 text-accent" aria-hidden="true" />
                  <p className="font-semibold text-fg">Unlimited channels</p>
                  <p className="text-fg-secondary">One calendar, pipeline, and bible per channel.</p>
                </div>
                <div className="rounded-[var(--cs-radius-button)] border border-line-subtle bg-surface-secondary/50 p-3.5 space-y-1">
                  <Sparkles className="w-4 h-4 text-accent" aria-hidden="true" />
                  <p className="font-semibold text-fg">AI script &amp; coach</p>
                  <p className="text-fg-secondary">Hook analyzer, Shorts finder, and post-mortem coach.</p>
                </div>
                <div className="rounded-[var(--cs-radius-button)] border border-line-subtle bg-surface-secondary/50 p-3.5 space-y-1">
                  <Bell className="w-4 h-4 text-accent" aria-hidden="true" />
                  <p className="font-semibold text-fg">Smart reminders</p>
                  <p className="text-fg-secondary">Browser, Discord, Telegram, and email digests.</p>
                </div>
              </div>

              {error && (
                <p role="alert" className="text-xs text-danger-text bg-danger-soft border border-[var(--cs-danger-border)] rounded-[var(--cs-radius-button)] px-3 py-2">
                  {error}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  disabled={seeding}
                  onClick={() => void handleLoadDemo()}
                  className="inline-flex items-center gap-2 h-[var(--cs-control-md)] px-4 text-sm font-medium rounded-[var(--cs-radius-button)] border border-line bg-surface text-fg hover:bg-surface-hover disabled:opacity-50 transition-colors"
                >
                  {seeding ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Database className="w-4 h-4" aria-hidden="true" />}
                  {seeding ? 'Loading sample data…' : 'Explore with sample data'}
                </button>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-2 h-[var(--cs-control-md)] px-5 text-sm font-medium rounded-[var(--cs-radius-button)] bg-accent text-accent-fg hover:bg-accent-hover transition-colors"
                >
                  Create my first channel
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <form onSubmit={(e) => void handleCreateFirstChannel(e)} className="space-y-4">
              <div className="space-y-1">
                <h2 className="font-display text-xl font-bold tracking-tight text-fg">Create your first channel</h2>
                <p className="text-xs text-fg-secondary">
                  You can connect your YouTube Channel ID and customize your Channel Bible anytime in Channel Settings.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="ob-name" className="block text-xs font-medium text-fg-secondary mb-1">
                    Channel name *
                  </label>
                  <input
                    id="ob-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Tech Explained"
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label htmlFor="ob-handle" className="block text-xs font-medium text-fg-secondary mb-1">
                    Handle
                  </label>
                  <input
                    id="ob-handle"
                    type="text"
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                    placeholder="@techexplained"
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label htmlFor="ob-niche" className="block text-xs font-medium text-fg-secondary mb-1">
                    Niche / topic
                  </label>
                  <input
                    id="ob-niche"
                    type="text"
                    value={niche}
                    onChange={(e) => setNiche(e.target.value)}
                    placeholder="e.g. Consumer tech reviews"
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label htmlFor="ob-lang" className="block text-xs font-medium text-fg-secondary mb-1">
                    Primary language
                  </label>
                  <input
                    id="ob-lang"
                    type="text"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    placeholder="English"
                    className={fieldClass}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-fg-secondary">Accent color</span>
                  <div className="flex items-center gap-2">
                    {CHANNEL_COLOR_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        aria-label={`Select color ${preset}`}
                        aria-pressed={color === preset}
                        onClick={() => setColor(preset)}
                        style={{ backgroundColor: preset }}
                        className={cn(
                          'w-6 h-6 rounded-full transition-transform',
                          color === preset ? 'ring-2 ring-offset-2 ring-offset-surface ring-[var(--cs-focus-ring)] scale-110' : 'opacity-80 hover:opacity-100'
                        )}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="ob-cadence" className="block text-xs font-medium text-fg-secondary mb-1">
                    Uploads / week
                  </label>
                  <input
                    id="ob-cadence"
                    type="number"
                    min={0}
                    max={28}
                    value={uploadsPerWeek}
                    onChange={(e) => setUploadsPerWeek(e.target.value)}
                    className={cn(fieldClass, 'w-24 font-mono tabular-nums')}
                  />
                </div>
              </div>

              {error && (
                <p role="alert" className="text-xs text-danger-text bg-danger-soft border border-[var(--cs-danger-border)] rounded-[var(--cs-radius-button)] px-3 py-2">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-4 py-2 text-sm text-fg-secondary hover:text-fg transition-colors"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 h-[var(--cs-control-md)] px-5 text-sm font-medium rounded-[var(--cs-radius-button)] bg-accent text-accent-fg hover:bg-accent-hover disabled:opacity-50 transition-colors"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  {saving ? 'Creating…' : 'Create channel'}
                </button>
              </div>
            </form>
          )}

          {step === 3 && (
            <div className="space-y-5 text-center">
              <CheckCircle2 className="w-10 h-10 text-success-text mx-auto" aria-hidden="true" />
              <div className="space-y-1">
                <h2 className="font-display text-2xl font-bold tracking-tight text-fg">Your studio is ready</h2>
                <p className="text-sm text-fg-secondary">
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
                  className="inline-flex items-center gap-2 h-[var(--cs-control-md)] px-4 text-sm font-medium rounded-[var(--cs-radius-button)] bg-accent text-accent-fg hover:bg-accent-hover transition-colors"
                >
                  <Lightbulb className="w-4 h-4" aria-hidden="true" />
                  Add first idea
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDismiss();
                    if (createdChannelId) navigate(`/channel/${createdChannelId}/overview`);
                  }}
                  className="inline-flex items-center gap-2 h-[var(--cs-control-md)] px-4 text-sm font-medium rounded-[var(--cs-radius-button)] border border-line bg-surface text-fg hover:bg-surface-hover transition-colors"
                >
                  Open channel overview
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
