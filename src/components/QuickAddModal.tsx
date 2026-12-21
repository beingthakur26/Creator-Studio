import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ClipboardPaste } from 'lucide-react';
import { ChatGptImportModal } from '@/src/components/ideas/ChatGptImportModal';
import { useStudio } from '@/src/contexts/StudioContext';
import { Button, Input, Modal, Select, Tabs, Textarea } from './ui/Primitives';

type QuickAddMode = 'idea' | 'task';

export function QuickAddModal() {
  const {
    channels,
    videos,
    quickAddOpen,
    setQuickAddOpen,
    quickAddDefaultChannelId,
    createVideo,
    createTask,
    notify,
  } = useStudio();

  const [mode, setMode] = useState<QuickAddMode>('idea');
  const [channelId, setChannelId] = useState('');
  const [videoId, setVideoId] = useState('');
  const [title, setTitle] = useState('');
  const [hook, setHook] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    if (quickAddOpen) {
      setMode('idea');
      setChannelId(quickAddDefaultChannelId || channels[0]?.id || '');
      setVideoId('');
      setTitle('');
      setHook('');
      setDueDate('');
    }
  }, [quickAddOpen, quickAddDefaultChannelId, channels]);

  const selectableVideos = useMemo(() => {
    const active = videos.filter((v) => v.stage !== 'Analyzed');
    if (!channelId) return active;
    return active.filter((v) => v.channelId === channelId);
  }, [videos, channelId]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      if (mode === 'idea') {
        if (!channelId) {
          notify('Create a channel first before adding video ideas.', 'error');
          return;
        }
        await createVideo({
          channelId,
          title: title.trim(),
          hook: hook.trim(),
          stage: 'Idea',
          priority: 'med',
        });
        setQuickAddOpen(false);
      } else {
        await createTask(
          title.trim(),
          channelId || undefined,
          videoId || undefined,
          dueDate || undefined
        );
        notify('Task added.', 'success');
        setQuickAddOpen(false);
      }
    } catch (err: unknown) {
      notify(
        err instanceof Error ? err.message : `Failed to save ${mode}.`,
        'error'
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Modal
        open={quickAddOpen}
        title={mode === 'idea' ? 'Quick Add Idea' : 'Quick Add Task'}
        onClose={() => setQuickAddOpen(false)}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <Tabs<QuickAddMode>
              variant="segmented"
              ariaLabel="Quick add type"
              value={mode}
              onChange={(next) => {
                setMode(next);
                setTitle('');
              }}
              items={[
                { value: 'idea', label: 'Idea' },
                { value: 'task', label: 'Task' },
              ]}
            />
            {mode === 'idea' && channels.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setQuickAddOpen(false);
                  setImportOpen(true);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-info-text hover:underline"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                Import text / JSON
              </button>
            )}
          </div>

          {mode === 'idea' && channels.length === 0 ? (
            <p className="text-sm text-fg-secondary leading-relaxed">
              Add at least one channel (or load demo data in Settings) before adding video ideas.
            </p>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <Select
                id="qa-channel"
                label={mode === 'idea' ? 'Channel' : 'Channel (optional)'}
                value={channelId}
                onChange={(e) => {
                  setChannelId(e.target.value);
                  setVideoId('');
                }}
                required={mode === 'idea'}
              >
                {mode === 'task' && <option value="">No channel</option>}
                {channels.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.name}
                  </option>
                ))}
              </Select>

              {mode === 'idea' ? (
                <>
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
                </>
              ) : (
                <>
                  <Input
                    id="qa-task-title"
                    label="Task title"
                    type="text"
                    autoFocus
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={200}
                    placeholder="e.g., Record B-roll for opening hook"
                    required
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Select
                      id="qa-task-video"
                      label="Linked video (optional)"
                      value={videoId}
                      onChange={(e) => setVideoId(e.target.value)}
                    >
                      <option value="">No linked video</option>
                      {selectableVideos.slice(0, 120).map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.title}
                        </option>
                      ))}
                    </Select>

                    <Input
                      id="qa-task-due"
                      label="Due date (optional)"
                      type="date"
                      mono
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                    />
                  </div>
                </>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setQuickAddOpen(false)} disabled={saving}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" loading={saving} disabled={!title.trim()}>
                  {saving ? 'Saving…' : mode === 'idea' ? 'Save idea' : 'Add task'}
                </Button>
              </div>
            </form>
          )}
        </div>
      </Modal>

      <ChatGptImportModal
        open={importOpen}
        defaultChannelId={channelId || quickAddDefaultChannelId || channels[0]?.id}
        onClose={() => setImportOpen(false)}
      />
    </>
  );
}
