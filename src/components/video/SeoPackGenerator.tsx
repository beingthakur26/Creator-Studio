import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileText,
  Sparkles,
} from 'lucide-react';
import { useStudio } from '@/src/contexts/StudioContext';
import { assetRepo, scriptRepo } from '@/src/data/repositories';
import {
  countYouTubeTagsChars,
  generateSeoPack,
  type SeoPackOptions,
} from '@/src/lib/seoPack';
import { cn } from '@/src/lib/utils';
import type { AssetItem, Channel, Video } from '@/src/types/models';

const DEFAULT_OPTIONS: SeoPackOptions = {
  includeSummaryHook: true,
  includeChapters: true,
  includeSources: true,
  includeChannelLinks: true,
  includeCta: true,
  includeHashtags: true,
  includeDisclosure: true,
};

const OPTION_LABELS: { key: keyof SeoPackOptions; label: string }[] = [
  { key: 'includeSummaryHook', label: 'Hook & summary' },
  { key: 'includeChapters', label: 'Chapters' },
  { key: 'includeSources', label: 'Sources' },
  { key: 'includeChannelLinks', label: 'Channel links' },
  { key: 'includeCta', label: 'CTA' },
  { key: 'includeHashtags', label: 'Hashtags' },
  { key: 'includeDisclosure', label: 'Asset credits' },
];

export function SeoPackGenerator({
  video,
  channel,
  currentDescription,
  currentTagsText,
  onApplyDescription,
  onApplyTags,
}: {
  video: Video;
  channel?: Channel;
  currentDescription: string;
  currentTagsText: string;
  onApplyDescription: (next: string) => void;
  onApplyTags: (next: string) => void;
}) {
  const { notify } = useStudio();
  const [expanded, setExpanded] = useState(false);
  const [options, setOptions] = useState<SeoPackOptions>(DEFAULT_OPTIONS);
  const [scriptBody, setScriptBody] = useState('');
  const [linkedAssets, setLinkedAssets] = useState<AssetItem[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!expanded) return;
    let active = true;

    scriptRepo
      .listByVideo(video.id)
      .then((versions) => {
        if (!active) return;
        setScriptBody(versions[0]?.body || '');
      })
      .catch(() => {
        // Optional enrichment
      });

    assetRepo
      .listByVideo(video.id)
      .then((rows) => {
        if (!active) return;
        setLinkedAssets(rows);
      })
      .catch(() => {
        // Optional enrichment
      });

    return () => {
      active = false;
    };
  }, [expanded, video.id]);

  const pack = useMemo(
    () =>
      generateSeoPack({
        video,
        channel,
        scriptBody,
        linkedAssets,
        currentTagsText,
        options,
      }),
    [video, channel, scriptBody, linkedAssets, currentTagsText, options]
  );

  const currentTagsCount = useMemo(() => {
    const parsed = currentTagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    return countYouTubeTagsChars(parsed);
  }, [currentTagsText]);

  async function copyText(text: string, key: string, label: string) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      notify(`Copied ${label}.`, 'success');
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      notify('Could not access clipboard.', 'error');
    }
  }

  function handleAppend() {
    if (!pack.description) return;
    const base = currentDescription.trim();
    const next = base ? `${base}\n\n${pack.description}` : pack.description;
    onApplyDescription(next);
    notify('Appended SEO pack to description.', 'success');
  }

  function handleReplace() {
    if (!pack.description) return;
    onApplyDescription(pack.description);
    if (pack.tagString) {
      onApplyTags(pack.tagString);
    }
    notify('Applied SEO pack to description and tags.', 'success');
  }

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
        aria-expanded={expanded}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {expanded ? (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          )}
          <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Description &amp; SEO Pack Generator
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Build a structured description with chapters, links, credits, hashtags, and YouTube tag count.
            </p>
          </div>
        </div>
        <span
          className={cn(
            'font-mono tabular-nums text-[11px] whitespace-nowrap shrink-0',
            currentTagsCount > 500
              ? 'text-red-600 dark:text-red-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          )}
        >
          Tags {currentTagsCount}/500
        </span>
      </button>

      {expanded && (
        <div className="px-5 pb-5 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-4">
          {/* Section toggles */}
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {OPTION_LABELS.map(({ key, label }) => (
              <label key={key} className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={options[key]}
                  onChange={() =>
                    setOptions((prev) => ({ ...prev, [key]: !prev[key] }))
                  }
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-slate-700 dark:text-slate-300">{label}</span>
              </label>
            ))}
          </div>

          {/* Above the fold preview */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0D11] p-3 space-y-1">
            <p className="text-[10px] font-mono uppercase tracking-wide text-slate-400">
              Above-the-fold preview (first ~155 chars)
            </p>
            <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
              {pack.aboveFoldPreview || 'Add a hook, summary, or chapters to populate the preview.'}
              {pack.description.length > 155 ? '… more' : ''}
            </p>
          </div>

          {/* Generated description preview */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span>Generated description draft</span>
              <span className="font-mono tabular-nums">
                {pack.chaptersFound} chapters · {pack.hashtags.length} hashtags · {pack.description.length}/5000 chars
              </span>
            </div>
            <textarea
              readOnly
              value={pack.description}
              rows={8}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0D11] px-3 py-2 text-xs font-mono leading-relaxed text-slate-800 dark:text-slate-200"
            />
          </div>

          {/* Tag counter & preview */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 bg-slate-50/50 dark:bg-[#0B0D11]">
            <div className="min-w-0 flex-1">
              <span className="text-[10px] font-mono uppercase tracking-wide text-slate-400 block">
                Pack tags ({pack.tags.length})
              </span>
              <p className="text-xs text-slate-700 dark:text-slate-300 truncate">
                {pack.tagString || 'No keywords or tags yet.'}
              </p>
            </div>
            <span
              className={cn(
                'font-mono tabular-nums text-xs font-semibold shrink-0',
                pack.tagChars > 500
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              )}
            >
              {pack.tagChars}/500
            </span>
          </div>

          {/* Action buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleReplace}
              disabled={!pack.description}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Apply to description &amp; tags
            </button>
            <button
              type="button"
              onClick={handleAppend}
              disabled={!pack.description}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              Append to description
            </button>
            <button
              type="button"
              onClick={() => void copyText(pack.description, 'desc', 'description')}
              disabled={!pack.description}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              {copiedKey === 'desc' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              Copy description
            </button>
            <button
              type="button"
              onClick={() => void copyText(pack.tagString, 'tags', 'tags')}
              disabled={!pack.tagString}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              {copiedKey === 'tags' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              Copy tags
            </button>
            <button
              type="button"
              onClick={() =>
                void copyText(
                  `${pack.description}${pack.tagString ? `\n\nTags:\n${pack.tagString}` : ''}`,
                  'full',
                  'full SEO pack'
                )
              }
              disabled={!pack.description}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              {copiedKey === 'full' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              Copy full pack
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
