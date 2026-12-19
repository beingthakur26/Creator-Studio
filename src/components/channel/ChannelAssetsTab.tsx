import { useEffect, useState, type FormEvent } from 'react';
import { ExternalLink, Plus, Trash2 } from 'lucide-react';
import { EmptyState, LoadingRows, Modal } from '@/src/components/ui/Primitives';
import { assetRepo } from '@/src/data/repositories';
import { useStudio } from '@/src/contexts/StudioContext';
import { ASSET_TYPES } from '@/src/lib/constants';
import { isValidSafeUrl } from '@/src/lib/utils';
import type { AssetItem, AssetType } from '@/src/types/models';

export function ChannelAssetsTab({ channelId }: { channelId: string }) {
  const { notify } = useStudio();
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>('all');
  const [addOpen, setAddOpen] = useState(false);

  const [name, setName] = useState('');
  const [type, setType] = useState<AssetType>('music');
  const [link, setLink] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    setLoading(true);
    assetRepo
      .listByChannel(channelId)
      .then(setAssets)
      .catch(() => notify('Failed to load assets.', 'error'))
      .finally(() => setLoading(false));
  }, [channelId, notify]);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !link.trim()) return;
    if (!isValidSafeUrl(link.trim())) {
      notify('Please enter a valid https:// or http:// link.', 'error');
      return;
    }
    try {
      const created = await assetRepo.create({
        channelId,
        name: name.trim(),
        type,
        link: link.trim(),
        notes: notes.trim(),
      });
      setAssets((prev) => [created, ...prev]);
      setName('');
      setLink('');
      setNotes('');
      setAddOpen(false);
      notify('Asset added.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Could not add asset.', 'error');
    }
  }

  async function handleDelete(id: string) {
    try {
      await assetRepo.remove(id);
      setAssets((prev) => prev.filter((a) => a.id !== id));
    } catch {
      notify('Could not delete asset.', 'error');
    }
  }

  const visible = filter === 'all' ? assets : assets.filter((a) => a.type === filter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/70">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-3 py-1 text-xs font-medium rounded-md ${filter === 'all' ? 'bg-white dark:bg-[#13161C] shadow-sm text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}
          >
            All
          </button>
          {ASSET_TYPES.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => setFilter(t.value)}
              className={`px-3 py-1 text-xs font-medium rounded-md ${filter === t.value ? 'bg-white dark:bg-[#13161C] shadow-sm text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700"
        >
          <Plus className="w-3.5 h-3.5" />
          Add asset
        </button>
      </div>

      {loading ? (
        <LoadingRows count={3} />
      ) : visible.length === 0 ? (
        <EmptyState
          title="No assets yet"
          description="Save links to music stems, fonts, logos, and editing templates for this channel."
          actionLabel="Add asset"
          onAction={() => setAddOpen(true)}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] divide-y divide-slate-100 dark:divide-slate-800/80">
          {visible.map((a) => (
            <div key={a.id} className="flex items-center justify-between gap-4 px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                  {a.name}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {a.type}{a.notes ? ` · ${a.notes}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {isValidSafeUrl(a.link) && (
                  <a
                    href={a.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Open <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => void handleDelete(a.id)}
                  aria-label={`Delete ${a.name}`}
                  className="p-1.5 rounded text-slate-400 hover:text-red-600"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={addOpen} title="Add channel asset" onClose={() => setAddOpen(false)} maxWidth="max-w-md">
        <form onSubmit={(e) => void handleAdd(e)} className="space-y-4">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Asset name"
            required
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
          />
          <select
            value={type}
            onChange={(e) => setType(e.target.value as AssetType)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
          >
            {ASSET_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
          <input
            type="url"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://..."
            required
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
          />
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder="Usage notes (optional)"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm resize-none"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAddOpen(false)} className="px-4 py-2 text-sm rounded-lg text-slate-600 dark:text-slate-300">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700">
              Save asset
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
