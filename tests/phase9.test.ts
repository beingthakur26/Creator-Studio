import assert from 'node:assert/strict';
import test from 'node:test';
import { scoreCompetitorVideos } from '../src/data/competitorProvider';
import {
  ALL_INTERNAL_STAGES,
  mapStageToDisplayStatus,
} from '../src/data/ideasProvider';
import { AI_TASKS, buildServerPrompt } from '../src/lib/ai/tasks';
import { parseDescriptionLinks } from '../src/lib/youtube/channelLinks';
import { parseYouTubeChannelInput } from '../src/lib/youtube/channelResolver';
import { transformFirestoreDoc } from '../scripts/migrate/transform';

test('all 11 internal stages map cleanly to 5 user-facing statuses without loss', () => {
  assert.equal(ALL_INTERNAL_STAGES.length, 11);
  assert.equal(mapStageToDisplayStatus('Idea'), 'Idea');
  assert.equal(mapStageToDisplayStatus('Scripting'), 'In Progress');
  assert.equal(mapStageToDisplayStatus('Editing'), 'In Progress');
  assert.equal(mapStageToDisplayStatus('Ready'), 'Ready');
  assert.equal(mapStageToDisplayStatus('Scheduled'), 'Planned');
  assert.equal(mapStageToDisplayStatus('Published'), 'Published');
  assert.equal(mapStageToDisplayStatus('Analyzed'), 'Published');
});

test('scoreCompetitorVideos preserves outlier (>=3x) and 30d trending rules', () => {
  const now = Date.parse('2026-12-23T00:00:00.000Z');
  const scored = scoreCompetitorVideos(
    'comp_1',
    10_000,
    [
      {
        id: 'v1',
        youtubeVideoId: 'yt1',
        title: 'Breakout',
        views: 35_000,
        publishedAt: '2026-12-13T00:00:00.000Z',
      },
      {
        id: 'v2',
        youtubeVideoId: 'yt2',
        title: 'Normal',
        views: 12_000,
        publishedAt: '2026-10-01T00:00:00.000Z',
      },
    ],
    now
  );

  assert.equal(scored[0].id, 'v1');
  assert.equal(scored[0].outlierScore, 3.5);
  assert.equal(scored[0].isOutlier, true);
  assert.equal(scored[0].isTrending, true);
  assert.equal(scored[1].isOutlier, false);
  assert.equal(scored[1].isTrending, false);
});

test('all 13 Gemini AI tasks produce non-empty server prompts', () => {
  assert.equal(AI_TASKS.length, 13);
  for (const task of AI_TASKS) {
    const built = buildServerPrompt(task, {
      channelName: 'Mind Built',
      workingTitle: 'Test Idea',
      scriptBody: 'Sample script body',
    });
    assert.ok(built.system.length > 0);
    assert.ok(built.prompt.length > 0);
  }
});

test('migration transform preserves title in both working_title and title and never infers target_regions', () => {
  const ctx = {
    uidMap: { fb_1: '7f210d8c-c70b-428a-b99e-7a973126ce08' },
    validChannelIds: new Set(['ch_1']),
    videoChannelMap: new Map<string, string>(),
    validCompetitorIds: new Set<string>(),
  };

  const chOutcome = transformFirestoreDoc(
    'channels',
    'ch_1',
    { userId: 'fb_1', name: 'Test', handle: '@test', country: 'IN' },
    ctx
  );
  assert.equal(chOutcome.ok, true);
  assert.deepEqual(chOutcome.row?.target_regions, []);

  const vidOutcome = transformFirestoreDoc(
    'videos',
    'vid_1',
    { userId: 'fb_1', channelId: 'ch_1', title: 'Original Video Title' },
    ctx
  );
  assert.equal(vidOutcome.ok, true);
  assert.equal(vidOutcome.row?.working_title, 'Original Video Title');
  assert.equal(vidOutcome.row?.title, 'Original Video Title');
});

test('parseYouTubeChannelInput resolves handle, URL, /channel/UC..., and invalid input', () => {
  assert.deepEqual(parseYouTubeChannelInput('@mkbhd'), {
    type: 'handle',
    value: '@mkbhd',
  });
  assert.deepEqual(parseYouTubeChannelInput('https://www.youtube.com/@kuroframe/videos'), {
    type: 'handle',
    value: '@kuroframe',
  });
  assert.deepEqual(
    parseYouTubeChannelInput('https://youtube.com/channel/UCBJycsmduvYEL83R_U4JriQ'),
    {
      type: 'id',
      value: 'UCBJycsmduvYEL83R_U4JriQ',
    }
  );
  assert.throws(() => parseYouTubeChannelInput('   '));
});

