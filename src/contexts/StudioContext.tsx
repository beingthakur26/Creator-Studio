import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  channelRepo,
  competitorRepo,
  competitorVideoRepo,
  snapshotRepo,
  taskRepo,
  videoRepo,
  type CreateChannelInput,
  type CreateVideoInput,
} from '@/src/data/repositories';
import { enqueueIdea, flushQueuedIdeas, getQueuedIdeas } from '@/src/data/offlineQueue';
import { useOnlineStatus } from '@/src/hooks/useOnlineStatus';
import type {
  Channel,
  ChannelSnapshot,
  Competitor,
  CompetitorVideo,
  PipelineStage,
  StudioTask,
  Video,
} from '@/src/types/models';
import { useAuth } from './AuthContext';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'error';
}

interface StudioContextValue {
  channels: Channel[];
  videos: Video[];
  tasks: StudioTask[];
  snapshots: ChannelSnapshot[];
  competitors: Competitor[];
  competitorVideos: CompetitorVideo[];
  loading: boolean;
  error: string | null;
  queuedCount: number;
  quickAddOpen: boolean;
  setQuickAddOpen: (open: boolean) => void;
  quickAddDefaultChannelId: string | undefined;
  openQuickAdd: (channelId?: string) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  toasts: ToastItem[];
  notify: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;
  refreshAll: () => Promise<void>;
  createChannel: (input: CreateChannelInput) => Promise<Channel>;
  updateChannel: (id: string, patch: Partial<CreateChannelInput>) => Promise<void>;
  deleteChannel: (id: string) => Promise<void>;
  createVideo: (input: CreateVideoInput) => Promise<Video | null>;
  updateVideo: (id: string, patch: Partial<Omit<Video, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>) => Promise<void>;
  moveVideoStage: (id: string, stage: PipelineStage) => Promise<void>;
  deleteVideo: (id: string) => Promise<void>;
  toggleTask: (task: StudioTask) => Promise<void>;
  createTask: (title: string, channelId?: string, videoId?: string, dueDate?: string) => Promise<void>;
  updateTask: (
    id: string,
    patch: Partial<Pick<StudioTask, 'title' | 'channelId' | 'videoId' | 'dueDate' | 'done'>>
  ) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
}

const StudioContext = createContext<StudioContextValue | null>(null);

