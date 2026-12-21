import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  CheckCircle2,
  Circle,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  ChannelAvatar,
  ConfirmationDialog,
  EmptyState,
  ErrorBanner,
  IconButton,
  Input,
  LoadingRows,
  Modal,
  SectionHeader,
  Select,
  Tabs,
} from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { cn, formatDateShort } from '@/src/lib/utils';
import type { PipelineStage, StudioTask, Video } from '@/src/types/models';

type TaskStatusTab = 'todo' | 'in_progress' | 'completed' | 'all';
type TaskSortOption = 'due_asc' | 'updated_desc' | 'title_asc';
type DueDateFilter = 'all' | 'overdue' | 'today' | 'upcoming' | 'nodate';

const ACTIVE_PRODUCTION_STAGES = new Set<PipelineStage>([
  'Researching',
  'Scripting',
  'Script Done',
  'Production',
  'Editing',
  'Ready',
]);

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isOverdue(dueDate?: string, done?: boolean): boolean {
  if (!dueDate || done) return false;
  return dueDate < getTodayIsoDate();
}

function matchesDueDateFilter(task: StudioTask, filter: DueDateFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'nodate') return !task.dueDate;
  if (!task.dueDate) return false;
  const today = getTodayIsoDate();
  if (filter === 'overdue') return !task.done && task.dueDate < today;
  if (filter === 'today') return task.dueDate === today;
  if (filter === 'upcoming') return task.dueDate > today;
  return true;
}

function isDerivedInProgress(task: StudioTask, videoMap: Map<string, Video>): boolean {
  if (task.done || !task.videoId) return false;
  const vid = videoMap.get(task.videoId);
  return Boolean(vid && ACTIVE_PRODUCTION_STAGES.has(vid.stage));
}

