import { INITIAL_CHANNEL_FIXTURES, type DevChannelFixture } from './phase1Fixtures';

export type HomeChannel = DevChannelFixture;

export interface HomePlannedVideo {
  id: string;
  channelId: string;
  title: string;
  /** Internal intended publishing date (YYYY-MM-DD). Distinct from publishedAt. */
  publishAt: string;
  /** Actual YouTube publication timestamp when published; null for planned items. */
  publishedAt: string | null;
  /** Internal workflow stage label for context; never falsely claims YouTube-scheduled status. */
  planningStatus: 'Idea' | 'In Progress' | 'Ready' | 'Planned';
}

export interface HomeDashboardData {
  channels: HomeChannel[];
  plannedVideos: HomePlannedVideo[];
}

export interface HomeDataProvider {
  getHomeDashboard(): Promise<HomeDashboardData>;
}

function formatDateOffset(baseDate: Date, dayOffset: number): string {
  const next = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + dayOffset);
  const y = next.getFullYear();
  const m = String(next.getMonth() + 1).padStart(2, '0');
  const d = String(next.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildDevPlannedVideos(referenceDate = new Date()): HomePlannedVideo[] {
  const monthStart = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1);
  return [
    {
      id: 'vid_deep_work',
      channelId: 'ch_mindbuilt',
      title: 'Why Deep Work Systems Fail Without Friction Design',
      publishAt: formatDateOffset(monthStart, 3),
      publishedAt: null,
      planningStatus: 'Planned',
    },
    {
      id: 'vid_framing',
      channelId: 'ch_kuroframe',
      title: 'How Minimalist Framing Controls Viewer Attention',
      publishAt: formatDateOffset(monthStart, 7),
      publishedAt: null,
      planningStatus: 'In Progress',
    },
    {
      id: 'vid_unit_econ',
      channelId: 'ch_companyeq',
      title: 'The Unit Economics Behind Solo Media Companies',
      publishAt: formatDateOffset(monthStart, 11),
      publishedAt: null,
      planningStatus: 'Ready',
    },
    {
      id: 'vid_color_grading',
      channelId: 'ch_kuroframe',
      title: 'Teal & Graphite: Building a Recognizable Visual Language',
      publishAt: formatDateOffset(monthStart, 15),
      publishedAt: null,
      planningStatus: 'Planned',
    },
    {
      id: 'vid_local_first',
      channelId: 'ch_buildnotes',
      title: 'Designing Calm Developer Tools Without Notification Clutter',
      publishAt: formatDateOffset(monthStart, 19),
      publishedAt: null,
      planningStatus: 'In Progress',
    },
    {
      id: 'vid_habit_loops',
      channelId: 'ch_mindbuilt',
      title: 'The Hidden Cost of Context Switching for Creators',
      publishAt: formatDateOffset(monthStart, 24),
      publishedAt: null,
      planningStatus: 'Idea',
    },
  ];
}

export const devHomeProvider: HomeDataProvider = {
  async getHomeDashboard(): Promise<HomeDashboardData> {
    return {
      channels: INITIAL_CHANNEL_FIXTURES,
      plannedVideos: buildDevPlannedVideos(),
    };
  },
};
