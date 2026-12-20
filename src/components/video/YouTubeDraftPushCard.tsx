import { useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Link2,
  Loader2,
  Send,
  Upload,
} from 'lucide-react';
import { ErrorBanner } from '@/src/components/ui/Primitives';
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
      setStatusMsg(
        `Updated YouTube video (${res.privacyStatus}): ${res.youtubeUrl}`
      );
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
      setStatusMsg(
        `Uploaded draft as ${privacy}: ${res.youtubeUrl}`
      );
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
          <Send className="w-4 h-4 text-red-500 shrink-0" />
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              YouTube Studio Draft Push
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Push title, description &amp; tags to a linked video, or upload a new private/unlisted draft.
            </p>
          </div>
        </div>
        <span className="font-mono text-[11px] text-slate-500 shrink-0">
          {ytVideoId ? 'Linked' : 'Draft upload'}
        </span>
      </button>

      {expanded && (
        <div className="px-5 pb-5 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="yt-draft-privacy" className="text-slate-600 dark:text-slate-400 font-medium">
                Draft visibility
              </label>
              <select
                id="yt-draft-privacy"
                value={privacy}
                onChange={(e) => setPrivacy(e.target.value as YouTubeDraftPrivacy)}
                disabled={pushing || uploading}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-2.5 py-1.5 text-xs font-medium"
              >
                <option value="private">Private (safest)</option>
                <option value="unlisted">Unlisted (shareable review)</option>
              </select>
            </div>

            {!youtubeAccessToken && (
              <button
                type="button"
                onClick={() => void ensureToken()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Link2 className="w-3.5 h-3.5" />
                Connect YouTube
              </button>
            )}
          </div>

          {error && <ErrorBanner message={error} />}

          {statusMsg && (
            <p className="rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/70 dark:bg-emerald-950/20 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200 break-words">
              {statusMsg}
            </p>
          )}

          {/* Action 1: Push metadata to existing linked video */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0B0D11] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Update metadata on linked YouTube video
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {ytVideoId
                    ? `Target ID: ${ytVideoId} · Sends current title, description (${description.length} chars) and ${parsedTags.length} tags.`
                    : 'Paste a YouTube URL above or upload a draft below to link this video first.'}
                </p>
              </div>
              {ytVideoId && !confirmingPush && (
                <button
                  type="button"
                  disabled={pushing || uploading}
                  onClick={() => setConfirmingPush(true)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900 disabled:opacity-50"
                >
                  Review &amp; push
                </button>
              )}
            </div>

            {confirmingPush && ytVideoId && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <p className="text-xs text-slate-700 dark:text-slate-300">
                  This will overwrite the title, description, tags, and set visibility to{' '}
                  <strong className="font-semibold">{privacy}</strong> on YouTube video{' '}
                  <span className="font-mono">{ytVideoId}</span>.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={pushing}
                    onClick={() => void handlePushMetadata()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    {pushing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    {pushing ? 'Pushing…' : 'Confirm push'}
                  </button>
                  <button
                    type="button"
                    disabled={pushing}
                    onClick={() => setConfirmingPush(false)}
                    className="px-3 py-1.5 text-xs rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Action 2: Upload local video file as private/unlisted draft */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0B0D11] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Upload local video file as draft
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Uploads directly from your browser as a <span className="font-medium">{privacy}</span> video and saves the YouTube link automatically.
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
              <button
                type="button"
                disabled={uploading || pushing}
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-300 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/50 disabled:opacity-50"
              >
                {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                {uploading ? `Uploading ${uploadPct}%` : 'Choose video file'}
              </button>
            </div>
            {uploading && (
              <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all duration-150"
                  style={{ width: `${uploadPct}%` }}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
