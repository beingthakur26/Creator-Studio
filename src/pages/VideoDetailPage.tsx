import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { deleteField, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  BookOpen,
  Check,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  LayoutDashboard,
  Loader2,
  MessageSquareText,
  Save,
  Scissors,
  Trash2,
  Upload,
} from 'lucide-react';
import { AssetRightsWarningBanner, normalizeAssetRightsStatus } from '@/src/components/assets/AssetModal';
import {
  Button,
  Card,
  ChannelAvatar,
  ConfirmationDialog,
  EmptyState,
  IconButton,
  Input,
  LoadingRows,
  Modal,
  Select,
  Tabs,
} from '@/src/components/ui/Primitives';
import { ContentRepurposingPanel } from '@/src/components/video/ContentRepurposingPanel';
import { ProductionTemplatesPanel } from '@/src/components/video/ProductionTemplatesPanel';
import { ShareVideoButton } from '@/src/components/video/ShareVideoModal';
import { VideoAssetsTab } from '@/src/components/video/VideoAssetsTab';
import { VideoBriefTab, type VideoBriefDraft } from '@/src/components/video/VideoBriefTab';
import { VideoEditNotesTab } from '@/src/components/video/VideoEditNotesTab';
import { VideoMetricsTab } from '@/src/components/video/VideoMetricsTab';
import { VideoOverviewSummary } from '@/src/components/video/VideoOverviewSummary';
import { VideoPublishTab } from '@/src/components/video/VideoPublishTab';
import { VideoResearchTab } from '@/src/components/video/VideoResearchTab';
import { VideoReviewsTab } from '@/src/components/video/VideoReviewsTab';
import { VideoScriptTab } from '@/src/components/video/VideoScriptTab';
import { VideoThumbnailTab } from '@/src/components/video/VideoThumbnailTab';
import { useStudio } from '@/src/contexts/StudioContext';
import { isPermissionDeniedError, logPermissionDenied } from '@/src/data/firestoreDebug';
import { activityRepo, assetRepo, scriptRepo, thumbnailRepo } from '@/src/data/repositories';
import { PIPELINE_STAGES, PRIORITY_OPTIONS } from '@/src/lib/constants';
import { db, handleFirestoreError, OperationType } from '@/src/lib/firebase';
import {
  countWords,
  formatDateTime,
  getChecklistProgress,
  isValidSafeUrl,
  toDateInputValue,
} from '@/src/lib/utils';
import type {
  AssetItem,
  PipelineStage,
  PriorityLevel,
  ThumbnailOption,
  Video,
  VideoFormat,
  VideoResearchLink,
} from '@/src/types/models';

type PrimarySection = 'overview' | 'research' | 'script' | 'assets' | 'production';
type AssetSubView = 'all' | 'thumbnails' | 'files';
type ProductionSubView = 'edit' | 'publish' | 'reviews' | 'metrics';
type SaveStatus = 'saved' | 'unsaved' | 'saving' | 'error';

const AUTOSAVE_DEBOUNCE_MS = 1500;

