import { useEffect, useState, type FormEvent } from 'react';
import { Check, Plus, Sparkles, Trash2 } from 'lucide-react';
import {
  AiBadge,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmationDialog,
  ErrorBanner,
  IconButton,
  Input,
  LoadingRows,
  Textarea,
} from '@/src/components/ui/Primitives';
import { ThumbnailFeedMockup } from '@/src/components/video/ThumbnailFeedMockup';
import { activityRepo, thumbnailRepo } from '@/src/data/repositories';
import { useStudio } from '@/src/contexts/StudioContext';
import { aiService } from '@/src/services/aiService';
import { cn, isValidSafeUrl } from '@/src/lib/utils';
import type { Channel, ThumbnailOption, Video } from '@/src/types/models';

export function VideoThumbnailTab({
  video,
  channel,
  onThumbnailsChange,
}: {
  video: Video;
  channel: Channel;
  onThumbnailsChange?: (options: ThumbnailOption[]) => void;
}) {
  const { notify } = useStudio();
  const [options, setOptions] = useState<ThumbnailOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [concept, setConcept] = useState('');
  const [textOverlay, setTextOverlay] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [aiIdeas, setAiIdeas] = useState<string[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ThumbnailOption | null>(null);

  useEffect(() => {
    setLoading(true);
    thumbnailRepo
      .listByVideo(video.id)
      .then((rows) => {
        setOptions(rows);
        onThumbnailsChange?.(rows);
      })
      .catch(() => notify('Failed to load thumbnails.', 'error'))
      .finally(() => setLoading(false));
  }, [video.id, notify]);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (!concept.trim() && !textOverlay.trim()) return;
    if (imageUrl.trim() && !isValidSafeUrl(imageUrl.trim())) {
      notify('Image link must be a valid https:// or http:// URL.', 'error');
      return;
    }
    try {
      const created = await thumbnailRepo.create({
        videoId: video.id,
        concept: concept.trim(),
        textOverlay: textOverlay.trim(),
        imageUrl: imageUrl.trim(),
        chosen: options.length === 0,
        source: 'manual',
      });
      setOptions((prev) => {
        const next = [created, ...prev];
        onThumbnailsChange?.(next);
        return next;
      });
      setConcept('');
      setTextOverlay('');
      setImageUrl('');
      notify('Thumbnail concept saved.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to save thumbnail.', 'error');
    }
  }

  async function markChosen(target: ThumbnailOption) {
    await Promise.all(
      options.map((opt) =>
        thumbnailRepo.update(opt.id, { chosen: opt.id === target.id })
      )
    );
    setOptions((prev) => {
      const next = prev.map((o) => ({ ...o, chosen: o.id === target.id }));
      onThumbnailsChange?.(next);
      return next;
    });
    notify('Marked chosen thumbnail.', 'success');
  }

  async function confirmRemove() {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    try {
      await thumbnailRepo.remove(id);
      setOptions((prev) => {
        const next = prev.filter((o) => o.id !== id);
        onThumbnailsChange?.(next);
        return next;
      });
      notify('Thumbnail option removed.', 'info');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to delete thumbnail.', 'error');
    }
  }

  async function generateTextIdeas() {
    setAiError(null);
    setAiLoading(true);
    try {
      const ideas = await aiService.generate('thumbnailTextIdeas', {
        channel: {
          name: channel.name,
          niche: channel.niche,
          language: channel.language,
          bible: channel.bible,
          bibleDetails: channel.bibleDetails,
          description: channel.description,
          pillars: channel.pillars,
        },
        title: video.title,
        hook: video.hook,
        angle: video.angle,
      });
      setAiIdeas(ideas);
      await activityRepo.log(video.id, 'ai', `Generated ${ideas.length} thumbnail text ideas`);
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'AI request failed.');
    } finally {
      setAiLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      {aiError && <ErrorBanner message={aiError} />}

      <Card padding="md">
        <form onSubmit={(e) => void handleAdd(e)} className="space-y-4">
          <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Thumbnail concepts</CardTitle>
              <CardDescription>
                Capture overlay text, visual framing, and preview URLs to A/B test in the YouTube feed mockup below.
              </CardDescription>
            </div>
            <Button
              variant="secondary"
              size="sm"
              loading={aiLoading}
              onClick={() => void generateTextIdeas()}
              leftIcon={<Sparkles className="w-3.5 h-3.5" />}
            >
              {aiLoading ? 'Generating…' : 'Generate 10 text ideas'}
            </Button>
          </CardHeader>

          <CardContent className="pt-2 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                value={textOverlay}
                onChange={(e) => setTextOverlay(e.target.value)}
                placeholder="Overlay text (2–4 words)"
                aria-label="Thumbnail overlay text"
              />
              <Input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="Image link or Drive preview URL (optional)"
                aria-label="Thumbnail image URL"
              />
            </div>
            <Textarea
              value={concept}
              onChange={(e) => setConcept(e.target.value)}
              rows={2}
              placeholder="Visual concept, framing, contrast, focal object…"
              aria-label="Thumbnail visual concept"
            />
            <div className="flex justify-end">
              <Button
                type="submit"
                variant="primary"
                size="sm"
                leftIcon={<Plus className="w-3.5 h-3.5" />}
              >
                Save option
              </Button>
            </div>

            {aiIdeas.length > 0 && (
              <div className="pt-3 border-t border-line-subtle space-y-2">
                <p className="text-xs text-fg-secondary flex items-center gap-2">
                  <AiBadge /> Click an idea to fill overlay text
                </p>
                <div className="flex flex-wrap gap-2">
                  {aiIdeas.map((idea, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setTextOverlay(idea)}
                      className="px-3 py-1.5 text-xs font-medium rounded-[var(--cs-radius-button)] border border-line bg-surface-secondary/50 text-fg hover:border-line-strong hover:bg-surface-hover transition-colors"
                    >
                      {idea}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </form>
      </Card>

      {loading ? (
        <LoadingRows count={2} />
      ) : options.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {options.map((opt) => (
            <Card
              key={opt.id}
              padding="none"
              className={cn(
                'overflow-hidden flex flex-col',
                opt.chosen ? 'border-accent ring-1 ring-accent' : ''
              )}
            >
              <div className="aspect-video bg-[#181818] relative flex items-center justify-center overflow-hidden">
                {opt.imageUrl ? (
                  <img
                    src={opt.imageUrl}
                    alt={opt.concept || opt.textOverlay}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover opacity-85"
                  />
                ) : null}
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent flex items-center justify-center p-4">
                  <span className="font-display font-bold text-lg text-white text-center uppercase tracking-tight drop-shadow">
                    {opt.textOverlay || 'Concept'}
                  </span>
                </div>
                {opt.chosen && (
                  <div className="absolute top-2 left-2">
                    <Badge variant="accent" size="sm" icon={<Check className="w-3 h-3" />}>
                      Chosen
                    </Badge>
                  </div>
                )}
              </div>
              <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                <p className="text-xs text-fg-secondary leading-relaxed">
                  {opt.concept || 'No concept notes.'}
                </p>
                <div className="flex items-center justify-between pt-2 border-t border-line-subtle">
                  <Button
                    variant={opt.chosen ? 'secondary' : 'outline'}
                    size="sm"
                    onClick={() => void markChosen(opt)}
                    leftIcon={<Check className="w-3.5 h-3.5" />}
                  >
                    {opt.chosen ? 'Chosen' : 'Choose'}
                  </Button>
                  <IconButton
                    label="Delete thumbnail option"
                    size="sm"
                    variant="ghost"
                    icon={<Trash2 className="w-3.5 h-3.5" />}
                    onClick={() => setDeleteTarget(opt)}
                    className="text-fg-muted hover:text-danger-text hover:bg-danger-soft"
                  />
                </div>
              </div>
            </Card>
          ))}
        </div>
      ) : null}

      {!loading && (
        <ThumbnailFeedMockup video={video} channel={channel} options={options} />
      )}

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        title="Remove thumbnail option?"
        description="This removes the thumbnail concept from this video workspace. External image files are not deleted."
        confirmLabel="Remove"
        variant="destructive"
        onConfirm={() => void confirmRemove()}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
