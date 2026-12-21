import { useState, type FormEvent } from 'react';
import { ExternalLink, Save } from 'lucide-react';
import { AssetRightsWarningBanner } from '@/src/components/assets/AssetModal';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Textarea,
} from '@/src/components/ui/Primitives';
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
    <div className="space-y-5">
      <AssetRightsWarningBanner count={unapprovedAssetCount} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card padding="md" className="lg:col-span-8">
          <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
            <CardHeader>
              <CardTitle>Publishing details</CardTitle>
              <CardDescription>
                YouTube description, tags, scheduled release time, and live video link.
              </CardDescription>
            </CardHeader>

            <CardContent className="pt-2 space-y-4">
              <Textarea
                label="Description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={7}
                placeholder="Chapters, key links, pinned comment draft…"
              />
              <Input
                label="Tags"
                hint="Comma separated (max 50)."
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="gpu thermals, vapor chamber, laptop review"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Publish date & time"
                  type="datetime-local"
                  mono
                  value={publishAt}
                  onChange={(e) => setPublishAt(e.target.value)}
                />
                <div className="flex items-start gap-2">
                  <Input
                    label="YouTube URL (once live)"
                    type="url"
                    value={youtubeUrl}
                    onChange={(e) => setYoutubeUrl(e.target.value)}
                    placeholder="https://youtu.be/..."
                    wrapperClassName="flex-1"
                  />
                  {isValidSafeUrl(youtubeUrl) && (
                    <a
                      href={youtubeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-[25px] h-[var(--cs-control-md)] w-[var(--cs-control-md)] rounded-[var(--cs-radius-button)] border border-line bg-surface flex items-center justify-center text-fg-secondary hover:text-fg hover:bg-surface-hover shrink-0 transition-colors"
                      aria-label="Open YouTube URL"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  )}
                </div>
              </div>
              <div className="flex justify-end">
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  loading={saving}
                  leftIcon={<Save className="w-4 h-4" />}
                >
                  {saving ? 'Saving…' : 'Save publish details'}
                </Button>
              </div>
            </CardContent>
          </form>
        </Card>

        <Card padding="md" className="lg:col-span-4 h-fit space-y-3">
          <CardHeader>
            <CardTitle>Launch checklist</CardTitle>
            <CardDescription>Verify final items before scheduling.</CardDescription>
          </CardHeader>
          <CardContent className="pt-2 space-y-2.5">
            {CHECKLIST_ITEMS.map(({ key, label }) => (
              <label key={key} className="flex items-center gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={checklist[key]}
                  onChange={() => void toggleCheck(key)}
                  className="rounded border-line accent-[var(--cs-accent)]"
                />
                <span className={checklist[key] ? 'line-through text-fg-muted' : 'text-fg'}>
                  {label}
                </span>
              </label>
            ))}
          </CardContent>
        </Card>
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
