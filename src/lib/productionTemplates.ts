import { generateId } from '@/src/lib/utils';
import { channelNoteRepo } from '@/src/data/repositories';
import type { ChannelNote, VideoEditSpecs, VideoFormat } from '@/src/types/models';

export interface ProductionTemplate {
  id: string;
  noteId?: string;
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
  noteId?: string;
  templateId: string;
  templateName: string;
  items: { id: string; label: string; done: boolean }[];
}

const CUSTOM_TEMPLATES_KEY = 'channelstudio.productionTemplates.v1';
const VIDEO_CHECKLIST_KEY = 'channelstudio.videoTemplateChecklist.v1';
const TEMPLATE_TAG = 'production-template';
const CHECKLIST_TAG = 'template-checklist';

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

function parseTemplateNote(note: ChannelNote): ProductionTemplate | null {
  if (!note.tags?.includes(TEMPLATE_TAG)) return null;
  try {
    const parsed = JSON.parse(note.body) as Partial<ProductionTemplate> & { kind?: string };
    if (parsed.kind !== 'production_template' || !parsed.name) return null;
    return {
      id: parsed.id || note.id,
      noteId: note.id,
      name: String(parsed.name).slice(0, 120),
      builtIn: false,
      format: parsed.format === 'short' ? 'short' : 'long',
      targetLength: typeof parsed.targetLength === 'number' ? parsed.targetLength : 10,
      angle: typeof parsed.angle === 'string' ? parsed.angle : '',
      cta: typeof parsed.cta === 'string' ? parsed.cta : '',
      notesOutline: typeof parsed.notesOutline === 'string' ? parsed.notesOutline : '',
      editSpecs: parsed.editSpecs || { style: '', music: '', bRoll: '', sfx: '', pacing: '' },
      customChecklist: Array.isArray(parsed.customChecklist)
        ? parsed.customChecklist.map((s) => String(s)).filter(Boolean).slice(0, 20)
        : [],
    };
  } catch {
    return null;
  }
}

function parseChecklistNote(note: ChannelNote): VideoTemplateChecklistState | null {
  if (!note.tags?.includes(CHECKLIST_TAG)) return null;
  try {
    const parsed = JSON.parse(note.body) as Partial<VideoTemplateChecklistState> & { kind?: string };
    if (parsed.kind !== 'template_checklist' || !Array.isArray(parsed.items)) return null;
    return {
      noteId: note.id,
      templateId: String(parsed.templateId || ''),
      templateName: String(parsed.templateName || 'Template'),
      items: parsed.items.map((item) => ({
        id: String(item.id || generateId('chk')),
        label: String(item.label || ''),
        done: Boolean(item.done),
      })),
    };
  } catch {
    return null;
  }
}

export function loadLocalCustomTemplates(): ProductionTemplate[] {
  const rows = safeReadJson<ProductionTemplate[]>(CUSTOM_TEMPLATES_KEY, []);
  return Array.isArray(rows) ? rows : [];
}

export function getAllProductionTemplatesLocal(): ProductionTemplate[] {
  return [...BUILT_IN_TEMPLATES, ...loadLocalCustomTemplates()];
}

export async function loadSyncedProductionTemplates(
  fallbackChannelId: string
): Promise<{ templates: ProductionTemplate[]; synced: boolean }> {
  try {
    const notes = await channelNoteRepo.listAll();
    const remote = notes
      .map(parseTemplateNote)
      .filter((t): t is ProductionTemplate => Boolean(t));

    // One-time silent migration of any legacy localStorage templates into Firestore
    const localLegacy = loadLocalCustomTemplates();
    if (localLegacy.length > 0 && fallbackChannelId) {
      const existingNames = new Set(remote.map((t) => t.name.toLowerCase()));
      for (const tpl of localLegacy) {
        if (existingNames.has(tpl.name.toLowerCase())) continue;
        const created = await saveSyncedCustomTemplate(fallbackChannelId, {
          name: tpl.name,
          format: tpl.format,
          targetLength: tpl.targetLength,
          angle: tpl.angle,
          cta: tpl.cta,
          notesOutline: tpl.notesOutline,
          editSpecs: tpl.editSpecs,
          customChecklist: tpl.customChecklist,
        });
        remote.unshift(created);
      }
      safeWriteJson(CUSTOM_TEMPLATES_KEY, []);
    }

    return {
      templates: [...BUILT_IN_TEMPLATES, ...remote],
      synced: true,
    };
  } catch {
    return {
      templates: getAllProductionTemplatesLocal(),
      synced: false,
    };
  }
}

