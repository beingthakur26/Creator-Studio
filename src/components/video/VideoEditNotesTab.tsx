import { useState, type FormEvent } from 'react';
import { ExternalLink, Save } from 'lucide-react';
import { useStudio } from '@/src/contexts/StudioContext';
import { EMPTY_EDIT_SPECS } from '@/src/lib/constants';
import { isValidSafeUrl } from '@/src/lib/utils';
import type { Video } from '@/src/types/models';

export function VideoEditNotesTab({
  video,
  onUpdated,
}: {
  video: Video;
  onUpdated: (patch: Partial<Video>) => Promise<void>;
}) {
  const { notify } = useStudio();
  const [editNotes, setEditNotes] = useState(video.editNotes || '');
  const [driveLink, setDriveLink] = useState(video.driveLink || '');
  const [specs, setSpecs] = useState({ ...EMPTY_EDIT_SPECS, ...(video.editSpecs || {}) });
  const [saving, setSaving] = useState(false);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (driveLink.trim() && !isValidSafeUrl(driveLink.trim())) {
      notify('Drive link must start with https:// or http://.', 'error');
      return;
    }
    setSaving(true);
    try {
      await onUpdated({
        editNotes: editNotes.trim(),
        driveLink: driveLink.trim(),
        editSpecs: specs,
      });
      notify('Edit notes saved.', 'success');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSave(e)} className="max-w-3xl space-y-5">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            Video file link (Google Drive / Dropbox)
          </label>
          <div className="flex gap-2">
            <input
              type="url"
              value={driveLink}
              onChange={(e) => setDriveLink(e.target.value)}
              placeholder="https://drive.google.com/..."
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
            />
            {isValidSafeUrl(driveLink) && (
              <a
                href={driveLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Open <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Style</label>
            <input
              type="text"
              value={specs.style}
              onChange={(e) => setSpecs((s) => ({ ...s, style: e.target.value }))}
              placeholder="e.g., Documentary calm, clean lower thirds"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Music</label>
            <input
              type="text"
              value={specs.music}
              onChange={(e) => setSpecs((s) => ({ ...s, music: e.target.value }))}
              placeholder="Track names or BPM mood"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">SFX</label>
            <input
              type="text"
              value={specs.sfx}
              onChange={(e) => setSpecs((s) => ({ ...s, sfx: e.target.value }))}
              placeholder="Risers, subtle clicks, room tone"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Pacing notes</label>
            <input
              type="text"
              value={specs.pacing}
              onChange={(e) => setSpecs((s) => ({ ...s, pacing: e.target.value }))}
              placeholder="Cut pattern changes every 12–18s"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">B-roll list</label>
          <textarea
            value={specs.bRoll}
            onChange={(e) => setSpecs((s) => ({ ...s, bRoll: e.target.value }))}
            rows={3}
            placeholder="List key shots, overlays, or archive footage…"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">General edit notes</label>
          <textarea
            value={editNotes}
            onChange={(e) => setEditNotes(e.target.value)}
            rows={5}
            placeholder="Timecode notes, color grade targets, audio mix reminders…"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving…' : 'Save edit notes'}
        </button>
      </div>
    </form>
  );
}
