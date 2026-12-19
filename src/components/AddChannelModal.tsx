import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useStudio } from '@/src/contexts/StudioContext';
import { buildChannelMetadataPatch, syncChannelFromYouTube } from '@/src/data/youtubeSync';
import { CHANNEL_COLOR_PRESETS, WEEKDAYS } from '@/src/lib/constants';
import { formatCompactNumber, formatSubscriberCount } from '@/src/lib/utils';
import { youtubeService, type ResolvedYouTubeChannel } from '@/src/services/youtubeService';
import type { ChannelStatus } from '@/src/types/models';
import { ChannelAvatar, ErrorBanner, Modal } from './ui/Primitives';

export function AddChannelModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { createChannel, refreshAll, notify } = useStudio();
  const navigate = useNavigate();

  const [lookupInput, setLookupInput] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [resolved, setResolved] = useState<ResolvedYouTubeChannel | null>(null);
  const [importUploads, setImportUploads] = useState(true);

  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [youtubeChannelId, setYoutubeChannelId] = useState('');
  const [channelUrl, setChannelUrl] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [stats, setStats] = useState({ subscribers: 0, totalViews: 0, videoCount: 0 });
  const [niche, setNiche] = useState('');
  const [language, setLanguage] = useState('English');
  const [color, setColor] = useState(CHANNEL_COLOR_PRESETS[0]);
  const [status, setStatus] = useState<ChannelStatus>('active');
  const [uploadsPerWeek, setUploadsPerWeek] = useState(1);
  const [uploadDays, setUploadDays] = useState<string[]>(['Thu']);
  const [description, setDescription] = useState('');
  const [bible, setBible] = useState('');
  const [saving, setSaving] = useState(false);

  function toggleDay(day: string) {
    setUploadDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  }

  function resetForm() {
    setLookupInput('');
    setLookupError(null);
    setResolved(null);
    setImportUploads(true);
    setName('');
    setHandle('');
    setYoutubeChannelId('');
    setChannelUrl('');
    setAvatarUrl('');
    setBannerUrl('');
    setStats({ subscribers: 0, totalViews: 0, videoCount: 0 });
    setNiche('');
    setDescription('');
    setBible('');
  }

  async function handleLookup() {
    if (!lookupInput.trim()) return;
    setLookingUp(true);
    setLookupError(null);
    try {
      const info = await youtubeService.resolveChannelByHandleOrUrl(lookupInput);
      setResolved(info);
      setName(info.title);
      setHandle(info.handle);
      setYoutubeChannelId(info.youtubeChannelId);
      setChannelUrl(info.url);
      setAvatarUrl(info.avatarUrl);
      setBannerUrl(info.bannerUrl || '');
      setDescription(info.description);
      setStats({
        subscribers: info.subscriberCount,
        totalViews: info.totalViews,
        videoCount: info.videoCount,
      });
    } catch (err: unknown) {
      setResolved(null);
      setLookupError(err instanceof Error ? err.message : 'Failed to look up YouTube channel.');
    } finally {
      setLookingUp(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const cleanHandle = handle.trim()
      ? handle.trim().startsWith('@')
        ? handle.trim()
        : `@${handle.trim()}`
      : `@${name.trim().toLowerCase().replace(/[^a-z0-9]/g, '')}`;

    setSaving(true);
    try {
      const metadataPatch = resolved
        ? buildChannelMetadataPatch(resolved, new Date().toISOString(), description.trim())
        : null;

      const ch = await createChannel({
        name: name.trim().slice(0, 100),
        title: (metadataPatch?.title || name.trim()).slice(0, 100),
        handle: cleanHandle.slice(0, 80),
        youtubeChannelId: youtubeChannelId.trim().slice(0, 80),
        url: (channelUrl.trim() || `https://youtube.com/${cleanHandle}`).slice(0, 300),
        niche: (niche.trim() || 'Creator video essays').slice(0, 120),
        language: (language.trim() || 'English').slice(0, 40),
        avatarUrl: avatarUrl.trim().slice(0, 500),
        bannerUrl: bannerUrl.trim().slice(0, 1000),
        description: description.trim().slice(0, 5000),
        country: metadataPatch?.country ?? '',
        channelPublishedAt: metadataPatch?.channelPublishedAt ?? '',
        subscriberCount: metadataPatch?.subscriberCount ?? stats.subscribers,
        hiddenSubscriberCount: metadataPatch?.hiddenSubscriberCount ?? false,
        viewCount: metadataPatch?.viewCount ?? stats.totalViews,
        videoCount: metadataPatch?.videoCount ?? stats.videoCount,
        keywords: metadataPatch?.keywords ?? '',
        uploadsPlaylistId: metadataPatch?.uploadsPlaylistId ?? '',
        autoLinks: metadataPatch?.autoLinks ?? [],
        manualLinks: [],
        bible: bible.trim().slice(0, 15000),
        uploadsPerWeek: Math.max(0, Number(uploadsPerWeek) || 1),
        uploadDays,
        color,
        status,
        lastSyncedAt: metadataPatch?.lastSyncedAt,
        stats,
      });

      if (resolved && importUploads) {
        try {
          const summary = await syncChannelFromYouTube(ch, {
            importUploads: true,
            maxUploads: 50,
            preResolved: resolved,
          });
          await refreshAll();
          notify(
            `Imported ${summary.importedCount} upload${summary.importedCount === 1 ? '' : 's'} for ${ch.name}.`,
            'success'
          );
        } catch (syncErr: unknown) {
          notify(
            syncErr instanceof Error
              ? `Channel created, but upload import failed: ${syncErr.message}`
              : 'Channel created, but upload import failed.',
            'error'
          );
        }
      }

      resetForm();
      onClose();
      navigate(`/channel/${ch.id}`);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to create channel.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} title="Add channel" onClose={onClose} maxWidth="max-w-xl">
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0D11] p-3.5 space-y-2.5">
          <label htmlFor="yt-lookup" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Import from YouTube <span className="font-normal text-slate-400">(@handle, URL, or UC… ID)</span>
          </label>
          <div className="flex gap-2">
            <input
              id="yt-lookup"
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleLookup();
                }
              }}
              placeholder="@mkbhd, youtube.com/@..., or UCBJycsmduvYEL83R_U4JriQ"
              className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#13161C] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="button"
              disabled={lookingUp || !lookupInput.trim()}
              onClick={() => void handleLookup()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5" />
              {lookingUp ? 'Fetching…' : 'Fetch'}
            </button>
          </div>

          {lookupError && <ErrorBanner message={lookupError} />}

          {resolved && (
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-2.5">
                <ChannelAvatar src={resolved.avatarUrl} name={resolved.title} color={color} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{resolved.title}</p>
                  <p className="text-xs text-slate-500 truncate">{resolved.handle}</p>
                </div>
                <div className="text-right font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300 shrink-0">
                  <p>
                    {resolved.hiddenSubscriberCount
                      ? 'Hidden'
                      : `${formatSubscriberCount(resolved.subscriberCount, resolved.hiddenSubscriberCount)} subs`}
                  </p>
                  <p className="text-slate-400">
                    {formatCompactNumber(resolved.totalViews)} views · {resolved.videoCount.toLocaleString()} vids
                  </p>
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={importUploads}
                  onChange={(e) => setImportUploads(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                Import latest 50 uploads as Published videos (with views, likes &amp; comments)
              </label>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="ch-name" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Channel name
            </label>
            <input
              id="ch-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              required
              placeholder="e.g., Circuit & Silicon"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label htmlFor="ch-handle" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Handle
            </label>
            <input
              id="ch-handle"
              type="text"
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              maxLength={80}
              placeholder="@circuitandsilicon"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="ch-niche" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Niche
            </label>
            <input
              id="ch-niche"
              type="text"
              value={niche}
              onChange={(e) => setNiche(e.target.value)}
              maxLength={120}
              placeholder="Hardware teardowns & silicon"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="ch-lang" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Language
              </label>
              <input
                id="ch-lang"
                type="text"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                maxLength={40}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label htmlFor="ch-status" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Status
              </label>
              <select
                id="ch-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as ChannelStatus)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="active">Active</option>
                <option value="planned">Planned</option>
                <option value="paused">Paused</option>
              </select>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Accent color
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              {CHANNEL_COLOR_PRESETS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setColor(hex)}
                  aria-label={`Color ${hex}`}
                  className={`w-7 h-7 rounded-lg transition-transform ${color === hex ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-[#13161C] scale-105' : 'opacity-80 hover:opacity-100'}`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="ch-upw" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Uploads per week
            </label>
            <input
              id="ch-upw"
              type="number"
              min={0}
              max={28}
              value={uploadsPerWeek}
              onChange={(e) => setUploadsPerWeek(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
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
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label htmlFor="ch-desc" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            Description
          </label>
          <textarea
            id="ch-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            maxLength={5000}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
          />
        </div>

        <div>
          <label htmlFor="ch-bible" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            Channel bible <span className="font-normal text-slate-400">(tone, script rules, banned topics, title style)</span>
          </label>
          <textarea
            id="ch-bible"
            value={bible}
            onChange={(e) => setBible(e.target.value)}
            rows={3}
            maxLength={15000}
            placeholder="Passed into every AI prompt for this channel..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !name.trim()}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? 'Creating…' : 'Create channel'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