export async function saveSyncedCustomTemplate(
  channelId: string,
  input: Omit<ProductionTemplate, 'id' | 'noteId' | 'builtIn'>
): Promise<ProductionTemplate> {
  const id = generateId('tpl');
  const payload = {
    kind: 'production_template',
    id,
    ...input,
  };
  const body = JSON.stringify(payload).slice(0, 29500);

  try {
    const note = await channelNoteRepo.create({
      channelId,
      videoId: null,
      title: `Template: ${input.name}`.slice(0, 200),
      body,
      tags: [TEMPLATE_TAG],
      source: 'template',
    });
    return {
      ...input,
      id,
      noteId: note.id,
      builtIn: false,
    };
  } catch {
    // Fallback to localStorage if offline
    const created: ProductionTemplate = { ...input, id, builtIn: false };
    safeWriteJson(CUSTOM_TEMPLATES_KEY, [created, ...loadLocalCustomTemplates()].slice(0, 30));
    return created;
  }
}

export async function deleteSyncedCustomTemplate(tpl: ProductionTemplate): Promise<void> {
  if (tpl.noteId) {
    await channelNoteRepo.remove(tpl.noteId);
    return;
  }
  const current = loadLocalCustomTemplates();
  safeWriteJson(
    CUSTOM_TEMPLATES_KEY,
    current.filter((t) => t.id !== tpl.id)
  );
}

export async function loadSyncedVideoChecklist(
  videoId: string
): Promise<VideoTemplateChecklistState | null> {
  try {
    const notes = await channelNoteRepo.listByVideo(videoId);
    const match = notes.map(parseChecklistNote).find((c): c is VideoTemplateChecklistState => Boolean(c));
    if (match) return match;
  } catch {
    // Fallback to localStorage below
  }
  const map = safeReadJson<Record<string, VideoTemplateChecklistState>>(VIDEO_CHECKLIST_KEY, {});
  return map[videoId] || null;
}

export async function saveSyncedVideoChecklist(
  channelId: string,
  videoId: string,
  state: VideoTemplateChecklistState | null,
  existingNoteId?: string
): Promise<VideoTemplateChecklistState | null> {
  // Always clear legacy local cache for this video once synced
  const map = safeReadJson<Record<string, VideoTemplateChecklistState>>(VIDEO_CHECKLIST_KEY, {});
  if (!state) {
    delete map[videoId];
    safeWriteJson(VIDEO_CHECKLIST_KEY, map);
    if (existingNoteId) {
      await channelNoteRepo.remove(existingNoteId).catch(() => {});
    }
    return null;
  }

  const body = JSON.stringify({
    kind: 'template_checklist',
    templateId: state.templateId,
    templateName: state.templateName,
    items: state.items,
  }).slice(0, 29500);

  try {
    if (existingNoteId) {
      await channelNoteRepo.update(existingNoteId, {
        title: `Checklist: ${state.templateName}`.slice(0, 200),
        body,
      });
      delete map[videoId];
      safeWriteJson(VIDEO_CHECKLIST_KEY, map);
      return { ...state, noteId: existingNoteId };
    }
    const created = await channelNoteRepo.create({
      channelId,
      videoId,
      title: `Checklist: ${state.templateName}`.slice(0, 200),
      body,
      tags: [CHECKLIST_TAG],
      source: 'template',
    });
    delete map[videoId];
    safeWriteJson(VIDEO_CHECKLIST_KEY, map);
    return { ...state, noteId: created.id };
  } catch {
    map[videoId] = state;
    safeWriteJson(VIDEO_CHECKLIST_KEY, map);
    return state;
  }
}
