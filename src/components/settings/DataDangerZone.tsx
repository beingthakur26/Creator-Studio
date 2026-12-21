import { useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { Button, Card, Input, Modal } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import {
  deleteAllUserData,
  deleteDemoData,
  isDemoDocument,
  type CleanupProgress,
} from '@/src/data/dataCleanup';

type DialogMode = 'demo' | 'all' | null;

const COLLECTION_LABELS: Record<CleanupProgress['collection'], string> = {
  sharedLinks: 'shared links',
  activityLogs: 'activity logs',
  scriptVersions: 'script versions',
  thumbnails: 'thumbnails',
  videoReviews: 'video reviews',
  competitorVideos: 'competitor videos',
  channelSnapshots: 'channel snapshots',
  tasks: 'tasks',
  assets: 'assets',
  channelNotes: 'channel notes',
  importBatches: 'import batches',
  competitors: 'competitors',
  videos: 'videos',
  channels: 'channels',
};

export function DataDangerZone() {
  const {
    channels,
    videos,
    tasks,
    snapshots,
    competitors,
    competitorVideos,
    queuedCount,
    refreshAll,
    notify,
  } = useStudio();

  const [dialog, setDialog] = useState<DialogMode>(null);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);

  const loadedDemoCounts = useMemo(() => {
    const ch = channels.filter((d) => isDemoDocument(d.id, d)).length;
    const vid = videos.filter((d) => isDemoDocument(d.id, d)).length;
    const cmp = competitors.filter((d) => isDemoDocument(d.id, d)).length;
    const cmpVid = competitorVideos.filter((d) => isDemoDocument(d.id, d)).length;
    const snp = snapshots.filter((d) => isDemoDocument(d.id, d)).length;
    const tsk = tasks.filter((d) => isDemoDocument(d.id, d)).length;
    return { ch, vid, cmp, total: ch + vid + cmp + cmpVid + snp + tsk };
  }, [channels, videos, competitors, competitorVideos, snapshots, tasks]);

  const totalLoadedRecords =
    channels.length +
    videos.length +
    competitors.length +
    competitorVideos.length +
    snapshots.length +
    tasks.length;

  function openDialog(mode: Exclude<DialogMode, null>) {
    setConfirmText('');
    setInlineError(null);
    setProgressText(null);
    setDialog(mode);
  }

  function closeDialog() {
    if (deleting) return;
    setDialog(null);
    setConfirmText('');
    setInlineError(null);
    setProgressText(null);
  }

  async function handleConfirmDemoDelete() {
    setDeleting(true);
    setInlineError(null);
    setProgressText('Scanning collections for demo records…');
    try {
      const result = await deleteDemoData(({ collection, deletedSoFar }) => {
        setProgressText(`Removing ${COLLECTION_LABELS[collection]} (${deletedSoFar} deleted)…`);
      });
      await refreshAll();
      setDialog(null);
      if (result.totalDeleted === 0) {
        notify('No demo records found to delete.', 'info');
      } else {
        notify(
          `Deleted ${result.totalDeleted} demo record${result.totalDeleted === 1 ? '' : 's'}.`,
          'success'
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete demo data.';
      setInlineError(msg);
      notify(msg, 'error');
    } finally {
      setDeleting(false);
      setProgressText(null);
    }
  }

  async function handleConfirmDeleteAll(e: FormEvent) {
    e.preventDefault();
    if (confirmText !== 'DELETE' || deleting) return;
    setDeleting(true);
    setInlineError(null);
    setProgressText('Deleting records across all collections…');
    try {
      const result = await deleteAllUserData(({ collection, deletedSoFar }) => {
        setProgressText(`Deleting ${COLLECTION_LABELS[collection]} (${deletedSoFar} removed)…`);
      });
      await refreshAll();
      setDialog(null);
      setConfirmText('');
      if (result.totalDeleted === 0) {
        notify('No records found — your account is already empty.', 'info');
      } else {
        notify(
          `Permanently deleted ${result.totalDeleted} document${result.totalDeleted === 1 ? '' : 's'} across all collections.`,
          'success'
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete all data.';
      setInlineError(msg);
      notify(msg, 'error');
    } finally {
      setDeleting(false);
      setProgressText(null);
    }
  }

  return (
    <>
      <Card padding="md" className="border-[var(--cs-error-border)] space-y-4">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-danger-text shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="cs-card-title text-danger-text">Danger zone</h2>
            <p className="mt-1 text-xs text-fg-secondary leading-relaxed">
              Permanently remove seeded demo records or wipe every document you own across all 14 collections.
            </p>
          </div>
        </div>

        <div className="divide-y divide-line-subtle rounded-[var(--cs-radius-button)] border border-line">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <p className="text-sm font-medium text-fg">Delete demo data only</p>
              <p className="mt-0.5 text-xs text-fg-secondary">
                {loadedDemoCounts.total > 0
                  ? `Detected ${loadedDemoCounts.ch} demo channel${loadedDemoCounts.ch === 1 ? '' : 's'}, ${loadedDemoCounts.vid} video${loadedDemoCounts.vid === 1 ? '' : 's'}, and ${loadedDemoCounts.cmp} competitor${loadedDemoCounts.cmp === 1 ? '' : 's'} (plus linked scripts, assets, and snapshots).`
                  : 'Scans all collections for documents marked as demo (isDemo: true or demo_ IDs). Your own data is kept.'}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={deleting}
              onClick={() => openDialog('demo')}
              className="border-[var(--cs-error-border)] text-danger-text hover:bg-danger-soft"
              leftIcon={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
            >
              Delete demo data only
            </Button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <p className="text-sm font-medium text-fg">Delete all my data</p>
              <p className="mt-0.5 text-xs text-fg-secondary">
                Deletes every document you own across all 14 collections
                {queuedCount > 0
                  ? ` and ${queuedCount} offline queued idea${queuedCount === 1 ? '' : 's'}`
                  : ''}
                .
                {totalLoadedRecords === 0
                  ? ' Export a backup first if needed.'
                  : ' This cannot be undone.'}
              </p>
            </div>
            <Button
              variant="destructive"
              size="sm"
              disabled={deleting}
              onClick={() => openDialog('all')}
              leftIcon={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
            >
              Delete all my data
            </Button>
          </div>
        </div>
      </Card>

      <Modal
        open={dialog === 'demo'}
        title="Delete demo data only"
        onClose={closeDialog}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-fg-secondary leading-relaxed">
            This will remove all seeded demo records (tagged{' '}
            <span className="font-mono text-xs text-fg">isDemo: true</span> or using a{' '}
            <span className="font-mono text-xs text-fg">demo_</span> ID) across all collections. Any
            channels, videos, scripts, thumbnails, or notes you created yourself will not be
            touched.
          </p>
          {progressText && (
            <p className="text-xs font-mono text-fg-secondary">{progressText}</p>
          )}
          {inlineError && (
            <p role="alert" className="text-xs text-danger-text">
              {inlineError}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" size="sm" disabled={deleting} onClick={closeDialog}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              loading={deleting}
              onClick={() => void handleConfirmDemoDelete()}
            >
              {deleting ? 'Deleting…' : 'Delete demo data'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={dialog === 'all'}
        title="Delete all my data"
        onClose={closeDialog}
        maxWidth="max-w-md"
      >
        <form onSubmit={(e) => void handleConfirmDeleteAll(e)} className="space-y-4">
          <p className="text-sm text-fg-secondary leading-relaxed">
            This permanently deletes{' '}
            <strong className="font-semibold text-fg">every document you own</strong> across
            channels, videos, scripts, thumbnails, video reviews, assets, channel notes, import
            batches, competitors, competitor videos, snapshots, tasks, activity logs, and shared
            links, along with any offline queued ideas. Consider exporting a JSON backup first.
          </p>

          <Input
            id="delete-all-confirm"
            label='Type "DELETE" to confirm'
            type="text"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            mono
            disabled={deleting}
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="DELETE"
          />

          {progressText && (
            <p className="text-xs font-mono text-fg-secondary">{progressText}</p>
          )}
          {inlineError && (
            <p role="alert" className="text-xs text-danger-text">
              {inlineError}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" size="sm" disabled={deleting} onClick={closeDialog}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="destructive"
              size="sm"
              loading={deleting}
              disabled={confirmText !== 'DELETE' || deleting}
            >
              {deleting ? 'Deleting…' : 'Permanently delete all'}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
