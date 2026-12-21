import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Check,
  ClipboardCopy,
  ExternalLink,
  FolderOpen,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import { sharedLinkRepo } from '@/src/data/repositories';
import { formatDateShort, isValidSafeUrl } from '@/src/lib/utils';
import type { SharedLink } from '@/src/types/models';

export function ShareViewPage() {
  const { shareId } = useParams<{ shareId: string }>();
  const [data, setData] = useState<SharedLink | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!shareId || shareId.length < 20) {
      setError('Invalid share link.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    sharedLinkRepo
      .getPublic(shareId)
      .then((doc) => {
        if (!doc) {
          setError('This share link was not found, has been revoked, or has expired.');
          return;
        }
        if (doc.revoked || (doc.expiresAtMs > 0 && doc.expiresAtMs <= Date.now())) {
          setError('This share link is no longer active.');
          return;
        }
        setData(doc);
      })
      .catch(() => {
        setError('This share link is unavailable, revoked, or has expired.');
      })
      .finally(() => setLoading(false));
  }, [shareId]);

  function copyText(key: string, text: string) {
    void navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
  }

  return (
    <div className="min-h-screen bg-canvas text-fg">
      <header className="border-b border-line bg-surface/95 backdrop-blur sticky top-0 z-[var(--cs-z-header)]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-[var(--cs-topbar-height)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img src="/icon.svg" alt="" className="w-6 h-6 rounded-[6px] border border-line-subtle" />
            <span className="font-display text-sm font-semibold tracking-tight text-fg">Channel Studio</span>
            <span className="px-2 py-0.5 rounded-[var(--cs-radius-sm)] border border-line bg-surface-secondary text-[11px] font-medium text-fg-secondary">
              Read-only brief
            </span>
          </div>
          <Link
            to="/"
            className="text-xs font-medium text-accent hover:text-accent-hover transition-colors whitespace-nowrap"
          >
            Open Studio
          </Link>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
        {loading ? (
          <div className="py-24 flex flex-col items-center gap-3 text-fg-secondary">
            <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" />
            <p className="text-sm">Loading shared brief…</p>
          </div>
        ) : error || !data ? (
          <div
            role="alert"
            className="max-w-md mx-auto rounded-[var(--cs-radius-card)] border border-line bg-surface p-6 text-center space-y-3"
          >
            <ShieldAlert className="w-7 h-7 text-warning-text mx-auto" aria-hidden="true" />
            <h1 className="font-display text-base font-semibold text-fg">Link unavailable</h1>
            <p className="text-xs text-fg-secondary leading-relaxed">
              {error || 'Could not load this brief.'}
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Title & meta */}
            <section className="rounded-[var(--cs-radius-card)] border border-line bg-surface p-6 space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-fg-secondary">
                {data.channelName && <span className="font-semibold text-fg">{data.channelName}</span>}
                {data.stage && (
                  <span className="px-2 py-0.5 rounded-[var(--cs-radius-sm)] border border-line bg-surface-secondary text-fg font-medium">
                    {data.stage}
                  </span>
                )}
                {data.publishAt && <span className="font-mono text-[11px]">Target: {formatDateShort(data.publishAt)}</span>}
              </div>

              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-fg text-balance">
                {data.title}
              </h1>

              {data.thumbnailUrl && isValidSafeUrl(data.thumbnailUrl) && (
                <div className="rounded-[var(--cs-radius-button)] overflow-hidden border border-line max-w-md aspect-video bg-surface-secondary">
                  <img
                    src={data.thumbnailUrl}
                    alt={data.title}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              {data.driveLink && isValidSafeUrl(data.driveLink) && (
                <a
                  href={data.driveLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 h-[var(--cs-control-md)] px-4 text-xs font-medium rounded-[var(--cs-radius-button)] bg-accent text-accent-fg hover:bg-accent-hover transition-colors"
                >
                  <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  Open production files
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              )}
            </section>

            {/* Hook & summary */}
            {(data.hook || data.summary) && (
              <section className="rounded-[var(--cs-radius-card)] border border-line bg-surface p-6 space-y-4">
                {data.hook && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-sm font-semibold text-fg">Opening hook</h2>
                      <button
                        type="button"
                        onClick={() => copyText('hook', data.hook || '')}
                        className="inline-flex items-center gap-1 text-xs text-fg-secondary hover:text-fg transition-colors"
                      >
                        {copiedKey === 'hook' ? (
                          <Check className="w-3.5 h-3.5 text-success-text" aria-hidden="true" />
                        ) : (
                          <ClipboardCopy className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        {copiedKey === 'hook' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <p className="text-sm text-fg-secondary whitespace-pre-wrap leading-relaxed">
                      {data.hook}
                    </p>
                  </div>
                )}
                {data.summary && (
                  <div className="space-y-1.5 pt-3 border-t border-line-subtle">
                    <h2 className="font-display text-sm font-semibold text-fg">Summary</h2>
                    <p className="text-sm text-fg-secondary whitespace-pre-wrap leading-relaxed">
                      {data.summary}
                    </p>
                  </div>
                )}
              </section>
            )}

            {/* Edit notes & specs */}
            {data.includeEditNotes && (data.editNotes || data.editSpecs) && (
              <section className="rounded-[var(--cs-radius-card)] border border-line bg-surface p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-semibold text-fg">Edit notes &amp; specs</h2>
                  {data.editNotes && (
                    <button
                      type="button"
                      onClick={() => copyText('edit', data.editNotes || '')}
                      className="inline-flex items-center gap-1 text-xs text-fg-secondary hover:text-fg transition-colors"
                    >
                      {copiedKey === 'edit' ? (
                        <Check className="w-3.5 h-3.5 text-success-text" aria-hidden="true" />
                      ) : (
                        <ClipboardCopy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      {copiedKey === 'edit' ? 'Copied' : 'Copy notes'}
                    </button>
                  )}
                </div>

                {data.editSpecs && (
                  <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                    {data.editSpecs.style && (
                      <div className="rounded-[var(--cs-radius-button)] border border-line-subtle bg-surface-secondary p-3">
                        <dt className="text-fg-muted mb-0.5">Style</dt>
                        <dd className="font-medium text-fg">{data.editSpecs.style}</dd>
                      </div>
                    )}
                    {data.editSpecs.pacing && (
                      <div className="rounded-[var(--cs-radius-button)] border border-line-subtle bg-surface-secondary p-3">
                        <dt className="text-fg-muted mb-0.5">Pacing</dt>
                        <dd className="font-medium text-fg">{data.editSpecs.pacing}</dd>
                      </div>
                    )}
                    {data.editSpecs.music && (
                      <div className="rounded-[var(--cs-radius-button)] border border-line-subtle bg-surface-secondary p-3">
                        <dt className="text-fg-muted mb-0.5">Music</dt>
                        <dd className="font-medium text-fg">{data.editSpecs.music}</dd>
                      </div>
                    )}
                    {data.editSpecs.bRoll && (
                      <div className="rounded-[var(--cs-radius-button)] border border-line-subtle bg-surface-secondary p-3">
                        <dt className="text-fg-muted mb-0.5">B-Roll</dt>
                        <dd className="font-medium text-fg">{data.editSpecs.bRoll}</dd>
                      </div>
                    )}
                    {data.editSpecs.sfx && (
                      <div className="rounded-[var(--cs-radius-button)] border border-line-subtle bg-surface-secondary p-3">
                        <dt className="text-fg-muted mb-0.5">SFX</dt>
                        <dd className="font-medium text-fg">{data.editSpecs.sfx}</dd>
                      </div>
                    )}
                  </dl>
                )}

                {data.editNotes && (
                  <div className="text-sm text-fg-secondary whitespace-pre-wrap leading-relaxed">
                    {data.editNotes}
                  </div>
                )}
              </section>
            )}

            {/* Script */}
            {data.includeScript && data.scriptBody && (
              <section className="rounded-[var(--cs-radius-card)] border border-line bg-surface p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-semibold text-fg">Script</h2>
                  <button
                    type="button"
                    onClick={() => copyText('script', data.scriptBody || '')}
                    className="inline-flex items-center gap-1 text-xs text-fg-secondary hover:text-fg transition-colors"
                  >
                    {copiedKey === 'script' ? (
                      <Check className="w-3.5 h-3.5 text-success-text" aria-hidden="true" />
                    ) : (
                      <ClipboardCopy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    {copiedKey === 'script' ? 'Copied script' : 'Copy script'}
                  </button>
                </div>
                <div className="script-prose text-sm text-fg leading-relaxed">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{data.scriptBody}</ReactMarkdown>
                </div>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
