'use client';

import { use, useCallback, useEffect, useState } from 'react';
import { GlobalCalendar } from '@/components/home/GlobalCalendar';
import type { HomeChannel, HomePlannedVideo } from '@/data/homeProvider';
import { mapStageToDisplayStatus } from '@/data/ideasProvider';
import { createSupabaseRepositories } from '@/data/supabase/repositories';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { getSupabasePublicEnv } from '@/lib/supabase/config';

export default function ChannelCalendarPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const supabaseConfigured = getSupabasePublicEnv().configured;
  const [channels, setChannels] = useState<HomeChannel[]>([]);
  const [plannedVideos, setPlannedVideos] = useState<HomePlannedVideo[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!supabaseConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const repos = createSupabaseRepositories(supabase);
      const [ch, vids] = await Promise.all([
        repos.channels.get(id),
        repos.videos.listByChannel(id),
      ]);
      if (ch) {
        setChannels([
          {
            id: ch.id,
            name: ch.name,
            handle: ch.handle,
            niche: ch.niche,
            color: ch.color,
            avatarInitials: ch.name.slice(0, 2).toUpperCase(),
          },
        ]);
      }
      setPlannedVideos(
        vids
          .filter((v) => !v.is_archived && Boolean(v.publish_at))
          .map((v) => {
            const display = mapStageToDisplayStatus(v.stage);
            return {
              id: v.id,
              channelId: v.channel_id,
              title: v.title || v.working_title,
              publishAt: (v.publish_at ?? '').slice(0, 10),
              publishedAt: v.published_at,
              planningStatus: display === 'Published' ? 'Planned' : display,
            };
          })
      );
    } finally {
      setLoading(false);
    }
  }, [id, supabaseConfigured]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return <div className="h-72 animate-pulse rounded-2xl border border-line-subtle bg-surface" />;
  }

  return <GlobalCalendar channels={channels} plannedVideos={plannedVideos} />;
}
