import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractDriveFileId,
  getDriveCanonicalKey,
  getDrivePreviewUrl,
  isGoogleDriveUrl,
  PRODUCTION_SUBFOLDERS,
} from '../src/services/googleDriveService';
import {
  detectIdeaImportFormat,
  findDuplicateVideoTitles,
  normalizeIdeaTitle,
  parseIdeaImportLocally,
} from '../src/lib/ideaImportParser';

test('Drive URL detection and file ID extraction', () => {
  assert.equal(isGoogleDriveUrl('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrSt/view'), true);
  assert.equal(isGoogleDriveUrl('https://docs.google.com/document/d/1DocId123456789/edit'), true);
  assert.equal(isGoogleDriveUrl('https://example.com/file/d/1AbCdEfGhIjKlMnOpQrSt/view'), false);

  assert.equal(
    extractDriveFileId('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrSt/view?usp=sharing'),
    '1AbCdEfGhIjKlMnOpQrSt'
  );
  assert.equal(
    extractDriveFileId('https://drive.google.com/drive/folders/1FolderId12345678'),
    '1FolderId12345678'
  );
  assert.equal(
    extractDriveFileId('https://drive.google.com/open?id=1QueryId1234567890'),
    '1QueryId1234567890'
  );
  assert.equal(extractDriveFileId('https://example.com/not-drive'), null);
});

test('Drive preview URL and canonical key generation', () => {
  assert.equal(
    getDrivePreviewUrl('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrSt/view'),
    'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrSt/preview'
  );
  assert.equal(
    getDrivePreviewUrl('https://docs.google.com/document/d/1DocId123456789/edit'),
    'https://docs.google.com/document/d/1DocId123456789/preview'
  );
  assert.equal(getDrivePreviewUrl('https://example.com/video.mp4'), null);

  assert.equal(
    getDriveCanonicalKey('https://drive.google.com/file/d/1SameFileId12345/view?usp=sharing'),
    getDriveCanonicalKey('https://drive.google.com/open?id=1SameFileId12345')
  );
  assert.equal(PRODUCTION_SUBFOLDERS.length, 6);
  assert.deepEqual([...PRODUCTION_SUBFOLDERS], [
    'Research',
    'Scripts',
    'Voiceover',
    'Thumbnails',
    'Visual Assets',
    'Final Video',
  ]);
});

test('Idea import format detection', () => {
  assert.equal(detectIdeaImportFormat('[{"title": "A"}]'), 'json');
  assert.equal(detectIdeaImportFormat('1. First Idea\n2. Second Idea'), 'multiple');
  assert.equal(detectIdeaImportFormat('Idea A\n---\nIdea B'), 'multiple');
  assert.equal(
    detectIdeaImportFormat('Title: Single Concept\nHook: Big question?'),
    'single'
  );
  const longScript = `Intro: ${'word '.repeat(120)}\n[B-ROLL] city skyline\nOutro: Subscribe!`;
  assert.equal(detectIdeaImportFormat(longScript), 'script_draft');
});

test('Idea import local JSON and multi-idea parsing without fabricating fields', () => {
  const jsonRes = parseIdeaImportLocally(
    JSON.stringify([
      { title: 'How Bridges Survive Storms', hook: 'Wait until you see the cables bend.' },
      { title: 'Minimalist Desk Tour' },
    ])
  );
  assert.equal(jsonRes.detectedFormat, 'json');
  assert.equal(jsonRes.items.length, 2);
  assert.equal(jsonRes.items[0].hook, 'Wait until you see the cables bend.');
  assert.equal(jsonRes.items[1].hook, undefined);
  assert.equal(jsonRes.items[1].pillar, undefined);

  const multiRes = parseIdeaImportLocally(
    '1. First Concept\nHook: Hook one\n\n2. Second Concept\nPillar: Deep Dive'
  );
  assert.equal(multiRes.detectedFormat, 'multiple');
  assert.equal(multiRes.items.length, 2);
  assert.equal(multiRes.items[0].title, 'First Concept');
  assert.equal(multiRes.items[0].hook, 'Hook one');
  assert.equal(multiRes.items[1].pillar, 'Deep Dive');
  assert.equal(multiRes.items[1].hook, undefined);

  const badJson = parseIdeaImportLocally('{ bad json', 'json');
  assert.ok(badJson.error);
  assert.equal(badJson.items.length, 0);
});

test('Duplicate idea title detection normalizes punctuation and spacing', () => {
  const existing = [{ id: 'vid_1', title: 'Why Old Batteries Never Die!', stage: 'Idea' }];
  assert.equal(normalizeIdeaTitle('Why Old Batteries Never Die!'), 'why old batteries never die');
  const dup = findDuplicateVideoTitles('  why old   batteries never die? ', existing);
  assert.equal(dup?.id, 'vid_1');
  assert.equal(findDuplicateVideoTitles('Brand New Topic', existing), null);
});
