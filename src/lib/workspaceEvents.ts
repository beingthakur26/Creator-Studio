const WORKSPACE_EVENT = 'cs-workspace-updated';

export function emitWorkspaceUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(WORKSPACE_EVENT));
  }
}

export function onWorkspaceUpdated(handler: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(WORKSPACE_EVENT, handler);
  return () => window.removeEventListener(WORKSPACE_EVENT, handler);
}
