import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCopy,
  ExternalLink,
  Link2,
  Loader2,
  RefreshCw,
  ShieldOff,
  Trash2,
} from 'lucide-react';
import { ErrorBanner, Modal } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { scriptRepo, sharedLinkRepo } from '@/src/data/repositories';
import { formatDateTime } from '@/src/lib/utils';
import type { Channel, SharedLink, Video } from '@/src/types/models';

type ExpiryOption = '7d' | '30d' | 'never';

function computeExpiryMs(opt: ExpiryOption): number {
  if (opt === 'never') return 0;
  const days = opt === '7d' ? 7 : 30;
  return Date.now() + days * 86_400_000;
}

export function ShareVideoButton({ video, channel }: { video: Video; channel: Channel }) {
  const { notify } = useStudio();
  const [open, setOpen] = useState(false);
  const [links, setLinks] = useState<SharedLink[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [includeScript, setIncludeScript] = useState(true);
  const [includeEditNotes, setIncludeEditNotes] = useState(true);
  const [expiry, setExpiry] = useState<ExpiryOption>('30d');

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError(null);
    sharedLinkRepo
      .listByVideo(video.id)
      .then((rows) => setLinks(rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt))))
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Failed to load share links.')
      )
      .finally(() => setLoading(false));
  }, [open, video.id]);

  async function buildSnapshotPayload(incScript: boolean, incEdit: boolean) {
    let scriptBody = '';
    if (incScript) {
      const versions = await scriptRepo.listByVideo(video.id).catch(() => []);
      scriptBody = (versions[0]?.body || '').slice(0, 80000);
    }
    const specs = video.editSpecs;
    const hasSpecs =
      incEdit &&
      specs &&
      (specs.style || specs.music || specs.bRoll || specs.sfx || specs.pacing);

    return {
      channelName: channel.name.slice(0, 120),
      title: video.title.slice(0, 200),
      stage: video.stage.slice(0, 40),
      hook: (video.hook || '').slice(0, 2000),
      summary: (video.summary || '').slice(0, 2000),
      scriptBody: incScript ? scriptBody : '',
      editNotes: incEdit ? (video.editNotes || '').slice(0, 10000) : '',
      ...(hasSpecs
        ? {
            editSpecs: {
              style: (specs.style || '').slice(0, 500),
              music: (specs.music || '').slice(0, 500),
              bRoll: (specs.bRoll || '').slice(0, 500),
              sfx: (specs.sfx || '').slice(0, 500),
              pacing: (specs.pacing || '').slice(0, 500),
            },
          }
        : {}),
      ...(video.thumbnailUrl ? { thumbnailUrl: video.thumbnailUrl.slice(0, 1000) } : {}),
      ...(video.driveLink ? { driveLink: video.driveLink.slice(0, 500) } : {}),
      ...(video.publishAt ? { publishAt: video.publishAt.slice(0, 64) } : {}),
      includeScript: incScript,
      includeEditNotes: incEdit,
    };
  }

  async function handleCreateLink() {
    setCreating(true);
    setError(null);
    try {
      const snapshot = await buildSnapshotPayload(includeScript, includeEditNotes);
      const created = await sharedLinkRepo.create({
        channelId: channel.id,
        videoId: video.id,
        ...snapshot,
        revoked: false,
        expiresAtMs: computeExpiryMs(expiry),
      });
      setLinks((prev) => [created, ...prev]);
      const fullUrl = `${window.location.origin}/share/${created.id}`;
      await navigator.clipboard.writeText(fullUrl).catch(() => {});
      notify('Editor share link created and copied to clipboard.', 'success');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create share link.');
    } finally {
      setCreating(false);
    }
  }

  async function handleRefreshSnapshot(link: SharedLink) {
    setBusyId(link.id);
    setError(null);
    try {
      const snapshot = await buildSnapshotPayload(link.includeScript, link.includeEditNotes);
      await sharedLinkRepo.update(link.id, snapshot);
      setLinks((prev) =>
        prev.map((item) =>
          item.id === link.id ? { ...item, ...snapshot, updatedAt: new Date().toISOString() } : item
        )
      );
      notify('Updated shared snapshot with latest draft.', 'success');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update share link.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleRevoke(link: SharedLink) {
    setBusyId(link.id);
    setError(null);
    try {
      const nextRevoked = !link.revoked;
      await sharedLinkRepo.update(link.id, { revoked: nextRevoked });
      setLinks((prev) =>
        prev.map((item) => (item.id === link.id ? { ...item, revoked: nextRevoked } : item))
      );
      notify(nextRevoked ? 'Share link revoked.' : 'Share link re-enabled.', 'info');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update link status.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(link: SharedLink) {
    setBusyId(link.id);
    setError(null);
    try {
      await sharedLinkRepo.remove(link.id);
      setLinks((prev) => prev.filter((item) => item.id !== link.id));
      notify('Share link deleted.', 'info');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete link.');
    } finally {
      setBusyId(null);
    }
  }

  function handleCopy(shareId: string) {
    const url = `${window.location.origin}/share/${shareId}`;
    void navigator.clipboard.writeText(url);
    notify('Copied share link.', 'success');
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
      >
        <Link2 className="w-3.5 h-3.5" />
        Share
      </button>

      <Modal
        open={open}
        title="Share read-only brief with editor"
        onClose={() => setOpen(false)}
        maxWidth="max-w-xl"
      >
        <div className="space-y-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Creates an unguessable, read-only link for an editor or thumbnail designer. No login required to view, and private analytics, sponsors, or email addresses are never included.
          </p>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0D11]/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeScript}
                  onChange={(e) => setIncludeScript(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-700"
                />
                Include latest script
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeEditNotes}
                  onChange={(e) => setIncludeEditNotes(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-700"
                />
                Include edit notes &amp; specs
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs">
                <label htmlFor="share-expiry" className="text-slate-600 dark:text-slate-400">
                  Expires in
                </label>
                <select
                  id="share-expiry"
                  value={expiry}
                  onChange={(e) => setExpiry(e.target.value as ExpiryOption)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#13161C] px-2.5 py-1 text-xs"
                >
                  <option value="7d">7 days</option>
                  <option value="30d">30 days</option>
                  <option value="never">Never</option>
                </select>
              </div>
              <button
                type="button"
                disabled={creating}
                onClick={() => void handleCreateLink()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {creating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Link2 className="w-3.5 h-3.5" />
                )}
                {creating ? 'Creating…' : 'Create & copy link'}
              </button>
            </div>
          </div>

          {error && <ErrorBanner message={error} />}

          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Active &amp; past links ({links.length})
            </h4>
            {loading ? (
              <div className="py-6 flex justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
              </div>
            ) : links.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                No share links created for this video yet.
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {links.map((link) => {
                  const expired = link.expiresAtMs > 0 && link.expiresAtMs <= Date.now();
                  const isBusy = busyId === link.id;
                  const shareUrl = `/share/${link.id}`;
                  return (
                    <div
                      key={link.id}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate max-w-[260px]">
                          /share/{link.id.slice(0, 14)}…
                        </span>
                        <span
                          className={
                            link.revoked || expired
                              ? 'px-1.5 py-0.5 rounded bg-red-500/12 text-red-700 dark:text-red-300 text-[10px] font-medium'
                              : 'inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-[10px] font-medium'
                          }
                        >
                          {link.revoked ? 'Revoked' : expired ? 'Expired' : (
                            <>
                              <CheckCircle2 className="w-2.5 h-2.5" /> Active
                            </>
                          )}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {link.includeScript ? 'Script' : 'No script'} ·{' '}
                        {link.includeEditNotes ? 'Edit notes' : 'No edit notes'} ·{' '}
                        {link.expiresAtMs === 0
                          ? 'No expiry'
                          : `Expires ${formatDateTime(new Date(link.expiresAtMs).toISOString())}`}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopy(link.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <ClipboardCopy className="w-3 h-3" /> Copy
                        </button>
                        <a
                          href={shareUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <ExternalLink className="w-3 h-3" /> Open
                        </a>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRefreshSnapshot(link)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                        >
                          <RefreshCw className="w-3 h-3" /> Sync latest
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleRevoke(link)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                        >
                          <ShieldOff className="w-3 h-3" /> {link.revoked ? 'Restore' : 'Revoke'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDelete(link)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" /> Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </Modal>
    </>
  );
}
