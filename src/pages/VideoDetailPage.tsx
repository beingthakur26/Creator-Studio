import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { deleteField, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Check, Loader2, Trash2 } from 'lucide-react';
import { AssetRightsWarningBanner, normalizeAssetRightsStatus } from '@/src/components/assets/AssetModal';
import { ChannelAvatar, EmptyState, LoadingRows, Modal } from '@/src/components/ui/Primitives';
import { ContentRepurposingPanel } from '@/src/components/video/ContentRepurposingPanel';
import { ProductionTemplatesPanel } from '@/src/components/video/ProductionTemplatesPanel';
import { ShareVideoButton } from '@/src/components/video/ShareVideoModal';
import { VideoAssetsTab } from '@/src/components/video/VideoAssetsTab';
import { VideoBriefTab, type VideoBriefDraft } from '@/src/components/video/VideoBriefTab';
import { VideoEditNotesTab } from '@/src/components/video/VideoEditNotesTab';
import { VideoMetricsTab } from '@/src/components/video/VideoMetricsTab';
import { VideoPublishTab } from '@/src/components/video/VideoPublishTab';
import { VideoResearchTab } from '@/src/components/video/VideoResearchTab';
import { VideoReviewsTab } from '@/src/components/video/VideoReviewsTab';
import { VideoScriptTab } from '@/src/components/video/VideoScriptTab';
import { VideoThumbnailTab } from '@/src/components/video/VideoThumbnailTab';
import { useStudio } from '@/src/contexts/StudioContext';
import { isPermissionDeniedError, logPermissionDenied } from '@/src/data/firestoreDebug';
import { activityRepo, assetRepo } from '@/src/data/repositories';
import { PIPELINE_STAGES, PRIORITY_OPTIONS } from '@/src/lib/constants';
import { db, handleFirestoreError, OperationType } from '@/src/lib/firebase';
import {
  cn,
  getChecklistProgress,
  isValidSafeUrl,
  toDateInputValue,
} from '@/src/lib/utils';
import type {
  AssetItem,
  PipelineStage,
  PriorityLevel,
  Video,
  VideoFormat,
  VideoResearchLink,
} from '@/src/types/models';

type VideoSection =
  | 'brief'
  | 'script'
  | 'thumbnails'
  | 'research'
  | 'edit'
  | 'publish'
  | 'metrics'
  | 'reviews'
  | 'assets';

type SaveStatus = 'saved' | 'saving' | 'error';

const AUTOSAVE_DEBOUNCE_MS = 1500;

const VIDEO_SECTIONS: { key: VideoSection; label: string }[] = [
  { key: 'brief', label: 'Brief' },
  { key: 'script', label: 'Script' },
  { key: 'thumbnails', label: 'Thumbnails' },
  { key: 'research', label: 'Research' },
  { key: 'edit', label: 'Edit notes' },
  { key: 'publish', label: 'Publish' },
  { key: 'metrics', label: 'Metrics' },
  { key: 'reviews', label: 'Reviews' },
  { key: 'assets', label: 'Assets' },
];

interface EditableDraft extends VideoBriefDraft {
  priority: PriorityLevel;
  publishAtDate: string;
  notes: string;
  researchLinks: VideoResearchLink[];
}

function buildDraftFromVideo(video: Video): EditableDraft {
  return {
    title: video.title,
    titleOptions: video.titleOptions?.length ? [...video.titleOptions] : [video.title],
    summary: video.summary || '',
    hook: video.hook || '',
    cta: video.cta || '',
    angle: video.angle || '',
    targetLength: typeof video.targetLength === 'number' ? String(video.targetLength) : '',
    format: video.format || '',
    keywordsText: (video.keywords || []).join(', '),
    referenceUrl: video.referenceUrl || '',
    score: typeof video.score === 'number' ? video.score : null,
    pillar: video.pillar || '',
    priority: video.priority,
    publishAtDate: toDateInputValue(video.publishAt),
    notes: video.notes || '',
    researchLinks: Array.isArray(video.researchLinks) ? [...video.researchLinks] : [],
  };
}

