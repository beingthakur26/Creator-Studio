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
import {
  Badge,
  Button,
  ErrorBanner,
  Modal,
  Select,
} from '@/src/components/ui/Primitives';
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
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        leftIcon={<Link2 className="w-3.5 h-3.5" />}
      >
        Share
      </Button>

      <Modal
        open={open}
        title="Share read-only brief with editor"
        onClose={() => setOpen(false)}
        maxWidth="max-w-xl"
      >
        <div className="space-y-5">
          <p className="text-xs text-fg-secondary leading-relaxed">
            Creates an unguessable, read-only link for an editor or thumbnail designer. No login required to view, and private analytics, sponsors, or email addresses are never included.
          </p>

          <div className="rounded-[var(--cs-radius-card)] border border-line bg-surface-secondary/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-4 text-xs text-fg">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeScript}
                  onChange={(e) => setIncludeScript(e.target.checked)}
                  className="rounded border-line accent-[var(--cs-accent)]"
                />
                Include latest script
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeEditNotes}
                  onChange={(e) => setIncludeEditNotes(e.target.checked)}
                  className="rounded border-line accent-[var(--cs-accent)]"
                />
                Include edit notes &amp; specs
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs">
                <label htmlFor="share-expiry" className="text-fg-secondary whitespace-nowrap">
                  Expires in
                </label>
                <Select
                  id="share-expiry"
                  size="sm"
                  value={expiry}
                  onChange={(e) => setExpiry(e.target.value as ExpiryOption)}
                  className="w-32"
                  options={[
                    { value: '7d', label: '7 days' },
                    { value: '30d', label: '30 days' },
                    { value: 'never', label: 'Never' },
                  ]}
                />
              </div>
              <Button
                variant="primary"
                size="sm"
                loading={creating}
                onClick={() => void handleCreateLink()}
                leftIcon={<Link2 className="w-3.5 h-3.5" />}
              >
                {creating ? 'Creating…' : 'Create & copy link'}
              </Button>
            </div>
          </div>

          {error && <ErrorBanner message={error} />}

          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-fg">
              Active &amp; past links ({links.length})
            </h4>
            {loading ? (
              <div className="py-6 flex justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-fg-muted" />
              </div>
            ) : links.length === 0 ? (
              <p className="text-xs text-fg-secondary py-3">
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
                      className="rounded-[var(--cs-radius-card)] border border-line bg-surface p-3 space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-fg-secondary truncate max-w-[260px]">
                          /share/{link.id.slice(0, 14)}…
                        </span>
                        {link.revoked ? (
                          <Badge variant="error" size="sm">Revoked</Badge>
                        ) : expired ? (
                          <Badge variant="error" size="sm">Expired</Badge>
                        ) : (
                          <Badge
                            variant="success"
                            size="sm"
                            icon={<CheckCircle2 className="w-3 h-3" />}
                          >
                            Active
                          </Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-fg-secondary font-mono">
                        {link.includeScript ? 'Script' : 'No script'} ·{' '}
                        {link.includeEditNotes ? 'Edit notes' : 'No edit notes'} ·{' '}
                        {link.expiresAtMs === 0
                          ? 'No expiry'
                          : `Expires ${formatDateTime(new Date(link.expiresAtMs).toISOString())}`}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleCopy(link.id)}
                          leftIcon={<ClipboardCopy className="w-3 h-3" />}
                        >
                          Copy
                        </Button>
                        <a
                          href={shareUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1.5 h-[var(--cs-control-sm)] px-3 text-[13px] font-medium rounded-[var(--cs-radius-button)] border border-line bg-surface text-fg hover:bg-surface-elevated hover:border-line-strong transition-colors whitespace-nowrap"
                        >
                          <ExternalLink className="w-3 h-3" /> Open
                        </a>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void handleRefreshSnapshot(link)}
                          leftIcon={<RefreshCw className="w-3 h-3" />}
                        >
                          Sync latest
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void handleToggleRevoke(link)}
                          leftIcon={<ShieldOff className="w-3 h-3" />}
                        >
                          {link.revoked ? 'Restore' : 'Revoke'}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void handleDelete(link)}
                          leftIcon={<Trash2 className="w-3 h-3" />}
                          className="text-danger-text hover:bg-danger-soft hover:text-danger-text"
                        >
                          Delete
                        </Button>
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
