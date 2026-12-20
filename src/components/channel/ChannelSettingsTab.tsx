import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { doc, serverTimestamp } from 'firebase/firestore';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ExternalLink,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { ChannelAvatar, ErrorBanner, Modal } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { deleteChannelWithRelatedData } from '@/src/data/dataCleanup';
import { createTrackedWriteBatch, extractPermissionFields, extractPermissionSummary } from '@/src/data/firestoreDebug';
import { refreshChannelInfo } from '@/src/data/youtubeSync';
import { formatChannelBible } from '@/src/services/aiService';
import { CHANNEL_COLOR_PRESETS, WEEKDAYS } from '@/src/lib/constants';
import { db, handleFirestoreError, OperationType } from '@/src/lib/firebase';
import {
  cn,
  formatCompactNumber,
  formatDateShort,
  formatDateTime,
  formatSubscriberCount,
  isLegacyVideo,
  isValidSafeUrl,
} from '@/src/lib/utils';
import type {
  Channel,
  ChannelBibleDetails,
  ChannelStatus,
  ManualChannelLink,
} from '@/src/types/models';

const LINK_PLATFORM_LABELS: Record<string, string> = {
  instagram: 'Instagram',
  discord: 'Discord',
  x: 'X / Twitter',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  website: 'Website',
  email: 'Email',
};

function isValidManualLinkUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.toLowerCase().startsWith('mailto:')) {
    return trimmed.slice(7).includes('@');
  }
  return isValidSafeUrl(trimmed);
}

function buildInitialBibleDetails(channel: Channel): {
  details: Required<ChannelBibleDetails>;
  migratedLegacyBible: boolean;
} {
  const existing = channel.bibleDetails || {};
  const legacyText = (channel.bible || '').trim();
  const hasStructuredExtra = Boolean(existing.extraNotes?.trim());
  const hasAnyStructured = Object.values(existing).some((v) => typeof v === 'string' && v.trim().length > 0);
  const shouldMigrateLegacy = Boolean(legacyText) && !hasStructuredExtra && !hasAnyStructured;

  return {
    migratedLegacyBible: shouldMigrateLegacy,
    details: {
      tone: existing.tone || '',
      scriptStructure: existing.scriptStructure || '',
      bannedTopics: existing.bannedTopics || '',
      titleStyle: existing.titleStyle || '',
      thumbnailStyle: existing.thumbnailStyle || '',
      ctaTemplate: existing.ctaTemplate || '',
      language: existing.language || channel.language || '',
      targetAudience: existing.targetAudience || '',
      extraNotes: shouldMigrateLegacy ? legacyText : existing.extraNotes || '',
    },
  };
}