function resolveSectionParam(raw: string | null): {
  primary: PrimarySection;
  assetSub: AssetSubView;
  prodSub: ProductionSubView;
} {
  switch (raw) {
    case 'research':
      return { primary: 'research', assetSub: 'all', prodSub: 'edit' };
    case 'script':
      return { primary: 'script', assetSub: 'all', prodSub: 'edit' };
    case 'thumbnails':
      return { primary: 'assets', assetSub: 'thumbnails', prodSub: 'edit' };
    case 'assets':
      return { primary: 'assets', assetSub: 'all', prodSub: 'edit' };
    case 'edit':
    case 'production':
      return { primary: 'production', assetSub: 'all', prodSub: 'edit' };
    case 'publish':
      return { primary: 'production', assetSub: 'all', prodSub: 'publish' };
    case 'reviews':
      return { primary: 'production', assetSub: 'all', prodSub: 'reviews' };
    case 'metrics':
      return { primary: 'production', assetSub: 'all', prodSub: 'metrics' };
    case 'brief':
    case 'overview':
    default:
      return { primary: 'overview', assetSub: 'all', prodSub: 'edit' };
  }
}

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

  const [searchParams, setSearchParams] = useSearchParams();
  const initial = useMemo(
    () => resolveSectionParam(searchParams.get('section')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [section, setSection] = useState<PrimarySection>(initial.primary);
  const [assetSubView, setAssetSubView] = useState<AssetSubView>(initial.assetSub);
  const [prodSubView, setProdSubView] = useState<ProductionSubView>(initial.prodSub);

  // Sync deep-link query param changes (e.g. from Notifications or Channel Assets)
  useEffect(() => {
    const param = searchParams.get('section');
    if (!param) return;
    const mapped = resolveSectionParam(param);
    setSection(mapped.primary);
    if (param === 'thumbnails' || param === 'assets') {
      setAssetSubView(mapped.assetSub);
    }
    if (param === 'edit' || param === 'publish' || param === 'reviews' || param === 'metrics') {
      setProdSubView(mapped.prodSub);
    }
  }, [searchParams]);

  function handleSelectSection(next: PrimarySection) {
    setSection(next);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('section', next);
    setSearchParams(nextParams, { replace: true });
  }

  const [draft, setDraft] = useState<EditableDraft | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [scriptDirty, setScriptDirty] = useState(false);
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const pendingPatchRef = useRef<Record<string, unknown>>({});
  const pendingClearsRef = useRef<Set<string>>(new Set());
  const timerRef = useRef<number | null>(null);
  const savingInFlightRef = useRef(false);
  const activeVideoIdRef = useRef<string | null>(null);
  const loadedVideoRef = useRef<Video | null>(null);
  const scriptFlushRef = useRef<(() => Promise<void>) | null>(null);

  const [linkedAssets, setLinkedAssets] = useState<AssetItem[]>([]);
  const [thumbnailOptions, setThumbnailOptions] = useState<ThumbnailOption[]>([]);
  const [scriptStats, setScriptStats] = useState({ versionCount: 0, latestWordCount: 0 });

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

  const unapprovedAssetCount = useMemo(
    () =>
      linkedAssets.filter((a) => normalizeAssetRightsStatus(a.rightsStatus) !== 'approved')
        .length,
    [linkedAssets]
  );

  const hasAnyUnsavedChanges = isDirty || scriptDirty;

  // Fetch linked assets, thumbnails, and script summary counts for Overview
  useEffect(() => {
    if (!video?.id) {
      setLinkedAssets([]);
      setThumbnailOptions([]);
      setScriptStats({ versionCount: 0, latestWordCount: 0 });
      return;
    }
    let active = true;
    assetRepo
      .listByVideo(video.id)
      .then((rows) => {
        if (active) setLinkedAssets(rows);
      })
      .catch(() => {
        // Non-blocking
      });
    thumbnailRepo
      .listByVideo(video.id)
      .then((rows) => {
        if (active) setThumbnailOptions(rows);
      })
      .catch(() => {
        // Non-blocking
      });
    scriptRepo
      .listByVideo(video.id)
      .then((versions) => {
        if (!active) return;
        setScriptStats({
          versionCount: versions.length,
          latestWordCount: versions[0] ? countWords(versions[0].body) : 0,
        });
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      active = false;
    };
  }, [video?.id]);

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
      setScriptDirty(false);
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
    if (!hasAnyUnsavedChanges) return;
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = '';
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasAnyUnsavedChanges]);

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

  const handleManualSaveAll = useCallback(async (): Promise<boolean> => {
    const ok = await flushSave();
    let scriptOk = true;
    if (scriptFlushRef.current) {
      try {
        await scriptFlushRef.current();
      } catch {
        scriptOk = false;
      }
    }
    if (ok && scriptOk && !scriptDirty) {
      notify('All changes saved.', 'success');
    }
    return ok && scriptOk;
  }, [flushSave, scriptDirty, notify]);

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
      setSaveStatus('unsaved');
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
      setSaveStatus(isDirty ? 'unsaved' : 'saved');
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
      setSaveStatus(isDirty ? 'unsaved' : 'saved');
      notify(`Stage changed to ${next}.`, 'success');
    } catch (err: unknown) {
      setSaveStatus('error');
      setSaveError(err instanceof Error ? err.message : 'Stage update failed.');
    }
  }

  async function handleToggleChecklist(key: keyof Video['checklist']) {
    if (!video) return;
    const nextChecklist = { ...video.checklist, [key]: !video.checklist[key] };
    await handleChildPatch({ checklist: nextChecklist });
  }

  async function handleConfirmDelete() {
    if (!video || !channel || deleting) return;
    setDeleting(true);
    try {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setIsDirty(false);
      setScriptDirty(false);
      await deleteVideo(video.id);
      navigate(`/channel/${channel.id}/ideas`);
    } finally {
      setDeleting(false);
      setDeleteDialogOpen(false);
    }
  }

  function handleBackClick(e: React.MouseEvent<HTMLAnchorElement>) {
    if (hasAnyUnsavedChanges) {
      e.preventDefault();
      setLeaveModalOpen(true);
    }
  }

  if (loading && !video) return <LoadingRows count={5} />;
  if (!video || !channel || !draft) {
    return (
      <div className="space-y-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-fg-secondary hover:text-fg transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Dashboard
        </Link>
        <EmptyState title="Idea not found" description="This video idea may have been deleted." />
      </div>
    );
  }

  const ideasPath = `/channel/${channel.id}/ideas`;
  const progress = getChecklistProgress(video.checklist);
  const isPublishedOrAnalyzed = video.stage === 'Published' || video.stage === 'Analyzed';

  const effectiveSaveStatus: SaveStatus =
    saveStatus === 'error'
      ? 'error'
      : saveStatus === 'saving'
      ? 'saving'
      : hasAnyUnsavedChanges
      ? 'unsaved'
      : 'saved';

  return (
    <div className="space-y-5 pb-8">
      {/* Sticky workspace header */}
      <div className="sticky top-[68px] z-20 -mx-4 md:-mx-6 px-4 md:px-6 pt-3 pb-0 bg-bg/95 backdrop-blur border-b border-line space-y-3">
        {/* Top row: Breadcrumb + Save status + Last updated + Save/Share */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <Link
              to={ideasPath}
              onClick={handleBackClick}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-secondary hover:text-fg transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <ChannelAvatar src={channel.avatarUrl} name={channel.name} color={channel.color} size="xs" />
              <span className="truncate">Ideas · {channel.name}</span>
            </Link>

            <span className="hidden sm:inline text-line-strong" aria-hidden="true">·</span>

            <span className="hidden sm:inline font-mono tabular-nums text-[11px] text-fg-muted">
              Updated {formatDateTime(video.updatedAt)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {effectiveSaveStatus === 'saving' && (
              <span className="inline-flex items-center gap-1.5 text-fg-secondary font-mono" aria-live="polite">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Saving…
              </span>
            )}
            {effectiveSaveStatus === 'saved' && (
              <span className="inline-flex items-center gap-1 text-success-text font-mono" aria-live="polite">
                <Check className="w-3.5 h-3.5" />
                Saved
              </span>
            )}
            {effectiveSaveStatus === 'unsaved' && (
              <span className="inline-flex items-center gap-1 text-warning-text font-mono" aria-live="polite">
                Unsaved changes
              </span>
            )}
            {effectiveSaveStatus === 'error' && (
              <span className="inline-flex items-center gap-1.5 text-danger-text" role="alert">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate max-w-[160px]" title={saveError || 'Error saving'}>
                  Error
                </span>
                <button
                  type="button"
                  onClick={() => void handleManualSaveAll()}
                  className="underline underline-offset-2 font-medium hover:opacity-80"
                >
                  Retry
                </button>
              </span>
            )}

            <Button
              variant={hasAnyUnsavedChanges ? 'primary' : 'outline'}
              size="sm"
              disabled={effectiveSaveStatus === 'saving'}
              onClick={() => void handleManualSaveAll()}
              leftIcon={<Save className="w-3.5 h-3.5" />}
            >
              Save
            </Button>

            <ShareVideoButton video={video} channel={channel} />
          </div>
        </div>

        {/* Title + core production metadata controls */}
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
          <input
            type="text"
            aria-label="Video title"
            value={draft.title}
            maxLength={200}
            onChange={(e) => updateDraft({ title: e.target.value })}
            placeholder="Untitled idea…"
            className="flex-1 min-w-0 bg-transparent border border-transparent hover:border-line focus:border-[var(--cs-focus-ring)] focus:bg-surface rounded-[var(--cs-radius-input)] px-2 py-1 -ml-2 font-display text-lg sm:text-xl font-bold tracking-tight text-fg placeholder:text-fg-muted focus:outline-none transition-colors"
          />

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="w-36">
              <Select
                size="sm"
                aria-label="Video pipeline stage"
                value={video.stage}
                onChange={(e) => void handleStageChange(e.target.value as PipelineStage)}
                options={PIPELINE_STAGES.map((s) => ({ value: s, label: s }))}
              />
            </div>

            <div className="w-36">
              <Input
                type="date"
                size="sm"
                mono
                aria-label="Planned publish date"
                value={draft.publishAtDate}
                onChange={(e) => updateDraft({ publishAtDate: e.target.value })}
              />
            </div>

            <div className="w-28">
              <Select
                size="sm"
                aria-label="Priority"
                value={draft.priority}
                onChange={(e) => updateDraft({ priority: e.target.value as PriorityLevel })}
                options={PRIORITY_OPTIONS.map((p) => ({ value: p.value, label: p.label }))}
              />
            </div>

            <ProductionTemplatesPanel
              video={video}
              draft={draft}
              onApplyBrief={(patch) => updateDraft(patch)}
              onApplyEditSpecs={(patch) => handleChildPatch(patch)}
            />

            <IconButton
              label={isPublishedOrAnalyzed ? 'Delete video' : 'Delete idea'}
              size="sm"
              variant="ghost"
              icon={<Trash2 className="w-4 h-4" />}
              onClick={() => setDeleteDialogOpen(true)}
              className="text-fg-muted hover:text-danger-text hover:bg-danger-soft"
            />
          </div>
        </div>

        {/* Checklist progress + Asset rights banner */}
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <div className="flex-1 h-1.5 rounded-full bg-surface-secondary overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-200"
                style={{ width: `${progress.pct}%`, backgroundColor: channel.color }}
              />
            </div>
            <span className="font-mono tabular-nums text-[11px] text-fg-secondary whitespace-nowrap">
              {progress.done}/{progress.total} checklist ({progress.pct}%)
            </span>
          </div>
          <AssetRightsWarningBanner count={unapprovedAssetCount} />
        </div>

        {/* 5 Consolidated Primary Workspace Tabs */}
        <div className="overflow-x-auto -mx-4 px-4 md:mx-0 md:px-0">
          <Tabs<PrimarySection>
            variant="underline"
            ariaLabel="Video workspace sections"
            value={section}
            onChange={handleSelectSection}
            className="border-b-0"
            items={[
              {
                value: 'overview',
                label: 'Overview',
                icon: <LayoutDashboard className="w-3.5 h-3.5" />,
              },
              {
                value: 'research',
                label: 'Research',
                icon: <BookOpen className="w-3.5 h-3.5" />,
                count: draft.researchLinks.length > 0 ? draft.researchLinks.length : undefined,
              },
              {
                value: 'script',
                label: 'Script',
                icon: <FileText className="w-3.5 h-3.5" />,
                count: scriptStats.versionCount > 0 ? scriptStats.versionCount : undefined,
              },
              {
                value: 'assets',
                label: 'Assets',
                icon: <FolderOpen className="w-3.5 h-3.5" />,
                count:
                  linkedAssets.length + thumbnailOptions.length > 0
                    ? linkedAssets.length + thumbnailOptions.length
                    : undefined,
              },
              {
                value: 'production',
                label: 'Production',
                icon: <Scissors className="w-3.5 h-3.5" />,
              },
            ]}
          />
        </div>
      </div>

      {/* Primary section content */}
      <div>
        {section === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-8 space-y-5 min-w-0">
              <VideoBriefTab
                video={video}
                channel={channel}
                draft={draft}
                onChange={(patch) => updateDraft(patch)}
              />
              <ContentRepurposingPanel video={video} channel={channel} />
            </div>
            <aside className="lg:col-span-4 min-w-0">
              <VideoOverviewSummary
                video={video}
                stats={{
                  researchLinksCount: draft.researchLinks.length,
                  hasResearchNotes: Boolean(draft.notes.trim()),
                  scriptVersionCount: scriptStats.versionCount,
                  latestScriptWordCount: scriptStats.latestWordCount,
                  thumbnailCount: thumbnailOptions.length,
                  hasChosenThumbnail: thumbnailOptions.some((t) => t.chosen),
                  assetCount: linkedAssets.length,
                  unapprovedAssetsCount: unapprovedAssetCount,
                }}
                onToggleCheck={(key) => void handleToggleChecklist(key)}
                onNavigate={(target) => handleSelectSection(target)}
              />
            </aside>
          </div>
        )}

        {section === 'research' && (
          <VideoResearchTab
            video={video}
            channel={channel}
            links={draft.researchLinks}
            notes={draft.notes}
            onLinksChange={(next) => updateDraft({ researchLinks: next })}
            onNotesChange={(next) => updateDraft({ notes: next })}
          />
        )}

        {section === 'script' && (
          <VideoScriptTab
            video={video}
            channel={channel}
            onDirtyChange={setScriptDirty}
            onStatsChange={setScriptStats}
            flushRef={scriptFlushRef}
          />
        )}

        {section === 'assets' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Tabs<AssetSubView>
                variant="segmented"
                ariaLabel="Asset workspace view"
                value={assetSubView}
                onChange={setAssetSubView}
                items={[
                  {
                    value: 'all',
                    label: 'All',
                    count: linkedAssets.length + thumbnailOptions.length,
                  },
                  {
                    value: 'thumbnails',
                    label: 'Thumbnails',
                    icon: <ImageIcon className="w-3.5 h-3.5" />,
                    count: thumbnailOptions.length,
                  },
                  {
                    value: 'files',
                    label: 'Files & Drive',
                    icon: <FolderOpen className="w-3.5 h-3.5" />,
                    count: linkedAssets.length,
                  },
                ]}
              />
            </div>

            {(assetSubView === 'all' || assetSubView === 'thumbnails') && (
              <VideoThumbnailTab
                video={video}
                channel={channel}
                onThumbnailsChange={setThumbnailOptions}
              />
            )}

            {(assetSubView === 'all' || assetSubView === 'files') && (
              <div className={assetSubView === 'all' ? 'pt-2 border-t border-line' : ''}>
                <VideoAssetsTab
                  channelId={video.channelId}
                  videoId={video.id}
                  onAssetsChange={setLinkedAssets}
                />
              </div>
            )}
          </div>
        )}

        {section === 'production' && (
          <div className="space-y-5 max-w-5xl">
            <div className="overflow-x-auto">
              <Tabs<ProductionSubView>
                variant="segmented"
                ariaLabel="Production workflow section"
                value={prodSubView}
                onChange={setProdSubView}
                items={[
                  {
                    value: 'edit',
                    label: 'Editing & Specs',
                    icon: <Scissors className="w-3.5 h-3.5" />,
                  },
                  {
                    value: 'publish',
                    label: 'Publishing & SEO',
                    icon: <Upload className="w-3.5 h-3.5" />,
                  },
                  {
                    value: 'reviews',
                    label: 'Reviews',
                    icon: <MessageSquareText className="w-3.5 h-3.5" />,
                  },
                  {
                    value: 'metrics',
                    label: 'Metrics',
                    icon: <BarChart3 className="w-3.5 h-3.5" />,
                  },
                ]}
              />
            </div>

            {prodSubView === 'edit' && (
              <VideoEditNotesTab
                video={video}
                channelName={channel.name}
                onUpdated={handleChildPatch}
              />
            )}

            {prodSubView === 'publish' && (
              <VideoPublishTab
                video={video}
                channel={channel}
                unapprovedAssetCount={unapprovedAssetCount}
                onUpdated={handleChildPatch}
              />
            )}

            {prodSubView === 'reviews' &&
              (canShowReviews ? (
                <VideoReviewsTab
                  channelId={video.channelId}
                  videoId={video.id}
                  video={video}
                  channel={channel}
                />
              ) : (
                <Card padding="lg" className="text-center space-y-2">
                  <p className="cs-card-title">Post-publish reviews unlock after publishing</p>
                  <p className="text-sm text-fg-secondary max-w-md mx-auto">
                    Move this video&apos;s stage to <strong className="font-medium text-fg">Published</strong> or{' '}
                    <strong className="font-medium text-fg">Analyzed</strong> to record 48h, 7d, and 28d review snapshots, AI post-mortem coaching, and comment mining.
                  </p>
                </Card>
              ))}

            {prodSubView === 'metrics' && (
              <VideoMetricsTab video={video} onUpdated={handleChildPatch} />
            )}
          </div>
        )}
      </div>

      {/* Delete confirmation dialog */}
      <ConfirmationDialog
        open={deleteDialogOpen}
        title={isPublishedOrAnalyzed ? 'Delete video?' : 'Delete idea?'}
        description={`Permanently delete "${video.title}" and its workspace record? Original Google Drive files will NOT be deleted.`}
        confirmLabel="Delete"
        variant="destructive"
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onClose={() => !deleting && setDeleteDialogOpen(false)}
      />

      {/* Unsaved changes leave confirmation */}
      <Modal
        open={leaveModalOpen}
        title="Unsaved changes"
        onClose={() => setLeaveModalOpen(false)}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-fg-secondary">
            You have unsaved edits on this video workspace. Save them before leaving?
          </p>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setLeaveModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (timerRef.current !== null) {
                  window.clearTimeout(timerRef.current);
                  timerRef.current = null;
                }
                pendingPatchRef.current = {};
                pendingClearsRef.current = new Set();
                setIsDirty(false);
                setScriptDirty(false);
                setLeaveModalOpen(false);
                navigate(ideasPath);
              }}
              className="border-[var(--cs-error-border)] text-danger-text hover:bg-danger-soft"
            >
              Leave without saving
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                void handleManualSaveAll().then((ok) => {
                  if (ok) {
                    setLeaveModalOpen(false);
                    navigate(ideasPath);
                  }
                });
              }}
            >
              Save &amp; leave
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
