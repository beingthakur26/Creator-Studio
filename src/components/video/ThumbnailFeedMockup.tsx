import { useMemo, useState } from 'react';
import { Columns2, Monitor, Moon, Smartphone, Sun, Tv } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ChannelAvatar,
  Select,
  Tabs,
} from '@/src/components/ui/Primitives';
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
  // Intentional YouTube platform preview surface colors
  const bg = darkMode ? 'bg-[#0F0F0F] text-[#F1F1F1]' : 'bg-white text-[#0F0F0F]';
  const muted = darkMode ? 'text-[#AAAAAA]' : 'text-[#606060]';
  const frameBorder = darkMode ? 'border-[#272727]' : 'border-[#E5E5E5]';
  const limit = layout === 'sidebar' ? 50 : layout === 'mobile' ? 58 : 65;
  const { text: displayTitle, truncated } = truncateTitle(titleText, limit);

  const thumbFrame = (
    <div
      className={cn(
        'relative overflow-hidden bg-[#181818] shrink-0',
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
        <div className="w-full h-full bg-gradient-to-br from-[#272727] via-[#161616] to-[#0A0A0A] flex items-center justify-center p-3">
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
      <div className={cn('rounded-xl p-3 flex gap-2.5 border', bg, frameBorder)}>
        {thumbFrame}
        <div className="min-w-0 flex-1 space-y-1 py-0.5">
          <p className="text-[13px] font-medium leading-snug line-clamp-2">{displayTitle}</p>
          <p className={cn('text-[11px] truncate', muted)}>{channel.name}</p>
          <p className={cn('text-[11px]', muted)}>14K views · 2 hours ago</p>
          {truncated && (
            <p className="text-[10px] text-warning-text font-medium">
              Truncates in sidebar ({titleText.length} chars)
            </p>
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
        frameBorder,
        layout === 'mobile' ? 'max-w-[360px]' : 'w-full'
      )}
    >
      {thumbFrame}
      <div className={cn('flex gap-3', layout === 'mobile' ? 'p-3' : 'pt-3 pb-3 px-2')}>
        <div className="shrink-0 pt-0.5">
          <ChannelAvatar src={channel.avatarUrl} name={channel.name} color={channel.color} size="sm" />
        </div>
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className={cn('font-semibold leading-snug line-clamp-2', layout === 'mobile' ? 'text-[14px]' : 'text-[15px]')}>
            {displayTitle}
          </p>
          <p className={cn('text-xs truncate', muted)}>
            {layout === 'mobile' ? `${channel.name} · 14K views · 2h ago` : channel.name}
          </p>
          {layout === 'desktop' && (
            <p className={cn('text-xs', muted)}>14K views · 2 hours ago</p>
          )}
          {truncated && (
            <p className="text-[10px] text-warning-text font-medium pt-0.5">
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
    <Card padding="md">
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle>YouTube feed preview &amp; A/B mockup</CardTitle>
          <CardDescription>
            Test legibility, title truncation, and light/dark contrast before publishing.
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Tabs<MockupLayout>
            variant="segmented"
            ariaLabel="YouTube preview layout"
            value={layout}
            onChange={setLayout}
            items={[
              { value: 'desktop', label: 'Desktop', icon: <Monitor className="w-3.5 h-3.5" /> },
              { value: 'mobile', label: 'Mobile', icon: <Smartphone className="w-3.5 h-3.5" /> },
              { value: 'sidebar', label: 'Sidebar', icon: <Tv className="w-3.5 h-3.5" /> },
            ]}
          />

          <Button
            variant="outline"
            size="sm"
            onClick={() => setDarkPreview((v) => !v)}
            leftIcon={darkPreview ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            title="Toggle YouTube preview theme"
          >
            {darkPreview ? 'Dark YT' : 'Light YT'}
          </Button>

          {options.length >= 2 && (
            <Button
              variant={compareMode ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => setCompareMode((v) => !v)}
              leftIcon={<Columns2 className="w-3.5 h-3.5" />}
            >
              Compare A/B
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="pt-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <Select
            label={`Title to preview (${activeTitle.length} chars)`}
            size="sm"
            value={activeTitle}
            onChange={(e) => setSelectedTitle(e.target.value)}
            options={titleCandidates.map((t) => ({ value: t, label: t }))}
          />

          {options.length > 0 && (
            <Select
              label={compareMode ? 'Variant A thumbnail' : 'Thumbnail option'}
              size="sm"
              value={primaryOption?.id || ''}
              onChange={(e) => setSelectedOptionId(e.target.value)}
              options={options.map((o, idx) => ({
                value: o.id,
                label: `${o.chosen ? '★ ' : ''}Option ${idx + 1}: ${o.textOverlay || o.concept || 'Untitled'}`,
              }))}
            />
          )}

          {compareMode && options.length >= 2 && (
            <Select
              label="Variant B thumbnail"
              size="sm"
              value={secondaryOption?.id || ''}
              onChange={(e) => setCompareOptionId(e.target.value)}
              options={options
                .filter((o) => o.id !== primaryOption?.id)
                .map((o, idx) => ({
                  value: o.id,
                  label: `${o.chosen ? '★ ' : ''}Alt ${idx + 1}: ${o.textOverlay || o.concept || 'Untitled'}`,
                }))}
            />
          )}
        </div>

        <div
          className={cn(
            'rounded-[var(--cs-radius-card)] p-4 sm:p-5 border',
            darkPreview
              ? 'bg-[#0F0F0F] border-[#272727]'
              : 'bg-[#F9F9F9] border-[#E5E5E5]'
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
                <span className="inline-block text-[10px] font-mono font-semibold uppercase tracking-wide text-[#AAAAAA]">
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
                <span className="inline-block text-[10px] font-mono font-semibold uppercase tracking-wide text-[#AAAAAA]">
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
      </CardContent>
    </Card>
  );
}
