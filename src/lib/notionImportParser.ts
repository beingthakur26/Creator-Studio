import JSZip from 'jszip';
import Papa from 'papaparse';

export const MAX_FILE_BYTES = 20 * 1024 * 1024; // 20 MB
export const PAGE_PREVIEW_CHARS = 300;
export const DATABASE_PREVIEW_ROWS = 5;

const NOTION_ID_SUFFIX_RE = /(?:[\s_-]+[0-9a-fA-F]{32}(?:_all)?|^[0-9a-fA-F]{32}(?:_all)?)$/;
const PROPERTY_LINE_RE = /^([A-Za-z0-9][A-Za-z0-9 _\-/&()'"]{0,63}):\s*(.*)$/;
const OS_JUNK_RE = /(^|\/)(__MACOSX\/|\.DS_Store$|Thumbs\.db$|\._[^/]+$)/i;

export type NotionWarningKind = 'large_file' | 'empty_csv' | 'non_utf8' | 'duplicate_title';

export interface NotionWarning {
  id: string;
  kind: NotionWarningKind;
  path: string;
  message: string;
}

export interface NotionProperty {
  key: string;
  value: string;
}

export interface NotionDatabase {
  id: string;
  name: string;
  rawPath: string;
  folderPath: string[];
  headers: string[];
  rows: Record<string, string>[];
  byteSize: number;
  nonUtf8: boolean;
}

export interface NotionPage {
  id: string;
  title: string;
  rawPath: string;
  folderPath: string[];
  properties: NotionProperty[];
  bodyText: string;
  previewText: string;
  byteSize: number;
  nonUtf8: boolean;
}

export type NotionTreeNode =
  | {
      id: string;
      kind: 'folder';
      name: string;
      path: string;
      children: NotionTreeNode[];
      databaseCount: number;
      pageCount: number;
    }
  | {
      id: string;
      kind: 'database';
      name: string;
      path: string;
      database: NotionDatabase;
    }
  | {
      id: string;
      kind: 'page';
      name: string;
      path: string;
      page: NotionPage;
    };

export interface NotionImportResult {
  sourceFiles: string[];
  databases: NotionDatabase[];
  pages: NotionPage[];
  tree: NotionTreeNode[];
  warnings: NotionWarning[];
  counts: {
    databases: number;
    rows: number;
    pages: number;
    ignoredFiles: number;
  };
  ignoredByExtension: Record<string, number>;
  parsedAt: string;
}

export interface NotionParseProgress {
  phase: 'reading_zip' | 'parsing_files' | 'building_tree' | 'done';
  processed: number;
  total: number;
  currentFile: string;
}

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function splitExtension(filename: string): { base: string; ext: string } {
  const dotIdx = filename.lastIndexOf('.');
  if (dotIdx <= 0) return { base: filename, ext: '' };
  return {
    base: filename.slice(0, dotIdx),
    ext: filename.slice(dotIdx + 1).toLowerCase(),
  };
}

export function stripNotionId(rawSegment: string): string {
  let decoded = rawSegment;
  try {
    decoded = decodeURIComponent(rawSegment);
  } catch {
    decoded = rawSegment;
  }
  const trimmed = decoded.trim();
  if (!trimmed) return '';
  const stripped = trimmed.replace(NOTION_ID_SUFFIX_RE, '').trim();
  return stripped || trimmed;
}

function parseEntryPath(rawPath: string): { folderPath: string[]; cleanBase: string; ext: string } {
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = normalized.split('/').filter(Boolean);
  const fileName = parts.pop() || normalized;
  const { base, ext } = splitExtension(fileName);
  const folderPath = parts.map((seg) => stripNotionId(seg)).filter(Boolean);
  const cleanBase = stripNotionId(base) || base || 'Untitled';
  return { folderPath, cleanBase, ext };
}

function decodeUtf8Bytes(bytes: Uint8Array): { text: string; nonUtf8: boolean } {
  try {
    const strictDecoder = new TextDecoder('utf-8', { fatal: true });
    const text = strictDecoder.decode(bytes).replace(/^\uFEFF/, '');
    return { text, nonUtf8: false };
  } catch {
    const looseDecoder = new TextDecoder('utf-8', { fatal: false });
    const text = looseDecoder.decode(bytes).replace(/^\uFEFF/, '');
    return { text, nonUtf8: true };
  }
}

function parseFrontmatterLines(lines: string[]): { properties: NotionProperty[]; nextIndex: number } | null {
  if (lines[0]?.trim() !== '---') return null;
  const properties: NotionProperty[] = [];
  for (let i = 1; i < Math.min(lines.length, 60); i++) {
    const trimmed = lines[i].trim();
    if (trimmed === '---') {
      return { properties, nextIndex: i + 1 };
    }
    const match = PROPERTY_LINE_RE.exec(lines[i]);
    if (match) {
      const key = match[1].trim();
      const value = match[2].trim();
      if (key && key.toLowerCase() !== 'http' && key.toLowerCase() !== 'https') {
        properties.push({ key, value });
      }
    }
  }
  return null;
}

function parseNotionMarkdown(rawText: string, fallbackTitle: string): {
  title: string;
  properties: NotionProperty[];
  bodyText: string;
  previewText: string;
} {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');

  let cursor = 0;
  let properties: NotionProperty[] = [];

  const frontmatter = parseFrontmatterLines(lines);
  if (frontmatter) {
    properties = frontmatter.properties;
    cursor = frontmatter.nextIndex;
  }

  while (cursor < lines.length && lines[cursor].trim() === '') {
    cursor++;
  }

  let title = fallbackTitle;
  if (cursor < lines.length && /^#\s+/.test(lines[cursor])) {
    const h1 = lines[cursor].replace(/^#\s+/, '').trim();
    if (h1) title = h1;
    cursor++;
  }

  // Skip blank lines between H1 and top property block
  let probe = cursor;
  while (probe < lines.length && lines[probe].trim() === '') {
    probe++;
  }

  // Notion exports properties at the top as "Key: Value" lines before the first blank line
  if (properties.length === 0) {
    const candidateProps: NotionProperty[] = [];
    let propEnd = probe;
    while (propEnd < lines.length && propEnd - probe < 60) {
      const line = lines[propEnd];
      const trimmed = line.trim();
      if (!trimmed) break;
      if (
        trimmed.startsWith('#') ||
        trimmed.startsWith('-') ||
        trimmed.startsWith('*') ||
        trimmed.startsWith('>') ||
        trimmed.startsWith('```') ||
        trimmed.startsWith('![') ||
        trimmed.startsWith('|')
      ) {
        break;
      }
      const match = PROPERTY_LINE_RE.exec(trimmed);
      if (!match) break;
      const key = match[1].trim();
      const lowerKey = key.toLowerCase();
      if (lowerKey === 'http' || lowerKey === 'https' || lowerKey === 'mailto') break;
      candidateProps.push({ key, value: match[2].trim() });
      propEnd++;
    }
    // Only commit top lines as properties if the block ends at a blank line or EOF
    const endedCleanly = propEnd >= lines.length || lines[propEnd].trim() === '';
    if (candidateProps.length > 0 && endedCleanly) {
      properties = candidateProps;
      cursor = propEnd;
    }
  }

  const bodyText = lines.slice(cursor).join('\n').trim();
  const previewText = bodyText.slice(0, PAGE_PREVIEW_CHARS);

  return { title, properties, bodyText, previewText };
}

function parseNotionCsv(rawText: string): {
  headers: string[];
  rows: Record<string, string>[];
  isCompletelyEmpty: boolean;
} {
  if (!rawText.trim()) {
    return { headers: [], rows: [], isCompletelyEmpty: true };
  }

  const result = Papa.parse<Record<string, string>>(rawText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (header) => header.replace(/^\uFEFF/, '').trim(),
  });

  const headers = (result.meta.fields ?? []).map((h) => h.trim()).filter((h) => h.length > 0);
  const rows = result.data.filter((row) =>
    headers.some((h) => {
      const val = row[h];
      return typeof val === 'string' ? val.trim().length > 0 : Boolean(val);
    })
  );

  return {
    headers,
    rows,
    isCompletelyEmpty: headers.length === 0 && rows.length === 0,
  };
}

function buildNotionTree(databases: NotionDatabase[], pages: NotionPage[]): NotionTreeNode[] {
  type MutableFolder = {
    id: string;
    kind: 'folder';
    name: string;
    path: string;
    folderMap: Map<string, MutableFolder>;
    items: NotionTreeNode[];
    databaseCount: number;
    pageCount: number;
  };

  const root: MutableFolder = {
    id: 'folder:root',
    kind: 'folder',
    name: '',
    path: '',
    folderMap: new Map(),
    items: [],
    databaseCount: 0,
    pageCount: 0,
  };

  function getOrCreateFolder(segments: string[], increment: 'database' | 'page'): MutableFolder {
    let current = root;
    let accumPath = '';
    for (const seg of segments) {
      accumPath = accumPath ? `${accumPath}/${seg}` : seg;
      let next = current.folderMap.get(seg);
      if (!next) {
        next = {
          id: `folder:${accumPath}`,
          kind: 'folder',
          name: seg,
          path: accumPath,
          folderMap: new Map(),
          items: [],
          databaseCount: 0,
          pageCount: 0,
        };
        current.folderMap.set(seg, next);
      }
      if (increment === 'database') next.databaseCount++;
      else next.pageCount++;
      current = next;
    }
    return current;
  }

  for (const db of databases) {
    const parent = getOrCreateFolder(db.folderPath, 'database');
    parent.items.push({
      id: `node:${db.id}`,
      kind: 'database',
      name: db.name,
      path: db.folderPath.length > 0 ? `${db.folderPath.join('/')}/${db.name}` : db.name,
      database: db,
    });
  }

  for (const page of pages) {
    const parent = getOrCreateFolder(page.folderPath, 'page');
    parent.items.push({
      id: `node:${page.id}`,
      kind: 'page',
      name: page.title,
      path: page.folderPath.length > 0 ? `${page.folderPath.join('/')}/${page.title}` : page.title,
      page,
    });
  }

  function finalize(folder: MutableFolder): NotionTreeNode[] {
    const folders: NotionTreeNode[] = Array.from(folder.folderMap.values())
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
      .map((child) => ({
        id: child.id,
        kind: 'folder' as const,
        name: child.name,
        path: child.path,
        children: finalize(child),
        databaseCount: child.databaseCount,
        pageCount: child.pageCount,
      }));

    const dbs = folder.items
      .filter((item) => item.kind === 'database')
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

    const pgs = folder.items
      .filter((item) => item.kind === 'page')
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

    return [...folders, ...dbs, ...pgs];
  }

  return finalize(root);
}

interface PendingEntry {
  rawPath: string;
  size: number;
  readBytes: () => Promise<Uint8Array>;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Import cancelled.', 'AbortError');
  }
}

export async function parseNotionExportFiles(
  files: File[],
  onProgress?: (progress: NotionParseProgress) => void,
  signal?: AbortSignal
): Promise<NotionImportResult> {
  const warnings: NotionWarning[] = [];
  const databases: NotionDatabase[] = [];
  const pages: NotionPage[] = [];
  const ignoredByExtension: Record<string, number> = {};
  const pendingEntries: PendingEntry[] = [];
  const sourceFiles: string[] = [];
  let ignoredFiles = 0;
  let warnCounter = 0;

  const pushWarning = (kind: NotionWarningKind, path: string, message: string) => {
    warnings.push({
      id: `warn-${++warnCounter}`,
      kind,
      path,
      message,
    });
  };

  const recordIgnored = (rawPath: string) => {
    const { ext } = splitExtension(rawPath.split('/').pop() || rawPath);
    const bucket = ext ? `.${ext}` : 'no extension';
    ignoredFiles++;
    ignoredByExtension[bucket] = (ignoredByExtension[bucket] || 0) + 1;
  };

  for (let i = 0; i < files.length; i++) {
    throwIfAborted(signal);
    const file = files[i];
    sourceFiles.push(file.name);

    if (file.size > MAX_FILE_BYTES) {
      pushWarning(
        'large_file',
        file.name,
        `File is ${formatMb(file.size)}, which exceeds the 20 MB warning threshold.`
      );
    }

    const { ext } = splitExtension(file.name);
    if (ext === 'zip') {
      onProgress?.({
        phase: 'reading_zip',
        processed: i,
        total: files.length,
        currentFile: file.name,
      });
      await yieldToMainThread();

      const buffer = await file.arrayBuffer();
      throwIfAborted(signal);
      const zip = await JSZip.loadAsync(buffer);
      throwIfAborted(signal);

      zip.forEach((relativePath, entry) => {
        if (entry.dir) return;
        if (OS_JUNK_RE.test(relativePath)) return;

        const { ext: entryExt } = splitExtension(relativePath.split('/').pop() || relativePath);
        if (entryExt !== 'md' && entryExt !== 'csv') {
          recordIgnored(relativePath);
          return;
        }

        const metaSize = (entry as unknown as { _data?: { uncompressedSize?: number } })._data
          ?.uncompressedSize;
        pendingEntries.push({
          rawPath: relativePath,
          size: typeof metaSize === 'number' ? metaSize : 0,
          readBytes: () => entry.async('uint8array'),
        });
      });
    } else if (ext === 'md' || ext === 'csv') {
      pendingEntries.push({
        rawPath: file.name,
        size: file.size,
        readBytes: async () => new Uint8Array(await file.arrayBuffer()),
      });
    } else if (!OS_JUNK_RE.test(file.name)) {
      recordIgnored(file.name);
    }
  }

  const total = pendingEntries.length;
  for (let i = 0; i < total; i++) {
    throwIfAborted(signal);
    const entry = pendingEntries[i];

    // Update UI progress every file for small exports or periodically for very large ones
    if (i === 0 || i === total - 1 || total <= 100 || i % 5 === 0) {
      onProgress?.({
        phase: 'parsing_files',
        processed: i,
        total,
        currentFile: entry.rawPath,
      });
      await yieldToMainThread();
    }

    const bytes = await entry.readBytes();
    const byteSize = bytes.byteLength;
    if (byteSize > MAX_FILE_BYTES) {
      pushWarning(
        'large_file',
        entry.rawPath,
        `Uncompressed file is ${formatMb(byteSize)}, which exceeds the 20 MB warning threshold.`
      );
    }

    const { folderPath, cleanBase, ext } = parseEntryPath(entry.rawPath);
    const { text, nonUtf8 } = decodeUtf8Bytes(bytes);

    if (nonUtf8) {
      pushWarning(
        'non_utf8',
        entry.rawPath,
        'File contains non-UTF-8 byte sequences. Invalid bytes were replaced for preview.'
      );
    }

    if (ext === 'csv') {
      const parsedCsv = parseNotionCsv(text);
      if (parsedCsv.isCompletelyEmpty) {
        pushWarning('empty_csv', entry.rawPath, 'CSV file is empty (no headers or rows).');
      } else if (parsedCsv.rows.length === 0) {
        pushWarning('empty_csv', entry.rawPath, 'CSV file has headers but 0 data rows.');
      }

      databases.push({
        id: `db-${databases.length + 1}`,
        name: cleanBase,
        rawPath: entry.rawPath,
        folderPath,
        headers: parsedCsv.headers,
        rows: parsedCsv.rows,
        byteSize,
        nonUtf8,
      });
    } else if (ext === 'md') {
      const parsedMd = parseNotionMarkdown(text, cleanBase);
      pages.push({
        id: `page-${pages.length + 1}`,
        title: parsedMd.title,
        rawPath: entry.rawPath,
        folderPath,
        properties: parsedMd.properties,
        bodyText: parsedMd.bodyText,
        previewText: parsedMd.previewText,
        byteSize,
        nonUtf8,
      });
    }
  }

  onProgress?.({
    phase: 'building_tree',
    processed: total,
    total,
    currentFile: '',
  });
  await yieldToMainThread();

  // Duplicate title detection (pages & databases separately)
  const dbNameGroups = new Map<string, string[]>();
  for (const db of databases) {
    const key = db.name.trim().toLowerCase();
    const list = dbNameGroups.get(key) || [];
    list.push(db.rawPath);
    dbNameGroups.set(key, list);
  }
  for (const [key, paths] of dbNameGroups.entries()) {
    if (paths.length > 1) {
      const sample = databases.find((d) => d.name.trim().toLowerCase() === key)?.name || key;
      pushWarning(
        'duplicate_title',
        paths[0],
        `Duplicate database name "${sample}" appears ${paths.length} times.`
      );
    }
  }

  const pageTitleGroups = new Map<string, string[]>();
  for (const page of pages) {
    const key = page.title.trim().toLowerCase();
    const list = pageTitleGroups.get(key) || [];
    list.push(page.rawPath);
    pageTitleGroups.set(key, list);
  }
  for (const [key, paths] of pageTitleGroups.entries()) {
    if (paths.length > 1) {
      const sample = pages.find((p) => p.title.trim().toLowerCase() === key)?.title || key;
      pushWarning(
        'duplicate_title',
        paths[0],
        `Duplicate page title "${sample}" appears ${paths.length} times.`
      );
    }
  }

  const tree = buildNotionTree(databases, pages);
  const totalRows = databases.reduce((sum, db) => sum + db.rows.length, 0);

  onProgress?.({
    phase: 'done',
    processed: total,
    total,
    currentFile: '',
  });

  return {
    sourceFiles,
    databases,
    pages,
    tree,
    warnings,
    counts: {
      databases: databases.length,
      rows: totalRows,
      pages: pages.length,
      ignoredFiles,
    },
    ignoredByExtension,
    parsedAt: new Date().toISOString(),
  };
}
