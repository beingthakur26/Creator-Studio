export type PipelineStage =
  | 'Idea'
  | 'Approved'
  | 'Researching'
  | 'Scripting'
  | 'Script Done'
  | 'Production'
  | 'Editing'
  | 'Ready'
  | 'Scheduled'
  | 'Published'
  | 'Analyzed';

export type UserFacingStatus =
  | 'Idea'
  | 'In Progress'
  | 'Ready'
  | 'Planned'
  | 'Published';

export const ALL_INTERNAL_STAGES: readonly PipelineStage[] = [
  'Idea',
  'Approved',
  'Researching',
  'Scripting',
  'Script Done',
  'Production',
  'Editing',
  'Ready',
  'Scheduled',
  'Published',
  'Analyzed',
];

export const USER_FACING_STATUSES: readonly UserFacingStatus[] = [
  'Idea',
  'In Progress',
  'Ready',
  'Planned',
  'Published',
];

export function mapStageToDisplayStatus(stage: PipelineStage): UserFacingStatus {
  switch (stage) {
    case 'Idea':
      return 'Idea';
    case 'Approved':
    case 'Researching':
    case 'Scripting':
    case 'Script Done':
    case 'Production':
    case 'Editing':
      return 'In Progress';
    case 'Ready':
      return 'Ready';
    case 'Scheduled':
      return 'Planned';
    case 'Published':
    case 'Analyzed':
      return 'Published';
  }
}

export function getDefaultStageForDisplayStatus(
  status: UserFacingStatus
): PipelineStage {
  switch (status) {
    case 'Idea':
      return 'Idea';
    case 'In Progress':
      return 'Scripting';
    case 'Ready':
      return 'Ready';
    case 'Planned':
      return 'Scheduled';
    case 'Published':
      return 'Published';
  }
}