test('parseDescriptionLinks extracts social links and business emails', () => {
  const links = parseDescriptionLinks(
    'Follow on https://x.com/creator and business@creator.dev'
  );
  assert.equal(links.length, 2);
  assert.equal(links[0].type, 'x');
  assert.equal(links[1].type, 'email');
});

import { parseNotionExportFiles } from '../src/lib/notion/notionImportParser';
import {
  analyzeNotionExport,
  DEFAULT_PLANNED_DATE_MODE,
} from '../src/lib/notion/notionTemplateV1';

test('parseNotionExportFiles parses CSV and Markdown Notion exports', async () => {
  const csvContent = 'Topic,Content Pillar,Hook,Status,CustomTag\n"My First Video",Tech,"Strong hook",Scripting,tutorial\n"Duplicate Video",Tech,"Another hook",Idea,vlog\n';
  const mdContent = '# Extra Notes\nSome research notes from Notion.\n';
  const csvFile = new File([csvContent], '01 — Topic Ideas.csv', { type: 'text/csv' });
  const mdFile = new File([mdContent], 'extra-notes.md', { type: 'text/markdown' });

  const parsed = await parseNotionExportFiles([csvFile, mdFile]);
  assert.equal(parsed.databases.length, 1);
  assert.equal(parsed.databases[0].rows.length, 2);
  assert.equal(parsed.databases[0].rows[0].Topic, 'My First Video');
  assert.equal(parsed.pages.length, 1);
  assert.equal(parsed.pages[0].title, 'Extra Notes');
});

test('analyzeNotionExport detects duplicates and unmapped columns', async () => {
  const topicsCsv = 'Topic,Content Pillar,Hook,Status,CustomTag\n"My First Video",Tech,"Strong hook",Scripting,tutorial\n"Duplicate Video",Tech,"Another hook",Idea,vlog\n';
  const scriptsCsv = 'Script Title,Script Status,Related Topics\n"My First Video",Draft,"My First Video"\n';
  const researchCsv = 'Research Title,Source URL,Reliability\n"Source 1",https://example.com,High\n';
  const topicsFile = new File([topicsCsv], '01 — Topic Ideas.csv', { type: 'text/csv' });
  const scriptsFile = new File([scriptsCsv], '02 — Script Library.csv', { type: 'text/csv' });
  const researchFile = new File([researchCsv], '03 — Research Library.csv', { type: 'text/csv' });
  const parsed = await parseNotionExportFiles([topicsFile, scriptsFile, researchFile]);

  const plan = analyzeNotionExport(parsed, {
    channel: {
      name: 'Test Channel',
      pillars: ['Tech'],
      language: 'English',
    },
    existingVideos: [
      {
        id: 'vid-existing',
        title: 'Duplicate Video',
        stage: 'Idea',
      },
    ],
    plannedDateMode: DEFAULT_PLANNED_DATE_MODE,
  });

  assert.equal(plan.templateDetected, true);
  assert.equal(plan.counts.ideas, 2);
  assert.equal(plan.columnsNotMapped.some((u) => u.columns.includes('CustomTag')), true);
  assert.equal(plan.items.some((i) => i.action === 'create'), true);
  assert.equal(plan.items.some((i) => Boolean(i.duplicateMatch)), true);
});

import { computeScriptLineDiff } from '../src/lib/scriptDiff';

test('computeScriptLineDiff detects added, removed, and unchanged lines', () => {
  const prev = '# Intro\nLine one\nOld line';
  const curr = '# Intro\nLine one\nNew line\nOutro';
  const diff = computeScriptLineDiff(prev, curr);

  assert.equal(diff.unchanged, 2);
  assert.equal(diff.removed, 1);
  assert.equal(diff.added, 2);
  assert.equal(diff.lines.some((l) => l.kind === 'removed' && l.text === 'Old line'), true);
  assert.equal(diff.lines.some((l) => l.kind === 'added' && l.text === 'New line'), true);
});