function parseKeywords(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean)
    )
  ).slice(0, 50);
}

const CLEARABLE_KEYS = new Set(['targetLength', 'format', 'score', 'pillar']);

export function VideoDetailPage() {
  const params = useParams<{ id?: string; videoId?: string }>();
  const resolvedVideoId = params.videoId || params.id;
  const navigate = useNavigate();

  const {
    videos,
    channels,
    loading,
    updateVideo,
    moveVideoStage,
    deleteVideo,
    refreshAll,
    notify,
  } = useStudio();

  const [searchParams] = useSearchParams();
  const initialSectionParam = searchParams.get('section') as VideoSection | null;
  const validInitialSection: VideoSection =
    initialSectionParam && VIDEO_SECTIONS.some((s) => s.key === initialSectionParam)
      ? initialSectionParam
      : 'brief';
  const [section, setSection] = useState<VideoSection>(validInitialSection);
  useEffect(() => {
    const param = searchParams.get('section') as VideoSection | null;
    if (param && VIDEO_SECTIONS.some((s) => s.key === param)) {
      setSection(param);
    }
  }, [searchParams]);
  const [draft, setDraft] = useState<EditableDraft | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);

  const pendingPatchRef = useRef<Record<string, unknown>>({});
  const pendingClearsRef = useRef<Set<string>>(new Set());
  const timerRef = useRef<number | null>(null);
  const savingInFlightRef = useRef(false);
  const activeVideoIdRef = useRef<string | null>(null);
  const loadedVideoRef = useRef<Video | null>(null);

  const [linkedAssets, setLinkedAssets] = useState<AssetItem[]>([]);

  const video = useMemo(
    () => videos.find((v) => v.id === resolvedVideoId),
    [videos, resolvedVideoId]
  );
  const channel = useMemo(
    () => channels.find((c) => c.id === video?.channelId),
    [channels, video?.channelId]
  );

  const canShowReviews = Boolean(
    video && (video.stage === 'Published' || video.stage === 'Analyzed')
  );

  const visibleSections = useMemo(
    () => (canShowReviews ? VIDEO_SECTIONS : VIDEO_SECTIONS.filter((s) => s.key !== 'reviews')),
    [canShowReviews]
  );

  const unapprovedAssetCount = useMemo(
    () => linkedAssets.filter((a) => normalizeAssetRightsStatus(a.rightsStatus) !== 'approved').length,
    [linkedAssets]
  );

  useEffect(() => {
    if (!video?.id) {
      setLinkedAssets([]);
      return;
    }
    let active = true;
    assetRepo
      .listByVideo(video.id)
      .then((rows) => {
        if (active) setLinkedAssets(rows);
      })
      .catch(() => {
        // Non-blocking warning check
      });
    return () => {
      active = false;
    };
  }, [video?.id]);

  useEffect(() => {
    if (video && !canShowReviews && section === 'reviews') {
      setSection('brief');
    }
  }, [video, canShowReviews, section]);

  loadedVideoRef.current = video || null;

  // Initialize draft when navigating to a different video
  useEffect(() => {
    if (!video) return;
    if (activeVideoIdRef.current !== video.id) {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      activeVideoIdRef.current = video.id;
      pendingPatchRef.current = {};
      pendingClearsRef.current = new Set();
      setDraft(buildDraftFromVideo(video));
      setSaveStatus('saved');
      setSaveError(null);
      setIsDirty(false);
    }
  }, [video]);

  // Clear pending timer on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  // Warn before closing/reloading tab with unsaved changes
  useEffect(() => {
    if (!isDirty) return;
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = '';
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const flushSave = useCallback(async (): Promise<boolean> => {
    const vidId = activeVideoIdRef.current;
    if (!vidId) return true;

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const patchSnapshot = { ...pendingPatchRef.current };
    const clearSnapshot = new Set(pendingClearsRef.current);

    if (Object.keys(patchSnapshot).length === 0 && clearSnapshot.size === 0) {
      if (!savingInFlightRef.current) {
        setIsDirty(false);
        setSaveStatus('saved');
        setSaveError(null);
      }
      return true;
    }

    if (savingInFlightRef.current) {
      return false;
    }

    // Clear queued snapshot before awaiting network so concurrent edits stay queued
    pendingPatchRef.current = {};
    pendingClearsRef.current = new Set();
    savingInFlightRef.current = true;
    setSaveStatus('saving');
    setSaveError(null);

    try {
      const currentVideo = loadedVideoRef.current;
      const effectiveClears = Array.from(clearSnapshot).filter((key) => {
        if (!currentVideo) return false;
        return (currentVideo as unknown as Record<string, unknown>)[key] !== undefined;
      });

      if (effectiveClears.length > 0) {
        const firestorePatch: Record<string, unknown> = {
          ...patchSnapshot,
          updatedAt: serverTimestamp(),
        };
        for (const key of effectiveClears) {
          firestorePatch[key] = deleteField();
        }
        try {
          await updateDoc(doc(db, 'videos', vidId), firestorePatch);
        } catch (error) {
          let summary: string | undefined;
          if (isPermissionDeniedError(error)) {
            summary = logPermissionDenied({
              collection: 'videos',
              documentId: vidId,
              operation: 'update',
              data: firestorePatch,
            }).summary;
          }
          handleFirestoreError(
            error,
            OperationType.UPDATE,
            `videos/${vidId}`,
            Object.keys(firestorePatch),
            summary
          );
        }
        await refreshAll();
      } else if (Object.keys(patchSnapshot).length > 0) {
        await updateVideo(vidId, patchSnapshot as Partial<Video>);
      }

      const stillPending =
        Object.keys(pendingPatchRef.current).length > 0 ||
        pendingClearsRef.current.size > 0;

      if (stillPending) {
        setIsDirty(true);
        setSaveStatus('saving');
        timerRef.current = window.setTimeout(() => {
          void flushSave();
        }, AUTOSAVE_DEBOUNCE_MS);
      } else {
        setIsDirty(false);
        setSaveStatus('saved');
        setSaveError(null);
      }
      return true;
    } catch (err: unknown) {
      // Restore failed snapshot without overwriting newer edits
      pendingPatchRef.current = {
        ...patchSnapshot,
        ...pendingPatchRef.current,
      };
      for (const k of clearSnapshot) {
        if (!(k in pendingPatchRef.current)) {
          pendingClearsRef.current.add(k);
        }
      }
      const msg = err instanceof Error ? err.message : 'Autosave failed.';
      setSaveStatus('error');
      setSaveError(msg);
      setIsDirty(true);
      return false;
    } finally {
      savingInFlightRef.current = false;
    }
  }, [refreshAll, updateVideo]);

  const queuePatch = useCallback(
    (patch: Record<string, unknown>, clears: string[] = []) => {
      for (const [k, v] of Object.entries(patch)) {
        pendingPatchRef.current[k] = v;
        if (CLEARABLE_KEYS.has(k)) {
          pendingClearsRef.current.delete(k);
        }
      }
      for (const k of clears) {
        delete pendingPatchRef.current[k];
        pendingClearsRef.current.add(k);
      }

      setIsDirty(true);
      setSaveStatus('saving');
      setSaveError(null);

      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        void flushSave();
      }, AUTOSAVE_DEBOUNCE_MS);
    },
    [flushSave]
  );

  function updateDraft(patch: Partial<EditableDraft>) {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));

    const fsPatch: Record<string, unknown> = {};
    const clears: string[] = [];

    if ('title' in patch) {
      const clean = (patch.title || '').trim().slice(0, 200);
      if (clean) {
        fsPatch.title = clean;
      } else {
        setIsDirty(true);
        setSaveStatus('error');
        setSaveError('Title cannot be empty.');
        if (timerRef.current !== null) {
          window.clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        return;
      }
    }

    if ('titleOptions' in patch && patch.titleOptions) {
      fsPatch.titleOptions = patch.titleOptions.slice(0, 50);
    }
    if ('summary' in patch) {
      fsPatch.summary = (patch.summary || '').trim().slice(0, 2000);
    }
    if ('hook' in patch) {
      fsPatch.hook = (patch.hook || '').trim().slice(0, 2000);
    }
    if ('cta' in patch) {
      fsPatch.cta = (patch.cta || '').trim().slice(0, 500);
    }
    if ('angle' in patch) {
      fsPatch.angle = (patch.angle || '').trim().slice(0, 500);
    }
    if ('targetLength' in patch) {
      const raw = (patch.targetLength || '').trim();
      if (raw === '') {
        clears.push('targetLength');
      } else {
        const n = Number(raw);
        if (Number.isFinite(n) && n >= 0 && n <= 1440) {
          fsPatch.targetLength = n;
        }
      }
    }
    if ('format' in patch) {
      const fmt = patch.format as '' | VideoFormat;
      if (fmt === 'long' || fmt === 'short') {
        fsPatch.format = fmt;
      } else {
        clears.push('format');
      }
    }
    if ('keywordsText' in patch) {
      fsPatch.keywords = parseKeywords(patch.keywordsText || '');
    }
    if ('referenceUrl' in patch) {
      const raw = (patch.referenceUrl || '').trim().slice(0, 500);
      if (raw === '' || isValidSafeUrl(raw)) {
        fsPatch.referenceUrl = raw;
      }
    }
    if ('score' in patch) {
      if (typeof patch.score === 'number' && patch.score >= 1 && patch.score <= 5) {
        fsPatch.score = Math.round(patch.score);
      } else {
        clears.push('score');
      }
    }
    if ('pillar' in patch) {
      const clean = (patch.pillar || '').trim().slice(0, 60);
      if (clean) {
        fsPatch.pillar = clean;
      } else {
        clears.push('pillar');
      }
    }
    if ('priority' in patch && patch.priority) {
      fsPatch.priority = patch.priority;
    }
    if ('publishAtDate' in patch) {
      const d = (patch.publishAtDate || '').trim();
      fsPatch.publishAt = d ? new Date(`${d}T12:00:00`).toISOString() : '';
    }
    if ('notes' in patch) {
      fsPatch.notes = (patch.notes || '').slice(0, 10000);
    }
    if ('researchLinks' in patch && patch.researchLinks) {
      fsPatch.researchLinks = patch.researchLinks.slice(0, 100);
    }

    if (Object.keys(fsPatch).length > 0 || clears.length > 0) {
      queuePatch(fsPatch, clears);
    }
  }

  async function handleChildPatch(patch: Partial<Video>) {
    if (!video) return;
    setSaveStatus('saving');
    setSaveError(null);
    try {
      await updateVideo(video.id, patch);
      if ('publishAt' in patch) {
        setDraft((prev) =>
          prev ? { ...prev, publishAtDate: toDateInputValue(patch.publishAt) } : prev
        );
      }
      setSaveStatus(isDirty ? 'saving' : 'saved');
    } catch (err: unknown) {
      setSaveStatus('error');
      setSaveError(err instanceof Error ? err.message : 'Save failed.');
      throw err;
    }
  }

  async function handleStageChange(next: PipelineStage) {
    if (!video || next === video.stage) return;
    setSaveStatus('saving');
    try {
      await moveVideoStage(video.id, next);
      await activityRepo.log(video.id, 'stage', `Moved from ${video.stage} to ${next}`);
      setSaveStatus(isDirty ? 'saving' : 'saved');
      notify(`Stage changed to ${next}.`, 'success');
    } catch (err: unknown) {
      setSaveStatus('error');
      setSaveError(err instanceof Error ? err.message : 'Stage update failed.');
    }
  }

  async function handleDelete() {
    if (!video || !channel) return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setIsDirty(false);
    await deleteVideo(video.id);
    navigate(`/channel/${channel.id}/ideas`);
  }

  function handleBackClick(e: React.MouseEvent<HTMLAnchorElement>) {
    if (isDirty) {
      e.preventDefault();
      setLeaveModalOpen(true);
    }
  }

  if (loading && !video) return <LoadingRows count={5} />;
  if (!video || !channel || !draft) {
    return (
      <div className="space-y-4">
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900">
          <ArrowLeft className="w-4 h-4" /> Dashboard
        </Link>
        <EmptyState title="Idea not found" description="This video idea may have been deleted." />
      </div>
    );
  }

  const ideasPath = `/channel/${channel.id}/ideas`;
  const progress = getChecklistProgress(video.checklist);

  return (
    <div className="space-y-5">
      {/* Sticky header */}
      <div className="sticky top-[68px] z-20 -mx-4 md:-mx-6 px-4 md:px-6 pt-3 pb-0 bg-[#F7F8FA]/95 dark:bg-[#0B0D11]/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 space-y-3">
        {/* Top row: back link + autosave indicator */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            to={ideasPath}
            onClick={handleBackClick}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <ChannelAvatar src={channel.avatarUrl} name={channel.name} color={channel.color} size="xs" />
            <span>Ideas · {channel.name}</span>
          </Link>

          <div className="flex items-center gap-3 text-xs">
            <ShareVideoButton video={video} channel={channel} />
            {saveStatus === 'saving' && (
              <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400" aria-live="polite">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Saving…
              </span>
            )}
            {saveStatus === 'saved' && (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400" aria-live="polite">
                <Check className="w-3.5 h-3.5" />
                Saved
              </span>
            )}
            {saveStatus === 'error' && (
              <span className="inline-flex items-center gap-1.5 text-red-600 dark:text-red-400" role="alert">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate max-w-[180px]" title={saveError || 'Error saving'}>
                  Error
                </span>
                <button
                  type="button"
                  onClick={() => void flushSave()}
                  className="underline underline-offset-2 font-medium hover:opacity-80"
                >
                  Retry
                </button>
              </span>
            )}
          </div>
        </div>

        {/* Title + controls row */}
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
          <input
            type="text"
            aria-label="Video title"
            value={draft.title}
            maxLength={200}
            onChange={(e) => updateDraft({ title: e.target.value })}
            placeholder="Untitled idea…"
            className="flex-1 min-w-0 bg-transparent border border-transparent hover:border-slate-200 dark:hover:border-slate-800 focus:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/40 focus:bg-white dark:focus:bg-[#13161C] rounded-lg px-2 py-1 -ml-2 font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 focus:outline-none transition-colors"
          />

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              aria-label="Video pipeline stage"
              value={video.stage}
              onChange={(e) => void handleStageChange(e.target.value as PipelineStage)}
              className="h-8 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#13161C] px-2.5 text-xs font-medium text-slate-800 dark:text-slate-200"
            >
              {PIPELINE_STAGES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <input
              type="date"
              aria-label="Planned publish date"
              value={draft.publishAtDate}
              onChange={(e) => updateDraft({ publishAtDate: e.target.value })}
              className="h-8 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#13161C] px-2.5 text-xs font-mono text-slate-800 dark:text-slate-200"
            />

            <select
              aria-label="Priority"
              value={draft.priority}
              onChange={(e) => updateDraft({ priority: e.target.value as PriorityLevel })}
              className="h-8 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#13161C] px-2.5 text-xs font-medium text-slate-800 dark:text-slate-200"
            >
              {PRIORITY_OPTIONS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>

            <ProductionTemplatesPanel
              video={video}
              draft={draft}
              onApplyBrief={(patch) => updateDraft(patch)}
              onApplyEditSpecs={(patch) => handleChildPatch(patch)}
            />

            <button
              type="button"
              onClick={() => void handleDelete()}
              aria-label={
                video.stage === 'Published' || video.stage === 'Analyzed'
                  ? 'Delete video'
                  : 'Delete idea'
              }
              title={
                video.stage === 'Published' || video.stage === 'Analyzed'
                  ? 'Delete video'
                  : 'Delete idea'
              }
              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Checklist progress bar */}
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-200"
                style={{ width: `${progress.pct}%`, backgroundColor: channel.color }}
              />
            </div>
            <span className="font-mono tabular-nums text-[11px] text-slate-500 whitespace-nowrap">
              {progress.done}/{progress.total} checklist
            </span>
          </div>
          <AssetRightsWarningBanner count={unapprovedAssetCount} />
        </div>

        {/* Section navigation tabs (scroll-snap on mobile) */}
        <div
          className="flex gap-1 overflow-x-auto snap-x snap-mandatory -mx-4 px-4 md:mx-0 md:px-0"
          role="tablist"
          aria-label="Idea sections"
        >
          {visibleSections.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={section === t.key}
              onClick={() => setSection(t.key)}
              className={cn(
                'snap-start px-3 py-2 text-xs sm:text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0',
                section === t.key
                  ? 'border-blue-600 text-slate-900 dark:text-white'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Section content */}
      <div>
        {section === 'brief' && (
          <div className="space-y-6">
            <VideoBriefTab
              video={video}
              channel={channel}
              draft={draft}
              onChange={(patch) => updateDraft(patch)}
            />
            <ContentRepurposingPanel video={video} channel={channel} />
          </div>
        )}
        {section === 'script' && <VideoScriptTab video={video} channel={channel} />}
        {section === 'thumbnails' && <VideoThumbnailTab video={video} channel={channel} />}
        {section === 'research' && (
          <VideoResearchTab
            links={draft.researchLinks}
            notes={draft.notes}
            onLinksChange={(next) => updateDraft({ researchLinks: next })}
            onNotesChange={(next) => updateDraft({ notes: next })}
          />
        )}
        {section === 'edit' && (
          <VideoEditNotesTab
            video={video}
            channelName={channel.name}
            onUpdated={handleChildPatch}
          />
        )}
        {section === 'publish' && (
          <VideoPublishTab
            video={video}
            channel={channel}
            unapprovedAssetCount={unapprovedAssetCount}
            onUpdated={handleChildPatch}
          />
        )}
        {section === 'metrics' && <VideoMetricsTab video={video} onUpdated={handleChildPatch} />}
        {section === 'reviews' && canShowReviews && (
          <VideoReviewsTab channelId={video.channelId} videoId={video.id} video={video} channel={channel} />
        )}
        {section === 'assets' && (
          <VideoAssetsTab
            channelId={video.channelId}
            videoId={video.id}
            onAssetsChange={setLinkedAssets}
          />
        )}
      </div>

      {/* Unsaved changes leave confirmation */}
      <Modal
        open={leaveModalOpen}
        title="Unsaved changes"
        onClose={() => setLeaveModalOpen(false)}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            You have unsaved edits on this idea. Save them before leaving?
          </p>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setLeaveModalOpen(false)}
              className="px-3.5 py-2 text-xs font-medium rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (timerRef.current !== null) {
                  window.clearTimeout(timerRef.current);
                  timerRef.current = null;
                }
                pendingPatchRef.current = {};
                pendingClearsRef.current = new Set();
                setIsDirty(false);
                setLeaveModalOpen(false);
                navigate(ideasPath);
              }}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
            >
              Leave without saving
            </button>
            <button
              type="button"
              onClick={() => {
                void flushSave().then((ok) => {
                  if (ok) {
                    setLeaveModalOpen(false);
                    navigate(ideasPath);
                  }
                });
              }}
              className="px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
            >
              Save &amp; leave
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
