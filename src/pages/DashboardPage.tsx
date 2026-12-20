import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarDays, Plus } from 'lucide-react';
import { AddChannelModal } from '@/src/components/AddChannelModal';
import { OnboardingWizard } from '@/src/components/OnboardingWizard';
import { ChannelCard, type ChannelCardMetrics } from '@/src/components/dashboard/ChannelCard';
import { EmptyState, ErrorBanner } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { daysSince, formatDateShort } from '@/src/lib/utils';

function DashboardSkeleton() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" aria-label="Loading channels">
      {Array.from({ length: 6 }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] overflow-hidden animate-pulse"
        >
          <div className="h-16 bg-slate-200 dark:bg-slate-800" />
          <div className="px-4 pb-4 space-y-3">
            <div className="flex items-end gap-3 -mt-6">
              <div className="w-9 h-9 rounded-lg bg-slate-300 dark:bg-slate-700 ring-2 ring-white dark:ring-[#13161C]" />
              <div className="flex-1 pt-7 space-y-1.5">
                <div className="h-3.5 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-3 w-1/3 rounded bg-slate-200 dark:bg-slate-800" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 py-2.5 border-y border-slate-100 dark:border-slate-800/80">
              {Array.from({ length: 3 }).map((__, i) => (
                <div key={i} className="space-y-1.5">
                  <div className="h-2.5 w-12 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-4 w-10 rounded bg-slate-200 dark:bg-slate-800" />
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between pt-1">
              <div className="h-3 w-20 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-3 w-20 rounded bg-slate-200 dark:bg-slate-800" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function DashboardPage() {
  const { channels, videos, loading, error, refreshAll } = useStudio();
  const [addChannelOpen, setAddChannelOpen] = useState(false);
  const [wizardDismissed, setWizardDismissed] = useState(false);
  const navigate = useNavigate();

  const channelMap = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);

  const nextSevenDays = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startTs = startOfToday.getTime();
    const endTs = Date.now() + 7 * 86_400_000;

    return videos
      .filter((v) => {
        if (!v.publishAt) return false;
        if (v.stage === 'Published' || v.stage === 'Analyzed') return false;
        const ts = new Date(v.publishAt).getTime();
        return !Number.isNaN(ts) && ts >= startTs && ts <= endTs;
      })
      .sort((a, b) => (a.publishAt || '').localeCompare(b.publishAt || ''));
  }, [videos]);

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
    <div className="space-y-5">
      {error && <ErrorBanner message={error} onRetry={() => void refreshAll()} />}

      {/* Thin "Next 7 days" strip (hidden when empty) */}
      {!loading && nextSevenDays.length > 0 && (
        <section
          aria-label="Next 7 days scheduled uploads"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] px-4 py-2.5 flex items-center gap-3 overflow-x-auto"
        >
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0">
            <CalendarDays className="w-3.5 h-3.5 text-slate-400" />
            Next 7 days
          </span>
          <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 shrink-0" aria-hidden="true" />
          <div className="flex items-center gap-2 min-w-0">
            {nextSevenDays.map((video) => {
              const ch = channelMap.get(video.channelId);
              return (
                <Link
                  key={video.id}
                  to={`/video/${video.id}`}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0B0D11]/70 px-2.5 py-1 text-xs hover:border-slate-300 dark:hover:border-slate-700 transition-colors whitespace-nowrap shrink-0 max-w-[260px]"
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: ch?.color || '#2563EB' }}
                    aria-hidden="true"
                  />
                  <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                    {video.title}
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                    {formatDateShort(video.publishAt)}
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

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
                className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 underline underline-offset-2"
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

          {/* Dashed "+ Add channel" card */}
          <button
            type="button"
            onClick={() => setAddChannelOpen(true)}
            className="min-h-[210px] rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white/40 dark:bg-[#13161C]/40 hover:bg-white dark:hover:bg-[#13161C] hover:border-blue-400 dark:hover:border-blue-500/70 transition-colors flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 p-6"
          >
            <span className="w-10 h-10 rounded-full border border-dashed border-current flex items-center justify-center">
              <Plus className="w-5 h-5" />
            </span>
            <span className="text-sm font-medium">Add channel</span>
          </button>
        </div>
      )}

      <AddChannelModal open={addChannelOpen} onClose={() => setAddChannelOpen(false)} />
    </div>
  );
}
