import type {
  AssetType,
  PipelineStage,
  PriorityLevel,
  VideoChecklist,
  VideoEditSpecs,
} from '@/src/types/models';

export const PIPELINE_STAGES: readonly PipelineStage[] = [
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

export const IDEA_STAGES: readonly PipelineStage[] = PIPELINE_STAGES.filter(
  (s) => s !== 'Published' && s !== 'Analyzed'
);

export const ACTIVE_PRODUCTION_STAGES: readonly PipelineStage[] = [
  'Approved',
  'Researching',
  'Scripting',
  'Script Done',
  'Production',
  'Editing',
  'Ready',
  'Scheduled',
];

export const EMPTY_CHECKLIST: VideoChecklist = {
  scriptDone: false,
  thumbnailDone: false,
  videoFileLinked: false,
  titleFinal: false,
  descriptionDone: false,
  tagsDone: false,
  uploadScheduled: false,
};

export const EMPTY_EDIT_SPECS: VideoEditSpecs = {
  style: '',
  music: '',
  bRoll: '',
  sfx: '',
  pacing: '',
};

export const CHECKLIST_ITEMS: { key: keyof VideoChecklist; label: string }[] = [
  { key: 'scriptDone', label: 'Script done' },
  { key: 'thumbnailDone', label: 'Thumbnail done' },
  { key: 'videoFileLinked', label: 'Video file linked' },
  { key: 'titleFinal', label: 'Title finalized' },
  { key: 'descriptionDone', label: 'Description written' },
  { key: 'tagsDone', label: 'Tags added' },
  { key: 'uploadScheduled', label: 'Upload scheduled' },
];

export const CHANNEL_COLOR_PRESETS = [
  '#2563EB', // blue
  '#059669', // emerald
  '#D97706', // amber
  '#DC2626', // crimson
  '#7C3AED', // violet
  '#0891B2', // cyan
  '#EA580C', // orange
  '#4F46E5', // indigo
];

export const PRIORITY_OPTIONS: { value: PriorityLevel; label: string }[] = [
  { value: 'high', label: 'High' },
  { value: 'med', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

export const ASSET_TYPES: { value: AssetType; label: string }[] = [
  { value: 'music', label: 'Music' },
  { value: 'font', label: 'Font' },
  { value: 'template', label: 'Template' },
  { value: 'logo', label: 'Logo' },
  { value: 'intro_outro', label: 'Intro/Outro' },
  { value: 'b_roll', label: 'B-Roll' },
  { value: 'thumbnail_source', label: 'Thumbnail Source' },
  { value: 'reference', label: 'Reference' },
  { value: 'other', label: 'Other' },
];

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const AI_MODELS = [
  { id: 'gemini-helium', label: 'Gemini Helium (Recommended)' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite (Fast)' },
];

export const ALLOWED_EMAILS: string[] = (import.meta.env.VITE_ALLOWED_EMAILS || '')
  .split(',')
  .map((e: string) => e.trim().toLowerCase())
  .filter(Boolean);

export const IS_ALLOWLIST_CONFIGURED = ALLOWED_EMAILS.length > 0;
