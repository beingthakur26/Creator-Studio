import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Link2, Plus, Scissors, Trash2 } from 'lucide-react';
import { Modal } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { channelNoteRepo } from '@/src/data/repositories';
import type { Channel, ChannelNote, Video } from '@/src/types/models';

const REPURPOSE_TAG = 'repurpose-link';

interface RepurposeLinkPayload {
  kind: 'repurpose_link';
  parentVideoId: string;
  childVideoId: string;
  clipNote?: string;
}

interface ParsedRepurposeLink {
  noteId: string;
  parentVideoId: string;
  childVideoId: string;
  clipNote: string;
}

function parseRepurposeNote(note: ChannelNote): ParsedRepurposeLink | null {
  if (!note.tags?.includes(REPURPOSE_TAG)) return null;
  try {
    const parsed = JSON.parse(note.body) as Partial<RepurposeLinkPayload>;
    if (
      parsed.kind !== 'repurpose_link' ||
      typeof parsed.parentVideoId !== 'string' ||
      typeof parsed.childVideoId !== 'string'
    ) {
      return null;
    }
    return {
      noteId: note.id,
      parentVideoId: parsed.parentVideoId,
      childVideoId: parsed.childVideoId,
      clipNote: typeof parsed.clipNote === 'string' ? parsed.clipNote : '',
    };
  } catch {
    return null;
  }
}

