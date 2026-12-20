import { useMemo, useState } from 'react';
import { Columns2, Monitor, Moon, Smartphone, Sun, Tv } from 'lucide-react';
import { ChannelAvatar } from '@/src/components/ui/Primitives';
import { cn } from '@/src/lib/utils';
import type { Channel, ThumbnailOption, Video } from '@/src/types/models';

type MockupLayout = 'desktop' | 'mobile' | 'sidebar';

function formatDurationLabel(video: Video): string {
  if (video.duration && video.duration.trim()) return video.duration.trim();
  if (typeof video.targetLength === 'number' && video.targetLength > 0) {
    const mins = Math.floor(video.targetLength);
    const secs = Math.round((video.targetLength - mins) * 60);
    return `${mins}:${String(secs).padStart(2, '0')}`;
  }
  return video.format === 'short' ? '0:58' : '12:34';
}

function truncateTitle(title: string, maxChars: number): { text: string; truncated: boolean } {
  if (title.length <= maxChars) return { text: title, truncated: false };
  return { text: `${title.slice(0, maxChars - 1).trimEnd()}…`, truncated: true };
}

function ThumbnailCardVisual({
  option,
  video,
  channel,
  layout,
  darkMode,
  titleText,
}: {
  option: ThumbnailOption | null;
  video: Video;
  channel: Channel;
  layout: MockupLayout;
  darkMode: boolean;
  titleText: string;
}) {
  const durationLabel = formatDurationLabel(video);
  const bg = darkMode ? 'bg-[#0F0F0F] text-[#F1F1F1]' : 'bg-white text-[#0F0F0F]';
  const muted = darkMode ? 'text-[#AAAAAA]' : 'text-[#606060]';
  const limit = layout === 'sidebar' ? 50 : layout === 'mobile' ? 58 : 65;
  const { text: displayTitle, truncated } = truncateTitle(titleText, limit);

  const thumbFrame = (
    <div
      className={cn(
        'relative overflow-hidden bg-slate-900 shrink-0',
        layout === 'sidebar' ? 'w-40 aspect-video rounded-lg' : 'w-full aspect-video',
        layout === 'desktop' ? 'rounded-xl' : layout === 'mobile' ? 'rounded-none' : ''
      )}
    >
      {option?.imageUrl ? (
        <img
          src={option.imageUrl}
          alt={option.concept || option.textOverlay || video.title}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full bg-gradient-to-br from-slate-800 via-slate-900 to-black flex items-center justify-center p-3">
          <span
            className={cn(
              'font-display font-bold text-white text-center uppercase tracking-tight drop-shadow leading-tight',
              layout === 'sidebar' ? 'text-xs' : layout === 'mobile' ? 'text-lg' : 'text-xl'
            )}
          >
            {option?.textOverlay || 'Thumbnail Preview'}
          </span>
        </div>
      )}
      {option?.imageUrl && option?.textOverlay && (
        <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent flex items-end justify-center p-2.5">
          <span
            className={cn(
              'font-display font-bold text-white text-center uppercase tracking-tight drop-shadow',
              layout === 'sidebar' ? 'text-[10px]' : 'text-sm'
            )}
          >
            {option.textOverlay}
          </span>
        </div>
      )}
      <span className="absolute bottom-1.5 right-1.5 px-1 py-0.5 rounded bg-black/85 text-white font-mono text-[10px] font-semibold leading-none tabular-nums">
        {durationLabel}
      </span>
    </div>
  );

  if (layout === 'sidebar') {
    return (
      <div className={cn('rounded-xl p-3 flex gap-2.5 border', bg, darkMode ? 'border-slate-800' : 'border-slate-200')}>
        {thumbFrame}
        <div className="min-w-0 flex-1 space-y-1 py-0.5">
          <p className="text-[13px] font-medium leading-snug line-clamp-2">{displayTitle}</p>
          <p className={cn('text-[11px] truncate', muted)}>{channel.name}</p>
          <p className={cn('text-[11px]', muted)}>14K views · 2 hours ago</p>
          {truncated && (
            <p className="text-[10px] text-amber-500 font-medium">Truncates in sidebar ({titleText.length} chars)</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'rounded-xl overflow-hidden border',
        bg,
        darkMode ? 'border-slate-800' : 'border-slate-200',
        layout === 'mobile' ? 'max-w-[360px]' : 'w-full'
      )}
    >
      {thumbFrame}
      <div className={cn('flex gap-3', layout === 'mobile' ? 'p-3' : 'pt-3 pb-3 px-1')}>
        <div className="shrink-0 pt-0.5">
          <ChannelAvatar src={channel.avatarUrl} name={channel.name} color={channel.color} size="sm" />
        </div>
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className={cn('font-semibold leading-snug line-clamp-2', layout === 'mobile' ? 'text-[14px]' : 'text-[15px]')}>
            {displayTitle}
          </p>
          <p className={cn('text-xs truncate', muted)}>
            {layout === 'mobile'
              ? `${channel.name} · 14K views · 2h ago`
              : channel.name}
          </p>
          {layout === 'desktop' && (
            <p className={cn('text-xs', muted)}>14K views · 2 hours ago</p>
          )}
          {truncated && (
            <p className="text-[10px] text-amber-500 font-medium pt-0.5">
              Title truncates past {limit} chars ({titleText.length} total)
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export function ThumbnailFeedMockup({
  video,
  channel,
  options,
}: {
  video: Video;
  channel: Channel;
  options: ThumbnailOption[];
}) {
  const [layout, setLayout] = useState<MockupLayout>('desktop');
  const [darkPreview, setDarkPreview] = useState(true);
  const [compareMode, setCompareMode] = useState(false);

  const titleCandidates = useMemo(() => {
    const raw = [video.title, ...(video.titleOptions || [])]
      .map((t) => t.trim())
      .filter(Boolean);
    return Array.from(new Set(raw));
  }, [video.title, video.titleOptions]);

  const [selectedTitle, setSelectedTitle] = useState(video.title);
  const activeTitle = titleCandidates.includes(selectedTitle) ? selectedTitle : video.title;

  const chosenOption = useMemo(
    () => options.find((o) => o.chosen) || options[0] || null,
    [options]
  );
  const [selectedOptionId, setSelectedOptionId] = useState<string>('');
  const [compareOptionId, setCompareOptionId] = useState<string>('');

  const primaryOption =
    options.find((o) => o.id === selectedOptionId) || chosenOption;
  const secondaryOption =
    options.find((o) => o.id === compareOptionId && o.id !== primaryOption?.id) ||
    options.find((o) => o.id !== primaryOption?.id) ||
    null;

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            YouTube feed preview &amp; A/B mockup
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Test legibility, title truncation, and light/dark contrast before publishing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-[#0B0D11]">
            {(
              [
                { key: 'desktop', label: 'Desktop', icon: Monitor },
                { key: 'mobile', label: 'Mobile', icon: Smartphone },
                { key: 'sidebar', label: 'Sidebar', icon: Tv },
              ] as const
            ).map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => setLayout(key)}
                className={cn(
                  'inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors',
                  layout === key
                    ? 'bg-white dark:bg-[#1C212B] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setDarkPreview((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            title="Toggle YouTube preview theme"
          >
            {darkPreview ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            {darkPreview ? 'Dark YT' : 'Light YT'}
          </button>

          {options.length >= 2 && (
            <button
              type="button"
              onClick={() => setCompareMode((v) => !v)}
              className={cn(
                'inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors',
                compareMode
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              )}
            >
              <Columns2 className="w-3.5 h-3.5" />
              Compare A/B
            </button>
          )}
        </div>
      </div>

      {/* Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div>
          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            Title to preview ({activeTitle.length} chars)
          </label>
          <select
            value={activeTitle}
            onChange={(e) => setSelectedTitle(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
          >
            {titleCandidates.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        {options.length > 0 && (
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              {compareMode ? 'Variant A thumbnail' : 'Thumbnail option'}
            </label>
            <select
              value={primaryOption?.id || ''}
              onChange={(e) => setSelectedOptionId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            >
              {options.map((o, idx) => (
                <option key={o.id} value={o.id}>
                  {o.chosen ? '★ ' : ''}Option {idx + 1}: {o.textOverlay || o.concept || 'Untitled'}
                </option>
              ))}
            </select>
          </div>
        )}

        {compareMode && options.length >= 2 && (
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Variant B thumbnail
            </label>
            <select
              value={secondaryOption?.id || ''}
              onChange={(e) => setCompareOptionId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            >
              {options
                .filter((o) => o.id !== primaryOption?.id)
                .map((o, idx) => (
                  <option key={o.id} value={o.id}>
                    {o.chosen ? '★ ' : ''}Alt {idx + 1}: {o.textOverlay || o.concept || 'Untitled'}
                  </option>
                ))}
            </select>
          </div>
        )}
      </div>

      {/* Preview stage */}
      <div
        className={cn(
          'rounded-xl p-4 sm:p-5 border',
          darkPreview
            ? 'bg-[#0F0F0F] border-slate-800'
            : 'bg-[#F9F9F9] border-slate-200'
        )}
      >
        <div
          className={cn(
            'grid gap-4',
            compareMode && secondaryOption ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1',
            !compareMode && layout === 'desktop' && 'max-w-[400px]',
            !compareMode && layout === 'sidebar' && 'max-w-[420px]'
          )}
        >
          <div className="space-y-1.5">
            {compareMode && (
              <span className="inline-block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Variant A
              </span>
            )}
            <ThumbnailCardVisual
              option={primaryOption}
              video={video}
              channel={channel}
              layout={layout}
              darkMode={darkPreview}
              titleText={activeTitle}
            />
          </div>

          {compareMode && secondaryOption && (
            <div className="space-y-1.5">
              <span className="inline-block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Variant B
              </span>
              <ThumbnailCardVisual
                option={secondaryOption}
                video={video}
                channel={channel}
                layout={layout}
                darkMode={darkPreview}
                titleText={activeTitle}
              />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
