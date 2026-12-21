import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Circle,
  Plus,
} from 'lucide-react';
import { AddChannelModal } from '@/src/components/AddChannelModal';
import { OnboardingWizard } from '@/src/components/OnboardingWizard';
import { ChannelCard, type ChannelCardMetrics } from '@/src/components/dashboard/ChannelCard';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ChannelAvatar,
  EmptyState,
  ErrorBanner,
  SectionHeader,
  Skeleton,
} from '@/src/components/ui/Primitives';
import { useAuth } from '@/src/contexts/AuthContext';
import { useStudio } from '@/src/contexts/StudioContext';
import { cn, daysSince, formatDateShort } from '@/src/lib/utils';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function formatTodayHeading(): string {
  return new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

function isTaskOverdue(dueDate?: string, done?: boolean): boolean {
  if (!dueDate || done) return false;
  const due = new Date(`${dueDate}T23:59:59`);
  if (Number.isNaN(due.getTime())) return false;
  return due.getTime() < Date.now();
}

function DashboardSkeleton() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" aria-label="Loading channels">
      {Array.from({ length: 6 }).map((_, idx) => (
        <Card key={idx} padding="none" className="overflow-hidden">
          <Skeleton className="h-20 w-full rounded-none" />
          <div className="px-4 pb-4 space-y-3">
            <div className="flex items-end gap-3 -mt-6">
              <Skeleton className="w-9 h-9 ring-2 ring-surface shrink-0" />
              <div className="flex-1 pt-7 space-y-1.5">
                <Skeleton variant="text" className="w-2/3 h-3.5" />
                <Skeleton variant="text" className="w-1/3 h-3" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 py-2.5 border-y border-line-subtle">
              {Array.from({ length: 3 }).map((__, i) => (
                <div key={i} className="space-y-1.5">
                  <Skeleton variant="text" className="w-12 h-2.5" />
                  <Skeleton variant="text" className="w-10 h-4" />
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between pt-1">
              <Skeleton variant="text" className="w-20 h-3" />
              <Skeleton variant="text" className="w-20 h-3" />
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const {
    channels,
    videos,
    tasks,
    loading,
    error,
    refreshAll,
    openQuickAdd,
    toggleTask,
    notify,
  } = useStudio();
  const [addChannelOpen, setAddChannelOpen] = useState(false);
  const [wizardDismissed, setWizardDismissed] = useState(false);
  const navigate = useNavigate();

  const firstName = user?.displayName?.trim().split(/\s+/)[0];
  const greetingTitle = firstName ? `${getGreeting()}, ${firstName}` : getGreeting();

  const channelMap = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);
  const videoMap = useMemo(() => new Map(videos.map((v) => [v.id, v])), [videos]);

  const upcomingVideos = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startTs = startOfToday.getTime();

    return videos
      .filter((v) => {
        if (!v.publishAt) return false;
        if (v.stage === 'Published' || v.stage === 'Analyzed') return false;
        const ts = new Date(v.publishAt).getTime();
        return !Number.isNaN(ts) && ts >= startTs;
      })
      .sort((a, b) => (a.publishAt || '').localeCompare(b.publishAt || ''));
  }, [videos]);

  const nextSevenDays = useMemo(() => {
    const endTs = Date.now() + 7 * 86_400_000;
    return upcomingVideos.filter((v) => {
      const ts = new Date(v.publishAt || '').getTime();
      return !Number.isNaN(ts) && ts <= endTs;
    });
  }, [upcomingVideos]);

  const openTasksPreview = useMemo(() => {
    return tasks
      .filter((t) => !t.done)
      .sort((a, b) => {
        const aOver = isTaskOverdue(a.dueDate, a.done);
        const bOver = isTaskOverdue(b.dueDate, b.done);
        if (aOver !== bOver) return aOver ? -1 : 1;
        if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
        if (a.dueDate) return -1;
        if (b.dueDate) return 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      })
      .slice(0, 6);
  }, [tasks]);

  const openTaskCount = useMemo(() => tasks.filter((t) => !t.done).length, [tasks]);
  const overdueTaskCount = useMemo(
    () => tasks.filter((t) => isTaskOverdue(t.dueDate, t.done)).length,
    [tasks]
  );

  const metricsByChannel = useMemo(() => {
    const now = Date.now();
    const map = new Map<string, ChannelCardMetrics>();

    for (const ch of channels) {
      const chVideos = videos.filter((v) => v.channelId === ch.id);

      const published = chVideos
        .filter((v) => v.stage === 'Published' || v.stage === 'Analyzed')
        .map((v) => v.publishedAt || v.publishAt)
        .filter((iso): iso is string => Boolean(iso))
        .sort((a, b) => b.localeCompare(a));

      const upcoming = chVideos
        .filter((v) => {
          if (!v.publishAt || v.stage === 'Published' || v.stage === 'Analyzed') return false;
          const ts = new Date(v.publishAt).getTime();
          return !Number.isNaN(ts) && ts >= now;
        })
        .sort((a, b) => (a.publishAt || '').localeCompare(b.publishAt || ''));

      const stuckCount = chVideos.filter(
        (v) =>
          v.stage !== 'Published' &&
          v.stage !== 'Analyzed' &&
          v.stage !== 'Idea' &&
          daysSince(v.stageChangedAt || v.updatedAt) > 5
      ).length;

      const overdueCount = chVideos.filter((v) => {
        if (v.stage === 'Published' || v.stage === 'Analyzed' || !v.publishAt) return false;
        const ts = new Date(v.publishAt).getTime();
        return !Number.isNaN(ts) && ts < now;
      }).length;

      map.set(ch.id, {
        lastUploadIso: published[0],
        nextScheduledIso: upcoming[0]?.publishAt,
        stuckCount,
        overdueCount,
      });
    }

    return map;
  }, [channels, videos]);

  return (
    <div className="space-y-6">
      <SectionHeader
        size="page"
        kicker={formatTodayHeading()}
        title={greetingTitle}
        description="Manage your YouTube channels, upcoming publishing schedule, and production tasks from one workspace."
        actions={
          <>
            <Button
              variant="outline"
              size="md"
              leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
              onClick={() => setAddChannelOpen(true)}
            >
              Add Channel
            </Button>
            <Button
              variant="primary"
              size="md"
              leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
              onClick={() => openQuickAdd()}
            >
              Quick Add Idea
            </Button>
          </>
        }
      />

      {error && <ErrorBanner message={error} onRetry={() => void refreshAll()} />}

      {/* Compact next-7-days strip when scheduled items exist */}
      {!loading && nextSevenDays.length > 0 && (
        <section
          aria-label="Next 7 days scheduled uploads"
          className="rounded-[var(--cs-radius-card)] border border-line bg-surface px-4 py-2.5 flex items-center gap-3 overflow-x-auto"
        >
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-fg whitespace-nowrap shrink-0">
            <CalendarDays className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
            Next 7 days
            <span className="font-mono text-[11px] font-medium text-fg-muted tabular-nums">
              ({nextSevenDays.length})
            </span>
          </span>
          <div className="h-4 w-px bg-line shrink-0" aria-hidden="true" />
          <div className="flex items-center gap-2 min-w-0">
            {nextSevenDays.map((video) => {
              const ch = channelMap.get(video.channelId);
              return (
                <Link
                  key={video.id}
                  to={`/channel/${video.channelId}/ideas/${video.id}`}
                  className="inline-flex items-center gap-2 rounded-[var(--cs-radius-sm)] border border-line bg-surface-secondary/70 px-2.5 py-1 text-xs hover:border-line-strong hover:bg-surface-hover transition-colors whitespace-nowrap shrink-0 max-w-[260px]"
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: ch?.color || '#FF0033' }}
                    aria-hidden="true"
                  />
                  <span className="font-medium text-fg truncate">{video.title}</span>
                  <span className="font-mono tabular-nums text-[11px] text-fg-secondary shrink-0">
                    {formatDateShort(video.publishAt)}
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Channels grid */}
      <section aria-label="My Channels" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="cs-section-title">
            Channels{' '}
            {channels.length > 0 && (
              <span className="font-mono text-xs font-normal text-fg-muted tabular-nums ml-1">
                {channels.length}
              </span>
            )}
          </h2>
        </div>

        {loading && channels.length === 0 ? (
          <DashboardSkeleton />
        ) : channels.length === 0 ? (
          !wizardDismissed && !error ? (
            <OnboardingWizard onDismiss={() => setWizardDismissed(true)} />
          ) : (
            <div className="space-y-4">
              <EmptyState
                title="No channels yet"
                description="Add your first YouTube channel to track uploads, schedules, and performance from one place."
                actionLabel="Add channel"
                onAction={() => setAddChannelOpen(true)}
              />
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => navigate('/settings')}
                  className="text-xs font-medium text-fg-secondary hover:text-fg underline underline-offset-2"
                >
                  Or load demo data in Settings
                </button>
              </div>
            </div>
          )
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {channels.map((ch) => (
              <ChannelCard
                key={ch.id}
                channel={ch}
                metrics={
                  metricsByChannel.get(ch.id) || {
                    stuckCount: 0,
                    overdueCount: 0,
                  }
                }
              />
            ))}

            {/* Dashed "+ Add Channel" card */}
            <button
              type="button"
              onClick={() => setAddChannelOpen(true)}
              className="min-h-[240px] rounded-[var(--cs-radius-card)] border border-dashed border-line-strong bg-surface/60 hover:bg-surface hover:border-accent/60 transition-colors flex flex-col items-center justify-center gap-2.5 text-fg-secondary hover:text-fg p-6 focus:outline-none focus-visible:outline-2 focus-visible:outline-[var(--cs-focus-ring)]"
            >
              <span className="w-10 h-10 rounded-full border border-dashed border-line-strong flex items-center justify-center">
                <Plus className="w-5 h-5" aria-hidden="true" />
              </span>
              <span className="text-sm font-medium">Add Channel</span>
            </button>
          </div>
        )}
      </section>

      {/* Balanced 2-column lower workspace overview */}
      {channels.length > 0 && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* My Tasks Card */}
          <Card padding="md" className="flex flex-col">
            <CardHeader>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <CardTitle>My Tasks</CardTitle>
                  {openTaskCount > 0 && (
                    <Badge variant="default" size="sm" mono>
                      {openTaskCount} open
                    </Badge>
                  )}
                  {overdueTaskCount > 0 && (
                    <Badge variant="error" size="sm" mono>
                      {overdueTaskCount} overdue
                    </Badge>
                  )}
                </div>
              </div>
              <Link
                to="/tasks"
                className="inline-flex items-center gap-1 text-xs font-medium text-fg-secondary hover:text-fg whitespace-nowrap shrink-0 transition-colors"
              >
                View all
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </CardHeader>

            <CardContent className="flex-1 mt-3">
              {openTasksPreview.length === 0 ? (
                <div className="rounded-[var(--cs-radius-button)] border border-dashed border-line bg-surface-secondary/50 px-4 py-7 text-center">
                  <p className="text-sm font-medium text-fg">All caught up</p>
                  <p className="text-xs text-fg-secondary mt-1">
                    No open tasks right now. Add tasks from the Tasks page to track production steps.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-line-subtle -mx-2">
                  {openTasksPreview.map((task) => {
                    const ch = task.channelId ? channelMap.get(task.channelId) : undefined;
                    const vid = task.videoId ? videoMap.get(task.videoId) : undefined;
                    const overdue = isTaskOverdue(task.dueDate, task.done);
                    return (
                      <li
                        key={task.id}
                        className="flex items-start gap-2.5 px-2 py-2.5 rounded-[var(--cs-radius-button)] hover:bg-surface-hover transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            void toggleTask(task).catch((err: unknown) =>
                              notify(
                                err instanceof Error ? err.message : 'Could not update task.',
                                'error'
                              )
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
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-fg truncate">{task.title}</p>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-0.5 text-[11px] text-fg-secondary">
                            {ch && <span className="truncate">{ch.name}</span>}
                            {vid && (
                              <Link
                                to={`/channel/${vid.channelId}/ideas/${vid.id}`}
                                className="text-info-text hover:underline truncate max-w-[180px]"
                              >
                                {vid.title}
                              </Link>
                            )}
                          </div>
                        </div>
                        {task.dueDate && (
                          <Badge
                            variant={overdue ? 'error' : 'default'}
                            size="sm"
                            mono
                            className="shrink-0 mt-0.5"
                          >
                            {overdue ? 'Overdue · ' : ''}
                            {formatDateShort(task.dueDate)}
                          </Badge>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Upcoming Publishing Card */}
          <Card padding="md" className="flex flex-col">
            <CardHeader>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <CardTitle>Upcoming Publishing</CardTitle>
                  {upcomingVideos.length > 0 && (
                    <Badge variant="default" size="sm" mono>
                      {upcomingVideos.length} scheduled
                    </Badge>
                  )}
                </div>
              </div>
              <Link
                to="/calendar"
                className="inline-flex items-center gap-1 text-xs font-medium text-fg-secondary hover:text-fg whitespace-nowrap shrink-0 transition-colors"
              >
                Open calendar
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </CardHeader>

            <CardContent className="flex-1 mt-3">
              {upcomingVideos.length === 0 ? (
                <div className="rounded-[var(--cs-radius-button)] border border-dashed border-line bg-surface-secondary/50 px-4 py-7 text-center">
                  <p className="text-sm font-medium text-fg">Nothing scheduled</p>
                  <p className="text-xs text-fg-secondary mt-1">
                    Assign target publish dates on your Master Calendar to plan upcoming uploads.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-line-subtle -mx-2">
                  {upcomingVideos.slice(0, 6).map((video) => {
                    const ch = channelMap.get(video.channelId);
                    return (
                      <li key={video.id}>
                        <Link
                          to={`/channel/${video.channelId}/ideas/${video.id}`}
                          className="flex items-center gap-3 px-2 py-2.5 rounded-[var(--cs-radius-button)] hover:bg-surface-hover transition-colors"
                        >
                          {ch ? (
                            <ChannelAvatar
                              src={ch.avatarUrl}
                              name={ch.name}
                              color={ch.color}
                              size="xs"
                            />
                          ) : (
                            <span className="w-5 h-5 rounded-[var(--cs-radius-xs)] bg-surface-secondary shrink-0" />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-fg truncate">{video.title}</p>
                            <p className="text-[11px] text-fg-secondary truncate">
                              {ch?.name || 'Channel'} · {video.stage}
                            </p>
                          </div>
                          <span
                            className={cn(
                              'font-mono tabular-nums text-[11px] text-fg-secondary shrink-0'
                            )}
                          >
                            {formatDateShort(video.publishAt)}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </section>
      )}

      <AddChannelModal open={addChannelOpen} onClose={() => setAddChannelOpen(false)} />
    </div>
  );
}
