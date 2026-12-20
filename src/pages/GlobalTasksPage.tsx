import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, CheckCircle2, Circle, Plus, Trash2 } from 'lucide-react';
import { ChannelAvatar, EmptyState, ErrorBanner, LoadingRows } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { cn, formatDateShort } from '@/src/lib/utils';

type TaskStatusFilter = 'open' | 'done' | 'all';

function isOverdue(dueDate?: string, done?: boolean): boolean {
  if (!dueDate || done) return false;
  const due = new Date(`${dueDate}T23:59:59`);
  if (Number.isNaN(due.getTime())) return false;
  return due.getTime() < Date.now();
}

export function GlobalTasksPage() {
  const { channels, videos, tasks, loading, error, createTask, toggleTask, deleteTask, refreshAll, notify } =
    useStudio();

  const [title, setTitle] = useState('');
  const [channelId, setChannelId] = useState('');
  const [videoId, setVideoId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [statusFilter, setStatusFilter] = useState<TaskStatusFilter>('open');
  const [channelFilter, setChannelFilter] = useState('all');

  const channelMap = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);
  const videoMap = useMemo(() => new Map(videos.map((v) => [v.id, v])), [videos]);

  const selectableVideos = useMemo(() => {
    const active = videos.filter((v) => v.stage !== 'Analyzed');
    if (!channelId) return active;
    return active.filter((v) => v.channelId === channelId);
  }, [videos, channelId]);

  const filteredTasks = useMemo(() => {
    return tasks
      .filter((t) => {
        if (statusFilter === 'open' && t.done) return false;
        if (statusFilter === 'done' && !t.done) return false;
        if (channelFilter !== 'all') {
          if (channelFilter === 'unassigned') return !t.channelId;
          if (t.channelId !== channelFilter) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.done !== b.done) return a.done ? 1 : -1;
        if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
        if (a.dueDate) return -1;
        if (b.dueDate) return 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [tasks, statusFilter, channelFilter]);

  const counts = useMemo(() => {
    const open = tasks.filter((t) => !t.done).length;
    const done = tasks.length - open;
    const overdue = tasks.filter((t) => isOverdue(t.dueDate, t.done)).length;
    return { open, done, overdue, all: tasks.length };
  }, [tasks]);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    const clean = title.trim();
    if (!clean || submitting) return;
    setSubmitting(true);
    try {
      await createTask(
        clean,
        channelId || undefined,
        videoId || undefined,
        dueDate || undefined
      );
      setTitle('');
      setVideoId('');
      setDueDate('');
      notify('Task added.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to create task.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Tasks</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Track action items across all channels and linked videos.
          </p>
        </div>
        <div className="flex items-center gap-4 font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
          <span>{counts.open} open</span>
          {counts.overdue > 0 && (
            <span className="text-red-600 dark:text-red-400 font-semibold">
              {counts.overdue} overdue
            </span>
          )}
          <span>{counts.done} done</span>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void refreshAll()} />}

      {/* Add task form */}
      <form
        onSubmit={(e) => void handleAdd(e)}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4 space-y-3"
      >
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            required
            placeholder="Add a task (e.g. Record B-roll for laptop teardown)…"
            className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={submitting || !title.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add task
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <select
            aria-label="Channel"
            value={channelId}
            onChange={(e) => {
              setChannelId(e.target.value);
              setVideoId('');
            }}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-2.5 py-1.5 text-xs"
          >
            <option value="">No channel</option>
            {channels.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Linked video"
            value={videoId}
            onChange={(e) => setVideoId(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-2.5 py-1.5 text-xs"
          >
            <option value="">No linked video</option>
            {selectableVideos.slice(0, 100).map((v) => (
              <option key={v.id} value={v.id}>
                {v.title}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="Due date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-2.5 py-1.5 text-xs font-mono"
          />
        </div>
      </form>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-0.5">
          {(
            [
              { key: 'open', label: 'Open', count: counts.open },
              { key: 'done', label: 'Done', count: counts.done },
              { key: 'all', label: 'All', count: counts.all },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={cn(
                'px-3 py-1 rounded-md text-xs font-medium transition-colors',
                statusFilter === tab.key
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              )}
            >
              {tab.label} <span className="font-mono tabular-nums opacity-75 ml-0.5">{tab.count}</span>
            </button>
          ))}
        </div>

        <select
          aria-label="Filter tasks by channel"
          value={channelFilter}
          onChange={(e) => setChannelFilter(e.target.value)}
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] px-3 py-1.5 text-xs font-medium"
        >
          <option value="all">All channels</option>
          <option value="unassigned">No channel</option>
          {channels.map((ch) => (
            <option key={ch.id} value={ch.id}>
              {ch.name}
            </option>
          ))}
        </select>
      </div>

      {/* Task list */}
      {loading && tasks.length === 0 ? (
        <LoadingRows count={4} />
      ) : filteredTasks.length === 0 ? (
        <EmptyState
          title="No tasks here"
          description={
            statusFilter === 'open'
              ? 'Add an action item above or switch to All tasks to see completed items.'
              : 'No tasks match your current filter.'
          }
        />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
          {filteredTasks.map((task) => {
            const ch = task.channelId ? channelMap.get(task.channelId) : undefined;
            const vid = task.videoId ? videoMap.get(task.videoId) : undefined;
            const overdue = isOverdue(task.dueDate, task.done);

            return (
              <div
                key={task.id}
                className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => void toggleTask(task)}
                    aria-label={task.done ? 'Mark task incomplete' : 'Mark task complete'}
                    className="mt-0.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors shrink-0"
                  >
                    {task.done ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <Circle className="w-4 h-4" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1 space-y-1">
                    <p
                      className={cn(
                        'text-sm font-medium break-words',
                        task.done
                          ? 'line-through text-slate-400'
                          : 'text-slate-900 dark:text-slate-100'
                      )}
                    >
                      {task.title}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {ch && (
                        <span className="inline-flex items-center gap-1.5">
                          <ChannelAvatar src={ch.avatarUrl} name={ch.name} color={ch.color} size="xs" />
                          <span>{ch.name}</span>
                        </span>
                      )}
                      {vid && (
                        <Link
                          to={`/channel/${vid.channelId}/ideas/${vid.id}`}
                          className="text-blue-600 dark:text-blue-400 hover:underline truncate max-w-[240px]"
                        >
                          {vid.title}
                        </Link>
                      )}
                      {task.dueDate && (
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 font-mono tabular-nums',
                            overdue && 'text-red-600 dark:text-red-400 font-semibold'
                          )}
                        >
                          <Calendar className="w-3 h-3" />
                          {overdue ? `Overdue · ${formatDateShort(task.dueDate)}` : formatDateShort(task.dueDate)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void deleteTask(task.id)}
                  aria-label="Delete task"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
