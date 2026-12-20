import { useState, type FormEvent } from 'react';
import { ExternalLink, Save } from 'lucide-react';
import { AssetRightsWarningBanner } from '@/src/components/assets/AssetModal';
import { SeoPackGenerator } from '@/src/components/video/SeoPackGenerator';
import { YouTubeDraftPushCard } from '@/src/components/video/YouTubeDraftPushCard';
import { useStudio } from '@/src/contexts/StudioContext';
import { CHECKLIST_ITEMS } from '@/src/lib/constants';
import { isValidSafeUrl, toDateTimeInputValue } from '@/src/lib/utils';
import type { Channel, Video, VideoChecklist } from '@/src/types/models';

export function VideoPublishTab({
  video,
  channel,
  unapprovedAssetCount = 0,
  onUpdated,
}: {
  video: Video;
  channel?: Channel;
  unapprovedAssetCount?: number;
  onUpdated: (patch: Partial<Video>) => Promise<void>;
}) {
  const { notify } = useStudio();
  const [description, setDescription] = useState(video.description || '');
  const [tagsText, setTagsText] = useState((video.tags || []).join(', '));
  const [publishAt, setPublishAt] = useState(toDateTimeInputValue(video.publishAt));
  const [youtubeUrl, setYoutubeUrl] = useState(video.youtubeUrl || '');
  const [checklist, setChecklist] = useState<VideoChecklist>({ ...video.checklist });
  const [saving, setSaving] = useState(false);

  async function toggleCheck(key: keyof VideoChecklist) {
    const next = { ...checklist, [key]: !checklist[key] };
    setChecklist(next);
    await onUpdated({ checklist: next });
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (youtubeUrl.trim() && !isValidSafeUrl(youtubeUrl.trim())) {
      notify('YouTube URL must start with https:// or http://.', 'error');
      return;
    }
    const tags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 50);

    setSaving(true);
    try {
      await onUpdated({
        description: description.trim(),
        tags,
        publishAt: publishAt ? new Date(publishAt).toISOString() : '',
        youtubeUrl: youtubeUrl.trim(),
        checklist,
      });
      notify('Publish details saved.', 'success');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4 max-w-4xl">
      <AssetRightsWarningBanner count={unapprovedAssetCount} />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <form
        onSubmit={(e) => void handleSave(e)}
        className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4"
      >
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Description</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={7}
            placeholder="Chapters, key links, pinned comment draft…"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            Tags <span className="font-normal text-slate-400">(comma separated)</span>
          </label>
          <input
            type="text"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            placeholder="gpu thermals, vapor chamber, laptop review"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Publish date & time
            </label>
            <input
              type="datetime-local"
              value={publishAt}
              onChange={(e) => setPublishAt(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              YouTube URL (once live)
            </label>
            <div className="flex gap-2">
              <input
                type="url"
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                placeholder="https://youtu.be/..."
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
              />
              {isValidSafeUrl(youtubeUrl) && (
                <a
                  href={youtubeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 flex items-center"
                  aria-label="Open YouTube URL"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
            </div>
          </div>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving…' : 'Save publish details'}
        </button>
      </form>

      <aside className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-3 h-fit">
        <h3 className="font-display text-sm font-semibold">Launch checklist</h3>
        <AssetRightsWarningBanner count={unapprovedAssetCount} />
        <div className="space-y-2.5">
          {CHECKLIST_ITEMS.map(({ key, label }) => (
            <label key={key} className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={checklist[key]}
                onChange={() => void toggleCheck(key)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span className={checklist[key] ? 'line-through text-slate-400' : 'text-slate-700 dark:text-slate-300'}>
                {label}
              </span>
            </label>
          ))}
        </div>
      </aside>
      </div>

      <SeoPackGenerator
        video={video}
        channel={channel}
        currentDescription={description}
        currentTagsText={tagsText}
        onApplyDescription={setDescription}
        onApplyTags={setTagsText}
      />

      <YouTubeDraftPushCard
        video={video}
        description={description}
        tagsText={tagsText}
        youtubeUrl={youtubeUrl}
        onUploaded={async (nextUrl, nextVideoId) => {
          setYoutubeUrl(nextUrl);
          await onUpdated({
            youtubeUrl: nextUrl,
            youtubeVideoId: nextVideoId,
            checklist: { ...checklist, uploadScheduled: true },
          });
        }}
      />
    </div>
  );
}
