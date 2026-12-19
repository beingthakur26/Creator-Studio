import { useEffect, useState, type FormEvent } from 'react';
import { useStudio } from '@/src/contexts/StudioContext';
import { Modal } from './ui/Primitives';

export function QuickAddModal() {
  const {
    channels,
    quickAddOpen,
    setQuickAddOpen,
    quickAddDefaultChannelId,
    createVideo,
    notify,
  } = useStudio();

  const [channelId, setChannelId] = useState('');
  const [title, setTitle] = useState('');
  const [hook, setHook] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (quickAddOpen) {
      setChannelId(quickAddDefaultChannelId || channels[0]?.id || '');
      setTitle('');
      setHook('');
    }
  }, [quickAddOpen, quickAddDefaultChannelId, channels]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    if (!channelId) {
      notify('Create a channel first before adding video ideas.', 'error');
      return;
    }
    setSaving(true);
    try {
      await createVideo({
        channelId,
        title: title.trim(),
        hook: hook.trim(),
        stage: 'Idea',
        priority: 'med',
      });
      setQuickAddOpen(false);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to save idea.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={quickAddOpen} title="Quick Add Idea" onClose={() => setQuickAddOpen(false)} maxWidth="max-w-md">
      {channels.length === 0 ? (
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Add at least one channel (or load demo data in Settings) before adding video ideas.
        </p>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label htmlFor="qa-channel" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Channel
            </label>
            <select
              id="qa-channel"
              value={channelId}
              onChange={(e) => setChannelId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            >
              {channels.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="qa-title" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Working title
            </label>
            <input
              id="qa-title"
              type="text"
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              placeholder="e.g., Why Modern Phone Screens Burn In Differently"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>
          <div>
            <label htmlFor="qa-hook" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Opening hook <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <textarea
              id="qa-hook"
              value={hook}
              onChange={(e) => setHook(e.target.value)}
              rows={2}
              maxLength={1000}
              placeholder="The visual moment or tension in the first 15 seconds..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
            />
          </div>
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setQuickAddOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !title.trim()}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {saving ? 'Saving…' : 'Save idea'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
