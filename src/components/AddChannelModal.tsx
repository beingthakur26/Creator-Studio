import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useStudio } from '@/src/contexts/StudioContext';
import { buildChannelMetadataPatch, syncChannelFromYouTube } from '@/src/data/youtubeSync';
import { CHANNEL_COLOR_PRESETS, WEEKDAYS } from '@/src/lib/constants';
import { cn, formatCompactNumber, formatSubscriberCount } from '@/src/lib/utils';
import { youtubeService, type ResolvedYouTubeChannel } from '@/src/services/youtubeService';
import type { ChannelStatus } from '@/src/types/models';
import {
  Button,
  ChannelAvatar,
  ErrorBanner,
  Input,
  Modal,
  Select,
  Textarea,
} from './ui/Primitives';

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
    <Modal open={open} title="Add Channel" onClose={onClose} maxWidth="max-w-xl">
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="rounded-[var(--cs-radius-button)] border border-line bg-surface-secondary/50 p-3.5 space-y-2.5">
          <p className="text-[13px] font-medium text-fg">
            Import from YouTube{' '}
            <span className="font-normal text-xs text-fg-secondary">
              (@handle, URL, or UC… ID)
            </span>
          </p>
          <div className="flex gap-2">
            <Input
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
              aria-label="YouTube channel handle, URL, or ID"
              placeholder="@mkbhd, youtube.com/@..., or UC..."
              wrapperClassName="flex-1 min-w-0"
            />
            <Button
              variant="secondary"
              size="md"
              loading={lookingUp}
              disabled={!lookupInput.trim()}
              onClick={() => void handleLookup()}
              leftIcon={<Search className="w-3.5 h-3.5" aria-hidden="true" />}
              className="bg-fg text-canvas hover:opacity-90 hover:bg-fg"
            >
              {lookingUp ? 'Fetching…' : 'Fetch'}
            </Button>
          </div>

          {lookupError && <ErrorBanner message={lookupError} />}

          {resolved && (
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center gap-3 rounded-[var(--cs-radius-button)] border border-line bg-surface p-2.5">
                <ChannelAvatar src={resolved.avatarUrl} name={resolved.title} color={color} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-fg truncate">{resolved.title}</p>
                  <p className="font-mono text-[11px] text-fg-secondary truncate">
                    {resolved.handle}
                  </p>
                </div>
                <div className="text-right font-mono tabular-nums text-[11px] text-fg-secondary shrink-0">
                  <p className="text-fg">
                    {resolved.hiddenSubscriberCount
                      ? 'Hidden'
                      : `${formatSubscriberCount(resolved.subscriberCount, resolved.hiddenSubscriberCount)} subs`}
                  </p>
                  <p className="text-fg-muted">
                    {formatCompactNumber(resolved.totalViews)} views ·{' '}
                    {resolved.videoCount.toLocaleString()} vids
                  </p>
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-fg-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={importUploads}
                  onChange={(e) => setImportUploads(e.target.checked)}
                  className="rounded-[4px] border-line accent-[var(--cs-accent)]"
                />
                Import latest 50 uploads as Published videos (with views, likes &amp; comments)
              </label>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            id="ch-name"
            label="Channel name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            required
            placeholder="e.g., Company Equation"
          />
          <Input
            id="ch-handle"
            label="Handle"
            type="text"
            mono
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            maxLength={80}
            placeholder="@companyequation"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            id="ch-niche"
            label="Niche"
            type="text"
            value={niche}
            onChange={(e) => setNiche(e.target.value)}
            maxLength={120}
            placeholder="Business case studies & history"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <Input
              id="ch-lang"
              label="Language"
              type="text"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              maxLength={40}
            />
            <Select
              id="ch-status"
              label="Status"
              value={status}
              onChange={(e) => setStatus(e.target.value as ChannelStatus)}
              options={[
                { value: 'active', label: 'Active' },
                { value: 'planned', label: 'Planned' },
                { value: 'paused', label: 'Paused' },
              ]}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <span className="block text-[13px] font-medium text-fg">Accent color</span>
            <div className="flex items-center gap-2 flex-wrap pt-1">
              {CHANNEL_COLOR_PRESETS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setColor(hex)}
                  aria-label={`Color ${hex}`}
                  className={cn(
                    'w-7 h-7 rounded-[var(--cs-radius-sm)] transition-transform',
                    color === hex
                      ? 'ring-2 ring-offset-2 ring-fg ring-offset-[var(--cs-surface)] scale-105'
                      : 'opacity-80 hover:opacity-100'
                  )}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>
          <Input
            id="ch-upw"
            label="Uploads per week"
            type="number"
            mono
            min={0}
            max={28}
            value={uploadsPerWeek}
            onChange={(e) => setUploadsPerWeek(Number(e.target.value))}
          />
        </div>

        <div className="space-y-1.5">
          <span className="block text-[13px] font-medium text-fg">Upload days</span>
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAYS.map((day) => {
              const active = uploadDays.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleDay(day)}
                  className={cn(
                    'px-3 py-1.5 text-xs font-medium rounded-[var(--cs-radius-sm)] border transition-colors',
                    active
                      ? 'bg-fg text-canvas border-fg'
                      : 'border-line text-fg-secondary hover:bg-surface-hover hover:text-fg'
                  )}
                >
                  {day}
                </button>
              );
            })}
          </div>
        </div>

        <Textarea
          id="ch-desc"
          label="Description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={2}
          maxLength={5000}
        />

        <Textarea
          id="ch-bible"
          label="Channel bible"
          hint="Tone, script rules, banned topics, title style — passed into every AI prompt for this channel."
          value={bible}
          onChange={(e) => setBible(e.target.value)}
          rows={3}
          maxLength={15000}
          placeholder="Passed into every AI prompt for this channel…"
        />

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={saving} disabled={!name.trim()}>
            {saving ? 'Creating…' : 'Create channel'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
