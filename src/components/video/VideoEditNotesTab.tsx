import { useState, type FormEvent } from 'react';
import { ExternalLink, FolderOpen, FolderPlus, HardDrive, Save, X } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Textarea,
} from '@/src/components/ui/Primitives';
import { DrivePickerModal } from '@/src/components/video/DrivePickerModal';
import { useAuth } from '@/src/contexts/AuthContext';
import { useStudio } from '@/src/contexts/StudioContext';
import {
  createVideoProductionFolders,
  GoogleDriveAuthError,
  GoogleDrivePermissionError,
  PRODUCTION_SUBFOLDERS,
} from '@/src/services/googleDriveService';
import { EMPTY_EDIT_SPECS } from '@/src/lib/constants';
import { isValidSafeUrl } from '@/src/lib/utils';
import type { Video } from '@/src/types/models';

export function VideoEditNotesTab({
  video,
  channelName = 'Channel',
  onUpdated,
}: {
  video: Video;
  channelName?: string;
  onUpdated: (patch: Partial<Video>) => Promise<void>;
}) {
  const { notify } = useStudio();
  const { youtubeAccessToken, connectYouTubeAnalytics, clearYouTubeAccessToken } = useAuth();
  const [drivePickerOpen, setDrivePickerOpen] = useState(false);
  const [parentPickerOpen, setParentPickerOpen] = useState(false);
  const [customParent, setCustomParent] = useState<{ id: string; name: string } | null>(null);
  const [creatingFolders, setCreatingFolders] = useState(false);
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

  async function handleCreateFolders() {
    if (creatingFolders) return;
    setCreatingFolders(true);
    try {
      let token = youtubeAccessToken;
      if (!token) {
        token = await connectYouTubeAnalytics();
      }
      if (!token) {
        notify('Connect Google Drive first to create folders.', 'error');
        return;
      }
      const res = await createVideoProductionFolders({
        accessToken: token,
        channelName,
        videoTitle: video.title,
        rootParentId: customParent?.id,
      });
      setDriveLink(res.videoFolderUrl);
      await onUpdated({
        driveLink: res.videoFolderUrl,
        checklist: { ...video.checklist, videoFileLinked: true },
      });
      const summary =
        res.createdCount === 0
          ? `Reused existing folder structure (${PRODUCTION_SUBFOLDERS.join(', ')}).`
          : `Ready: ${res.createdCount} created, ${res.reusedCount} reused (${PRODUCTION_SUBFOLDERS.join(', ')}).`;
      notify(summary, 'success');
    } catch (err: unknown) {
      if (err instanceof GoogleDriveAuthError) {
        clearYouTubeAccessToken();
        notify('Google Drive session expired. Please reconnect and try again.', 'error');
      } else if (err instanceof GoogleDrivePermissionError) {
        notify(err.message, 'error');
      } else {
        notify(err instanceof Error ? err.message : 'Failed to create Drive folders.', 'error');
      }
    } finally {
      setCreatingFolders(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-5">
      <Card padding="md">
        <CardHeader>
          <CardTitle>Editing notes &amp; production specs</CardTitle>
          <CardDescription>
            Link your Google Drive project folder and give editors clear style, audio, and pacing specs.
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-4 space-y-4">
          <div className="space-y-2">
            <div className="flex items-start gap-2">
              <Input
                label="Video file link (Google Drive / Dropbox)"
                type="url"
                value={driveLink}
                onChange={(e) => setDriveLink(e.target.value)}
                placeholder="https://drive.google.com/..."
                wrapperClassName="flex-1"
              />
              {isValidSafeUrl(driveLink) && (
                <a
                  href={driveLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-[25px] inline-flex items-center justify-center gap-1 h-[var(--cs-control-md)] px-3 rounded-[var(--cs-radius-button)] border border-line bg-surface text-xs font-medium text-fg hover:bg-surface-hover shrink-0 transition-colors"
                >
                  Open <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDrivePickerOpen(true)}
                leftIcon={<HardDrive className="w-3.5 h-3.5 text-fg-secondary" />}
              >
                Pick from Google Drive
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setParentPickerOpen(true)}
                leftIcon={<FolderOpen className="w-3.5 h-3.5 text-fg-secondary" />}
              >
                {customParent ? `Parent: ${customParent.name}` : 'Choose parent folder'}
              </Button>
              {customParent && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setCustomParent(null)}
                  leftIcon={<X className="w-3 h-3" />}
                >
                  Reset root
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                loading={creatingFolders}
                onClick={() => void handleCreateFolders()}
                leftIcon={<FolderPlus className="w-3.5 h-3.5 text-warning-text" />}
              >
                {creatingFolders ? 'Creating folders…' : 'Create production folders'}
              </Button>
            </div>
            <p className="text-[11px] text-fg-secondary">
              Creates or reuses{' '}
              <span className="font-mono">
                {customParent ? customParent.name : 'Channel Studio'}/{channelName}/{video.title}
              </span>{' '}
              with subfolders: {PRODUCTION_SUBFOLDERS.join(', ')}.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Style"
              value={specs.style}
              onChange={(e) => setSpecs((s) => ({ ...s, style: e.target.value }))}
              placeholder="e.g., Documentary calm, clean lower thirds"
            />
            <Input
              label="Music"
              value={specs.music}
              onChange={(e) => setSpecs((s) => ({ ...s, music: e.target.value }))}
              placeholder="Track names or BPM mood"
            />
            <Input
              label="SFX"
              value={specs.sfx}
              onChange={(e) => setSpecs((s) => ({ ...s, sfx: e.target.value }))}
              placeholder="Risers, subtle clicks, room tone"
            />
            <Input
              label="Pacing notes"
              value={specs.pacing}
              onChange={(e) => setSpecs((s) => ({ ...s, pacing: e.target.value }))}
              placeholder="Cut pattern changes every 12–18s"
            />
          </div>

          <Textarea
            label="B-roll list"
            value={specs.bRoll}
            onChange={(e) => setSpecs((s) => ({ ...s, bRoll: e.target.value }))}
            rows={3}
            placeholder="List key shots, overlays, or archive footage…"
          />

          <Textarea
            label="General edit notes"
            value={editNotes}
            onChange={(e) => setEditNotes(e.target.value)}
            rows={5}
            placeholder="Timecode notes, color grade targets, audio mix reminders…"
          />

          <div className="flex justify-end">
            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={saving}
              leftIcon={<Save className="w-4 h-4" />}
            >
              {saving ? 'Saving…' : 'Save edit notes'}
            </Button>
          </div>
        </CardContent>
      </Card>

      <DrivePickerModal
        open={drivePickerOpen}
        title="Attach file or folder from Google Drive"
        onClose={() => setDrivePickerOpen(false)}
        onSelect={(file) => {
          setDriveLink(file.webViewLink);
          void onUpdated({
            driveLink: file.webViewLink,
            checklist: { ...video.checklist, videoFileLinked: true },
          });
          notify(`Attached "${file.name}" from Google Drive.`, 'success');
        }}
      />

      <DrivePickerModal
        open={parentPickerOpen}
        title="Choose parent folder for production hierarchy"
        defaultFilter="folders"
        onClose={() => setParentPickerOpen(false)}
        onSelect={(folder) => {
          setCustomParent({ id: folder.id, name: folder.name });
          notify(`Production folders will be created inside "${folder.name}".`, 'info');
        }}
      />
    </form>
  );
}
