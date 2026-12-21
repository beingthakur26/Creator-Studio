import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Link2, Plus, Scissors, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  IconButton,
  Input,
  Modal,
  Select,
  Textarea,
} from '@/src/components/ui/Primitives';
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
    <Card padding="md">
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle className="inline-flex items-center gap-1.5">
            <Scissors className="w-4 h-4 text-fg-muted" />
            Content repurposing &amp; Shorts linker
          </CardTitle>
          <CardDescription>
            Connect Shorts and clips back to their parent long-form video.
          </CardDescription>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            setShortTitle(`${video.title} (Short)`.slice(0, 200));
            setShortHook(video.hook || '');
            setClipNote('');
            setCreateShortOpen(true);
          }}
          leftIcon={<Plus className="w-3.5 h-3.5" />}
        >
          Spin off Short
        </Button>
      </CardHeader>

      <CardContent className="pt-4">
        {loadFailed ? (
          <p className="text-xs text-warning-text">
            Could not load repurpose links. Ensure Firestore rules include the channelNotes collection.
          </p>
        ) : loading ? (
          <p className="text-xs text-fg-muted">Loading linked clips…</p>
        ) : (
          <div className="space-y-4">
            {(parentLinks.length > 0 || video.format === 'short') && (
              <div className="space-y-2">
                <p className="cs-label">Source long-form video</p>
                {parentLinks.length > 0 ? (
                  <div className="space-y-1.5">
                    {parentLinks.map((lnk) => {
                      const parent = videoMap.get(lnk.parentVideoId);
                      return (
                        <div
                          key={lnk.noteId}
                          className="flex items-center justify-between gap-2 rounded-[var(--cs-radius-button)] border border-line bg-surface-secondary/40 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0 flex-1 flex items-center gap-2">
                            <Link2 className="w-3.5 h-3.5 text-fg-secondary shrink-0" />
                            {parent ? (
                              <Link
                                to={`/channel/${channel.id}/ideas/${parent.id}`}
                                className="font-medium text-fg hover:text-accent truncate inline-flex items-center gap-1 transition-colors"
                              >
                                {parent.title}
                                <ArrowUpRight className="w-3 h-3 shrink-0" />
                              </Link>
                            ) : (
                              <span className="text-fg-muted">Deleted parent video</span>
                            )}
                            {parent && (
                              <Badge variant="default" size="sm" mono>
                                {parent.stage}
                              </Badge>
                            )}
                          </div>
                          <IconButton
                            label="Unlink parent video"
                            size="sm"
                            variant="ghost"
                            icon={<Trash2 className="w-3.5 h-3.5" />}
                            onClick={() => void handleRemoveLink(lnk.noteId)}
                            className="text-fg-muted hover:text-danger-text hover:bg-danger-soft"
                          />
                        </div>
                      );
                    })}
                  </div>
                ) : availableToLinkAsParent.length > 0 ? (
                  <div className="flex gap-2">
                    <Select
                      size="sm"
                      value={linkParentId}
                      onChange={(e) => setLinkParentId(e.target.value)}
                      placeholder="Link parent long-form video…"
                      options={availableToLinkAsParent.map((v) => ({
                        value: v.id,
                        label: `${v.title} (${v.stage})`,
                      }))}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!linkParentId || submitting}
                      onClick={() => void handleAttachParent()}
                    >
                      Link
                    </Button>
                  </div>
                ) : null}
              </div>
            )}

            <div className="space-y-2">
              <p className="cs-label">Linked Shorts &amp; clips ({childLinks.length})</p>
              {childLinks.length > 0 ? (
                <div className="divide-y divide-line-subtle border border-line rounded-[var(--cs-radius-button)] overflow-hidden">
                  {childLinks.map((lnk) => {
                    const child = videoMap.get(lnk.childVideoId);
                    return (
                      <div
                        key={lnk.noteId}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-xs bg-surface-secondary/40"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-2 min-w-0">
                            {child ? (
                              <Link
                                to={`/channel/${channel.id}/ideas/${child.id}`}
                                className="font-medium text-fg hover:text-accent truncate inline-flex items-center gap-1 transition-colors"
                              >
                                {child.title}
                                <ArrowUpRight className="w-3 h-3 shrink-0" />
                              </Link>
                            ) : (
                              <span className="text-fg-muted">Deleted clip</span>
                            )}
                            {child && (
                              <Badge variant="info" size="sm" mono>
                                {child.stage}
                              </Badge>
                            )}
                          </div>
                          {lnk.clipNote && (
                            <p className="text-[11px] text-fg-secondary truncate">{lnk.clipNote}</p>
                          )}
                        </div>
                        <IconButton
                          label="Remove linked clip"
                          size="sm"
                          variant="ghost"
                          icon={<Trash2 className="w-3.5 h-3.5" />}
                          onClick={() => void handleRemoveLink(lnk.noteId)}
                          className="text-fg-muted hover:text-danger-text hover:bg-danger-soft shrink-0"
                        />
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-fg-muted">
                  No Shorts or clips linked yet. Spin off a derivative Short or attach an existing idea below.
                </p>
              )}

              {availableToLinkAsChild.length > 0 && (
                <div className="flex gap-2 pt-1">
                  <Select
                    size="sm"
                    value={linkExistingId}
                    onChange={(e) => setLinkExistingId(e.target.value)}
                    placeholder="Link an existing video or Short…"
                    options={availableToLinkAsChild.map((v) => ({
                      value: v.id,
                      label: `${v.format === 'short' ? '[Short] ' : ''}${v.title} (${v.stage})`,
                    }))}
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!linkExistingId || submitting}
                    onClick={() => void handleAttachChild()}
                  >
                    Link
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </CardContent>

      <Modal
        open={createShortOpen}
        title="Spin off derivative Short"
        onClose={() => !submitting && setCreateShortOpen(false)}
        maxWidth="max-w-lg"
      >
        <div className="space-y-3.5">
          <Input
            label="Short title"
            size="md"
            maxLength={200}
            value={shortTitle}
            onChange={(e) => setShortTitle(e.target.value)}
          />
          <Textarea
            label="Hook / punchline (first 3 seconds)"
            rows={2}
            maxLength={2000}
            value={shortHook}
            onChange={(e) => setShortHook(e.target.value)}
          />
          <Input
            label="Clip source timestamp / note (optional)"
            size="md"
            maxLength={500}
            value={clipNote}
            onChange={(e) => setClipNote(e.target.value)}
            placeholder="e.g., 04:12–04:58 contrarian stat reveal"
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={submitting}
              onClick={() => setCreateShortOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={submitting}
              onClick={() => void handleCreateDerivativeShort()}
            >
              {submitting ? 'Creating…' : 'Create & link Short'}
            </Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}
