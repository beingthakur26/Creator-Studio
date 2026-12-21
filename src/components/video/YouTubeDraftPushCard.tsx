import { useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Link2,
  Send,
  Upload,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  Select,
} from '@/src/components/ui/Primitives';
import { useAuth } from '@/src/contexts/AuthContext';
import { useStudio } from '@/src/contexts/StudioContext';
import { extractYouTubeVideoId } from '@/src/services/youtubeAnalyticsService';
import {
  pushMetadataToYouTubeVideo,
  uploadVideoDraftToYouTube,
  YouTubeStudioAuthError,
  type YouTubeDraftPrivacy,
} from '@/src/services/youtubeStudioService';
import type { Video } from '@/src/types/models';

export function YouTubeDraftPushCard({
  video,
  description,
  tagsText,
  youtubeUrl,
  onUploaded,
}: {
  video: Video;
  description: string;
  tagsText: string;
  youtubeUrl: string;
  onUploaded: (nextUrl: string, nextVideoId: string) => Promise<void>;
}) {
  const { notify } = useStudio();
  const { youtubeAccessToken, connectYouTubeAnalytics, clearYouTubeAccessToken } = useAuth();
  const [expanded, setExpanded] = useState(false);
  const [privacy, setPrivacy] = useState<YouTubeDraftPrivacy>('private');
  const [pushing, setPushing] = useState(false);
  const [confirmingPush, setConfirmingPush] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const ytVideoId = useMemo(
    () => extractYouTubeVideoId({ youtubeVideoId: video.youtubeVideoId, youtubeUrl }),
    [video.youtubeVideoId, youtubeUrl]
  );

  const parsedTags = useMemo(
    () =>
      tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
    [tagsText]
  );

  async function ensureToken(): Promise<string | null> {
    if (youtubeAccessToken) return youtubeAccessToken;
    const token = await connectYouTubeAnalytics();
    return token;
  }

  async function handlePushMetadata() {
    if (!ytVideoId || pushing) return;
    setError(null);
    setStatusMsg(null);
    setPushing(true);
    try {
      const token = await ensureToken();
      if (!token) {
        setError('Connect your YouTube account first.');
        return;
      }
      const res = await pushMetadataToYouTubeVideo({
        accessToken: token,
        youtubeVideoId: ytVideoId,
        title: video.title,
        description,
        tags: parsedTags,
        privacyStatus: privacy,
      });
      setConfirmingPush(false);
      setStatusMsg(`Updated YouTube video (${res.privacyStatus}): ${res.youtubeUrl}`);
      notify('Pushed title, description, and tags to YouTube.', 'success');
    } catch (err: unknown) {
      if (err instanceof YouTubeStudioAuthError) {
        clearYouTubeAccessToken();
        setError('Your YouTube session expired. Please reconnect and try again.');
      } else {
        setError(err instanceof Error ? err.message : 'Failed to push metadata to YouTube.');
      }
    } finally {
      setPushing(false);
    }
  }

  async function handleUploadFile(file?: File) {
    if (!file || uploading) return;
    setError(null);
    setStatusMsg(null);
    setUploading(true);
    setUploadPct(0);
    try {
      const token = await ensureToken();
      if (!token) {
        setError('Connect your YouTube account first.');
        return;
      }
      const res = await uploadVideoDraftToYouTube({
        accessToken: token,
        file,
        title: video.title,
        description,
        tags: parsedTags,
        privacyStatus: privacy,
        onProgress: setUploadPct,
      });
      await onUploaded(res.youtubeUrl, res.youtubeVideoId);
      setStatusMsg(`Uploaded draft as ${privacy}: ${res.youtubeUrl}`);
      notify(`Uploaded draft video as ${privacy}.`, 'success');
    } catch (err: unknown) {
      if (err instanceof YouTubeStudioAuthError) {
        clearYouTubeAccessToken();
        setError('Your YouTube session expired. Please reconnect and try again.');
      } else {
        setError(err instanceof Error ? err.message : 'Failed to upload video draft.');
      }
    } finally {
      setUploading(false);
    }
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
          <Send className="w-4 h-4 text-accent shrink-0" />
          <div>
            <h3 className="cs-card-title">YouTube Studio Draft Push</h3>
            <p className="text-[11px] text-fg-secondary">
              Push title, description &amp; tags to a linked video, or upload a new private/unlisted draft.
            </p>
          </div>
        </div>
        <Badge variant={ytVideoId ? 'success' : 'default'} size="sm" mono>
          {ytVideoId ? 'Linked' : 'Draft upload'}
        </Badge>
      </button>

      {expanded && (
        <div className="px-5 pb-5 pt-4 border-t border-line-subtle space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="yt-draft-privacy" className="text-fg-secondary font-medium whitespace-nowrap">
                Draft visibility
              </label>
              <Select
                id="yt-draft-privacy"
                size="sm"
                value={privacy}
                onChange={(e) => setPrivacy(e.target.value as YouTubeDraftPrivacy)}
                disabled={pushing || uploading}
                className="w-56"
                options={[
                  { value: 'private', label: 'Private (safest)' },
                  { value: 'unlisted', label: 'Unlisted (shareable review)' },
                ]}
              />
            </div>

            {!youtubeAccessToken && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void ensureToken()}
                leftIcon={<Link2 className="w-3.5 h-3.5" />}
              >
                Connect YouTube
              </Button>
            )}
          </div>

          {error && <ErrorBanner message={error} />}

          {statusMsg && (
            <p className="rounded-[var(--cs-radius-button)] border border-[var(--cs-success-border)] bg-success-soft px-3 py-2 text-xs text-success-text break-words">
              {statusMsg}
            </p>
          )}

          {/* Action 1: Push metadata to existing linked video */}
          <div className="rounded-[var(--cs-radius-card)] border border-line bg-surface-secondary/50 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-fg">
                  Update metadata on linked YouTube video
                </p>
                <p className="text-[11px] text-fg-secondary">
                  {ytVideoId
                    ? `Target ID: ${ytVideoId} · Sends current title, description (${description.length} chars) and ${parsedTags.length} tags.`
                    : 'Paste a YouTube URL above or upload a draft below to link this video first.'}
                </p>
              </div>
              {ytVideoId && !confirmingPush && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={pushing || uploading}
                  onClick={() => setConfirmingPush(true)}
                >
                  Review &amp; push
                </Button>
              )}
            </div>

            {confirmingPush && ytVideoId && (
              <div className="pt-2.5 border-t border-line space-y-2.5">
                <p className="text-xs text-fg-secondary">
                  This will overwrite the title, description, tags, and set visibility to{' '}
                  <strong className="font-semibold text-fg">{privacy}</strong> on YouTube video{' '}
                  <span className="font-mono text-fg">{ytVideoId}</span>.
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    loading={pushing}
                    onClick={() => void handlePushMetadata()}
                    leftIcon={<Send className="w-3.5 h-3.5" />}
                  >
                    {pushing ? 'Pushing…' : 'Confirm push'}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={pushing}
                    onClick={() => setConfirmingPush(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Action 2: Upload local video file as private/unlisted draft */}
          <div className="rounded-[var(--cs-radius-card)] border border-line bg-surface-secondary/50 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-fg">
                  Upload local video file as draft
                </p>
                <p className="text-[11px] text-fg-secondary">
                  Uploads directly from your browser as a <span className="font-medium text-fg">{privacy}</span> video and saves the YouTube link automatically.
                </p>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  void handleUploadFile(file);
                }}
              />
              <Button
                variant="outline"
                size="sm"
                loading={uploading}
                disabled={pushing}
                onClick={() => fileRef.current?.click()}
                leftIcon={<Upload className="w-3.5 h-3.5" />}
              >
                {uploading ? `Uploading ${uploadPct}%` : 'Choose video file'}
              </Button>
            </div>
            {uploading && (
              <div className="h-1.5 rounded-full bg-surface-secondary overflow-hidden">
                <div
                  className="h-full bg-accent transition-all duration-150"
                  style={{ width: `${uploadPct}%` }}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
