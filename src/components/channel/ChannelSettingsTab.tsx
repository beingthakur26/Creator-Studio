import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStudio } from '@/src/contexts/StudioContext';
import { CHANNEL_COLOR_PRESETS, WEEKDAYS } from '@/src/lib/constants';
import type { Channel, ChannelStatus } from '@/src/types/models';
import { Modal } from '@/src/components/ui/Primitives';

export function ChannelSettingsTab({ channel }: { channel: Channel }) {
  const { updateChannel, deleteChannel, notify } = useStudio();
  const navigate = useNavigate();

  const [name, setName] = useState(channel.name);
  const [handle, setHandle] = useState(channel.handle);
  const [niche, setNiche] = useState(channel.niche);
  const [language, setLanguage] = useState(channel.language);
  const [description, setDescription] = useState(channel.description || '');
  const [bible, setBible] = useState(channel.bible || '');
  const [color, setColor] = useState(channel.color);
  const [status, setStatus] = useState<ChannelStatus>(channel.status);
  const [uploadsPerWeek, setUploadsPerWeek] = useState(channel.uploadsPerWeek);
  const [uploadDays, setUploadDays] = useState<string[]>(channel.uploadDays || []);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  function toggleDay(day: string) {
    setUploadDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await updateChannel(channel.id, {
        name: name.trim(),
        handle: handle.trim(),
        niche: niche.trim(),
        language: language.trim(),
        description: description.trim(),
        bible: bible.trim(),
        color,
        status,
        uploadsPerWeek: Number(uploadsPerWeek) || 0,
        uploadDays,
      });
      notify('Channel settings saved.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Save failed.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    try {
      await deleteChannel(channel.id);
      navigate('/');
    } catch {
      notify('Failed to delete channel.', 'error');
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <form
        onSubmit={(e) => void handleSave(e)}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Handle</label>
            <input
              type="text"
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              required
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Niche</label>
            <input
              type="text"
              value={niche}
              onChange={(e) => setNiche(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Language</label>
            <input
              type="text"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as ChannelStatus)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
            >
              <option value="active">Active</option>
              <option value="planned">Planned</option>
              <option value="paused">Paused</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Uploads per week</label>
            <input
              type="number"
              min={0}
              max={28}
              value={uploadsPerWeek}
              onChange={(e) => setUploadsPerWeek(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Accent color</span>
          <div className="flex flex-wrap gap-2">
            {CHANNEL_COLOR_PRESETS.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => setColor(hex)}
                aria-label={`Color ${hex}`}
                className={`w-7 h-7 rounded-lg ${color === hex ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-[#13161C]' : 'opacity-80 hover:opacity-100'}`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Upload days</span>
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAYS.map((day) => {
              const active = uploadDays.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleDay(day)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border ${active ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900' : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'}`}
                >
                  {day}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Description</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm resize-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Channel bible</label>
          <textarea
            value={bible}
            onChange={(e) => setBible(e.target.value)}
            rows={5}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save changes'}
        </button>
      </form>

      <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#13161C] p-5 flex items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-sm font-semibold text-red-600 dark:text-red-400">Delete channel</h3>
          <p className="text-xs text-slate-500 mt-0.5">Removes this channel from your studio list.</p>
        </div>
        <button
          type="button"
          onClick={() => setConfirmDelete(true)}
          className="px-3.5 py-2 text-xs font-medium rounded-lg border border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
        >
          Delete channel
        </button>
      </div>

      <Modal open={confirmDelete} title="Confirm channel deletion" onClose={() => setConfirmDelete(false)} maxWidth="max-w-sm">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Are you sure you want to delete <strong>{channel.name}</strong>? This action cannot be undone.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={() => setConfirmDelete(false)} className="px-4 py-2 text-sm rounded-lg text-slate-600 dark:text-slate-300">
            Cancel
          </button>
          <button type="button" onClick={() => void handleDelete()} className="px-4 py-2 text-sm font-medium rounded-lg bg-red-600 text-white hover:bg-red-700">
            Delete
          </button>
        </div>
      </Modal>
    </div>
  );
}