export interface IdeaRecord {
  id: string;
  channelId: string;
  /** Internal working idea name (distinct from public YouTube title). */
  workingTitle: string;
  /** Public YouTube video title. */
  title: string;
  /** Internal idea summary (preserved separately from public description). */
  summary: string;
  /** Public YouTube description. */
  description: string;
  /** Full 11-stage internal pipeline stage (never overwritten by display grouping). */
  stage: PipelineStage;
  isArchived: boolean;
  archivedAt: string | null;
  /** Internal planned publishing date (YYYY-MM-DD). */
  publishAt: string;
  /** Actual YouTube publication timestamp if published. */
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ScriptVersionRecord {
  id: string;
  videoId: string;
  version: number;
  body: string;
  source: 'manual' | 'ai' | 'import' | 'notion';
  label?: string;
  createdAt: string;
}

export interface IdeasProvider {
  listByChannel(channelId: string): Promise<IdeaRecord[]>;
  getIdea(channelId: string, videoId: string): Promise<IdeaRecord | null>;
  createIdea(input: {
    channelId: string;
    workingTitle: string;
    title?: string;
    stage?: PipelineStage;
  }): Promise<IdeaRecord>;
  updateIdea(
    videoId: string,
    patch: Partial<
      Pick<
        IdeaRecord,
        'workingTitle' | 'title' | 'description' | 'summary' | 'stage' | 'publishAt'
      >
    >
  ): Promise<IdeaRecord | null>;
  setArchived(videoId: string, archived: boolean): Promise<IdeaRecord | null>;
  listScriptVersions(videoId: string): Promise<ScriptVersionRecord[]>;
  saveScriptVersion(input: {
    videoId: string;
    body: string;
    label?: string;
    source?: ScriptVersionRecord['source'];
  }): Promise<ScriptVersionRecord>;
}

function buildInitialIdeas(): IdeaRecord[] {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const isoNow = now.toISOString();

  return [
    {
      id: 'vid_deep_work',
      channelId: 'ch_mindbuilt',
      workingTitle: 'Friction design & deep work systems',
      title: 'Why Deep Work Systems Fail Without Friction Design',
      summary: 'Explore why willpower fails and how environmental friction shapes sustained focus.',
      description:
        'Most productivity systems collapse under real-world cognitive load. In this breakdown we look at friction design, attention residue, and how to structure your workspace so deep work becomes the default.',
      stage: 'Scheduled',
      isArchived: false,
      archivedAt: null,
      publishAt: `${y}-${m}-04`,
      publishedAt: null,
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      id: 'vid_habit_loops',
      channelId: 'ch_mindbuilt',
      workingTitle: 'Context switching cost essay',
      title: 'The Hidden Cost of Context Switching for Creators',
      summary: 'Quantifying attention recovery time across editing, scripting, and admin.',
      description: '',
      stage: 'Idea',
      isArchived: false,
      archivedAt: null,
      publishAt: `${y}-${m}-25`,
      publishedAt: null,
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      id: 'vid_mindbuilt_archived',
      channelId: 'ch_mindbuilt',
      workingTitle: 'Old morning routine experiment',
      title: 'Testing a 5AM Creator Routine for 30 Days',
      summary: 'Archived experiment idea kept for reference.',
      description: 'Archived draft from earlier quarter.',
      stage: 'Researching',
      isArchived: true,
      archivedAt: '2026-12-10T10:00:00.000Z',
      publishAt: '',
      publishedAt: null,
      createdAt: '2026-11-20T10:00:00.000Z',
      updatedAt: '2026-12-10T10:00:00.000Z',
    },
    {
      id: 'vid_framing',
      channelId: 'ch_kuroframe',
      workingTitle: 'Minimalist framing & viewer attention',
      title: 'How Minimalist Framing Controls Viewer Attention',
      summary: 'Visual essay on negative space, eye-line anchors, and cut rhythm.',
      description:
        'A visual breakdown of how negative space and deliberate camera framing guide viewer attention without fast cuts.',
      stage: 'Scripting',
      isArchived: false,
      archivedAt: null,
      publishAt: `${y}-${m}-08`,
      publishedAt: null,
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      id: 'vid_color_grading',
      channelId: 'ch_kuroframe',
      workingTitle: 'Teal & Graphite visual language',
      title: 'Teal & Graphite: Building a Recognizable Visual Language',
      summary: 'Case study on consistent color tokens across thumbnails and B-roll.',
      description: 'How to build a signature visual identity across your channel.',
      stage: 'Ready',
      isArchived: false,
      archivedAt: null,
      publishAt: `${y}-${m}-16`,
      publishedAt: null,
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      id: 'vid_unit_econ',
      channelId: 'ch_companyeq',
      workingTitle: 'Solo media unit economics',
      title: 'The Unit Economics Behind Solo Media Companies',
      summary: 'Revenue per thousand views vs production hours and sponsorship leverage.',
      description:
        'Breaking down the real math behind lean creator businesses: production cost per video, sponsorship margins, and audience retention.',
      stage: 'Script Done',
      isArchived: false,
      archivedAt: null,
      publishAt: `${y}-${m}-12`,
      publishedAt: null,
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      id: 'vid_local_first',
      channelId: 'ch_buildnotes',
      workingTitle: 'Calm developer tools architecture',
      title: 'Designing Calm Developer Tools Without Notification Clutter',
      summary: 'Why minimal interfaces outperform noisy dashboards for daily creative work.',
      description:
        'Notes on building focused developer and creator software with restrained surfaces and clear hierarchy.',
      stage: 'Editing',
      isArchived: false,
      archivedAt: null,
      publishAt: `${y}-${m}-20`,
      publishedAt: null,
      createdAt: isoNow,
      updatedAt: isoNow,
    },
  ];
}

function buildInitialScripts(): Record<string, ScriptVersionRecord[]> {
  const now = new Date().toISOString();
  return {
    vid_deep_work: [
      {
        id: 'scr_dw_v2',
        videoId: 'vid_deep_work',
        version: 2,
        source: 'manual',
        label: 'Tightened hook',
        createdAt: now,
        body: `# Why Deep Work Systems Fail Without Friction Design

## Hook (0:00 - 0:35)
Every productivity system looks effortless on Sunday night. By Wednesday afternoon, you have 14 tabs open and zero deep work done.

The problem isn't discipline. It's **friction asymmetry**.

## Section 1 — The Friction Equation
- Make starting the right task take **under 10 seconds**.
- Make distracting paths require **3+ deliberate steps**.

## Section 2 — Designing Your Workspace
1. Remove status badges that don't drive action.
2. Keep one active script open at a time.
3. Separate planning from execution.`,
      },
      {
        id: 'scr_dw_v1',
        videoId: 'vid_deep_work',
        version: 1,
        source: 'manual',
        label: 'Initial outline',
        createdAt: '2026-12-18T14:00:00.000Z',
        body: `# Why Deep Work Systems Fail

## Intro
Willpower is unreliable. Environmental design wins.

## Main Points
- Friction asymmetry
- Workspace minimalism`,
      },
    ],
    vid_framing: [
      {
        id: 'scr_fr_v1',
        videoId: 'vid_framing',
        version: 1,
        source: 'manual',
        label: 'First draft',
        createdAt: now,
        body: `# How Minimalist Framing Controls Viewer Attention

## Opening Shot
Hold on a static wide frame for 4 seconds before the first line of narration.

- Contrast subject against quiet background.
- Let motion inside the frame replace frantic jump cuts.`,
      },
    ],
  };
}

let memoryIdeas: IdeaRecord[] = buildInitialIdeas();
let memoryScripts: Record<string, ScriptVersionRecord[]> = buildInitialScripts();

export const devIdeasProvider: IdeasProvider = {
  async listByChannel(channelId: string): Promise<IdeaRecord[]> {
    return memoryIdeas.filter((item) => item.channelId === channelId);
  },

  async getIdea(channelId: string, videoId: string): Promise<IdeaRecord | null> {
    return (
      memoryIdeas.find(
        (item) => item.channelId === channelId && item.id === videoId
      ) ?? null
    );
  },

  async createIdea(input): Promise<IdeaRecord> {
    const now = new Date().toISOString();
    const trimmedWorking = input.workingTitle.trim();
    const next: IdeaRecord = {
      id: `vid_${Date.now()}`,
      channelId: input.channelId,
      workingTitle: trimmedWorking,
      title: (input.title ?? '').trim(),
      summary: '',
      description: '',
      stage: input.stage ?? 'Idea',
      isArchived: false,
      archivedAt: null,
      publishAt: '',
      publishedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    memoryIdeas = [next, ...memoryIdeas];
    return next;
  },

  async updateIdea(videoId, patch): Promise<IdeaRecord | null> {
    const idx = memoryIdeas.findIndex((item) => item.id === videoId);
    if (idx === -1) return null;
    const updated: IdeaRecord = {
      ...memoryIdeas[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    memoryIdeas = [
      ...memoryIdeas.slice(0, idx),
      updated,
      ...memoryIdeas.slice(idx + 1),
    ];
    return updated;
  },

  async setArchived(videoId, archived): Promise<IdeaRecord | null> {
    const idx = memoryIdeas.findIndex((item) => item.id === videoId);
    if (idx === -1) return null;
    const now = new Date().toISOString();
    const updated: IdeaRecord = {
      ...memoryIdeas[idx],
      isArchived: archived,
      archivedAt: archived ? now : null,
      updatedAt: now,
    };
    memoryIdeas = [
      ...memoryIdeas.slice(0, idx),
      updated,
      ...memoryIdeas.slice(idx + 1),
    ];
    return updated;
  },

  async listScriptVersions(videoId): Promise<ScriptVersionRecord[]> {
    const list = memoryScripts[videoId] ?? [];
    return [...list].sort((a, b) => b.version - a.version);
  },

  async saveScriptVersion({ videoId, body, label, source = 'manual' }): Promise<ScriptVersionRecord> {
    const existing = memoryScripts[videoId] ?? [];
    const maxVersion = existing.reduce((max, item) => Math.max(max, item.version), 0);
    const created: ScriptVersionRecord = {
      id: `scr_${Date.now()}`,
      videoId,
      version: maxVersion + 1,
      body,
      source,
      label: label?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    memoryScripts = {
      ...memoryScripts,
      [videoId]: [created, ...existing],
    };
    return created;
  },
};