export function GlobalTasksPage() {
  const {
    channels,
    videos,
    tasks,
    loading,
    error,
    createTask,
    updateTask,
    toggleTask,
    deleteTask,
    refreshAll,
    notify,
  } = useStudio();

  // Create form state
  const [title, setTitle] = useState('');
  const [channelId, setChannelId] = useState('');
  const [videoId, setVideoId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Filter / sort state
  const [activeTab, setActiveTab] = useState<TaskStatusTab>('todo');
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState('all');
  const [dueDateFilter, setDueDateFilter] = useState<DueDateFilter>('all');
  const [sortBy, setSortBy] = useState<TaskSortOption>('due_asc');

  // Edit modal state
  const [editingTask, setEditingTask] = useState<StudioTask | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editChannelId, setEditChannelId] = useState('');
  const [editVideoId, setEditVideoId] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete confirmation state
  const [deletingTask, setDeletingTask] = useState<StudioTask | null>(null);
  const [deleting, setDeleting] = useState(false);

  const channelMap = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);
  const videoMap = useMemo(() => new Map(videos.map((v) => [v.id, v])), [videos]);

  const selectableVideos = useMemo(() => {
    const active = videos.filter((v) => v.stage !== 'Analyzed');
    if (!channelId) return active;
    return active.filter((v) => v.channelId === channelId);
  }, [videos, channelId]);

  const editSelectableVideos = useMemo(() => {
    const active = videos.filter((v) => v.stage !== 'Analyzed');
    if (!editChannelId) return active;
    return active.filter((v) => v.channelId === editChannelId);
  }, [videos, editChannelId]);

  const counts = useMemo(() => {
    let todo = 0;
    let inProgress = 0;
    let completed = 0;
    let overdue = 0;
    for (const t of tasks) {
      if (t.done) {
        completed += 1;
      } else if (isDerivedInProgress(t, videoMap)) {
        inProgress += 1;
      } else {
        todo += 1;
      }
      if (isOverdue(t.dueDate, t.done)) overdue += 1;
    }
    return { todo, inProgress, completed, overdue, all: tasks.length };
  }, [tasks, videoMap]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks
      .filter((t) => {
        if (activeTab === 'todo' && (t.done || isDerivedInProgress(t, videoMap))) return false;
        if (activeTab === 'in_progress' && !isDerivedInProgress(t, videoMap)) return false;
        if (activeTab === 'completed' && !t.done) return false;

        if (channelFilter !== 'all') {
          if (channelFilter === 'unassigned') {
            if (t.channelId) return false;
          } else if (t.channelId !== channelFilter) {
            return false;
          }
        }

        if (!matchesDueDateFilter(t, dueDateFilter)) return false;

        if (q) {
          const chName = t.channelId ? channelMap.get(t.channelId)?.name.toLowerCase() || '' : '';
          const vidTitle = t.videoId ? videoMap.get(t.videoId)?.title.toLowerCase() || '' : '';
          const matches =
            t.title.toLowerCase().includes(q) || chName.includes(q) || vidTitle.includes(q);
          if (!matches) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.done !== b.done && activeTab === 'all') return a.done ? 1 : -1;
        if (sortBy === 'title_asc') return a.title.localeCompare(b.title);
        if (sortBy === 'updated_desc') return b.updatedAt.localeCompare(a.updatedAt);
        // due_asc: overdue/soonest due dates first, undated last
        if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
        if (a.dueDate) return -1;
        if (b.dueDate) return 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [tasks, activeTab, channelFilter, dueDateFilter, search, sortBy, channelMap, videoMap]);

  const hasFilters = Boolean(search.trim()) || channelFilter !== 'all' || dueDateFilter !== 'all';

  function clearFilters() {
    setSearch('');
    setChannelFilter('all');
    setDueDateFilter('all');
  }

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    const clean = title.trim();
    if (!clean || submitting) return;
    setSubmitting(true);
    try {
      await createTask(clean, channelId || undefined, videoId || undefined, dueDate || undefined);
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

  function openEdit(task: StudioTask) {
    setEditingTask(task);
    setEditTitle(task.title);
    setEditChannelId(task.channelId || '');
    setEditVideoId(task.videoId || '');
    setEditDueDate(task.dueDate || '');
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingTask || !editTitle.trim() || savingEdit) return;
    setSavingEdit(true);
    try {
      await updateTask(editingTask.id, {
        title: editTitle.trim(),
        channelId: editChannelId,
        videoId: editVideoId,
        dueDate: editDueDate,
      });
      setEditingTask(null);
      notify('Task updated.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to update task.', 'error');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingTask || deleting) return;
    setDeleting(true);
    try {
      await deleteTask(deletingTask.id);
      setDeletingTask(null);
      notify('Task deleted.', 'info');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to delete task.', 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5 max-w-5xl">
      <SectionHeader
        size="page"
        title="My Tasks"
        description="Track production action items across all channels and linked videos."
        actions={
          <div className="flex items-center gap-2">
            <Badge variant="default" size="md" mono>
              {counts.todo + counts.inProgress} open
            </Badge>
            {counts.overdue > 0 && (
              <Badge variant="error" size="md" mono>
                {counts.overdue} overdue
              </Badge>
            )}
            <Badge variant="success" size="md" mono>
              {counts.completed} done
            </Badge>
          </div>
        }
      />

      {error && <ErrorBanner message={error} onRetry={() => void refreshAll()} />}

      {/* Add task card */}
      <Card padding="md">
        <form onSubmit={(e) => void handleAdd(e)} className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <Input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              required
              aria-label="New task title"
              placeholder="Add a task (e.g. Record B-roll for next upload)…"
              wrapperClassName="flex-1"
            />
            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              disabled={!title.trim()}
              leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
            >
              Add Task
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <Select
              size="sm"
              aria-label="Channel"
              value={channelId}
              onChange={(e) => {
                setChannelId(e.target.value);
                setVideoId('');
              }}
            >
              <option value="">No channel</option>
              {channels.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.name}
                </option>
              ))}
            </Select>

            <Select
              size="sm"
              aria-label="Linked video"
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
              size="sm"
              type="date"
              mono
              aria-label="Due date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </div>
        </form>
      </Card>

      {/* Tabs + search / channel / sort controls */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs<TaskStatusTab>
            variant="segmented"
            ariaLabel="Task status filter"
            value={activeTab}
            onChange={setActiveTab}
            items={[
              { value: 'todo', label: 'To Do', count: counts.todo },
              { value: 'in_progress', label: 'In Progress', count: counts.inProgress },
              { value: 'completed', label: 'Completed', count: counts.completed },
              { value: 'all', label: 'All', count: counts.all },
            ]}
          />

          <p className="text-[11px] text-fg-muted">
            In Progress is derived from open tasks linked to videos in active production stages.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <Input
            size="sm"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks, channels, videos…"
            aria-label="Search tasks"
            leftAddon={<Search className="w-3.5 h-3.5" />}
          />

          <Select
            size="sm"
            aria-label="Filter tasks by channel"
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
          >
            <option value="all">All channels</option>
            <option value="unassigned">No channel</option>
            {channels.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.name}
              </option>
            ))}
          </Select>

          <Select
            size="sm"
            aria-label="Filter tasks by due date"
            value={dueDateFilter}
            onChange={(e) => setDueDateFilter(e.target.value as DueDateFilter)}
            options={[
              { value: 'all', label: 'All due dates' },
              { value: 'overdue', label: 'Overdue' },
              { value: 'today', label: 'Due today' },
              { value: 'upcoming', label: 'Upcoming' },
              { value: 'nodate', label: 'No due date' },
            ]}
          />

          <Select
            size="sm"
            aria-label="Sort tasks"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as TaskSortOption)}
            options={[
              { value: 'due_asc', label: 'Sort: Due date' },
              { value: 'updated_desc', label: 'Sort: Recently updated' },
              { value: 'title_asc', label: 'Sort: Title A–Z' },
            ]}
          />
        </div>

        {hasFilters && (
          <div className="flex justify-end">
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          </div>
        )}
      </div>

      {/* Task list */}
      {loading && tasks.length === 0 ? (
        <LoadingRows count={5} />
      ) : filteredTasks.length === 0 ? (
        <EmptyState
          title="No tasks here"
          description={
            activeTab === 'in_progress'
              ? 'Open tasks linked to videos in Researching, Scripting, Production, Editing, or Ready stages appear here automatically.'
              : hasFilters
              ? 'No tasks match your current search, channel, or due-date filter.'
              : 'Add a task above or switch tabs to view other items.'
          }
          actionLabel={hasFilters ? 'Clear filters' : undefined}
          onAction={hasFilters ? clearFilters : undefined}
        />
      ) : (
        <Card padding="none" className="divide-y divide-line-subtle overflow-hidden">
          {filteredTasks.map((task) => {
            const ch = task.channelId ? channelMap.get(task.channelId) : undefined;
            const vid = task.videoId ? videoMap.get(task.videoId) : undefined;
            const overdue = isOverdue(task.dueDate, task.done);
            const inProgress = isDerivedInProgress(task, videoMap);

            return (
              <div
                key={task.id}
                className="flex items-start justify-between gap-3 px-4 py-3.5 hover:bg-surface-hover/60 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => {
                      void toggleTask(task).catch((err: unknown) =>
                        notify(err instanceof Error ? err.message : 'Failed to update task.', 'error')
                      );
                    }}
                    aria-label={task.done ? 'Mark task incomplete' : 'Mark task complete'}
                    className="mt-0.5 text-fg-muted hover:text-success transition-colors shrink-0"
                  >
                    {task.done ? (
                      <CheckCircle2 className="w-4 h-4 text-success" aria-hidden="true" />
                    ) : (
                      <Circle className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p
                        className={cn(
                          'text-sm font-medium break-words',
                          task.done ? 'line-through text-fg-muted' : 'text-fg'
                        )}
                      >
                        {task.title}
                      </p>
                      {inProgress && vid && (
                        <Badge variant="info" size="sm">
                          {vid.stage}
                        </Badge>
                      )}
                      {overdue && (
                        <Badge variant="error" size="sm">
                          Overdue
                        </Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-secondary">
                      {ch && (
                        <span className="inline-flex items-center gap-1.5">
                          <ChannelAvatar src={ch.avatarUrl} name={ch.name} color={ch.color} size="xs" />
                          <span>{ch.name}</span>
                        </span>
                      )}
                      {vid && (
                        <Link
                          to={`/channel/${vid.channelId}/ideas/${vid.id}`}
                          className="text-info-text hover:underline truncate max-w-[260px]"
                        >
                          {vid.title}
                        </Link>
                      )}
                      {task.dueDate && (
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 font-mono text-[11px] tabular-nums',
                            overdue && 'text-danger-text font-medium'
                          )}
                        >
                          <Calendar className="w-3 h-3" aria-hidden="true" />
                          {formatDateShort(task.dueDate)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <IconButton
                    label={`Edit task "${task.title}"`}
                    variant="ghost"
                    size="sm"
                    onClick={() => openEdit(task)}
                    icon={<Pencil className="w-3.5 h-3.5" aria-hidden="true" />}
                  />
                  <IconButton
                    label={`Delete task "${task.title}"`}
                    variant="ghost"
                    size="sm"
                    className="hover:text-danger-text hover:bg-danger-soft"
                    onClick={() => setDeletingTask(task)}
                    icon={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
                  />
                </div>
              </div>
            );
          })}
        </Card>
      )}

      {/* Edit Task Modal */}
      <Modal
        open={Boolean(editingTask)}
        title="Edit Task"
        onClose={() => !savingEdit && setEditingTask(null)}
        maxWidth="max-w-md"
      >
        <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-4">
          <Input
            label="Title"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            maxLength={200}
            required
            disabled={savingEdit}
          />
          <Select
            label="Channel"
            value={editChannelId}
            disabled={savingEdit}
            onChange={(e) => {
              setEditChannelId(e.target.value);
              setEditVideoId('');
            }}
          >
            <option value="">No channel</option>
            {channels.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.name}
              </option>
            ))}
          </Select>
          <Select
            label="Linked video"
            value={editVideoId}
            disabled={savingEdit}
            onChange={(e) => setEditVideoId(e.target.value)}
          >
            <option value="">No linked video</option>
            {editSelectableVideos.slice(0, 120).map((v) => (
              <option key={v.id} value={v.id}>
                {v.title}
              </option>
            ))}
          </Select>
          <Input
            label="Due date"
            type="date"
            mono
            value={editDueDate}
            disabled={savingEdit}
            onChange={(e) => setEditDueDate(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              disabled={savingEdit}
              onClick={() => setEditingTask(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={savingEdit}
              disabled={!editTitle.trim()}
            >
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmationDialog
        open={Boolean(deletingTask)}
        title="Delete task?"
        description={
          deletingTask
            ? `This will permanently delete "${deletingTask.title}" from your workspace.`
            : ''
        }
        confirmLabel="Delete task"
        variant="destructive"
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onClose={() => !deleting && setDeletingTask(null)}
      />
    </div>
  );
}
