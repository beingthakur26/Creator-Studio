import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Circle,
  FileText,
  FolderOpen,
  History,
  Image as ImageIcon,
  ListTodo,
  Plus,
  Square,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmationDialog,
  IconButton,
  Input,
} from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { activityRepo } from '@/src/data/repositories';
import { CHECKLIST_ITEMS } from '@/src/lib/constants';
import { cn, formatDateShort, formatDateTime } from '@/src/lib/utils';
import type { ActivityLog, StudioTask, Video } from '@/src/types/models';

export interface OverviewSummaryStats {
  researchLinksCount: number;
  hasResearchNotes: boolean;
  scriptVersionCount: number;
  latestScriptWordCount: number;
  thumbnailCount: number;
  hasChosenThumbnail: boolean;
  assetCount: number;
  unapprovedAssetsCount: number;
}

type PrimarySectionTarget = 'research' | 'script' | 'assets' | 'production';

function ActivityTypeBadge({ type }: { type: ActivityLog['type'] }) {
  if (type === 'ai') return <Badge variant="info" size="sm" mono>AI</Badge>;
  if (type === 'publish') return <Badge variant="success" size="sm" mono>Publish</Badge>;
  if (type === 'stage') return <Badge variant="accent" size="sm" mono>Stage</Badge>;
  if (type === 'metric') return <Badge variant="warning" size="sm" mono>Metric</Badge>;
  return <Badge variant="default" size="sm" mono>Edit</Badge>;
}