export function StudioProvider({ children }: { children: ReactNode }) {
  const { user, authReady, isAllowed } = useAuth();
  const isOnline = useOnlineStatus();

  const [channels, setChannels] = useState<Channel[]>([]);
  const [videos, setVideos] = useState<Video[]>([]);
  const [tasks, setTasks] = useState<StudioTask[]>([]);
  const [snapshots, setSnapshots] = useState<ChannelSnapshot[]>([]);
  const [competitors, setCompetitors] = useState<Competitor[]>([]);
  const [competitorVideos, setCompetitorVideos] = useState<CompetitorVideo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queuedCount, setQueuedCount] = useState(() => getQueuedIdeas().length);

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddDefaultChannelId, setQuickAddDefaultChannelId] = useState<string | undefined>(undefined);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((message: string, tone: ToastItem['tone'] = 'info') => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const refreshAll = useCallback(async () => {
    if (!user || !isAllowed) return;
    setLoading(true);
    setError(null);
    setQueuedCount(getQueuedIdeas().length);
    try {
      const [chs, vids, tsks, snaps, cmps, cmpVids] = await Promise.all([
        channelRepo.list(),
        videoRepo.listAll(),
        taskRepo.listAll(),
        snapshotRepo.listAll(),
        competitorRepo.listAll(),
        competitorVideoRepo.listAll(),
      ]);
      setChannels(chs.sort((a, b) => a.name.localeCompare(b.name)));
      setVideos(vids.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
      setTasks(tsks);
      setSnapshots(snaps.sort((a, b) => a.date.localeCompare(b.date)));
      setCompetitors(cmps);
      setCompetitorVideos(cmpVids);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load workspace data.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [user, isAllowed]);

  useEffect(() => {
    if (!authReady) return;
    if (!user || !isAllowed) {
      setChannels([]);
      setVideos([]);
      setTasks([]);
      setSnapshots([]);
      setCompetitors([]);
      setCompetitorVideos([]);
      return;
    }
    void refreshAll();
  }, [authReady, user, isAllowed, refreshAll]);

  // Flush offline queued ideas when connectivity returns
  useEffect(() => {
    if (!isOnline || !user || !isAllowed) return;
    if (getQueuedIdeas().length === 0) return;
    void (async () => {
      const synced = await flushQueuedIdeas();
      setQueuedCount(getQueuedIdeas().length);
      if (synced > 0) {
        notify(`Synced ${synced} queued idea${synced > 1 ? 's' : ''}.`, 'success');
        await refreshAll();
      }
    })();
  }, [isOnline, user, isAllowed, notify, refreshAll]);

  const openQuickAdd = useCallback((channelId?: string) => {
    setQuickAddDefaultChannelId(channelId);
    setQuickAddOpen(true);
  }, []);

  const createChannel = useCallback(async (input: CreateChannelInput) => {
    const created = await channelRepo.create(input);
    setChannels((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
    notify(`Created channel "${created.name}".`, 'success');
    return created;
  }, [notify]);

  const updateChannel = useCallback(async (id: string, patch: Partial<CreateChannelInput>) => {
    await channelRepo.update(id, patch);
    setChannels((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...patch, updatedAt: new Date().toISOString() } : c))
    );
  }, []);

  const deleteChannel = useCallback(async (id: string) => {
    await channelRepo.remove(id);
    setChannels((prev) => prev.filter((c) => c.id !== id));
    setVideos((prev) => prev.filter((v) => v.channelId !== id));
    notify('Channel deleted.', 'info');
  }, [notify]);

  const createVideo = useCallback(async (input: CreateVideoInput): Promise<Video | null> => {
    if (!isOnline) {
      enqueueIdea({ channelId: input.channelId, title: input.title, hook: input.hook });
      setQueuedCount(getQueuedIdeas().length);
      notify('Saved offline — will sync automatically when back online.', 'info');
      return null;
    }
    const created = await videoRepo.create(input);
    setVideos((prev) => [created, ...prev]);
    notify(`Added "${created.title}" to ${created.stage}.`, 'success');
    return created;
  }, [isOnline, notify]);

  const updateVideo = useCallback(
    async (id: string, patch: Partial<Omit<Video, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>) => {
      await videoRepo.update(id, patch);
      setVideos((prev) =>
        prev.map((v) => (v.id === id ? { ...v, ...patch, updatedAt: new Date().toISOString() } : v))
      );
    },
    []
  );

  const moveVideoStage = useCallback(async (id: string, stage: PipelineStage) => {
    const now = new Date().toISOString();
    const target = videos.find((v) => v.id === id);
    const existingHistory = target?.stageHistory?.length
      ? target.stageHistory
      : target
      ? [{ stage: target.stage, at: target.stageChangedAt || target.createdAt }]
      : [];
    const nextHistory =
      target && target.stage === stage && existingHistory.length > 0
        ? existingHistory.slice(-100)
        : [...existingHistory, { stage, at: now }].slice(-100);

    setVideos((prev) =>
      prev.map((v) =>
        v.id === id ? { ...v, stage, stageChangedAt: now, stageHistory: nextHistory, updatedAt: now } : v
      )
    );
    try {
      await videoRepo.moveStage(id, stage, nextHistory);
    } catch (err) {
      notify('Could not update stage. Refreshing…', 'error');
      await refreshAll();
      throw err;
    }
  }, [notify, refreshAll, videos]);

  const deleteVideo = useCallback(async (id: string) => {
    await videoRepo.remove(id);
    setVideos((prev) => prev.filter((v) => v.id !== id));
    notify('Video removed.', 'info');
  }, [notify]);

  const toggleTask = useCallback(async (task: StudioTask) => {
    const nextDone = !task.done;
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, done: nextDone } : t)));
    await taskRepo.update(task.id, { done: nextDone });
  }, []);

  const createTask = useCallback(
    async (title: string, channelId?: string, videoId?: string, dueDate?: string) => {
      const created = await taskRepo.create({
        title: title.trim(),
        channelId: channelId || '',
        videoId: videoId || '',
        dueDate: dueDate || '',
        done: false,
      });
      setTasks((prev) => [created, ...prev]);
    },
    []
  );

  const updateTask = useCallback(
    async (
      id: string,
      patch: Partial<Pick<StudioTask, 'title' | 'channelId' | 'videoId' | 'dueDate' | 'done'>>
    ) => {
      const safePatch: Partial<Pick<StudioTask, 'title' | 'channelId' | 'videoId' | 'dueDate' | 'done'>> = {};
      if (patch.title !== undefined) safePatch.title = patch.title.trim().slice(0, 200);
      if (patch.channelId !== undefined) safePatch.channelId = patch.channelId;
      if (patch.videoId !== undefined) safePatch.videoId = patch.videoId;
      if (patch.dueDate !== undefined) safePatch.dueDate = patch.dueDate;
      if (patch.done !== undefined) safePatch.done = patch.done;

      await taskRepo.update(id, safePatch);
      const now = new Date().toISOString();
      setTasks((prev) =>
        prev.map((t) => (t.id === id ? { ...t, ...safePatch, updatedAt: now } : t))
      );
    },
    []
  );

  const deleteTask = useCallback(async (id: string) => {
    await taskRepo.remove(id);
    setTasks((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const value = useMemo(
    () => ({
      channels,
      videos,
      tasks,
      snapshots,
      competitors,
      competitorVideos,
      loading,
      error,
      queuedCount,
      quickAddOpen,
      setQuickAddOpen,
      quickAddDefaultChannelId,
      openQuickAdd,
      searchQuery,
      setSearchQuery,
      searchInputRef,
      toasts,
      notify,
      dismissToast,
      refreshAll,
      createChannel,
      updateChannel,
      deleteChannel,
      createVideo,
      updateVideo,
      moveVideoStage,
      deleteVideo,
      toggleTask,
      createTask,
      updateTask,
      deleteTask,
    }),
    [
      channels, videos, tasks, snapshots, competitors, competitorVideos, loading, error,
      queuedCount, quickAddOpen, quickAddDefaultChannelId, openQuickAdd, searchQuery,
      toasts, notify, dismissToast, refreshAll, createChannel, updateChannel, deleteChannel,
      createVideo, updateVideo, moveVideoStage, deleteVideo, toggleTask, createTask, updateTask, deleteTask,
    ]
  );

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>;
}

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error('useStudio must be used inside StudioProvider');
  return ctx;
}
