import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileText,
  Sparkles,
} from 'lucide-react';
import { Badge, Button, Card, Textarea } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { assetRepo, scriptRepo } from '@/src/data/repositories';
import {
  countYouTubeTagsChars,
  generateSeoPack,
  type SeoPackOptions,
} from '@/src/lib/seoPack';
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
    <Card padding="none" className="overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-surface-hover/50 transition-colors"
        aria-expanded={expanded}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {expanded ? (
            <ChevronDown className="w-4 h-4 text-fg-muted shrink-0" />
          ) : (
            <ChevronRight className="w-4 h-4 text-fg-muted shrink-0" />
          )}
          <FileText className="w-4 h-4 text-fg-secondary shrink-0" />
          <div>
            <h3 className="cs-card-title">Description &amp; SEO Pack Generator</h3>
            <p className="text-[11px] text-fg-secondary">
              Build a structured description with chapters, links, credits, hashtags, and YouTube tag count.
            </p>
          </div>
        </div>
        <Badge variant={currentTagsCount > 500 ? 'error' : 'default'} size="sm" mono>
          Tags {currentTagsCount}/500
        </Badge>
      </button>

      {expanded && (
        <div className="px-5 pb-5 pt-4 border-t border-line-subtle space-y-4">
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {OPTION_LABELS.map(({ key, label }) => (
              <label key={key} className="inline-flex items-center gap-1.5 text-xs cursor-pointer text-fg">
                <input
                  type="checkbox"
                  checked={options[key]}
                  onChange={() =>
                    setOptions((prev) => ({ ...prev, [key]: !prev[key] }))
                  }
                  className="rounded border-line accent-[var(--cs-accent)]"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>

          <div className="rounded-[var(--cs-radius-card)] border border-line bg-surface-secondary/50 p-3 space-y-1">
            <p className="cs-label">Above-the-fold preview (first ~155 chars)</p>
            <p className="text-xs text-fg leading-relaxed whitespace-pre-wrap">
              {pack.aboveFoldPreview || 'Add a hook, summary, or chapters to populate the preview.'}
              {pack.description.length > 155 ? '… more' : ''}
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px] text-fg-secondary">
              <span>Generated description draft</span>
              <span className="font-mono tabular-nums">
                {pack.chaptersFound} chapters · {pack.hashtags.length} hashtags · {pack.description.length}/5000 chars
              </span>
            </div>
            <Textarea readOnly mono value={pack.description} rows={8} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--cs-radius-card)] border border-line px-3.5 py-2.5 bg-surface-secondary/50">
            <div className="min-w-0 flex-1">
              <span className="cs-label block">Pack tags ({pack.tags.length})</span>
              <p className="text-xs text-fg truncate">
                {pack.tagString || 'No keywords or tags yet.'}
              </p>
            </div>
            <Badge variant={pack.tagChars > 500 ? 'error' : 'success'} size="sm" mono>
              {pack.tagChars}/500
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={handleReplace}
              disabled={!pack.description}
              leftIcon={<Sparkles className="w-3.5 h-3.5" />}
            >
              Apply to description &amp; tags
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleAppend}
              disabled={!pack.description}
            >
              Append to description
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void copyText(pack.description, 'desc', 'description')}
              disabled={!pack.description}
              leftIcon={copiedKey === 'desc' ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
            >
              Copy description
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void copyText(pack.tagString, 'tags', 'tags')}
              disabled={!pack.tagString}
              leftIcon={copiedKey === 'tags' ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
            >
              Copy tags
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                void copyText(
                  `${pack.description}${pack.tagString ? `\n\nTags:\n${pack.tagString}` : ''}`,
                  'full',
                  'full SEO pack'
                )
              }
              disabled={!pack.description}
              leftIcon={copiedKey === 'full' ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
            >
              Copy full pack
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
