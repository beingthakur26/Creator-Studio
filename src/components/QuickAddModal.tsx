import { useEffect, useState, type FormEvent } from 'react';
import { useStudio } from '@/src/contexts/StudioContext';
import { Button, Input, Modal, Select, Textarea } from './ui/Primitives';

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
    <Modal
      open={quickAddOpen}
      title="Quick Add Idea"
      onClose={() => setQuickAddOpen(false)}
      maxWidth="max-w-md"
    >
      {channels.length === 0 ? (
        <p className="text-sm text-fg-secondary leading-relaxed">
          Add at least one channel (or load demo data in Settings) before adding video ideas.
        </p>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <Select
            id="qa-channel"
            label="Channel"
            value={channelId}
            onChange={(e) => setChannelId(e.target.value)}
            required
          >
            {channels.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.name}
              </option>
            ))}
          </Select>

          <Input
            id="qa-title"
            label="Working title"
            type="text"
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            placeholder="e.g., Why Modern Phone Screens Burn In Differently"
            required
          />

          <Textarea
            id="qa-hook"
            label="Opening hook (optional)"
            value={hook}
            onChange={(e) => setHook(e.target.value)}
            rows={2}
            maxLength={1000}
            placeholder="The visual moment or tension in the first 15 seconds…"
          />

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setQuickAddOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving} disabled={!title.trim()}>
              {saving ? 'Saving…' : 'Save idea'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
