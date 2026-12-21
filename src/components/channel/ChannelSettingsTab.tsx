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
import {
  Button,
  Card,
  ChannelAvatar,
  ErrorBanner,
  IconButton,
  Input,
  Modal,
  Select,
  Textarea,
} from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { deleteChannelWithRelatedData } from '@/src/data/dataCleanup';
import {
  createTrackedWriteBatch,
  extractPermissionFields,
  extractPermissionSummary,
} from '@/src/data/firestoreDebug';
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
  const hasAnyStructured = Object.values(existing).some(
    (v) => typeof v === 'string' && v.trim().length > 0
  );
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

function SuccessNotice({ message }: { message: string }) {
  return (
    <div
      role="status"
      className="flex items-center gap-2 rounded-[var(--cs-radius-button)] border border-[var(--cs-success-border)] bg-success-soft px-3.5 py-2.5 text-xs text-success-text"
    >
      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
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
  const [bibleDetails, setBibleDetails] = useState<Required<ChannelBibleDetails>>(
    initialBible.details
  );

  // Upload schedule
  const [uploadsPerWeek, setUploadsPerWeek] = useState(channel.uploadsPerWeek);
  const [uploadDays, setUploadDays] = useState<string[]>(channel.uploadDays || []);
  const [preferredUploadTime, setPreferredUploadTime] = useState(
    channel.preferredUploadTime || ''
  );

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
  const [manualLinks, setManualLinks] = useState<ManualChannelLink[]>(() =>
    (channel.manualLinks || []).map((l) => ({ label: l.label, url: l.url }))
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
      notify(
        `Deleted "${channel.name}" and ${result.totalDeleted - 1 >= 0 ? result.totalDeleted - 1 : 0} related records.`,
        'info'
      );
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
      <Card padding="md" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <ChannelAvatar
              src={channel.avatarUrl}
              name={channel.name}
              color={channel.color}
              size="md"
            />
            <div className="min-w-0">
              <h2 className="cs-section-title truncate">Channel info</h2>
              <p className="text-xs text-fg-secondary">
                Read-only metadata synced from YouTube · Last synced:{' '}
                <span className="font-mono tabular-nums text-fg">
                  {channel.lastSyncedAt ? formatDateTime(channel.lastSyncedAt) : 'Never'}
                </span>
              </p>
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            loading={refreshingInfo}
            onClick={() => void handleRefreshInfo()}
            leftIcon={<RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
          >
            {refreshingInfo ? 'Refreshing…' : 'Refresh channel info'}
          </Button>
        </div>

        {infoError && <ErrorBanner message={infoError} />}
        {infoSuccess && <SuccessNotice message={infoSuccess} />}

        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3 text-xs pt-3 border-t border-line-subtle">
          <div>
            <dt className="text-fg-muted">Title / Name</dt>
            <dd className="mt-0.5 font-medium text-fg truncate">
              {channel.title || channel.name}
            </dd>
          </div>
          <div>
            <dt className="text-fg-muted">Handle</dt>
            <dd className="mt-0.5 font-mono text-fg truncate">{channel.handle}</dd>
          </div>
          <div>
            <dt className="text-fg-muted">YouTube ID</dt>
            <dd className="mt-0.5 font-mono text-fg truncate">
              {channel.youtubeChannelId || '—'}
            </dd>
          </div>
          <div>
            <dt className="text-fg-muted">Subscribers</dt>
            <dd className="mt-0.5 font-mono font-semibold tabular-nums text-fg">
              {formatSubscriberCount(
                channel.subscriberCount ?? channel.stats.subscribers,
                channel.hiddenSubscriberCount
              )}
            </dd>
          </div>
          <div>
            <dt className="text-fg-muted">Total views</dt>
            <dd className="mt-0.5 font-mono font-semibold tabular-nums text-fg">
              {formatCompactNumber(channel.viewCount ?? channel.stats.totalViews)}
            </dd>
          </div>
          <div>
            <dt className="text-fg-muted">Video count</dt>
            <dd className="mt-0.5 font-mono font-semibold tabular-nums text-fg">
              {formatCompactNumber(channel.videoCount ?? channel.stats.videoCount)}
            </dd>
          </div>
          <div>
            <dt className="text-fg-muted">Country</dt>
            <dd className="mt-0.5 text-fg">{channel.country || '—'}</dd>
          </div>
          <div>
            <dt className="text-fg-muted">Created on YouTube</dt>
            <dd className="mt-0.5 font-mono tabular-nums text-fg">
              {channel.channelPublishedAt ? formatDateShort(channel.channelPublishedAt) : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-fg-muted">Channel URL</dt>
            <dd className="mt-0.5 truncate">
              {safeChannelUrl ? (
                <a
                  href={safeChannelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-info-text hover:underline"
                >
                  Open YouTube <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              ) : (
                <span className="text-fg-muted">—</span>
              )}
            </dd>
          </div>
        </dl>

        {channel.keywords && (
          <div className="pt-3 border-t border-line-subtle text-xs">
            <p className="text-fg-muted mb-1">Channel keywords</p>
            <p className="text-fg-secondary leading-relaxed">{channel.keywords}</p>
          </div>
        )}
      </Card>

      <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
        {/* 2. Channel Bible (Structured) */}
        <Card padding="md" className="space-y-4">
          <div>
            <h2 className="cs-section-title">Channel bible</h2>
            <p className="text-xs text-fg-secondary mt-0.5">
              Structured brand and editorial rules automatically included in every AI prompt for this channel.
            </p>
          </div>

          {migratedLegacyBible && (
            <div className="rounded-[var(--cs-radius-button)] border border-[var(--cs-info-border)] bg-info-soft px-3.5 py-2.5 text-xs text-info-text leading-relaxed">
              Your existing plain-text channel bible has been moved into <strong>Extra notes</strong> below so no data is lost. Click <strong>Save settings</strong> to store it in the structured format.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Textarea
              id="bible-tone"
              label="Tone & voice"
              value={bibleDetails.tone}
              onChange={(e) => updateBibleField('tone', e.target.value)}
              rows={2}
              maxLength={2000}
              placeholder="Calm, analytical, evidence-driven. Avoid hype adjectives."
            />

            <Textarea
              id="bible-audience"
              label="Target audience"
              value={bibleDetails.targetAudience}
              onChange={(e) => updateBibleField('targetAudience', e.target.value)}
              rows={2}
              maxLength={2000}
              placeholder="Intermediate builders and curious engineers aged 22–40."
            />

            <Input
              id="bible-language"
              label="Language"
              type="text"
              value={bibleDetails.language}
              onChange={(e) => updateBibleField('language', e.target.value)}
              maxLength={60}
              placeholder="English"
            />

            <Input
              id="bible-cta"
              label="CTA template"
              type="text"
              value={bibleDetails.ctaTemplate}
              onChange={(e) => updateBibleField('ctaTemplate', e.target.value)}
              maxLength={2000}
              placeholder="If you want the full breakdown PDF, check the link in the description."
            />
          </div>

          <Textarea
            id="bible-script"
            label="Script structure"
            value={bibleDetails.scriptStructure}
            onChange={(e) => updateBibleField('scriptStructure', e.target.value)}
            rows={3}
            maxLength={4000}
            placeholder="Cold open with proof (0:00–0:20) → Stakes → 3 chapters with [B-ROLL] cues → Payoff & CTA."
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Textarea
              id="bible-title"
              label="Title style"
              value={bibleDetails.titleStyle}
              onChange={(e) => updateBibleField('titleStyle', e.target.value)}
              rows={2}
              maxLength={2000}
              placeholder="Concrete noun + surprising constraint, under 58 characters."
            />

            <Textarea
              id="bible-thumb"
              label="Thumbnail style"
              value={bibleDetails.thumbnailStyle}
              onChange={(e) => updateBibleField('thumbnailStyle', e.target.value)}
              rows={2}
              maxLength={2000}
              placeholder="High contrast close-up, max 3 words overlay, never repeat title."
            />
          </div>

          <Textarea
            id="bible-banned"
            label="Banned topics & rules"
            value={bibleDetails.bannedTopics}
            onChange={(e) => updateBibleField('bannedTopics', e.target.value)}
            rows={2}
            maxLength={2000}
            placeholder="No rumor leaks without specs, no generic top-10 affiliate lists, no clickbait."
          />

          <Textarea
            id="bible-extra"
            label="Extra notes"
            value={bibleDetails.extraNotes}
            onChange={(e) => updateBibleField('extraNotes', e.target.value)}
            rows={4}
            maxLength={15000}
            placeholder="Any additional channel guidelines, recurring segments, or sponsor rules."
          />
        </Card>

        {/* 2b. Content Pillars */}
        <Card padding="md" className="space-y-4">
          <div>
            <h2 className="cs-section-title">Pillars</h2>
            <p className="text-xs text-fg-secondary mt-0.5">
              Recurring content themes shown in idea create/edit forms (up to 12).
            </p>
          </div>

          <div className="flex gap-2">
            <Input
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
              wrapperClassName="flex-1"
            />
            <Button
              variant="outline"
              size="md"
              onClick={addPillar}
              disabled={!newPillar.trim() || pillars.length >= 12}
              leftIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
            >
              Add
            </Button>
          </div>

          {pillars.length === 0 ? (
            <p className="text-xs text-fg-muted">
              No pillars yet. Add themes like &ldquo;Benchmarks&rdquo; or &ldquo;Behind the scenes&rdquo;.
            </p>
          ) : (
            <ul className="space-y-1.5" aria-label="Channel pillars">
              {pillars.map((pillar, idx) => (
                <li
                  key={`${pillar}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-[var(--cs-radius-button)] border border-line bg-surface-secondary/70 px-3 py-1.5"
                >
                  <span className="text-sm text-fg truncate">{pillar}</span>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <IconButton
                      label={`Move ${pillar} up`}
                      variant="ghost"
                      size="sm"
                      onClick={() => movePillar(idx, -1)}
                      disabled={idx === 0}
                      icon={<ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />}
                    />
                    <IconButton
                      label={`Move ${pillar} down`}
                      variant="ghost"
                      size="sm"
                      onClick={() => movePillar(idx, 1)}
                      disabled={idx === pillars.length - 1}
                      icon={<ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />}
                    />
                    <IconButton
                      label={`Remove ${pillar}`}
                      variant="ghost"
                      size="sm"
                      onClick={() => removePillar(idx)}
                      className="hover:text-danger-text hover:bg-danger-soft"
                      icon={<X className="w-3.5 h-3.5" aria-hidden="true" />}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* 3. Upload Schedule */}
        <Card padding="md" className="space-y-4">
          <div>
            <h2 className="cs-section-title">Upload schedule</h2>
            <p className="text-xs text-fg-secondary mt-0.5">
              Highlighted on the calendar and used to calculate pacing targets.
            </p>
          </div>

          <div>
            <span className="block text-[13px] font-medium text-fg mb-1.5">Upload days</span>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((day) => {
                const active = uploadDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(day)}
                    aria-pressed={active}
                    className={cn(
                      'px-3 py-1.5 text-xs font-medium rounded-[var(--cs-radius-sm)] border transition-colors',
                      active
                        ? 'bg-fg text-bg border-fg'
                        : 'border-line bg-surface text-fg-secondary hover:text-fg hover:bg-surface-hover'
                    )}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              id="pref-upload-time"
              label="Preferred upload time"
              type="time"
              mono
              value={preferredUploadTime}
              onChange={(e) => {
                setPreferredUploadTime(e.target.value);
                setSaveSuccess(null);
              }}
            />

            <Input
              id="uploads-per-week"
              label="Uploads per week"
              type="number"
              min={0}
              max={28}
              mono
              value={uploadsPerWeek}
              onChange={(e) => {
                setUploadsPerWeek(Number(e.target.value));
                setSaveSuccess(null);
              }}
            />
          </div>
        </Card>

        {/* 4. Goals */}
        <Card padding="md" className="space-y-4">
          <div>
            <h2 className="cs-section-title">Goals</h2>
            <p className="text-xs text-fg-secondary mt-0.5">
              Targets for channel growth and monthly output.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              id="sub-goal"
              label="Subscribers target"
              type="number"
              min={0}
              mono
              value={subscriberGoal}
              onChange={(e) => {
                setSubscriberGoal(e.target.value);
                setSaveSuccess(null);
              }}
              placeholder="e.g. 100000"
            />
            <Input
              id="monthly-uploads-goal"
              label="Monthly uploads target"
              type="number"
              min={0}
              mono
              value={monthlyUploadsGoal}
              onChange={(e) => {
                setMonthlyUploadsGoal(e.target.value);
                setSaveSuccess(null);
              }}
              placeholder="e.g. 8"
            />
          </div>
        </Card>

        {/* 5. Links */}
        <Card padding="md" className="space-y-5">
          <div>
            <h2 className="cs-section-title">Links</h2>
            <p className="text-xs text-fg-secondary mt-0.5">
              Auto-detected links from your YouTube description (read only) plus custom manual links.
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-medium text-fg-secondary">
              Auto links ({autoLinks.length})
            </h3>
            {autoLinks.length === 0 ? (
              <p className="text-xs text-fg-muted">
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
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-[var(--cs-radius-button)] border border-line bg-surface-secondary/70 text-fg hover:border-line-strong hover:text-info-text transition-colors"
                  >
                    <span className="font-medium">{LINK_PLATFORM_LABELS[lnk.type] || lnk.type}</span>
                    <ExternalLink className="w-3 h-3 text-fg-muted" aria-hidden="true" />
                  </a>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2.5 pt-3 border-t border-line-subtle">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-medium text-fg-secondary">
                Manual links ({manualLinks.length})
              </h3>
              <Button
                variant="outline"
                size="sm"
                onClick={addManualLinkRow}
                leftIcon={<Plus className="w-3 h-3" aria-hidden="true" />}
              >
                Add link
              </Button>
            </div>

            {manualLinks.length === 0 ? (
              <p className="text-xs text-fg-muted">
                No manual links added yet. Click &ldquo;Add link&rdquo; to add custom social or sponsor links.
              </p>
            ) : (
              <div className="space-y-2">
                {manualLinks.map((lnk, idx) => (
                  <div key={idx} className="flex flex-col sm:flex-row gap-2">
                    <Input
                      type="text"
                      size="sm"
                      aria-label={`Link ${idx + 1} label`}
                      value={lnk.label}
                      onChange={(e) => updateManualLinkRow(idx, { label: e.target.value })}
                      placeholder="Label (e.g. Newsletter)"
                      maxLength={100}
                      wrapperClassName="sm:w-44"
                    />
                    <Input
                      type="text"
                      size="sm"
                      aria-label={`Link ${idx + 1} URL`}
                      value={lnk.url}
                      onChange={(e) => updateManualLinkRow(idx, { url: e.target.value })}
                      placeholder="https://... or mailto:..."
                      maxLength={500}
                      wrapperClassName="flex-1"
                    />
                    <IconButton
                      label={`Remove link ${lnk.label || idx + 1}`}
                      variant="ghost"
                      size="sm"
                      onClick={() => removeManualLinkRow(idx)}
                      className="self-start sm:self-center hover:text-danger-text hover:bg-danger-soft"
                      icon={<Trash2 className="w-4 h-4" aria-hidden="true" />}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        {/* 6. Status & Accent Color */}
        <Card padding="md" className="space-y-4">
          <h2 className="cs-section-title">Status</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              id="channel-status"
              label="Channel status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as ChannelStatus);
                setSaveSuccess(null);
              }}
              options={[
                { value: 'active', label: 'Active' },
                { value: 'paused', label: 'Paused' },
                { value: 'planned', label: 'Planned' },
              ]}
            />
            <div>
              <span className="block text-[13px] font-medium text-fg mb-2">Accent color</span>
              <div className="flex flex-wrap gap-2">
                {CHANNEL_COLOR_PRESETS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => {
                      setColor(hex);
                      setSaveSuccess(null);
                    }}
                    aria-label={`Color ${hex}`}
                    aria-pressed={color === hex}
                    className={cn(
                      'w-7 h-7 rounded-[var(--cs-radius-button)] transition-opacity',
                      color === hex
                        ? 'ring-2 ring-offset-2 ring-fg ring-offset-surface'
                        : 'opacity-80 hover:opacity-100'
                    )}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          </div>
        </Card>

        {/* Save Bar with Clear Success / Error Messages */}
        <div className="space-y-3">
          {saveError && <ErrorBanner message={saveError} />}
          {saveSuccess && <SuccessNotice message={saveSuccess} />}
          <div className="flex justify-end">
            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={saving}
              leftIcon={<Save className="w-4 h-4" aria-hidden="true" />}
            >
              {saving ? 'Saving…' : 'Save settings'}
            </Button>
          </div>
        </div>
      </form>

      {/* 7. Mark older videos as legacy */}
      <Card padding="md" className="space-y-4">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Archive className="w-4 h-4 text-fg-secondary shrink-0" aria-hidden="true" />
            <h2 className="cs-section-title">Mark older videos as legacy</h2>
          </div>
          <p className="text-xs text-fg-secondary leading-relaxed">
            Adds the <span className="font-mono">legacy</span> tag to every published video of this channel with a publish date before the cut-off date. Only each video&apos;s tags and updatedAt fields are updated.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <Input
            id="legacy-cutoff-date"
            label="Cut-off date"
            type="date"
            size="sm"
            mono
            value={legacyCutoffDate}
            disabled={legacyBusy}
            wrapperClassName="w-44"
            onChange={(e) => {
              setLegacyCutoffDate(e.target.value);
              setLegacyError(null);
              setLegacySuccess(null);
            }}
          />

          <Button
            variant="secondary"
            size="sm"
            loading={legacyBusy}
            disabled={legacyBusy || !legacyCutoffDate || legacyMatches.toTag.length === 0}
            onClick={() => void handleApplyLegacyTag()}
          >
            Mark {legacyMatches.toTag.length} video{legacyMatches.toTag.length === 1 ? '' : 's'} as legacy
          </Button>

          {legacyUndoEntries.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              disabled={legacyBusy}
              onClick={() => void handleUndoLegacyTag()}
              leftIcon={<Undo2 className="w-3.5 h-3.5" aria-hidden="true" />}
            >
              Undo ({legacyUndoEntries.length})
            </Button>
          )}
        </div>

        {legacyCutoffDate && (
          <p className="text-xs text-fg-secondary">
            <span className="font-mono font-semibold tabular-nums text-fg">
              {legacyMatches.toTag.length}
            </span>{' '}
            published video{legacyMatches.toTag.length === 1 ? '' : 's'} before{' '}
            <span className="font-mono text-fg">{legacyCutoffDate}</span> will be tagged as{' '}
            <span className="font-mono text-fg">legacy</span>
            {legacyMatches.alreadyTagged > 0
              ? ` (${legacyMatches.alreadyTagged} already tagged).`
              : '.'}
          </p>
        )}

        {legacyError && <ErrorBanner message={legacyError} />}
        {legacySuccess && <SuccessNotice message={legacySuccess} />}
      </Card>

      {/* 8. Danger Zone */}
      <Card
        padding="md"
        className="border-[var(--cs-error-border)] flex flex-wrap items-center justify-between gap-4"
      >
        <div className="space-y-0.5 max-w-xl">
          <div className="flex items-center gap-2 text-danger-text">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold">Danger zone — Delete channel</h2>
          </div>
          <p className="text-xs text-fg-secondary leading-relaxed">
            Permanently deletes this channel and all related videos, scripts, thumbnails, assets, channel notes, import batches, competitors, competitor videos, snapshots, tasks, and activity logs.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setTypedName('');
            setDeleteError(null);
            setConfirmDeleteOpen(true);
          }}
          className="border-[var(--cs-error-border)] text-danger-text hover:bg-danger-soft hover:border-danger"
        >
          Delete channel
        </Button>
      </Card>

      {/* Type-to-confirm Delete Modal (retains live batch progress status) */}
      <Modal
        open={confirmDeleteOpen}
        title="Delete channel and all related data"
        onClose={() => !deleting && setConfirmDeleteOpen(false)}
        maxWidth="max-w-md"
        footer={
          <>
            <Button
              variant="outline"
              size="md"
              disabled={deleting}
              onClick={() => setConfirmDeleteOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="md"
              loading={deleting}
              disabled={!deleteMatchesName || deleting}
              onClick={() => void handleConfirmDelete()}
            >
              {deleting ? 'Deleting…' : 'Delete permanently'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-fg-secondary leading-relaxed">
            This will permanently delete{' '}
            <strong className="font-semibold text-fg">{channel.name}</strong> and all of its videos, script versions, thumbnails, assets, channel notes, import batches, competitors, competitor videos, snapshots, tasks, and activity logs in batches. This cannot be undone.
          </p>

          <Input
            id="confirm-channel-name"
            label={`Type "${channel.name}" to confirm`}
            type="text"
            mono
            value={typedName}
            onChange={(e) => setTypedName(e.target.value)}
            placeholder={channel.name}
            disabled={deleting}
            autoComplete="off"
          />

          {deleteStatus && (
            <div className="flex items-center gap-2 text-xs font-mono text-fg-secondary">
              <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              <span>{deleteStatus}</span>
            </div>
          )}

          {deleteError && <ErrorBanner message={deleteError} />}
        </div>
      </Modal>
    </div>
  );
}
