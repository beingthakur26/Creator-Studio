export type DiffLineKind = 'unchanged' | 'added' | 'removed';

export interface DiffLine {
  kind: DiffLineKind;
  text: string;
}

export interface ScriptDiffResult {
  lines: DiffLine[];
  added: number;
  removed: number;
  unchanged: number;
}

/**
 * Computes a line-by-line diff from `previousText` (saved version) to `currentText` (editor).
 */
export function computeScriptLineDiff(
  previousText: string,
  currentText: string
): ScriptDiffResult {
  const a = previousText.split('\n');
  const b = currentText.split('\n');
  const m = a.length;
  const n = b.length;

  // Guard for very large scripts to keep diff instantaneous
  if (m * n > 250000) {
    const lines: DiffLine[] = [
      ...a.map((text) => ({ kind: 'removed' as const, text })),
      ...b.map((text) => ({ kind: 'added' as const, text })),
    ];
    return { lines, added: b.length, removed: a.length, unchanged: 0 };
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  let added = 0;
  let removed = 0;
  let unchanged = 0;

  while (i < m && j < n) {
    if (a[i] === b[j]) {
      lines.push({ kind: 'unchanged', text: a[i] });
      unchanged += 1;
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({ kind: 'removed', text: a[i] });
      removed += 1;
      i += 1;
    } else {
      lines.push({ kind: 'added', text: b[j] });
      added += 1;
      j += 1;
    }
  }

  while (i < m) {
    lines.push({ kind: 'removed', text: a[i] });
    removed += 1;
    i += 1;
  }

  while (j < n) {
    lines.push({ kind: 'added', text: b[j] });
    added += 1;
    j += 1;
  }

  return { lines, added, removed, unchanged };
}
