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
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#0B0D11] text-slate-900 dark:text-slate-100">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#101318]/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img src="/icon.svg" alt="" className="w-6 h-6 rounded-md" />
            <span className="font-display text-sm font-bold tracking-tight">Channel Studio</span>
            <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-medium text-slate-600 dark:text-slate-300">
              Read-only brief
            </span>
          </div>
          <Link
            to="/"
            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
          >
            Open Studio
          </Link>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
        {loading ? (
          <div className="py-24 flex flex-col items-center gap-3 text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin" />
            <p className="text-sm">Loading shared brief…</p>
          </div>
        ) : error || !data ? (
          <div className="max-w-md mx-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-6 text-center space-y-3">
            <ShieldAlert className="w-7 h-7 text-amber-500 mx-auto" />
            <h1 className="font-display text-base font-semibold">Link unavailable</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {error || 'Could not load this brief.'}
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Title & meta */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-6 space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                {data.channelName && <span className="font-semibold text-slate-700 dark:text-slate-200">{data.channelName}</span>}
                {data.stage && (
                  <span className="px-2 py-0.5 rounded bg-blue-500/10 text-blue-700 dark:text-blue-300 font-medium">
                    {data.stage}
                  </span>
                )}
                {data.publishAt && <span>Target: {formatDateShort(data.publishAt)}</span>}
              </div>

              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-balance">
                {data.title}
              </h1>

              {data.thumbnailUrl && isValidSafeUrl(data.thumbnailUrl) && (
                <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 max-w-md aspect-video bg-slate-100 dark:bg-slate-900">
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
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900 hover:opacity-90"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Open production files
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </section>

            {/* Hook & summary */}
            {(data.hook || data.summary) && (
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-6 space-y-4">
                {data.hook && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-sm font-semibold">Opening hook</h2>
                      <button
                        type="button"
                        onClick={() => copyText('hook', data.hook || '')}
                        className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                      >
                        {copiedKey === 'hook' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                        {copiedKey === 'hook' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {data.hook}
                    </p>
                  </div>
                )}
                {data.summary && (
                  <div className="space-y-1.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <h2 className="font-display text-sm font-semibold">Summary</h2>
                    <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {data.summary}
                    </p>
                  </div>
                )}
              </section>
            )}

            {/* Edit notes & specs */}
            {data.includeEditNotes && (data.editNotes || data.editSpecs) && (
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-semibold">Edit notes &amp; specs</h2>
                  {data.editNotes && (
                    <button
                      type="button"
                      onClick={() => copyText('edit', data.editNotes || '')}
                      className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                    >
                      {copiedKey === 'edit' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                      {copiedKey === 'edit' ? 'Copied' : 'Copy notes'}
                    </button>
                  )}
                </div>

                {data.editSpecs && (
                  <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                    {data.editSpecs.style && (
                      <div className="rounded-lg bg-slate-50 dark:bg-[#0B0D11] p-3">
                        <dt className="text-slate-500 mb-0.5">Style</dt>
                        <dd className="font-medium">{data.editSpecs.style}</dd>
                      </div>
                    )}
                    {data.editSpecs.pacing && (
                      <div className="rounded-lg bg-slate-50 dark:bg-[#0B0D11] p-3">
                        <dt className="text-slate-500 mb-0.5">Pacing</dt>
                        <dd className="font-medium">{data.editSpecs.pacing}</dd>
                      </div>
                    )}
                    {data.editSpecs.music && (
                      <div className="rounded-lg bg-slate-50 dark:bg-[#0B0D11] p-3">
                        <dt className="text-slate-500 mb-0.5">Music</dt>
                        <dd className="font-medium">{data.editSpecs.music}</dd>
                      </div>
                    )}
                    {data.editSpecs.bRoll && (
                      <div className="rounded-lg bg-slate-50 dark:bg-[#0B0D11] p-3">
                        <dt className="text-slate-500 mb-0.5">B-Roll</dt>
                        <dd className="font-medium">{data.editSpecs.bRoll}</dd>
                      </div>
                    )}
                    {data.editSpecs.sfx && (
                      <div className="rounded-lg bg-slate-50 dark:bg-[#0B0D11] p-3">
                        <dt className="text-slate-500 mb-0.5">SFX</dt>
                        <dd className="font-medium">{data.editSpecs.sfx}</dd>
                      </div>
                    )}
                  </dl>
                )}

                {data.editNotes && (
                  <div className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {data.editNotes}
                  </div>
                )}
              </section>
            )}

            {/* Script */}
            {data.includeScript && data.scriptBody && (
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-semibold">Script</h2>
                  <button
                    type="button"
                    onClick={() => copyText('script', data.scriptBody || '')}
                    className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  >
                    {copiedKey === 'script' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                    {copiedKey === 'script' ? 'Copied script' : 'Copy script'}
                  </button>
                </div>
                <div className="script-prose text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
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
