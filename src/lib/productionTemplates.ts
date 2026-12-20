import { generateId } from '@/src/lib/utils';
import type { VideoEditSpecs, VideoFormat } from '@/src/types/models';

export interface ProductionTemplate {
  id: string;
  name: string;
  builtIn?: boolean;
  format: VideoFormat;
  targetLength: number;
  angle: string;
  cta: string;
  notesOutline: string;
  editSpecs: VideoEditSpecs;
  customChecklist: string[];
}

export interface VideoTemplateChecklistState {
  templateId: string;
  templateName: string;
  items: { id: string; label: string; done: boolean }[];
}

const CUSTOM_TEMPLATES_KEY = 'channelstudio.productionTemplates.v1';
const VIDEO_CHECKLIST_KEY = 'channelstudio.videoTemplateChecklist.v1';

export const BUILT_IN_TEMPLATES: ProductionTemplate[] = [
  {
    id: 'builtin_deep_dive',
    name: 'Deep-Dive / Documentary',
    builtIn: true,
    format: 'long',
    targetLength: 16,
    angle: 'Investigative narrative with primary sources and a clear central mystery.',
    cta: 'If you want more deep dives like this, subscribe and check out the linked breakdown.',
    notesOutline:
      '00:00 Cold open & central question\n01:00 Context & stakes\n04:00 Act 1: The turning point\n09:00 Act 2: Evidence & counter-arguments\n13:30 Resolution & takeaway',
    editSpecs: {
      style: 'Cinematic essay with animated timelines, highlighted primary docs, and chapter cards',
      music: 'Ambient tension bed for intro, subtle pulse for middle acts, reflective outro',
      bRoll: 'Archival clips, newspaper/doc pans, custom motion graphics for numbers',
      sfx: 'Paper slides, low risers on chapter transitions, subtle camera clicks',
      pacing: 'Measured 4–6s visual cuts with deliberate pauses before key reveals',
    },
    customChecklist: [
      'Fact-check all dates, numbers, and quotes',
      'Link primary source PDFs/articles for description',
      'Prepare chapter cards for each act',
      'Verify audio normalization (-14 LUFS)',
      'Double-check rights on archival clips',
    ],
  },
  {
    id: 'builtin_tutorial',
    name: 'Tutorial / How-To',
    builtIn: true,
    format: 'long',
    targetLength: 10,
    angle: 'Step-by-step walkthrough showing the exact end result in the first 15 seconds.',
    cta: 'Grab the template/checklist linked below and drop any setup questions in the comments.',
    notesOutline:
      '00:00 Show finished result\n00:30 Prerequisites & setup\n01:30 Step 1\n04:00 Step 2\n07:00 Common mistakes to avoid\n09:00 Final check & next step',
    editSpecs: {
      style: 'Clean screen recording with zoomed callouts and step number badges',
      music: 'Light minimal lofi under intro/outro only; dry voiceover during steps',
      bRoll: 'Before/after comparisons, keyboard shortcut overlays, crisp UI highlights',
      sfx: 'Subtle clicks and soft whoosh on zoom-ins',
      pacing: 'Brisk; cut dead typing air and loading spinners completely',
    },
    customChecklist: [
      'Test every step from a clean starting state',
      'Record 1080p/4K screen capture at legible zoom',
      'Hide personal tabs, API keys, and notifications',
      'Add timestamped chapters for every step',
      'Verify downloadable files / links work',
    ],
  },
  {
    id: 'builtin_commentary',
    name: 'Commentary / Breakdown',
    builtIn: true,
    format: 'long',
    targetLength: 12,
    angle: 'Sharp point-of-view analysis backed by concrete clips, screenshots, and comparisons.',
    cta: 'Agree or disagree? Tell me what you noticed in the comments.',
    notesOutline:
      '00:00 Strong thesis + best clip preview\n00:45 What happened (quick recap)\n03:00 Point 1 with receipts\n06:30 Point 2 (the overlooked angle)\n09:30 What happens next',
    editSpecs: {
      style: 'Talking-head anchor intercut with framed screenshots and side-by-side clips',
      music: 'Subtle upbeat underscore; drop music to zero during punchlines',
      bRoll: 'Tweet/article zoom crops, chart overlays, reaction cuts',
      sfx: 'Pop on screenshot appear, muted thud on thesis statements',
      pacing: 'Dynamic 3–4s shot changes with tight J-cuts',
    },
    customChecklist: [
      'Clip all reference moments under fair-use duration',
      'Blur private usernames if not public figures',
      'Record punchy alternate hooks (2–3 takes)',
      'Verify fair-use commentary adds context to every clip',
    ],
  },
  {
    id: 'builtin_short',
    name: 'YouTube Short',
    builtIn: true,
    format: 'short',
    targetLength: 1,
    angle: 'Single surprising insight delivered in under 50 seconds with a seamless loop.',
    cta: 'Watch the full breakdown linked in the related video.',
    notesOutline:
      '0:00 Immediate visual + spoken hook (no intro)\n0:04 Fast setup\n0:12 Payoff / proof\n0:38 Quick takeaway looping back to frame 1',
    editSpecs: {
      style: 'Vertical 9:16 with bold animated captions kept inside safe zones',
      music: 'Trending or energetic instrumental at -22dB under voice',
      bRoll: 'Fast visual swaps every 1.5–2 seconds, zoomed crops',
      sfx: 'Crisp swoosh and pop hits synced to caption emphasis',
      pacing: 'Relentless — zero pauses longer than 0.2s',
    },
    customChecklist: [
      'Frame subject inside 9:16 UI safe zones',
      'Add burned-in captions with high contrast',
      'Link related long-form video in YouTube Studio',
      'Check first frame thumbnail hook & ending loop',
    ],
  },
];

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage quota or unavailable
  }
}

export function loadCustomTemplates(): ProductionTemplate[] {
  const rows = safeReadJson<ProductionTemplate[]>(CUSTOM_TEMPLATES_KEY, []);
  return Array.isArray(rows) ? rows : [];
}

export function getAllProductionTemplates(): ProductionTemplate[] {
  return [...BUILT_IN_TEMPLATES, ...loadCustomTemplates()];
}

export function saveCustomTemplate(
  input: Omit<ProductionTemplate, 'id' | 'builtIn'>
): ProductionTemplate {
  const current = loadCustomTemplates();
  const created: ProductionTemplate = {
    ...input,
    id: generateId('tpl'),
    builtIn: false,
  };
  safeWriteJson(CUSTOM_TEMPLATES_KEY, [created, ...current].slice(0, 30));
  return created;
}

export function deleteCustomTemplate(templateId: string): void {
  const current = loadCustomTemplates();
  safeWriteJson(
    CUSTOM_TEMPLATES_KEY,
    current.filter((t) => t.id !== templateId)
  );
}

export function loadVideoTemplateChecklist(
  videoId: string
): VideoTemplateChecklistState | null {
  const map = safeReadJson<Record<string, VideoTemplateChecklistState>>(VIDEO_CHECKLIST_KEY, {});
  return map[videoId] || null;
}

export function saveVideoTemplateChecklist(
  videoId: string,
  state: VideoTemplateChecklistState | null
): void {
  const map = safeReadJson<Record<string, VideoTemplateChecklistState>>(VIDEO_CHECKLIST_KEY, {});
  if (state) {
    map[videoId] = state;
  } else {
    delete map[videoId];
  }
  safeWriteJson(VIDEO_CHECKLIST_KEY, map);
}