export function ChannelSettingsTab({ channel }: { channel: Channel }) {
  const { videos, updateChannel, refreshAll, notify } = useStudio();
  const navigate = useNavigate();

  // Legacy tagging tool state
  const [legacyCutoffDate, setLegacyCutoffDate] = useState('');
  const [legacyBusy, setLegacyBusy] = useState(false);
  const [legacyError, setLegacyError] = useState<string | null>(null);
  const [legacySuccess, setLegacySuccess] = useState<string | null>(null);
  const [legacyUndoEntries, setLegacyUndoEntries] = useState<
    Array<{ id: string; prevTags: string[] }>
  >([]);

  const legacyMatches = useMemo(() => {
    if (!legacyCutoffDate) return { toTag: [] as typeof videos, alreadyTagged: 0 };
    const cutoffMs = new Date(`${legacyCutoffDate}T00:00:00`).getTime();
    if (!Number.isFinite(cutoffMs)) return { toTag: [] as typeof videos, alreadyTagged: 0 };

    const toTag: typeof videos = [];
    let alreadyTagged = 0;

    for (const v of videos) {
      if (v.channelId !== channel.id) continue;
      const isPublished =
        v.stage === 'Published' || v.stage === 'Analyzed' || Boolean(v.youtubeVideoId);
      if (!isPublished || !v.publishedAt) continue;
      const pubMs = Date.parse(v.publishedAt);
      if (!Number.isFinite(pubMs) || pubMs >= cutoffMs) continue;
      if (isLegacyVideo(v)) {
        alreadyTagged += 1;
      } else {
        toTag.push(v);
      }
    }
    return { toTag, alreadyTagged };
  }, [videos, channel.id, legacyCutoffDate]);

  async function handleApplyLegacyTag() {
    if (legacyBusy || legacyMatches.toTag.length === 0) return;
    setLegacyBusy(true);
    setLegacyError(null);
    setLegacySuccess(null);

    const targets = legacyMatches.toTag;
    const undoSnapshot = targets.map((v) => ({
      id: v.id,
      prevTags: Array.isArray(v.tags) ? [...v.tags] : [],
    }));
    const BATCH_LIMIT = 400;

    try {
      for (let i = 0; i < targets.length; i += BATCH_LIMIT) {
        const chunk = targets.slice(i, i + BATCH_LIMIT);
        const batch = createTrackedWriteBatch(db);
        for (const v of chunk) {
          const baseTags = Array.isArray(v.tags) ? v.tags : [];
          const nextTags = [...baseTags, 'legacy'].slice(0, 50);
          batch.update(doc(db, 'videos', v.id), {
            tags: nextTags,
            updatedAt: serverTimestamp(),
          });
        }
        try {
          await batch.commit();
        } catch (error) {
          handleFirestoreError(
            error,
            OperationType.UPDATE,
            'videos',
            extractPermissionFields(error),
            extractPermissionSummary(error)
          );
        }
      }
      setLegacyUndoEntries(undoSnapshot);
      await refreshAll();
      const msg = `Tagged ${targets.length} video${targets.length === 1 ? '' : 's'} published before ${legacyCutoffDate} as "legacy".`;
      setLegacySuccess(msg);
      notify(msg, 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to tag legacy videos.';
      setLegacyError(msg);
      notify(msg, 'error');
    } finally {
      setLegacyBusy(false);
    }
  }

  async function handleUndoLegacyTag() {
    if (legacyBusy || legacyUndoEntries.length === 0) return;
    setLegacyBusy(true);
    setLegacyError(null);
    setLegacySuccess(null);

    const entries = legacyUndoEntries;
    const BATCH_LIMIT = 400;

    try {
      for (let i = 0; i < entries.length; i += BATCH_LIMIT) {
        const chunk = entries.slice(i, i + BATCH_LIMIT);
        const batch = createTrackedWriteBatch(db);
        for (const entry of chunk) {
          const cleanedTags = entry.prevTags.filter(
            (t) => t.trim().toLowerCase() !== 'legacy'
          );
          batch.update(doc(db, 'videos', entry.id), {
            tags: cleanedTags,
            updatedAt: serverTimestamp(),
          });
        }
        try {
          await batch.commit();
        } catch (error) {
          handleFirestoreError(
            error,
            OperationType.UPDATE,
            'videos',
            extractPermissionFields(error),
            extractPermissionSummary(error)
          );
        }
      }
      setLegacyUndoEntries([]);
      await refreshAll();
      const msg = `Removed the "legacy" tag from ${entries.length} video${entries.length === 1 ? '' : 's'}.`;
      setLegacySuccess(msg);
      notify(msg, 'info');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to undo legacy tagging.';
      setLegacyError(msg);
      notify(msg, 'error');
    } finally {
      setLegacyBusy(false);
    }
  }

  // Channel info refresh state
  const [refreshingInfo, setRefreshingInfo] = useState(false);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [infoSuccess, setInfoSuccess] = useState<string | null>(null);

  // Structured bible
  const initialBible = buildInitialBibleDetails(channel);
  const [migratedLegacyBible, setMigratedLegacyBible] = useState(initialBible.migratedLegacyBible);
  const [bibleDetails, setBibleDetails] = useState<Required<ChannelBibleDetails>>(initialBible.details);

  // Upload schedule
  const [uploadsPerWeek, setUploadsPerWeek] = useState(channel.uploadsPerWeek);
  const [uploadDays, setUploadDays] = useState<string[]>(channel.uploadDays || []);
  const [preferredUploadTime, setPreferredUploadTime] = useState(channel.preferredUploadTime || '');

  // Goals
  const [subscriberGoal, setSubscriberGoal] = useState<string>(
    typeof channel.subscriberGoal === 'number' && channel.subscriberGoal > 0
      ? String(channel.subscriberGoal)
      : ''
  );
  const [monthlyUploadsGoal, setMonthlyUploadsGoal] = useState<string>(
    typeof channel.monthlyUploadsGoal === 'number' && channel.monthlyUploadsGoal > 0
      ? String(channel.monthlyUploadsGoal)
      : ''
  );

  // Links (manualLinks editor)
  const [manualLinks, setManualLinks] = useState<ManualChannelLink[]>(
    () => (channel.manualLinks || []).map((l) => ({ label: l.label, url: l.url }))
  );

  // Content pillars
  const [pillars, setPillars] = useState<string[]>(() =>
    Array.isArray(channel.pillars) ? channel.pillars.slice(0, 12) : []
  );
  const [newPillar, setNewPillar] = useState('');

  // Status & accent color
  const [status, setStatus] = useState<ChannelStatus>(channel.status);
  const [color, setColor] = useState(channel.color);

  // Save state
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Delete channel danger zone state
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [typedName, setTypedName] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteStatus, setDeleteStatus] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Re-initialize form when switching to a different channel
  useEffect(() => {
    const next = buildInitialBibleDetails(channel);
    setMigratedLegacyBible(next.migratedLegacyBible);
    setBibleDetails(next.details);
    setUploadsPerWeek(channel.uploadsPerWeek);
    setUploadDays(channel.uploadDays || []);
    setPreferredUploadTime(channel.preferredUploadTime || '');
    setSubscriberGoal(
      typeof channel.subscriberGoal === 'number' && channel.subscriberGoal > 0
        ? String(channel.subscriberGoal)
        : ''
    );
    setMonthlyUploadsGoal(
      typeof channel.monthlyUploadsGoal === 'number' && channel.monthlyUploadsGoal > 0
        ? String(channel.monthlyUploadsGoal)
        : ''
    );
    setManualLinks((channel.manualLinks || []).map((l) => ({ label: l.label, url: l.url })));
    setPillars(Array.isArray(channel.pillars) ? channel.pillars.slice(0, 12) : []);
    setNewPillar('');
    setStatus(channel.status);
    setColor(channel.color);
    setInfoError(null);
    setInfoSuccess(null);
    setSaveError(null);
    setSaveSuccess(null);
    setDeleteError(null);
    setDeleteStatus(null);
    setTypedName('');
    setConfirmDeleteOpen(false);
  }, [channel.id]);

  function updateBibleField<K extends keyof ChannelBibleDetails>(key: K, value: string) {
    setBibleDetails((prev) => ({ ...prev, [key]: value }));
    setSaveSuccess(null);
  }

  function toggleDay(day: string) {
    setUploadDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
    setSaveSuccess(null);
  }

  function addManualLinkRow() {
    if (manualLinks.length >= 50) {
      setSaveError('You can add up to 50 manual links.');
      return;
    }
    setManualLinks((prev) => [...prev, { label: '', url: '' }]);
    setSaveSuccess(null);
  }

  function updateManualLinkRow(index: number, patch: Partial<ManualChannelLink>) {
    setManualLinks((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
    setSaveSuccess(null);
  }

  function removeManualLinkRow(index: number) {
    setManualLinks((prev) => prev.filter((_, i) => i !== index));
    setSaveSuccess(null);
  }

  function addPillar() {
    const clean = newPillar.trim().slice(0, 60);
    if (!clean) return;
    if (pillars.length >= 12) {
      setSaveError('You can add up to 12 content pillars.');
      return;
    }
    if (pillars.some((p) => p.toLowerCase() === clean.toLowerCase())) {
      setNewPillar('');
      return;
    }
    setPillars((prev) => [...prev, clean]);
    setNewPillar('');
    setSaveSuccess(null);
    setSaveError(null);
  }

  function removePillar(index: number) {
    setPillars((prev) => prev.filter((_, i) => i !== index));
    setSaveSuccess(null);
  }

  function movePillar(index: number, delta: -1 | 1) {
    setPillars((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
    setSaveSuccess(null);
  }

  async function handleRefreshInfo() {
    if (refreshingInfo) return;
    setRefreshingInfo(true);
    setInfoError(null);
    setInfoSuccess(null);
    try {
      const { resolved } = await refreshChannelInfo(channel);
      await refreshAll();
      setInfoSuccess(`Channel info refreshed from YouTube (${resolved.title}).`);
      notify('Channel info refreshed.', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to refresh channel info.';
      setInfoError(msg);
      notify(msg, 'error');
    } finally {
      setRefreshingInfo(false);
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaveError(null);
    setSaveSuccess(null);

    // Validate manual links
    const cleanedManualLinks: ManualChannelLink[] = [];
    for (let i = 0; i < manualLinks.length; i++) {
      const label = manualLinks[i].label.trim().slice(0, 100);
      const url = manualLinks[i].url.trim().slice(0, 500);
      if (!label && !url) continue;
      if (!label) {
        setSaveError(`Manual link #${i + 1} is missing a label.`);
        return;
      }
      if (!isValidManualLinkUrl(url)) {
        setSaveError(`Manual link "${label}" must be a valid https://, http://, or mailto: URL.`);
        return;
      }
      cleanedManualLinks.push({ label, url });
    }

    const parsedSubGoal = subscriberGoal.trim() ? Number(subscriberGoal) : 0;
    const parsedMonthlyGoal = monthlyUploadsGoal.trim() ? Number(monthlyUploadsGoal) : 0;
    if (!Number.isFinite(parsedSubGoal) || parsedSubGoal < 0) {
      setSaveError('Subscribers goal must be a non-negative number.');
      return;
    }
    if (!Number.isFinite(parsedMonthlyGoal) || parsedMonthlyGoal < 0) {
      setSaveError('Monthly uploads goal must be a non-negative number.');
      return;
    }

    const normalizedBibleDetails: ChannelBibleDetails = {
      tone: bibleDetails.tone.trim().slice(0, 2000),
      scriptStructure: bibleDetails.scriptStructure.trim().slice(0, 4000),
      bannedTopics: bibleDetails.bannedTopics.trim().slice(0, 2000),
      titleStyle: bibleDetails.titleStyle.trim().slice(0, 2000),
      thumbnailStyle: bibleDetails.thumbnailStyle.trim().slice(0, 2000),
      ctaTemplate: bibleDetails.ctaTemplate.trim().slice(0, 2000),
      language: bibleDetails.language.trim().slice(0, 60),
      targetAudience: bibleDetails.targetAudience.trim().slice(0, 2000),
      extraNotes: bibleDetails.extraNotes.trim().slice(0, 15000),
    };

    const effectiveLanguage = (normalizedBibleDetails.language || channel.language || 'English').slice(0, 40);
    const compiledBible = formatChannelBible({
      bible: channel.bible,
      bibleDetails: normalizedBibleDetails,
    });

    const cleanedPillars = pillars.map((p) => p.trim().slice(0, 60)).filter(Boolean).slice(0, 12);
    const existingPillars = Array.isArray(channel.pillars) ? channel.pillars : [];
    const pillarsChanged =
      cleanedPillars.length !== existingPillars.length ||
      cleanedPillars.some((p, i) => p !== existingPillars[i]);

    setSaving(true);
    try {
      const patch: Parameters<typeof updateChannel>[1] = {
        bibleDetails: normalizedBibleDetails,
        bible: compiledBible,
        language: effectiveLanguage,
        uploadDays: uploadDays.filter((d): d is string => typeof d === 'string').slice(0, 7),
        preferredUploadTime: preferredUploadTime.trim().slice(0, 32),
        uploadsPerWeek: Math.min(28, Math.max(0, Number(uploadsPerWeek) || 0)),
        subscriberGoal: Math.max(0, Math.floor(parsedSubGoal)),
        monthlyUploadsGoal: Math.max(0, Math.floor(parsedMonthlyGoal)),
        manualLinks: cleanedManualLinks,
        status,
        color,
      };
      if (pillarsChanged) {
        patch.pillars = cleanedPillars;
      }
      await updateChannel(channel.id, patch);
      setManualLinks(cleanedManualLinks);
      if (pillarsChanged) {
        setPillars(cleanedPillars);
      }
      setMigratedLegacyBible(false);
      setSaveSuccess('Channel settings saved successfully.');
      notify('Channel settings saved.', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save channel settings.';
      setSaveError(msg);
      notify(msg, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (typedName.trim() !== channel.name || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    setDeleteStatus('Collecting related records…');
    try {
      const result = await deleteChannelWithRelatedData(channel.id, (progress) => {
        setDeleteStatus(`Deleting ${progress.collection} (${progress.deletedSoFar} removed)…`);
      });
      await refreshAll();
      notify(`Deleted "${channel.name}" and ${result.totalDeleted - 1 >= 0 ? result.totalDeleted - 1 : 0} related records.`, 'info');
      navigate('/');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete channel and related data.';
      setDeleteError(msg);
      notify(msg, 'error');
    } finally {
      setDeleting(false);
      setDeleteStatus(null);
    }
  }

  const autoLinks = channel.autoLinks || [];
  const safeChannelUrl = channel.url && isValidSafeUrl(channel.url) ? channel.url : '';
  const deleteMatchesName = typedName.trim() === channel.name;

  return (
    <div className="max-w-3xl space-y-6 pb-8">
      {/* 1. Channel Info (Read Only) */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <ChannelAvatar
              src={channel.avatarUrl}
              name={channel.name}
              color={channel.color}
              size="md"
            />
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                Channel info
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Read-only metadata synced from YouTube · Last synced:{' '}
                <span className="font-mono tabular-nums">
                  {channel.lastSyncedAt ? formatDateTime(channel.lastSyncedAt) : 'Never'}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={refreshingInfo}
            onClick={() => void handleRefreshInfo()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', refreshingInfo && 'animate-spin')} />
            {refreshingInfo ? 'Refreshing…' : 'Refresh channel info'}
          </button>
        </div>

        {infoError && <ErrorBanner message={infoError} />}
        {infoSuccess && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{infoSuccess}</span>
          </div>
        )}

        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3 text-xs pt-2 border-t border-slate-100 dark:border-slate-800/80">
          <div>
            <dt className="text-slate-400 dark:text-slate-500">Title / Name</dt>
            <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100 truncate">
              {channel.title || channel.name}
            </dd>
          </div>
          <div>
            <dt className="text-slate-400 dark:text-slate-500">Handle</dt>
            <dd className="mt-0.5 font-mono text-slate-900 dark:text-slate-100 truncate">
              {channel.handle}
            </dd>
          </div>
          <div>
            <dt className="text-slate-400 dark:text-slate-500">YouTube ID</dt>
            <dd className="mt-0.5 font-mono text-slate-900 dark:text-slate-100 truncate">
              {channel.youtubeChannelId || '—'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-400 dark:text-slate-500">Subscribers</dt>
            <dd className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {formatSubscriberCount(channel.subscriberCount ?? channel.stats.subscribers, channel.hiddenSubscriberCount)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-400 dark:text-slate-500">Total views</dt>
            <dd className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {formatCompactNumber(channel.viewCount ?? channel.stats.totalViews)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-400 dark:text-slate-500">Video count</dt>
            <dd className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {formatCompactNumber(channel.videoCount ?? channel.stats.videoCount)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-400 dark:text-slate-500">Country</dt>
            <dd className="mt-0.5 text-slate-900 dark:text-slate-100">{channel.country || '—'}</dd>
          </div>
          <div>
            <dt className="text-slate-400 dark:text-slate-500">Created on YouTube</dt>
            <dd className="mt-0.5 font-mono text-slate-900 dark:text-slate-100">
              {channel.channelPublishedAt ? formatDateShort(channel.channelPublishedAt) : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-400 dark:text-slate-500">Channel URL</dt>
            <dd className="mt-0.5 truncate">
              {safeChannelUrl ? (
                <a
                  href={safeChannelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Open YouTube <ExternalLink className="w-3 h-3" />
                </a>
              ) : (
                <span className="text-slate-400">—</span>
              )}
            </dd>
          </div>
        </dl>

        {channel.keywords && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 text-xs">
            <p className="text-slate-400 dark:text-slate-500 mb-1">Channel keywords</p>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{channel.keywords}</p>
          </div>
        )}
      </section>

      <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
        {/* 2. Channel Bible (Structured) */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Channel bible
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Structured brand and editorial rules automatically included in every AI prompt for this channel.
            </p>
          </div>

          {migratedLegacyBible && (
            <div className="rounded-lg border border-blue-200 dark:border-blue-900/50 bg-blue-50/70 dark:bg-blue-950/30 px-3.5 py-2.5 text-xs text-blue-900 dark:text-blue-200">
              Your existing plain-text channel bible has been moved into <strong>Extra notes</strong> below so no data is lost. Click <strong>Save settings</strong> to store it in the structured format.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="bible-tone" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Tone &amp; voice
              </label>
              <textarea
                id="bible-tone"
                value={bibleDetails.tone}
                onChange={(e) => updateBibleField('tone', e.target.value)}
                rows={2}
                maxLength={2000}
                placeholder="Calm, analytical, evidence-driven. Avoid hype adjectives."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm resize-y"
              />
            </div>

            <div>
              <label htmlFor="bible-audience" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Target audience
              </label>
              <textarea
                id="bible-audience"
                value={bibleDetails.targetAudience}
                onChange={(e) => updateBibleField('targetAudience', e.target.value)}
                rows={2}
                maxLength={2000}
                placeholder="Intermediate builders and curious engineers aged 22–40."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm resize-y"
              />
            </div>

            <div>
              <label htmlFor="bible-language" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Language
              </label>
              <input
                id="bible-language"
                type="text"
                value={bibleDetails.language}
                onChange={(e) => updateBibleField('language', e.target.value)}
                maxLength={60}
                placeholder="English"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="bible-cta" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                CTA template
              </label>
              <input
                id="bible-cta"
                type="text"
                value={bibleDetails.ctaTemplate}
                onChange={(e) => updateBibleField('ctaTemplate', e.target.value)}
                maxLength={2000}
                placeholder="If you want the full breakdown PDF, check the link in the description."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="bible-script" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Script structure
            </label>
            <textarea
              id="bible-script"
              value={bibleDetails.scriptStructure}
              onChange={(e) => updateBibleField('scriptStructure', e.target.value)}
              rows={3}
              maxLength={4000}
              placeholder="Cold open with proof (0:00–0:20) → Stakes → 3 chapters with [B-ROLL] cues → Payoff & CTA."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm resize-y"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="bible-title" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Title style
              </label>
              <textarea
                id="bible-title"
                value={bibleDetails.titleStyle}
                onChange={(e) => updateBibleField('titleStyle', e.target.value)}
                rows={2}
                maxLength={2000}
                placeholder="Concrete noun + surprising constraint, under 58 characters."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm resize-y"
              />
            </div>

            <div>
              <label htmlFor="bible-thumb" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Thumbnail style
              </label>
              <textarea
                id="bible-thumb"
                value={bibleDetails.thumbnailStyle}
                onChange={(e) => updateBibleField('thumbnailStyle', e.target.value)}
                rows={2}
                maxLength={2000}
                placeholder="High contrast close-up, max 3 words overlay, never repeat title."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm resize-y"
              />
            </div>
          </div>

          <div>
            <label htmlFor="bible-banned" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Banned topics &amp; rules
            </label>
            <textarea
              id="bible-banned"
              value={bibleDetails.bannedTopics}
              onChange={(e) => updateBibleField('bannedTopics', e.target.value)}
              rows={2}
              maxLength={2000}
              placeholder="No rumor leaks without specs, no generic top-10 affiliate lists, no clickbait."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm resize-y"
            />
          </div>

          <div>
            <label htmlFor="bible-extra" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Extra notes
            </label>
            <textarea
              id="bible-extra"
              value={bibleDetails.extraNotes}
              onChange={(e) => updateBibleField('extraNotes', e.target.value)}
              rows={4}
              maxLength={15000}
              placeholder="Any additional channel guidelines, recurring segments, or sponsor rules."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm resize-y"
            />
          </div>
        </section>

        {/* 2b. Content Pillars */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Pillars
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Recurring content themes shown in idea create/edit forms (up to 12).
            </p>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              aria-label="New content pillar"
              value={newPillar}
              maxLength={60}
              onChange={(e) => setNewPillar(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addPillar();
                }
              }}
              placeholder="e.g., Deep dives, Tutorials, Reviews"
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={addPillar}
              disabled={!newPillar.trim() || pillars.length >= 12}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>

          {pillars.length === 0 ? (
            <p className="text-xs text-slate-400 dark:text-slate-500">
              No pillars yet. Add themes like &ldquo;Benchmarks&rdquo; or &ldquo;Behind the scenes&rdquo;.
            </p>
          ) : (
            <ul className="space-y-1.5" aria-label="Channel pillars">
              {pillars.map((pillar, idx) => (
                <li
                  key={`${pillar}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D11] px-3 py-1.5"
                >
                  <span className="text-sm text-slate-900 dark:text-slate-100 truncate">
                    {pillar}
                  </span>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => movePillar(idx, -1)}
                      disabled={idx === 0}
                      aria-label={`Move ${pillar} up`}
                      className="p-1 rounded text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-30"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => movePillar(idx, 1)}
                      disabled={idx === pillars.length - 1}
                      aria-label={`Move ${pillar} down`}
                      className="p-1 rounded text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-30"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removePillar(idx)}
                      aria-label={`Remove ${pillar}`}
                      className="p-1 rounded text-slate-400 hover:text-red-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 3. Upload Schedule */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Upload schedule
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Highlighted on the calendar and used to calculate pacing targets.
            </p>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Upload days
            </span>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((day) => {
                const active = uploadDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(day)}
                    className={cn(
                      'px-3 py-1.5 text-xs font-medium rounded-md border transition-colors',
                      active
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900'
                        : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    )}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pref-upload-time" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Preferred upload time
              </label>
              <input
                id="pref-upload-time"
                type="time"
                value={preferredUploadTime}
                onChange={(e) => {
                  setPreferredUploadTime(e.target.value);
                  setSaveSuccess(null);
                }}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="uploads-per-week" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Uploads per week
              </label>
              <input
                id="uploads-per-week"
                type="number"
                min={0}
                max={28}
                value={uploadsPerWeek}
                onChange={(e) => {
                  setUploadsPerWeek(Number(e.target.value));
                  setSaveSuccess(null);
                }}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
          </div>
        </section>

        {/* 4. Goals */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Goals
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Targets for channel growth and monthly output.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="sub-goal" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Subscribers target
              </label>
              <input
                id="sub-goal"
                type="number"
                min={0}
                value={subscriberGoal}
                onChange={(e) => {
                  setSubscriberGoal(e.target.value);
                  setSaveSuccess(null);
                }}
                placeholder="e.g. 100000"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="monthly-uploads-goal" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Monthly uploads target
              </label>
              <input
                id="monthly-uploads-goal"
                type="number"
                min={0}
                value={monthlyUploadsGoal}
                onChange={(e) => {
                  setMonthlyUploadsGoal(e.target.value);
                  setSaveSuccess(null);
                }}
                placeholder="e.g. 8"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
          </div>
        </section>

        {/* 5. Links */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Links
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Auto-detected links from your YouTube description (read only) plus custom manual links.
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Auto links ({autoLinks.length})
            </h3>
            {autoLinks.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500">
                No links detected in the synced YouTube description.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {autoLinks.map((lnk, idx) => (
                  <a
                    key={`${lnk.type}-${lnk.url}-${idx}`}
                    href={lnk.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D11] text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400"
                  >
                    <span className="font-medium">{LINK_PLATFORM_LABELS[lnk.type] || lnk.type}</span>
                    <ExternalLink className="w-3 h-3 text-slate-400" />
                  </a>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800/80">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Manual links ({manualLinks.length})
              </h3>
              <button
                type="button"
                onClick={addManualLinkRow}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Plus className="w-3 h-3" />
                Add link
              </button>
            </div>

            {manualLinks.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500">
                No manual links added yet. Click &ldquo;Add link&rdquo; to add custom social or sponsor links.
              </p>
            ) : (
              <div className="space-y-2">
                {manualLinks.map((lnk, idx) => (
                  <div key={idx} className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      aria-label={`Link ${idx + 1} label`}
                      value={lnk.label}
                      onChange={(e) => updateManualLinkRow(idx, { label: e.target.value })}
                      placeholder="Label (e.g. Newsletter)"
                      maxLength={100}
                      className="sm:w-44 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-1.5 text-sm"
                    />
                    <input
                      type="text"
                      aria-label={`Link ${idx + 1} URL`}
                      value={lnk.url}
                      onChange={(e) => updateManualLinkRow(idx, { url: e.target.value })}
                      placeholder="https://... or mailto:..."
                      maxLength={500}
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-1.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => removeManualLinkRow(idx)}
                      aria-label={`Remove link ${lnk.label || idx + 1}`}
                      className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 self-start sm:self-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* 6. Status & Accent Color */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Status
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="channel-status" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Channel status
              </label>
              <select
                id="channel-status"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value as ChannelStatus);
                  setSaveSuccess(null);
                }}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
              >
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="planned">Planned</option>
              </select>
            </div>
            <div>
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Accent color
              </span>
              <div className="flex flex-wrap gap-2 pt-0.5">
                {CHANNEL_COLOR_PRESETS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => {
                      setColor(hex);
                      setSaveSuccess(null);
                    }}
                    aria-label={`Color ${hex}`}
                    className={cn(
                      'w-7 h-7 rounded-lg transition-opacity',
                      color === hex
                        ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-[#13161C]'
                        : 'opacity-80 hover:opacity-100'
                    )}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Save Bar with Clear Success / Error Messages */}
        <div className="space-y-3">
          {saveError && <ErrorBanner message={saveError} />}
          {saveSuccess && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{saveSuccess}</span>
            </div>
          )}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              {saving ? 'Saving…' : 'Save settings'}
            </button>
          </div>
        </div>
      </form>

      {/* 7. Mark older videos as legacy */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Archive className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Mark older videos as legacy
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Adds the <span className="font-mono">legacy</span> tag to every published video of this channel with a publish date before the cut-off date. Only each video&apos;s tags and updatedAt fields are updated.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label
              htmlFor="legacy-cutoff-date"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Cut-off date
            </label>
            <input
              id="legacy-cutoff-date"
              type="date"
              value={legacyCutoffDate}
              disabled={legacyBusy}
              onChange={(e) => {
                setLegacyCutoffDate(e.target.value);
                setLegacyError(null);
                setLegacySuccess(null);
              }}
              className="h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 text-sm font-mono"
            />
          </div>

          <button
            type="button"
            disabled={legacyBusy || !legacyCutoffDate || legacyMatches.toTag.length === 0}
            onClick={() => void handleApplyLegacyTag()}
            className="h-9 inline-flex items-center gap-1.5 px-4 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
          >
            {legacyBusy && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
            Mark {legacyMatches.toTag.length} video{legacyMatches.toTag.length === 1 ? '' : 's'} as legacy
          </button>

          {legacyUndoEntries.length > 0 && (
            <button
              type="button"
              disabled={legacyBusy}
              onClick={() => void handleUndoLegacyTag()}
              className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Undo2 className="w-3.5 h-3.5" />
              Undo ({legacyUndoEntries.length})
            </button>
          )}
        </div>

        {legacyCutoffDate && (
          <p className="text-xs text-slate-600 dark:text-slate-300">
            <span className="font-mono font-semibold tabular-nums">{legacyMatches.toTag.length}</span>{' '}
            published video{legacyMatches.toTag.length === 1 ? '' : 's'} before{' '}
            <span className="font-mono">{legacyCutoffDate}</span> will be tagged as{' '}
            <span className="font-mono">legacy</span>
            {legacyMatches.alreadyTagged > 0
              ? ` (${legacyMatches.alreadyTagged} already tagged).`
              : '.'}
          </p>
        )}

        {legacyError && <ErrorBanner message={legacyError} />}
        {legacySuccess && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-200"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{legacySuccess}</span>
          </div>
        )}
      </section>

      {/* 8. Danger Zone */}
      <section className="rounded-xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#13161C] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-red-600 dark:text-red-400">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <h2 className="font-display text-sm font-semibold">Danger zone — Delete channel</h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Permanently deletes this channel and all related videos, scripts, thumbnails, assets, channel notes, import batches, competitors, competitor videos, snapshots, tasks, and activity logs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setTypedName('');
            setDeleteError(null);
            setConfirmDeleteOpen(true);
          }}
          className="px-3.5 py-2 text-xs font-medium rounded-lg border border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
        >
          Delete channel
        </button>
      </section>

      {/* Type-to-confirm Delete Modal */}
      <Modal
        open={confirmDeleteOpen}
        title="Delete channel and all related data"
        onClose={() => !deleting && setConfirmDeleteOpen(false)}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            This will permanently delete <strong className="font-semibold text-slate-900 dark:text-slate-100">{channel.name}</strong> and all of its videos, script versions, thumbnails, assets, channel notes, import batches, competitors, competitor videos, snapshots, tasks, and activity logs in batches. This cannot be undone.
          </p>

          <div className="space-y-1.5">
            <label htmlFor="confirm-channel-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Type <span className="font-mono font-semibold text-red-600 dark:text-red-400">{channel.name}</span> to confirm
            </label>
            <input
              id="confirm-channel-name"
              type="text"
              value={typedName}
              onChange={(e) => setTypedName(e.target.value)}
              placeholder={channel.name}
              disabled={deleting}
              autoComplete="off"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
            />
          </div>

          {deleteStatus && (
            <div className="flex items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
              <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span>{deleteStatus}</span>
            </div>
          )}

          {deleteError && <ErrorBanner message={deleteError} />}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setConfirmDeleteOpen(false)}
              className="px-4 py-2 text-sm rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!deleteMatchesName || deleting}
              onClick={() => void handleConfirmDelete()}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
            >
              {deleting ? 'Deleting…' : 'Delete permanently'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
