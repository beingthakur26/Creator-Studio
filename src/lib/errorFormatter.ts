export interface FormattedBoundaryError {
  summary: string;
  detail: string | null;
}

/**
 * Converts thrown errors into a safe, human-readable summary without exposing
 * embedded user identifiers or email addresses from serialized Firestore errors.
 */
export function formatBoundaryError(rawMessage: string): FormattedBoundaryError {
  const trimmed = (rawMessage || '').trim();
  if (!trimmed) {
    return {
      summary: 'An unexpected problem occurred while loading this view.',
      detail: null,
    };
  }

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: unknown;
        operationType?: unknown;
        path?: unknown;
        permissionSummary?: unknown;
      };
      if (parsed && typeof parsed.error === 'string' && ('operationType' in parsed || 'authInfo' in parsed)) {
        const op = typeof parsed.operationType === 'string' ? parsed.operationType : 'access';
        const path = typeof parsed.path === 'string' && parsed.path ? ` (${parsed.path})` : '';
        const errLower = parsed.error.toLowerCase();
        if (errLower.includes('permission') || errLower.includes('insufficient')) {
          return {
            summary: 'Your account does not have permission to complete this request.',
            detail:
              typeof parsed.permissionSummary === 'string' && parsed.permissionSummary.trim()
                ? parsed.permissionSummary.trim()
                : `Denied during ${op}${path}.`,
          };
        }
        return {
          summary: 'A database request failed while loading this view.',
          detail: `${parsed.error.slice(0, 220)}${path ? ` — ${op}${path}` : ''}`,
        };
      }
    } catch {
      // Fall through to plain message handling
    }
  }

  const lower = trimmed.toLowerCase();
  if (lower.includes('failed to fetch dynamically imported module') || lower.includes('loading chunk')) {
    return {
      summary: 'A newer version of Channel Studio is available or a page failed to load. Reload to update.',
      detail: trimmed.slice(0, 220),
    };
  }

  return {
    summary: 'An unexpected problem occurred while displaying this page.',
    detail: trimmed.slice(0, 280),
  };
}
