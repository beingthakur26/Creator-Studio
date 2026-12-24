import type { PipelineStage } from '@/data/ideasProvider';

export type { PipelineStage };
export type PriorityLevel = 'low' | 'med' | 'high';
export type VideoFormat = 'long' | 'short';

export interface VideoResearchLink {
  id: string;
  label: string;
  url: string;
  note?: string;
}

export interface VideoChecklist {
  scriptDone: boolean;
  thumbnailDone: boolean;
  videoFileLinked: boolean;
  titleFinal: boolean;
  descriptionDone: boolean;
  tagsDone: boolean;
  uploadScheduled: boolean;
}

export interface Video {
  id: string;
  userId: string;
  channelId: string;
  title: string;
  titleOptions: string[];
  hook?: string;
  summary?: string;
  cta?: string;
  angle?: string;
  targetLength?: number;
  format?: VideoFormat;
  keywords?: string[];
  referenceUrl?: string;
  score?: number;
  researchLinks?: VideoResearchLink[];
  stage: PipelineStage;
  priority: PriorityLevel;
  publishAt?: string;
  publishedAt?: string;
  youtubeVideoId?: string;
  youtubeUrl?: string;
  thumbnailUrl?: string;
  duration?: string;
  tags: string[];
  description?: string;
  editNotes?: string;
  checklist: VideoChecklist;
  driveLink?: string;
  batchTag?: string;
  notes?: string;
  pillar?: string;
  source?: string;
  importBatchId?: string;
  notionHash?: string;
  createdAt: string;
  updatedAt: string;
}
