'use client';

import { use, useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Save, Trash2 } from 'lucide-react';
import { createSupabaseRepositories, type DbChannel } from '@/data/supabase/repositories';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { getSupabasePublicEnv } from '@/lib/supabase/config';
import { emitWorkspaceUpdated } from '@/lib/workspaceEvents';

export default function ChannelSettingsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const supabaseConfigured = getSupabasePublicEnv().configured;

  const [channel, setChannel] = useState<DbChannel | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [language, setLanguage] = useState('English');
  const [uploadsPerWeek, setUploadsPerWeek] = useState(1);
  const [pillarsText, setPillarsText] = useState('');
  const [regionsText, setRegionsText] = useState('');
  const [keywords, setKeywords] = useState('');
  const [category, setCategory] = useState('');
  const [targetAudience, setTargetAudience] = useState('');

  const load = useCallback(async () => {
    if (!supabaseConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const repos = createSupabaseRepositories(supabase);
      const ch = await repos.channels.get(id);
      setChannel(ch);
      if (ch) {
        setLanguage(ch.language || 'English');
        setUploadsPerWeek(ch.uploads_per_week ?? 1);
        setPillarsText((ch.pillars ?? []).join(', '));
        setRegionsText((ch.target_regions ?? []).join(', '));
        setKeywords(ch.keywords ?? '');
        const bible = ch.bible_details as {
          category?: string;
          targetAudience?: string;
        };
        setCategory(bible?.category ?? '');
        setTargetAudience(bible?.targetAudience ?? '');
      }
    } finally {
      setLoading(false);
    }
  }, [id, supabaseConfigured]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!channel || saving || !supabaseConfigured) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const repos = createSupabaseRepositories(supabase);
      await repos.channels.update(channel.id, {
        language: language.trim() || 'English',
        uploads_per_week: Math.min(28, Math.max(0, Number(uploadsPerWeek) || 0)),
        pillars: pillarsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        target_regions: regionsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        keywords: keywords.trim() || null,
        bible_details: {
          ...(channel.bible_details ?? {}),
          category: category.trim(),
          targetAudience: targetAudience.trim(),
        },
      });
      emitWorkspaceUpdated();
      setStatusMsg('Blueprint settings saved to Supabase.');
    } catch (err: unknown) {
      setStatusMsg(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteChannel = async () => {
    if (!channel || !supabaseConfigured) return;
    if (!window.confirm(`Delete "${channel.name}" and all its ideas/scripts?`)) return;
    const supabase = createSupabaseBrowserClient();
    const repos = createSupabaseRepositories(supabase);
    await repos.channels.remove(channel.id);
    emitWorkspaceUpdated();
    router.push('/');
  };

  if (loading) {
    return <div className="h-64 animate-pulse rounded-2xl border border-line-subtle bg-surface" />;
  }

  if (!channel) return null;

  return (
    <div className="space-y-6">
      <form
        onSubmit={(e) => void handleSave(e)}
        className="space-y-4 rounded-2xl border border-line bg-surface p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-3.5">
          <div>
            <h2 className="text-base font-semibold text-fg">Channel Blueprint Settings</h2>
            <p className="mt-0.5 text-xs text-fg-secondary">
              Saved directly to Supabase for {channel.name}.
            </p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-accent px-4 py-1.5 text-xs font-semibold text-accent-foreground hover:bg-accent-hover disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            {saving ? 'Saving…' : 'Save Blueprint'}
          </button>
        </div>

        {statusMsg ? (
          <p role="status" className="rounded-xl border border-accent/40 bg-accent-soft px-3 py-2 text-xs text-fg">
            {statusMsg}
          </p>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-fg-secondary">Category</label>
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="e.g. Education"
              className="mt-1.5 h-10 w-full rounded-xl border border-line bg-canvas px-3 text-sm text-fg focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-fg-secondary">Primary Language</label>
            <input
              type="text"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-xl border border-line bg-canvas px-3 text-sm text-fg focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-fg-secondary">Videos Per Week</label>
            <input
              type="number"
              min={0}
              max={28}
              value={uploadsPerWeek}
              onChange={(e) => setUploadsPerWeek(Number(e.target.value))}
              className="mt-1.5 h-10 w-full rounded-xl border border-line bg-canvas px-3 font-mono text-sm text-fg focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-fg-secondary">
              Target Regions (comma-separated)
            </label>
            <input
              type="text"
              value={regionsText}
              onChange={(e) => setRegionsText(e.target.value)}
              placeholder="United States, India, United Kingdom"
              className="mt-1.5 h-10 w-full rounded-xl border border-line bg-canvas px-3 text-sm text-fg focus:border-accent focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-fg-secondary">Target Audience</label>
            <input
              type="text"
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              placeholder="Who is this channel built for?"
              className="mt-1.5 h-10 w-full rounded-xl border border-line bg-canvas px-3 text-sm text-fg focus:border-accent focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-fg-secondary">
              Content Pillars (comma-separated)
            </label>
            <input
              type="text"
              value={pillarsText}
              onChange={(e) => setPillarsText(e.target.value)}
              placeholder="Focus Systems, Habit Architecture, Decision Science"
              className="mt-1.5 h-10 w-full rounded-xl border border-line bg-canvas px-3 text-sm text-fg focus:border-accent focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-fg-secondary">
              Primary Keywords (comma-separated)
            </label>
            <input
              type="text"
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              placeholder="deep work, systems thinking, focus"
              className="mt-1.5 h-10 w-full rounded-xl border border-line bg-canvas px-3 font-mono text-xs text-fg focus:border-accent focus:outline-none"
            />
          </div>
        </div>
      </form>

      <section className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-[var(--cs-danger)]/35 bg-[var(--cs-danger-soft)] p-5 sm:flex-row sm:items-center">
        <div>
          <h3 className="text-sm font-semibold text-fg">Delete channel</h3>
          <p className="mt-0.5 text-xs text-fg-secondary">
            Permanently remove {channel.name} and its ideas/scripts from Supabase.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleDeleteChannel()}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--cs-danger)]/50 bg-surface px-3.5 py-1.5 text-xs font-semibold text-[var(--cs-danger)] hover:bg-[var(--cs-danger-soft)]"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          Delete channel
        </button>
      </section>
    </div>
  );
}