export function ContentRepurposingPanel({
  video,
  channel,
}: {
  video: Video;
  channel: Channel;
}) {
  const { videos, createVideo, notify } = useStudio();
  const [links, setLinks] = useState<ParsedRepurposeLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  const [createShortOpen, setCreateShortOpen] = useState(false);
  const [shortTitle, setShortTitle] = useState('');
  const [shortHook, setShortHook] = useState('');
  const [clipNote, setClipNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [linkExistingId, setLinkExistingId] = useState('');
  const [linkParentId, setLinkParentId] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadFailed(false);
    channelNoteRepo
      .listByChannel(channel.id)
      .then((notes) => {
        if (!active) return;
        const parsed = notes
          .map(parseRepurposeNote)
          .filter((item): item is ParsedRepurposeLink => item !== null);
        setLinks(parsed);
      })
      .catch(() => {
        if (!active) return;
        setLoadFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [channel.id, video.id]);

  const channelVideos = useMemo(
    () => videos.filter((v) => v.channelId === channel.id && v.id !== video.id),
    [videos, channel.id, video.id]
  );

  const videoMap = useMemo(() => new Map(videos.map((v) => [v.id, v])), [videos]);

  const childLinks = useMemo(
    () => links.filter((l) => l.parentVideoId === video.id),
    [links, video.id]
  );
  const parentLinks = useMemo(
    () => links.filter((l) => l.childVideoId === video.id),
    [links, video.id]
  );

  const availableToLinkAsChild = useMemo(() => {
    const linkedIds = new Set(childLinks.map((l) => l.childVideoId));
    return channelVideos.filter((v) => !linkedIds.has(v.id));
  }, [channelVideos, childLinks]);

  const availableToLinkAsParent = useMemo(() => {
    const linkedIds = new Set(parentLinks.map((l) => l.parentVideoId));
    return channelVideos.filter((v) => !linkedIds.has(v.id) && v.format !== 'short');
  }, [channelVideos, parentLinks]);

  async function saveLink(parentVideoId: string, childVideoId: string, noteText = '') {
    const parentTitle = videoMap.get(parentVideoId)?.title || 'Parent video';
    const payload: RepurposeLinkPayload = {
      kind: 'repurpose_link',
      parentVideoId,
      childVideoId,
      ...(noteText.trim() ? { clipNote: noteText.trim().slice(0, 500) } : {}),
    };
    const created = await channelNoteRepo.create({
      channelId: channel.id,
      videoId: childVideoId,
      title: `Repurpose link: ${parentTitle}`.slice(0, 200),
      body: JSON.stringify(payload),
      tags: [REPURPOSE_TAG],
      source: 'repurpose',
    });
    const parsed = parseRepurposeNote(created);
    if (parsed) {
      setLinks((prev) => [parsed, ...prev]);
    }
  }

  async function handleRemoveLink(noteId: string) {
    try {
      await channelNoteRepo.remove(noteId);
      setLinks((prev) => prev.filter((l) => l.noteId !== noteId));
      notify('Repurpose link removed.', 'info');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to remove link.', 'error');
    }
  }

  async function handleCreateDerivativeShort() {
    const cleanTitle = shortTitle.trim();
    if (!cleanTitle) {
      notify('Short title is required.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const created = await createVideo({
        channelId: channel.id,
        title: cleanTitle,
        hook: shortHook.trim() || video.hook || '',
        angle: video.angle,
        pillar: video.pillar,
        format: 'short',
        targetLength: 1,
        stage: 'Idea',
        priority: video.priority,
        notes: clipNote.trim()
          ? `Clip from "${video.title}": ${clipNote.trim()}`
          : `Repurposed Short from "${video.title}".`,
      });
      if (created) {
        await saveLink(video.id, created.id, clipNote);
        setCreateShortOpen(false);
        setShortTitle('');
        setShortHook('');
        setClipNote('');
        notify('Derivative Short created and linked.', 'success');
      }
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to create linked Short.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAttachChild() {
    if (!linkExistingId) return;
    setSubmitting(true);
    try {
      await saveLink(video.id, linkExistingId);
      setLinkExistingId('');
      notify('Linked clip to this video.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to link video.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAttachParent() {
    if (!linkParentId) return;
    setSubmitting(true);
    try {
      await saveLink(linkParentId, video.id);
      setLinkParentId('');
      notify('Linked parent long-form video.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to link parent video.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
            <Scissors className="w-4 h-4 text-slate-400" />
            Content repurposing &amp; Shorts linker
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Connect Shorts and clips back to their parent long-form video.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setShortTitle(`${video.title} (Short)`.slice(0, 200));
            setShortHook(video.hook || '');
            setClipNote('');
            setCreateShortOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900 hover:opacity-90"
        >
          <Plus className="w-3.5 h-3.5" />
          Spin off Short
        </button>
      </div>

      {loadFailed ? (
        <p className="text-xs text-amber-600 dark:text-amber-400">
          Could not load repurpose links. Ensure Firestore rules include the channelNotes collection.
        </p>
      ) : loading ? (
        <p className="text-xs text-slate-400">Loading linked clips…</p>
      ) : (
        <div className="space-y-4">
          {/* Parent video section (shown if linked or if this video is a Short) */}
          {(parentLinks.length > 0 || video.format === 'short') && (
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Source long-form video
              </p>
              {parentLinks.length > 0 ? (
                <div className="space-y-1.5">
                  {parentLinks.map((lnk) => {
                    const parent = videoMap.get(lnk.parentVideoId);
                    return (
                      <div
                        key={lnk.noteId}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 flex-1 flex items-center gap-2">
                          <Link2 className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                          {parent ? (
                            <Link
                              to={`/channel/${channel.id}/ideas/${parent.id}`}
                              className="font-medium text-slate-800 dark:text-slate-100 hover:text-blue-600 truncate inline-flex items-center gap-1"
                            >
                              {parent.title}
                              <ArrowUpRight className="w-3 h-3 shrink-0" />
                            </Link>
                          ) : (
                            <span className="text-slate-400">Deleted parent video</span>
                          )}
                          {parent && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 shrink-0">
                              {parent.stage}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRemoveLink(lnk.noteId)}
                          className="p-1 text-slate-400 hover:text-red-600"
                          aria-label="Unlink parent video"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : availableToLinkAsParent.length > 0 ? (
                <div className="flex gap-2">
                  <select
                    value={linkParentId}
                    onChange={(e) => setLinkParentId(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-2.5 py-1.5 text-xs"
                  >
                    <option value="">Link parent long-form video…</option>
                    {availableToLinkAsParent.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.title} ({v.stage})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!linkParentId || submitting}
                    onClick={() => void handleAttachParent()}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    Link
                  </button>
                </div>
              ) : null}
            </div>
          )}

          {/* Derivative Shorts / clips section */}
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Linked Shorts &amp; clips ({childLinks.length})
            </p>
            {childLinks.length > 0 ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                {childLinks.map((lnk) => {
                  const child = videoMap.get(lnk.childVideoId);
                  return (
                    <div
                      key={lnk.noteId}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs bg-slate-50/40 dark:bg-[#0B0D11]/40"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2 min-w-0">
                          {child ? (
                            <Link
                              to={`/channel/${channel.id}/ideas/${child.id}`}
                              className="font-medium text-slate-800 dark:text-slate-100 hover:text-blue-600 truncate inline-flex items-center gap-1"
                            >
                              {child.title}
                              <ArrowUpRight className="w-3 h-3 shrink-0" />
                            </Link>
                          ) : (
                            <span className="text-slate-400">Deleted clip</span>
                          )}
                          {child && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-300 shrink-0">
                              {child.stage}
                            </span>
                          )}
                        </div>
                        {lnk.clipNote && (
                          <p className="text-[11px] text-slate-500 truncate">{lnk.clipNote}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRemoveLink(lnk.noteId)}
                        className="p-1 text-slate-400 hover:text-red-600 shrink-0"
                        aria-label="Remove linked clip"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                No Shorts or clips linked yet. Spin off a derivative Short or attach an existing idea below.
              </p>
            )}

            {availableToLinkAsChild.length > 0 && (
              <div className="flex gap-2 pt-1">
                <select
                  value={linkExistingId}
                  onChange={(e) => setLinkExistingId(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-2.5 py-1.5 text-xs"
                >
                  <option value="">Link an existing video or Short…</option>
                  {availableToLinkAsChild.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.format === 'short' ? '[Short] ' : ''}{v.title} ({v.stage})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!linkExistingId || submitting}
                  onClick={() => void handleAttachChild()}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  Link
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <Modal
        open={createShortOpen}
        title="Spin off derivative Short"
        onClose={() => !submitting && setCreateShortOpen(false)}
        maxWidth="max-w-lg"
      >
        <div className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Short title
            </label>
            <input
              type="text"
              maxLength={200}
              value={shortTitle}
              onChange={(e) => setShortTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Hook / punchline (first 3 seconds)
            </label>
            <textarea
              rows={2}
              maxLength={2000}
              value={shortHook}
              onChange={(e) => setShortHook(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Clip source timestamp / note (optional)
            </label>
            <input
              type="text"
              maxLength={500}
              value={clipNote}
              onChange={(e) => setClipNote(e.target.value)}
              placeholder="e.g., 04:12–04:58 contrarian stat reveal"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setCreateShortOpen(false)}
              className="px-3.5 py-2 text-xs font-medium rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleCreateDerivativeShort()}
              className="px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting ? 'Creating…' : 'Create & link Short'}
            </button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
