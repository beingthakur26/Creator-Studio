import { useEffect, useState, type FormEvent } from 'react';
import { Check, Plus, Sparkles, Trash2 } from 'lucide-react';
import { AiBadge, ErrorBanner, LoadingRows } from '@/src/components/ui/Primitives';
import { ThumbnailFeedMockup } from '@/src/components/video/ThumbnailFeedMockup';
import { activityRepo, thumbnailRepo } from '@/src/data/repositories';
import { useStudio } from '@/src/contexts/StudioContext';
import { aiService } from '@/src/services/aiService';
import { isValidSafeUrl } from '@/src/lib/utils';
import type { Channel, ThumbnailOption, Video } from '@/src/types/models';

export function VideoThumbnailTab({ video, channel }: { video: Video; channel: Channel }) {
  const { notify } = useStudio();
  const [options, setOptions] = useState<ThumbnailOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [concept, setConcept] = useState('');
  const [textOverlay, setTextOverlay] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [aiIdeas, setAiIdeas] = useState<string[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    thumbnailRepo
      .listByVideo(video.id)
      .then(setOptions)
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
      setOptions((prev) => [created, ...prev]);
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
    setOptions((prev) => prev.map((o) => ({ ...o, chosen: o.id === target.id })));
    notify('Marked chosen thumbnail.', 'success');
  }

  async function remove(id: string) {
    await thumbnailRepo.remove(id);
    setOptions((prev) => prev.filter((o) => o.id !== id));
  }

  async function generateTextIdeas() {
    setAiError(null);
    setAiLoading(true);
    try {
      const ideas = await aiService.generate('thumbnailTextIdeas', {
        channel,
        title: video.title,
        hook: video.hook,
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
    <div className="space-y-6 max-w-4xl">
      {aiError && <ErrorBanner message={aiError} />}

      <form
        onSubmit={(e) => void handleAdd(e)}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold">Add thumbnail option</h3>
          <button
            type="button"
            disabled={aiLoading}
            onClick={() => void generateTextIdeas()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {aiLoading ? 'Generating…' : 'Generate 10 text ideas'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            value={textOverlay}
            onChange={(e) => setTextOverlay(e.target.value)}
            placeholder="Overlay text (2–4 words)"
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
          />
          <input
            type="url"
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
            placeholder="Image link or Drive preview URL (optional)"
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
          />
        </div>
        <textarea
          value={concept}
          onChange={(e) => setConcept(e.target.value)}
          rows={2}
          placeholder="Visual concept, framing, contrast, focal object…"
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm resize-none"
        />

        <button
          type="submit"
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900"
        >
          <Plus className="w-3.5 h-3.5" /> Save option
        </button>

        {aiIdeas.length > 0 && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <p className="text-xs text-slate-500 flex items-center gap-2">
              <AiBadge /> Click to fill overlay text
            </p>
            <div className="flex flex-wrap gap-2">
              {aiIdeas.map((idea, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setTextOverlay(idea)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:border-blue-500"
                >
                  {idea}
                </button>
              ))}
            </div>
          </div>
        )}
      </form>

      {loading ? (
        <LoadingRows count={2} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {options.map((opt) => (
            <div
              key={opt.id}
              className={`rounded-xl border overflow-hidden bg-white dark:bg-[#13161C] flex flex-col ${
                opt.chosen ? 'border-blue-600 ring-1 ring-blue-600' : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="aspect-video bg-slate-900 relative flex items-center justify-center overflow-hidden">
                {opt.imageUrl ? (
                  <img
                    src={opt.imageUrl}
                    alt={opt.concept || opt.textOverlay}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover opacity-80"
                  />
                ) : null}
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent flex items-center justify-center p-4">
                  <span className="font-display font-bold text-lg text-white text-center uppercase tracking-tight drop-shadow">
                    {opt.textOverlay || 'Concept'}
                  </span>
                </div>
              </div>
              <div className="p-3.5 space-y-2 flex-1 flex flex-col justify-between">
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {opt.concept || 'No concept notes.'}
                </p>
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => void markChosen(opt)}
                    className={`inline-flex items-center gap-1 text-xs font-medium ${
                      opt.chosen ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                    {opt.chosen ? 'Chosen' : 'Choose'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void remove(opt.id)}
                    aria-label="Delete thumbnail option"
                    className="p-1 text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && (
        <ThumbnailFeedMockup video={video} channel={channel} options={options} />
      )}
    </div>
  );
}