export function VideoOverviewSummary({
  video,
  stats,
  onToggleCheck,
  onNavigate,
}: {
  video: Video;
  stats: OverviewSummaryStats;
  onToggleCheck: (key: keyof Video['checklist']) => void;
  onNavigate: (section: PrimarySectionTarget) => void;
}) {
  const { tasks, createTask, toggleTask, deleteTask, notify } = useStudio();
  const [activity, setActivity] = useState<ActivityLog[]>([]);
  const [activityLoading, setActivityLoading] = useState(true);
  const [activityError, setActivityError] = useState(false);

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDue, setNewTaskDue] = useState('');
  const [addingTask, setAddingTask] = useState(false);
  const [deleteTaskTarget, setDeleteTaskTarget] = useState<StudioTask | null>(null);
  const [deletingTask, setDeletingTask] = useState(false);

  const videoTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.videoId === video.id)
        .sort((a, b) => {
          if (a.done !== b.done) return a.done ? 1 : -1;
          if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
          if (a.dueDate) return -1;
          if (b.dueDate) return 1;
          return b.updatedAt.localeCompare(a.updatedAt);
        }),
    [tasks, video.id]
  );

  const openVideoTasksCount = useMemo(
    () => videoTasks.filter((t) => !t.done).length,
    [videoTasks]
  );

  async function handleAddVideoTask(e: FormEvent) {
    e.preventDefault();
    const clean = newTaskTitle.trim();
    if (!clean || addingTask) return;
    setAddingTask(true);
    try {
      await createTask(clean, video.channelId, video.id, newTaskDue || undefined);
      setNewTaskTitle('');
      setNewTaskDue('');
      notify('Task linked to this video.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Could not add task.', 'error');
    } finally {
      setAddingTask(false);
    }
  }

  async function handleConfirmDeleteTask() {
    if (!deleteTaskTarget || deletingTask) return;
    setDeletingTask(true);
    try {
      await deleteTask(deleteTaskTarget.id);
      setDeleteTaskTarget(null);
      notify('Task deleted.', 'info');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Could not delete task.', 'error');
    } finally {
      setDeletingTask(false);
    }
  }

  useEffect(() => {
    let active = true;
    setActivityLoading(true);
    setActivityError(false);
    activityRepo
      .listByVideo(video.id)
      .then((rows) => {
        if (!active) return;
        const sorted = [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setActivity(sorted.slice(0, 8));
      })
      .catch(() => {
        if (active) setActivityError(true);
      })
      .finally(() => {
        if (active) setActivityLoading(false);
      });
    return () => {
      active = false;
    };
  }, [video.id, video.stage, video.updatedAt]);

  const checklistDone = CHECKLIST_ITEMS.filter((item) => video.checklist[item.key]).length;
  const checklistPct = Math.round((checklistDone / CHECKLIST_ITEMS.length) * 100);

  return (
    <div className="space-y-5">
      {/* Real-record Content Summary */}
      <Card padding="md">
        <CardHeader>
          <CardTitle>Content summary</CardTitle>
          <CardDescription>Live readiness across this video&apos;s workspace.</CardDescription>
        </CardHeader>
        <CardContent className="pt-3 divide-y divide-line-subtle">
          <button
            type="button"
            onClick={() => onNavigate('research')}
            className="w-full py-2.5 flex items-center justify-between gap-2 text-left hover:bg-surface-hover/60 rounded-[var(--cs-radius-sm)] px-1.5 -mx-1.5 transition-colors group"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <BookOpen className="w-4 h-4 text-fg-muted shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-fg">Research</p>
                <p className="text-[11px] font-mono tabular-nums text-fg-secondary">
                  {stats.researchLinksCount} link{stats.researchLinksCount === 1 ? '' : 's'}
                  {stats.hasResearchNotes ? ' · notes added' : ' · no notes'}
                </p>
              </div>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-fg-muted group-hover:text-fg shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('script')}
            className="w-full py-2.5 flex items-center justify-between gap-2 text-left hover:bg-surface-hover/60 rounded-[var(--cs-radius-sm)] px-1.5 -mx-1.5 transition-colors group"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <FileText className="w-4 h-4 text-fg-muted shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-fg">Script</p>
                <p className="text-[11px] font-mono tabular-nums text-fg-secondary">
                  {stats.scriptVersionCount === 0
                    ? 'No versions yet'
                    : `${stats.scriptVersionCount} version${stats.scriptVersionCount === 1 ? '' : 's'} · ${stats.latestScriptWordCount.toLocaleString()} words`}
                </p>
              </div>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-fg-muted group-hover:text-fg shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('assets')}
            className="w-full py-2.5 flex items-center justify-between gap-2 text-left hover:bg-surface-hover/60 rounded-[var(--cs-radius-sm)] px-1.5 -mx-1.5 transition-colors group"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <ImageIcon className="w-4 h-4 text-fg-muted shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-fg">Thumbnails</p>
                <p className="text-[11px] font-mono tabular-nums text-fg-secondary">
                  {stats.thumbnailCount} concept{stats.thumbnailCount === 1 ? '' : 's'}
                  {stats.hasChosenThumbnail ? ' · final chosen' : ''}
                </p>
              </div>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-fg-muted group-hover:text-fg shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('assets')}
            className="w-full py-2.5 flex items-center justify-between gap-2 text-left hover:bg-surface-hover/60 rounded-[var(--cs-radius-sm)] px-1.5 -mx-1.5 transition-colors group"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <FolderOpen className="w-4 h-4 text-fg-muted shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-fg">Assets &amp; Drive</p>
                <p className="text-[11px] font-mono tabular-nums text-fg-secondary">
                  {stats.assetCount} linked
                  {stats.unapprovedAssetsCount > 0 ? (
                    <span className="text-warning-text">
                      {' '}
                      · {stats.unapprovedAssetsCount} need review
                    </span>
                  ) : null}
                </p>
              </div>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-fg-muted group-hover:text-fg shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('production')}
            className="w-full py-2.5 flex items-center justify-between gap-2 text-left hover:bg-surface-hover/60 rounded-[var(--cs-radius-sm)] px-1.5 -mx-1.5 transition-colors group"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Upload className="w-4 h-4 text-fg-muted shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-fg">Publishing</p>
                <p className="text-[11px] font-mono tabular-nums text-fg-secondary">
                  {video.youtubeUrl
                    ? 'YouTube URL linked'
                    : video.publishAt
                    ? `Planned ${video.publishAt}`
                    : 'Not scheduled'}
                </p>
              </div>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-fg-muted group-hover:text-fg shrink-0" />
          </button>
        </CardContent>
      </Card>

      {/* Compact Production Checklist */}
      <Card padding="md">
        <CardHeader className="flex-row items-center justify-between gap-2">
          <div className="min-w-0">
            <CardTitle>Production checklist</CardTitle>
            <CardDescription className="font-mono tabular-nums">
              {checklistDone}/{CHECKLIST_ITEMS.length} complete ({checklistPct}%)
            </CardDescription>
          </div>
          {checklistDone === CHECKLIST_ITEMS.length && (
            <Badge variant="success" size="sm" icon={<CheckCircle2 className="w-3 h-3" />}>
              Ready
            </Badge>
          )}
        </CardHeader>
        <CardContent className="pt-3 space-y-3">
          <div className="h-1.5 w-full rounded-full bg-surface-secondary overflow-hidden">
            <div
              className={cn(
                'h-full rounded-full transition-all duration-300',
                checklistPct === 100 ? 'bg-success' : 'bg-accent'
              )}
              style={{ width: `${checklistPct}%` }}
            />
          </div>
          <div className="space-y-1">
            {CHECKLIST_ITEMS.map(({ key, label }) => {
              const checked = video.checklist[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onToggleCheck(key)}
                  className="w-full flex items-center gap-2.5 py-1.5 px-1.5 -mx-1.5 rounded-[var(--cs-radius-sm)] text-left text-xs hover:bg-surface-hover transition-colors"
                >
                  {checked ? (
                    <CheckSquare className="w-4 h-4 text-success shrink-0" />
                  ) : (
                    <Square className="w-4 h-4 text-fg-muted shrink-0" />
                  )}
                  <span className={checked ? 'line-through text-fg-muted' : 'text-fg'}>
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Linked Tasks */}
      <Card padding="md">
        <CardHeader className="flex-row items-center justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="inline-flex items-center gap-1.5">
              <ListTodo className="w-4 h-4 text-fg-muted" />
              Linked tasks
            </CardTitle>
            <CardDescription className="font-mono tabular-nums">
              {openVideoTasksCount} open · {videoTasks.length} total
            </CardDescription>
          </div>
          <Link
            to="/tasks"
            className="text-xs font-medium text-info-text hover:underline shrink-0"
          >
            All tasks
          </Link>
        </CardHeader>
        <CardContent className="pt-3 space-y-3">
          <form onSubmit={(e) => void handleAddVideoTask(e)} className="space-y-2">
            <div className="flex items-center gap-1.5">
              <Input
                size="sm"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                maxLength={200}
                placeholder="Add task for this video…"
                aria-label="New video task title"
                wrapperClassName="flex-1"
              />
              <Button
                type="submit"
                variant="outline"
                size="sm"
                loading={addingTask}
                disabled={!newTaskTitle.trim()}
                leftIcon={<Plus className="w-3.5 h-3.5" />}
              >
                Add
              </Button>
            </div>
            {newTaskTitle.trim() && (
              <Input
                size="sm"
                type="date"
                mono
                value={newTaskDue}
                onChange={(e) => setNewTaskDue(e.target.value)}
                aria-label="Optional due date"
              />
            )}
          </form>

          {videoTasks.length === 0 ? (
            <p className="text-xs text-fg-muted">
              No tasks linked yet. Add one above to track it here and in My Tasks.
            </p>
          ) : (
            <ul className="divide-y divide-line-subtle">
              {videoTasks.map((task) => {
                const todayIso = new Date().toISOString().slice(0, 10);
                const overdue = Boolean(!task.done && task.dueDate && task.dueDate < todayIso);
                return (
                  <li key={task.id} className="py-2 flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => {
                          void toggleTask(task).catch((err: unknown) =>
                            notify(err instanceof Error ? err.message : 'Failed to update task.', 'error')
                          );
                        }}
                        aria-label={task.done ? 'Mark task incomplete' : 'Mark task complete'}
                        className="mt-0.5 text-fg-muted hover:text-success shrink-0 transition-colors"
                      >
                        {task.done ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-success" />
                        ) : (
                          <Circle className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p
                          className={cn(
                            'text-xs font-medium break-words',
                            task.done ? 'line-through text-fg-muted' : 'text-fg'
                          )}
                        >
                          {task.title}
                        </p>
                        {task.dueDate && (
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 font-mono text-[10px] tabular-nums mt-0.5',
                              overdue ? 'text-danger-text font-medium' : 'text-fg-muted'
                            )}
                          >
                            <Calendar className="w-2.5 h-2.5" />
                            {formatDateShort(task.dueDate)}
                            {overdue ? ' · Overdue' : ''}
                          </span>
                        )}
                      </div>
                    </div>
                    <IconButton
                      label={`Delete task "${task.title}"`}
                      size="sm"
                      variant="ghost"
                      icon={<Trash2 className="w-3 h-3" />}
                      onClick={() => setDeleteTaskTarget(task)}
                      className="text-fg-muted hover:text-danger-text hover:bg-danger-soft shrink-0"
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Recent Activity (real activityLogs only) */}
      <Card padding="md">
        <CardHeader className="flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="inline-flex items-center gap-1.5">
              <History className="w-4 h-4 text-fg-muted" />
              Recent activity
            </CardTitle>
            <CardDescription>Recorded stage changes, edits, and AI runs.</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="pt-3">
          {activityLoading ? (
            <p className="text-xs text-fg-muted">Loading activity…</p>
          ) : activityError ? (
            <p className="text-xs text-fg-secondary">Could not load activity logs.</p>
          ) : activity.length === 0 ? (
            <p className="text-xs text-fg-muted inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              No activity recorded for this video yet.
            </p>
          ) : (
            <ul className="divide-y divide-line-subtle">
              {activity.map((entry) => (
                <li key={entry.id} className="py-2 flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <ActivityTypeBadge type={entry.type} />
                      <span className="text-[11px] font-mono tabular-nums text-fg-muted">
                        {formatDateTime(entry.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-fg-secondary break-words">{entry.message}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <ConfirmationDialog
        open={Boolean(deleteTaskTarget)}
        title="Delete task?"
        description={
          deleteTaskTarget
            ? `Delete "${deleteTaskTarget.title}" from this video and My Tasks?`
            : ''
        }
        confirmLabel="Delete task"
        variant="destructive"
        loading={deletingTask}
        onConfirm={() => void handleConfirmDeleteTask()}
        onClose={() => !deletingTask && setDeleteTaskTarget(null)}
      />
    </div>
  );
}
